import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import type { AuthenticatedRequest } from '../middlewares/authMiddleware.js';

/**
 * PuzzleController — phục vụ kho thế cờ từ backend/db_puzzles_dump.json.
 *
 * Dump hiện có 30 thế PUBLISHED, tất cả tier EASY, mỗi thế gồm
 * solution_tree_parsed { root_fen, branches[], traps[] }:
 *  - branch: { move, is_correct, is_win?, win_comment?, replies?[] }
 *  - reply:  { reply_move, reply_fen, next_moves[] } (branch của lượt kế)
 *  - trap:   { wrong_move, punish_move, defeat_reason }
 *
 * Session giải thế giữ trong bộ nhớ tiến trình (mất khi restart/redeploy —
 * người chơi bấm "Đánh Lại" tạo phiên mới). Không ghi DB, không cộng EXP thật.
 * Response danh sách/chi tiết KHÔNG chứa solution tree.
 */

interface SolutionBranch {
  move: string;
  is_correct?: boolean;
  is_win?: boolean;
  win_comment?: string;
  replies?: SolutionReply[];
}

interface SolutionReply {
  reply_move: string;
  reply_fen?: string;
  next_moves?: SolutionBranch[];
}

interface SolutionTrap {
  wrong_move: string;
  punish_move?: string | null;
  defeat_reason?: string;
}

interface PuzzleRecord {
  id: number;
  title: string;
  fen: string;
  tier: string;
  status: string;
  order_index: number | null;
  description?: string | null;
  constraints?: unknown;
  upvote_count?: number;
  creator?: { username: string } | null;
  branches: SolutionBranch[];
  traps: SolutionTrap[];
}

interface PuzzleSession {
  sessionId: string;
  puzzleId: number;
  userId: number | null;
  currentFen: string;
  expected: SolutionBranch[];
  traps: SolutionTrap[];
  moves: string[];
  status: 'ACTIVE' | 'VICTORY' | 'DEFEAT';
  expiresAt: number;
}

const EXP_BY_TIER: Record<string, number> = { EASY: 10, MEDIUM: 15, HARD: 25, UGC: 10 };
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Nạp dữ liệu dump (lazy, cache một lần)
// ---------------------------------------------------------------------------

let cachedPuzzles: PuzzleRecord[] | null = null;

function dumpCandidatePaths(): string[] {
  const here = __dirname;
  const candidates = [
    process.env.PUZZLE_DUMP_PATH || '',
    // dist/controllers -> backend/db_puzzles_dump.json (Render: node dist/server.js)
    path.resolve(here, '../../db_puzzles_dump.json'),
    // src/controllers (dev ts-node) -> backend/db_puzzles_dump.json
    path.resolve(here, '../../../db_puzzles_dump.json'),
    path.resolve(process.cwd(), 'db_puzzles_dump.json'),
    path.resolve(process.cwd(), 'backend/db_puzzles_dump.json'),
  ];
  return [...new Set(candidates.filter(Boolean))];
}

function normalizeRecord(raw: any): PuzzleRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = Number(raw.id);
  if (!Number.isFinite(id) || !raw.fen || !raw.title) return null;

  let tree: any = raw.solution_tree_parsed ?? raw.solution_tree ?? null;
  if (typeof tree === 'string') {
    try {
      tree = JSON.parse(tree);
    } catch {
      tree = null;
    }
  }

  return {
    id,
    title: String(raw.title),
    fen: String(raw.fen),
    tier: String(raw.tier || 'EASY').toUpperCase(),
    status: String(raw.status || 'PUBLISHED').toUpperCase(),
    order_index: raw.order_index == null ? null : Number(raw.order_index),
    description: raw.description ?? null,
    constraints: raw.constraints ?? null,
    upvote_count: Number(raw.upvote_count || 0),
    creator: raw.creator?.username ? { username: String(raw.creator.username) } : null,
    branches: Array.isArray(tree?.branches) ? tree.branches : [],
    traps: Array.isArray(tree?.traps) ? tree.traps : [],
  };
}

function loadPuzzles(): PuzzleRecord[] {
  if (cachedPuzzles) return cachedPuzzles;

  for (const candidate of dumpCandidatePaths()) {
    try {
      if (!existsSync(candidate)) continue;
      const parsed = JSON.parse(readFileSync(candidate, 'utf8'));
      const items: any[] = Array.isArray(parsed) ? parsed : parsed?.puzzles || [];
      const records = items
        .map(normalizeRecord)
        .filter((p): p is PuzzleRecord => p !== null && p.status === 'PUBLISHED')
        .sort((a, b) => (a.order_index ?? a.id) - (b.order_index ?? b.id) || a.id - b.id);
      if (records.length > 0) {
        cachedPuzzles = records;
        console.log(`[Puzzle] Đã nạp ${records.length} thế cờ từ ${candidate}`);
        return cachedPuzzles;
      }
    } catch (err) {
      console.error(`[Puzzle] Không đọc được dump tại ${candidate}:`, err);
    }
  }

  console.error('[Puzzle] Không tìm thấy db_puzzles_dump.json — kho thế cờ trống.');
  cachedPuzzles = [];
  return cachedPuzzles;
}

/** Shape công khai cho frontend — tuyệt đối không kèm solution tree. */
function toPublicPuzzle(p: PuzzleRecord, tierOverride?: string) {
  const tier = tierOverride || p.tier;
  return {
    id: p.id,
    title: p.title,
    fen: p.fen,
    tier,
    status: p.status,
    order_index: p.order_index,
    description: p.description ?? null,
    constraints: p.constraints ?? null,
    exp_reward: EXP_BY_TIER[tier] ?? 10,
    is_solved: false,
    upvote_count: p.upvote_count ?? 0,
    creator: p.creator ?? null,
  };
}

function findPuzzle(idParam: string): PuzzleRecord | undefined {
  const id = Number(idParam);
  if (!Number.isFinite(id)) return undefined;
  return loadPuzzles().find((p) => p.id === id);
}

// ---------------------------------------------------------------------------
// Session bộ nhớ
// ---------------------------------------------------------------------------

const sessions = new Map<string, PuzzleSession>();

function pruneSessions(now = Date.now()): void {
  for (const [id, s] of sessions) {
    if (s.expiresAt <= now) sessions.delete(id);
  }
}

// ---------------------------------------------------------------------------
// Daily: chọn deterministic theo ngày
// ---------------------------------------------------------------------------

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function todayString(): string {
  // Ngày theo giờ Việt Nam (UTC+7) để "thế cờ hôm nay" khớp người chơi.
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function pickDaily(date: string) {
  const all = loadPuzzles();
  const chosen: ReturnType<typeof toPublicPuzzle>[] = [];
  const usedIds = new Set<number>();

  for (const tier of ['EASY', 'MEDIUM', 'HARD']) {
    let pool = all.filter((p) => p.tier === tier && !usedIds.has(p.id));
    // Dump hiện chỉ có EASY: slot MEDIUM/HARD lấy thế còn lại và gán nhãn
    // theo slot để UI daily hiển thị đủ Dễ/Vừa/Khó.
    if (pool.length === 0) pool = all.filter((p) => !usedIds.has(p.id));
    if (pool.length === 0) break;
    const picked = pool[hashSeed(`${date}:${tier}`) % pool.length];
    usedIds.add(picked.id);
    chosen.push(toPublicPuzzle(picked, tier));
  }
  return chosen;
}

function dailyPayload(date: string) {
  const puzzles = pickDaily(date);
  return {
    date,
    puzzles,
    progress: {
      solved_count: 0,
      total_count: puzzles.length,
      all_solved: false,
    },
  };
}

// ---------------------------------------------------------------------------
// UGC tối thiểu (bộ nhớ) — chưa có engine thẩm định/tạo thế thật
// ---------------------------------------------------------------------------

interface UgcDraft {
  puzzleId: string;
  title: string;
  description: string | null;
  fen: string;
  constraints: unknown;
  upvoteCount: number;
}

const ugcDrafts = new Map<string, UgcDraft>();
const ugcVotes = new Map<string, number>();

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

export const PuzzleController = {
  getPuzzles: async (req: Request, res: Response) => {
    const tier = String(req.query.tier || '').toUpperCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

    let list = loadPuzzles();
    if (tier) list = list.filter((p) => p.tier === tier);

    const total = list.length;
    const start = (page - 1) * limit;
    const puzzles = list.slice(start, start + limit).map((p) => toPublicPuzzle(p));

    res.json({
      success: true,
      data: {
        puzzles,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      puzzles,
    });
  },

  getDailyPuzzles: async (req: Request, res: Response) => {
    const requested = String(req.query.date || '');
    const date = isValidDateString(requested) ? requested : todayString();
    res.json({ success: true, data: dailyPayload(date) });
  },

  getDailyPuzzlesByDate: async (req: Request, res: Response) => {
    const requested = String(req.params.date || '');
    if (!isValidDateString(requested)) {
      res.status(400).json({ success: false, error: 'Ngày không hợp lệ (YYYY-MM-DD).' });
      return;
    }
    res.json({ success: true, data: dailyPayload(requested) });
  },

  // Admin-only (route đã chặn). Chỉ trả bộ thế hôm nay, KHÔNG tự đăng blog.
  publishDaily: async (_req: Request, res: Response) => {
    const data = dailyPayload(todayString());
    res.json({ success: true, data, message: 'Đã chọn bộ thế cờ hôm nay (chưa tự đăng bài blog).' });
  },

  getPuzzleById: async (req: Request, res: Response) => {
    const puzzle = findPuzzle(String(req.params.id));
    if (!puzzle) {
      res.status(404).json({ success: false, error: 'Không tìm thấy thế cờ.' });
      return;
    }
    res.json({ success: true, data: toPublicPuzzle(puzzle) });
  },

  startSession: async (req: AuthenticatedRequest, res: Response) => {
    const puzzle = findPuzzle(String(req.params.id));
    if (!puzzle) {
      res.status(404).json({ success: false, error: 'Không tìm thấy thế cờ.' });
      return;
    }
    if (puzzle.branches.length === 0) {
      res.status(422).json({ success: false, error: 'Thế cờ chưa có cây lời giải.' });
      return;
    }

    pruneSessions();
    const session: PuzzleSession = {
      sessionId: randomUUID(),
      puzzleId: puzzle.id,
      userId: req.user?.userId ?? null,
      currentFen: puzzle.fen,
      expected: puzzle.branches,
      traps: puzzle.traps,
      moves: [],
      status: 'ACTIVE',
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    sessions.set(session.sessionId, session);

    res.json({
      success: true,
      data: {
        sessionId: session.sessionId,
        puzzleId: puzzle.id,
        fen: puzzle.fen,
        currentFen: puzzle.fen,
        status: session.status,
        mode: req.body?.mode || 'TRADITIONAL',
        sessionType: req.body?.sessionType || 'RANKED',
        expiresAt: new Date(session.expiresAt).toISOString(),
      },
    });
  },

  submitMove: async (req: Request, res: Response) => {
    pruneSessions();
    const session = sessions.get(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ success: false, error: 'Phiên chơi không tồn tại hoặc đã hết hạn — hãy bấm "Đánh Lại".' });
      return;
    }
    if (session.status !== 'ACTIVE') {
      res.status(409).json({ success: false, error: 'Phiên chơi đã kết thúc — hãy bấm "Đánh Lại" để chơi lại.' });
      return;
    }

    const moveUci = String(req.body?.moveUci || req.body?.move || req.body?.uci || '')
      .trim()
      .toLowerCase();
    if (!/^[a-i][0-9][a-i][0-9]$/.test(moveUci)) {
      res.status(400).json({ success: false, error: 'Nước đi không hợp lệ.' });
      return;
    }

    session.moves.push(moveUci);
    const branch = session.expected.find(
      (b) => String(b.move).toLowerCase() === moveUci && b.is_correct !== false,
    );

    // Nước sai: bại trận, kèm nước phạt nếu trap có khai.
    if (!branch) {
      session.status = 'DEFEAT';
      const trap = session.traps.find((t) => String(t.wrong_move).toLowerCase() === moveUci);
      res.json({
        success: true,
        data: {
          status: 'DEFEAT',
          isCorrect: false,
          completed: true,
          currentFen: session.currentFen,
          punishMove: trap?.punish_move || null,
          computerReply: trap?.punish_move || null,
          defeatReason:
            trap?.defeat_reason || 'Nước đi không phải sát thủ quyết định. Đại hiệp đã thất thủ!',
        },
      });
      return;
    }

    const replies = Array.isArray(branch.replies) ? branch.replies : [];

    // Nước đúng và kết thúc cây: thắng.
    if (branch.is_win || replies.length === 0) {
      session.status = 'VICTORY';
      const puzzle = findPuzzle(String(session.puzzleId));
      res.json({
        success: true,
        data: {
          status: 'VICTORY',
          isCorrect: true,
          completed: true,
          currentFen: session.currentFen,
          winComment: branch.win_comment || 'Sát cục tuyệt diệu! Đại hiệp phá giải thành công!',
          // EXP chỉ hiển thị, chưa ghi DB/cộng vào tài khoản.
          expGained: EXP_BY_TIER[puzzle?.tier || 'EASY'] ?? 10,
          isFirstClear: true,
          isDailyAllClear: false,
          dailyBonusExp: 0,
          newTotalExp: null,
          newLevel: null,
          rankTitle: null,
        },
      });
      return;
    }

    // Nước đúng, máy đáp trả theo nhánh đầu tiên của cây lời giải.
    const reply = replies[0];
    session.currentFen = reply.reply_fen || session.currentFen;
    session.expected = Array.isArray(reply.next_moves) ? reply.next_moves : [];
    session.expiresAt = Date.now() + SESSION_TTL_MS;

    res.json({
      success: true,
      data: {
        status: 'CONTINUE',
        isCorrect: true,
        completed: false,
        computerReply: reply.reply_move,
        currentFen: session.currentFen,
      },
    });
  },

  // --- UGC tối thiểu -------------------------------------------------------
  createUgcDraft: async (req: Request, res: Response) => {
    const { title, description, fen, constraints } = req.body || {};
    if (!title || !fen) {
      res.status(400).json({ success: false, error: 'Thiếu tên thế cờ hoặc FEN.' });
      return;
    }
    const draft: UgcDraft = {
      puzzleId: randomUUID(),
      title: String(title),
      description: description ? String(description) : null,
      fen: String(fen),
      constraints: constraints ?? null,
      upvoteCount: 0,
    };
    ugcDrafts.set(draft.puzzleId, draft);
    res.json({ success: true, data: { puzzleId: draft.puzzleId, id: draft.puzzleId, title: draft.title, fen: draft.fen } });
  },

  startUgcVerification: async (req: Request, res: Response) => {
    const draft = ugcDrafts.get(String(req.params.id));
    if (!draft) {
      res.status(404).json({ success: false, error: 'Không tìm thấy bản thảo thế cờ.' });
      return;
    }
    res.json({
      success: true,
      data: { sessionId: randomUUID(), puzzleId: draft.puzzleId, fen: draft.fen, currentFen: draft.fen },
    });
  },

  // Chưa có engine thẩm định UGC: trả DEFEAT đúng shape để frontend không lỗi.
  submitUgcVerifyMove: async (_req: Request, res: Response) => {
    res.json({
      success: true,
      data: {
        status: 'DEFEAT',
        isCorrect: false,
        completed: true,
        computerReply: null,
        currentFen: null,
        defeatReason: 'Máy chủ chưa bật thẩm định thế cờ tự tạo',
      },
    });
  },

  publishUgcPuzzle: async (req: Request, res: Response) => {
    const draft = ugcDrafts.get(String(req.params.id));
    if (!draft) {
      res.status(404).json({ success: false, error: 'Không tìm thấy bản thảo thế cờ.' });
      return;
    }
    res.status(501).json({
      success: false,
      error: 'Xuất bản thế cờ tự tạo chưa được bật trên máy chủ.',
    });
  },

  upvoteUgcPuzzle: async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const draft = ugcDrafts.get(id);
    const next = (draft ? draft.upvoteCount : ugcVotes.get(id) || 0) + 1;
    if (draft) draft.upvoteCount = next;
    ugcVotes.set(id, next);
    res.json({ success: true, data: { upvoteCount: next } });
  },
};
