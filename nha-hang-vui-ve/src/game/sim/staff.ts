import { CLEAN_MS, EAT_MS, SERVE_XP, SWEEP_MS } from '../config';
import { STAFF_DEFS } from '../data';
import { findPath, type Point } from '../grid';
import {
  blockedTiles,
  canCollectTable,
  findItem,
  freeStoves,
  isChefAtStation,
  janitorFor,
  itemsOfKind,
  nearestRoute,
  waiterCleaning,
  waiterServing,
} from '../selectors';
import type { Chef, Customer, GameState, Janitor, Waiter } from '../state';
import { pickupSpot } from '../stations';
import { collectBill, moveAlong, type GameEvent } from './common';
import { removeTrash } from './trash';

export function updateStaff(state: GameState, dtMs: number, events: GameEvent[]): void {
  for (const member of state.staff) {
    if (member.role === 'chef') updateChef(state, member, dtMs);
    else if (member.role === 'waiter') updateWaiter(state, member, dtMs, events);
    else updateJanitor(state, member, dtMs);
  }
}

/** Khách đang chờ món này (order còn hiệu lực). */
function waitingCustomer(state: GameState, customerId: string): Customer | undefined {
  const customer = state.customers.find((c) => c.id === customerId);
  return customer?.phase.kind === 'waiting' ? customer : undefined;
}

function patienceOf(customer: Customer): number {
  return customer.phase.kind === 'waiting' ? customer.phase.patienceMs : Number.POSITIVE_INFINITY;
}

// ---------------------------------------------------------------- Đầu bếp

/**
 * Giữ cho đầu bếp có một bếp riêng; mất bếp (bị bán) thì nhận bếp trống gần nhất đi tới được.
 * Đầu bếp đứng ngay trong ô bếp nên đi theo kiểu "vào ô đích".
 */
function ensureStation(state: GameState, chef: Chef): void {
  if (chef.stationUid && findItem(state, chef.stationUid)) return;
  chef.stationUid = null;
  const blocked = blockedTiles(state);
  let best: { uid: string; path: Point[] } | null = null;
  for (const stove of freeStoves(state)) {
    const path = findPath(blocked, chef.pos, stove, 'enter');
    if (path && (!best || path.length < best.path.length)) best = { uid: stove.uid, path };
  }
  if (!best) return;
  chef.stationUid = best.uid;
  chef.path = best.path;
}

/** Đầu bếp chỉ cần đứng vào bếp của mình; việc nấu do bếp đảm nhận (xem sim/stoves). */
function updateChef(state: GameState, chef: Chef, dtMs: number): void {
  ensureStation(state, chef);
  const stove = chef.stationUid ? findItem(state, chef.stationUid) : undefined;
  if (!stove) return;
  // Lệch chỗ (bếp vừa bị dời, hoặc đường bị chặn trước đó) thì tìm đường về bếp.
  if (chef.path.length === 0 && !isChefAtStation(chef, stove)) {
    chef.path = findPath(blockedTiles(state), chef.pos, stove, 'enter') ?? [];
  }
  moveAlong(chef, STAFF_DEFS.chef.speed, dtMs);
}

// ---------------------------------------------------------------- Phục vụ

function goIdle(waiter: Waiter): void {
  waiter.task = null;
  waiter.path = [];
}

function updateWaiter(state: GameState, waiter: Waiter, dtMs: number, events: GameEvent[]): void {
  const { task } = waiter;
  const speed = STAFF_DEFS.waiter.speed;
  if (!task) return assignWaiter(state, waiter);

  switch (task.kind) {
    case 'fetch': {
      const customer = waitingCustomer(state, task.customerId);
      if (customer?.phase.kind !== 'waiting' || customer.phase.readyAt === null) return goIdle(waiter);
      if (!moveAlong(waiter, speed, dtMs)) return;

      // Đã lấy món ở bếp, bưng ra bàn.
      const table = findItem(state, customer.tableUid);
      const route = table && nearestRoute(state, waiter.pos, [table]);
      if (!route) return goIdle(waiter);
      waiter.path = route.path;
      waiter.task = { kind: 'deliver', customerId: customer.id };
      return;
    }
    case 'deliver': {
      const customer = waitingCustomer(state, task.customerId);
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
      moveAlong(waiter, speed, dtMs);
      task.remainingMs -= dtMs;
      if (task.remainingMs > 0) return;
      const amount = collectBill(state, task.tableUid);
      if (amount !== null) events.push({ kind: 'paid', tableUid: task.tableUid, amount });
      return goIdle(waiter);
    }
  }
}

function assignWaiter(state: GameState, waiter: Waiter): void {
  // Ưu tiên ra bếp lấy món đã xong cho khách sắp hết kiên nhẫn nhất.
  const ready = state.customers
    .filter((c) => c.phase.kind === 'waiting' && c.phase.readyAt !== null && !waiterServing(state, c.id))
    .sort((a, b) => patienceOf(a) - patienceOf(b));
  const blocked = blockedTiles(state);
  for (const customer of ready) {
    if (customer.phase.kind !== 'waiting' || customer.phase.readyAt === null) continue;
    const stove = findItem(state, customer.phase.readyAt);
    // Lấy món ở ô phía trước bếp.
    const path = stove && findPath(blocked, waiter.pos, pickupSpot(stove), 'enter');
    if (!path) continue;
    waiter.task = { kind: 'fetch', customerId: customer.id };
    waiter.path = path;
    return;
  }

  // Dọn bàn: bước hẳn vào ô bàn (đứng sau bàn) chứ không đứng ở ô bên cạnh.
  const dirtyTables = itemsOfKind(state, 'table').filter(
    (table) => canCollectTable(state, table.uid) && !waiterCleaning(state, table.uid),
  );
  const route = nearestRoute(state, waiter.pos, dirtyTables, 'enter');
  if (!route) return;
  waiter.task = { kind: 'to-clean', tableUid: route.target.uid };
  waiter.path = route.path;
}

// ---------------------------------------------------------------- Vệ sinh

function updateJanitor(state: GameState, janitor: Janitor, dtMs: number): void {
  const { task } = janitor;
  if (!task) return assignJanitor(state, janitor);

  const trash = state.trash.find((t) => t.id === task.trashId);
  // Rác đã được nhặt (người chơi bấm, hoặc bị đồ đè lên): rảnh tay.
  if (!trash) {
    janitor.task = null;
    janitor.path = [];
    return;
  }

  switch (task.kind) {
    case 'to-trash':
      if (moveAlong(janitor, STAFF_DEFS.janitor.speed, dtMs)) {
        janitor.task = { kind: 'sweeping', trashId: trash.id, remainingMs: SWEEP_MS };
      }
      return;
    case 'sweeping':
      task.remainingMs -= dtMs;
      if (task.remainingMs > 0) return;
      if (removeTrash(state, trash.id)) state.xp += SERVE_XP;
      janitor.task = null;
      return;
  }
}

/** Nhận mẩu rác gần nhất chưa ai quét; đi thẳng vào ô có rác. */
function assignJanitor(state: GameState, janitor: Janitor): void {
  const blocked = blockedTiles(state);
  let best: { trashId: string; path: Point[] } | null = null;
  for (const trash of state.trash) {
    if (janitorFor(state, trash.id)) continue;
    const path = findPath(blocked, janitor.pos, trash, 'enter');
    if (path && (!best || path.length < best.path.length)) best = { trashId: trash.id, path };
  }
  if (!best) return;
  janitor.task = { kind: 'to-trash', trashId: best.trashId };
  janitor.path = best.path;
}
