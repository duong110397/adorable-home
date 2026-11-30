import { getItemDef } from './data';
import { coversTile } from './footprint';
import { isDoorTile, isInside, tileKey, type GridSize, type Point } from './grid';
import type { GameState, PlacedItem } from './state';

type Layout = Pick<GameState, 'items' | 'size'>;

/**
 * Bếp có mặt trước quay xuống phòng ăn (y tăng). Đầu bếp đứng ngay trong ô bếp (phía sau bếp),
 * phục vụ đứng ở ô phía trước để lấy món.
 */
export const pickupSpot = (stove: Point): Point => ({ x: stove.x, y: stove.y + 1 });

function isStove(item: PlacedItem): boolean {
  return getItemDef(item.defId).kind === 'stove';
}

/** Các ô lấy món (phía trước bếp) phải để trống. */
export function pickupSpots(state: Layout): Set<string> {
  return new Set(state.items.filter(isStove).map((stove) => tileKey(pickupSpot(stove))));
}

/** Bếp đặt tại (x, y) có chỗ lấy món phía trước không. */
function stationError(state: Layout, stove: Point, ignoreUid?: string): string | null {
  const front = pickupSpot(stove);
  if (!isInside(state.size, front.x, front.y)) return 'Bếp cần một ô trống phía trước để phục vụ lấy món (không đặt ở hàng dưới cùng).';
  if (isDoorTile(state.size, front.x, front.y)) return 'Chỗ lấy món phía trước bếp không được trùng cửa ra vào.';
  if (state.items.some((item) => item.uid !== ignoreUid && coversTile(item, front.x, front.y))) {
    return 'Ô phía trước bếp phải để trống để phục vụ lấy món.';
  }
  return null;
}

/** Kiểm tra toàn bộ bố cục: mọi bếp đều còn chỗ lấy món phía trước. */
export function layoutError(state: Layout): string | null {
  for (const stove of state.items.filter(isStove)) {
    const error = stationError(state, stove, stove.uid);
    if (error) return error;
  }
  return null;
}

/**
 * Dời các bếp không còn chỗ lấy món (bố cục cũ) tới ô hợp lệ gần nhất.
 * Thay đổi trực tiếp `items`. Trả về số bếp đã dời.
 */
export function relocateInvalidStoves(items: PlacedItem[], size: GridSize): number {
  const layout = { items, size };
  let moved = 0;
  for (const stove of items.filter(isStove)) {
    if (!stationError(layout, stove, stove.uid) && !onOtherStation(items, stove)) continue;

    const original = { x: stove.x, y: stove.y };
    const candidates: Point[] = [];
    for (let y = 0; y < size.height; y++) {
      for (let x = 0; x < size.width; x++) candidates.push({ x, y });
    }
    candidates.sort((a, b) => manhattan(a, original) - manhattan(b, original));

    const target = candidates.find((p) => {
      if (isDoorTile(size, p.x, p.y) || items.some((i) => i.uid !== stove.uid && coversTile(i, p.x, p.y))) return false;
      const probe = { ...stove, x: p.x, y: p.y };
      return !stationError(layout, probe, stove.uid) && !onOtherStation(items, probe);
    });
    if (target && (target.x !== original.x || target.y !== original.y)) {
      stove.x = target.x;
      stove.y = target.y;
      moved++;
    }
  }
  return moved;
}

const manhattan = (a: Point, b: Point): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Bếp đặt trùng lên chỗ lấy món của một bếp khác. */
function onOtherStation(items: readonly PlacedItem[], stove: PlacedItem): boolean {
  return items.some(
    (other) =>
      other.uid !== stove.uid &&
      isStove(other) &&
      pickupSpot(other).x === stove.x &&
      pickupSpot(other).y === stove.y,
  );
}
