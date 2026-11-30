import { findPath, tileKey, type GridSize, type Point } from '../grid';

/**
 * Bố cục tầng 2, suy ra hoàn toàn từ kích thước sàn (cùng kích thước tầng 1):
 *
 *   cột 0: sảnh: đầu cầu thang (0, h-1), quầy lễ tân (0, h-2), phía trên là góc nghỉ.
 *   cột 1: hành lang dọc nối mọi tầng hành lang.
 *   hàng h-1, h-5, h-9…: hành lang ngang (từ cột 1 sang phải).
 *   giữa các hành lang: dải phòng sâu 3 ô (dải trên cùng có thể chỉ 2 ô), rộng 2 ô
 *   (phòng cuối dải ăn thêm cột lẻ). Cửa phòng ở ô dưới-trái, mở ra hành lang bên dưới.
 *
 * Mã phòng `${dải}-${thứ tự}` tính từ dưới lên / trái sang, nên mở rộng sàn không làm
 * đổi mã các phòng đã có (chỉ thêm phòng mới).
 */

export interface RoomSlot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Ô trong phòng sát hành lang (khách bước vào qua ô này). */
  readonly door: Point;
  /** Ô đặt giường: khách nghỉ và buồng phòng dọn ở đây. */
  readonly bed: Point;
}

export interface HotelLayout {
  readonly size: GridSize;
  readonly landing: Point;
  /** Ô quầy (lễ tân đứng trong ô này). */
  readonly desk: Point;
  /** Ô khách đứng làm thủ tục, ngay trước quầy. */
  readonly checkin: Point;
  readonly rooms: readonly RoomSlot[];
  /** Ô đi lại chung: đầu cầu thang + hành lang. */
  readonly walkable: ReadonlySet<string>;
}

const MIN_ROOM_DEPTH = 2;
const ROOM_DEPTH = 3;
const ROOM_WIDTH = 2;
const FIRST_ROOM_X = 2;

const cache = new Map<string, HotelLayout>();

export function hotelLayout(size: GridSize): HotelLayout {
  const key = `${size.width}x${size.height}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const { width: w, height: h } = size;
  const landing = { x: 0, y: h - 1 };
  const walkable = new Set<string>([tileKey(landing)]);
  for (let y = 0; y < h; y++) walkable.add(tileKey({ x: 1, y }));

  const rooms: RoomSlot[] = [];
  const roomCount = Math.floor((w - FIRST_ROOM_X) / ROOM_WIDTH);
  for (let band = 0, corridor = h - 1; corridor >= 0; band++, corridor -= ROOM_DEPTH + 1) {
    for (let x = 1; x < w; x++) walkable.add(tileKey({ x, y: corridor }));
    const depth = Math.min(ROOM_DEPTH, corridor);
    if (depth < MIN_ROOM_DEPTH) continue;
    const top = corridor - depth;
    for (let i = 0; i < roomCount; i++) {
      const x = FIRST_ROOM_X + i * ROOM_WIDTH;
      // Phòng cuối dải ăn thêm cột lẻ còn thừa bên phải.
      const width = i === roomCount - 1 ? w - x : ROOM_WIDTH;
      rooms.push({
        id: `${band}-${i}`,
        x,
        y: top,
        width,
        height: depth,
        door: { x, y: corridor - 1 },
        bed: { x: x + width - 1, y: top },
      });
    }
  }

  const layout: HotelLayout = { size: { ...size }, landing, desk: { x: 0, y: h - 2 }, checkin: { x: 1, y: h - 2 }, rooms, walkable };
  cache.set(key, layout);
  return layout;
}

/**
 * Chỗ đứng chờ việc của buồng phòng: các ô hành lang dọc (cột 1) không phải ngã ba
 * hành lang ngang, không phải chỗ làm thủ tục/xếp hàng. Cột 1 không có cửa phòng nào
 * mở ra nên đứng đây không chắn cửa, cũng không "nghe trộm" phòng đang có khách.
 * Ưu tiên ô xa cửa phòng nhất (không nằm sát hàng có cửa), từ trên xuống.
 */
export function staffRestSpots(layout: HotelLayout): Point[] {
  const { height: h } = layout.size;
  const doorRows = new Set(layout.rooms.map((r) => r.door.y));
  const spots: Point[] = [];
  for (let y = 0; y < h - 2; y++) {
    const corridor = (h - 1 - y) % (ROOM_DEPTH + 1) === 0;
    if (!corridor) spots.push({ x: 1, y });
  }
  return spots.sort((a, b) => Number(doorRows.has(a.y)) - Number(doorRows.has(b.y)) || a.y - b.y);
}

export function roomById(layout: HotelLayout, id: string): RoomSlot | undefined {
  return layout.rooms.find((r) => r.id === id);
}

export function roomAt(layout: HotelLayout, x: number, y: number): RoomSlot | undefined {
  return layout.rooms.find((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
}

/**
 * Đường đi trên tầng 2: chỉ qua sảnh/hành lang, cộng thêm các ô của phòng `roomId`
 * (để vào tới giường) và của phòng đang đứng (để đi ra). Ra/vào phòng chỉ qua cửa:
 * bước giữa ô trong phòng và ô ngoài phòng chỉ hợp lệ ở ô cửa ↔ ô hành lang ngay dưới.
 * Đích là ô bị chặn (quầy) vẫn tới được nhờ kiểu "vào ô đích".
 */
export function hotelPath(layout: HotelLayout, from: Point, to: Point, roomId: string | null = null): Point[] | null {
  const { width, height } = layout.size;
  const open = new Set(layout.walkable);
  const start = { x: Math.round(from.x), y: Math.round(from.y) };
  const rooms = [roomId ? roomById(layout, roomId) : undefined, roomAt(layout, start.x, start.y)];
  for (const room of rooms) {
    if (!room) continue;
    for (let y = room.y; y < room.y + room.height; y++) {
      for (let x = room.x; x < room.x + room.width; x++) open.add(tileKey({ x, y }));
    }
  }
  const blocked = new Set<string>();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const key = tileKey({ x, y });
      if (!open.has(key)) blocked.add(key);
    }
  }
  return findPath({ width, height, blocked }, from, to, 'enter', (a, b) => throughDoor(layout, a, b));
}

/** Bước a → b không xuyên vách: cùng phòng (hoặc cùng ngoài hành lang), hoặc đi qua đúng cửa. */
function throughDoor(layout: HotelLayout, a: Point, b: Point): boolean {
  const ra = roomAt(layout, a.x, a.y);
  const rb = roomAt(layout, b.x, b.y);
  if (ra === rb) return true;
  if (ra && rb) return false;
  const room = (ra ?? rb)!;
  const inside = ra ? a : b;
  const outside = ra ? b : a;
  return inside.x === room.door.x && inside.y === room.door.y && outside.x === room.door.x && outside.y === room.door.y + 1;
}
