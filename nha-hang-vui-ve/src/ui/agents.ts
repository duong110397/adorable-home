import { getDish, STAFF_DEFS } from '../game/data';
import { findItem, isChefAtStation } from '../game/selectors';
import type { Agent, Customer, GameState, Staff } from '../game/state';
import { customerArt, staffArt, waiterCarryArt } from './art';
import { esc } from './format';

interface AgentView {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** Hướng ngang của bước đi kế tiếp: âm = sang trái, 0 = đứng yên. */
  readonly dx: number;
  readonly className: string;
  readonly html: string;
  readonly label: string;
}

function motion(agent: Agent): { dx: number; walking: boolean } {
  const next = agent.path[0];
  if (!next) return { dx: 0, walking: false };
  return { dx: next.x - agent.pos.x, walking: true };
}

function bubble(content: string): string {
  return `<span class="agent__bubble">${content}</span>`;
}

function staffView(member: Staff, state: GameState): AgentView {
  const def = STAFF_DEFS[member.role];
  let extra = '';
  let doing = 'đang rảnh';
  let stateClass = '';
  let art = staffArt(member.role, member.id);

  if (member.role === 'chef') {
    doing = member.stationUid ? 'đang tới bếp' : 'chưa có bếp';
  } else if (member.role === 'janitor') {
    if (member.task?.kind === 'sweeping') {
      doing = 'đang quét rác';
      stateClass = ' agent--sweeping';
      extra = '<span class="agent__dust"><i></i><i></i><i></i></span>';
    } else if (member.task) {
      doing = 'đang tới chỗ có rác';
    }
  } else if (member.task) {
    const { task } = member;
    if (task.kind === 'deliver') {
      // Bưng khay bằng hai tay ngay trước bụng, trên khay là đúng món khách gọi.
      const customer = state.customers.find((c) => c.id === task.customerId);
      const dish = customer?.phase.kind === 'waiting' ? getDish(customer.phase.dishId) : null;
      art = waiterCarryArt(member.id, dish?.emoji ?? '🍽️');
      doing = dish ? `đang bưng ${dish.name}` : 'đang bưng món';
      stateClass = ' agent--carrying';
    } else if (task.kind === 'cleaning') {
      extra = bubble('🧽');
      doing = 'đang dọn bàn';
      stateClass = ' agent--cleaning';
    } else if (task.kind === 'fetch') {
      doing = 'đang ra bếp lấy món';
    } else {
      doing = 'đang tới dọn bàn';
    }
  }

  const { dx, walking } = motion(member);
  return {
    id: member.id,
    x: member.pos.x,
    y: member.pos.y,
    dx,
    className: `agent agent--${member.role}${walking ? ' agent--walking' : ''}${stateClass}`,
    html: `<span class="agent__body">${art}</span>${extra}<span class="agent__name">${esc(member.name)}</span>`,
    label: `${def.title} ${member.name}: ${doing}`,
  };
}

/** Khách đang đi vào hoặc ra về (khách đang ngồi được vẽ trong ô bàn, xem render.ts). */
function customerView(customer: Customer): AgentView {
  const { phase } = customer;
  const { dx, walking } = motion(customer);
  let classes = `agent agent--customer${walking ? ' agent--walking' : ''}`;
  let extra = '';
  if (phase.kind === 'leaving') {
    if (phase.mood === 'happy') {
      extra = `${bubble('😊')}<span class="agent__hearts"><i>❤️</i><i>💛</i><i>❤️</i></span>`;
      classes += ' agent--happy';
    } else {
      extra = `${bubble('😠')}<span class="agent__fume">💢</span>`;
      classes += ' agent--angry';
    }
  }
  return {
    id: customer.id,
    x: customer.pos.x,
    y: customer.pos.y,
    dx,
    className: classes,
    html: `<span class="agent__body">${customerArt(customer.id)}</span>${extra}`,
    label: phase.kind === 'leaving' ? 'Khách đang ra về' : 'Khách đang đi vào',
  };
}

const lastHtml = new WeakMap<HTMLElement, string>();

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fadeIn(el: HTMLElement): void {
  if (reducedMotion()) return;
  el.animate(
    [
      { opacity: 0, scale: '0.6' },
      { opacity: 1, scale: '1' },
    ],
    { duration: 280, easing: 'cubic-bezier(.2,1.4,.4,1)' },
  );
}

/** Khách/nhân viên rời đi: mờ dần rồi mới gỡ khỏi trang. */
function fadeOutAndRemove(el: HTMLElement): void {
  if (reducedMotion()) {
    el.remove();
    return;
  }
  const animation = el.animate([{ opacity: 1 }, { opacity: 0, scale: '0.7' }], { duration: 250, easing: 'ease-in', fill: 'forwards' });
  animation.onfinish = () => el.remove();
}

/** Đồng bộ các phần tử nhân vật với state, giữ nguyên phần tử cũ để CSS transition mượt. */
export function renderAgents(layer: HTMLElement, state: GameState, elements: Map<string, HTMLElement>): void {
  // Đầu bếp đang đứng trong ô bếp được vẽ cùng ô bếp (phía sau bếp), không vẽ ở lớp nhân vật.
  const walking = state.staff.filter((member) => {
    if (member.role !== 'chef') return true;
    const stove = member.stationUid ? findItem(state, member.stationUid) : undefined;
    return !stove || !isChefAtStation(member, stove);
  });
  // Khách đang ngồi (chờ món/đang ăn) được vẽ trong ô bàn, trên ghế phía sau bàn.
  const standing = state.customers.filter((c) => c.phase.kind !== 'waiting' && c.phase.kind !== 'eating');
  const views = [...walking.map((member) => staffView(member, state)), ...standing.map(customerView)];
  const alive = new Set<string>();

  for (const view of views) {
    alive.add(view.id);
    let el = elements.get(view.id);
    if (!el) {
      el = document.createElement('div');
      el.setAttribute('role', 'img');
      layer.append(el);
      elements.set(view.id, el);
      fadeIn(el);
    }
    el.style.setProperty('--x', view.x.toFixed(3));
    el.style.setProperty('--y', view.y.toFixed(3));
    // Giữ hướng mặt cũ khi đứng yên.
    if (view.dx < -0.01) el.dataset.facing = 'left';
    else if (view.dx > 0.01) el.dataset.facing = 'right';
    const className = el.dataset.facing === 'left' ? `${view.className} agent--left` : view.className;
    if (el.className !== className) el.className = className;
    if (el.getAttribute('aria-label') !== view.label) el.setAttribute('aria-label', view.label);
    if (lastHtml.get(el) !== view.html) {
      lastHtml.set(el, view.html);
      el.innerHTML = view.html;
    }
  }

  for (const [id, el] of elements) {
    if (!alive.has(id)) {
      elements.delete(id);
      fadeOutAndRemove(el);
    }
  }
}
