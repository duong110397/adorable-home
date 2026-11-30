import { cellsOf, getItemDef } from './data';
import { isDoorTile, isInside, tileKey, type GridSize, type Point } from './grid';
import type { PlacedItem, Rotation } from './state';

/**
 * Ô mà đồ vật chiếm. Đồ 1 ô chỉ có ô gốc (x, y). Đồ 2 ô có thêm ô kề theo hướng xoay:
 * chưa xoay thì bên phải, xoay 90° (chiều kim đồng hồ) thì phía dưới, 180° bên trái, 270° phía trên.
 * Hướng này khớp với góc quay của mô hình 3D (`rotationYaw`).
 */
const SECOND_CELL: Readonly<Record<Rotation, Point>> = {
  0: { x: 1, y: 0 },
  1: { x: 0, y: 1 },
  2: { x: -1, y: 0 },
  3: { x: 0, y: -1 },
};

export interface Footprinted {
  readonly defId: PlacedItem['defId'];
  readonly x: number;
  readonly y: number;
  readonly rotation?: Rotation | undefined;
}

export function itemTiles(item: Footprinted): Point[] {
  const first = { x: item.x, y: item.y };
  if (cellsOf(getItemDef(item.defId)) === 1) return [first];
  const d = SECOND_CELL[item.rotation ?? 0];
  return [first, { x: item.x + d.x, y: item.y + d.y }];
}

export function coversTile(item: Footprinted, x: number, y: number): boolean {
  return itemTiles(item).some((p) => p.x === x && p.y === y);
}

/** Mọi ô bị đồ vật chiếm (khoá `tileKey`), bỏ qua các uid trong `ignore`. */
export function occupiedTiles(items: readonly PlacedItem[], ignore: ReadonlySet<string> = new Set()): Set<string> {
  const set = new Set<string>();
  for (const item of items) if (!ignore.has(item.uid)) for (const p of itemTiles(item)) set.add(tileKey(p));
  return set;
}

/** Các ô kề bên ngoài đồ vật (không tính chính các ô của nó). */
export function itemNeighbors(item: Footprinted): Point[] {
  const own = new Set(itemTiles(item).map(tileKey));
  const seen = new Set<string>();
  const result: Point[] = [];
  for (const p of itemTiles(item)) {
    for (const d of [SECOND_CELL[0], SECOND_CELL[1], SECOND_CELL[2], SECOND_CELL[3]]) {
      const n = { x: p.x + d.x, y: p.y + d.y };
      const key = tileKey(n);
      if (own.has(key) || seen.has(key)) continue;
      seen.add(key);
      result.push(n);
    }
  }
  return result;
}

/**
 * Đặt `probe` có hợp lệ không: mọi ô nằm trong sàn, không chắn cửa, không đè đồ khác
 * (bỏ qua các uid trong `ignore`, ví dụ chính nó khi dời/xoay).
 */
export function footprintError(
  size: GridSize,
  items: readonly PlacedItem[],
  probe: Footprinted,
  ignore: ReadonlySet<string> = new Set(),
): string | null {
  const tiles = itemTiles(probe);
  const wide = tiles.length > 1;
  if (tiles.some((p) => !isInside(size, p.x, p.y))) return wide ? 'Không đủ chỗ: món này chiếm 2 ô liền nhau.' : 'Vị trí không hợp lệ.';
  if (tiles.some((p) => isDoorTile(size, p.x, p.y))) return 'Không đặt đồ chắn cửa ra vào.';
  const taken = occupiedTiles(items, ignore);
  if (tiles.some((p) => taken.has(tileKey(p)))) return wide ? 'Cần 2 ô trống liền nhau cho món này.' : 'Ô này đã có đồ.';
  return null;
}

/**
 * Tìm hướng xoay đặt vừa tại (x, y): ưu tiên hướng `preferred`, rồi lần lượt các hướng khác.
 * Đồ 1 ô thì giữ nguyên hướng. Trả về `null` nếu không hướng nào vừa.
 */
export function fitRotation(
  size: GridSize,
  items: readonly PlacedItem[],
  probe: Footprinted,
  ignore: ReadonlySet<string> = new Set(),
): Rotation | null {
  const start = probe.rotation ?? 0;
  const tries: Rotation[] = cellsOf(getItemDef(probe.defId)) === 1 ? [start] : ([0, 1, 2, 3].map((i) => ((start + i) % 4) as Rotation));
  return tries.find((rotation) => !footprintError(size, items, { ...probe, rotation }, ignore)) ?? null;
}
