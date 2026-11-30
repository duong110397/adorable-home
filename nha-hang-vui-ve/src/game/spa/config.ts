import type { SpaTier, TherapistGender } from '../state';

/** Xây tầng 3 spa: cần có tầng 2, đủ cấp và xu. */
export const SPA_UNLOCK_LEVEL = 12;
export const SPA_BUILD_COST = 8_000;

export const SPA_GUEST_SPEED = 1.6;
/** Nằm chờ đủ hai kỹ thuật viên quá lâu thì bỏ về. */
export const SPA_PATIENCE_MS = 35_000;
/** Thời gian thay khăn, xả bồn sau mỗi lượt. */
export const TOWEL_MS = 3_500;
/** Leo cầu thang từ tầng 2 lên tầng 3 (sau khi ra tới đầu cầu thang tầng 2). */
export const CLIMB_MS = 1_500;

/** Dịch vụ đặc biệt: kéo dài bước massage thêm bấy nhiêu. */
export const SPECIAL_EXTRA_MS = 15_000;
/** Dịch vụ đặc biệt: trả thêm phần trăm này trên giá trọn gói. */
export const SPECIAL_BONUS = 0.6;
/** Phần trăm cặp đôi đồng ý khi dịch vụ đặc biệt đang bật. */
export const SPECIAL_ACCEPT_PERCENT = 70;

export interface SpaTierDef {
  readonly tier: SpaTier;
  readonly name: string;
  readonly emoji: string;
  /** Giá mở phòng (hạng đầu) hoặc nâng lên hạng này. */
  readonly cost: number;
  /** Tiền trọn gói một lượt (massage + tắm sục, chưa tính tiền boa từ độ đẹp). */
  readonly rate: number;
  /** Bước 1: massage tinh dầu. */
  readonly massageMs: number;
  /** Bước 2: tắm bồn sục. */
  readonly bathMs: number;
  readonly xp: number;
}

export const SPA_TIERS: Readonly<Record<SpaTier, SpaTierDef>> = {
  massage: { tier: 'massage', name: 'Suite tiêu chuẩn', emoji: '💆', cost: 600, rate: 90, massageMs: 25_000, bathMs: 30_000, xp: 5 },
  stone: { tier: 'stone', name: 'Suite đá nóng', emoji: '🪨', cost: 1_800, rate: 180, massageMs: 30_000, bathMs: 35_000, xp: 8 },
  jacuzzi: { tier: 'jacuzzi', name: 'Suite VIP hoa hồng', emoji: '🌹', cost: 4_500, rate: 360, massageMs: 35_000, bathMs: 45_000, xp: 12 },
};

export const SPA_TIER_ORDER: readonly SpaTier[] = ['massage', 'stone', 'jacuzzi'];

export function nextSpaTier(tier: SpaTier): SpaTier | null {
  return SPA_TIER_ORDER[SPA_TIER_ORDER.indexOf(tier) + 1] ?? null;
}

export const isSpaTier = (v: unknown): v is SpaTier => v === 'massage' || v === 'stone' || v === 'jacuzzi';
export const isTherapistGender = (v: unknown): v is TherapistGender => v === 'female' || v === 'male';

export const THERAPIST_BASE_PRICE = 350;
/** Ô/giây. */
export const THERAPIST_SPEED = 2.6;

export interface TherapistDef {
  readonly title: string;
  readonly emoji: string;
  readonly duty: string;
}

export const THERAPISTS: Readonly<Record<TherapistGender, TherapistDef>> = {
  female: { title: 'Kỹ thuật viên nữ', emoji: '💆‍♀️', duty: 'Massage tinh dầu cho khách nam; rảnh thì thay khăn, xả bồn' },
  male: { title: 'Kỹ thuật viên nam', emoji: '💆‍♂️', duty: 'Massage tinh dầu cho khách nữ; rảnh thì thay khăn, xả bồn' },
};

export const THERAPIST_GENDERS: readonly TherapistGender[] = ['female', 'male'];
