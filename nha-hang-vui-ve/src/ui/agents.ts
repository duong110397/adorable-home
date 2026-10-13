import { IMPATIENT_MS } from '../game/config';
import { getDish, STAFF_DEFS } from '../game/data';
import type { Agent, Customer, GameState, Staff } from '../game/state';
import { chefArt, customerArt, waiterArt } from './art';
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

function staffView(member: Staff): AgentView {
  const def = STAFF_DEFS[member.role];
  let extra = '';
  let doing = 'đang rảnh';
  const { task } = member;

  if (member.role === 'chef' && task) {
    if (task.kind === 'cooking') {
      // Lửa và tiến độ đã hiện trên bếp, không vẽ bong bóng che mất bếp.
      doing = `đang nấu ${getDish(task.dishId).name}`;
    } else if (task.kind === 'to-counter') {
      extra = `<span class="agent__carry">${getDish(task.dishId).emoji}</span>`;
      doing = 'đang bê món lên quầy';
    } else {
      doing = 'đang tới bếp';
    }
  } else if (member.role === 'waiter' && task) {
    if (task.kind === 'deliver') {
      extra = '<span class="agent__carry">🍽️</span>';
      doing = 'đang bưng món';
    } else if (task.kind === 'cleaning') {
      extra = bubble('🧽');
      doing = 'đang dọn bàn';
    } else if (task.kind === 'fetch') {
      doing = 'đang lấy món';
    } else {
      doing = 'đang tới dọn bàn';
    }
  }

  const { dx, walking } = motion(member);
  const art = member.role === 'chef' ? chefArt(member.id) : waiterArt(member.id);
  return {
    id: member.id,
    x: member.pos.x,
    y: member.pos.y,
    dx,
    className: `agent agent--${member.role}${walking ? ' agent--walking' : ''}`,
    html: `<span class="agent__body">${art}</span>${extra}<span class="agent__name">${esc(member.name)}</span>`,
    label: `${def.title} ${member.name}: ${doing}`,
  };
}

function customerView(customer: Customer): AgentView {
  const { phase } = customer;
  let extra = '';
  const { dx, walking } = motion(customer);
  let classes = `agent agent--customer${walking ? ' agent--walking' : ''}`;
  if (phase.kind === 'waiting' || phase.kind === 'eating') classes += ' agent--seated';
  switch (phase.kind) {
    case 'waiting': {
      const impatient = phase.patienceMs < IMPATIENT_MS;
      extra = bubble(`${impatient ? '😤' : '💭'}${getDish(phase.dishId).emoji}`);
      if (impatient) classes += ' agent--impatient';
      break;
    }
    case 'eating':
      extra = `<span class="agent__carry">${getDish(phase.dishId).emoji}</span>${bubble('😋')}`;
      break;
    case 'leaving':
      extra = bubble(phase.mood === 'happy' ? '😊' : '😠');
      break;
    case 'arriving':
      break;
  }
  return {
    id: customer.id,
    x: customer.pos.x,
    y: customer.pos.y,
    dx,
    className: classes,
    html: `<span class="agent__body">${customerArt(customer.id)}</span>${extra}`,
    label: 'Khách',
  };
}

const lastHtml = new WeakMap<HTMLElement, string>();

/** Đồng bộ các phần tử nhân vật với state, giữ nguyên phần tử cũ để CSS transition mượt. */
export function renderAgents(layer: HTMLElement, state: GameState, elements: Map<string, HTMLElement>): void {
  const views = [...state.staff.map(staffView), ...state.customers.map(customerView)];
  const alive = new Set<string>();

  for (const view of views) {
    alive.add(view.id);
    let el = elements.get(view.id);
    if (!el) {
      el = document.createElement('div');
      el.setAttribute('role', 'img');
      layer.append(el);
      elements.set(view.id, el);
    }
    el.style.setProperty('--x', view.x.toFixed(3));
    el.style.setProperty('--y', view.y.toFixed(3));
    // Giữ hướng mặt cũ khi đứng yên.
    if (view.className.includes('agent--seated')) el.dataset.facing = 'right';
    else if (view.dx < -0.01) el.dataset.facing = 'left';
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
      el.remove();
      elements.delete(id);
    }
  }
}
