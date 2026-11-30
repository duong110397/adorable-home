import * as THREE from 'three';
import type { ItemId } from '../../game/data';
import type { TrashKind } from '../../game/state';

/**
 * Mô hình 3D low-poly dựng bằng hình khối cơ bản (không tải file ngoài).
 * Geometry và material được dùng chung giữa các bản sao để nhẹ bộ nhớ và GPU.
 * Đơn vị: 1 = một ô sàn, trục Y hướng lên, mặt trước nhìn về +Z (phía camera).
 */

const materialCache = new Map<string, THREE.MeshStandardMaterial>();

interface MatOptions {
  readonly metal?: number;
  readonly rough?: number;
  readonly emissive?: string;
  readonly opacity?: number;
}

/** Material dùng chung theo màu + tùy chọn. Không được sửa material trả về (dùng `uniqueMat`). */
export function mat(color: string, options: MatOptions = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${options.metal ?? 0}|${options.rough ?? 0.75}|${options.emissive ?? ''}|${options.opacity ?? 1}`;
  let material = materialCache.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color,
      metalness: options.metal ?? 0,
      roughness: options.rough ?? 0.75,
      flatShading: true,
      ...(options.emissive ? { emissive: options.emissive, emissiveIntensity: 1 } : {}),
      ...(options.opacity !== undefined && options.opacity < 1 ? { transparent: true, opacity: options.opacity, depthWrite: false } : {}),
    });
    materialCache.set(key, material);
  }
  return material;
}

/** Material riêng cho phần cần đổi màu/độ sáng lúc chạy (lửa bếp, cửa sổ ban đêm). */
export function uniqueMat(color: string, options: MatOptions = {}): THREE.MeshStandardMaterial {
  return mat(color, options).clone();
}

const geometryCache = new Map<string, THREE.BufferGeometry>();

function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = make();
    geometryCache.set(key, geometry);
  }
  return geometry as T;
}

const box = (w: number, h: number, d: number) => geo(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rTop: number, rBottom: number, h: number, seg = 12) =>
  geo(`cyl:${rTop}:${rBottom}:${h}:${seg}`, () => new THREE.CylinderGeometry(rTop, rBottom, h, seg));
const sphere = (r: number, w = 12, h = 8) => geo(`sph:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
const cone = (r: number, h: number, seg = 10) => geo(`cone:${r}:${h}:${seg}`, () => new THREE.ConeGeometry(r, h, seg));
const ico = (r: number) => geo(`ico:${r}`, () => new THREE.IcosahedronGeometry(r, 0));
const torus = (r: number, tube: number) => geo(`torus:${r}:${tube}`, () => new THREE.TorusGeometry(r, tube, 6, 16));

/** Tạo mesh, đặt vị trí, bật đổ bóng. */
function part(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  parent?: THREE.Object3D,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent?.add(mesh);
  return mesh;
}

/** Băm chuỗi id thành số ổn định, để mỗi nhân vật có màu tóc/áo cố định. */
export function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}


// ------------------------------------------------------------------ Đồ vật

interface TableStyle {
  readonly top: string;
  readonly edge: string;
  readonly leg: string;
  readonly cloth: string | null;
  readonly chair: string;
  readonly metal?: number;
}

const TABLE_STYLES: Readonly<Record<string, TableStyle>> = {
  'table-wood': { top: '#d9995a', edge: '#a8672f', leg: '#6e3d1b', cloth: '#fff8ec', chair: '#8a5228' },
  'table-bamboo': { top: '#d8c26a', edge: '#9aa63c', leg: '#6f8f2e', cloth: null, chair: '#a3b04a' },
  'table-marble': { top: '#f1efe9', edge: '#c9c4bb', leg: '#8d8a85', cloth: null, chair: '#5d6d7e' },
  'table-royal': { top: '#8b2a1e', edge: '#5c1a12', leg: '#3e110b', cloth: '#f6d55c', chair: '#7a2418' },
  'table-gold': { top: '#f2c94c', edge: '#c99a1e', leg: '#a67c00', cloth: '#fffbe6', chair: '#c0392b', metal: 0.6 },
};

/** Bàn ăn kèm ghế phía sau (khách ngồi ghế, quay mặt ra phía camera). */
function table(defId: ItemId): THREE.Group {
  const style = TABLE_STYLES[defId] ?? TABLE_STYLES['table-wood']!;
  const g = new THREE.Group();
  const metal = style.metal ?? 0;
  const top = part(cyl(0.38, 0.38, 0.06, 20), mat(style.top, { metal, rough: metal ? 0.35 : 0.7 }), 0, 0.5, 0.08, g);
  top.name = 'table-top';
  part(cyl(0.39, 0.39, 0.03, 20), mat(style.edge, { metal }), 0, 0.46, 0.08, g);
  part(cyl(0.05, 0.08, 0.46, 8), mat(style.leg, { metal }), 0, 0.23, 0.08, g);
  part(cyl(0.2, 0.22, 0.03, 12), mat(style.leg, { metal }), 0, 0.015, 0.08, g);
  if (style.cloth) part(cyl(0.26, 0.26, 0.01, 20), mat(style.cloth), 0, 0.535, 0.08, g);
  if (defId === 'table-royal') {
    // Đèn lồng nhỏ giữa bàn.
    part(sphere(0.06), mat('#e74c3c', { emissive: '#7a1a10' }), 0, 0.62, 0.08, g);
  }
  g.add(chair(style.chair, metal));
  return g;
}

/**
 * Bàn đôi tình nhân: mặt bàn chữ nhật trải dài 2 ô theo trục X (ô gốc ở x = 0, ô thứ hai ở x = 1),
 * một sofa đôi liền khối phía sau bàn để hai người ngồi cạnh nhau.
 * Nến + bông hồng giữa bàn, khăn trải hồng.
 */
function coupleTable(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#a8672f');
  const top = part(box(1.5, 0.06, 0.6), mat('#d9995a'), 0.5, 0.5, 0.08, g);
  top.name = 'table-top';
  part(box(1.52, 0.03, 0.62), wood, 0.5, 0.46, 0.08, g);
  part(box(1.2, 0.012, 0.64), mat('#ffd1e1'), 0.5, 0.535, 0.08, g);
  for (const x of [-0.1, 1.1]) {
    part(cyl(0.045, 0.06, 0.46, 8), mat('#6e3d1b'), x, 0.23, 0.08, g);
    part(cyl(0.16, 0.18, 0.03, 12), mat('#6e3d1b'), x, 0.015, 0.08, g);
  }
  // Bông hồng trong lọ nhỏ giữa hai người.
  part(cyl(0.035, 0.03, 0.1, 10), mat('#dff6ff', { opacity: 0.6 }), 0.5, 0.59, 0.24, g);
  part(sphere(0.045), mat('#e53935'), 0.5, 0.67, 0.24, g);
  g.add(loveSeat());
  return g;
}

/**
 * Sofa đôi bọc nhung đỏ phía sau bàn đôi: một khối liền trải 2 ô (tâm x = 0.5), mặt ngồi
 * cao bằng ghế thường để khách ngồi khớp, hai nệm ngồi, lưng tựa cong và tay vịn hai đầu.
 */
function loveSeat(): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0.5, 0, -0.36);
  const velvet = mat('#c2185b', { rough: 0.85 });
  const cushion = mat('#e84393', { rough: 0.9 });
  const leg = mat('#5c2a1a');
  part(box(1.5, 0.2, 0.36), velvet, 0, 0.17, 0, g);
  for (const x of [-0.36, 0.36]) part(box(0.7, 0.07, 0.32), cushion, x, 0.3, 0.01, g);
  part(box(1.5, 0.42, 0.1), velvet, 0, 0.47, -0.15, g);
  part(cyl(0.06, 0.06, 1.5, 12), velvet, 0, 0.68, -0.15, g).rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    part(box(0.1, 0.3, 0.36), velvet, side * 0.75, 0.33, 0, g);
    part(cyl(0.06, 0.06, 0.36, 10), velvet, side * 0.75, 0.48, 0, g).rotation.x = Math.PI / 2;
    for (const z of [-0.14, 0.14]) part(cyl(0.025, 0.02, 0.08, 6), leg, side * 0.68, 0.04, z, g);
  }
  // Gối tim nhỏ ở giữa lưng tựa.
  part(sphere(0.07), mat('#ff4d88'), 0, 0.42, -0.08, g).scale.set(1.2, 1, 0.5);
  return g;
}

function chair(color: string, metal: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, 0, -0.34);
  const m = mat(color, { metal });
  part(box(0.34, 0.05, 0.28), m, 0, 0.32, 0, g);
  part(box(0.34, 0.38, 0.05), m, 0, 0.53, -0.12, g);
  for (const [x, z] of [
    [-0.14, -0.11],
    [0.14, -0.11],
    [-0.14, 0.11],
    [0.14, 0.11],
  ] as const) {
    part(box(0.04, 0.3, 0.04), m, x, 0.15, z, g);
  }
  return g;
}

interface StoveStyle {
  readonly body: string;
  readonly top: string;
  readonly knob: string;
  readonly hood: boolean;
  readonly induction: boolean;
}

const STOVE_STYLES: Readonly<Record<string, StoveStyle>> = {
  'stove-gas': { body: '#e9e4da', top: '#3d3d3d', knob: '#c0392b', hood: false, induction: false },
  'stove-pro': { body: '#b8c2cc', top: '#4a4f55', knob: '#2c3e50', hood: true, induction: false },
  'stove-induction': { body: '#fafafa', top: '#111418', knob: '#00b894', hood: true, induction: true },
};

/**
 * Bếp nằm nửa trước ô; nửa sau để đầu bếp đứng. Mesh có tên `flame` / `pot` / `steam`
 * được Floor3D bật/tắt khi đang nấu.
 */
function stove(defId: ItemId): THREE.Group {
  const style = STOVE_STYLES[defId] ?? STOVE_STYLES['stove-gas']!;
  const g = new THREE.Group();
  const body = mat(style.body, { metal: 0.4, rough: 0.45 });
  part(box(0.8, 0.52, 0.44), body, 0, 0.26, 0.2, g);
  part(box(0.82, 0.04, 0.46), mat(style.top, { metal: 0.3, rough: 0.4 }), 0, 0.54, 0.2, g);
  // Cửa lò + núm vặn phía trước.
  part(box(0.5, 0.26, 0.02), mat('#2d3436', { metal: 0.5, rough: 0.3 }), 0, 0.24, 0.43, g);
  for (const x of [-0.27, 0.27]) part(cyl(0.035, 0.035, 0.03, 8), mat(style.knob), x, 0.44, 0.43, g).rotateX(Math.PI / 2);

  const burner = style.induction ? mat('#ff7675', { emissive: '#3a0d0d' }) : mat('#1e1e1e', { metal: 0.6, rough: 0.4 });
  for (const x of [-0.2, 0.2]) {
    part(style.induction ? cyl(0.13, 0.13, 0.005, 20) : torus(0.1, 0.02), burner, x, 0.565, 0.2, g).rotation.x = style.induction ? 0 : Math.PI / 2;
  }

  const flame = part(cone(0.1, 0.16, 8), uniqueMat('#ffb142', { emissive: '#ff6b00' }), -0.2, 0.64, 0.2, g);
  flame.name = 'flame';
  flame.castShadow = false;
  flame.visible = false;
  if (style.induction) flame.scale.set(1, 0.15, 1);

  const pot = new THREE.Group();
  pot.name = 'pot';
  pot.position.set(-0.2, 0.58, 0.2);
  part(cyl(0.13, 0.11, 0.14, 14), mat('#95a5a6', { metal: 0.7, rough: 0.3 }), 0, 0.07, 0, pot);
  part(cyl(0.12, 0.12, 0.01, 14), mat('#f39c12'), 0, 0.13, 0, pot);
  part(box(0.12, 0.02, 0.02), mat('#2d3436'), 0.18, 0.11, 0, pot);
  pot.visible = false;
  g.add(pot);

  const steam = new THREE.Group();
  steam.name = 'steam';
  steam.position.set(-0.2, 0.75, 0.2);
  const puff = mat('#ffffff', { opacity: 0.55 });
  for (let i = 0; i < 3; i++) {
    const s = part(sphere(0.05, 8, 6), puff, 0, i * 0.12, 0, steam);
    s.castShadow = false;
    s.userData.phase = i / 3;
  }
  steam.visible = false;
  g.add(steam);

  if (style.hood) {
    part(box(0.86, 0.12, 0.42), mat('#95a5a6', { metal: 0.7, rough: 0.3 }), 0, 1.45, 0.05, g);
    part(box(0.2, 0.5, 0.2), mat('#7f8c8d', { metal: 0.7, rough: 0.3 }), 0, 1.75, -0.05, g);
  }
  return g;
}

function plant(): THREE.Group {
  const g = new THREE.Group();
  part(cyl(0.2, 0.15, 0.3, 10), mat('#c0603a'), 0, 0.15, 0, g);
  part(cyl(0.21, 0.21, 0.04, 10), mat('#a04a2a'), 0, 0.3, 0, g);
  const leaf = mat('#2ecc71');
  const dark = mat('#27ae60');
  part(ico(0.22), leaf, 0, 0.5, 0, g);
  part(ico(0.16), dark, 0.12, 0.66, 0.04, g);
  part(ico(0.15), leaf, -0.1, 0.72, -0.05, g);
  part(ico(0.12), dark, 0.02, 0.86, 0.02, g);
  return g;
}

function painting(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#8b5a2b');
  // Giá vẽ chữ A.
  for (const x of [-0.18, 0.18]) part(box(0.04, 1.0, 0.04), wood, x, 0.5, 0, g).rotation.z = x > 0 ? -0.12 : 0.12;
  part(box(0.04, 0.9, 0.04), wood, 0, 0.45, -0.2, g).rotation.x = 0.25;
  part(box(0.62, 0.5, 0.05), mat('#d4a017', { metal: 0.5, rough: 0.4 }), 0, 0.8, 0.04, g).rotation.x = -0.1;
  const canvas = new THREE.Group();
  canvas.position.set(0, 0.8, 0.075);
  canvas.rotation.x = -0.1;
  part(box(0.52, 0.4, 0.01), mat('#87ceeb'), 0, 0, 0, canvas);
  part(box(0.52, 0.14, 0.012), mat('#6ab04c'), 0, -0.13, 0, canvas);
  part(sphere(0.05, 8, 6), mat('#fdcb6e', { emissive: '#6b4b00' }), 0.14, 0.09, 0.01, canvas);
  part(cone(0.1, 0.16, 4), mat('#636e72'), -0.1, -0.02, 0.01, canvas);
  g.add(canvas);
  return g;
}

function aquarium(): THREE.Group {
  const g = new THREE.Group();
  part(box(0.8, 0.4, 0.5), mat('#5d4037'), 0, 0.2, 0, g);
  const glass = part(box(0.76, 0.5, 0.46), mat('#74b9ff', { opacity: 0.35, rough: 0.1 }), 0, 0.66, 0, g);
  glass.castShadow = false;
  part(box(0.74, 0.04, 0.44), mat('#f6e58d'), 0, 0.43, 0, g);
  for (const x of [-0.22, 0.05, 0.25]) part(cone(0.03, 0.22, 5), mat('#00b894'), x, 0.55, -0.1, g);
  const fishes = new THREE.Group();
  fishes.name = 'fishes';
  for (const [i, color] of ['#ff7f50', '#ffd32a', '#ff4757'].entries()) {
    const fish = new THREE.Group();
    part(sphere(0.045, 8, 6), mat(color), 0, 0, 0, fish).scale.set(1.6, 1, 0.7);
    part(cone(0.035, 0.06, 4), mat(color), -0.09, 0, 0, fish).rotation.z = Math.PI / 2;
    fish.userData.phase = i * 2.1;
    fish.userData.depth = -0.1 + i * 0.1;
    fish.userData.height = 0.58 + i * 0.09;
    fishes.add(fish);
  }
  g.add(fishes);
  return g;
}

function piano(): THREE.Group {
  const g = new THREE.Group();
  const black = mat('#1b1b1f', { rough: 0.25, metal: 0.2 });
  part(box(0.9, 0.7, 0.36), black, 0, 0.45, -0.1, g);
  part(box(0.9, 0.06, 0.2), black, 0, 0.6, 0.15, g);
  part(box(0.84, 0.03, 0.16), mat('#ffffff'), 0, 0.64, 0.17, g);
  for (let i = 0; i < 8; i++) part(box(0.04, 0.02, 0.09), black, -0.36 + i * 0.1, 0.665, 0.13, g);
  for (const x of [-0.4, 0.4]) part(box(0.06, 0.6, 0.06), black, x, 0.3, 0.2, g);
  part(box(0.4, 0.06, 0.22), mat('#3d2a1e'), 0, 0.32, 0.42, g);
  return g;
}

function luckyCat(): THREE.Group {
  const g = new THREE.Group();
  const white = mat('#fdfdfd');
  part(box(0.5, 0.12, 0.5), mat('#c0392b'), 0, 0.06, 0, g);
  part(sphere(0.22, 14, 10), white, 0, 0.32, 0, g).scale.set(1, 1.1, 0.9);
  part(sphere(0.19, 14, 10), white, 0, 0.66, 0.02, g);
  for (const x of [-0.11, 0.11]) part(cone(0.06, 0.12, 4), white, x, 0.84, 0.02, g);
  for (const x of [-0.07, 0.07]) part(sphere(0.022, 6, 4), mat('#2d3436'), x, 0.69, 0.18, g);
  part(torus(0.15, 0.025), mat('#e74c3c'), 0, 0.5, 0.02, g).rotation.x = Math.PI / 2;
  part(cyl(0.06, 0.06, 0.02, 12), mat('#f1c40f', { metal: 0.8, rough: 0.3, emissive: '#3a2a00' }), 0, 0.38, 0.2, g).rotation.x = Math.PI / 2;
  const paw = part(sphere(0.07, 8, 6), white, 0.2, 0.7, 0.05, g);
  paw.name = 'paw';
  return g;
}

/** Mô hình 3D của một đồ vật đặt trên sàn. */
export function itemModel(defId: ItemId): THREE.Group {
  if (defId === 'table-couple') return coupleTable();
  if (defId.startsWith('table-')) return table(defId);
  if (defId.startsWith('stove-')) return stove(defId);
  switch (defId) {
    case 'decor-plant':
      return plant();
    case 'decor-painting':
      return painting();
    case 'decor-aquarium':
      return aquarium();
    case 'decor-piano':
      return piano();
    case 'decor-lucky-cat':
      return luckyCat();
    default:
      return plant();
  }
}

// ------------------------------------------------------------------ Rác, cửa, đèn

export function trashModel(kind: TrashKind): THREE.Group {
  const g = new THREE.Group();
  switch (kind) {
    case 'paper':
      part(ico(0.08), mat('#ecf0f1'), 0.05, 0.07, 0, g);
      part(ico(0.06), mat('#dfe6e9'), -0.1, 0.05, 0.08, g);
      break;
    case 'peel':
      for (let i = 0; i < 3; i++) {
        const p = part(box(0.05, 0.02, 0.18), mat('#f9ca24'), 0, 0.02, 0, g);
        p.rotation.y = (i * Math.PI * 2) / 3;
        p.position.set(Math.sin(p.rotation.y) * 0.08, 0.02, Math.cos(p.rotation.y) * 0.08);
      }
      break;
    case 'spill': {
      const s = part(cyl(0.22, 0.22, 0.005, 16), mat('#a0522d', { opacity: 0.75, rough: 0.2 }), 0, 0.005, 0, g);
      s.scale.set(1, 1, 0.7);
      s.castShadow = false;
      break;
    }
    case 'can': {
      const c = part(cyl(0.05, 0.05, 0.16, 10), mat('#e74c3c', { metal: 0.6, rough: 0.35 }), 0, 0.05, 0, g);
      c.rotation.z = Math.PI / 2;
      c.rotation.y = 0.6;
      break;
    }
  }
  return g;
}

/** Bóng đèn tường, trả về cả material chụp đèn để đổi độ sáng theo ngày/đêm. */
export function wallLamp(): { group: THREE.Group; shade: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const shade = uniqueMat('#ffeaa7', { emissive: '#ffb142' });
  part(box(0.06, 0.2, 0.06), mat('#6d4c41'), 0, 0, 0.03, g);
  part(cone(0.14, 0.16, 10), shade, 0, -0.08, 0.14, g);
  return { group: g, shade };
}

/** Khung cửa ra vào gắn trên tường trái. */
export function doorModel(): THREE.Group {
  const g = new THREE.Group();
  const frame = mat('#6d4c41');
  part(box(0.08, 1.5, 0.1), frame, 0, 0.75, -0.42, g);
  part(box(0.08, 1.5, 0.1), frame, 0, 0.75, 0.42, g);
  part(box(0.08, 0.1, 0.94), frame, 0, 1.5, 0, g);
  const leaf = part(box(0.04, 1.4, 0.4), mat('#a1887f'), 0.15, 0.7, -0.2, g);
  leaf.rotation.y = -0.9;
  part(sphere(0.03, 6, 4), mat('#f1c40f', { metal: 0.8 }), 0.26, 0.7, -0.05, g);
  // Thảm chùi chân.
  const rug = part(box(0.6, 0.01, 0.8), mat('#c0392b'), 0.45, 0.005, 0, g);
  rug.castShadow = false;
  return g;
}
