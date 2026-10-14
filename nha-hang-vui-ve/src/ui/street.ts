import { clampSignX, type Sign } from '../game/sign';
import { benchArt, carArt, customerArt, lampPostArt, scooterArt, treeArt } from './art';
import { prefersReducedMotion } from './effects';

/** Phải kéo quá khoảng này mới tính là kéo biển; ngắn hơn là bấm để sửa. */
const DRAG_THRESHOLD_PX = 5;
const KEYBOARD_STEP = 2;
const MAX_WALKERS = 7;
const MAX_VEHICLES = 4;

const CAR_COLORS = ['#e63946', '#457b9d', '#f4a261', '#2a9d8f', '#8338ec', '#ffffff', '#264653'] as const;
const SHIRT_COLORS = ['#ef476f', '#118ab2', '#06d6a0', '#ffd166', '#3a86ff'] as const;

export interface SignHandlers {
  readonly onEditSign: () => void;
  readonly onMoveSign: (x: number) => void;
}

export interface SignView {
  renderSign(sign: Sign): void;
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] ?? (list[0] as T);
const between = (min: number, max: number): number => min + Math.random() * (max - min);

/** Biển hiệu treo trên mặt tiền `host`; kéo ngang để đổi chỗ, bấm để sửa. */
export function mountSign(host: HTMLElement, handlers: SignHandlers, wallSign: HTMLElement | null): SignView {
  const signEl = document.createElement('div');
  signEl.className = 'shop-sign';
  signEl.setAttribute('role', 'button');
  signEl.tabIndex = 0;
  signEl.innerHTML = `
    <span class="shop-sign__chain" aria-hidden="true"></span>
    <span class="shop-sign__board"><span class="shop-sign__icon"></span><span class="shop-sign__text"></span></span>`;
  host.append(signEl);
  const iconEl = signEl.querySelector<HTMLElement>('.shop-sign__icon');
  const textEl = signEl.querySelector<HTMLElement>('.shop-sign__text');
  if (!iconEl || !textEl) throw new Error('Sign markup is incomplete');

  let dragging = false;
  const setX = (x: number) => {
    const clamped = clampSignX(x);
    signEl.style.setProperty('--x', `${clamped}%`);
    signEl.style.setProperty('--xf', String(clamped / 100));
  };
  enableSignDrag(signEl, host, setX, handlers, (value) => {
    dragging = value;
  });

  let last = '';
  return {
    renderSign(sign: Sign): void {
      if (!dragging) setX(sign.x);
      const key = `${sign.text}|${sign.icon}|${sign.color}`;
      if (key === last) return;
      last = key;
      // Tên do người chơi đặt: luôn gán qua textContent, không bao giờ qua innerHTML.
      textEl.textContent = sign.text;
      iconEl.textContent = sign.icon;
      signEl.dataset.color = sign.color;
      signEl.setAttribute('aria-label', `Biển hiệu "${sign.text}". Bấm để sửa, kéo hoặc dùng phím mũi tên để đổi vị trí.`);
      if (wallSign) wallSign.textContent = `${sign.icon} ${sign.text}`;
    },
  };
}

/** Vỉa hè + lòng đường với người đi bộ và xe cộ (chỉ để trang trí). Trả về vỉa hè để gắn thêm đồ. */
export function mountStreet(container: HTMLElement): { sidewalk: HTMLElement } {
  container.insertAdjacentHTML(
    'beforeend',
    `<div class="sidewalk">
      <span class="street-decor street-decor--l1" aria-hidden="true">${treeArt()}</span>
      <span class="street-decor street-decor--lamp street-decor--l2" aria-hidden="true">${lampPostArt()}</span>
      <span class="street-decor street-decor--bench street-decor--l3" aria-hidden="true">${benchArt()}</span>
      <span class="street-decor street-decor--r1" aria-hidden="true">${treeArt()}</span>
      <span class="street-decor street-decor--lamp street-decor--r2" aria-hidden="true">${lampPostArt()}</span>
      <span class="street-decor street-decor--r3" aria-hidden="true">${treeArt()}</span>
      <div class="street__walkers" aria-hidden="true"></div>
    </div>
    <div class="road" aria-hidden="true">
      <div class="road__lane road__lane--east"></div>
      <div class="road__lane road__lane--west"></div>
    </div>`,
  );
  const sidewalk = container.querySelector<HTMLElement>('.sidewalk');
  const walkers = container.querySelector<HTMLElement>('.street__walkers');
  const east = container.querySelector<HTMLElement>('.road__lane--east');
  const west = container.querySelector<HTMLElement>('.road__lane--west');
  if (!sidewalk || !walkers || !east || !west) throw new Error('Street markup is incomplete');
  startStreetLife(walkers, east, west);
  return { sidewalk };
}

function enableSignDrag(
  sign: HTMLElement,
  facade: HTMLElement,
  setX: (x: number) => void,
  handlers: SignHandlers,
  setDragging: (dragging: boolean) => void,
): void {
  let start: { pointerId: number; clientX: number } | null = null;
  let moved = false;
  let lastX = 50;

  const xFromPointer = (clientX: number): number => {
    const rect = facade.getBoundingClientRect();
    return clampSignX(((clientX - rect.left) / rect.width) * 100);
  };

  sign.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    start = { pointerId: event.pointerId, clientX: event.clientX };
    moved = false;
    sign.setPointerCapture(event.pointerId);
  });

  sign.addEventListener('pointermove', (event) => {
    if (!start || event.pointerId !== start.pointerId) return;
    if (!moved && Math.abs(event.clientX - start.clientX) < DRAG_THRESHOLD_PX) return;
    if (!moved) {
      moved = true;
      setDragging(true);
      sign.classList.add('shop-sign--dragging');
    }
    lastX = xFromPointer(event.clientX);
    setX(lastX);
  });

  const finish = (commit: boolean) => {
    if (!start) return;
    start = null;
    sign.classList.remove('shop-sign--dragging');
    setDragging(false);
    if (!commit) return;
    if (moved) handlers.onMoveSign(lastX);
    else handlers.onEditSign();
  };
  sign.addEventListener('pointerup', () => finish(true));
  sign.addEventListener('pointercancel', () => finish(false));

  sign.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handlers.onEditSign();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const current = Number.parseFloat(sign.style.getPropertyValue('--x')) || 50;
      handlers.onMoveSign(current + (event.key === 'ArrowLeft' ? -KEYBOARD_STEP : KEYBOARD_STEP));
    }
  });
}

/** Người đi bộ và xe cộ chỉ để trang trí; không ảnh hưởng tới game. */
function startStreetLife(walkers: HTMLElement, east: HTMLElement, west: HTMLElement): void {
  if (prefersReducedMotion()) return;
  let nextId = 0;

  const spawnWalker = () => {
    if (document.hidden || walkers.childElementCount >= MAX_WALKERS) return;
    const walker = document.createElement('span');
    const toLeft = Math.random() < 0.5;
    walker.className = `walker agent--walking${toLeft ? ' walker--west agent--left' : ''}`;
    walker.style.setProperty('--lane', `${between(0, 26).toFixed(1)}%`);
    walker.style.animationDuration = `${between(16, 26).toFixed(1)}s`;
    walker.innerHTML = `<span class="agent__body">${customerArt(`pho-${nextId++}`)}</span>`;
    walker.addEventListener('animationend', (e) => e.target === walker && walker.remove());
    walkers.append(walker);
  };

  const spawnVehicle = () => {
    if (document.hidden) return;
    const lane = Math.random() < 0.5 ? east : west;
    if (lane.childElementCount >= MAX_VEHICLES / 2) return;
    const isCar = Math.random() < 0.45;
    const vehicle = document.createElement('span');
    vehicle.className = `vehicle${isCar ? ' vehicle--car' : ' vehicle--scooter'}`;
    vehicle.style.animationDuration = `${between(isCar ? 5 : 6, isCar ? 8 : 10).toFixed(1)}s`;
    vehicle.innerHTML = isCar ? carArt(pick(CAR_COLORS)) : scooterArt(pick(CAR_COLORS), pick(SHIRT_COLORS));
    vehicle.addEventListener('animationend', (e) => e.target === vehicle && vehicle.remove());
    lane.append(vehicle);
  };

  // Vài người có sẵn trên phố ngay từ đầu cho đỡ trống.
  for (let i = 0; i < 3; i++) {
    spawnWalker();
    const last = walkers.lastElementChild as HTMLElement | null;
    if (last) last.style.animationDelay = `-${between(3, 12).toFixed(1)}s`;
  }
  window.setInterval(spawnWalker, 2600);
  window.setInterval(spawnVehicle, 3400);
}
