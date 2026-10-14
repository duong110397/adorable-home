/**
 * Chu kỳ ngày/đêm của khung cảnh: 30 phút ngày rồi 30 phút đêm, tính theo đồng hồ chung
 * (Date.now) nên mọi thiết bị thấy cùng một lúc. Chỉ dùng cho hình ảnh, không ảnh hưởng game.
 */

export const PHASE_MS = 30 * 60_000;
export const CYCLE_MS = 2 * PHASE_MS;
/** Hoàng hôn/bình minh: khoảng cuối mỗi pha để bầu trời chuyển màu từ từ. */
export const TRANSITION_MS = 90_000;

export type Phase = 'day' | 'night';
export type TimeOfDay = 'day' | 'evening' | 'night';

export interface Sky {
  readonly phase: Phase;
  /** Độ tối 0 (trưa) → 1 (đêm hẳn), chuyển mượt trong lúc hoàng hôn/bình minh. */
  readonly darkness: number;
  /** Độ đậm của ráng chiều/bình minh, cao nhất ở giữa lúc chuyển. */
  readonly glow: number;
  /** Nhãn rời rạc cho các chi tiết chỉ cần bật/tắt (đèn, cửa sổ). */
  readonly time: TimeOfDay;
  /** Vị trí mặt trời/mặt trăng theo % khung trời (x từ trái, y từ trên). */
  readonly sun: { readonly x: number; readonly y: number };
  readonly moon: { readonly x: number; readonly y: number };
  readonly msLeft: number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Vị trí trên vòng cung: mọc ở mép trái (dưới chân trời), lên cao giữa trời, lặn ở mép phải. */
function arc(progress: number): { x: number; y: number } {
  return { x: 6 + 88 * progress, y: 92 - 76 * Math.sin(Math.PI * progress) };
}

/** Vị trí khuất dưới chân trời khi không phải pha của nó. */
const HIDDEN = { x: 50, y: 140 };

export function skyAt(now: number): Sky {
  const inCycle = ((now % CYCLE_MS) + CYCLE_MS) % CYCLE_MS;
  const phase: Phase = inCycle < PHASE_MS ? 'day' : 'night';
  const elapsed = phase === 'day' ? inCycle : inCycle - PHASE_MS;
  const progress = elapsed / PHASE_MS;
  const msLeft = PHASE_MS - elapsed;

  // Cuối ngày tối dần (hoàng hôn), cuối đêm sáng dần (bình minh).
  const fade = clamp01(1 - msLeft / TRANSITION_MS);
  const darkness = phase === 'day' ? fade : 1 - fade;
  const glow = 1 - Math.abs(darkness * 2 - 1);
  const time: TimeOfDay = darkness >= 0.75 ? 'night' : darkness > 0.15 ? 'evening' : 'day';

  return {
    phase,
    darkness,
    glow: glow > 0.001 ? glow : 0,
    time,
    sun: phase === 'day' ? arc(progress) : HIDDEN,
    moon: phase === 'night' ? arc(progress) : HIDDEN,
    msLeft,
  };
}
