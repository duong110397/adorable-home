export interface Point {
  x: number;
  y: number;
}

/** Kích thước sàn nhà hàng (số ô), mở rộng được theo chiều ngang/dọc. */
export interface GridSize {
  readonly width: number;
  readonly height: number;
}

/** Sàn kèm các ô bị đồ vật chắn, dùng cho tìm đường. */
export interface WalkGrid extends GridSize {
  readonly blocked: ReadonlySet<string>;
}

export const BASE_GRID: GridSize = { width: 10, height: 7 };
export const MAX_GRID: GridSize = { width: 16, height: 12 };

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

export function isInside(size: GridSize, x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size.width && y < size.height;
}

/** Cửa ra vào luôn ở góc dưới bên trái; mở rộng theo chiều dọc thì cửa dời xuống hàng mới. */
export function doorOf(size: GridSize): Point {
  return { x: 0, y: size.height - 1 };
}

export function isDoorTile(size: GridSize, x: number, y: number): boolean {
  return x === 0 && y === size.height - 1;
}

function isAdjacent(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

/**
 * BFS trên lưới, né các ô bị chặn. Trả về danh sách ô cần đi qua (không gồm ô xuất phát),
 * hoặc `null` nếu không có đường. `canStep` (tuỳ chọn) chặn thêm từng bước đi giữa hai ô
 * kề nhau, ví dụ không cho xuyên vách phòng.
 */
export function findPath(
  grid: WalkGrid,
  from: Point,
  to: Point,
  goal: PathGoal,
  canStep?: (from: Point, to: Point) => boolean,
): Point[] | null {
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
      if (!isInside(grid, next.x, next.y) || cameFrom.has(key)) continue;
      const isTarget = goal === 'enter' && next.x === to.x && next.y === to.y;
      if (grid.blocked.has(key) && !isTarget) continue;
      if (canStep && !canStep(current, next)) continue;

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

/** Tập các ô trống đi tới được từ `start` (gồm cả `start`). */
export function reachableFrom(grid: WalkGrid, start: Point): Set<string> {
  const seen = new Set<string>([tileKey(start)]);
  const queue: Point[] = [start];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!;
    for (const dir of DIRECTIONS) {
      const next = { x: current.x + dir.x, y: current.y + dir.y };
      const key = tileKey(next);
      if (!isInside(grid, next.x, next.y) || seen.has(key) || grid.blocked.has(key)) continue;
      seen.add(key);
      queue.push(next);
    }
  }
  return seen;
}

export function neighbors(p: Point): Point[] {
  return DIRECTIONS.map((dir) => ({ x: p.x + dir.x, y: p.y + dir.y }));
}
