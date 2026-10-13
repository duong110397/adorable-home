import { SERVE_XP } from '../config';
import { getDish, type Dish, type DishId } from '../data';
import type { Agent, GameState } from '../state';

/** Trả về số trong [0, 1). Inject được để test tất định. */
export type Rng = () => number;

export type GameEvent =
  | { readonly kind: 'paid'; readonly tableUid: string; readonly amount: number }
  | { readonly kind: 'angry'; readonly customerId: string };

export function pick<T>(items: readonly T[], rng: Rng): T {
  const value = items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
  if (value === undefined) throw new Error('Cannot pick from an empty list');
  return value;
}

/** Đi dọc `agent.path` với tốc độ `speed` ô/giây. Trả về `true` khi đã tới nơi. */
export function moveAlong(agent: Agent, speed: number, dtMs: number): boolean {
  let budget = (speed * dtMs) / 1000;
  while (budget > 0 && agent.path.length > 0) {
    const next = agent.path[0]!;
    const dx = next.x - agent.pos.x;
    const dy = next.y - agent.pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= budget) {
      agent.pos = { x: next.x, y: next.y };
      agent.path.shift();
      budget -= dist;
    } else {
      agent.pos = { x: agent.pos.x + (dx / dist) * budget, y: agent.pos.y + (dy / dist) * budget };
      budget = 0;
    }
  }
  return agent.path.length === 0;
}

export function customerPayment(dish: Dish, beauty: number): number {
  return Math.round(dish.pricePerServing * (1 + beauty / 100));
}

export function depositDish(state: GameState, dishId: DishId, servings: number): void {
  state.counter[dishId] = (state.counter[dishId] ?? 0) + servings;
  state.xp += getDish(dishId).xp;
}

/** Dọn bàn bẩn và nhận tiền khách để lại. Trả về số tiền, hoặc `null` nếu bàn không bẩn. */
export function collectBill(state: GameState, tableUid: string): number | null {
  const amount = state.bills[tableUid];
  if (amount === undefined) return null;
  delete state.bills[tableUid];
  state.coins += amount;
  state.xp += SERVE_XP;
  return amount;
}
