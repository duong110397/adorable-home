import { DISHES, type Dish } from './data';
import { levelFromXp } from './levels';
import type { Rng } from './sim/common';

export interface OrderChance {
  readonly dish: Dish;
  /** Xác suất được gọi, trong khoảng (0, 1]. */
  readonly chance: number;
}

/**
 * Tỉ lệ khách gọi từng món đã mở khóa: giảm dần đều theo hạng, món cao cấp nhất
 * hiếm nhất. Với n món, trọng số lần lượt là n, n-1, …, 1.
 */
export function orderChances(xp: number): OrderChance[] {
  const level = levelFromXp(xp);
  const unlocked = DISHES.filter((dish) => dish.unlockLevel <= level);
  const weights = unlocked.map((_, index) => unlocked.length - index);
  const total = weights.reduce((sum, w) => sum + w, 0);
  return unlocked.map((dish, index) => ({ dish, chance: (weights[index] ?? 0) / total }));
}

export function pickOrder(xp: number, rng: Rng): Dish {
  const chances = orderChances(xp);
  let roll = rng();
  for (const { dish, chance } of chances) {
    roll -= chance;
    if (roll < 0) return dish;
  }
  const last = chances.at(-1);
  if (!last) throw new Error('Không có món nào được mở khóa');
  return last.dish;
}
