/**
 * Thoại vọng ra từ phòng đang "bận" ở tầng 2 và phòng massage ở tầng 3: tán tỉnh, hài hước,
 * chỉ ám chỉ. Câu được chọn theo thời gian + mã phòng nên mỗi phòng nói một nhịp khác nhau
 * mà không cần lưu trạng thái.
 */

/** `staff`: kỹ thuật viên spa nói. */
export type Speaker = 'him' | 'her' | 'room' | 'staff';

export interface RomanceLine {
  readonly speaker: Speaker;
  readonly text: string;
}

const LINES: readonly RomanceLine[] = [
  { speaker: 'her', text: 'Anh ơi~ 💕' },
  { speaker: 'him', text: 'Em yêu 😘' },
  { speaker: 'room', text: 'Cót két… cót két 🛏️' },
  { speaker: 'her', text: 'Nhẹ thôi anh, giường kêu kìa 🙈' },
  { speaker: 'him', text: 'Phòng này cách âm mà 😏' },
  { speaker: 'her', text: 'Ui da~ 😳' },
  { speaker: 'room', text: 'Rầm! 💥' },
  { speaker: 'him', text: 'Xin lỗi, đụng đầu vào thành giường 🤕' },
  { speaker: 'her', text: 'Tắt đèn đi anh 🌙' },
  { speaker: 'him', text: 'Cho anh thêm 5 phút nữa 🥵' },
  { speaker: 'her', text: 'Hihi, nhột quá 🤭' },
  { speaker: 'room', text: '🎵 nhạc nhẹ nổi lên… 🎷' },
  { speaker: 'him', text: 'Hiệp 2 nhé em? 💪' },
  { speaker: 'her', text: 'Anh ăn gì mà khoẻ thế 😵‍💫' },
  { speaker: 'him', text: 'Món của nhà hàng dưới kia đấy 🍜' },
  { speaker: 'her', text: 'Khẽ thôi, lễ tân nghe thấy bây giờ 🤫' },
  { speaker: 'room', text: 'Chăn rơi xuống đất 🫣' },
  { speaker: 'him', text: 'Em đẹp quá 😍' },
];

/** Phòng massage tầng 3: thư giãn, nhột, "đúng chỗ đó rồi". */
const SPA_LINES: readonly RomanceLine[] = [
  { speaker: 'her', text: 'Ưm… dễ chịu quá 😌' },
  { speaker: 'staff', text: 'Anh chị thả lỏng vai nhé ✋' },
  { speaker: 'him', text: 'Mạnh tay thêm chút nữa em ơi 💪' },
  { speaker: 'her', text: 'Á… đúng chỗ đó rồi 😳' },
  { speaker: 'room', text: '🎵 tiếng suối róc rách… 🎋' },
  { speaker: 'him', text: 'Ngủ quên mất thôi 😴' },
  { speaker: 'staff', text: 'Tinh dầu oải hương nha chị 💜' },
  { speaker: 'her', text: 'Nhột quá hihi 🤭' },
  { speaker: 'room', text: 'Rắc… rắc… (xương kêu) 🦴' },
  { speaker: 'him', text: 'Đi chơi xong massage là chuẩn bài 👌' },
  { speaker: 'her', text: 'Anh ơi, mai mình quay lại nhé 💕' },
  { speaker: 'staff', text: 'Hít sâu… thở ra… 🌬️' },
  { speaker: 'room', text: 'Mùi nến thơm lan toả 🕯️' },
  { speaker: 'him', text: 'Lưng anh như được sinh ra lần nữa 😇' },
];

/**
 * Dịch vụ đặc biệt ở phòng massage tầng 3: kỹ thuật viên "chiều" khách, người yêu nằm ngay
 * sau vách ngăn. Hài hước, lén lút, chỉ ám chỉ.
 */
const SPECIAL_LINES: readonly RomanceLine[] = [
  { speaker: 'staff', text: 'Gói này không có trong menu đâu nha 😉' },
  { speaker: 'him', text: 'Người yêu anh nằm ngay sau vách đấy… khẽ thôi 🤫' },
  { speaker: 'her', text: 'Anh kỹ thuật viên ơi, tay nghề cao quá 😳' },
  { speaker: 'staff', text: 'Thêm 15 phút, tính phí riêng nha 💸' },
  { speaker: 'room', text: 'Vách ngăn rung bần bật 🎋' },
  { speaker: 'him', text: 'Em ơi có nghe gì không? Không à, chắc nhạc thôi 🎵' },
  { speaker: 'her', text: 'Dầu này… trơn ghê 🫣' },
  { speaker: 'staff', text: 'Cứ thả lỏng, để em lo hết 😏' },
  { speaker: 'room', text: 'Khăn trắng nhấp nhô như sóng 🌊' },
  { speaker: 'him', text: 'Massage gì mà ra cả mồ hôi thế này 🥵' },
  { speaker: 'staff', text: 'Khách quen là có khuyến mãi nè 😘' },
  { speaker: 'her', text: 'Bên kia sao im re vậy anh? 🤨' },
  { speaker: 'room', text: 'Cót két… cót két… (cả hai giường) 🛏️🛏️' },
  { speaker: 'staff', text: 'Nhớ đánh giá 5 sao cho em nha ⭐' },
];

const LINE_MS = 2_600;
/** Khoảng lặng giữa hai câu (phần cuối của mỗi nhịp không hiển thị gì). */
const PAUSE_MS = 900;

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Câu đang được nói trong phòng `roomId` tại thời điểm `now`, hoặc `null` khi đang lặng. */
export function romanceLine(roomId: string, now: number): RomanceLine | null {
  return lineAt(LINES, roomId, now);
}

/** Câu thoại phòng massage (tầng 3), cùng nhịp với `romanceLine`. */
export function spaLine(cabinId: string, now: number): RomanceLine | null {
  return lineAt(SPA_LINES, `spa:${cabinId}`, now);
}

/** Câu thoại lúc làm dịch vụ đặc biệt (tầng 3), cùng nhịp với `romanceLine`. */
export function specialLine(cabinId: string, now: number): RomanceLine | null {
  return lineAt(SPECIAL_LINES, `spa-x:${cabinId}`, now);
}

function lineAt(lines: readonly RomanceLine[], roomId: string, now: number): RomanceLine | null {
  const seed = hash(roomId);
  const t = now + (seed % LINE_MS);
  if (t % LINE_MS >= LINE_MS - PAUSE_MS) return null;
  const beat = Math.floor(t / LINE_MS);
  // Bước nhảy nguyên tố cùng nhau với độ dài danh sách (18, 14): đi hết mọi câu trước khi lặp.
  const step = 5;
  return lines[(seed + beat * step) % lines.length] ?? null;
}
