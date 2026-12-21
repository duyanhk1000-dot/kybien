import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import type { AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import {
  applyMove,
  bestBlackMove,
  boardToFen,
  isInCheck,
  legalMoves,
  parseFenBoard,
  parseUci,
} from '../services/puzzleEngine.js';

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
  mode: 'TREE' | 'FREE';
  unlockDay: number | null; // ngày mở khóa (1-based) cho thế FREE, null = luôn mở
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
  mode: 'TREE' | 'FREE';
  tier: string;
  redMoves: number;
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
// Giải tự do: tối đa 30 nước Đỏ, chưa chiếu hết Đen thì thua.
const FREE_MAX_RED_MOVES = 30;
// Lịch mở khóa bộ 1500 thế: bắt đầu 2026-12-17 (giờ VN), mỗi ngày mở
// thêm 1 Dễ + 1 Vừa + 1 Khó theo thứ tự id trong từng tier.
const UNLOCK_START_DATE = '2026-12-17';
const FREE_ID_BASE: Record<string, number> = { EASY: 10000, MEDIUM: 20000, HARD: 30000 };
const FREE_TIER_LABEL: Record<string, string> = { EASY: 'Dễ', MEDIUM: 'Vừa', HARD: 'Khó' };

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
    mode: 'TREE',
    unlockDay: null,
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

function freeCandidatePaths(): string[] {
  const here = __dirname;
  const candidates = [
    process.env.PUZZLE_1500_PATH || '',
    path.resolve(here, '../../puzzles_1500.json'),
    path.resolve(here, '../../../puzzles_1500.json'),
    path.resolve(process.cwd(), 'puzzles_1500.json'),
    path.resolve(process.cwd(), 'backend/puzzles_1500.json'),
  ];
  return [...new Set(candidates.filter(Boolean))];
}

function loadFreePuzzles(): PuzzleRecord[] {
  for (const candidate of freeCandidatePaths()) {
    try {
      if (!existsSync(candidate)) continue;
      const parsed = JSON.parse(readFileSync(candidate, 'utf8'));
      const tiers: Array<[string, string]> = [
        ['tier1_easy', 'EASY'],
        ['tier2_medium', 'MEDIUM'],
        ['tier3_hard', 'HARD'],
      ];
      const records: PuzzleRecord[] = [];
      for (const [key, tier] of tiers) {
        const bucket = parsed?.[key] || {};
        for (const [idText, fenRaw] of Object.entries(bucket)) {
          const n = Number(idText);
          if (!Number.isFinite(n) || typeof fenRaw !== 'string') continue;
          const fen = fenRaw.includes(' ') ? fenRaw : `${fenRaw} w - - 0 1`;
          records.push({
            id: FREE_ID_BASE[tier] + n,
            mode: 'FREE',
            unlockDay: n,
            title: `Kỳ Trận ${FREE_TIER_LABEL[tier]} #${n}`,
            fen,
            tier,
            status: 'PUBLISHED',
            order_index: n,
            description: 'Giải tự do: Đỏ đi trước, chiếu hết Đen trong tối đa 30 nước.',
            constraints: null,
            upvote_count: 0,
            creator: null,
            branches: [],
            traps: [],
          });
        }
      }
      if (records.length > 0) {
        console.log(`[Puzzle] Đã nạp ${records.length} thế giải tự do từ ${candidate}`);
        return records;
      }
    } catch (err) {
      console.error(`[Puzzle] Không đọc được puzzles_1500 tại ${candidate}:`, err);
    }
  }
  console.error('[Puzzle] Không tìm thấy puzzles_1500.json — chỉ còn kho thế cũ.');
  return [];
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
        // 30 thế cũ (chấm theo cây) đứng trước, thế FREE theo sau theo tier/ngày mở.
        cachedPuzzles = [...records, ...loadFreePuzzles()];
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

/**
 * Thế đã giải theo tài khoản, giữ trong bộ nhớ tiến trình.
 * Trước đây không ghi ở đâu cả: toPublicPuzzle luôn trả is_solved=false,
 * tiến trình ngày luôn 0, nên tải lại trang là mất dấu đã giải.
 * LƯU Ý: bộ nhớ này mất khi Render restart/redeploy. Lưu bền cần bảng DB
 * riêng không khóa ngoại tới puzzles (thế FREE id 10000+ không có dòng
 * trong bảng puzzles nên UserPuzzleProgress hiện tại không ghi được) —
 * việc đó cần chủ trang duyệt migration. Frontend còn lưu localStorage
 * trên máy người chơi nên tải lại trang không mất tiến độ.
 */
const solvedByUser = new Map<number, Set<number>>();

function solvedIdsOf(userId: number | null | undefined): Set<number> {
  if (userId == null) return new Set();
  return solvedByUser.get(userId) ?? new Set();
}

/** Ghi nhận giải xong; trả true nếu đây là lần đầu phá thế này. */
function recordSolved(userId: number | null, puzzleId: number): boolean {
  if (userId == null) return true;
  let set = solvedByUser.get(userId);
  if (!set) {
    set = new Set();
    solvedByUser.set(userId, set);
  }
  const first = !set.has(puzzleId);
  set.add(puzzleId);
  return first;
}

/** Shape công khai cho frontend — tuyệt đối không kèm solution tree. */
function toPublicPuzzle(p: PuzzleRecord, tierOverride?: string, solvedIds?: Set<number>) {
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
    is_solved: solvedIds ? solvedIds.has(p.id) : false,
    upvote_count: p.upvote_count ?? 0,
    creator: p.creator ?? null,
    mode: p.mode,
    unlock_day: p.unlockDay,
    max_moves: p.mode === 'FREE' ? FREE_MAX_RED_MOVES : null,
  };
}

// ---------------------------------------------------------------------------
// Mở khóa theo ngày
// ---------------------------------------------------------------------------

function todayString(): string {
  // Ngày theo giờ Việt Nam (UTC+7) để lịch mở khóa khớp người chơi.
  // PUZZLE_TODAY_OVERRIDE chỉ để kiểm thử phía máy chủ.
  const override = process.env.PUZZLE_TODAY_OVERRIDE || '';
  if (isValidDateString(override)) return override;
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Số ngày đã mở tính đến `date` (ngày bắt đầu = 1, trước bắt đầu = 0). */
function unlockedDayCount(date: string): number {
  const start = Date.parse(`${UNLOCK_START_DATE}T00:00:00Z`);
  const current = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(current)) return 0;
  return Math.floor((current - start) / 86400000) + 1;
}

function isUnlocked(p: PuzzleRecord, date: string): boolean {
  if (p.mode !== 'FREE' || p.unlockDay == null) return true;
  return p.unlockDay <= unlockedDayCount(date);
}

function unlockDateOf(p: PuzzleRecord): string | null {
  if (p.unlockDay == null) return null;
  const start = Date.parse(`${UNLOCK_START_DATE}T00:00:00Z`);
  return new Date(start + (p.unlockDay - 1) * 86400000).toISOString().slice(0, 10);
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

function pickDaily(date: string, solvedIds?: Set<number>) {
  // Đúng 3 thế mở trong ngày `date`: Dễ/Vừa/Khó có unlockDay = số ngày
  // kể từ 2026-12-17. Ngày tương lai chưa mở -> không trả thế nào.
  const day = unlockedDayCount(date);
  if (day < 1 || day > 500 || date > todayString()) return [];
  const all = loadPuzzles();
  const chosen: ReturnType<typeof toPublicPuzzle>[] = [];
  for (const tier of ['EASY', 'MEDIUM', 'HARD']) {
    const picked = all.find((p) => p.mode === 'FREE' && p.tier === tier && p.unlockDay === day);
    if (picked) chosen.push(toPublicPuzzle(picked, undefined, solvedIds));
  }
  return chosen;
}

function dailyPayload(date: string, userId?: number | null) {
  const puzzles = pickDaily(date, solvedIdsOf(userId));
  const solvedCount = puzzles.filter((p) => p.is_solved).length;
  return {
    date,
    puzzles,
    progress: {
      solved_count: solvedCount,
      total_count: puzzles.length,
      all_solved: puzzles.length > 0 && solvedCount === puzzles.length,
    },
  };
}


// ---------------------------------------------------------------------------
// Giải tự do: Đỏ đi nước hợp lệ bất kỳ, Đen đáp bằng engine.
// Thắng khi Đen chiếu hết/hết nước; thua khi Đỏ chiếu hết/hết nước
// hoặc quá FREE_MAX_RED_MOVES nước Đỏ. Nước sai luật -> 400, phiên giữ nguyên.
// ---------------------------------------------------------------------------

function submitFreeMove(session: PuzzleSession, moveUci: string, res: Response): void {
  const board = parseFenBoard(session.currentFen);
  const parsed = parseUci(moveUci);
  const legal = legalMoves(board, 'r');
  const move = parsed ? legal.find((m) => m.uci === moveUci) : undefined;
  if (!move) {
    res.status(400).json({
      success: false,
      error: 'Nước đi không hợp lệ theo luật cờ tướng — hãy đi nước khác.',
    });
    return;
  }

  session.moves.push(moveUci);
  session.redMoves += 1;
  const afterRed = applyMove(board, move);
  const movesLeft = Math.max(0, FREE_MAX_RED_MOVES - session.redMoves);
  session.expiresAt = Date.now() + SESSION_TTL_MS;

  // Đen hết nước hợp lệ (chiếu hết hoặc hết nước) -> Đỏ thắng.
  if (legalMoves(afterRed, 'b').length === 0) {
    session.status = 'VICTORY';
    const isFirstClear = recordSolved(session.userId, session.puzzleId);
    session.currentFen = boardToFen(afterRed, 'b');
    res.json({
      success: true,
      data: {
        status: 'VICTORY',
        isCorrect: true,
        completed: true,
        computerReply: null,
        currentFen: session.currentFen,
        movesLeft,
        maxMoves: FREE_MAX_RED_MOVES,
        winComment: isInCheck(afterRed, 'b')
          ? 'Chiếu hết! Đại hiệp phá giải kỳ trận thành công!'
          : 'Đen hết nước đi! Đại hiệp phá giải kỳ trận thành công!',
        expGained: EXP_BY_TIER[session.tier] ?? 10,
        isFirstClear,
        isDailyAllClear: false,
        dailyBonusExp: 0,
        newTotalExp: null,
        newLevel: null,
        rankTitle: null,
      },
    });
    return;
  }

  const reply = bestBlackMove(afterRed);
  if (!reply) {
    // Không tới được vì đã kiểm tra Đen còn nước ở trên.
    res.status(500).json({ success: false, error: 'Máy chủ không tìm được nước đáp.' });
    return;
  }
  const afterBlack = applyMove(afterRed, reply);
  session.currentFen = boardToFen(afterBlack, 'r');

  // Đỏ hết nước hợp lệ sau nước đáp -> thua.
  if (legalMoves(afterBlack, 'r').length === 0) {
    session.status = 'DEFEAT';
    res.json({
      success: true,
      data: {
        status: 'DEFEAT',
        isCorrect: false,
        completed: true,
        punishMove: reply.uci,
        computerReply: reply.uci,
        currentFen: session.currentFen,
        movesLeft,
        maxMoves: FREE_MAX_RED_MOVES,
        defeatReason: isInCheck(afterBlack, 'r')
          ? 'Đỏ bị chiếu hết. Đại hiệp đã thất thủ — bấm "Đánh Lại" để thử cách khác!'
          : 'Đỏ hết nước đi hợp lệ. Đại hiệp đã thất thủ — bấm "Đánh Lại" để thử cách khác!',
      },
    });
    return;
  }

  // Quá giới hạn nước Đỏ mà chưa chiếu hết -> thua.
  if (session.redMoves >= FREE_MAX_RED_MOVES) {
    session.status = 'DEFEAT';
    res.json({
      success: true,
      data: {
        status: 'DEFEAT',
        isCorrect: false,
        completed: true,
        punishMove: reply.uci,
        computerReply: reply.uci,
        currentFen: session.currentFen,
        movesLeft: 0,
        maxMoves: FREE_MAX_RED_MOVES,
        defeatReason: `Đã quá ${FREE_MAX_RED_MOVES} nước mà chưa chiếu hết Đen. Bấm "Đánh Lại" để thử cách giải ngắn hơn!`,
      },
    });
    return;
  }

  res.json({
    success: true,
    data: {
      status: 'CONTINUE',
      isCorrect: true,
      completed: false,
      computerReply: reply.uci,
      currentFen: session.currentFen,
      movesLeft,
      maxMoves: FREE_MAX_RED_MOVES,
    },
  });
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
  getPuzzles: async (req: AuthenticatedRequest, res: Response) => {
    const tier = String(req.query.tier || '').toUpperCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

    const today = todayString();
    let list = loadPuzzles().filter((p) => isUnlocked(p, today));
    if (tier) list = list.filter((p) => p.tier === tier);

    const total = list.length;
    const start = (page - 1) * limit;
    const solvedIds = solvedIdsOf(req.user?.userId);
    const puzzles = list.slice(start, start + limit).map((p) => toPublicPuzzle(p, undefined, solvedIds));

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

  getDailyPuzzles: async (req: AuthenticatedRequest, res: Response) => {
    const requested = String(req.query.date || '');
    const date = isValidDateString(requested) ? requested : todayString();
    if (date > todayString()) {
      res.status(403).json({ success: false, error: 'Thế cờ ngày tương lai chưa mở khóa.' });
      return;
    }
    res.json({ success: true, data: dailyPayload(date, req.user?.userId) });
  },

  getDailyPuzzlesByDate: async (req: AuthenticatedRequest, res: Response) => {
    const requested = String(req.params.date || '');
    if (!isValidDateString(requested)) {
      res.status(400).json({ success: false, error: 'Ngày không hợp lệ (YYYY-MM-DD).' });
      return;
    }
    if (requested > todayString()) {
      res.status(403).json({ success: false, error: 'Thế cờ ngày tương lai chưa mở khóa.' });
      return;
    }
    res.json({ success: true, data: dailyPayload(requested, req.user?.userId) });
  },

  // Admin-only (route đã chặn). Chỉ trả bộ thế hôm nay, KHÔNG tự đăng blog.
  publishDaily: async (_req: Request, res: Response) => {
    const data = dailyPayload(todayString());
    res.json({ success: true, data, message: 'Đã chọn bộ thế cờ hôm nay (chưa tự đăng bài blog).' });
  },

  getPuzzleById: async (req: AuthenticatedRequest, res: Response) => {
    const puzzle = findPuzzle(String(req.params.id));
    if (!puzzle) {
      res.status(404).json({ success: false, error: 'Không tìm thấy thế cờ.' });
      return;
    }
    if (!isUnlocked(puzzle, todayString())) {
      res.status(403).json({
        success: false,
        error: `Thế cờ chưa mở khóa — sẽ mở vào ngày ${unlockDateOf(puzzle)}.`,
      });
      return;
    }
    res.json({ success: true, data: toPublicPuzzle(puzzle, undefined, solvedIdsOf(req.user?.userId)) });
  },

  startSession: async (req: AuthenticatedRequest, res: Response) => {
    const puzzle = findPuzzle(String(req.params.id));
    if (!puzzle) {
      res.status(404).json({ success: false, error: 'Không tìm thấy thế cờ.' });
      return;
    }
    if (!isUnlocked(puzzle, todayString())) {
      res.status(403).json({
        success: false,
        error: `Thế cờ chưa mở khóa — sẽ mở vào ngày ${unlockDateOf(puzzle)}.`,
      });
      return;
    }
    if (puzzle.mode === 'TREE' && puzzle.branches.length === 0) {
      res.status(422).json({ success: false, error: 'Thế cờ chưa có cây lời giải.' });
      return;
    }

    pruneSessions();
    const session: PuzzleSession = {
      sessionId: randomUUID(),
      puzzleId: puzzle.id,
      mode: puzzle.mode,
      tier: puzzle.tier,
      redMoves: 0,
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
        puzzleMode: puzzle.mode,
        maxMoves: puzzle.mode === 'FREE' ? FREE_MAX_RED_MOVES : null,
        movesLeft: puzzle.mode === 'FREE' ? FREE_MAX_RED_MOVES : null,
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

    if (session.mode === 'FREE') {
      submitFreeMove(session, moveUci, res);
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
      const isFirstClear = recordSolved(session.userId, session.puzzleId);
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
          isFirstClear,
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
