import { Server, Socket } from 'socket.io';
import { matchmakingManager } from '../services/matchmakingService.js';
import { prisma } from '../utils/prisma.js';

// Chat Kỳ Biến:
// - Chat toàn trang: mọi người xem được, chỉ tài khoản đã đăng nhập (JWT hợp lệ
//   trong socket.data.user) mới gửi được.
// - Chat trong ván: chỉ 2 kỳ thủ của phòng gửi được; khán giả vào qua
//   'spectate_room' chỉ nhận tin. Khán giả join phòng socket riêng
//   'spectate:<roomId>' (không join thẳng roomId) để không nhận các sự kiện
//   ván đấu dành cho kỳ thủ (match_found/move_made chứa FEN/quân úp).
// Lịch sử giữ trong bộ nhớ (mất khi backend khởi động lại), tối đa 100 tin/kênh.

export interface ChatMessage {
  id: string;
  username: string;
  text: string;
  ts: number;
}

const MAX_TEXT_LENGTH = 300;
const MAX_HISTORY = 100;
const MIN_SEND_INTERVAL_MS = 2000;
const MAX_ROOM_HISTORIES = 500;

const globalHistory: ChatMessage[] = [];
const roomHistories = new Map<string, ChatMessage[]>();
// Mốc gửi tin gần nhất theo socket + kênh ('global' hoặc roomId)
const lastSentAt = new Map<string, number>();

let messageCounter = 0;
function nextMessageId(): string {
  messageCounter += 1;
  return `chat_${Date.now()}_${messageCounter}`;
}

// Lọc từ tục tiếng Việt cơ bản: thay cả từ/cụm bằng ***.
// Dùng ranh giới không-phải-chữ/số để không cắt oan từ chứa chuỗi con.
const PROFANITY: string[] = [
  'địt mẹ', 'đụ má', 'đụ mẹ', 'mẹ mày', 'bố mày', 'chó đẻ', 'con chó',
  'địt', 'đéo', 'lồn', 'cặc', 'buồi', 'dái', 'đĩ', 'phò',
  'vcl', 'vl', 'clm', 'đm', 'dm', 'cc', 'cmm', 'ml',
];
const PROFANITY_REGEX = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${PROFANITY.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`,
  'giu'
);

export function filterProfanity(text: string): string {
  return text.replace(PROFANITY_REGEX, '***');
}

function cleanText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().replace(/\s+/g, ' ');
  if (text.length < 1 || text.length > MAX_TEXT_LENGTH) return null;
  return filterProfanity(text);
}

function isRateLimited(socketId: string, channel: string): boolean {
  const key = `${socketId}:${channel}`;
  const now = Date.now();
  const last = lastSentAt.get(key) || 0;
  if (now - last < MIN_SEND_INTERVAL_MS) return true;
  lastSentAt.set(key, now);
  return false;
}

function pushHistory(history: ChatMessage[], message: ChatMessage): void {
  history.push(message);
  if (history.length > MAX_HISTORY) {
    history.splice(0, history.length - MAX_HISTORY);
  }
}

function roomHistory(roomId: string): ChatMessage[] {
  let history = roomHistories.get(roomId);
  if (!history) {
    // Chống phình bộ nhớ: quá nhiều phòng thì bỏ lịch sử phòng cũ nhất.
    if (roomHistories.size >= MAX_ROOM_HISTORIES) {
      const oldest = roomHistories.keys().next().value;
      if (oldest) roomHistories.delete(oldest);
    }
    history = [];
    roomHistories.set(roomId, history);
  }
  return history;
}

async function resolveUsername(socket: Socket): Promise<string | null> {
  const user = socket.data.user;
  if (!user || !user.userId) return null;
  if (typeof user.username === 'string' && user.username.trim()) return user.username;
  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.userId },
      select: { username: true },
    });
    return dbUser?.username || null;
  } catch {
    return null;
  }
}

export function registerChatHandlers(io: Server, socket: Socket): void {
  // Lịch sử chat toàn trang gửi ngay khi kết nối (khách cũng xem được).
  socket.emit('global_chat_history', [...globalHistory]);

  socket.on('global_chat_send', async (data: { text?: unknown }) => {
    const username = await resolveUsername(socket);
    if (!username) {
      socket.emit('global_chat_error', { message: 'Vui lòng đăng nhập tài khoản để chat.' });
      return;
    }
    const text = cleanText(data?.text);
    if (!text) {
      socket.emit('global_chat_error', { message: `Tin nhắn phải từ 1 đến ${MAX_TEXT_LENGTH} ký tự.` });
      return;
    }
    if (isRateLimited(socket.id, 'global')) {
      socket.emit('global_chat_error', { message: 'Bạn gửi tin quá nhanh, vui lòng chờ 2 giây.' });
      return;
    }
    const message: ChatMessage = { id: nextMessageId(), username, text, ts: Date.now() };
    pushHistory(globalHistory, message);
    io.emit('global_chat_message', message);
  });

  // Vào xem một phòng: kỳ thủ của phòng nhận vai 'player', người còn lại
  // (kể cả khách chưa đăng nhập) là 'spectator' chỉ xem chat + trạng thái cơ bản.
  socket.on('spectate_room', (data: { roomId?: unknown }) => {
    const roomId = typeof data?.roomId === 'string' ? data.roomId : '';
    const room = roomId ? matchmakingManager.getRoom(roomId) : undefined;
    if (!room) {
      socket.emit('room_chat_error', { message: 'Phòng đấu không tồn tại hoặc đã kết thúc.' });
      return;
    }
    const user = socket.data.user;
    const isPlayer = !!user && !!user.userId &&
      (user.userId === room.playerWhite.userId || user.userId === room.playerBlack?.userId);
    if (isPlayer) {
      socket.join(roomId);
    } else {
      socket.join(`spectate:${roomId}`);
    }
    socket.emit('spectate_joined', {
      roomId,
      role: isPlayer ? 'player' : 'spectator',
      status: room.status,
      variant: room.variant,
      playerWhite: { username: room.playerWhite.username, elo: room.playerWhite.elo },
      playerBlack: room.playerBlack
        ? { username: room.playerBlack.username, elo: room.playerBlack.elo }
        : null,
      turn: room.turn,
      moveCount: room.moves.length,
    });
    socket.emit('room_chat_history', { roomId, messages: [...roomHistory(roomId)] });
  });

  socket.on('room_chat_send', async (data: { roomId?: unknown; text?: unknown }) => {
    const roomId = typeof data?.roomId === 'string' ? data.roomId : '';
    const room = roomId ? matchmakingManager.getRoom(roomId) : undefined;
    if (!room) {
      socket.emit('room_chat_error', { message: 'Phòng đấu không tồn tại hoặc đã kết thúc.' });
      return;
    }
    const user = socket.data.user;
    const isPlayer = !!user && !!user.userId &&
      (user.userId === room.playerWhite.userId || user.userId === room.playerBlack?.userId);
    if (!isPlayer) {
      socket.emit('room_chat_error', { message: 'Chỉ hai kỳ thủ trong ván mới chat được, khán giả chỉ xem.' });
      return;
    }
    const username = user.userId === room.playerWhite.userId
      ? room.playerWhite.username
      : room.playerBlack!.username;
    const text = cleanText(data?.text);
    if (!text) {
      socket.emit('room_chat_error', { message: `Tin nhắn phải từ 1 đến ${MAX_TEXT_LENGTH} ký tự.` });
      return;
    }
    if (isRateLimited(socket.id, roomId)) {
      socket.emit('room_chat_error', { message: 'Bạn gửi tin quá nhanh, vui lòng chờ 2 giây.' });
      return;
    }
    const message: ChatMessage & { roomId: string } = {
      id: nextMessageId(), roomId, username, text, ts: Date.now(),
    };
    pushHistory(roomHistory(roomId), message);
    io.to(roomId).to(`spectate:${roomId}`).emit('room_chat_message', message);
  });

  socket.on('disconnect', () => {
    for (const key of [...lastSentAt.keys()]) {
      if (key.startsWith(`${socket.id}:`)) lastSentAt.delete(key);
    }
  });
}
