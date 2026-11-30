import {
  BASE_SPAWN_MS,
  CUSTOMER_SPEED,
  MIN_SPAWN_MS,
  PATIENCE_MS,
  RETRY_SPAWN_MS,
} from '../config';
import { cellsOf, CUSTOMER_AVATARS, getDish, getItemDef } from '../data';
import { findPath, type Point } from '../grid';
import { pickOrder } from '../orders';
import {
  blockedTiles,
  isTableFree,
  itemsOfKind,
  effectiveBeauty,
  seatedCustomer,
  seatTile,
  tablePayBonus,
  waiterServing,
} from '../selectors';
import { doorPoint, type Customer, type GameState } from '../state';
import { customerPayment, moveAlong, pick, type GameEvent, type Rng } from './common';
import { sendCoupleUpstairs } from '../hotel/sim';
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

/**
 * Đón khách vào một bàn trống: bàn đơn 1 khách, bàn đôi một cặp đôi (2 khách vào cùng lúc,
 * mỗi người một ghế). Cần có đường tới mọi ghế của bàn.
 */
function trySpawn(state: GameState, rng: Rng): boolean {
  const door = doorPoint(state);
  const blocked = blockedTiles(state);
  const options = itemsOfKind(state, 'table').flatMap((table) => {
    if (!isTableFree(state, table.uid)) return [];
    const seats = cellsOf(getItemDef(table.defId));
    const paths: Point[][] = [];
    for (let seat = 0; seat < seats; seat++) {
      const path = findPath(blocked, door, seatTile(table, seat), 'enter');
      if (!path) return [];
      paths.push(path);
    }
    return [{ table, paths }];
  });
  if (options.length === 0) return false;

  const { table, paths } = pick(options, rng);
  paths.forEach((path, seat) => {
    const customer: Customer = {
      id: `c${state.nextUid++}`,
      avatar: pick(CUSTOMER_AVATARS, rng),
      tableUid: table.uid,
      pos: door,
      path,
      phase: { kind: 'arriving' },
    };
    if (seat === 1) customer.seat = 1;
    state.customers.push(customer);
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
          // Bàn đôi: tiền hai người cộng dồn, dọn bàn khi cả hai đã đi.
          state.bills[customer.tableUid] =
            (state.bills[customer.tableUid] ?? 0) +
            customerPayment(getDish(phase.dishId), effectiveBeauty(state), tablePayBonus(state, customer.tableUid));
          state.servedTotal += 1;
          maybeLitter(state, customer, 'happy', rng);
          leave(state, customer, 'happy');
          // Ăn no rồi thì cặp đôi lên tầng 2 thuê phòng (nếu khách sạn còn phòng).
          // Bàn đôi: người ăn xong sau cùng mới rủ (cả cặp chỉ thuê một phòng).
          if (!seatedCustomer(state, customer.tableUid) && sendCoupleUpstairs(state, rng)) {
            for (const c of state.customers) if (c.tableUid === customer.tableUid && c.phase.kind === 'leaving') c.upstairs = true;
          }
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
