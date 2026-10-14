/** Biển hiệu ngoài mặt tiền: người chơi tự đặt tên, màu, biểu tượng và vị trí. */

export const SIGN_COLORS = ['red', 'green', 'blue', 'purple', 'orange', 'black'] as const;
export type SignColor = (typeof SIGN_COLORS)[number];

export const SIGN_COLOR_LABELS: Readonly<Record<SignColor, string>> = {
  red: 'Đỏ',
  green: 'Xanh lá',
  blue: 'Xanh dương',
  purple: 'Tím',
  orange: 'Cam',
  black: 'Đen',
};

export const SIGN_ICONS = ['🍜', '🍲', '🥢', '🍳', '🍚', '🥖', '🍤', '🧋', '☕', '🍰', '🐱', '⭐'] as const;
export type SignIcon = (typeof SIGN_ICONS)[number];

export const SIGN_TEXT_MAX = 24;
/** Vị trí biển hiệu theo % chiều ngang mặt tiền; chừa mép để biển không tràn ra ngoài. */
export const SIGN_X_MIN = 12;
export const SIGN_X_MAX = 88;

export interface Sign {
  text: string;
  color: SignColor;
  icon: SignIcon;
  x: number;
}

export const DEFAULT_SIGN: Readonly<Sign> = { text: 'Nhà Hàng Vui Vẻ', color: 'red', icon: '🍜', x: 50 };

export const isSignColor = (value: unknown): value is SignColor => SIGN_COLORS.some((c) => c === value);
export const isSignIcon = (value: unknown): value is SignIcon => SIGN_ICONS.some((i) => i === value);

/**
 * Chuẩn hóa tên: bỏ ký tự điều khiển/vô hình, gộp khoảng trắng, cắt theo số ký tự hiển thị
 * (không cắt giữa chừng một emoji hay chữ có dấu).
 */
export function normalizeSignText(raw: string): string {
  // Đổi mọi khoảng trắng (cả xuống dòng) thành dấu cách trước, rồi mới bỏ ký tự điều khiển/vô hình,
  // để "Bà\nTư" thành "Bà Tư" chứ không dính thành "BàTư".
  const cleaned = raw
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim();
  return Array.from(cleaned).slice(0, SIGN_TEXT_MAX).join('');
}

export function clampSignX(x: number): number {
  return Math.round(Math.min(SIGN_X_MAX, Math.max(SIGN_X_MIN, x)) * 10) / 10;
}

/** Đọc biển hiệu từ dữ liệu không tin cậy; phần nào lỗi thì dùng mặc định. */
export function readSign(value: unknown): Sign {
  const v = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const text = typeof v.text === 'string' ? normalizeSignText(v.text) : '';
  return {
    text: text || DEFAULT_SIGN.text,
    color: isSignColor(v.color) ? v.color : DEFAULT_SIGN.color,
    icon: isSignIcon(v.icon) ? v.icon : DEFAULT_SIGN.icon,
    x: typeof v.x === 'number' && Number.isFinite(v.x) ? clampSignX(v.x) : DEFAULT_SIGN.x,
  };
}
