import * as THREE from 'three';
import type { SpaTier } from '../../game/state';
import { mat } from './models';

/**
 * Mô hình 3D nội thất spa. Gốc ở mặt sàn; đơn vị 1 = một ô.
 * Đầu giường massage quay về phía -Z (vách sau phòng).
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

/** Mặt giường massage cao bao nhiêu (để đặt khách nằm lên). */
export const TABLE_TOP = 0.4;
/** Chiều dài giường massage (theo Z). */
export const TABLE_LENGTH = 0.92;
/** Mặt nước bồn sục. */
export const WATER_TOP = 0.36;

interface TableStyle {
  readonly wood: string;
  readonly pad: string;
  readonly towel: string;
}

const TABLE_STYLES: Readonly<Record<SpaTier, TableStyle>> = {
  massage: { wood: '#d9b382', pad: '#f5efe6', towel: '#9ad0c2' },
  stone: { wood: '#5c3d2e', pad: '#3e2c23', towel: '#e8c39e' },
  jacuzzi: { wood: '#7b2d3a', pad: '#fbe3ea', towel: '#e84393' },
};

/** Giường massage một người. `messy` = vừa xong lượt: khăn nhàu cần thay. */
export function massageTable(tier: SpaTier, messy: boolean): THREE.Group {
  const style = TABLE_STYLES[tier];
  const g = new THREE.Group();
  const wood = mat(style.wood);
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    part(box(0.05, TABLE_TOP - 0.08, 0.05), wood, x * 0.2, (TABLE_TOP - 0.08) / 2, z * 0.38, g);
  }
  part(box(0.5, 0.04, 0.84), wood, 0, 0.12, 0, g);
  part(box(0.54, 0.09, TABLE_LENGTH), mat(style.pad), 0, TABLE_TOP - 0.045, 0, g);
  // Gối tựa mặt có lỗ (vòng xuyến) ở đầu giường.
  const ring = part(new THREE.TorusGeometry(0.09, 0.035, 8, 16), mat(style.pad), 0, TABLE_TOP + 0.02, -TABLE_LENGTH / 2 + 0.1, g);
  ring.rotation.x = Math.PI / 2;
  const towel = part(box(0.5, 0.025, 0.38), mat(style.towel), 0, TABLE_TOP + 0.012, 0.2, g);
  if (messy) {
    towel.rotation.set(0.1, 0.45, 0.06);
    towel.scale.set(0.85, 2.4, 0.9);
    towel.position.x += 0.06;
  } else {
    // Khăn cuộn sẵn ở cuối giường.
    const roll = part(new THREE.CylinderGeometry(0.05, 0.05, 0.36, 10), mat('#ffffff'), 0, TABLE_TOP + 0.05, TABLE_LENGTH / 2 - 0.08, g);
    roll.rotation.z = Math.PI / 2;
  }
  return g;
}

/** Khăn lớn trùm hai người trên giường massage (hai u phồng), gốc ở mặt giường. */
export function towelHeap(): THREE.Group {
  const g = new THREE.Group();
  const cloth = mat('#fdfdfd');
  part(box(0.56, 0.05, TABLE_LENGTH * 0.8), cloth, 0, 0.025, 0.04, g);
  for (const [x, z] of [
    [-0.08, -0.05],
    [0.09, 0.08],
  ] as const) {
    const hump = part(new THREE.SphereGeometry(0.16, 12, 8), cloth, x, 0.08, z, g);
    hump.scale.set(1, 0.75, 1.9);
  }
  return g;
}

/** Hàng đá nóng đặt dọc lưng khách (hạng đá nóng, lúc đang massage). Gốc ở mặt lưng. */
export function hotStones(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat('#2d3436', { rough: 0.35 });
  for (let i = 0; i < 4; i++) {
    const s = part(new THREE.SphereGeometry(0.045, 10, 6), stone, 0, 0, -0.16 + i * 0.1, g);
    s.scale.set(1.2, 0.5, 1);
  }
  return g;
}

/** Bán kính (theo chiều sâu Z) của bồn sục. */
export const TUB_RADIUS = 0.42;

/**
 * Bồn sục đôi hình bầu dục: rộng `stretch` lần theo X (phòng tắm dùng bồn rộng gần hai ô).
 * Viền gỗ (VIP viền vàng, nước rắc cánh hoa hồng), mặt nước xanh. Trả về nhóm bọt để làm sủi.
 */
export function jacuzzi(messy: boolean, vip: boolean, stretch = 1): { group: THREE.Group; bubbles: THREE.Group; water: THREE.Mesh } {
  const g = new THREE.Group();
  const r = TUB_RADIUS;
  const basin = new THREE.Group();
  basin.scale.x = stretch;
  g.add(basin);
  part(new THREE.CylinderGeometry(r, r - 0.03, 0.42, 28, 1, true), mat('#f5f6fa', { rough: 0.3 }), 0, 0.21, 0, basin);
  const rim = part(new THREE.TorusGeometry(r, 0.05, 8, 32), vip ? mat('#d4af37', { metal: 0.6, rough: 0.35 }) : mat('#8b5a2b'), 0, 0.42, 0, basin);
  rim.rotation.x = Math.PI / 2;
  part(new THREE.CylinderGeometry(r - 0.02, r - 0.02, 0.04, 28), mat('#dff9fb'), 0, 0.02, 0, basin);
  const water = part(new THREE.CylinderGeometry(r - 0.01, r - 0.01, 0.02, 28), mat(messy ? '#b6d7c9' : '#48dbfb', { opacity: 0.7, rough: 0.1 }), 0, WATER_TOP, 0, basin);
  water.castShadow = false;
  if (vip && !messy) {
    // Cánh hoa hồng nổi trên mặt nước.
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const d = 0.1 + (i % 3) * 0.1;
      const petal = part(new THREE.SphereGeometry(0.03, 6, 4), mat('#e3173e'), Math.cos(a) * d * stretch, WATER_TOP + 0.015, Math.sin(a) * d, g);
      petal.scale.set(1.2, 0.25, 0.8);
      petal.castShadow = false;
    }
  }
  // Bong bóng sủi (chỉ hiện khi đang có khách, xem spa.ts).
  const bubbles = new THREE.Group();
  const foam = mat('#ffffff', { opacity: 0.85 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const b = part(new THREE.SphereGeometry(0.025 + (i % 3) * 0.008, 8, 6), foam, Math.cos(a) * r * 0.78 * stretch, WATER_TOP + 0.02, Math.sin(a) * r * 0.75, bubbles);
    b.castShadow = false;
  }
  bubbles.visible = false;
  g.add(bubbles);
  if (messy) {
    const towel = part(box(0.24, 0.03, 0.16), mat('#ffffff'), r * 0.7 * stretch, 0.47, -r * 0.5, g);
    towel.rotation.y = 0.6;
  }
  return { group: g, bubbles, water };
}

/** Giọt nước bắn tung toé quanh chỗ cặp đôi (spa.ts cho bay lên rơi xuống theo vòng). */
export function splashDrops(count = 12): THREE.Group {
  const g = new THREE.Group();
  const drop = mat('#c7ecff', { opacity: 0.85 });
  for (let i = 0; i < count; i++) {
    const d = part(new THREE.SphereGeometry(0.018 + (i % 3) * 0.006, 6, 4), drop, 0, 0, 0, g);
    d.castShadow = false;
  }
  return g;
}

/** Hơi nước bốc lên từ bồn (vài cụm mây trắng mờ). */
export function steamPuffs(count = 5): THREE.Group {
  const g = new THREE.Group();
  const puff = mat('#ffffff', { opacity: 0.35 });
  for (let i = 0; i < count; i++) {
    const p = part(new THREE.SphereGeometry(0.09, 8, 6), puff, 0, 0, 0, g);
    p.castShadow = false;
    p.receiveShadow = false;
  }
  return g;
}

/** Vách ngăn kiểu shoji giữa hai giường massage (chạy dọc theo Z), dài `length`. */
export function privacyScreen(length: number): THREE.Group {
  const g = new THREE.Group();
  const height = 0.85;
  const frame = mat('#6d4c41');
  const paper = mat('#fbf4e4', { opacity: 0.92 });
  const panels = 3;
  const w = length / panels;
  for (let i = 0; i < panels; i++) {
    const z = -length / 2 + w * (i + 0.5);
    // Gấp khúc nhẹ như bình phong.
    const panel = new THREE.Group();
    panel.position.set(i % 2 ? 0.02 : -0.02, 0, z);
    panel.rotation.y = i % 2 ? 0.12 : -0.12;
    part(box(0.02, height - 0.06, w - 0.03), paper, 0, height / 2, 0, panel).castShadow = false;
    for (const dz of [-1, 1]) part(box(0.035, height, 0.03), frame, 0, height / 2, (dz * (w - 0.03)) / 2, panel);
    for (const y of [0.04, height * 0.5, height - 0.02]) part(box(0.035, 0.025, w - 0.03), frame, 0, y, 0, panel);
    g.add(panel);
  }
  return g;
}

/** Góc tắm vòi sen: khay đá, vách kính, vòi sen đầu tròn. */
export function shower(): THREE.Group {
  const g = new THREE.Group();
  part(box(0.5, 0.04, 0.5), mat('#b2bec3'), 0, 0.02, 0, g);
  part(box(0.02, 1.0, 0.5), mat('#dff9fb', { opacity: 0.35, rough: 0.05 }), -0.25, 0.52, 0, g).castShadow = false;
  const chrome = mat('#dfe6e9', { metal: 0.8, rough: 0.2 });
  part(new THREE.CylinderGeometry(0.015, 0.015, 1.05, 8), chrome, 0.2, 0.53, -0.2, g);
  part(box(0.18, 0.015, 0.015), chrome, 0.12, 1.05, -0.2, g);
  part(new THREE.CylinderGeometry(0.07, 0.05, 0.03, 12), chrome, 0.04, 1.03, -0.2, g);
  return g;
}

/** Cụm nến thơm (lửa dùng `flame` để sáng hơn ban đêm). */
export function candles(flame: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const wax = mat('#fff4e0');
  for (const [x, z, h] of [
    [0, 0, 0.12],
    [0.07, 0.04, 0.08],
    [-0.06, 0.05, 0.1],
  ] as const) {
    part(new THREE.CylinderGeometry(0.03, 0.03, h, 10), wax, x, h / 2, z, g);
    part(new THREE.SphereGeometry(0.015, 6, 4), flame, x, h + 0.02, z, g).castShadow = false;
  }
  return g;
}

/** Kệ khăn sạch cuộn tròn + lọ tinh dầu. */
export function towelShelf(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#c49a6c');
  part(box(0.42, 0.04, 0.24), wood, 0, 0.3, 0, g);
  part(box(0.42, 0.04, 0.24), wood, 0, 0.02, 0, g);
  for (const x of [-0.19, 0.19]) part(box(0.04, 0.32, 0.24), wood, x, 0.16, 0, g);
  const colors = ['#ffffff', '#9ad0c2', '#ffffff'];
  colors.forEach((c, i) => {
    const roll = part(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10), mat(c), -0.11 + i * 0.11, 0.1, 0, g);
    roll.rotation.x = Math.PI / 2;
  });
  part(new THREE.CylinderGeometry(0.03, 0.04, 0.1, 8), mat('#a29bfe', { opacity: 0.85 }), 0.08, 0.37, 0, g);
  part(new THREE.CylinderGeometry(0.025, 0.035, 0.08, 8), mat('#fdcb6e', { opacity: 0.85 }), -0.06, 0.36, 0.02, g);
  return g;
}

/** Bụi tre trong chậu đá. */
export function bambooPot(): THREE.Group {
  const g = new THREE.Group();
  part(new THREE.CylinderGeometry(0.12, 0.14, 0.18, 10), mat('#7f8c8d'), 0, 0.09, 0, g);
  const stalk = mat('#7cb342');
  const leaf = mat('#558b2f');
  for (const [x, z, h] of [
    [-0.04, 0, 0.9],
    [0.04, 0.03, 0.75],
    [0.01, -0.04, 1.05],
  ] as const) {
    part(new THREE.CylinderGeometry(0.015, 0.018, h, 6), stalk, x, 0.18 + h / 2, z, g);
    const tuft = part(new THREE.IcosahedronGeometry(0.09, 0), leaf, x, 0.18 + h, z, g);
    tuft.scale.set(1.4, 0.6, 1.4);
  }
  return g;
}

/** Quầy trà thảo mộc ở sảnh: mặt quầy hướng về +X. */
export function teaCounter(): THREE.Group {
  const g = new THREE.Group();
  part(box(0.3, 0.32, 0.9), mat('#6d4c41'), 0.15, 0.16, 0, g);
  part(box(0.36, 0.04, 0.96), mat('#d7ccc8'), 0.15, 0.34, 0, g);
  // Ấm trà + chén.
  part(new THREE.SphereGeometry(0.07, 12, 8), mat('#5d4037'), 0.15, 0.42, 0.2, g);
  for (const z of [-0.05, -0.2]) part(new THREE.CylinderGeometry(0.03, 0.025, 0.04, 10), mat('#ffffff'), 0.18, 0.38, z, g);
  return g;
}

/** Bể đá cuội nhỏ có nước chảy (trang trí sảnh). */
export function pebbleFountain(): THREE.Group {
  const g = new THREE.Group();
  const basin = part(new THREE.CylinderGeometry(0.28, 0.3, 0.12, 18), mat('#95a5a6'), 0, 0.06, 0, g);
  basin.scale.z = 0.8;
  const water = part(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 18), mat('#74b9ff', { opacity: 0.8 }), 0, 0.11, 0, g);
  water.scale.z = 0.8;
  for (const [x, z] of [
    [-0.1, 0.05],
    [0.08, -0.06],
    [0.02, 0.1],
  ] as const) {
    part(new THREE.SphereGeometry(0.05, 8, 6), mat('#dfe6e9'), x, 0.13, z, g).scale.y = 0.6;
  }
  part(box(0.06, 0.3, 0.06), mat('#636e72'), 0, 0.25, -0.12, g);
  return g;
}
