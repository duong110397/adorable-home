import type { ItemId } from '../game/data';
import type { ExteriorId } from '../game/exterior';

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

function tableBamboo(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 52, 24, 6)}
    <rect x="3" y="24" width="12" height="18" rx="3" fill="#b5a04a"/><path d="M3 30 h12 M3 36 h12" stroke="#8c7a2f" stroke-width="1.2"/>
    <rect x="49" y="24" width="12" height="18" rx="3" fill="#b5a04a"/><path d="M49 30 h12 M49 36 h12" stroke="#8c7a2f" stroke-width="1.2"/>
    <rect x="29" y="34" width="6" height="16" fill="#9c8a3c"/>
    <ellipse cx="32" cy="34" rx="21" ry="12" fill="#a8923f"/>
    <ellipse cx="32" cy="31" rx="21" ry="12" fill="#d8c47a"/>
    <path d="M14 27 q18 -6 36 0 M12 32 q20 -6 40 0 M14 37 q18 -6 36 0" stroke="#b8a254" stroke-width="1.4" fill="none"/>
    <path d="M24 31 l8 -3 l8 3" stroke="#6a994e" stroke-width="2" fill="none"/>`,
  );
}

function tableRoyal(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 53, 26, 6)}
    <rect x="1" y="20" width="14" height="22" rx="3" fill="#5c1a1b"/><rect x="1" y="18" width="14" height="8" rx="3" fill="#8b1e2b"/>
    <rect x="49" y="20" width="14" height="22" rx="3" fill="#5c1a1b"/><rect x="49" y="18" width="14" height="8" rx="3" fill="#8b1e2b"/>
    <path d="M20 40 q-4 6 -2 12 M44 40 q4 6 2 12" stroke="#3e1f0d" stroke-width="3" fill="none"/>
    <rect x="9" y="21" width="46" height="21" rx="5" fill="#3e1f0d"/>
    <rect x="9" y="18" width="46" height="21" rx="5" fill="#6b3416" stroke="#d4af37" stroke-width="1.5"/>
    <path d="M14 22 q4 -3 8 0 q4 3 8 0 q4 -3 8 0 q4 3 8 0 q4 -3 4 0 M14 35 q4 -3 8 0 q4 3 8 0 q4 -3 8 0 q4 3 8 0" stroke="#d4af37" stroke-width="1" fill="none" opacity=".8"/>
    <ellipse cx="32" cy="28" rx="9" ry="4" fill="#fff8ec"/><ellipse cx="32" cy="27.5" rx="5" ry="2" fill="#e63946"/>`,
  );
}

function tableGold(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 54, 27, 6)}
    <rect x="0" y="18" width="15" height="24" rx="4" fill="#4a1d6b"/><rect x="0" y="16" width="15" height="9" rx="4" fill="#7b2cbf"/>
    <path d="M2 18 l5 -5 l6 5" stroke="#f4c430" stroke-width="2" fill="none"/>
    <rect x="49" y="18" width="15" height="24" rx="4" fill="#4a1d6b"/><rect x="49" y="16" width="15" height="9" rx="4" fill="#7b2cbf"/>
    <path d="M51 18 l5 -5 l6 5" stroke="#f4c430" stroke-width="2" fill="none"/>
    <rect x="21" y="38" width="4" height="15" fill="#c9a227"/><rect x="39" y="38" width="4" height="15" fill="#c9a227"/>
    <rect x="9" y="20" width="46" height="21" rx="5" fill="#b8860b"/>
    <rect x="9" y="17" width="46" height="21" rx="5" fill="#f4c430" stroke="#fff3b0" stroke-width="1.5"/>
    <rect x="13" y="20" width="38" height="15" rx="3" fill="#fffdf5"/>
    <circle cx="25" cy="27" r="3" fill="#fff" stroke="#d4af37"/><circle cx="39" cy="27" r="3" fill="#fff" stroke="#d4af37"/>
    <path d="M32 21 v8" stroke="#e63946" stroke-width="2"/><circle cx="32" cy="20" r="1.8" fill="#ffd166"/>
    <path class="ext-sparkle" d="M52 12 l1.5 3 l3 1.5 l-3 1.5 l-1.5 3 l-1.5 -3 l-3 -1.5 l3 -1.5 z" fill="#fffbe0"/>`,
  );
}

function stoveInduction(cooking: boolean): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 59, 28, 4)}
    <rect x="5" y="18" width="54" height="41" rx="4" fill="#d6dde3"/>
    <rect x="5" y="10" width="54" height="18" rx="4" fill="#111418"/>
    <rect x="7" y="12" width="50" height="3" rx="1.5" fill="#fff" opacity=".12"/>
    <circle cx="20" cy="19" r="6.5" fill="none" stroke="${cooking ? '#ff4d4d' : '#3a3f45'}" stroke-width="2" class="${cooking ? 'induction-ring' : ''}"/>
    <circle cx="44" cy="19" r="6.5" fill="none" stroke="${cooking ? '#ff4d4d' : '#3a3f45'}" stroke-width="2" class="${cooking ? 'induction-ring' : ''}"/>
    <g class="art-pan"><ellipse cx="44" cy="16" rx="8" ry="4" fill="#2b2d30"/><rect x="51" y="14" width="10" height="3" rx="1.5" fill="#2b2d30"/></g>
    <rect x="12" y="33" width="40" height="20" rx="3" fill="#aab4bc"/>
    <rect x="15" y="36" width="34" height="11" rx="2" fill="#1d2228" opacity=".8"/>
    <circle cx="44" cy="30.5" r="1.5" fill="#06d6a0"/><rect x="16" y="29.5" width="14" height="2" rx="1" fill="#06d6a0" opacity=".7"/>`,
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
    <g class="art-pan"><ellipse cx="43" cy="17" rx="9" ry="5" fill="#3a3d42"/><ellipse cx="43" cy="16" rx="7" ry="3.5" fill="#55595f"/>
    <rect x="51" y="15" width="10" height="3" rx="1.5" fill="#3a3d42"/></g>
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

function decorPlant(): string {
  return svg(
    '0 0 64 64',
    `${SHADOW(32, 58, 14, 3)}
    <g class="art-sway">
    <path d="M32 40 C 18 30 14 18 20 10 C 26 18 30 28 32 40 Z" fill="#3e8e41"/>
    <path d="M32 40 C 46 30 50 18 44 10 C 38 18 34 28 32 40 Z" fill="#4caf50"/>
    <path d="M32 40 C 28 26 30 12 32 4 C 34 12 36 26 32 40 Z" fill="#66bb6a"/>
    <path d="M32 42 C 22 38 10 36 6 28 C 16 28 26 34 32 42 Z" fill="#2e7d32"/>
    <path d="M32 42 C 42 38 54 36 58 28 C 48 28 38 34 32 42 Z" fill="#388e3c"/>
    </g>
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
    <rect x="22" y="50" width="20" height="6" rx="1.5" fill="#5d4037"/>
    <text class="art-note" x="40" y="8" font-size="10" fill="#8338ec">♪</text>
    <text class="art-note art-note--late" x="50" y="14" font-size="9" fill="#ef476f">♫</text>`,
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
    case 'table-bamboo':
      return tableBamboo();
    case 'table-marble':
      return tableMarble();
    case 'table-royal':
      return tableRoyal();
    case 'table-gold':
      return tableGold();
    case 'stove-gas':
      return stoveGas(cooking);
    case 'stove-pro':
      return stovePro(cooking);
    case 'stove-induction':
      return stoveInduction(cooking);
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

/** Mỗi nhân vật chớp mắt lệch nhịp nhau cho tự nhiên. */
function blinkDelay(id: string): string {
  return `${-((hash(id) % 4000) / 1000).toFixed(2)}s`;
}

function face(p: Palette): string {
  return `<circle cx="20" cy="17" r="9" fill="${p.skin}"/>
    <g class="c-eyes"><circle cx="16.5" cy="17.5" r="1.3" fill="#2b2b2b"/><circle cx="23.5" cy="17.5" r="1.3" fill="#2b2b2b"/></g>
    <circle cx="15" cy="20.5" r="1.6" fill="#ff8fa3" opacity=".6"/><circle cx="25" cy="20.5" r="1.6" fill="#ff8fa3" opacity=".6"/>
    <path class="c-mouth" d="M18 21.5 q2 1.6 4 0" stroke="#7a3b2e" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;
}

function hair(p: Palette): string {
  const long = p.longHair ? `<path d="M11 17 q-1 9 3 12 h2 v-11 z M29 17 q1 9 -3 12 h-2 v-11 z" fill="${p.hair}"/>` : '';
  return `${long}<path d="M11 16 q1 -10 9 -10 q8 0 9 10 q-4 -4 -9 -4 q-5 0 -9 4 z" fill="${p.hair}"/>`;
}

interface Outfit {
  readonly top: string;
  readonly legs: string;
  /** Chi tiết vẽ đè lên thân (cúc áo, gi-lê, nơ…). */
  readonly torsoDetail?: string;
  /** Vẽ trên đầu (mũ đầu bếp). */
  readonly hat?: string;
  /** Đồ cầm ở tay phải (chổi); xoay theo tay. */
  readonly hand?: string;
  /** Ngồi sau bàn: không vẽ chân và bóng (mặt bàn che phần dưới). */
  readonly seated?: boolean;
}

/**
 * Nhân vật chia thành các nhóm có class để CSS tạo chuyển động:
 * c-leg (bước chân), c-arm (vung tay, bưng món, ăn, lau bàn, đảo chảo), c-body (thở), c-eyes (chớp mắt).
 */
/** Hai chân kèm giày; nhóm c-leg để CSS tạo bước đi. */
function legsSvg(color: string): string {
  return `<g class="c-leg c-leg--l"><rect x="13.5" y="40" width="5.5" height="12" rx="2" fill="${color}"/><ellipse cx="15.6" cy="52.6" rx="3.6" ry="1.9" fill="#2b1d16"/></g>
    <g class="c-leg c-leg--r"><rect x="21" y="40" width="5.5" height="12" rx="2" fill="${color}"/><ellipse cx="24.4" cy="52.6" rx="3.6" ry="1.9" fill="#2b1d16"/></g>`;
}

function character(id: string, p: Palette, outfit: Outfit): string {
  const { top, legs } = outfit;
  return svg(
    '0 0 40 58',
    `${outfit.seated ? '' : `${SHADOW(20, 54, 10, 2.5)}${legsSvg(legs)}`}
    <g class="c-body">
      <g class="c-arm c-arm--l"><rect x="6.5" y="26" width="5" height="13" rx="2.5" fill="${top}"/><circle cx="9" cy="39.5" r="2.4" fill="${p.skin}"/></g>
      <rect x="10" y="24" width="20" height="20" rx="6" fill="${top}"/>
      ${outfit.torsoDetail ?? ''}
      <g class="c-arm c-arm--r">${outfit.hand ?? ''}<rect x="28.5" y="26" width="5" height="13" rx="2.5" fill="${top}"/><circle cx="31" cy="39.5" r="2.4" fill="${p.skin}"/></g>
      <g class="c-head" style="--blink-delay:${blinkDelay(id)}">${face(p)}${hair(p)}${outfit.hat ?? ''}</g>
    </g>`,
    'art art--character',
  );
}

export function chefArt(id: string): string {
  return character(id, paletteFor(id), {
    top: '#ffffff',
    legs: '#3d3d3d',
    torsoDetail: `<path d="M10 30 h20" stroke="#e8e8e8" stroke-width="1"/>
      <circle cx="17" cy="31" r="1" fill="#bbb"/><circle cx="23" cy="31" r="1" fill="#bbb"/>
      <circle cx="17" cy="36" r="1" fill="#bbb"/><circle cx="23" cy="36" r="1" fill="#bbb"/>
      <path d="M15 25 l5 4 l5 -4" fill="#e63946"/>`,
    hat: `<g class="c-hat"><rect x="12" y="5" width="16" height="6" rx="1" fill="#fff" stroke="#e5e5e5"/>
      <circle cx="14" cy="3" r="4" fill="#fff" stroke="#e5e5e5"/><circle cx="20" cy="1.5" r="4.5" fill="#fff" stroke="#e5e5e5"/><circle cx="26" cy="3" r="4" fill="#fff" stroke="#e5e5e5"/></g>`,
  });
}

/** Gi-lê đen có hàng cúc, nơ đỏ, tạp dề đen dài của phục vụ. */
const WAITER_TORSO = `<path d="M10 28 q0 -4 6 -4 l4 10 l4 -10 q6 0 6 4 v12 q0 4 -6 4 h-8 q-6 0 -6 -4 z" fill="#263238"/>
  <circle cx="20" cy="36" r=".9" fill="#d4af37"/><circle cx="20" cy="39.5" r=".9" fill="#d4af37"/>
  <path d="M17 26 l3 2 l-3 2 z M23 26 l-3 2 l3 2 z" fill="#d62828"/><circle cx="20" cy="28" r="1" fill="#a4161a"/>
  <path d="M11.5 41 h17 l1 9 q-9.5 2 -19 0 z" fill="#1b1b1f"/><path d="M13 43 h14" stroke="#3a3a42" stroke-width="1"/>`;

function waiterArt(id: string): string {
  return character(id, paletteFor(id), { top: '#ffffff', legs: '#1f1f1f', torsoDetail: WAITER_TORSO });
}

/**
 * Phục vụ bưng món: hai tay gập khuỷu, hai bàn tay đỡ hai mép khay bạc ngay trước ngực,
 * trên khay là đĩa sứ có món khách gọi (và hơi nóng). Chân vẫn bước khi đi.
 */
export function waiterCarryArt(id: string, dishEmoji: string): string {
  const p = paletteFor(id);
  return svg(
    '0 0 40 58',
    `${SHADOW(20, 54, 10, 2.5)}
    ${legsSvg('#1f1f1f')}
    <g class="c-body">
      <rect x="10" y="24" width="20" height="20" rx="6" fill="#ffffff"/>
      ${WAITER_TORSO}
      <g class="c-head" style="--blink-delay:${blinkDelay(id)}">${face(p)}${hair(p)}</g>
      <!-- Cánh tay: vai → khuỷu (sát hông) → cẳng tay đưa ra trước đỡ khay -->
      <path d="M10 27 q-3 4 -2.5 8.5 q0.5 2.5 4 2.5" stroke="#ffffff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M30 27 q3 4 2.5 8.5 q-0.5 2.5 -4 2.5" stroke="#ffffff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M8.2 33.5 h3 M31.8 33.5 h-3" stroke="#e8e8e8" stroke-width="1"/>
      <g class="c-tray">
        <ellipse cx="20" cy="37.6" rx="13" ry="3.6" fill="#9aa5ad"/>
        <ellipse cx="20" cy="36.8" rx="13" ry="3.4" fill="#e6ebef"/>
        <ellipse cx="20" cy="36.6" rx="10.5" ry="2.4" fill="#f7f9fa"/>
        <path d="M11 36 q3 -1.6 7 -1.8" stroke="#ffffff" stroke-width="1" fill="none" opacity=".9"/>
        <ellipse cx="20" cy="35.6" rx="6.5" ry="2" fill="#ffffff" stroke="#d8dee3" stroke-width=".6"/>
        <text x="20" y="35.4" font-size="8.5" text-anchor="middle">${dishEmoji}</text>
        <g class="c-steam" stroke="#ffffff" stroke-width="1" fill="none" stroke-linecap="round" opacity=".85">
          <path d="M17.5 32.5 q-1 -1.2 0 -2.4"/><path d="M20.5 32 q1 -1.2 0 -2.4"/><path d="M23.3 32.6 q-0.9 -1.1 0 -2.2"/>
        </g>
      </g>
      <!-- Hai bàn tay ôm hai mép khay -->
      <ellipse cx="9.2" cy="37.4" rx="2.4" ry="2.1" fill="${p.skin}"/>
      <ellipse cx="30.8" cy="37.4" rx="2.4" ry="2.1" fill="${p.skin}"/>
    </g>`,
    'art art--character',
  );
}

/** Nhân viên vệ sinh: đồng phục xanh, mũ lưỡi trai, tay phải cầm chổi. */
function janitorArt(id: string): string {
  const p = paletteFor(id);
  return character(id, p, {
    top: '#2a9d8f',
    legs: '#264653',
    torsoDetail: `<rect x="12" y="31" width="16" height="3" fill="#e9c46a"/>
      <rect x="13" y="36" width="5" height="4" rx="1" fill="#21867a"/>`,
    hat: `<path d="M10.5 13 q1 -8 9.5 -8 q8.5 0 9.5 8 z" fill="#e76f51"/><rect x="20" y="11" width="13" height="3" rx="1.5" fill="#e76f51"/>`,
    hand: `<g class="c-broom"><rect x="30.5" y="22" width="2" height="30" rx="1" fill="#8d6e63"/>
      <path d="M27 50 h9 l2 7 h-13 z" fill="#f4a261"/><path d="M28 52 v5 M31 52 v5 M34 52 v5" stroke="#d68c45" stroke-width="1"/></g>`,
  });
}

export function customerArt(id: string): string {
  const p = paletteFor(id);
  return character(id, p, { top: p.shirt, legs: p.pants });
}

/** Khách ngồi trên ghế sau bàn: chỉ thân trên, cùng màu áo/tóc như lúc đi bộ. */
export function customerSeatedArt(id: string): string {
  const p = paletteFor(id);
  return character(id, p, { top: p.shirt, legs: p.pants, seated: true });
}

const CHAIR_STYLES: Readonly<Record<string, { back: string; seat: string; trim: string }>> = {
  'table-wood': { back: '#a0612f', seat: '#8a5228', trim: '#6e3d1b' },
  'table-bamboo': { back: '#d1b65c', seat: '#b89d45', trim: '#8c7a2f' },
  'table-marble': { back: '#c7354d', seat: '#9b1d32', trim: '#d4af37' },
  'table-royal': { back: '#8b1e2b', seat: '#5c1a1b', trim: '#d4af37' },
  'table-gold': { back: '#7b2cbf', seat: '#4a1d6b', trim: '#f4c430' },
};

/** Ghế tựa phía sau bàn (nhìn từ trước), màu theo loại bàn. */
export function chairArt(tableId: ItemId): string {
  const style = CHAIR_STYLES[tableId] ?? { back: '#a0612f', seat: '#8a5228', trim: '#6e3d1b' };
  return svg(
    '0 0 40 40',
    `<rect x="7" y="2" width="26" height="24" rx="6" fill="${style.back}" stroke="${style.trim}" stroke-width="1.5"/>
    <rect x="11" y="6" width="18" height="15" rx="4" fill="#fff" opacity=".12"/>
    <path d="M12 8 v12 M20 7 v14 M28 8 v12" stroke="${style.trim}" stroke-width="1" opacity=".5"/>
    <rect x="5" y="24" width="30" height="7" rx="3" fill="${style.seat}" stroke="${style.trim}" stroke-width="1"/>
    <rect x="8" y="30" width="3" height="9" rx="1" fill="${style.trim}"/><rect x="29" y="30" width="3" height="9" rx="1" fill="${style.trim}"/>`,
    'art art--chair',
  );
}

// ------------------------------------------------------------------ Đường phố

export function treeArt(): string {
  return svg(
    '0 0 60 80',
    `${SHADOW(30, 76, 18, 4)}
    <rect x="26" y="46" width="8" height="30" rx="3" fill="#7b4a24"/>
    <g class="art-sway">
      <circle cx="30" cy="30" r="22" fill="#2e7d32"/>
      <circle cx="18" cy="38" r="13" fill="#388e3c"/>
      <circle cx="42" cy="38" r="13" fill="#43a047"/>
      <circle cx="30" cy="20" r="14" fill="#4caf50"/>
      <circle cx="24" cy="16" r="4" fill="#81c784" opacity=".7"/>
    </g>
    <rect x="18" y="70" width="24" height="6" rx="2" fill="#9e9e9e"/>`,
    'art art--tree',
  );
}

export function lampPostArt(): string {
  return svg(
    '0 0 30 90',
    `${SHADOW(15, 87, 8, 2)}
    <rect x="13" y="20" width="4" height="66" fill="#37474f"/>
    <rect x="9" y="82" width="12" height="5" rx="2" fill="#263238"/>
    <path d="M15 22 q0 -10 10 -10" stroke="#37474f" stroke-width="3" fill="none"/>
    <path d="M20 12 h12 l-3 6 h-6 z" fill="#263238"/>
    <ellipse class="lamp-bulb" cx="26" cy="19" rx="4" ry="2.5" fill="#fff3b0"/>`,
    'art art--lamp-post',
  );
}

export function benchArt(): string {
  return svg(
    '0 0 70 40',
    `${SHADOW(35, 37, 30, 3)}
    <rect x="8" y="24" width="4" height="12" fill="#455a64"/><rect x="58" y="24" width="4" height="12" fill="#455a64"/>
    <rect x="4" y="18" width="62" height="7" rx="2" fill="#a1622f"/>
    <rect x="4" y="6" width="62" height="6" rx="2" fill="#b8733a"/>
    <rect x="10" y="10" width="3" height="10" fill="#455a64"/><rect x="57" y="10" width="3" height="10" fill="#455a64"/>`,
    'art art--bench',
  );
}

/** Ô tô nhìn ngang, đầu xe quay sang phải. */
export function carArt(color: string): string {
  return svg(
    '0 0 120 54',
    `${SHADOW(60, 50, 52, 4)}
    <path d="M8 34 q0 -10 12 -12 l18 -2 l14 -12 q4 -3 10 -3 h22 q8 0 13 6 l10 11 q12 2 13 12 v6 h-112 z" fill="${color}"/>
    <path d="M44 20 l11 -10 h12 v10 z" fill="#cfe9f7"/><path d="M71 10 h12 q4 0 7 4 l6 6 h-25 z" fill="#cfe9f7"/>
    <rect x="8" y="36" width="104" height="5" fill="#000" opacity=".12"/>
    <circle cx="30" cy="42" r="9" fill="#212121"/><circle cx="30" cy="42" r="4" fill="#9e9e9e"/>
    <circle cx="92" cy="42" r="9" fill="#212121"/><circle cx="92" cy="42" r="4" fill="#9e9e9e"/>
    <rect x="111" y="28" width="5" height="4" rx="1" fill="#fff59d"/>
    <path class="vehicle__beam" d="M116 28 l30 -6 v18 z" fill="#fff59d"/>
    <rect x="4" y="28" width="4" height="4" rx="1" fill="#e53935"/>`,
    'art art--vehicle',
  );
}

/** Xe máy có người lái (đội mũ bảo hiểm), đầu xe quay sang phải. */
export function scooterArt(color: string, shirt: string): string {
  return svg(
    '0 0 70 60',
    `${SHADOW(35, 56, 28, 3)}
    <circle cx="14" cy="47" r="8" fill="#212121"/><circle cx="14" cy="47" r="3" fill="#9e9e9e"/>
    <circle cx="56" cy="47" r="8" fill="#212121"/><circle cx="56" cy="47" r="3" fill="#9e9e9e"/>
    <path d="M10 40 q4 -10 18 -10 h12 l8 -14 h6 l-6 16 q8 2 10 10 h-46 z" fill="${color}"/>
    <rect x="22" y="26" width="16" height="5" rx="2" fill="#333"/>
    <path d="M28 26 l2 -12 h8 l4 10 z" fill="${shirt}"/>
    <circle cx="34" cy="9" r="6" fill="#f1c27d"/>
    <path d="M27 9 a7 7 0 0 1 14 0 z" fill="#e53935"/>
    <path d="M38 18 l12 0" stroke="#f1c27d" stroke-width="3" stroke-linecap="round"/>
    <circle cx="62" cy="34" r="2.5" fill="#fff59d"/>
    <path class="vehicle__beam" d="M64 33 l22 -5 v12 z" fill="#fff59d"/>`,
    'art art--vehicle',
  );
}

// ------------------------------------------------------------------ Bầu trời

/** Dãy nhà phố phía xa; cửa sổ (class skyline__lit) sáng dần khi trời tối. */
export function skylineArt(): string {
  const buildings: Array<[x: number, w: number, h: number, color: string]> = [
    [0, 70, 70, '#8fa3b8'], [62, 50, 95, '#7d93aa'], [108, 80, 60, '#9db0c3'], [180, 46, 110, '#7489a1'],
    [222, 90, 78, '#8ea2b7'], [306, 60, 120, '#6f859d'], [360, 84, 66, '#9aadc1'], [440, 52, 100, '#7c92a9'],
    [488, 96, 82, '#8a9fb5'], [580, 58, 116, '#7287a0'], [634, 80, 72, '#97abbf'], [710, 64, 104, '#7b90a7'],
    [770, 90, 64, '#8ea2b7'], [856, 54, 92, '#768ca3'], [906, 94, 76, '#93a7bb'],
  ];
  const HEIGHT = 130;
  const shapes: string[] = [];
  const windows: string[] = [];
  for (const [x, w, h, color] of buildings) {
    const top = HEIGHT - h;
    shapes.push(`<rect x="${x}" y="${top}" width="${w}" height="${h}" fill="${color}"/>`);
    for (let wy = top + 10; wy < HEIGHT - 12; wy += 16) {
      for (let wx = x + 8; wx < x + w - 10; wx += 14) {
        // Bật/tắt đèn theo vị trí cho trông tự nhiên, không ngẫu nhiên mỗi lần vẽ.
        const lit = (wx * 7 + wy * 13) % 5 !== 0;
        windows.push(`<rect x="${wx}" y="${wy}" width="6" height="8" rx="1" class="${lit ? 'skyline__lit' : 'skyline__dark'}"/>`);
      }
    }
  }
  // Hai lớp: nhà (tối dần về đêm) và cửa sổ (sáng dần về đêm, không bị làm tối theo).
  const layer = (className: string, body: string) =>
    `<svg class="skyline ${className}" viewBox="0 0 1000 ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${body}</svg>`;
  return layer('skyline--buildings', shapes.join('')) + layer('skyline--windows', windows.join(''));
}


// ------------------------------------------------------------------ Rác

/** Rác trên sàn, vẽ nhỏ ở giữa ô. */
export function trashArt(kind: 'paper' | 'peel' | 'spill' | 'can'): string {
  const body = {
    paper: `<path d="M22 40 l6 -10 l8 4 l7 -6 l5 9 l-4 9 l-9 1 l-6 -2 z" fill="#f1f1f1" stroke="#c9c9c9"/>
      <path d="M28 34 l5 6 M37 33 l-2 9" stroke="#cfcfcf" stroke-width="1.2"/>`,
    peel: `<path d="M32 30 q-12 4 -14 16 q8 -6 12 -8 z" fill="#f6d743"/><path d="M32 30 q12 4 14 16 q-8 -6 -12 -8 z" fill="#f1c40f"/>
      <path d="M32 30 q-2 10 0 16 q2 -6 0 -16 z" fill="#e6b800"/><rect x="31" y="26" width="2.5" height="5" rx="1" fill="#6d4c41"/>`,
    spill: `<path d="M14 40 q2 -10 14 -9 q7 -7 16 0 q10 1 6 10 q5 7 -7 9 q-8 5 -15 0 q-13 1 -14 -10 z" fill="#5d4037" opacity=".85"/>
      <path d="M22 38 q3 -4 8 -3" stroke="#a1887f" stroke-width="1.5" fill="none"/>
      <ellipse cx="30" cy="38" rx="3" ry="1.5" fill="#fff" opacity=".35"/>`,
    can: `<g transform="rotate(-70 32 40)"><rect x="25" y="32" width="14" height="18" rx="3" fill="#e63946"/>
      <rect x="25" y="32" width="14" height="3" fill="#bdbdbd"/><rect x="27" y="39" width="10" height="5" fill="#fff" opacity=".8"/></g>`,
  }[kind];
  return svg('0 0 64 64', `${SHADOW(32, 46, 14, 3)}${body}`, 'art art--trash');
}

export function staffArt(role: 'chef' | 'waiter' | 'janitor', id: string): string {
  if (role === 'chef') return chefArt(id);
  if (role === 'waiter') return waiterArt(id);
  return janitorArt(id);
}

// ------------------------------------------------------------------ Ngoại thất

/** Đồ trang trí ngoại thất. Đồ treo tường vẽ treo từ mép trên; đồ vỉa hè đứng trên mặt đất. */
export function exteriorArt(id: ExteriorId): string {
  switch (id) {
    case 'ext-lantern':
      return svg(
        '0 0 64 64',
        `<path d="M32 2 v8" stroke="#5d4037" stroke-width="2"/>
        <g class="art-swing">
          <rect x="24" y="9" width="16" height="4" rx="1" fill="#f6c453"/>
          <ellipse cx="32" cy="28" rx="15" ry="16" fill="#e63946"/>
          <path d="M22 18 q-4 10 0 20 M32 13 v30 M42 18 q4 10 0 20" stroke="#b5222f" stroke-width="1.5" fill="none"/>
          <ellipse class="ext-glow" cx="32" cy="28" rx="8" ry="10" fill="#ffd166" opacity=".35"/>
          <rect x="24" y="42" width="16" height="4" rx="1" fill="#f6c453"/>
          <path d="M29 46 v10 M32 46 v12 M35 46 v10" stroke="#f6c453" stroke-width="1.5"/>
        </g>`,
      );
    case 'ext-flower-box':
      return svg(
        '0 0 64 64',
        `<circle cx="16" cy="34" r="7" fill="#ef476f"/><circle cx="16" cy="34" r="2.5" fill="#ffd166"/>
        <circle cx="32" cy="30" r="8" fill="#ff8fab"/><circle cx="32" cy="30" r="3" fill="#ffd166"/>
        <circle cx="48" cy="34" r="7" fill="#c77dff"/><circle cx="48" cy="34" r="2.5" fill="#ffd166"/>
        <g class="art-sway"><path d="M10 42 q6 -10 12 0 M26 42 q6 -12 12 0 M42 42 q6 -10 12 0" fill="#52b788"/></g>
        <rect x="6" y="42" width="52" height="12" rx="2" fill="#8d5524"/><rect x="6" y="42" width="52" height="3" fill="#a9713b"/>
        <path d="M14 54 v6 M50 54 v6" stroke="#5d4037" stroke-width="2"/>`,
      );
    case 'ext-string-lights':
      return svg(
        '0 0 64 64',
        `<path d="M2 14 q15 16 30 0 q15 16 30 0" stroke="#37474f" stroke-width="1.5" fill="none"/>
        ${[
          [8, 19, '#ffd166'],
          [17, 23, '#ef476f'],
          [26, 19, '#06d6a0'],
          [38, 19, '#118ab2'],
          [47, 23, '#ffd166'],
          [56, 19, '#ef476f'],
        ]
          .map(([x, y, c], i) => `<circle class="ext-bulb ext-bulb--${i % 2}" cx="${x}" cy="${y}" r="3.5" fill="${c}"/>`)
          .join('')}`,
      );
    case 'ext-clock':
      return svg(
        '0 0 64 64',
        `<path d="M32 2 v8" stroke="#5d4037" stroke-width="2"/>
        <circle cx="32" cy="32" r="20" fill="#3d2b1f"/><circle cx="32" cy="32" r="16" fill="#fff8e7"/>
        <path d="M32 19 v3 M32 42 v3 M19 32 h3 M42 32 h3" stroke="#3d2b1f" stroke-width="2"/>
        <g class="ext-clock-hand"><path d="M32 32 v-11" stroke="#e63946" stroke-width="2" stroke-linecap="round"/></g>
        <path d="M32 32 l7 4" stroke="#3d2b1f" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="32" cy="32" r="2" fill="#3d2b1f"/>`,
      );
    case 'ext-neon-cat':
      return svg(
        '0 0 64 64',
        `<rect x="6" y="8" width="52" height="46" rx="8" fill="#1b1430"/>
        <g class="ext-neon" fill="none" stroke="#ff4fd8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 44 q-2 -14 6 -20 l-2 -8 l7 5 q3 -1 6 0 l7 -5 l-2 8 q8 6 6 20 z"/>
          <path d="M44 44 q8 -2 6 -12" stroke="#4fe0ff"/>
          <path d="M27 32 v2 M37 32 v2" />
        </g>`,
      );
    case 'ext-potted-tree':
      return svg(
        '0 0 64 64',
        `${SHADOW(32, 60, 14, 3)}
        <rect x="30" y="30" width="4" height="18" fill="#7b4a24"/>
        <g class="art-sway"><circle cx="32" cy="22" r="15" fill="#2d6a4f"/><circle cx="22" cy="28" r="9" fill="#40916c"/>
        <circle cx="42" cy="28" r="9" fill="#52b788"/><circle cx="28" cy="16" r="4" fill="#74c69d" opacity=".8"/></g>
        <path d="M20 46 h24 l-3 14 h-18 z" fill="#e07a5f"/><rect x="18" y="44" width="28" height="4" rx="2" fill="#f2a07b"/>`,
      );
    case 'ext-menu-board':
      return svg(
        '0 0 64 64',
        `${SHADOW(32, 61, 16, 3)}
        <path d="M18 60 l8 -48 h12 l8 48" stroke="#8d5524" stroke-width="3" fill="none"/>
        <rect x="16" y="14" width="32" height="34" rx="2" fill="#263238" stroke="#a9713b" stroke-width="3"/>
        <text x="32" y="25" text-anchor="middle" font-size="7" font-weight="800" fill="#ffd166" font-family="system-ui">MENU</text>
        <path d="M21 31 h22 M21 36 h16 M21 41 h19" stroke="#e0e0e0" stroke-width="1.6" stroke-linecap="round"/>`,
      );
    case 'ext-umbrella-table':
      return svg(
        '0 0 64 64',
        `${SHADOW(32, 61, 24, 3)}
        <path d="M6 22 q26 -24 52 0 z" fill="#e63946"/>
        <path d="M6 22 q7 -8 13 0 q6 -8 13 0 q7 -8 13 0 q6 -8 13 0" fill="#fff6e8"/>
        <path d="M19 22 q7 -20 13 -20 M45 22 q-7 -20 -13 -20" stroke="#fff6e8" stroke-width="2" fill="none" opacity=".7"/>
        <rect x="31" y="20" width="2" height="38" fill="#5d4037"/>
        <ellipse cx="32" cy="46" rx="18" ry="5" fill="#a9713b"/><path d="M22 48 l-4 12 M42 48 l4 12" stroke="#5d4037" stroke-width="2"/>
        <rect x="6" y="44" width="8" height="3" rx="1" fill="#8d5524"/><path d="M8 47 v12 M12 47 v12" stroke="#5d4037" stroke-width="2"/>
        <rect x="50" y="44" width="8" height="3" rx="1" fill="#8d5524"/><path d="M52 47 v12 M56 47 v12" stroke="#5d4037" stroke-width="2"/>`,
      );
    case 'ext-bicycle':
      return svg(
        '0 0 64 64',
        `${SHADOW(32, 61, 26, 3)}
        <circle cx="16" cy="48" r="11" fill="none" stroke="#264653" stroke-width="3"/>
        <circle cx="48" cy="48" r="11" fill="none" stroke="#264653" stroke-width="3"/>
        <path d="M16 48 l12 -16 h14 l6 16 M28 32 l6 16 h14 M40 32 l2 -6 h6" stroke="#2a9d8f" stroke-width="3" fill="none" stroke-linejoin="round"/>
        <rect x="24" y="28" width="9" height="3" rx="1.5" fill="#3d2b1f"/>
        <path d="M44 22 h14 l-3 9 h-9 z" fill="#c8a165"/>
        <circle cx="47" cy="20" r="3.5" fill="#ef476f"/><circle cx="53" cy="19" r="3.5" fill="#ffd166"/><circle cx="50" cy="16" r="3" fill="#ff8fab"/>`,
      );
    case 'ext-fountain':
      return svg(
        '0 0 64 64',
        `${SHADOW(32, 61, 28, 3)}
        <ellipse cx="32" cy="52" rx="28" ry="8" fill="#b0bec5"/><ellipse cx="32" cy="50" rx="24" ry="5" fill="#4fc3f7"/>
        <rect x="28" y="26" width="8" height="24" fill="#cfd8dc"/>
        <ellipse cx="32" cy="27" rx="14" ry="4" fill="#b0bec5"/><ellipse cx="32" cy="26" rx="11" ry="2.5" fill="#4fc3f7"/>
        <g class="ext-water" stroke="#81d4fa" stroke-width="2" fill="none" stroke-linecap="round">
          <path d="M32 24 q0 -16 -10 -6"/><path d="M32 24 q0 -16 10 -6"/><path d="M32 24 v-16"/>
          <path d="M20 28 q-6 8 -8 20"/><path d="M44 28 q6 8 8 20"/>
        </g>`,
      );
    case 'ext-golden-cat':
      return svg(
        '0 0 64 64',
        `${SHADOW(32, 61, 18, 3)}
        <rect x="16" y="50" width="32" height="10" rx="2" fill="#6d4c41"/><rect x="18" y="48" width="28" height="4" rx="1" fill="#8d6e63"/>
        <ellipse cx="32" cy="40" rx="13" ry="10" fill="#f4c430"/>
        <g class="art-paw"><ellipse cx="45" cy="22" rx="4.5" ry="6.5" fill="#f4c430"/></g>
        <circle cx="32" cy="25" r="12" fill="#f9d64a"/>
        <path d="M22 18 l2 -9 l6 6 z M42 18 l-2 -9 l-6 6 z" fill="#f9d64a"/>
        <path d="M27 24 q2 -2 4 0 M33 24 q2 -2 4 0" stroke="#7a5200" stroke-width="1.4" fill="none"/>
        <path d="M30 29 q2 2 4 0" stroke="#7a5200" stroke-width="1.2" fill="none"/>
        <circle cx="32" cy="38" r="3" fill="#e63946"/>
        <path class="ext-sparkle" d="M50 34 l1.5 3 l3 1.5 l-3 1.5 l-1.5 3 l-1.5 -3 l-3 -1.5 l3 -1.5 z" fill="#fffbe0"/>`,
      );
  }
}
