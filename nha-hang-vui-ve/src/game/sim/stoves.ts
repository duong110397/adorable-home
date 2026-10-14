import { getDish, getItemDef } from '../data';
import { chefPresentAt, itemsOfKind, stoveForOrder } from '../selectors';
import type { Customer, GameState, PlacedItem } from '../state';
import { markOrderReady } from './common';

/** Bếp không có đầu bếp đứng vẫn tự nấu nhưng chậm gấp đôi. */
export const UNSTAFFED_COOK_RATE = 0.5;

function cookSpeedOf(stove: PlacedItem): number {
  const def = getItemDef(stove.defId);
  return def.kind === 'stove' ? def.cookSpeed : 1;
}

/** Tốc độ nấu hiện tại so với bếp ga có đầu bếp (1). */
function effectiveCookRate(state: GameState, stove: PlacedItem): number {
  return cookSpeedOf(stove) * (chefPresentAt(state, stove) ? 1 : UNSTAFFED_COOK_RATE);
}

function patienceOf(customer: Customer): number {
  return customer.phase.kind === 'waiting' ? customer.phase.patienceMs : Number.POSITIVE_INFINITY;
}

/** Nấu tiếp các món đang nấu; bếp rảnh nhận order gấp nhất (bếp nhanh hơn nhận trước). */
export function updateStoves(state: GameState, dtMs: number): void {
  const stoves = itemsOfKind(state, 'stove').sort((a, b) => effectiveCookRate(state, b) - effectiveCookRate(state, a));

  for (const stove of stoves) {
    const job = state.stoveJobs[stove.uid];
    if (!job) continue;
    const customer = state.customers.find((c) => c.id === job.customerId);
    if (customer?.phase.kind !== 'waiting') {
      // Khách đã bỏ về: bỏ món đang nấu.
      delete state.stoveJobs[stove.uid];
      continue;
    }
    const rate = chefPresentAt(state, stove) ? 1 : UNSTAFFED_COOK_RATE;
    job.remainingMs -= dtMs * rate;
    if (job.remainingMs <= 0) {
      markOrderReady(state, job.customerId, job.dishId, stove.uid);
      delete state.stoveJobs[stove.uid];
    }
  }

  for (const stove of stoves) {
    if (state.stoveJobs[stove.uid]) continue;
    const order = state.customers
      .filter((c) => c.phase.kind === 'waiting' && c.phase.readyAt === null && !stoveForOrder(state, c.id))
      .sort((a, b) => patienceOf(a) - patienceOf(b))[0];
    if (order?.phase.kind !== 'waiting') return;
    const totalMs = Math.round((getDish(order.phase.dishId).cookSeconds * 1000) / cookSpeedOf(stove));
    state.stoveJobs[stove.uid] = { customerId: order.id, dishId: order.phase.dishId, remainingMs: totalMs, totalMs };
  }
}
