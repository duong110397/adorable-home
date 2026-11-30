import { MAX_CATCHUP_MS, STEP_MS } from './config';
import type { GameState } from './state';
import type { GameEvent, Rng } from './sim/common';
import { spawnCustomers, updateCustomers } from './sim/customers';
import { updateStaff } from './sim/staff';
import { updateStoves } from './sim/stoves';
import { stepHotel } from './hotel/sim';
import { stepSpa } from './spa/sim';

export type { GameEvent, Rng } from './sim/common';

export interface AdvanceResult {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

/** Một bước mô phỏng cố định. Thay đổi trực tiếp `state`. */
export function step(state: GameState, dtMs: number, rng: Rng, events: GameEvent[]): void {
  spawnCustomers(state, dtMs, rng);
  updateCustomers(state, dtMs, rng, events);
  updateStaff(state, dtMs, events);
  updateStoves(state, dtMs);
  stepHotel(state, dtMs, events);
  stepSpa(state, dtMs, events);
}

/**
 * Mô phỏng từ `lastUpdatedAt` tới `now` theo bước STEP_MS. Thời gian vắng mặt quá
 * MAX_CATCHUP_MS bị cắt bớt để tab không bị treo khi mở lại sau nhiều ngày.
 */
export function advance(prev: GameState, now: number, rng: Rng = Math.random): AdvanceResult {
  const state = structuredClone(prev);
  const events: GameEvent[] = [];
  state.lastUpdatedAt = Math.min(now, Math.max(state.lastUpdatedAt, now - MAX_CATCHUP_MS));

  while (now - state.lastUpdatedAt >= STEP_MS) {
    step(state, STEP_MS, rng, events);
    state.lastUpdatedAt += STEP_MS;
  }
  return { state, events };
}
