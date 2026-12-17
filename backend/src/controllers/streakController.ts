import { Response } from 'express';
import { prisma } from '../utils/prisma.js';
import { AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { calculateLevelFromExp } from '../services/levelService.js';

// Chuỗi ngày chơi (2026-12-17): bảng tự tạo lần đầu chạy, không cần migration tay.
// Tính 1 ngày khi người chơi hoàn thành bất kỳ: ván cờ tướng, ván Huyền Sử, giải cờ thế.
// Thưởng EXP tăng dần theo mốc; lỡ 1 ngày mỗi tuần ISO được giữ chuỗi (thẻ giữ chuỗi tự động).
const MILESTONES: Record<number, number> = { 1: 5, 3: 15, 7: 40, 14: 90, 30: 250, 60: 600, 100: 1200 };
let tableReady = false;

async function ensureTable() {
  if (tableReady) return;
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS user_streaks (
       user_id INT PRIMARY KEY,
       current_streak INT NOT NULL DEFAULT 0,
       best_streak INT NOT NULL DEFAULT 0,
       last_date DATE,
       freeze_week TEXT
     )`
  );
  tableReady = true;
}

function vnToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}
function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function isoWeek(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const fday = (firstThu.getUTCDay() + 6) % 7;
  firstThu.setUTCDate(firstThu.getUTCDate() - fday + 3);
  const week = 1 + Math.round((d.getTime() - firstThu.getTime()) / (7 * 86400000));
  return d.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
}


function fmtDate(v: Date | string | null | undefined): string | null {
  if (!v) return null;
  if (typeof v === 'string') return v.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(v);
}

interface StreakRow { current_streak: number; best_streak: number; last_date: Date | string | null; freeze_week: string | null }

export class StreakController {
  static async touch(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      await ensureTable();
      const today = vnToday();
      const rows = await prisma.$queryRawUnsafe<StreakRow[]>(
        'SELECT current_streak, best_streak, last_date, freeze_week FROM user_streaks WHERE user_id = $1', userId);
      const row = rows[0];
      const last = fmtDate(row?.last_date);
      if (last === today) {
        return res.json({ streak: row!.current_streak, best: row!.best_streak, alreadyToday: true, expGained: 0, freezeUsed: false });
      }
      let streak = 1, freezeUsed = false, freezeWeek = row?.freeze_week || null;
      if (row && last === addDays(today, -1)) {
        streak = row.current_streak + 1;
      } else if (row && last === addDays(today, -2) && freezeWeek !== isoWeek(today)) {
        // Lỡ đúng 1 ngày: dùng thẻ giữ chuỗi của tuần này
        streak = row.current_streak + 1;
        freezeUsed = true;
        freezeWeek = isoWeek(today);
      }
      const best = Math.max(row?.best_streak || 0, streak);
      await prisma.$executeRawUnsafe(
        `INSERT INTO user_streaks (user_id, current_streak, best_streak, last_date, freeze_week)
         VALUES ($1, $2, $3, $4::date, $5)
         ON CONFLICT (user_id) DO UPDATE SET current_streak = $2, best_streak = $3, last_date = $4::date, freeze_week = $5`,
        userId, streak, best, today, freezeWeek);
      const expGained = MILESTONES[streak] || 5;
      const user = await prisma.user.findUnique({ where: { id: userId }, select: { exp: true, level: true } });
      if (user) {
        const newExp = user.exp + BigInt(expGained);
        await prisma.user.update({ where: { id: userId }, data: { exp: newExp, level: calculateLevelFromExp(newExp, user.level) } });
      }
      return res.json({ streak, best, alreadyToday: false, expGained, freezeUsed, milestone: !!MILESTONES[streak] });
    } catch (e) {
      console.error('[Streak] touch error', e);
      return res.status(500).json({ error: 'Không ghi được chuỗi ngày.' });
    }
  }

  static async get(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) return res.status(401).json({ error: 'Cần đăng nhập.' });
      await ensureTable();
      const rows = await prisma.$queryRawUnsafe<StreakRow[]>(
        'SELECT current_streak, best_streak, last_date, freeze_week FROM user_streaks WHERE user_id = $1', userId);
      const row = rows[0];
      const today = vnToday();
      const last = fmtDate(row?.last_date);
      const alive = !!row && (last === today || last === addDays(today, -1) || last === addDays(today, -2));
      return res.json({ streak: alive ? row!.current_streak : 0, best: row?.best_streak || 0, playedToday: last === today });
    } catch (e) {
      console.error('[Streak] get error', e);
      return res.status(500).json({ error: 'Không đọc được chuỗi ngày.' });
    }
  }
}
