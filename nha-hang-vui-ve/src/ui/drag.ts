import type { Point } from '../game/grid';

/** Phải kéo quá khoảng này mới tính là kéo; ngắn hơn vẫn là một cú bấm bình thường. */
const DRAG_THRESHOLD_PX = 6;

export interface DragState {
  readonly uid: string;
  readonly over: Point | null;
}

export interface DragHandlers {
  /** Bộ chọn các ô thả được (mặc định: ô sàn nội thất). Ô có data-x, data-y. */
  readonly cellSelector?: string;
  /** uid đồ vật kéo được tại ô (x, y), hoặc `null`. */
  readonly pickItem: (x: number, y: number) => string | null;
  readonly onDragChange: (drag: DragState | null) => void;
  readonly onDrop: (uid: string, to: Point) => void;
}

interface Pending {
  readonly pointerId: number;
  readonly uid: string;
  readonly startX: number;
  readonly startY: number;
  readonly tile: HTMLElement;
}

interface Active {
  readonly pointerId: number;
  readonly uid: string;
  readonly ghost: HTMLElement;
  readonly size: number;
  over: Point | null;
}

function cellAt(clientX: number, clientY: number, container: HTMLElement, selector: string): HTMLElement | null {
  const el = document.elementFromPoint(clientX, clientY);
  const cell = el?.closest<HTMLElement>(selector) ?? null;
  return cell && container.contains(cell) ? cell : null;
}

function pointOf(tile: HTMLElement): Point {
  return { x: Number(tile.dataset.x), y: Number(tile.dataset.y) };
}

/** Kéo thả đồ vật giữa các ô bằng Pointer Events (chuột, bút, cảm ứng). */
export function enableDrag(grid: HTMLElement, handlers: DragHandlers): void {
  const selector = handlers.cellSelector ?? '[data-action="tile"]';
  let pending: Pending | null = null;
  let active: Active | null = null;
  let suppressNextClick = false;

  const placeGhost = (drag: Active, clientX: number, clientY: number): void => {
    drag.ghost.style.transform = `translate(${clientX - drag.size / 2}px, ${clientY - drag.size * 0.6}px)`;
  };

  const start = (from: Pending, event: PointerEvent): void => {
    const size = from.tile.getBoundingClientRect().width;
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.style.width = `${size}px`;
    ghost.style.height = `${size}px`;
    ghost.innerHTML = from.tile.querySelector('.art')?.outerHTML ?? '';
    document.body.append(ghost);
    document.body.classList.add('is-dragging');
    grid.setPointerCapture(event.pointerId);

    active = { pointerId: event.pointerId, uid: from.uid, ghost, size, over: null };
    pending = null;
    move(active, event);
  };

  const move = (drag: Active, event: PointerEvent): void => {
    placeGhost(drag, event.clientX, event.clientY);
    const tile = cellAt(event.clientX, event.clientY, grid, selector);
    const over = tile ? pointOf(tile) : null;
    if (over?.x !== drag.over?.x || over?.y !== drag.over?.y) {
      drag.over = over;
      handlers.onDragChange({ uid: drag.uid, over });
    }
  };

  const finish = (drop: boolean): void => {
    if (!active) return;
    const { uid, over, ghost, pointerId } = active;
    active = null;
    ghost.remove();
    document.body.classList.remove('is-dragging');
    if (grid.hasPointerCapture(pointerId)) grid.releasePointerCapture(pointerId);
    suppressNextClick = true;
    handlers.onDragChange(null);
    if (drop && over) handlers.onDrop(uid, over);
  };

  grid.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || active) return;
    const tile = (event.target as Element | null)?.closest<HTMLElement>(selector);
    if (!tile) return;
    const { x, y } = pointOf(tile);
    const uid = handlers.pickItem(x, y);
    if (!uid) return;
    pending = { pointerId: event.pointerId, uid, startX: event.clientX, startY: event.clientY, tile };
  });

  grid.addEventListener('pointermove', (event) => {
    if (active && event.pointerId === active.pointerId) {
      move(active, event);
      return;
    }
    if (pending && event.pointerId === pending.pointerId) {
      const distance = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY);
      if (distance > DRAG_THRESHOLD_PX) start(pending, event);
    }
  });

  grid.addEventListener('pointerup', (event) => {
    if (active?.pointerId === event.pointerId) finish(true);
    pending = null;
  });

  grid.addEventListener('pointercancel', () => {
    finish(false);
    pending = null;
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') finish(false);
  });

  // Thả xong trình duyệt vẫn bắn "click": chặn lại để không mở bếp/dọn bàn ngoài ý muốn.
  grid.addEventListener(
    'click',
    (event) => {
      if (!suppressNextClick) return;
      suppressNextClick = false;
      event.stopPropagation();
      event.preventDefault();
    },
    true,
  );
  // Nếu sau khi thả không có click nào (cảm ứng), bỏ cờ ở lần bấm kế tiếp.
  grid.addEventListener('pointerdown', () => {
    if (!active) suppressNextClick = false;
  }, true);
}
