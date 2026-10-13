import type { ItemId } from '../game/data';

/**
 * Hình vẽ SVG inline cho đồ vật và nhân vật. Không dùng id/gradient trong SVG để
 * nhiều bản sao trên cùng trang không đụng nhau.
 */

const svg = (viewBox: string, body: string, className = 'art'): string =>
  `<svg class="${className}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;

const SHADOW = (cx: number, cy: number, rx: number, ry: number) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#000" opacity=".16"/>`;

// ------------------------------------------------------------------ Đồ vật

function tableWood(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 52, 24, 6)}
    <rect x="3" y="24" width="12" height="18" rx="3" fill="#8f5326"/>
    <rect x="3" y="22" width="12" height="7" rx="3" fill="#b06a33"/>
    <rect x="49" y="24" width="12" height="18" rx="3" fill="#8f5326"/>
    <rect x="49" y="22" width="12" height="7" rx="3" fill="#b06a33"/>
    <rect x="29" y="34" width="6" height="16" fill="#6e3d1b"/>
    <ellipse cx="32" cy="34" rx="21" ry="12" fill="#a8672f"/>
    <ellipse cx="32" cy="31" rx="21" ry="12" fill="#d9995a"/>
    <ellipse cx="32" cy="31" rx="15" ry="8" fill="#fff8ec"/>
    <ellipse cx="32" cy="31" rx="15" ry="8" fill="none" stroke="#e36d5a" stroke-width="1.5" stroke-dasharray="3 2"/>`,
  );
}

function tableMarble(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 53, 25, 6)}
    <rect x="2" y="22" width="13" height="20" rx="4" fill="#9b1d32"/>
    <rect x="2" y="20" width="13" height="8" rx="4" fill="#c7354d"/>
    <rect x="49" y="22" width="13" height="20" rx="4" fill="#9b1d32"/>
    <rect x="49" y="20" width="13" height="8" rx="4" fill="#c7354d"/>
    <rect x="22" y="38" width="4" height="13" fill="#b8902f"/>
    <rect x="38" y="38" width="4" height="13" fill="#b8902f"/>
    <rect x="11" y="22" width="42" height="20" rx="4" fill="#c9c3bb"/>
    <rect x="11" y="19" width="42" height="20" rx="4" fill="#f4f1ec" stroke="#d4af37" stroke-width="1.5"/>
    <path d="M16 24 q8 4 14 1 t16 3" stroke="#cfc8c0" fill="none" stroke-width="1"/>
    <circle cx="32" cy="27" r="4" fill="#f2c94c"/><rect x="31" y="21" width="2" height="6" fill="#fff" opacity=".9"/>`,
  );
}

function flame(cx: number, cy: number): string {
  return `<g class="art-flame">
    <path d="M${cx - 4} ${cy} q4 -9 4 -9 q0 0 4 9 z" fill="#ff7a1a"/>
    <path d="M${cx - 2} ${cy} q2 -5 2 -5 q0 0 2 5 z" fill="#ffd23f"/>
  </g>`;
}

function stoveGas(cooking: boolean): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 58, 26, 4)}
    <rect x="7" y="16" width="50" height="42" rx="4" fill="#bfc8cf"/>
    <rect x="7" y="12" width="50" height="16" rx="4" fill="#e9eef2"/>
    <circle cx="21" cy="20" r="6" fill="#2f3338"/><circle cx="21" cy="20" r="3" fill="#555b61"/>
    <circle cx="43" cy="20" r="6" fill="#2f3338"/><circle cx="43" cy="20" r="3" fill="#555b61"/>
    ${cooking ? flame(21, 22) + flame(43, 22) : ''}
    <ellipse cx="43" cy="17" rx="9" ry="5" fill="#3a3d42"/><ellipse cx="43" cy="16" rx="7" ry="3.5" fill="#55595f"/>
    <rect x="51" y="15" width="10" height="3" rx="1.5" fill="#3a3d42"/>
    <rect x="13" y="33" width="38" height="19" rx="2" fill="#8d979f"/>
    <rect x="17" y="36" width="30" height="11" rx="2" fill="#2b3036" opacity=".75"/>
    <rect x="22" y="31" width="20" height="2" rx="1" fill="#6c757d"/>
    <circle cx="14" cy="29.5" r="1.6" fill="#e74c3c"/><circle cx="50" cy="29.5" r="1.6" fill="#e74c3c"/>`,
  );
}

function stovePro(cooking: boolean): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 59, 30, 4)}
    <rect x="3" y="16" width="58" height="43" rx="3" fill="#9aa5ad"/>
    <rect x="3" y="10" width="58" height="18" rx="3" fill="#dfe5ea"/>
    <circle cx="15" cy="15" r="4.5" fill="#2f3338"/><circle cx="31" cy="15" r="4.5" fill="#2f3338"/>
    <circle cx="15" cy="24" r="4.5" fill="#2f3338"/><circle cx="31" cy="24" r="4.5" fill="#2f3338"/>
    ${cooking ? flame(15, 17) + flame(31, 26) + flame(49, 22) : ''}
    <rect x="40" y="9" width="18" height="16" rx="3" fill="#c0c7cd"/>
    <ellipse cx="49" cy="9" rx="9" ry="3" fill="#e6ebef"/>
    ${cooking ? '<g class="art-steam"><path d="M45 5 q-2 -3 0 -6" stroke="#fff" stroke-width="1.5" fill="none"/><path d="M52 5 q2 -3 0 -6" stroke="#fff" stroke-width="1.5" fill="none"/></g>' : ''}
    <rect x="8" y="33" width="22" height="21" rx="2" fill="#7b868e"/>
    <rect x="34" y="33" width="22" height="21" rx="2" fill="#7b868e"/>
    <rect x="11" y="36" width="16" height="10" rx="1" fill="#2b3036" opacity=".7"/>
    <rect x="37" y="36" width="16" height="10" rx="1" fill="#2b3036" opacity=".7"/>`,
  );
}

function counterWood(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 59, 30, 4)}
    <rect x="3" y="24" width="58" height="35" rx="3" fill="#8b4f24"/>
    <path d="M3 34 h58 M3 44 h58" stroke="#74401c" stroke-width="1.2"/>
    <rect x="3" y="16" width="58" height="11" rx="3" fill="#c98a4b"/>
    <rect x="3" y="16" width="58" height="3" rx="1.5" fill="#e3ab70"/>
    <ellipse cx="17" cy="19" rx="8" ry="3" fill="#fff"/><ellipse cx="17" cy="18.5" rx="5" ry="1.8" fill="#f1e3c8"/>
    <ellipse cx="34" cy="19" rx="8" ry="3" fill="#fff"/><ellipse cx="34" cy="18.5" rx="5" ry="1.8" fill="#f1e3c8"/>
    <rect x="46" y="9" width="10" height="10" rx="2" fill="#f6d365"/><rect x="48" y="5" width="6" height="5" rx="1" fill="#e2b33c"/>
    <text x="32" y="52" text-anchor="middle" font-size="7" font-weight="700" fill="#f3d9b8" font-family="system-ui">QUẦY</text>`,
  );
}

function counterGlass(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 59, 30, 4)}
    <rect x="3" y="40" width="58" height="19" rx="3" fill="#5c6670"/>
    <rect x="3" y="10" width="58" height="32" rx="3" fill="#bfe6f5" opacity=".7" stroke="#e0f4fb" stroke-width="2"/>
    <rect x="6" y="26" width="52" height="2" fill="#e0f4fb"/>
    <rect x="10" y="18" width="10" height="8" rx="2" fill="#f7a8b8"/><rect x="10" y="16" width="10" height="3" rx="1.5" fill="#fff"/>
    <rect x="26" y="19" width="10" height="7" rx="2" fill="#8d5524"/><circle cx="31" cy="18" r="2" fill="#e74c3c"/>
    <circle cx="47" cy="22" r="5" fill="#f2c94c"/><circle cx="47" cy="22" r="2.5" fill="#e0a82e"/>
    <rect x="12" y="32" width="12" height="7" rx="2" fill="#b5e48c"/><rect x="30" y="32" width="12" height="7" rx="2" fill="#ffcf99"/>
    <path d="M8 13 l6 10" stroke="#fff" stroke-width="2" opacity=".8"/>`,
  );
}

function decorPlant(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 58, 14, 3)}
    <path d="M32 40 C 18 30 14 18 20 10 C 26 18 30 28 32 40 Z" fill="#3e8e41"/>
    <path d="M32 40 C 46 30 50 18 44 10 C 38 18 34 28 32 40 Z" fill="#4caf50"/>
    <path d="M32 40 C 28 26 30 12 32 4 C 34 12 36 26 32 40 Z" fill="#66bb6a"/>
    <path d="M32 42 C 22 38 10 36 6 28 C 16 28 26 34 32 42 Z" fill="#2e7d32"/>
    <path d="M32 42 C 42 38 54 36 58 28 C 48 28 38 34 32 42 Z" fill="#388e3c"/>
    <path d="M20 40 h24 l-3 18 h-18 z" fill="#d9773d"/>
    <rect x="18" y="38" width="28" height="5" rx="2" fill="#e8925a"/>`,
  );
}

function decorPainting(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 59, 16, 3)}
    <path d="M22 58 l10 -30 l10 30" stroke="#8b5a2b" stroke-width="3" fill="none"/>
    <rect x="10" y="6" width="44" height="34" rx="2" fill="#c8963e"/>
    <rect x="14" y="10" width="36" height="26" fill="#a8dadc"/>
    <circle cx="42" cy="17" r="4" fill="#ffd166"/>
    <path d="M14 36 l11 -14 l8 9 l6 -6 l11 11 z" fill="#52a447"/>
    <path d="M14 36 l11 -14 l5 6" fill="#3d8b37"/>`,
  );
}

function decorAquarium(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 59, 28, 4)}
    <rect x="6" y="44" width="52" height="15" rx="2" fill="#6d4c41"/>
    <rect x="4" y="8" width="56" height="38" rx="3" fill="#4fc3f7" opacity=".85" stroke="#b3e5fc" stroke-width="2"/>
    <rect x="4" y="8" width="56" height="7" fill="#81d4fa" opacity=".8"/>
    <path d="M8 46 q6 -6 12 0 q6 -6 12 0 q6 -6 12 0 q6 -6 12 0" fill="#ffe0b2"/>
    <path d="M14 44 q-2 -10 2 -18 M18 44 q2 -8 -1 -14" stroke="#2e7d32" stroke-width="2.5" fill="none"/>
    <g class="art-fish"><ellipse cx="34" cy="24" rx="6" ry="3.5" fill="#ff8a3d"/><path d="M28 24 l-5 -4 v8 z" fill="#ff8a3d"/><circle cx="37" cy="23" r="1" fill="#222"/></g>
    <g class="art-fish art-fish--slow"><ellipse cx="46" cy="34" rx="5" ry="3" fill="#ffd54f"/><path d="M51 34 l5 -3 v6 z" fill="#ffd54f"/><circle cx="43" cy="33" r=".9" fill="#222"/></g>
    <circle cx="26" cy="18" r="1.5" fill="#e1f5fe"/><circle cx="24" cy="13" r="1" fill="#e1f5fe"/>`,
  );
}

function decorPiano(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 58, 28, 5)}
    <rect x="16" y="44" width="3" height="13" fill="#111"/><rect x="48" y="44" width="3" height="13" fill="#111"/>
    <path d="M6 30 C 6 10 30 4 44 10 C 58 16 60 30 58 44 H 6 Z" fill="#1d1d1f"/>
    <path d="M10 30 C 10 14 30 9 42 14 C 52 18 54 28 53 38 H 10 Z" fill="#2c2c2e"/>
    <path d="M30 12 L 54 6" stroke="#444" stroke-width="2"/>
    <rect x="6" y="40" width="52" height="8" fill="#fafafa"/>
    <path d="M12 40 v5 M17 40 v5 M27 40 v5 M32 40 v5 M37 40 v5 M47 40 v5 M52 40 v5" stroke="#111" stroke-width="2.5"/>
    <rect x="22" y="50" width="20" height="6" rx="1.5" fill="#5d4037"/>`,
  );
}

function decorLuckyCat(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 59, 18, 3)}
    <rect x="14" y="50" width="36" height="9" rx="2" fill="#c62828"/>
    <ellipse cx="32" cy="42" rx="15" ry="11" fill="#fff"/>
    <g class="art-paw"><ellipse cx="47" cy="22" rx="5" ry="7" fill="#fff" stroke="#e0e0e0"/><path d="M45 17 h4" stroke="#f48fb1" stroke-width="1.5"/></g>
    <circle cx="32" cy="26" r="13" fill="#fff" stroke="#eee"/>
    <path d="M21 18 l2 -10 l7 6 z M43 18 l-2 -10 l-7 6 z" fill="#fff" stroke="#eee"/>
    <path d="M23 15 l1 -4 l3 3 z M41 15 l-1 -4 l-3 3 z" fill="#f48fb1"/>
    <path d="M26 25 q2 -2 4 0 M34 25 q2 -2 4 0" stroke="#333" stroke-width="1.5" fill="none"/>
    <path d="M30 30 q2 2 4 0" stroke="#333" stroke-width="1.2" fill="none"/>
    <circle cx="24" cy="29" r="2" fill="#ffcdd2"/><circle cx="40" cy="29" r="2" fill="#ffcdd2"/>
    <rect x="22" y="36" width="20" height="3" rx="1.5" fill="#e53935"/><circle cx="32" cy="40" r="2.5" fill="#fdd835"/>
    <ellipse cx="32" cy="47" rx="7" ry="5" fill="#fdd835" stroke="#f9a825"/><text x="32" y="49.5" text-anchor="middle" font-size="6" font-weight="800" fill="#b26a00" font-family="system-ui">₫</text>`,
  );
}

export function itemArt(defId: ItemId, options: { cooking?: boolean } = {}): string {
  const cooking = options.cooking ?? false;
  switch (defId) {
    case 'table-wood':
      return tableWood();
    case 'table-marble':
      return tableMarble();
    case 'stove-gas':
      return stoveGas(cooking);
    case 'stove-pro':
      return stovePro(cooking);
    case 'counter-wood':
      return counterWood();
    case 'counter-glass':
      return counterGlass();
    case 'decor-plant':
      return decorPlant();
    case 'decor-painting':
      return decorPainting();
    case 'decor-aquarium':
      return decorAquarium();
    case 'decor-piano':
      return decorPiano();
    case 'decor-lucky-cat':
      return decorLuckyCat();
  }
}

/** Bát đĩa bẩn và tiền khách để lại trên bàn. */
export function dirtyDishesArt(): string {
  return svg(
    '0 0 64 64',
    `<ellipse cx="26" cy="30" rx="8" ry="3.5" fill="#fff" stroke="#ccc"/>
    <path d="M21 29 q3 2 6 0 q2 -1 4 1" stroke="#b7791f" stroke-width="1.5" fill="none"/>
    <ellipse cx="38" cy="33" rx="6" ry="3" fill="#fff" stroke="#ccc"/>
    <path d="M44 24 l-6 8" stroke="#8d6e63" stroke-width="1.5"/><path d="M46 25 l-6 8" stroke="#8d6e63" stroke-width="1.5"/>
    <g class="art-coin"><circle cx="40" cy="22" r="4" fill="#fdd835" stroke="#f9a825"/><circle cx="35" cy="20" r="3.5" fill="#fdd835" stroke="#f9a825"/></g>`,
    'art art--overlay',
  );
}

export function doorArt(): string {
  return svg(
    '0 0 64 64',
    `<rect x="4" y="20" width="56" height="40" rx="4" fill="#c0392b"/>
    <rect x="8" y="24" width="48" height="32" rx="3" fill="#e74c3c"/>
    <text x="32" y="44" text-anchor="middle" font-size="9" font-weight="800" fill="#ffe8d6" font-family="system-ui">MỜI VÀO</text>
    <path d="M2 6 h60" stroke="#6d4c41" stroke-width="5" stroke-linecap="round"/>
    <path d="M6 6 v12 M58 6 v12" stroke="#6d4c41" stroke-width="3"/>`,
  );
}

// ------------------------------------------------------------------ Nhân vật

const SKIN = ['#f9d7b5', '#f1c27d', '#e0ac69', '#c68642', '#8d5524'] as const;
const HAIR = ['#2b1b10', '#4a2c17', '#7b4a24', '#c58b3b', '#1f1f1f', '#9e9e9e'] as const;
const SHIRT = ['#ef476f', '#118ab2', '#06d6a0', '#ffd166', '#8338ec', '#fb8500', '#3a86ff', '#e76f51'] as const;
const PANTS = ['#264653', '#3d405b', '#5c4033', '#2b2d42'] as const;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const pickBy = <T>(list: readonly T[], seed: number, salt: number): T => list[(seed >>> salt) % list.length]!;

interface Palette {
  readonly skin: string;
  readonly hair: string;
  readonly shirt: string;
  readonly pants: string;
  readonly longHair: boolean;
}

function paletteFor(id: string): Palette {
  const seed = hash(id);
  return {
    skin: pickBy(SKIN, seed, 0),
    hair: pickBy(HAIR, seed, 3),
    shirt: pickBy(SHIRT, seed, 7),
    pants: pickBy(PANTS, seed, 11),
    longHair: ((seed >>> 15) & 1) === 1,
  };
}

function face(p: Palette): string {
  return `<circle cx="20" cy="17" r="9" fill="${p.skin}"/>
    <circle cx="16.5" cy="17.5" r="1.3" fill="#2b2b2b"/><circle cx="23.5" cy="17.5" r="1.3" fill="#2b2b2b"/>
    <circle cx="15" cy="20.5" r="1.6" fill="#ff8fa3" opacity=".6"/><circle cx="25" cy="20.5" r="1.6" fill="#ff8fa3" opacity=".6"/>
    <path d="M18 21.5 q2 1.6 4 0" stroke="#7a3b2e" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;
}

function hair(p: Palette): string {
  const long = p.longHair ? `<path d="M11 17 q-1 9 3 12 h2 v-11 z M29 17 q1 9 -3 12 h-2 v-11 z" fill="${p.hair}"/>` : '';
  return `${long}<path d="M11 16 q1 -10 9 -10 q8 0 9 10 q-4 -4 -9 -4 q-5 0 -9 4 z" fill="${p.hair}"/>`;
}

function bodyBase(p: Palette, top: string, legs: string): string {
  return `${SHADOW(20, 54, 10, 2.5)}
    <rect x="13.5" y="40" width="5.5" height="13" rx="2" fill="${legs}"/>
    <rect x="21" y="40" width="5.5" height="13" rx="2" fill="${legs}"/>
    <rect x="6.5" y="26" width="5" height="13" rx="2.5" fill="${top}"/>
    <rect x="28.5" y="26" width="5" height="13" rx="2.5" fill="${top}"/>
    <circle cx="9" cy="39.5" r="2.4" fill="${p.skin}"/><circle cx="31" cy="39.5" r="2.4" fill="${p.skin}"/>
    <rect x="10" y="24" width="20" height="20" rx="6" fill="${top}"/>`;
}

export function chefArt(id: string): string {
  const p = paletteFor(id);
  return svg(
    '0 0 40 58',
    `${bodyBase(p, '#ffffff', '#3d3d3d')}
    <path d="M10 30 h20" stroke="#e8e8e8" stroke-width="1"/>
    <circle cx="17" cy="31" r="1" fill="#bbb"/><circle cx="23" cy="31" r="1" fill="#bbb"/>
    <circle cx="17" cy="36" r="1" fill="#bbb"/><circle cx="23" cy="36" r="1" fill="#bbb"/>
    <path d="M15 25 l5 4 l5 -4" fill="#e63946"/>
    ${face(p)}${hair(p)}
    <rect x="12" y="5" width="16" height="6" rx="1" fill="#fff" stroke="#e5e5e5"/>
    <circle cx="14" cy="3" r="4" fill="#fff" stroke="#e5e5e5"/><circle cx="20" cy="1.5" r="4.5" fill="#fff" stroke="#e5e5e5"/><circle cx="26" cy="3" r="4" fill="#fff" stroke="#e5e5e5"/>`,
    'art art--character',
  );
}

export function waiterArt(id: string): string {
  const p = paletteFor(id);
  return svg(
    '0 0 40 58',
    `${bodyBase(p, '#ffffff', '#1f1f1f')}
    <path d="M10 28 q0 -4 6 -4 l4 10 l4 -10 q6 0 6 4 v12 q0 4 -6 4 h-8 q-6 0 -6 -4 z" fill="#263238"/>
    <path d="M17 26 l3 2 l-3 2 z M23 26 l-3 2 l3 2 z" fill="#d62828"/>
    ${face(p)}${hair(p)}`,
    'art art--character',
  );
}

export function customerArt(id: string): string {
  const p = paletteFor(id);
  return svg('0 0 40 58', `${bodyBase(p, p.shirt, p.pants)}${face(p)}${hair(p)}`, 'art art--character');
}
