import * as THREE from 'three';
import type { StaffRole } from '../../game/data';
import { hashId } from './models';

/**
 * Nhân vật kiểu chibi tô hoạt hình (toon + viền đen): đầu to, thân tròn, có nét mặt.
 * Mọi bộ phận cử động đều có tên để `CharacterRig` (animator.ts) tìm một lần rồi tạo dáng.
 * Gốc ở giữa hai bàn chân; mặt nhìn về +Z.
 */

/**
 * `man`/`woman`: khách người lớn biết giới tính (cặp đôi khách sạn, spa).
 * `masseur`: kỹ thuật viên spa nam (kỹ thuật viên nữ dùng chung dáng `receptionist`).
 */
export type CharacterKind = StaffRole | 'customer' | 'receptionist' | 'man' | 'woman' | 'masseur';
export type Age = 'kid' | 'adult' | 'elder';

export interface CharacterTraits {
  readonly kind: CharacterKind;
  readonly age: Age;
  /** Nhịp bước: >1 đi nhanh/nhún nhảy, <1 đi chậm rãi. */
  readonly cadence: number;
  /** Lệch pha riêng để các nhân vật không cử động đồng loạt. */
  readonly phase: number;
}

// ------------------------------------------------------------------ Vật liệu toon

let toonRamp: THREE.DataTexture | null = null;

/** Dải sáng 3 bậc cho MeshToonMaterial: vùng sáng, trung gian, bóng. */
function ramp(): THREE.DataTexture {
  if (!toonRamp) {
    const data = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
    toonRamp = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
    toonRamp.minFilter = THREE.NearestFilter;
    toonRamp.magFilter = THREE.NearestFilter;
    toonRamp.needsUpdate = true;
  }
  return toonRamp;
}

const toonCache = new Map<string, THREE.MeshToonMaterial>();

/** Material toon dùng chung theo màu. */
export function toon(color: string): THREE.MeshToonMaterial {
  let material = toonCache.get(color);
  if (!material) {
    material = new THREE.MeshToonMaterial({ color, gradientMap: ramp() });
    toonCache.set(color, material);
  }
  return material;
}

const OUTLINE = new THREE.MeshBasicMaterial({ color: '#2b1d14', side: THREE.BackSide });
const DARK = new THREE.MeshBasicMaterial({ color: '#2b1d14' });
const WHITE = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const MOUTH = new THREE.MeshBasicMaterial({ color: '#8e2b2b' });
const LIPSTICK = new THREE.MeshBasicMaterial({ color: '#e3173e' });
const DRESS = '#c0102f';
export const BLUSH_PINK = new THREE.MeshBasicMaterial({ color: '#ff8fa3', transparent: true, opacity: 0.75 });
export const BLUSH_ANGRY = new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.85 });

// ------------------------------------------------------------------ Hình khối dùng chung

const geoCache = new Map<string, THREE.BufferGeometry>();
function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g as T;
}
const capsule = (r: number, len: number) => geo(`cap:${r}:${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 10));
const ball = (r: number, w = 16, h = 12) => geo(`ball:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
const halfBall = (r: number) => geo(`half:${r}`, () => new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2));
const box = (w: number, h: number, d: number) => geo(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt: number, rb: number, h: number, seg = 14) => geo(`cyl:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const cone = (r: number, h: number) => geo(`cone:${r}:${h}`, () => new THREE.ConeGeometry(r, h, 8));
const smile = geo('smile', () => new THREE.TorusGeometry(0.045, 0.012, 6, 14, Math.PI));
const ring = geo('glasses', () => new THREE.TorusGeometry(0.045, 0.008, 6, 16));

function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  parent: THREE.Object3D,
  x = 0,
  y = 0,
  z = 0,
  name?: string,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = material !== DARK && material !== WHITE && material !== MOUTH;
  if (name) m.name = name;
  parent.add(m);
  return m;
}

/** Viền đen kiểu hoạt hình (vỏ lật mặt hơi to hơn). Chỉ dùng cho đầu và thân cho nhẹ máy. */
function outline(geometry: THREE.BufferGeometry, parent: THREE.Object3D, x: number, y: number, z: number, scale = 1.07): THREE.Mesh {
  const o = new THREE.Mesh(geometry, OUTLINE);
  o.position.set(x, y, z);
  o.scale.setScalar(scale);
  parent.add(o);
  return o;
}

// ------------------------------------------------------------------ Bảng màu

const SKIN = ['#f9d5b5', '#e8b48a', '#c98e5f', '#ffe0c4', '#8d5a3a'] as const;
const HAIR = ['#2d1b0e', '#5a3825', '#1b1b1b', '#a0522d', '#e0b060', '#c0392b'] as const;
const ELDER_HAIR = ['#dcdde1', '#b2bec3', '#f5f6fa'] as const;
const SHIRTS = ['#ff7675', '#74b9ff', '#55efc4', '#ffeaa7', '#a29bfe', '#fd79a8', '#fab1a0', '#81ecec', '#e17055'] as const;
const PANTS = ['#2d3436', '#34495e', '#6d4c41', '#1e3799', '#636e72'] as const;
const pick = <T>(list: readonly T[], seed: number): T => list[seed % list.length] as T;

type HairStyle = 'short' | 'spiky' | 'bun' | 'long' | 'pigtails' | 'bald';
const HAIR_STYLES: readonly HairStyle[] = ['short', 'spiky', 'bun', 'long', 'pigtails', 'short'];

function traitsFor(kind: CharacterKind, seed: number): CharacterTraits {
  let age: Age = 'adult';
  if (kind === 'customer') {
    const roll = seed % 10;
    age = roll < 2 ? 'kid' : roll < 4 ? 'elder' : 'adult';
  }
  const cadence = age === 'kid' ? 1.25 : age === 'elder' ? 0.75 : 0.95 + ((seed >>> 9) % 20) / 100;
  return { kind, age, cadence, phase: ((seed >>> 4) % 628) / 100 };
}

// ------------------------------------------------------------------ Dựng nhân vật

const HIP_Y = 0.28;
const SHOULDER_Y = 0.55;
const NECK_Y = 0.62;
const HEAD_R = 0.2;

function addHair(head: THREE.Object3D, style: HairStyle, color: THREE.Material): void {
  if (style === 'bald') {
    for (const x of [-1, 1]) mesh(ball(0.06, 8, 6), color, head, x * 0.17, 0.17, -0.04);
    return;
  }
  const cap = mesh(halfBall(HEAD_R * 1.06), color, head, 0, 0.2, -0.015);
  cap.scale.set(1, 0.95, 1.02);
  // Mái tóc trước trán.
  mesh(box(0.3, 0.07, 0.06), color, head, 0, 0.33, 0.14).rotation.x = -0.35;
  switch (style) {
    case 'spiky':
      for (let i = 0; i < 5; i++) {
        const spike = mesh(cone(0.05, 0.13), color, head, -0.12 + i * 0.06, 0.39, -0.02);
        spike.rotation.z = (i - 2) * -0.25;
      }
      break;
    case 'bun':
      mesh(ball(0.08, 10, 8), color, head, 0, 0.42, -0.1);
      break;
    case 'long':
      mesh(box(0.38, 0.32, 0.1), color, head, 0, 0.08, -0.15);
      break;
    case 'pigtails':
      for (const x of [-1, 1]) mesh(capsule(0.05, 0.1), color, head, x * 0.22, 0.12, -0.05).rotation.z = x * 0.5;
      break;
    case 'short':
      break;
  }
}

/**
 * Nhân vật chibi. Phần cử động: `body` (nhún/nghiêng), `torso` (thở), `leg-l/r`, `arm-l/r`,
 * `head`, `eye-l/r` (chớp), `brow-l/r`, `mouth-smile/open/flat`, `blush-l/r`;
 * đồ theo nghề: `tray` (phục vụ), `broom` (vệ sinh), `pan`/`pan-food` (đầu bếp), `cane` (cụ già).
 */
export function characterModel(kind: CharacterKind, id: string): THREE.Group {
  const seed = hashId(id);
  const traits = traitsFor(kind, seed);
  const g = new THREE.Group();
  g.userData.traits = traits;

  const skin = toon(pick(SKIN, seed));
  const hair = toon(traits.age === 'elder' ? pick(ELDER_HAIR, seed >>> 3) : pick(HAIR, seed >>> 3));
  const lady = kind === 'receptionist';
  const shirtColor =
    kind === 'chef'
      ? '#ffffff'
      : kind === 'waiter'
        ? '#ffffff'
        : kind === 'janitor'
          ? '#26a65b'
          : kind === 'masseur'
            ? '#1abc9c'
            : lady
              ? DRESS
              : pick(SHIRTS, seed >>> 5);
  const shirt = toon(shirtColor);
  // Lễ tân mặc váy ngắn: chân để trần (màu da), váy dựng riêng ở hông.
  const pants = lady
    ? skin
    : toon(kind === 'chef' ? '#57606f' : kind === 'waiter' ? '#2d3436' : kind === 'janitor' ? '#1e8449' : pick(PANTS, seed >>> 7));
  const shoes = toon(kind === 'customer' || kind === 'man' || kind === 'woman' ? pick(['#2d3436', '#e17055', '#ffffff', '#6d4c41'], seed >>> 11) : lady ? '#e3173e' : '#2d3436');

  const body = new THREE.Group();
  body.name = 'body';
  g.add(body);

  // Chân: trục xoay ở hông.
  for (const [name, x] of [
    ['leg-l', -0.075],
    ['leg-r', 0.075],
  ] as const) {
    const leg = new THREE.Group();
    leg.name = name;
    leg.position.set(x, HIP_Y, 0);
    mesh(capsule(0.055, 0.14), pants, leg, 0, -0.12, 0);
    const shoe = mesh(ball(0.07, 10, 8), shoes, leg, 0, -0.245, 0.03);
    shoe.scale.set(1, 0.6, 1.35);
    // Giày cao gót: gót nhọn phía sau.
    if (lady) mesh(cyl(0.012, 0.008, 0.06, 6), shoes, leg, 0, -0.26, -0.04);
    body.add(leg);
  }
  if (lady) {
    // Váy bút chì ôm hông, dài tới giữa đùi.
    const skirt = mesh(cyl(0.16, 0.13, 0.14, 16), shirt, body, 0, HIP_Y + 0.02, 0);
    skirt.scale.set(1, 1, 0.82);
  }

  // Thân tròn.
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.43, 0);
  const torsoGeo = capsule(0.15, 0.1);
  mesh(torsoGeo, shirt, torso, 0, 0, 0).scale.set(1, 1, 0.82);
  outline(torsoGeo, torso, 0, 0, 0).scale.set(1.06, 1.05, 0.88);
  if (kind === 'waiter') {
    // Gi-lê đen + nơ đỏ.
    mesh(capsule(0.152, 0.08), toon('#2d3436'), torso, 0, -0.02, -0.005).scale.set(1, 1, 0.8);
    mesh(box(0.08, 0.2, 0.02), toon('#ffffff'), torso, 0, 0.0, 0.125);
    mesh(box(0.09, 0.04, 0.03), toon('#e84118'), torso, 0, 0.12, 0.13);
  } else if (kind === 'chef') {
    mesh(box(0.2, 0.18, 0.02), toon('#dfe6e9'), torso, 0, -0.05, 0.125);
    mesh(capsule(0.03, 0.12), toon('#e84118'), torso, 0, 0.14, 0.1).rotation.z = Math.PI / 2;
  } else if (kind === 'janitor') {
    mesh(box(0.16, 0.14, 0.02), toon('#f9ca24'), torso, 0, -0.04, 0.125);
  } else if (lady) {
    // Thắt eo bằng đai vàng + cổ áo chữ V màu da.
    mesh(cyl(0.155, 0.155, 0.03, 16), toon('#f5c542'), torso, 0, -0.06, 0).scale.set(1, 1, 0.84);
    const neckline = mesh(cone(0.05, 0.1), skin, torso, 0, 0.1, 0.118);
    neckline.rotation.x = Math.PI;
    neckline.scale.set(1, 1, 0.2);
  } else if ((seed >>> 13) % 3 === 0) {
    // Túi đeo chéo.
    mesh(box(0.1, 0.1, 0.05), toon(pick(['#6d4c41', '#e84393', '#0984e3'], seed >>> 15)), torso, 0.16, -0.08, 0.05);
    mesh(box(0.02, 0.36, 0.02), toon('#4b3621'), torso, 0.02, 0.02, 0.12).rotation.z = 0.7;
  }
  body.add(torso);

  // Tay: trục xoay ở vai.
  for (const [name, x] of [
    ['arm-l', -0.19],
    ['arm-r', 0.19],
  ] as const) {
    const arm = new THREE.Group();
    arm.name = name;
    arm.position.set(x, SHOULDER_Y, 0);
    mesh(capsule(0.042, 0.13), shirt, arm, 0, -0.1, 0);
    mesh(ball(0.052, 10, 8), skin, arm, 0, -0.21, 0, `${name}-hand`);
    body.add(arm);
  }

  // Đầu to: trục xoay ở cổ.
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, NECK_Y, 0);
  const headGeo = ball(HEAD_R, 18, 14);
  mesh(headGeo, skin, head, 0, 0.2, 0);
  outline(headGeo, head, 0, 0.2, 0, 1.06);
  for (const x of [-1, 1]) mesh(ball(0.045, 8, 6), skin, head, x * 0.2, 0.19, 0);

  // Mắt (chớp bằng cách co trục Y) + chấm sáng.
  for (const [name, x] of [
    ['eye-l', -0.075],
    ['eye-r', 0.075],
  ] as const) {
    const eye = new THREE.Group();
    eye.name = name;
    eye.position.set(x, 0.22, 0.175);
    mesh(ball(0.032, 10, 8), DARK, eye).scale.set(0.85, 1.15, 0.5);
    mesh(ball(0.011, 6, 4), WHITE, eye, 0.01, 0.014, 0.012);
    head.add(eye);
  }
  for (const [name, x] of [
    ['brow-l', -0.075],
    ['brow-r', 0.075],
  ] as const) {
    const brow = mesh(box(0.06, 0.014, 0.01), traits.age === 'elder' ? toon('#dcdde1') : DARK, head, x, 0.29, 0.18, name);
    brow.castShadow = false;
  }
  const mouthSmile = mesh(smile, lady ? LIPSTICK : MOUTH, head, 0, 0.13, 0.19, 'mouth-smile');
  mouthSmile.rotation.z = Math.PI;
  const mouthOpen = mesh(ball(0.04, 10, 8), MOUTH, head, 0, 0.12, 0.185, 'mouth-open');
  mouthOpen.scale.set(1, 0.75, 0.4);
  mouthOpen.visible = false;
  const mouthFlat = mesh(box(0.065, 0.014, 0.01), MOUTH, head, 0, 0.125, 0.192, 'mouth-flat');
  mouthFlat.visible = false;
  for (const [name, x] of [
    ['blush-l', -0.12],
    ['blush-r', 0.12],
  ] as const) {
    const blush = mesh(ball(0.035, 8, 6), BLUSH_PINK, head, x, 0.16, 0.16, name);
    blush.scale.set(1, 0.6, 0.3);
    blush.castShadow = false;
  }

  // Tóc / mũ theo nghề và theo người.
  if (kind === 'chef') {
    mesh(cyl(0.17, 0.16, 0.1), toon('#ffffff'), head, 0, 0.38, 0);
    const puff = mesh(ball(0.2, 14, 10), toon('#ffffff'), head, 0, 0.53, 0);
    puff.scale.set(1, 0.75, 1);
    addHair(head, 'short', hair);
  } else if (kind === 'janitor') {
    addHair(head, 'short', hair);
    mesh(halfBall(HEAD_R * 1.1), toon('#16a085'), head, 0, 0.24, 0);
    mesh(box(0.22, 0.02, 0.14), toon('#16a085'), head, 0, 0.25, 0.2);
  } else if (kind === 'waiter') {
    addHair(head, (seed >>> 17) % 2 ? 'short' : 'bun', hair);
  } else if (kind === 'man' || kind === 'masseur') {
    addHair(head, (seed >>> 17) % 2 ? 'short' : 'spiky', hair);
  } else if (kind === 'woman') {
    addHair(head, pick(['long', 'pigtails', 'bun'] as const, seed >>> 17), hair);
  } else if (lady) {
    // Tóc dài, hoa đỏ cài bên tai, hoa tai vàng, mi cong.
    addHair(head, 'long', hair);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      mesh(ball(0.03, 8, 6), toon('#e3173e'), head, 0.17 + Math.cos(a) * 0.03, 0.33 + Math.sin(a) * 0.03, 0.06);
    }
    mesh(ball(0.016, 6, 4), toon('#ffd32a'), head, 0.17, 0.33, 0.08);
    for (const x of [-1, 1]) {
      mesh(ball(0.016, 6, 4), toon('#f5c542'), head, x * 0.21, 0.12, 0.01);
      const lash = mesh(box(0.03, 0.01, 0.01), DARK, head, x * 0.11, 0.255, 0.18);
      lash.rotation.z = x * -0.5;
    }
  } else {
    const style = traits.age === 'elder' ? (seed % 2 ? 'bald' : 'bun') : pick(HAIR_STYLES, seed >>> 17);
    addHair(head, style, hair);
    const accessory = (seed >>> 19) % 5;
    if (accessory === 0 || traits.age === 'elder') {
      for (const x of [-0.075, 0.075]) mesh(ring, DARK, head, x, 0.22, 0.19);
      mesh(box(0.05, 0.008, 0.008), DARK, head, 0, 0.225, 0.19);
    } else if (accessory === 1 && traits.age !== 'kid') {
      mesh(halfBall(HEAD_R * 1.08), toon(pick(SHIRTS, seed >>> 21)), head, 0, 0.24, 0);
      mesh(box(0.2, 0.02, 0.16), toon(pick(SHIRTS, seed >>> 21)), head, 0, 0.25, 0.2);
    }
  }
  body.add(head);

  // Đồ cầm tay.
  if (kind === 'waiter') {
    const tray = new THREE.Group();
    tray.name = 'tray';
    tray.position.set(0, 0.5, 0.24);
    mesh(cyl(0.15, 0.15, 0.02, 18), toon('#c8d6e5'), tray);
    mesh(cyl(0.08, 0.05, 0.05, 14), toon('#ffffff'), tray, 0, 0.035, 0);
    mesh(cyl(0.07, 0.07, 0.01, 14), toon('#f39c12'), tray, 0, 0.06, 0);
    tray.visible = false;
    body.add(tray);
  } else if (kind === 'janitor') {
    const broom = new THREE.Group();
    broom.name = 'broom';
    broom.position.set(0.25, 0.32, 0.12);
    mesh(cyl(0.014, 0.014, 0.65, 6), toon('#a0522d'), broom, 0, 0.08, 0);
    mesh(box(0.17, 0.1, 0.05), toon('#f4d03f'), broom, 0, -0.27, 0);
    broom.rotation.z = 0.25;
    body.add(broom);
  } else if (kind === 'chef') {
    const armR = body.getObjectByName('arm-r');
    const pan = new THREE.Group();
    pan.name = 'pan';
    pan.position.set(0, -0.22, 0.08);
    mesh(cyl(0.1, 0.08, 0.03, 16), toon('#2d3436'), pan, 0, 0, 0.1);
    mesh(box(0.025, 0.02, 0.12), toon('#6d4c41'), pan, 0, 0, 0);
    const food = mesh(ball(0.04, 8, 6), toon('#f39c12'), pan, 0, 0.03, 0.1, 'pan-food');
    food.scale.set(1.3, 0.6, 1.3);
    pan.visible = false;
    armR?.add(pan);
  } else if (traits.age === 'elder') {
    const cane = new THREE.Group();
    cane.name = 'cane';
    cane.position.set(0.22, 0.3, 0.1);
    mesh(cyl(0.015, 0.015, 0.55, 6), toon('#6d4c41'), cane, 0, -0.02, 0);
    mesh(capsule(0.015, 0.06), toon('#6d4c41'), cane, -0.03, 0.27, 0).rotation.z = Math.PI / 2;
    body.add(cane);
  }

  // Trẻ em nhỏ hơn; người lớn cao thấp khác nhau một chút.
  const height = traits.age === 'kid' ? 0.74 : traits.age === 'elder' ? 0.94 : 0.95 + ((seed >>> 23) % 10) / 100;
  g.scale.setScalar(height);
  g.userData.height = height;
  return g;
}
