/**
 * Hiệu ứng một lần (đồng xu bay, pháo giấy, nảy) bằng Web Animations API.
 * Không đụng tới state game; tắt hết khi người dùng bật "giảm chuyển động".
 */

/** Giới hạn số đồng xu bay cùng lúc để không rối mắt (và không nặng máy). */
const MAX_FLYING_COINS = 8;
let flyingCoins = 0;

export const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function centerOf(el: Element): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** Nảy nhẹ một phần tử (ví dụ ô xu khi nhận tiền). */
export function bump(el: Element | null): void {
  if (!el || prefersReducedMotion()) return;
  el.animate([{ scale: '1' }, { scale: '1.18' }, { scale: '1' }], { duration: 260, easing: 'ease-out' });
}

/** Đồ vật vừa được đặt/thả: rơi xuống và nảy nhẹ. */
export function dropIn(tile: Element | null): void {
  const art = tile?.querySelector('.art');
  if (!art || prefersReducedMotion()) return;
  art.animate(
    [
      { translate: '0 -18%', scale: '1.08 0.92', opacity: 0.6 },
      { translate: '0 0', scale: '0.94 1.06', opacity: 1, offset: 0.6 },
      { translate: '0 0', scale: '1 1' },
    ],
    { duration: 360, easing: 'cubic-bezier(.3,1.5,.5,1)' },
  );
}

/** Đồng xu bay theo đường cong từ `from` (bàn vừa dọn) tới `to` (ô xu trên cùng). */
export function flyCoin(from: Element, to: Element, onArrive?: () => void): void {
  if (prefersReducedMotion() || flyingCoins >= MAX_FLYING_COINS) {
    onArrive?.();
    return;
  }
  const start = centerOf(from);
  const end = centerOf(to);
  const coin = document.createElement('span');
  coin.className = 'flying-coin';
  coin.textContent = '🪙';
  coin.setAttribute('aria-hidden', 'true');
  document.body.append(coin);
  flyingCoins++;

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lift = Math.min(-60, dy * 0.4);
  const animation = coin.animate(
    [
      { transform: `translate(${start.x}px, ${start.y}px) scale(0.6)`, opacity: 0 },
      { transform: `translate(${start.x + dx * 0.15}px, ${start.y + lift}px) scale(1.2) rotate(180deg)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${end.x}px, ${end.y}px) scale(0.7) rotate(540deg)`, opacity: 0.9 },
    ],
    { duration: 750, easing: 'cubic-bezier(.5,0,.75,1)' },
  );
  animation.onfinish = () => {
    coin.remove();
    flyingCoins--;
    onArrive?.();
  };
}

const CONFETTI_COLORS = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#8338ec', '#ff8a5b'] as const;

/** Pháo giấy rơi từ trên xuống khi lên cấp. */
export function confetti(pieces = 70): void {
  if (prefersReducedMotion()) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  for (let i = 0; i < pieces; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti';
    piece.setAttribute('aria-hidden', 'true');
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length] ?? '#ffd166';
    document.body.append(piece);

    const x = Math.random() * width;
    const drift = (Math.random() - 0.5) * 240;
    const spin = (Math.random() - 0.5) * 1080;
    const duration = 1600 + Math.random() * 1400;
    const animation = piece.animate(
      [
        { transform: `translate(${x}px, -20px) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${x + drift}px, ${height + 20}px) rotate(${spin}deg)`, opacity: 0.9 },
      ],
      { duration, delay: Math.random() * 300, easing: 'cubic-bezier(.25,.6,.5,1)', fill: 'backwards' },
    );
    animation.onfinish = () => piece.remove();
  }
}

/** Tia lấp lánh nhỏ quanh một ô (ví dụ vừa nâng cấp đồ). */
export function confettiSmall(around: Element | null, pieces = 14): void {
  if (!around || prefersReducedMotion()) return;
  const rect = around.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  for (let i = 0; i < pieces; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti';
    piece.setAttribute('aria-hidden', 'true');
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length] ?? '#ffd166';
    document.body.append(piece);
    const angle = (i / pieces) * Math.PI * 2;
    const distance = rect.width * (0.6 + Math.random() * 0.5);
    const animation = piece.animate(
      [
        { transform: `translate(${cx}px, ${cy}px) scale(0.6)`, opacity: 1 },
        {
          transform: `translate(${cx + Math.cos(angle) * distance}px, ${cy + Math.sin(angle) * distance}px) rotate(${Math.random() * 540}deg) scale(1)`,
          opacity: 0,
        },
      ],
      { duration: 700, easing: 'cubic-bezier(.2,.8,.4,1)' },
    );
    animation.onfinish = () => piece.remove();
  }
}
