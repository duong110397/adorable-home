/** Kiểu dữ liệu trao đổi giữa trình duyệt và API, dùng chung cho cả hai phía. */

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export interface PublicUser {
  readonly username: string;
}

export interface Credentials {
  readonly username: string;
  readonly password: string;
}

export interface AuthResponse {
  readonly user: PublicUser;
}

/** `state` là JSON thô; phía nhận luôn kiểm tra lại bằng `parseGameState`. */
export interface SaveRecord {
  readonly state: unknown;
  readonly revision: number;
  readonly updatedAt: number;
}

export interface SaveResponse {
  readonly save: SaveRecord | null;
}

export interface PutSaveRequest {
  readonly state: unknown;
  /** Revision mà client đang dựa trên; lệch với server nghĩa là thiết bị khác đã lưu trước. */
  readonly baseRevision: number;
}

export interface PutSaveResponse {
  readonly revision: number;
  readonly updatedAt: number;
}

export interface ErrorResponse {
  readonly error: string;
}

export interface ConflictResponse extends ErrorResponse {
  readonly save: SaveRecord;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Trả về thông báo lỗi tiếng Việt, hoặc `null` nếu hợp lệ. */
export function validateCredentials(username: string, password: string): string | null {
  if (!USERNAME_PATTERN.test(username)) {
    return 'Tên đăng nhập gồm 3–20 ký tự: chữ thường không dấu, số hoặc dấu gạch dưới.';
  }
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return `Mật khẩu cần từ ${PASSWORD_MIN_LENGTH} đến ${PASSWORD_MAX_LENGTH} ký tự.`;
  }
  return null;
}
