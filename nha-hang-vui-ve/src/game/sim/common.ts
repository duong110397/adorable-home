import { SERVE_XP } from '../config';
import { getDish, type Dish, type DishId } from '../data';
import type { Agent, GameState } from '../state';

/** Trả về số trong [0, 1). Inject được để test tất định. */
export type Rng = () => number;

export type GameEvent =
  | { readonly kind: 'paid'; readonly tableUid: string; readonly amount: number }
  | { readonly kind: 'angry'; readonly customerId: string }
  /** Khách sạn: khách trả phòng và trả tiền. */
  | { readonly kind: 'room-paid'; readonly roomId: string; readonly amount: number }
  /** Khách sạn: khách chờ ở quầy quá lâu nên bỏ về. */
  | { readonly kind: 'hotel-angry'; readonly guestId: string }
  /** Spa: cặp đôi massage xong và trả tiền. */
  | { readonly kind: 'spa-paid'; readonly cabinId: string; readonly amount: number }
  /** Spa: nằm chờ kỹ thuật viên quá lâu nên bỏ về. */
  | { readonly kind: 'spa-angry'; readonly guestId: string };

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

/** Tiền khách trả: giá món, cộng tiền boa theo độ đẹp và theo hạng bàn (`tableBonus`, 0.2 = +20%). */
export function customerPayment(dish: Dish, beauty: number, tableBonus = 0): number {
  return Math.round(dish.price * (1 + beauty / 100) * (1 + tableBonus));
}

/** Món của khách đã nấu xong, để trên bếp `stoveUid` chờ phục vụ. Khách đã bỏ về thì món bị bỏ. */
export function markOrderReady(state: GameState, customerId: string, dishId: DishId, stoveUid: string): void {
  const customer = state.customers.find((c) => c.id === customerId);
  if (customer?.phase.kind !== 'waiting') return;
  customer.phase.readyAt = stoveUid;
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
