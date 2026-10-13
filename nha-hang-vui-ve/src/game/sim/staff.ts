import { CLEAN_MS, EAT_MS, STOCK_CAP_BATCHES } from '../config';
import { getDish, getItemDef, STAFF_DEFS, type DishId } from '../data';
import {
  chefAtStove,
  chefs,
  findItem,
  itemsOfKind,
  nearestRoute,
  waiterCleaning,
  waiterServing,
} from '../selectors';
import type { Agent, Chef, CustomerPhase, GameState, Waiter } from '../state';
import { collectBill, depositDish, moveAlong, type GameEvent } from './common';

export function updateStaff(state: GameState, dtMs: number, events: GameEvent[]): void {
  for (const member of state.staff) {
    if (member.role === 'chef') updateChef(state, member, dtMs);
    else updateWaiter(state, member, dtMs, events);
  }
}

function goIdle(agent: Agent & { task: unknown }): void {
  agent.task = null;
  agent.path = [];
}

// ---------------------------------------------------------------- Đầu bếp

function updateChef(state: GameState, chef: Chef, dtMs: number): void {
  const { task } = chef;
  const speed = STAFF_DEFS.chef.speed;
  if (!task) return assignChef(state, chef);

  switch (task.kind) {
    case 'to-stove': {
      const stove = findItem(state, task.stoveUid);
      const dishId = state.stoveRecipes[task.stoveUid];
      if (!stove || !dishId) return goIdle(chef);
      if (!moveAlong(chef, speed, dtMs)) return;

      const def = getItemDef(stove.defId);
      const dish = getDish(dishId);
      if (def.kind !== 'stove' || state.coins < dish.cost) return goIdle(chef);
      state.coins -= dish.cost;
      const totalMs = Math.round((dish.cookSeconds * 1000) / def.cookSpeed);
      chef.task = { kind: 'cooking', stoveUid: stove.uid, dishId, remainingMs: totalMs, totalMs };
      return;
    }
    case 'cooking': {
      if (!findItem(state, task.stoveUid)) return goIdle(chef);
      task.remainingMs -= dtMs;
      if (task.remainingMs > 0) return;

      const { servings } = getDish(task.dishId);
      const route = nearestRoute(state, chef.pos, itemsOfKind(state, 'counter'));
      if (!route) {
        // Không tới được quầy: đặt món thẳng lên quầy để không mất công nấu.
        depositDish(state, task.dishId, servings);
        return goIdle(chef);
      }
      chef.path = route.path;
      chef.task = { kind: 'to-counter', dishId: task.dishId, servings };
      return;
    }
    case 'to-counter':
      if (moveAlong(chef, speed, dtMs)) {
        depositDish(state, task.dishId, task.servings);
        goIdle(chef);
      }
      return;
  }
}

/** Số suất của món đang được nấu hoặc bê lên quầy. */
function servingsInProgress(state: GameState, dishId: DishId): number {
  return chefs(state).reduce((sum, chef) => {
    const { task } = chef;
    if (task?.kind === 'cooking' && task.dishId === dishId) return sum + getDish(dishId).servings;
    if (task?.kind === 'to-counter' && task.dishId === dishId) return sum + task.servings;
    return sum;
  }, 0);
}

function assignChef(state: GameState, chef: Chef): void {
  const stoves = itemsOfKind(state, 'stove').filter((stove) => {
    const dishId = state.stoveRecipes[stove.uid];
    if (!dishId || chefAtStove(state, stove.uid)) return false;
    const dish = getDish(dishId);
    const stock = (state.counter[dishId] ?? 0) + servingsInProgress(state, dishId);
    return state.coins >= dish.cost && stock < dish.servings * STOCK_CAP_BATCHES;
  });
  const route = nearestRoute(state, chef.pos, stoves);
  if (!route) return;
  chef.task = { kind: 'to-stove', stoveUid: route.target.uid };
  chef.path = route.path;
}

// ---------------------------------------------------------------- Phục vụ

function updateWaiter(state: GameState, waiter: Waiter, dtMs: number, events: GameEvent[]): void {
  const { task } = waiter;
  const speed = STAFF_DEFS.waiter.speed;
  if (!task) return assignWaiter(state, waiter);

  switch (task.kind) {
    case 'fetch': {
      const customer = state.customers.find((c) => c.id === task.customerId);
      if (customer?.phase.kind !== 'waiting') return goIdle(waiter);
      if (!moveAlong(waiter, speed, dtMs)) return;

      const table = findItem(state, customer.tableUid);
      const route = table && nearestRoute(state, waiter.pos, [table]);
      if (!route) return goIdle(waiter);
      waiter.path = route.path;
      waiter.task = { kind: 'deliver', customerId: customer.id };
      return;
    }
    case 'deliver': {
      const customer = state.customers.find((c) => c.id === task.customerId);
      if (customer?.phase.kind !== 'waiting') return goIdle(waiter);
      if (!moveAlong(waiter, speed, dtMs)) return;
      customer.phase = { kind: 'eating', dishId: customer.phase.dishId, remainingMs: EAT_MS };
      return goIdle(waiter);
    }
    case 'to-clean':
      if (state.bills[task.tableUid] === undefined) return goIdle(waiter);
      if (moveAlong(waiter, speed, dtMs)) waiter.task = { kind: 'cleaning', tableUid: task.tableUid, remainingMs: CLEAN_MS };
      return;
    case 'cleaning': {
      if (state.bills[task.tableUid] === undefined) return goIdle(waiter);
      task.remainingMs -= dtMs;
      if (task.remainingMs > 0) return;
      const amount = collectBill(state, task.tableUid);
      if (amount !== null) events.push({ kind: 'paid', tableUid: task.tableUid, amount });
      return goIdle(waiter);
    }
  }
}

function assignWaiter(state: GameState, waiter: Waiter): void {
  // Ưu tiên bưng món cho khách sắp hết kiên nhẫn nhất.
  const hungry = state.customers
    .filter((c) => c.phase.kind === 'waiting' && !waiterServing(state, c.id))
    .sort((a, b) => patienceOf(a.phase) - patienceOf(b.phase));
  const first = hungry[0];
  if (first) {
    const route = nearestRoute(state, waiter.pos, itemsOfKind(state, 'counter'));
    if (route) {
      waiter.task = { kind: 'fetch', customerId: first.id };
      waiter.path = route.path;
      return;
    }
  }

  const dirtyTables = itemsOfKind(state, 'table').filter(
    (table) => state.bills[table.uid] !== undefined && !waiterCleaning(state, table.uid),
  );
  const route = nearestRoute(state, waiter.pos, dirtyTables);
  if (!route) return;
  waiter.task = { kind: 'to-clean', tableUid: route.target.uid };
  waiter.path = route.path;
}

function patienceOf(phase: CustomerPhase): number {
  return phase.kind === 'waiting' ? phase.patienceMs : Number.POSITIVE_INFINITY;
}
