import {
  BASE_SPAWN_MS,
  CUSTOMER_SPEED,
  MIN_SPAWN_MS,
  PATIENCE_MS,
  RETRY_SPAWN_MS,
} from '../config';
import { CUSTOMER_AVATARS, getDish } from '../data';
import { findPath, type Point } from '../grid';
import { pickOrder } from '../orders';
import {
  blockedTiles,
  isTableFree,
  itemsOfKind,
  effectiveBeauty,
  tablePayBonus,
  waiterServing,
} from '../selectors';
import { doorPoint, type Customer, type GameState } from '../state';
import { customerPayment, moveAlong, pick, type GameEvent, type Rng } from './common';
import { maybeLitter } from './trash';

function spawnIntervalMs(beauty: number, rng: Rng): number {
  const base = BASE_SPAWN_MS / (1 + beauty / 50);
  return Math.max(MIN_SPAWN_MS, Math.round(base * (0.75 + rng() * 0.5)));
}

export function spawnCustomers(state: GameState, dtMs: number, rng: Rng): void {
  state.spawnCooldownMs -= dtMs;
  if (state.spawnCooldownMs > 0) return;
  state.spawnCooldownMs = trySpawn(state, rng) ? spawnIntervalMs(effectiveBeauty(state), rng) : RETRY_SPAWN_MS;
}

function trySpawn(state: GameState, rng: Rng): boolean {
  const door = doorPoint(state);
  const blocked = blockedTiles(state);
  const options = itemsOfKind(state, 'table').flatMap((table) => {
    if (!isTableFree(state, table.uid)) return [];
    const path = findPath(blocked, door, table, 'enter');
    return path ? [{ table, path }] : [];
  });
  if (options.length === 0) return false;

  const { table, path } = pick(options, rng);
  state.customers.push({
    id: `c${state.nextUid++}`,
    avatar: pick(CUSTOMER_AVATARS, rng),
    tableUid: table.uid,
    pos: door,
    path,
    phase: { kind: 'arriving' },
  });
  return true;
}

export function updateCustomers(state: GameState, dtMs: number, rng: Rng, events: GameEvent[]): void {
  for (const customer of [...state.customers]) {
    const { phase } = customer;
    switch (phase.kind) {
      case 'arriving':
        if (moveAlong(customer, CUSTOMER_SPEED, dtMs)) {
          customer.phase = { kind: 'waiting', dishId: pickOrder(state.xp, rng).id, patienceMs: PATIENCE_MS, readyAt: null };
        }
        break;
      case 'waiting': {
        // Phục vụ đã bưng món tới thì khách kiên nhẫn chờ.
        const waiter = waiterServing(state, customer.id);
        if (waiter?.task?.kind === 'deliver') break;
        phase.patienceMs -= dtMs;
        if (phase.patienceMs <= 0) {
          maybeLitter(state, customer, 'angry', rng);
          leave(state, customer, 'angry');
          events.push({ kind: 'angry', customerId: customer.id });
        }
        break;
      }
      case 'eating':
        phase.remainingMs -= dtMs;
        if (phase.remainingMs <= 0) {
          state.bills[customer.tableUid] = customerPayment(
            getDish(phase.dishId),
            effectiveBeauty(state),
            tablePayBonus(state, customer.tableUid),
          );
          state.servedTotal += 1;
          maybeLitter(state, customer, 'happy', rng);
          leave(state, customer, 'happy');
        }
        break;
      case 'leaving':
        if (moveAlong(customer, CUSTOMER_SPEED, dtMs)) {
          state.customers = state.customers.filter((c) => c.id !== customer.id);
        }
        break;
    }
  }
}

function leave(state: GameState, customer: Customer, mood: 'happy' | 'angry'): void {
  const door: Point = doorPoint(state);
  customer.phase = { kind: 'leaving', mood };
  // Không có đường ra (người chơi chặn lối) thì cho khách biến mất ở bước sau.
  customer.path = findPath(blockedTiles(state), customer.pos, door, 'enter') ?? [];
}
