/**
 * Engine cờ tướng tối thiểu cho cờ thế giải tự do:
 * sinh nước hợp lệ đầy đủ (gồm luật lộ mặt tướng, không để Tướng bị chiếu),
 * kiểm tra chiếu/chiếu hết/hết nước, và chọn nước đáp cho Đen bằng
 * alpha-beta độ sâu 3 với trần số nút để phản hồi nhanh trên Render.
 *
 * Bàn cờ: board[r][c], r=0 hàng trên cùng (Đen), r=9 hàng dưới (Đỏ),
 * quân Đỏ chữ HOA, quân Đen chữ thường — khớp FEN và frontend.
 * Nước đi dạng UCCI: file a-i = cột 0-8, rank = 9 - r.
 */

export type Color = 'r' | 'b';
export type Board = (string | null)[][];

export interface EngineMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  uci: string;
  captured: string | null;
}

const VALUES: Record<string, number> = {
  k: 100000,
  r: 600,
  c: 300,
  n: 270,
  a: 120,
  b: 120,
  p: 60,
};

export function parseFenBoard(fen: string): Board {
  const board: Board = Array.from({ length: 10 }, () => Array(9).fill(null));
  const rows = String(fen || '').trim().split(/\s+/)[0].split('/');
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (c >= 9) break;
      if (ch >= '1' && ch <= '9') c += Number(ch);
      else {
        board[r][c] = ch;
        c++;
      }
    }
  }
  return board;
}

export function boardToFen(board: Board, turn: Color): string {
  const rows: string[] = [];
  for (let r = 0; r < 10; r++) {
    let empty = 0;
    let row = '';
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) empty++;
      else {
        if (empty) row += String(empty);
        empty = 0;
        row += p;
      }
    }
    if (empty) row += String(empty);
    rows.push(row || '9');
  }
  return `${rows.join('/')} ${turn === 'r' ? 'w' : 'b'} - - 0 1`;
}

function colorOf(piece: string): Color {
  return piece === piece.toUpperCase() ? 'r' : 'b';
}

function inPalace(r: number, c: number, color: Color): boolean {
  if (c < 3 || c > 5) return false;
  return color === 'r' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

function countBetween(board: Board, r1: number, c1: number, r2: number, c2: number): number {
  const dr = Math.sign(r2 - r1);
  const dc = Math.sign(c2 - c1);
  let count = 0;
  let r = r1 + dr;
  let c = c1 + dc;
  while (r !== r2 || c !== c2) {
    if (board[r][c]) count++;
    r += dr;
    c += dc;
  }
  return count;
}

export function uciOf(fromR: number, fromC: number, toR: number, toC: number): string {
  return `${String.fromCharCode(97 + fromC)}${9 - fromR}${String.fromCharCode(97 + toC)}${9 - toR}`;
}

export function parseUci(uci: string): { fromR: number; fromC: number; toR: number; toC: number } | null {
  if (!/^[a-i][0-9][a-i][0-9]$/.test(uci)) return null;
  return {
    fromC: uci.charCodeAt(0) - 97,
    fromR: 9 - Number(uci[1]),
    toC: uci.charCodeAt(2) - 97,
    toR: 9 - Number(uci[3]),
  };
}

/** Nước đi giả hợp lệ (chưa lọc để Tướng bị chiếu), gồm nước Tướng bay ăn Tướng đối diện. */
function pseudoMoves(board: Board, color: Color): EngineMove[] {
  const moves: EngineMove[] = [];
  const push = (fromR: number, fromC: number, toR: number, toC: number) => {
    if (toR < 0 || toR > 9 || toC < 0 || toC > 8) return;
    const target = board[toR][toC];
    if (target && colorOf(target) === color) return;
    moves.push({ fromR, fromC, toR, toC, uci: uciOf(fromR, fromC, toR, toC), captured: target });
  };

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece || colorOf(piece) !== color) continue;
      const type = piece.toLowerCase();
      const isRed = color === 'r';

      if (type === 'k') {
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (inPalace(r + dr, c + dc, color)) push(r, c, r + dr, c + dc);
        }
        // Lộ mặt tướng: Tướng "bay" ăn Tướng đối diện cùng cột trống.
        const dir = isRed ? -1 : 1;
        for (let rr = r + dir; rr >= 0 && rr <= 9; rr += dir) {
          const target = board[rr][c];
          if (target) {
            if (target.toLowerCase() === 'k' && colorOf(target) !== color) push(r, c, rr, c);
            break;
          }
        }
      } else if (type === 'a') {
        for (const [dr, dc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          if (inPalace(r + dr, c + dc, color)) push(r, c, r + dr, c + dc);
        }
      } else if (type === 'b') {
        for (const [dr, dc] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) {
          const toR = r + dr;
          const toC = c + dc;
          if (isRed ? toR < 5 : toR > 4) continue; // Tượng không qua sông
          if (toR < 0 || toR > 9 || toC < 0 || toC > 8) continue;
          if (board[r + dr / 2][c + dc / 2]) continue; // tắc mắt Tượng
          push(r, c, toR, toC);
        }
      } else if (type === 'n') {
        const jumps: Array<[number, number, number, number]> = [
          [2, 1, 1, 0], [2, -1, 1, 0], [-2, 1, -1, 0], [-2, -1, -1, 0],
          [1, 2, 0, 1], [1, -2, 0, -1], [-1, 2, 0, 1], [-1, -2, 0, -1],
        ];
        for (const [dr, dc, legR, legC] of jumps) {
          const lr = r + legR;
          const lc = c + legC;
          if (lr < 0 || lr > 9 || lc < 0 || lc > 8) continue;
          if (board[lr][lc]) continue; // cản chân Mã
          push(r, c, r + dr, c + dc);
        }
      } else if (type === 'r' || type === 'c') {
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          let screens = 0;
          let rr = r + dr;
          let cc = c + dc;
          while (rr >= 0 && rr <= 9 && cc >= 0 && cc <= 8) {
            const target = board[rr][cc];
            if (type === 'r') {
              if (!target) push(r, c, rr, cc);
              else {
                if (colorOf(target) !== color) push(r, c, rr, cc);
                break;
              }
            } else {
              // Pháo: đi không ăn khi chưa có ngòi, ăn khi đúng 1 ngòi.
              if (screens === 0) {
                if (!target) push(r, c, rr, cc);
                else screens = 1;
              } else if (target) {
                if (colorOf(target) !== color) push(r, c, rr, cc);
                break;
              }
            }
            rr += dr;
            cc += dc;
          }
        }
      } else if (type === 'p') {
        const forward = isRed ? -1 : 1;
        push(r, c, r + forward, c);
        const crossed = isRed ? r <= 4 : r >= 5;
        if (crossed) {
          push(r, c, r, c - 1);
          push(r, c, r, c + 1);
        }
      }
    }
  }
  return moves;
}

function findKing(board: Board, color: Color): { r: number; c: number } | null {
  const target = color === 'r' ? 'K' : 'k';
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] === target) return { r, c };
    }
  }
  return null;
}

export function isInCheck(board: Board, color: Color): boolean {
  const king = findKing(board, color);
  if (!king) return true; // mất Tướng coi như bị chiếu hết
  const enemy: Color = color === 'r' ? 'b' : 'r';
  return pseudoMoves(board, enemy).some((m) => m.toR === king.r && m.toC === king.c);
}

export function applyMove(board: Board, move: EngineMove): Board {
  const next = board.map((row) => [...row]);
  next[move.toR][move.toC] = next[move.fromR][move.fromC];
  next[move.fromR][move.fromC] = null;
  return next;
}

/** Nước hợp lệ đầy đủ: không để Tướng mình bị chiếu/lộ mặt sau nước đi. */
export function legalMoves(board: Board, color: Color): EngineMove[] {
  return pseudoMoves(board, color).filter((move) => {
    if (move.captured && move.captured.toLowerCase() === 'k') return false;
    return !isInCheck(applyMove(board, move), color);
  });
}

function evaluate(board: Board): number {
  // Điểm theo góc nhìn Đỏ.
  let score = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const type = piece.toLowerCase();
      let value = VALUES[type] || 0;
      if (type === 'p') {
        const crossed = piece === 'P' ? r <= 4 : r >= 5;
        if (crossed) value = 120;
      }
      score += colorOf(piece) === 'r' ? value : -value;
    }
  }
  return score;
}

const MATE_SCORE = 90000;

function search(
  board: Board,
  color: Color,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  budget: { nodes: number },
): number {
  const moves = legalMoves(board, color);
  if (moves.length === 0) {
    // Hết nước hợp lệ là THUA trong cờ tướng (cả chiếu hết lẫn hết nước).
    return color === 'r' ? -MATE_SCORE + ply : MATE_SCORE - ply;
  }
  if (depth === 0 || budget.nodes-- <= 0) return evaluate(board);

  moves.sort((a, b) => (b.captured ? VALUES[b.captured.toLowerCase()] || 0 : 0) -
    (a.captured ? VALUES[a.captured.toLowerCase()] || 0 : 0));
  const enemy: Color = color === 'r' ? 'b' : 'r';

  if (color === 'r') {
    let best = -Infinity;
    for (const move of moves) {
      best = Math.max(best, search(applyMove(board, move), enemy, depth - 1, alpha, beta, ply + 1, budget));
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  }
  let best = Infinity;
  for (const move of moves) {
    best = Math.min(best, search(applyMove(board, move), enemy, depth - 1, alpha, beta, ply + 1, budget));
    beta = Math.min(beta, best);
    if (alpha >= beta) break;
  }
  return best;
}

/** Chọn nước đáp cho Đen: alpha-beta sâu 3, trần 120k nút. */
export function bestBlackMove(board: Board): EngineMove | null {
  const moves = legalMoves(board, 'b');
  if (moves.length === 0) return null;
  moves.sort((a, b) => (b.captured ? VALUES[b.captured.toLowerCase()] || 0 : 0) -
    (a.captured ? VALUES[a.captured.toLowerCase()] || 0 : 0));
  const budget = { nodes: 120000 };
  let bestMove = moves[0];
  let bestScore = Infinity;
  let beta = Infinity;
  for (const move of moves) {
    const score = search(applyMove(board, move), 'r', 2, -Infinity, beta, 1, budget);
    if (score < bestScore) {
      bestScore = score;
      bestMove = move;
    }
    beta = Math.min(beta, bestScore);
  }
  return bestMove;
}
