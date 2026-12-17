import { Response } from 'express';
import { prisma } from '../utils/prisma.js';
import { AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { matchmakingManager } from '../services/matchmakingService.js';

// Thách đấu hẹn giờ v1 (2026-12-17): bảng tự tạo lần đầu chạy như user_streaks.
// Cược Danh Vọng CHỈ ghi nhận/hiển thị, KHÔNG trừ/cộng điểm hay Elo ở bản này.
// Bỏ cuộc (no-show quá 5 phút) chỉ ghi trạng thái + người thắng danh nghĩa.
const VARIANTS = ['kb', 'n', 't', 'g'];
const STAKES = [0, 50, 100];
let tableReady = false;

async function ensureTable() {
  if (tableReady) return;
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS scheduled_challenges (
       id SERIAL PRIMARY KEY,
       challenger_id INT NOT NULL,
       opponent_id INT,
       variant TEXT NOT NULL DEFAULT 'kb',
       stake INT NOT NULL DEFAULT 0,
       scheduled_at TIMESTAMPTZ NOT NULL,
       status TEXT NOT NULL DEFAULT 'open',
       challenger_ready_at TIMESTAMPTZ,
       opponent_ready_at TIMESTAMPTZ,
       room_code TEXT,
       winner_id INT,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`
  );
  tableReady = true;
}

interface ChallengeRow {
  id: number; challenger_id: number; opponent_id: number | null;
  variant: string; stake: number; scheduled_at: Date | string; status: string;
  challenger_ready_at: Date | string | null; opponent_ready_at: Date | string | null;
  room_code: string | null; winner_id: number | null;
  challenger_name: string | null; opponent_name: string | null;
}

const SELECT = `SELECT c.*, cu.username AS challenger_name, ou.username AS opponent_name
  FROM scheduled_challenges c
  LEFT JOIN users cu ON cu.id = c.challenger_id
  LEFT JOIN users ou ON ou.id = c.opponent_id`;

function shape(r: ChallengeRow) {
  return {
    id: r.id, challengerId: r.challenger_id, opponentId: r.opponent_id,
    challengerName: r.challenger_name, opponentName: r.opponent_name,
    variant: r.variant, stake: r.stake,
    scheduledAt: new Date(r.scheduled_at).toISOString(), status: r.status,
    challengerReady: !!r.challenger_ready_at, opponentReady: !!r.opponent_ready_at,
    roomCode: r.room_code, winnerId: r.winner_id,
    serverNow: new Date().toISOString(),
  };
}

// Chuyển trạng thái lười khi đọc: quá giờ + 5 phút mà chưa có phòng.
async function refresh(r: ChallengeRow): Promise<ChallengeRow> {
  // Tự hồi phòng chết: phòng đấu chỉ nằm trong RAM máy chủ, khởi động lại
  // (mỗi lần cập nhật Render) hoặc chủ phòng rớt quá 20s là phòng mất, nhưng
  // DB vẫn giữ room_code cũ -> đối thủ bấm vào mã chết mãi không được.
  // Mã không còn sống thì trả thách đấu về 'accepted' + xóa mã, phía người
  // thách đang mở trang sẽ tự tạo phòng mới và lưu mã mới. Ván đã vào đấu
  // thật thì trạng thái đã chuyển 'playing' lúc đối thủ vào phòng (gameSocket)
  // nên không bị hồi nhầm sau khi ván kết thúc và phòng bị xóa.
  if (r.status === 'room_created' && r.room_code && !matchmakingManager.hasRoomCode(r.room_code)) {
    await prisma.$executeRawUnsafe(
      `UPDATE scheduled_challenges SET status='accepted', room_code=NULL, updated_at=now()
       WHERE id=$1 AND status='room_created' AND room_code=$2`, r.id, r.room_code);
    r.status = 'accepted'; r.room_code = null;
  }
  const deadline = new Date(r.scheduled_at).getTime() + 5 * 60 * 1000;
  if (Date.now() <= deadline) return r;
  if (r.status === 'open') {
    await prisma.$executeRawUnsafe(
      `UPDATE scheduled_challenges SET status='expired', updated_at=now() WHERE id=$1 AND status='open'`, r.id);
    r.status = 'expired';
  } else if (r.status === 'accepted') {
    const cr = !!r.challenger_ready_at, orr = !!r.opponent_ready_at;
    if (cr && !orr) {
      await prisma.$executeRawUnsafe(
        `UPDATE scheduled_challenges SET status='forfeit', winner_id=$2, updated_at=now() WHERE id=$1 AND status='accepted'`,
        r.id, r.challenger_id);
      r.status = 'forfeit'; r.winner_id = r.challenger_id;
    } else if (orr && !cr) {
      await prisma.$executeRawUnsafe(
        `UPDATE scheduled_challenges SET status='forfeit', winner_id=$2, updated_at=now() WHERE id=$1 AND status='accepted'`,
        r.id, r.opponent_id);
      r.status = 'forfeit'; r.winner_id = r.opponent_id;
    } else if (!cr && !orr) {
      await prisma.$executeRawUnsafe(
        `UPDATE scheduled_challenges SET status='expired', updated_at=now() WHERE id=$1 AND status='accepted'`, r.id);
      r.status = 'expired';
    }
    // Cả hai đã sẵn sàng mà chưa tạo phòng: giữ 'accepted' để vẫn vào được.
  }
  return r;
}

async function load(id: number): Promise<ChallengeRow | null> {
  const rows = await prisma.$queryRawUnsafe<ChallengeRow[]>(SELECT + ' WHERE c.id = $1::int', id);
  return rows[0] ? refresh(rows[0]) : null;
}

export class ChallengeController {
  static async create(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      const variant = VARIANTS.includes(req.body?.variant) ? req.body.variant : 'kb';
      const stake = STAKES.includes(Number(req.body?.stake)) ? Number(req.body.stake) : 0;
      const when = new Date(req.body?.scheduledAt || '');
      const now = Date.now();
      if (isNaN(when.getTime()) || when.getTime() < now + 60 * 1000) {
        return res.status(400).json({ error: 'Giờ đấu phải ở tương lai (ít nhất sau 1 phút).' });
      }
      if (when.getTime() > now + 7 * 24 * 3600 * 1000) {
        return res.status(400).json({ error: 'Chỉ hẹn tối đa 7 ngày tới.' });
      }
      await ensureTable();
      const rows = await prisma.$queryRawUnsafe<ChallengeRow[]>(
        `INSERT INTO scheduled_challenges (challenger_id, variant, stake, scheduled_at)
         VALUES ($1::int, $2::text, $3::int, $4::timestamptz) RETURNING id`, userId, variant, stake, when.toISOString());
      const full = await load(rows[0].id);
      return res.json(shape(full!));
    } catch (e) {
      console.error('[Challenge] create error', e);
      return res.status(500).json({ error: 'Không tạo được thách đấu.' });
    }
  }

  static async mine(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      await ensureTable();
      const rows = await prisma.$queryRawUnsafe<ChallengeRow[]>(
        SELECT + ' WHERE c.challenger_id = $1::int OR c.opponent_id = $1::int ORDER BY c.scheduled_at DESC LIMIT 20', userId);
      const out = [];
      for (const r of rows) out.push(shape(await refresh(r)));
      return res.json({ challenges: out });
    } catch (e) {
      console.error('[Challenge] mine error', e);
      return res.status(500).json({ error: 'Không đọc được danh sách thách đấu.' });
    }
  }

  static async get(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user?.userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      await ensureTable();
      const row = await load(Number(req.params.id));
      if (!row) return res.status(404).json({ error: 'Không tìm thấy thách đấu.' });
      return res.json(shape(row));
    } catch (e) {
      console.error('[Challenge] get error', e);
      return res.status(500).json({ error: 'Không đọc được thách đấu.' });
    }
  }

  static async accept(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      await ensureTable();
      const row = await load(Number(req.params.id));
      if (!row) return res.status(404).json({ error: 'Không tìm thấy thách đấu.' });
      if (row.challenger_id === userId) return res.status(400).json({ error: 'Đây là thách đấu của chính bạn.' });
      if (row.status !== 'open') return res.status(400).json({ error: 'Thách đấu này đã có người nhận hoặc đã hết hạn.' });
      const upd = await prisma.$executeRawUnsafe(
        `UPDATE scheduled_challenges SET opponent_id=$2, status='accepted', updated_at=now()
         WHERE id=$1 AND status='open'`, row.id, userId);
      if (!upd) return res.status(400).json({ error: 'Thách đấu vừa có người nhận trước.' });
      return res.json(shape((await load(row.id))!));
    } catch (e) {
      console.error('[Challenge] accept error', e);
      return res.status(500).json({ error: 'Không nhận được thách đấu.' });
    }
  }

  static async ready(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      await ensureTable();
      const row = await load(Number(req.params.id));
      if (!row) return res.status(404).json({ error: 'Không tìm thấy thách đấu.' });
      if (row.status !== 'accepted' && row.status !== 'room_created') {
        return res.status(400).json({ error: 'Thách đấu chưa sẵn sàng để điểm danh.' });
      }
      const col = row.challenger_id === userId ? 'challenger_ready_at'
        : row.opponent_id === userId ? 'opponent_ready_at' : null;
      if (!col) return res.status(403).json({ error: 'Bạn không thuộc thách đấu này.' });
      // Điểm danh mở từ 5 phút trước giờ đấu (sớm hơn vẫn ghi nhận cho tiện).
      await prisma.$executeRawUnsafe(
        `UPDATE scheduled_challenges SET ${col}=now(), updated_at=now() WHERE id=$1`, row.id);
      // Cả hai đã sẵn sàng -> đấu ngay lập tức, không chờ giờ hẹn/nút bấm thêm.
      await prisma.$executeRawUnsafe(
        `UPDATE scheduled_challenges SET scheduled_at=now(), updated_at=now()
         WHERE id=$1::int AND status='accepted'
           AND challenger_ready_at IS NOT NULL AND opponent_ready_at IS NOT NULL`, row.id);
      return res.json(shape((await load(row.id))!));
    } catch (e) {
      console.error('[Challenge] ready error', e);
      return res.status(500).json({ error: 'Không điểm danh được.' });
    }
  }

  // Đấu ngay: cả hai đã điểm danh thì kéo giờ đấu về hiện tại, luồng tới-giờ tự tạo phòng.
  static async startNow(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      await ensureTable();
      const row = await load(Number(req.params.id));
      if (!row) return res.status(404).json({ error: 'Không tìm thấy thách đấu.' });
      if (row.challenger_id !== userId && row.opponent_id !== userId) {
        return res.status(403).json({ error: 'Bạn không thuộc thách đấu này.' });
      }
      if (row.status !== 'accepted') {
        return res.status(400).json({ error: 'Thách đấu chưa ở trạng thái đấu ngay được.' });
      }
      if (!row.challenger_ready_at || !row.opponent_ready_at) {
        return res.status(400).json({ error: 'Cả hai cùng bấm Sẵn sàng rồi mới đấu ngay được.' });
      }
      await prisma.$executeRawUnsafe(
        `UPDATE scheduled_challenges SET scheduled_at=now(), updated_at=now()
         WHERE id=$1::int AND status='accepted'
           AND challenger_ready_at IS NOT NULL AND opponent_ready_at IS NOT NULL`, row.id);
      return res.json(shape((await load(row.id))!));
    } catch (e) {
      console.error('[Challenge] startNow error', e);
      return res.status(500).json({ error: 'Không bắt đầu đấu ngay được.' });
    }
  }

  static async room(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      const code = String(req.body?.roomCode || '').trim().toUpperCase();
      if (!/^KB-[A-Z0-9]{3,8}$/.test(code)) return res.status(400).json({ error: 'Mã phòng không hợp lệ.' });
      await ensureTable();
      const row = await load(Number(req.params.id));
      if (!row) return res.status(404).json({ error: 'Không tìm thấy thách đấu.' });
      if (row.challenger_id !== userId) return res.status(403).json({ error: 'Chỉ người thách mới tạo phòng.' });
      if (row.status !== 'accepted' && row.status !== 'room_created') {
        return res.status(400).json({ error: 'Thách đấu không ở trạng thái tạo phòng được.' });
      }
      await prisma.$executeRawUnsafe(
        `UPDATE scheduled_challenges SET room_code=$2, status='room_created', updated_at=now() WHERE id=$1`,
        row.id, code);
      return res.json(shape((await load(row.id))!));
    } catch (e) {
      console.error('[Challenge] room error', e);
      return res.status(500).json({ error: 'Không lưu được mã phòng.' });
    }
  }

  static async cancel(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      await ensureTable();
      const upd = await prisma.$executeRawUnsafe(
        `UPDATE scheduled_challenges SET status='cancelled', updated_at=now()
         WHERE id=$1 AND challenger_id=$2 AND status IN ('open','accepted')`,
        Number(req.params.id), userId);
      if (!upd) return res.status(400).json({ error: 'Không hủy được thách đấu này.' });
      return res.json(shape((await load(Number(req.params.id)))!));
    } catch (e) {
      console.error('[Challenge] cancel error', e);
      return res.status(500).json({ error: 'Không hủy được thách đấu.' });
    }
  }
}
