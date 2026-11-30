import { findPath, tileKey, type Point } from '../grid';
import { roomAt, type HotelLayout, type RoomSlot } from '../hotel/layout';

/**
 * Tầng 3 dùng chung khung với tầng 2 (sảnh, hành lang, các ô phòng – xem hotel/layout.ts)
 * nhưng gộp từng cặp phòng cạnh nhau trong một dải thành một suite:
 *
 *   ┌──────────┬──────────┐
 *   │ 🛏️ │ 🛏️ │  🛁🛁    │   phòng trái: massage, hai giường có vách ngăn ở giữa
 *   │    ·    ⇄           │   ⇄ cửa thông nội bộ (hàng thứ hai của phòng)
 *   │ 🚪       │          │   phòng phải: phòng tắm sục, không có cửa ra hành lang
 *   └──────────┴──────────┘
 *
 * Vào/ra suite chỉ qua cửa phòng massage. Mã suite = mã phòng massage. Dải có số phòng lẻ thì
 * phòng cuối không thuộc suite nào (để làm góc thư giãn).
 */

export interface SpaSuite {
  readonly id: string;
  readonly massage: RoomSlot;
  readonly bath: RoomSlot;
}

const cache = new WeakMap<HotelLayout, readonly SpaSuite[]>();

export function spaSuites(layout: HotelLayout): readonly SpaSuite[] {
  const cached = cache.get(layout);
  if (cached) return cached;
  const suites: SpaSuite[] = [];
  const bands = new Map<string, RoomSlot[]>();
  for (const room of layout.rooms) {
    const band = room.id.split('-')[0] ?? '';
    bands.set(band, [...(bands.get(band) ?? []), room]);
  }
  for (const rooms of bands.values()) {
    for (let i = 0; i + 1 < rooms.length; i += 2) {
      const massage = rooms[i]!;
      suites.push({ id: massage.id, massage, bath: rooms[i + 1]! });
    }
  }
  cache.set(layout, suites);
  return suites;
}

export function suiteById(layout: HotelLayout, id: string): SpaSuite | undefined {
  return spaSuites(layout).find((s) => s.id === id);
}

/** Suite chứa ô (x, y) (phòng massage hoặc phòng tắm). */
export function suiteAt(layout: HotelLayout, x: number, y: number): SpaSuite | undefined {
  const room = roomAt(layout, x, y);
  return room ? spaSuites(layout).find((s) => s.massage === room || s.bath === room) : undefined;
}

/** Hai ô hai bên cửa thông: [ô trong phòng massage, ô trong phòng tắm]. */
export function suiteOpening(suite: SpaSuite): readonly [Point, Point] {
  const y = suite.massage.y + 1;
  return [
    { x: suite.bath.x - 1, y },
    { x: suite.bath.x, y },
  ];
}

/** Hai giường massage ở hàng trong cùng: [trái (khách nữ), phải (khách nam)]. */
export function bedTiles(suite: SpaSuite): readonly [Point, Point] {
  const { x, y } = suite.massage;
  return [
    { x, y },
    { x: x + 1, y },
  ];
}

/** Ô cặp đôi nằm massage (giường phải; hiển thị mỗi người một giường). */
export const guestSpot = (suite: SpaSuite): Point => ({ ...bedTiles(suite)[1] });

/** Ô kỹ thuật viên đứng làm việc: ngay trước giường, trong phòng massage. */
export const therapistSpot = (suite: SpaSuite): Point => ({ x: suite.massage.x + 1, y: suite.massage.y + 1 });

/** Ô bồn sục: hàng trong cùng của phòng tắm (bồn rộng hai ô). */
export const tubSpot = (suite: SpaSuite): Point => ({ x: suite.bath.x + 1, y: suite.bath.y });

/**
 * Đường đi trên tầng 3: qua sảnh/hành lang, cộng các ô của suite `suite` và của suite đang
 * đứng. Ra/vào suite chỉ qua cửa phòng massage; massage ↔ tắm chỉ qua cửa thông.
 */
export function spaPath(layout: HotelLayout, from: Point, to: Point, suite: SpaSuite | null): Point[] | null {
  const { width, height } = layout.size;
  const start = { x: Math.round(from.x), y: Math.round(from.y) };
  const open = new Set(layout.walkable);
  for (const s of [suite, suiteAt(layout, start.x, start.y)]) {
    if (!s) continue;
    for (const room of [s.massage, s.bath]) {
      for (let y = room.y; y < room.y + room.height; y++) {
        for (let x = room.x; x < room.x + room.width; x++) open.add(tileKey({ x, y }));
      }
    }
  }
  const blocked = new Set<string>();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (!open.has(tileKey({ x, y }))) blocked.add(tileKey({ x, y }));
  }
  return findPath({ width, height, blocked }, from, to, 'enter', (a, b) => canStep(layout, a, b));
}

function canStep(layout: HotelLayout, a: Point, b: Point): boolean {
  const ra = roomAt(layout, a.x, a.y);
  const rb = roomAt(layout, b.x, b.y);
  if (ra === rb) return true;
  if (ra && rb) {
    // Chỉ qua cửa thông giữa hai phòng của cùng một suite.
    const suite = suiteAt(layout, a.x, a.y);
    if (!suite || suite !== suiteAt(layout, b.x, b.y)) return false;
    const [m, t] = suiteOpening(suite);
    const ka = tileKey(a);
    const kb = tileKey(b);
    return (ka === tileKey(m) && kb === tileKey(t)) || (ka === tileKey(t) && kb === tileKey(m));
  }
  // Giữa phòng và hành lang: chỉ qua cửa phòng massage (phòng tắm không có cửa ra hành lang).
  const room = (ra ?? rb)!;
  const inside = ra ? a : b;
  const outside = ra ? b : a;
  const isMassage = spaSuites(layout).some((s) => s.massage === room);
  return isMassage && inside.x === room.door.x && inside.y === room.door.y && outside.x === room.door.x && outside.y === room.door.y + 1;
}

/** Số suite dễ đọc: dải 0 → 301, 302…; dải 1 → 321, 322… (theo thứ tự suite trong dải). */
export function cabinLabel(cabinId: string): string {
  const [band, index] = cabinId.split('-').map(Number);
  return `Suite ${300 + (band ?? 0) * 20 + Math.floor((index ?? 0) / 2) + 1}`;
}
