import { MAX_TRASH, TRASH_CHANCE_ANGRY, TRASH_CHANCE_HAPPY } from '../config';
import { itemNeighbors } from '../footprint';
import { isDoorTile, isInside, type Point } from '../grid';
import { findItem, itemAt, trashAt } from '../selectors';
import type { Customer, GameState, TrashKind } from '../state';
import { pick, type Rng } from './common';

const TRASH_KINDS: readonly TrashKind[] = ['paper', 'peel', 'spill', 'can'];

/** Ô có thể có rác: trong sàn, không phải cửa, không có đồ, chưa có rác. */
function canHoldTrash(state: GameState, p: Point): boolean {
  return isInside(state.size, p.x, p.y) && !isDoorTile(state.size, p.x, p.y) && !itemAt(state, p.x, p.y) && !trashAt(state, p.x, p.y);
}

/** Khách ra về có thể để lại rác ở một ô trống cạnh bàn. */
export function maybeLitter(state: GameState, customer: Customer, mood: 'happy' | 'angry', rng: Rng): void {
  if (state.trash.length >= MAX_TRASH) return;
  if (rng() >= (mood === 'happy' ? TRASH_CHANCE_HAPPY : TRASH_CHANCE_ANGRY)) return;
  const table = findItem(state, customer.tableUid);
  if (!table) return;
  const spots = itemNeighbors(table).filter((p) => canHoldTrash(state, p));
  if (spots.length === 0) return;
  const spot = pick(spots, rng);
  state.trash.push({ id: `t${state.nextUid++}`, kind: pick(TRASH_KINDS, rng), x: spot.x, y: spot.y });
}

export function removeTrash(state: GameState, trashId: string): boolean {
  const before = state.trash.length;
  state.trash = state.trash.filter((t) => t.id !== trashId);
  return state.trash.length < before;
}
