import { Server, Socket } from 'socket.io';
import { verifyToken } from '../utils/jwt.js';
import { matchmakingManager } from '../services/matchmakingService.js';
import { analyzeMatchWithGemini } from '../services/aiService.js';
import { publishMatchToBlogger } from '../services/bloggerService.js';
import { XiangqiEngine } from '../services/xiangqiEngine.js';
import { prisma } from '../utils/prisma.js';
import { onlineTracker } from '../services/onlineTracker.js';
import { registerChatHandlers } from './chatSocket.js';

// Giới hạn đoán mã phòng: tối đa 5 lần nhập sai mã / phút / socket.
// Đếm CHỈ khi mã không tồn tại (lỗi 'Mã phòng không tồn tại...'), không đếm
// các lỗi khác (đang trong trận, phòng đầy...) để không khóa oan người chơi
// nhập đúng mã nhưng gặp lỗi khác. Thông báo lỗi không bao giờ lộ mã đúng.
const ROOM_CODE_MAX_WRONG_ATTEMPTS = 5;
const ROOM_CODE_ATTEMPT_WINDOW_MS = 60 * 1000;
const roomCodeWrongAttempts = new Map<string, { count: number; windowStart: number }>();

function isRoomCodeGuessBlocked(socketId: string): boolean {
  const record = roomCodeWrongAttempts.get(socketId);
  if (!record) return false;
  if (Date.now() - record.windowStart >= ROOM_CODE_ATTEMPT_WINDOW_MS) {
    roomCodeWrongAttempts.delete(socketId);
    return false;
  }
  return record.count >= ROOM_CODE_MAX_WRONG_ATTEMPTS;
}

function recordWrongRoomCodeGuess(socketId: string): void {
  const now = Date.now();
  const record = roomCodeWrongAttempts.get(socketId);
  if (!record || now - record.windowStart >= ROOM_CODE_ATTEMPT_WINDOW_MS) {
    roomCodeWrongAttempts.set(socketId, { count: 1, windowStart: now });
  } else {
    record.count += 1;
  }
}

export function setupGameSocket(io: Server): void {
  // Cho phép cả Kỳ thủ (có token) và Lữ khách (chưa có token) kết nối để nhận thông tin trực tuyến
  io.use((socket: Socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (token && typeof token === 'string') {
      const payload = verifyToken(token);
      if (payload) {
        socket.data.user = payload;
      } else {
        socket.data.user = null;
      }
    } else {
      socket.data.user = null;
    }
    next();
  });

  const broadcastPublicRooms = () => {
    const rooms = matchmakingManager.getPublicWaitingRooms();
    io.emit('public_rooms_list', rooms);
  };

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user;

    // Ghi nhận số lượng người online: Kỳ thủ (nếu đã đăng nhập) hoặc Lữ khách (nếu chưa đăng nhập)
    if (user && user.userId) {
      onlineTracker.addMember(user.userId, socket.id);
    } else {
      onlineTracker.addGuest(socket.id);
    }

    // Phát thông báo số lượng người trực tuyến tới toàn bộ máy khách
    io.emit('online_stats', onlineTracker.getStats());

    // Cho phép máy khách cập nhật xác thực sau khi đăng nhập mà không cần ngắt kết nối
    socket.on('auth_identify', (token: string) => {
      if (token && typeof token === 'string') {
        const payload = verifyToken(token);
        if (payload) {
          socket.data.user = payload;
          onlineTracker.addMember(payload.userId, socket.id);
          io.emit('online_stats', onlineTracker.getStats());
        }
      }
    });

    // Send public waiting rooms list immediately on connection
    socket.emit('public_rooms_list', matchmakingManager.getPublicWaitingRooms());

    // Chat toàn trang + chat trong ván (khán giả chỉ xem)
    registerChatHandlers(io, socket);

    // Tự động khôi phục hoặc đưa người chơi vào đúng phòng đấu đang tham gia (Task 5 Reconnection)
    if (user && user.userId) {
      const activeRoom = matchmakingManager.getUserActiveRoom(user.userId);
      if (activeRoom) {
        if (activeRoom.status === 'WAITING' && activeRoom.playerWhite.userId === user.userId) {
          activeRoom.playerWhite.socketId = socket.id;
          socket.join(activeRoom.roomId);
          socket.emit('room_created', {
            roomCode: activeRoom.roomCode,
            isPrivate: activeRoom.isPrivate || false,
            variant: activeRoom.variant,
            message: `Đã khôi phục phòng chờ thành công! Mã: ${activeRoom.roomCode}`,
          });
          broadcastPublicRooms();
        } else if (activeRoom.status === 'PLAYING' && activeRoom.playerBlack) {
          if (activeRoom.playerWhite.userId === user.userId) activeRoom.playerWhite.socketId = socket.id;
          if (activeRoom.playerBlack.userId === user.userId) activeRoom.playerBlack.socketId = socket.id;
          socket.join(activeRoom.roomId);

          socket.emit('match_found', {
            roomId: activeRoom.roomId,
            roomCode: activeRoom.roomCode,
            variant: activeRoom.variant,
            initialPieces: activeRoom.initialPieces,
            fen: activeRoom.fen,
            turn: activeRoom.turn,
            movesHistory: activeRoom.moves,
            playerWhite: activeRoom.playerWhite,
            playerBlack: activeRoom.playerBlack,
            isReconnect: true,
          });
        }
      }
    }

    // Request public rooms list
    socket.on('get_public_rooms', () => {
      socket.emit('public_rooms_list', matchmakingManager.getPublicWaitingRooms());
    });

    // 1. Ghép trận tự động (Lọc theo Thể loại cờ variant & lấy user info từ DB - Task 3)
    socket.on('join_matchmaking', async (data: { variant?: string }) => {
      if (!user || !user.userId) {
        socket.emit('game_error', { message: 'Vui lòng đăng nhập tài khoản để tham gia ghép trận online.' });
        return;
      }

      const variant = data?.variant || 'n';

      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: user.userId },
          select: { id: true, username: true, elo: true, level: true },
        });

        if (!dbUser) {
          socket.emit('game_error', { message: 'Không tìm thấy dữ liệu người dùng trong hệ thống.' });
          return;
        }

        const result = matchmakingManager.addToQueue({
          socketId: socket.id,
          userId: dbUser.id,
          username: dbUser.username,
          elo: dbUser.elo,
          level: dbUser.level,
          variant,
          joinedAt: Date.now(),
        });

        if (result.error) {
          socket.emit('game_error', { message: result.error });
          return;
        }

        if (result.matched && result.room && result.room.playerBlack) {
          const room = result.room;
          const playerBlack = result.room.playerBlack;

          const socketWhite = io.sockets.sockets.get(room.playerWhite.socketId);
          const socketBlack = io.sockets.sockets.get(playerBlack.socketId);

          if (socketWhite) socketWhite.join(room.roomId);
          if (socketBlack) socketBlack.join(room.roomId);

          io.to(room.roomId).emit('match_found', {
            roomId: room.roomId,
            roomCode: room.roomCode,
            variant: room.variant,
            initialPieces: room.initialPieces,
            fen: room.fen,
            turn: room.turn,
            movesHistory: room.moves,
            playerWhite: room.playerWhite,
            playerBlack,
          });
        } else {
          socket.emit('matchmaking_queued', { message: 'Đang tìm kiếm đối thủ phù hợp thể loại cờ đã chọn...' });
        }
      } catch (err) {
        console.error('[Socket Matchmaking Error]', err);
        socket.emit('game_error', { message: 'Lỗi máy chủ khi tham gia hàng đợi ghép trận.' });
      }
    });

    // 2. Tạo phòng theo mã (Công khai / Riêng tư + Variant - DB User authenticated - Task 3)
    socket.on('create_room', async (data: { isPrivate?: boolean; variant?: string; isTestMode?: boolean }) => {
      if (!user || !user.userId) {
        socket.emit('game_error', { message: 'Vui lòng đăng nhập tài khoản để lập kỳ đài online.' });
        return;
      }

      const isPrivate = !!data?.isPrivate;
      const variant = data?.variant || 'n';
      const isTestMode = !!data?.isTestMode;

      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: user.userId },
          select: { id: true, username: true, elo: true, level: true },
        });

        if (!dbUser) {
          socket.emit('game_error', { message: 'Không tìm thấy dữ liệu người dùng trong hệ thống.' });
          return;
        }

        const { roomCode, room } = matchmakingManager.createRoom({
          socketId: socket.id,
          userId: dbUser.id,
          username: dbUser.username,
          elo: dbUser.elo,
          level: dbUser.level,
          variant,
          joinedAt: Date.now(),
        }, isPrivate, variant, isTestMode);

        socket.join(room.roomId);

        socket.emit('room_created', {
          roomCode,
          isPrivate,
          variant,
          isTestMode,
          message: `Đã tạo ${isPrivate ? 'phòng riêng' : 'phòng chờ công khai'} thành công! Mã: ${roomCode}`,
        });

        if (!isPrivate) {
          broadcastPublicRooms();
        }
      } catch (err: any) {
        socket.emit('game_error', { message: err?.message || 'Lỗi khi tạo phòng đấu.' });
      }
    });

    // 3. Tham gia phòng theo mã (Task 3)
    socket.on('join_room_by_code', async (data: { roomCode: string }) => {
      if (!user || !user.userId) {
        socket.emit('game_error', { message: 'Vui lòng đăng nhập tài khoản để tham gia kỳ đài.' });
        return;
      }

      // Chuẩn hóa mã nhập vào; dùng data?. để không crash khi client emit
      // event rỗng (trước đây data.roomCode với data undefined sẽ ném TypeError).
      const code = typeof data?.roomCode === 'string' ? data.roomCode.trim() : '';
      if (!code) {
        socket.emit('game_error', { message: 'Vui lòng nhập mã phòng.' });
        return;
      }

      // Chặn đoán mã: quá 5 lần nhập sai mã / phút thì khóa 1 phút.
      if (isRoomCodeGuessBlocked(socket.id)) {
        socket.emit('game_error', { message: 'Bạn nhập sai mã phòng quá nhiều lần, vui lòng thử lại sau 1 phút.' });
        return;
      }

      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: user.userId },
          select: { id: true, username: true, elo: true, level: true },
        });

        if (!dbUser) {
          socket.emit('game_error', { message: 'Không tìm thấy dữ liệu người dùng trong hệ thống.' });
          return;
        }

        const result = matchmakingManager.joinRoomByCode(code, {
          socketId: socket.id,
          userId: dbUser.id,
          username: dbUser.username,
          elo: dbUser.elo,
          level: dbUser.level,
          variant: '',
          joinedAt: Date.now(),
        });

        if (!result.success || !result.room || !result.room.playerBlack) {
          // Chỉ đếm lần nhập SAI MÃ (chuỗi lỗi này phải khớp với
          // matchmakingService.joinRoomByCode); lỗi khác không tính.
          if (result.error === 'Mã phòng không tồn tại hoặc đã bị hủy.') {
            recordWrongRoomCodeGuess(socket.id);
          }
          socket.emit('game_error', { message: result.error || 'Không thể tham gia phòng này.' });
          return;
        }

        // Vào phòng thành công: xóa lịch sử đoán sai của socket này.
        roomCodeWrongAttempts.delete(socket.id);

        const room = result.room;
        const playerBlack = result.room.playerBlack;

        // Nếu phòng này thuộc một thách đấu hẹn giờ: đánh dấu 'playing' để
        // cơ chế tự hồi phòng chết (challengeController.refresh) không trả
        // thách đấu về 'accepted' sau khi ván xong và phòng bị xóa khỏi RAM.
        prisma.$executeRawUnsafe(
          `UPDATE scheduled_challenges SET status='playing', updated_at=now()
           WHERE room_code=$1 AND status='room_created'`, room.roomCode
        ).catch(() => { /* bảng thách đấu chưa tạo thì bỏ qua */ });
        const socketWhite = io.sockets.sockets.get(room.playerWhite.socketId);
        const socketBlack = io.sockets.sockets.get(playerBlack.socketId);

        if (socketWhite) socketWhite.join(room.roomId);
        if (socketBlack) socketBlack.join(room.roomId);

        io.to(room.roomId).emit('match_found', {
          roomId: room.roomId,
          roomCode: room.roomCode,
          variant: room.variant,
          initialPieces: room.initialPieces,
          fen: room.fen,
          turn: room.turn,
          movesHistory: room.moves,
          isTestMode: !!room.isTestMode,
          playerWhite: { ...room.playerWhite, exp: Number(room.playerWhite.exp || 0) },
          playerBlack: { ...playerBlack, exp: Number(playerBlack.exp || 0) },
        });

        broadcastPublicRooms();
      } catch (err: any) {
        socket.emit('game_error', { message: 'Lỗi khi tham gia phòng đấu.' });
      }
    });

    // 4. Hủy tìm trận (Fix Task 2)
    socket.on('cancel_matchmaking', () => {
      if (user && user.userId) {
        matchmakingManager.removeFromQueue(user.userId);
      }
      matchmakingManager.removeFromQueue(socket.id);
      socket.emit('matchmaking_cancelled', { message: 'Đã hủy tìm kiếm trận.' });
    });

    // 5. Nước đi cờ (Server-side Rule Validation & FEN Calculation - Task 1)
    socket.on('make_move', async (data: { roomId: string; move: { from: string; to: string } }) => {
      const { roomId, move } = data;
      const room = matchmakingManager.getRoom(roomId);

      if (!room || room.status !== 'PLAYING' || !room.playerBlack) {
        socket.emit('game_error', { message: 'Phòng đấu không tồn tại hoặc đã kết thúc.' });
        return;
      }

      const isRedPlayer = socket.id === room.playerWhite.socketId || (user && user.userId === room.playerWhite.userId);
      const isBlackPlayer = socket.id === room.playerBlack.socketId || (user && user.userId === room.playerBlack.userId);

      if (!isRedPlayer && !isBlackPlayer) {
        socket.emit('game_error', { message: 'Bạn không phải người chơi trong phòng đấu này.' });
        return;
      }

      if ((room.turn === 'RED' && !isRedPlayer) || (room.turn === 'BLACK' && !isBlackPlayer)) {
        socket.emit('game_error', { message: 'Chưa đến lượt đi của bạn.' });
        return;
      }

      if (!room.engine) {
        room.engine = new XiangqiEngine(matchmakingManager.INITIAL_XIANGQI_FEN, room.variant, room.initialPieces);
      }

      const turnColor = room.turn === 'RED' ? 'r' : 'b';
      const moveResult = room.engine.validateMove(move, turnColor, room.variant);

      if (!moveResult.valid) {
        socket.emit('game_error', { message: moveResult.error || 'Nước đi không hợp lệ theo luật cờ máy chủ.' });
        return;
      }

      const moveNotation = moveResult.formattedNotation || `${move.from}-${move.to}`;
      room.moves.push(moveNotation);
      room.fen = room.engine.getFen();
      room.turn = room.engine.turn;

      io.to(roomId).emit('move_made', {
        move: { from: move.from, to: move.to },
        nextFen: room.fen,
        turn: room.turn,
        movesHistory: room.moves,
      });

      if (moveResult.isKingCaptured) {
        const winnerId = turnColor === 'r' ? room.playerWhite.userId : room.playerBlack.userId;
        await processGameOver(room, winnerId, 'Bắt Tướng');
        return;
      }
    });

    const processGameOver = async (room: any, winnerId: number | null, reason: string) => {
      const roomId = room.roomId;
      const savedMoves = [...room.moves];
      const playerWhite = room.playerWhite;
      const playerBlack = room.playerBlack;
      const variant = room.variant;

      const finished = await matchmakingManager.finishGame(roomId, winnerId, reason);
      if (!finished) {
        return; // Already finished or inactive
      }

      io.to(roomId).emit('game_ended', {
        winnerId,
        reason,
        stats: finished.stats,
      });

      // Tự động kích hoạt AI sinh bài viết Sa Trường & Đăng bài Blogger phục vụ đẩy SEO:
      // - Ghép trận 2 người PvP Online: >= 90 nước
      // - Chơi với Bot (Máy): >= 120 nước
      const isBotMatch = !playerBlack || (playerBlack.username && (playerBlack.username.toLowerCase().includes('máy') || playerBlack.username.toLowerCase().includes('bot')));
      const minPlies = isBotMatch ? 120 : 90;

      if (savedMoves.length >= minPlies && !room.isTestMode) {
        const whiteName = playerWhite.username || 'Đỏ';
        const blackName = playerBlack ? (playerBlack.username || 'Đen') : 'Máy (AI)';
        let winnerName = 'Hòa';
        let loserName = 'Hòa';

        if (winnerId === playerWhite.userId) {
          winnerName = whiteName;
          loserName = blackName;
        } else if (playerBlack && winnerId === playerBlack.userId) {
          winnerName = blackName;
          loserName = whiteName;
        }

        const variantCode = (variant || 'kb').toLowerCase();
        let variantName = 'Cờ Tướng Kỳ Biến';
        if (variantCode === 'n') variantName = 'Cờ Tướng Truyền Thống';
        else if (variantCode === 't') variantName = 'Cờ Úp Truyền Thống';
        else if (variantCode === 'g') variantName = 'Cờ Úp Gián Điệp';

        analyzeMatchWithGemini(savedMoves, whiteName, blackName, winnerName, loserName, reason || 'Chiếu Bí', variantCode)
          .then((aiResult) => {
            if (aiResult) {
              return publishMatchToBlogger(`match_${Date.now()}`, whiteName, blackName, savedMoves, aiResult, variantName, variantCode);
            }
          })
          .catch((err) => console.error('[Socket AI Blog Post Error]', err));
      }
    };

    // 6. Resign (Đầu hàng)
    socket.on('resign', async (data: { roomId: string }) => {
      const { roomId } = data;
      const room = matchmakingManager.getRoom(roomId);
      if (!room || room.status !== 'PLAYING' || !room.playerBlack) {
        socket.emit('game_error', { message: 'Phòng đấu không tồn tại hoặc đã kết thúc.' });
        return;
      }

      const isRedPlayer = socket.id === room.playerWhite.socketId || (user && user.userId === room.playerWhite.userId);
      const isBlackPlayer = socket.id === room.playerBlack.socketId || (user && user.userId === room.playerBlack.userId);

      if (!isRedPlayer && !isBlackPlayer) {
        socket.emit('game_error', { message: 'Bạn không phải người chơi trong phòng đấu này.' });
        return;
      }

      const winnerId = isRedPlayer ? room.playerBlack.userId : room.playerWhite.userId;
      await processGameOver(room, winnerId, 'Đầu hàng');
    });

    // 7. Kết thúc ván cờ (Server Verified Game Over)
    socket.on('game_over', async (data: { roomId: string; winnerId?: number | null; reason?: string }) => {
      const { roomId } = data;
      const room = matchmakingManager.getRoom(roomId);

      if (!room || room.status !== 'PLAYING' || !room.playerBlack) {
        socket.emit('game_error', { message: 'Phòng đấu không tồn tại hoặc đã kết thúc.' });
        return;
      }

      const isRedPlayer = socket.id === room.playerWhite.socketId || (user && user.userId === room.playerWhite.userId);
      const isBlackPlayer = socket.id === room.playerBlack.socketId || (user && user.userId === room.playerBlack.userId);

      if (!isRedPlayer && !isBlackPlayer) {
        socket.emit('game_error', { message: 'Bạn không phải người chơi trong phòng đấu này.' });
        return;
      }

      let verifiedWinnerId: number | null = null;
      if (data.winnerId === room.playerWhite.userId || data.winnerId === room.playerBlack.userId) {
        verifiedWinnerId = data.winnerId;
      }

      const verifiedReason = data.reason || 'Chiếu Bí';
      await processGameOver(room, verifiedWinnerId, verifiedReason);
    });

    socket.on('disconnect', () => {
      roomCodeWrongAttempts.delete(socket.id);
      onlineTracker.removeSocket(socket.id);
      io.emit('online_stats', onlineTracker.getStats());
      matchmakingManager.handleSocketDisconnect(socket.id, broadcastPublicRooms);
    });
  });
}
