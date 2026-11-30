import * as THREE from 'three';
import type { ExteriorId } from '../../game/exterior';
import { mat, uniqueMat } from './models';

/**
 * Mô hình 3D ngoại thất: đồ trang trí mặt tiền/vỉa hè và cảnh phố (cây, đèn, xe).
 * Đồ treo tường có gốc ở tâm ô tường, mặt trước nhìn về +Z; đồ vỉa hè có gốc ở mặt vỉa hè.
 */

function part(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  parent: THREE.Object3D,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sphere = (r: number, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);

/** Vật phát sáng ban đêm: Exterior3D chỉnh `emissiveIntensity` của các material này theo độ tối. */
export interface Glowing {
  readonly group: THREE.Group;
  readonly glow: THREE.MeshStandardMaterial[];
}

// ------------------------------------------------------------------ Treo tường

function lantern(): Glowing {
  const g = new THREE.Group();
  const glow = uniqueMat('#e74c3c', { emissive: '#ff4d2e' });
  part(box(0.02, 0.2, 0.02), mat('#2d3436'), 0, 0.3, 0.06, g);
  part(sphere(0.17, 12, 10), glow, 0, 0.05, 0.12, g).scale.set(1, 1.15, 1);
  for (const y of [0.25, -0.15]) part(cyl(0.08, 0.08, 0.05, 10), mat('#f1c40f', { metal: 0.6 }), 0, y, 0.12, g);
  part(cyl(0.01, 0.03, 0.15, 6), mat('#f1c40f'), 0, -0.25, 0.12, g);
  return { group: g, glow: [glow] };
}

function flowerBox(): Glowing {
  const g = new THREE.Group();
  part(box(0.75, 0.16, 0.22), mat('#8b5a2b'), 0, -0.25, 0.12, g);
  const colors = ['#e84393', '#fdcb6e', '#ff7675', '#a29bfe', '#fd79a8'];
  for (let i = 0; i < 5; i++) {
    part(sphere(0.06, 6, 5), mat('#27ae60'), -0.28 + i * 0.14, -0.13, 0.1, g);
    part(sphere(0.055, 6, 5), mat(colors[i] ?? '#e84393'), -0.28 + i * 0.14, -0.06, 0.14, g);
  }
  return { group: g, glow: [] };
}

function stringLights(): Glowing {
  const g = new THREE.Group();
  const colors = ['#ff7675', '#ffeaa7', '#74b9ff', '#55efc4', '#fd79a8'];
  const glow: THREE.MeshStandardMaterial[] = [];
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const x = -0.5 + i / 8;
    const y = 0.25 - Math.sin((i / 8) * Math.PI) * 0.18;
    points.push(new THREE.Vector3(x, y, 0.05));
    if (i % 2 === 1 || i === 4) {
      const m = uniqueMat(colors[i % colors.length] ?? '#ffeaa7', { emissive: colors[i % colors.length] ?? '#ffeaa7' });
      glow.push(m);
      part(sphere(0.035, 6, 5), m, x, y - 0.04, 0.06, g);
    }
  }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: '#2d3436' })));
  return { group: g, glow };
}

function clock(): Glowing {
  const g = new THREE.Group();
  const face = part(cyl(0.24, 0.24, 0.05, 24), mat('#fdfdfd'), 0, 0, 0.06, g);
  face.rotation.x = Math.PI / 2;
  const rim = part(new THREE.TorusGeometry(0.24, 0.03, 6, 24), mat('#b8860b', { metal: 0.6, rough: 0.3 }), 0, 0, 0.08, g);
  rim.castShadow = false;
  // Kim quay quanh tâm mặt đồng hồ: mỗi kim nằm trong một nhóm xoay (pivot) đặt ở tâm.
  for (const [name, length, z] of [
    ['hand-hour', 0.12, 0.095],
    ['hand-minute', 0.18, 0.1],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(0, 0, z);
    part(box(0.022, length, 0.01), mat('#2d3436'), 0, length / 2, 0, pivot);
    g.add(pivot);
  }
  return { group: g, glow: [] };
}

function neonCat(): Glowing {
  const g = new THREE.Group();
  const neon = uniqueMat('#ff6bd6', { emissive: '#ff2bc2' });
  const tube = (r: number) => new THREE.TorusGeometry(r, 0.02, 6, 24);
  part(box(0.7, 0.62, 0.03), mat('#2d3436'), 0, 0, 0.03, g);
  part(tube(0.17), neon, 0, -0.08, 0.06, g);
  part(tube(0.12), neon, 0, 0.14, 0.06, g);
  for (const x of [-0.08, 0.08]) {
    const ear = part(new THREE.ConeGeometry(0.05, 0.1, 3, 1, true), neon, x, 0.28, 0.06, g);
    ear.rotation.z = x > 0 ? -0.2 : 0.2;
  }
  const tail = part(new THREE.TorusGeometry(0.12, 0.02, 6, 16, Math.PI), neon, 0.2, -0.1, 0.06, g);
  tail.rotation.z = -Math.PI / 2;
  return { group: g, glow: [neon] };
}

// ------------------------------------------------------------------ Vỉa hè

function pottedTree(): Glowing {
  const g = new THREE.Group();
  part(cyl(0.2, 0.15, 0.32, 10), mat('#b5651d'), 0, 0.16, 0, g);
  part(cyl(0.04, 0.05, 0.4, 6), mat('#6d4c41'), 0, 0.5, 0, g);
  part(new THREE.IcosahedronGeometry(0.3, 0), mat('#27ae60'), 0, 0.85, 0, g);
  part(new THREE.IcosahedronGeometry(0.2, 0), mat('#2ecc71'), 0.1, 1.05, 0.05, g);
  return { group: g, glow: [] };
}

function menuBoard(): Glowing {
  const g = new THREE.Group();
  const wood = mat('#8b5a2b');
  for (const z of [-0.12, 0.12]) {
    const board = new THREE.Group();
    board.position.set(0, 0.42, z);
    board.rotation.x = z > 0 ? -0.22 : 0.22;
    part(box(0.5, 0.75, 0.03), wood, 0, 0, 0, board);
    part(box(0.42, 0.6, 0.01), mat('#2d3436'), 0, 0.02, z > 0 ? 0.02 : -0.02, board);
    for (let i = 0; i < 4; i++) part(box(0.28 - (i % 2) * 0.08, 0.025, 0.005), mat('#ffffff'), 0, 0.2 - i * 0.12, z > 0 ? 0.03 : -0.03, board);
    g.add(board);
  }
  return { group: g, glow: [] };
}

function umbrellaTable(): Glowing {
  const g = new THREE.Group();
  part(cyl(0.03, 0.03, 1.2, 6), mat('#dfe6e9', { metal: 0.6 }), 0, 0.6, 0, g);
  const canopy = new THREE.Group();
  canopy.position.y = 1.15;
  for (let i = 0; i < 8; i++) {
    const cloth = uniqueMat(i % 2 ? '#ffffff' : '#e74c3c');
    cloth.side = THREE.DoubleSide;
    part(new THREE.ConeGeometry(0.55, 0.25, 8, 1, true, (i * Math.PI) / 4, Math.PI / 4), cloth, 0, 0, 0, canopy);
  }
  g.add(canopy);
  part(cyl(0.28, 0.28, 0.04, 16), mat('#ffffff'), 0, 0.45, 0, g);
  for (const x of [-0.34, 0.34]) part(cyl(0.1, 0.1, 0.28, 10), mat('#0984e3'), x, 0.14, 0, g);
  return { group: g, glow: [] };
}

function bicycle(): Glowing {
  const g = new THREE.Group();
  g.rotation.y = 0.3;
  const wheelGeo = new THREE.TorusGeometry(0.16, 0.025, 6, 18);
  for (const x of [-0.25, 0.25]) part(wheelGeo, mat('#2d3436'), x, 0.18, 0, g);
  const frame = mat('#00b894', { metal: 0.4 });
  part(box(0.5, 0.03, 0.03), frame, 0, 0.3, 0, g);
  part(box(0.03, 0.25, 0.03), frame, -0.05, 0.38, 0, g).rotation.z = 0.3;
  part(box(0.03, 0.3, 0.03), frame, 0.22, 0.38, 0, g).rotation.z = -0.2;
  part(box(0.12, 0.03, 0.06), mat('#2d3436'), -0.1, 0.5, 0, g);
  part(box(0.04, 0.03, 0.25), mat('#2d3436'), 0.25, 0.54, 0, g);
  part(box(0.18, 0.1, 0.16), mat('#c8a165'), 0.33, 0.47, 0, g);
  for (const [i, c] of ['#e84393', '#fdcb6e', '#ff7675'].entries()) part(sphere(0.04, 6, 4), mat(c), 0.29 + i * 0.04, 0.55, -0.04 + i * 0.04, g);
  return { group: g, glow: [] };
}

function fountain(): Glowing {
  const g = new THREE.Group();
  const stone = mat('#b2bec3');
  part(cyl(0.42, 0.45, 0.2, 18), stone, 0, 0.1, 0, g);
  const water = uniqueMat('#74b9ff', { opacity: 0.75, rough: 0.1, emissive: '#0a3d62' });
  part(cyl(0.38, 0.38, 0.02, 18), water, 0, 0.2, 0, g).castShadow = false;
  part(cyl(0.06, 0.08, 0.45, 8), stone, 0, 0.4, 0, g);
  part(cyl(0.2, 0.12, 0.08, 14), stone, 0, 0.62, 0, g);
  const jet = new THREE.Group();
  jet.name = 'jet';
  for (let i = 0; i < 4; i++) {
    const drop = part(sphere(0.04, 6, 4), water, 0, 0.7, 0, jet);
    drop.castShadow = false;
    drop.userData.phase = i / 4;
  }
  g.add(jet);
  return { group: g, glow: [water] };
}

function goldenCat(): Glowing {
  const g = new THREE.Group();
  // Ít kim loại hơn (không có môi trường để phản chiếu thì kim loại trông đen) + tự phát sáng vàng ban đêm.
  const gold = uniqueMat('#f1c40f', { metal: 0.35, rough: 0.35, emissive: '#8a5a00' });
  part(box(0.5, 0.14, 0.5), mat('#6d4c41'), 0, 0.07, 0, g);
  part(sphere(0.22, 14, 10), gold, 0, 0.36, 0, g).scale.set(1, 1.1, 0.9);
  part(sphere(0.19, 14, 10), gold, 0, 0.7, 0.02, g);
  for (const x of [-0.11, 0.11]) part(new THREE.ConeGeometry(0.06, 0.12, 4), gold, x, 0.88, 0.02, g);
  for (const x of [-0.07, 0.07]) part(sphere(0.022, 6, 4), mat('#2d3436'), x, 0.73, 0.18, g);
  const paw = part(sphere(0.07, 8, 6), gold, 0.2, 0.74, 0.05, g);
  paw.name = 'paw';
  return { group: g, glow: [gold] };
}

export function exteriorItemModel(id: ExteriorId): Glowing {
  switch (id) {
    case 'ext-lantern':
      return lantern();
    case 'ext-flower-box':
      return flowerBox();
    case 'ext-string-lights':
      return stringLights();
    case 'ext-clock':
      return clock();
    case 'ext-neon-cat':
      return neonCat();
    case 'ext-potted-tree':
      return pottedTree();
    case 'ext-menu-board':
      return menuBoard();
    case 'ext-umbrella-table':
      return umbrellaTable();
    case 'ext-bicycle':
      return bicycle();
    case 'ext-fountain':
      return fountain();
    case 'ext-golden-cat':
      return goldenCat();
  }
}

// ------------------------------------------------------------------ Cảnh phố

export function streetTree(seed: number): THREE.Group {
  const g = new THREE.Group();
  part(cyl(0.08, 0.11, 1.0, 7), mat('#6d4c41'), 0, 0.5, 0, g);
  const greens = ['#27ae60', '#2ecc71', '#1e8449'];
  part(new THREE.IcosahedronGeometry(0.6, 0), mat(greens[seed % 3] ?? '#27ae60'), 0, 1.35, 0, g);
  part(new THREE.IcosahedronGeometry(0.42, 0), mat(greens[(seed + 1) % 3] ?? '#2ecc71'), 0.25, 1.7, 0.1, g);
  part(new THREE.IcosahedronGeometry(0.35, 0), mat(greens[(seed + 2) % 3] ?? '#1e8449'), -0.25, 1.65, -0.1, g);
  return g;
}

/** Cột đèn đường; trả về material bóng đèn để bật sáng ban đêm. */
export function lampPost(): Glowing {
  const g = new THREE.Group();
  const iron = mat('#2d3436', { metal: 0.5, rough: 0.4 });
  part(cyl(0.05, 0.07, 2.4, 8), iron, 0, 1.2, 0, g);
  part(box(0.04, 0.04, 0.45), iron, 0, 2.38, -0.2, g);
  const bulb = uniqueMat('#fff3c4', { emissive: '#ffd166' });
  part(sphere(0.12, 10, 8), bulb, 0, 2.28, -0.4, g);
  part(new THREE.ConeGeometry(0.18, 0.12, 10), iron, 0, 2.4, -0.4, g);
  return { group: g, glow: [bulb] };
}

export function bench(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#b9770e');
  const iron = mat('#2d3436', { metal: 0.5 });
  part(box(1.1, 0.06, 0.32), wood, 0, 0.42, 0, g);
  part(box(1.1, 0.25, 0.05), wood, 0, 0.62, -0.15, g);
  for (const x of [-0.45, 0.45]) part(box(0.05, 0.42, 0.3), iron, x, 0.21, 0, g);
  return g;
}

/** Nhà hàng xóm hai bên cho phố đỡ trống; cửa sổ sáng đèn ban đêm. */
export function neighborBuilding(width: number, height: number, color: string): Glowing {
  const g = new THREE.Group();
  part(box(width, height, 3), mat(color), 0, height / 2, -1.5, g);
  part(box(width + 0.2, 0.15, 3.2), mat('#5d4037'), 0, height + 0.07, -1.5, g);
  const glow = uniqueMat('#a8dcff', { emissive: '#ffd77a' });
  const cols = Math.max(1, Math.floor(width / 1.1));
  const rows = Math.max(1, Math.floor((height - 0.6) / 1.1));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = -width / 2 + (c + 0.5) * (width / cols);
      part(box(0.55, 0.6, 0.03), glow, x, 0.9 + r * 1.1, 0.01, g).castShadow = false;
    }
  }
  return { group: g, glow: [glow] };
}

export function car(color: string): THREE.Group {
  const g = new THREE.Group();
  part(box(1.5, 0.35, 0.72), mat(color, { metal: 0.3, rough: 0.4 }), 0, 0.33, 0, g);
  part(box(0.8, 0.3, 0.66), mat('#dfe6e9', { metal: 0.2, rough: 0.2 }), -0.1, 0.65, 0, g);
  const wheel = cyl(0.15, 0.15, 0.1, 12);
  for (const x of [-0.5, 0.5]) {
    for (const z of [-0.36, 0.36]) part(wheel, mat('#1b1b1b'), x, 0.15, z, g).rotation.x = Math.PI / 2;
  }
  for (const z of [-0.24, 0.24]) part(box(0.03, 0.08, 0.14), mat('#fffbe6', { emissive: '#ffeaa7' }), 0.76, 0.38, z, g);
  return g;
}

/** Xe máy kèm người lái (`rider`: gốc của puppet, tự tạo dáng ngồi lái). */
export function scooter(color: string, rider: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  const wheel = cyl(0.14, 0.14, 0.07, 12);
  for (const x of [-0.35, 0.35]) part(wheel, mat('#1b1b1b'), x, 0.14, 0, g).rotation.x = Math.PI / 2;
  part(box(0.7, 0.18, 0.22), mat(color, { metal: 0.3 }), -0.02, 0.32, 0, g);
  part(box(0.06, 0.45, 0.06), mat('#2d3436'), 0.32, 0.45, 0, g).rotation.z = -0.25;
  part(box(0.04, 0.04, 0.4), mat('#2d3436'), 0.37, 0.68, 0, g);
  rider.position.set(-0.1, 0.12, 0);
  rider.rotation.y = Math.PI / 2;
  g.add(rider);
  return g;
}

/** Biển hiệu vẽ bằng canvas (chữ người chơi tự đặt chỉ được vẽ ra ảnh, không chèn vào HTML). */
export function signTexture(text: string, icon: string, color: string): { texture: THREE.CanvasTexture; aspect: number } {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const height = 128;
  const font = `900 64px system-ui, "Segoe UI", sans-serif`;
  const label = `${icon} ${text}`;
  let width = 512;
  if (ctx) {
    ctx.font = font;
    width = Math.max(320, Math.ceil(ctx.measureText(label).width) + 96);
  }
  canvas.width = width;
  canvas.height = height;
  if (ctx) {
    ctx.fillStyle = '#f6d55c';
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, 28);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(10, 10, width - 20, height - 20, 20);
    ctx.fill();
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, width / 2, height / 2 + 4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: width / height };
}

/** Chữ nhỏ vẽ bằng canvas (biển "MỞ CỬA", thảm "WELCOME"). */
export function textTexture(text: string, fg: string, bg: string, width = 256, height = 96): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = fg;
    ctx.font = `900 ${Math.floor(height * 0.5)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, height / 2 + 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Cầu thang ngoài lên tầng 2. Gốc ở mép sau chiếu nghỉ (trên cùng); chiếu nghỉ trải về +Z
 * một ô, các bậc đi xuống dần về phía -Z. `height`: độ cao sàn tầng 2.
 */
export function stairs(height: number, wallMat: THREE.Material, trim: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const width = 0.66;
  const rise = 0.225;
  const run = 0.32;
  const count = Math.ceil(height / rise);
  const landing = part(box(width, 0.12, 1), wallMat, 0, height - 0.06, 0.5, g);
  landing.receiveShadow = true;
  part(box(width, height - 0.12, 0.12), wallMat, 0, (height - 0.12) / 2, 0.94, g);
  for (let i = 1; i <= count; i++) {
    const top = Math.max(rise, height - i * rise);
    // Bậc đặc từ mặt đất lên (nhìn như khối cầu thang xây).
    part(box(width, top, run), wallMat, 0, top / 2, -(i - 0.5) * run, g);
    part(box(width + 0.02, 0.03, run + 0.01), trim, 0, top + 0.015, -(i - 0.5) * run, g);
  }
  // Tay vịn phía ngoài, chạy chéo theo bậc.
  const length = Math.hypot(count * run, height);
  const rail = part(box(0.04, 0.05, length), trim, -width / 2 - 0.02, height / 2 + 0.85, -(count * run) / 2, g);
  rail.rotation.x = -Math.atan2(height, count * run);
  for (const [z, y] of [
    [0, height],
    [-count * run, 0],
  ] as const) {
    part(box(0.05, 0.9, 0.05), trim, -width / 2 - 0.02, y + 0.45, z, g);
  }
  part(box(0.04, 0.05, 1), trim, -width / 2 - 0.02, height + 0.85, 0.5, g);
  return g;
}
