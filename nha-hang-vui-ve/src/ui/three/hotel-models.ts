import * as THREE from 'three';
import type { RoomTier } from '../../game/state';
import { mat } from './models';

/**
 * Mô hình 3D nội thất khách sạn. Gốc ở mặt sàn; đơn vị 1 = một ô.
 * Đầu giường quay về phía -Z (tường phía sau phòng).
 */

function part(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

interface BedStyle {
  readonly width: number;
  readonly frame: string;
  readonly blanket: string;
  readonly canopy: boolean;
}

const BED_STYLES: Readonly<Record<RoomTier, BedStyle>> = {
  standard: { width: 0.62, frame: '#a47148', blanket: '#74b9ff', canopy: false },
  double: { width: 0.92, frame: '#8b5a2b', blanket: '#55c1a6', canopy: false },
  vip: { width: 0.95, frame: '#5c2a1a', blanket: '#c0392b', canopy: true },
};

/** Mặt nệm cao bao nhiêu (để đặt khách nằm lên). */
export const MATTRESS_TOP = 0.42;
/** Chiều dài giường (theo Z). */
export const BED_LENGTH = 0.95;

/** Giường theo hạng phòng. `messy` = khách vừa trả phòng: chăn nhàu, gối lệch. */
export function bedModel(tier: RoomTier, messy: boolean): THREE.Group {
  const style = BED_STYLES[tier];
  const g = new THREE.Group();
  const frame = mat(style.frame);
  part(box(style.width + 0.06, 0.22, BED_LENGTH), frame, 0, 0.15, 0, g);
  part(box(style.width + 0.08, 0.55, 0.06), frame, 0, 0.32, -BED_LENGTH / 2, g);
  part(box(style.width, 0.12, BED_LENGTH - 0.08), mat('#fdfdfd'), 0, 0.32, 0.02, g);
  const blanket = part(box(style.width + 0.02, 0.05, BED_LENGTH * 0.6), mat(style.blanket), 0, MATTRESS_TOP - 0.02, 0.17, g);
  const pillows = style.width > 0.8 ? [-0.22, 0.22] : [0];
  for (const x of pillows) {
    const pillow = part(box(0.3, 0.07, 0.17), mat('#ffffff'), x, MATTRESS_TOP + 0.01, -BED_LENGTH / 2 + 0.16, g);
    if (messy) {
      pillow.rotation.y = 0.5;
      pillow.position.x += 0.08;
    }
  }
  if (messy) {
    // Chăn nhàu, lệch một bên.
    blanket.rotation.set(0.12, 0.35, 0.08);
    blanket.scale.set(0.9, 2.2, 0.85);
  }
  if (style.canopy) {
    const gold = mat('#d4af37', { metal: 0.6, rough: 0.35 });
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      part(box(0.04, 1.3, 0.04), gold, (x * (style.width + 0.04)) / 2, 0.65, (z * BED_LENGTH) / 2, g);
    }
    const drape = mat('#f8e5c0', { opacity: 0.85 });
    part(box(style.width + 0.1, 0.04, BED_LENGTH + 0.04), drape, 0, 1.3, 0, g).castShadow = false;
  }
  return g;
}

/** Chăn trùm kín hai người nằm cạnh nhau (hai u phồng + đầu chăn), gốc ở mặt nệm. */
export function coupleDuvet(tier: RoomTier): THREE.Group {
  const style = BED_STYLES[tier];
  const g = new THREE.Group();
  const cloth = mat(tier === 'vip' ? '#e84393' : '#fd79a8');
  const half = Math.min(0.2, style.width / 4);
  part(box(style.width + 0.04, 0.06, BED_LENGTH * 0.72), cloth, 0, 0.03, 0.05, g);
  for (const x of style.width > 0.8 ? [-half, half] : [-0.08, 0.08]) {
    const hump = part(new THREE.SphereGeometry(0.17, 12, 8), cloth, x, 0.08, 0.02, g);
    hump.scale.set(1, 0.7, 2);
  }
  return g;
}

/** Tủ đầu giường + đèn ngủ (chụp đèn dùng `shade` để sáng ban đêm). */
export function nightstand(shade: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  part(box(0.26, 0.32, 0.26), mat('#8b5a2b'), 0, 0.16, 0, g);
  part(new THREE.CylinderGeometry(0.02, 0.03, 0.14, 8), mat('#2d3436'), 0, 0.39, 0, g);
  part(new THREE.CylinderGeometry(0.06, 0.1, 0.12, 10), shade, 0, 0.5, 0, g).castShadow = false;
  return g;
}

export function wardrobe(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#b07d4f');
  part(box(0.5, 1.15, 0.32), wood, 0, 0.575, 0, g);
  part(box(0.01, 1.05, 0.3), mat('#7a5230'), 0, 0.6, 0.165, g);
  for (const x of [-0.04, 0.04]) part(box(0.02, 0.12, 0.02), mat('#d4af37', { metal: 0.6 }), x, 0.62, 0.17, g);
  return g;
}

export function rug(color: string, w: number, d: number): THREE.Mesh {
  const m = new THREE.Mesh(box(w, 0.012, d), mat(color));
  m.position.y = 0.007;
  m.receiveShadow = true;
  return m;
}

export function tvStand(): THREE.Group {
  const g = new THREE.Group();
  part(box(0.5, 0.28, 0.22), mat('#3d2a1e'), 0, 0.14, 0, g);
  part(box(0.5, 0.3, 0.03), mat('#1b1b1f', { rough: 0.2 }), 0, 0.46, 0, g);
  return g;
}

export function pottedPlant(): THREE.Group {
  const g = new THREE.Group();
  part(new THREE.CylinderGeometry(0.11, 0.08, 0.2, 10), mat('#c0603a'), 0, 0.1, 0, g);
  part(new THREE.IcosahedronGeometry(0.16, 0), mat('#2ecc71'), 0, 0.33, 0, g);
  part(new THREE.IcosahedronGeometry(0.11, 0), mat('#27ae60'), 0.06, 0.45, 0.02, g);
  return g;
}

/** Giỏ khăn bẩn chờ dọn. */
export function laundryPile(): THREE.Group {
  const g = new THREE.Group();
  part(new THREE.CylinderGeometry(0.13, 0.1, 0.18, 10), mat('#c8a165'), 0, 0.09, 0, g);
  for (const [x, c] of [
    [-0.04, '#ffffff'],
    [0.05, '#dfe6e9'],
  ] as const) {
    part(new THREE.IcosahedronGeometry(0.07, 0), mat(c), x, 0.2, 0, g);
  }
  return g;
}

/** Cao mặt quầy lễ tân: thấp hơn ngực nhân vật (cao ~0.78) để thấy rõ mặt lễ tân. */
const DESK_TOP = 0.18;

/** Quầy lễ tân: mặt quầy hướng về +X (khách đứng bên phải quầy). */
export function receptionDesk(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#7a4a22');
  const body = DESK_TOP - 0.025;
  part(box(0.28, body, 0.92), wood, 0.2, body / 2, 0, g);
  part(box(0.36, 0.05, 0.98), mat('#e8dcc8'), 0.2, DESK_TOP, 0, g);
  part(box(0.02, body * 0.65, 0.8), mat('#d4af37', { metal: 0.5, rough: 0.4 }), 0.345, body / 2, 0, g);
  // Chuông gọi lễ tân + sổ khách.
  part(new THREE.SphereGeometry(0.045, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#d4af37', { metal: 0.8, rough: 0.25 }), 0.22, DESK_TOP + 0.025, 0.25, g);
  part(box(0.16, 0.02, 0.22), mat('#c0392b'), 0.2, DESK_TOP + 0.035, -0.15, g);
  return g;
}

export function sofa(color: string): THREE.Group {
  const g = new THREE.Group();
  const fabric = mat(color);
  part(box(0.7, 0.22, 0.4), fabric, 0, 0.2, 0, g);
  part(box(0.7, 0.35, 0.1), fabric, 0, 0.38, -0.17, g);
  for (const x of [-0.33, 0.33]) part(box(0.08, 0.3, 0.4), fabric, x, 0.28, 0, g);
  return g;
}
