import { DOOR, GRID_HEIGHT, GRID_WIDTH } from './config';

export interface Point {
  x: number;
  y: number;
}

/**
 * - `enter`: đi vào chính ô đích (khách ngồi vào bàn).
 * - `adjacent`: dừng ở ô trống cạnh ô đích (nhân viên đứng cạnh bếp/quầy/bàn).
 */
export type PathGoal = 'enter' | 'adjacent';

const DIRECTIONS: readonly Point[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export const tileKey = (p: Point): string => `${p.x},${p.y}`;

export function isInBounds(x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < GRID_WIDTH && y < GRID_HEIGHT;
}

export function isDoor(x: number, y: number): boolean {
  return x === DOOR.x && y === DOOR.y;
}

function isAdjacent(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

/**
 * BFS trên lưới, né các ô bị chặn. Trả về danh sách ô cần đi qua (không gồm ô xuất phát),
 * hoặc `null` nếu không có đường.
 */
export function findPath(blocked: ReadonlySet<string>, from: Point, to: Point, goal: PathGoal): Point[] | null {
  const start = { x: Math.round(from.x), y: Math.round(from.y) };
  const reached = (p: Point) => (goal === 'enter' ? p.x === to.x && p.y === to.y : isAdjacent(p, to));
  if (reached(start)) return [];

  const cameFrom = new Map<string, Point | null>([[tileKey(start), null]]);
  const queue: Point[] = [start];

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!;
    for (const dir of DIRECTIONS) {
      const next = { x: current.x + dir.x, y: current.y + dir.y };
      const key = tileKey(next);
      if (!isInBounds(next.x, next.y) || cameFrom.has(key)) continue;
      const isTarget = goal === 'enter' && next.x === to.x && next.y === to.y;
      if (blocked.has(key) && !isTarget) continue;

      cameFrom.set(key, current);
      if (reached(next)) return reconstruct(cameFrom, next);
      queue.push(next);
    }
  }
  return null;
}

function reconstruct(cameFrom: ReadonlyMap<string, Point | null>, end: Point): Point[] {
  const path: Point[] = [];
  let node: Point | null | undefined = end;
  while (node) {
    path.push(node);
    node = cameFrom.get(tileKey(node));
  }
  path.pop(); // bỏ ô xuất phát
  return path.reverse();
}
