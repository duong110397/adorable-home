import * as THREE from 'three';
import { getExteriorDef, isExteriorId, isValidSlot, zoneOf, type ExteriorZone } from '../../game/exterior';
import type { GridSize } from '../../game/grid';
import { clampSignX, type Sign, type SignColor } from '../../game/sign';
import type { GameState } from '../../game/state';
import type { UiState } from '../render';
import {
  bench,
  car,
  exteriorItemModel,
  lampPost,
  neighborBuilding,
  scooter,
  signTexture,
  stairs,
  streetTree,
  textTexture,
  type Glowing,
} from './exterior-models';
import type { Mood, RigAction } from './animator';
import { glowMaterial, lightPool } from './glow';
import { removeWithLabels } from './label';
import { FLOOR2_Y } from './hotel';
import { FLOOR3_Y } from './spa';
import { mat, uniqueMat } from './models';
import { createPuppet, type Puppet } from './puppet';

/**
 * Ngoại thất 3D, dựng ngay trước nội thất trong cùng một cảnh:
 * mặt tiền ở z = h/2, vỉa hè rồi lòng đường về phía +Z. Mỗi cột sàn ứng với một ô tường
 * và một ô vỉa hè (cột 0 trên vỉa hè là lối vào cửa).
 */

/** Chiều cao mặt tiền: nhà 1 tầng, khi đã xây tầng 2 khách sạn, và khi có thêm tầng 3 spa. */
const ONE_STORY_HEIGHT = 3.6;
const TWO_STORY_HEIGHT = 6.6;
const THREE_STORY_HEIGHT = FLOOR3_Y + 3.45;
/** Biển tên tầng nằm sát trần tầng đó. */
const FLOOR_SIGN_RISE = 2.7;
/** Hàng cửa sổ tầng trên, phía trên dải treo đồ trang trí. */
const UPPER_WINDOW_Y = 3.08;
const WALL_SLOT_Y = 2.2;
const SIDEWALK_DEPTH = 1.7;
const SIDEWALK_TOP = 0.12;
const ROAD_DEPTH = 3.4;
const DROP_MS = 380;
const MAX_WALKERS = 6;
const MAX_VEHICLES = 4;
const CAR_COLORS = ['#e63946', '#457b9d', '#f4a261', '#2a9d8f', '#8338ec', '#ffffff', '#264653'] as const;

const SIGN_HEX: Readonly<Record<SignColor, string>> = {
  red: '#c0392b',
  green: '#1e8449',
  blue: '#1f5fa8',
  purple: '#6c3483',
  orange: '#d35400',
  black: '#2d3436',
};

export interface SlotRef {
  readonly zone: ExteriorZone;
  readonly slot: number;
}

interface ExtEntry {
  readonly defId: string;
  readonly root: THREE.Group;
  readonly model: Glowing;
  slot: SlotRef;
  dropAt: number;
}

interface Mover {
  readonly root: THREE.Object3D;
  readonly speed: number;
  readonly endX: number;
  /** Người đi bộ, hoặc người lái xe máy; ô tô thì không có. */
  readonly puppet: Puppet | null;
  readonly pose: RigAction;
  readonly mood: Mood;
}

const random = (min: number, max: number): number => min + Math.random() * (max - min);
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] ?? (list[0] as T);

export class Exterior3D {
  readonly group = new THREE.Group();
  /** Mặt tiền + mái: ẩn khi xem nội thất để nhìn được vào trong. */
  private readonly shell = new THREE.Group();
  private readonly street = new THREE.Group();
  /** Nhà hàng xóm: chỉ hiện khi xem ngoại thất (xem nội thất thì che mất tường bên). */
  private readonly neighbors = new THREE.Group();
  private readonly slotsLayer = new THREE.Group();
  private readonly itemsLayer = new THREE.Group();
  private readonly walkers = new THREE.Group();
  private readonly vehicles = new THREE.Group();
  private readonly signMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly glow: THREE.MeshStandardMaterial[] = [];
  private readonly windowGlass: THREE.MeshStandardMaterial[] = [];
  private readonly streetLights: THREE.PointLight[] = [];
  /** Ánh đèn hắt từ cửa sổ/cửa ra vỉa hè, và vũng sáng dưới cột đèn (vệt sáng giả). */
  private readonly windowSpill = glowMaterial('#ffc46b');
  private readonly lampPool = glowMaterial('#ffd27a');
  private readonly catPool = glowMaterial('#ffcc33');
  /** Dải đèn dưới mái hiên. */
  private readonly awningStrip = uniqueMat('#fff3c4', { emissive: '#ffd27a' });
  /** Đèn hắt sáng mặt tiền + biển hiệu ban đêm. */
  private readonly facadeLight = new THREE.PointLight('#ffcf8a', 0, 9, 1.2);

  private size: GridSize | null = null;
  private hasHotel = false;
  private hasSpa = false;
  private height = ONE_STORY_HEIGHT;
  /** Biển "Khách sạn" trên mặt tiền tầng 2 (tự phát sáng ban đêm). */
  private readonly hotelSign = new THREE.MeshStandardMaterial({ transparent: true, emissive: '#ffffff', emissiveIntensity: 0 });
  /** Biển "Spa" trên mặt tiền tầng 3. */
  private readonly spaSign = new THREE.MeshStandardMaterial({ transparent: true, emissive: '#ffffff', emissiveIntensity: 0 });
  private signKey = '';
  private signX = 50;
  private signPreviewX: number | null = null;
  private readonly slotMeshes = new Map<string, THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>>();
  private readonly items = new Map<string, ExtEntry>();
  private readonly walkerList: Mover[] = [];
  private readonly vehicleList: Mover[] = [];
  private targets: { zone: ExteriorZone; selected: string | null } | null = null;
  private selectedSlot: string | null = null;
  private hoverSlot: string | null = null;
  private nextWalkerAt = 0;
  private nextVehicleAt = 0;
  private walkerSeq = 0;

  constructor() {
    this.group.add(this.street, this.neighbors, this.shell, this.slotsLayer, this.itemsLayer, this.walkers, this.vehicles);
    this.signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ transparent: true, emissive: '#ffffff', emissiveIntensity: 0 }),
    );
    this.signMesh.userData.sign = true;
    this.signMesh.castShadow = true;
  }

  /** Tường mặt tiền phía trước (dùng để kéo biển hiệu dọc mặt tiền). */
  /** Chiều cao mặt tiền hiện tại (cao hơn khi có tầng 2). */
  get facadeHeight(): number {
    return this.height;
  }

  get facadeZ(): number {
    return this.size ? this.size.height / 2 + 0.16 : 0;
  }

  get width(): number {
    return this.size?.width ?? 0;
  }

  /** Vật bấm được ngoài phố: biển hiệu, đồ đã đặt, ô trống. */
  get pickables(): THREE.Object3D[] {
    return [this.signMesh, this.itemsLayer, this.slotsLayer];
  }

  setShellVisible(visible: boolean): void {
    this.shell.visible = visible;
    // Đèn đường chỉ bật khi xem ngoại thất (mỗi nguồn sáng thật tốn GPU cho mọi bề mặt).
    for (const light of this.streetLights) light.visible = visible;
    this.neighbors.visible = visible;
    // Đồ treo tường gắn vào mặt tiền nên ẩn theo.
    for (const entry of this.items.values()) if (entry.slot.zone === 'wall') entry.root.visible = visible;
    for (const [key, mesh] of this.slotMeshes) if (key.startsWith('wall')) mesh.visible = visible;
  }

  /** Dọn người/xe đang chạy (ví dụ để thay bằng mô hình mới); phố tự sinh lại sau vài giây. */
  resetStreetLife(): void {
    for (const m of [...this.walkerList, ...this.vehicleList]) {
      m.puppet?.dispose();
      m.root.removeFromParent();
    }
    this.walkerList.length = 0;
    this.vehicleList.length = 0;
  }

  setHover(slot: SlotRef | null): void {
    this.hoverSlot = slot ? `${slot.zone}:${slot.slot}` : null;
  }

  /** Xem trước vị trí biển khi đang kéo (chưa lưu). `null` = trở về vị trí trong state. */
  previewSignX(x: number | null): void {
    this.signPreviewX = x === null ? null : clampSignX(x);
    this.placeSign();
  }

  /** Vị trí % theo chiều ngang mặt tiền ứng với toạ độ x trong cảnh. */
  signXFromWorld(worldX: number): number {
    const w = this.width;
    return clampSignX(((worldX + w / 2) / w) * 100);
  }

  slotWorld(zone: ExteriorZone, slot: number): THREE.Vector3 {
    const w = this.width;
    const x = slot - (w - 1) / 2;
    return zone === 'wall'
      ? new THREE.Vector3(x, WALL_SLOT_Y, this.facadeZ + 0.02)
      : new THREE.Vector3(x, SIDEWALK_TOP, this.facadeZ + SIDEWALK_DEPTH * 0.42);
  }

  dropIn(zone: ExteriorZone, slot: number): void {
    for (const entry of this.items.values()) {
      if (entry.slot.zone === zone && entry.slot.slot === slot) entry.dropAt = performance.now();
    }
  }

  sync(state: GameState, ui: UiState): void {
    const hasHotel = state.hotel !== null;
    const hasSpa = hasHotel && state.spa !== null;
    if (
      !this.size ||
      this.size.width !== state.size.width ||
      this.size.height !== state.size.height ||
      hasHotel !== this.hasHotel ||
      hasSpa !== this.hasSpa
    ) {
      this.size = { ...state.size };
      this.hasHotel = hasHotel;
      this.hasSpa = hasSpa;
      this.height = hasSpa ? THREE_STORY_HEIGHT : hasHotel ? TWO_STORY_HEIGHT : ONE_STORY_HEIGHT;
      this.build(this.size);
    }
    this.syncSign(state.sign);
    this.syncItems(state);
    this.syncTargets(state, ui);
  }

  syncSky(darkness: number): void {
    const night = darkness;
    for (const m of this.glow) m.emissiveIntensity = THREE.MathUtils.lerp(0.05, 1.4, night);
    for (const m of this.windowGlass) {
      m.color.set(night > 0.5 ? '#3b4a7a' : '#a8dcff');
      m.emissiveIntensity = THREE.MathUtils.lerp(0, 0.7, night);
    }
    for (const light of this.streetLights) light.intensity = THREE.MathUtils.lerp(0, 4, night);
    this.facadeLight.intensity = THREE.MathUtils.lerp(0, 3, night);
    this.windowSpill.opacity = THREE.MathUtils.lerp(0, 0.45, night);
    this.lampPool.opacity = THREE.MathUtils.lerp(0, 0.5, night);
    this.catPool.opacity = THREE.MathUtils.lerp(0.1, 0.7, night);
    this.awningStrip.emissiveIntensity = THREE.MathUtils.lerp(0.05, 1.8, night);
    // Biển hiệu tự phát sáng như hộp đèn.
    this.signMesh.material.emissiveIntensity = THREE.MathUtils.lerp(0, 0.85, night);
    this.hotelSign.emissiveIntensity = THREE.MathUtils.lerp(0, 0.85, night);
    this.spaSign.emissiveIntensity = THREE.MathUtils.lerp(0, 0.85, night);
    for (const entry of this.items.values()) for (const m of entry.model.glow) m.emissiveIntensity = THREE.MathUtils.lerp(0.25, 1.6, night);
  }

  // ---------------------------------------------------------------- Dựng cảnh

  private build(size: GridSize): void {
    this.shell.clear();
    this.street.clear();
    this.neighbors.clear();
    this.slotsLayer.clear();
    this.slotMeshes.clear();
    this.glow.length = 0;
    this.windowGlass.length = 0;
    this.streetLights.length = 0;
    for (const entry of this.items.values()) this.itemsLayer.remove(entry.root);
    this.items.clear();

    const { width: w, height: h } = size;
    const fz = this.facadeZ;
    const wallMat = mat('#f6c89f');
    const trim = mat('#8b5a2b');

    // ---- Vỏ nhà: mặt tiền, tường ngoài hai bên, mái, ống khói.
    const facade = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, this.height, 0.16), wallMat);
    facade.position.set(0, this.height / 2, fz - 0.08);
    facade.castShadow = facade.receiveShadow = true;
    this.shell.add(facade);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.16, this.height, h + 0.5), wallMat);
      wall.position.set(side * (w / 2 + 0.25), this.height / 2, 0);
      wall.castShadow = wall.receiveShadow = true;
      this.shell.add(wall);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.22, h + 0.9), mat('#a0412d'));
    roof.position.set(0, this.height + 0.11, 0);
    roof.castShadow = true;
    this.shell.add(roof);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 0.18, 0.3), trim);
    cornice.position.set(0, this.height - 0.05, fz + 0.05);
    this.shell.add(cornice);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.5), mat('#7f8c8d'));
    chimney.position.set(w / 2 - 1, this.height + 0.5, -h / 4);
    chimney.castShadow = true;
    this.shell.add(chimney);

    // Cửa sổ và cửa ra vào ở tầng trệt (cột 0 là cửa).
    for (let x = 0; x < w; x++) {
      const cx = x - (w - 1) / 2;
      if (x === 0) {
        const glass = uniqueMat('#9fd3ff', { emissive: '#ffd77a', opacity: 0.85, rough: 0.1 });
        this.windowGlass.push(glass);
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.3, 0.04), glass);
        door.position.set(cx, 0.65 + SIDEWALK_TOP, fz + 0.01);
        this.shell.add(door);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.42, 0.03), trim);
        frame.position.set(cx, 0.7 + SIDEWALK_TOP, fz);
        this.shell.add(frame);
        const open = new THREE.Mesh(
          new THREE.PlaneGeometry(0.5, 0.18),
          new THREE.MeshBasicMaterial({ map: textTexture('MỞ CỬA', '#ffffff', '#27ae60') }),
        );
        open.position.set(cx, 1.05 + SIDEWALK_TOP, fz + 0.04);
        this.shell.add(open);
        continue;
      }
      const glass = uniqueMat('#a8dcff', { emissive: '#ffd77a', rough: 0.1 });
      this.windowGlass.push(glass);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 0.03), glass);
      win.position.set(cx, 0.85, fz + 0.01);
      this.shell.add(win);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 0.12), trim);
      sill.position.set(cx, 0.45, fz + 0.04);
      this.shell.add(sill);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.87, 0.02), trim);
      frame.position.set(cx, 0.85, fz);
      this.shell.add(frame);
      if (x % 3 === 1) {
        for (const side of [-1, 1]) {
          const curtain = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.01), mat('#e17055'));
          curtain.position.set(cx + side * 0.24, 0.86, fz + 0.03);
          this.shell.add(curtain);
        }
      }
    }

    // Ánh đèn trong nhà hắt qua cửa sổ/cửa xuống vỉa hè.
    for (let x = 0; x < w; x++) {
      const pool = lightPool(this.windowSpill, 0.5, 0.55);
      pool.position.set(x - (w - 1) / 2, SIDEWALK_TOP + 0.004, fz + 0.5);
      this.shell.add(pool);
    }
    // Dải đèn dưới mái hiên + đèn hắt mặt tiền (đặt trước cửa, chiếu ngược vào tường).
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, 0.04), this.awningStrip);
    strip.position.set(0, 1.36, fz + 0.45);
    this.shell.add(strip);
    this.facadeLight.position.set(0, 2.2, fz + 2.2);
    this.facadeLight.distance = w + 4;
    this.shell.add(this.facadeLight);

    if (this.hasHotel) this.buildHotelFloor(size, wallMat, trim);
    if (this.hasSpa) this.buildSpaFloor(size, wallMat, trim);
    else this.buildUpperWindows(size, trim);
    // Gờ ngăn tầng trệt và tầng trên.
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.08, 0.1), trim);
    band.position.set(0, 2.7, fz + 0.03);
    this.shell.add(band);

    // Mái hiên sọc đỏ trắng.
    for (let x = 0; x < w * 2; x++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.55), mat(x % 2 ? '#ffffff' : '#e74c3c'));
      stripe.position.set(-w / 2 + 0.25 + x * 0.5, 1.5, fz + 0.25);
      stripe.rotation.x = 0.35;
      stripe.castShadow = true;
      this.shell.add(stripe);
    }

    // Biển hiệu đứng trên mép mái.
    this.shell.add(this.signMesh);
    this.signKey = '';

    // ---- Ô đặt đồ: tường (trên mái hiên) và vỉa hè.
    for (let x = 0; x < w; x++) {
      for (const zone of ['wall', 'ground'] as const) {
        if (!isValidSlot(zone, x, w)) continue;
        const geo = zone === 'wall' ? new THREE.BoxGeometry(0.9, 0.85, 0.02) : new THREE.BoxGeometry(0.9, 0.02, 0.9);
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#7bed9f', transparent: true, opacity: 0, depthWrite: false }));
        const p = this.slotWorld(zone, x);
        mesh.position.set(p.x, zone === 'wall' ? p.y : p.y + 0.012, zone === 'wall' ? p.z + 0.01 : p.z);
        mesh.userData.slot = { zone, slot: x } satisfies SlotRef;
        this.slotsLayer.add(mesh);
        this.slotMeshes.set(`${zone}:${x}`, mesh);
      }
    }

    // ---- Phố: nền, vỉa hè, thảm cửa, lề đường, lòng đường, vạch kẻ.
    const span = w + 16;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(span + 30, h + 40), mat('#8fbf6a'));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.11, fz);
    ground.receiveShadow = true;
    this.street.add(ground);

    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(span, SIDEWALK_TOP, SIDEWALK_DEPTH), mat('#d5d0c8'));
    sidewalk.position.set(0, SIDEWALK_TOP / 2 - 0.001, fz + SIDEWALK_DEPTH / 2);
    sidewalk.receiveShadow = true;
    this.street.add(sidewalk);
    for (let i = 0; i < span; i++) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.005, SIDEWALK_DEPTH), mat('#b2aba0'));
      line.position.set(-span / 2 + i, SIDEWALK_TOP, fz + SIDEWALK_DEPTH / 2);
      this.street.add(line);
    }
    const mat0 = this.slotWorld('ground', 0);
    const welcome = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 0.6),
      new THREE.MeshStandardMaterial({ map: textTexture('WELCOME', '#ffeaa7', '#c0392b') }),
    );
    welcome.rotation.x = -Math.PI / 2;
    welcome.position.set(mat0.x, SIDEWALK_TOP + 0.005, mat0.z);
    welcome.receiveShadow = true;
    this.street.add(welcome);

    const curb = new THREE.Mesh(new THREE.BoxGeometry(span, 0.16, 0.12), mat('#95a5a6'));
    curb.position.set(0, 0.04, fz + SIDEWALK_DEPTH);
    this.street.add(curb);
    const road = new THREE.Mesh(new THREE.BoxGeometry(span, 0.04, ROAD_DEPTH), mat('#4a4f55', { rough: 0.9 }));
    road.position.set(0, -0.06, fz + SIDEWALK_DEPTH + ROAD_DEPTH / 2);
    road.receiveShadow = true;
    this.street.add(road);
    for (let i = 0; i < span / 1.5; i++) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.005, 0.08), mat('#f5f6fa'));
      dash.position.set(-span / 2 + 0.5 + i * 1.5, -0.037, fz + SIDEWALK_DEPTH + ROAD_DEPTH / 2);
      this.street.add(dash);
    }
    const farWalk = new THREE.Mesh(new THREE.BoxGeometry(span, SIDEWALK_TOP, 1.2), mat('#d5d0c8'));
    farWalk.position.set(0, SIDEWALK_TOP / 2, fz + SIDEWALK_DEPTH + ROAD_DEPTH + 0.6);
    this.street.add(farWalk);

    // Cây, đèn đường, ghế đá hai bên nhà hàng.
    const decorZ = fz + SIDEWALK_DEPTH * 0.55;
    for (const side of [-1, 1]) {
      const tree = streetTree(side > 0 ? 1 : 0);
      tree.position.set(side * (w / 2 + 1.1), SIDEWALK_TOP, decorZ);
      this.street.add(tree);
      const lamp = lampPost();
      lamp.group.position.set(side * (w / 2 + 2.3), SIDEWALK_TOP, fz + SIDEWALK_DEPTH - 0.2);
      lamp.group.rotation.y = Math.PI;
      this.street.add(lamp.group);
      this.glow.push(...lamp.glow);
      const light = new THREE.PointLight('#ffd27a', 0, 7, 1.6);
      light.position.set(lamp.group.position.x, 2.2, lamp.group.position.z + 0.4);
      this.street.add(light);
      this.streetLights.push(light);
      const pool = lightPool(this.lampPool, 1.6);
      pool.position.set(lamp.group.position.x, SIDEWALK_TOP + 0.004, lamp.group.position.z + 0.3);
      this.street.add(pool);
      const seat = bench();
      seat.position.set(side * (w / 2 + 3.6), SIDEWALK_TOP, decorZ - 0.2);
      this.street.add(seat);
      const tree2 = streetTree(side > 0 ? 2 : 1);
      tree2.position.set(side * (w / 2 + 5), SIDEWALK_TOP, decorZ);
      this.street.add(tree2);

      // Nhà hàng xóm.
      const neighbor = neighborBuilding(3.4, side > 0 ? 4.2 : 3.4, side > 0 ? '#a29bfe' : '#81ecec');
      const gap = this.hasSpa ? 2 : this.hasHotel ? 1.3 : 0; // chừa chỗ cho cầu thang ngoài
      neighbor.group.position.set(side * (w / 2 + 2.4 + gap), 0, fz - 0.4);
      this.neighbors.add(neighbor.group);
      this.glow.push(...neighbor.glow);
      const far = neighborBuilding(3.2, side > 0 ? 3 : 5, side > 0 ? '#fab1a0' : '#ffeaa7');
      far.group.position.set(side * (w / 2 + 6 + gap), 0, fz - 0.6);
      this.neighbors.add(far.group);
      this.glow.push(...far.glow);
    }

    // Người đi đường/xe cũ thuộc kích thước cũ: dọn hết.
    this.walkers.clear();
    this.vehicles.clear();
    this.walkerList.length = 0;
    this.vehicleList.length = 0;
  }

  /** Nhà 1 tầng: hàng cửa sổ nhỏ phía trên dải treo đồ trang trí. */
  private buildUpperWindows(size: GridSize, trim: THREE.Material): void {
    const w = size.width;
    const fz = this.facadeZ;
    for (let x = 0; x < w; x++) {
      const cx = x - (w - 1) / 2;
      const glass = uniqueMat('#a8dcff', { emissive: '#ffd77a', rough: 0.1 });
      this.windowGlass.push(glass);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.6, 0.02), trim);
      frame.position.set(cx, UPPER_WINDOW_Y, fz);
      this.shell.add(frame);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.5, 0.03), glass);
      pane.position.set(cx, UPPER_WINDOW_Y, fz + 0.01);
      this.shell.add(pane);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.03, 0.04), trim);
      cross.position.set(cx, UPPER_WINDOW_Y, fz + 0.03);
      this.shell.add(cross);
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.12), trim);
      ledge.position.set(cx, UPPER_WINDOW_Y - 0.31, fz + 0.05);
      this.shell.add(ledge);
    }
  }

  /**
   * Có tầng 2 khách sạn: hàng cửa sổ lớn mỗi cột, gờ sàn tầng 2, biển "Khách sạn", cầu thang
   * ngoài bên hông trái lên tới cửa tầng 2 (ô đầu cầu thang ở góc trước-trái của tầng 2).
   */
  private buildHotelFloor(size: GridSize, wallMat: THREE.Material, trim: THREE.Material): void {
    const { width: w, height: h } = size;
    const fz = this.facadeZ;
    const windowY = FLOOR2_Y + 1.3;
    for (let x = 0; x < w; x++) {
      const cx = x - (w - 1) / 2;
      const glass = uniqueMat('#a8dcff', { emissive: '#ffd77a', rough: 0.1 });
      this.windowGlass.push(glass);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.1, 0.02), trim);
      frame.position.set(cx, windowY, fz);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.98, 0.03), glass);
      pane.position.set(cx, windowY, fz + 0.01);
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.98, 0.04), trim);
      mullion.position.set(cx, windowY, fz + 0.03);
      // Bồn hoa dưới mỗi cửa sổ tầng 2.
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.16), mat('#8b5a2b'));
      box.position.set(cx, windowY - 0.62, fz + 0.09);
      const flowers = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.1), mat(x % 2 ? '#fd79a8' : '#fdcb6e'));
      flowers.position.set(cx, windowY - 0.52, fz + 0.09);
      this.shell.add(frame, pane, mullion, box, flowers);
    }
    const floorBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.12, 0.12), trim);
    floorBand.position.set(0, FLOOR2_Y - 0.02, fz + 0.04);
    this.shell.add(floorBand);

    const { texture, aspect } = signTexture('KHÁCH SẠN', '🏨', '#1f5fa8');
    this.hotelSign.map?.dispose();
    this.hotelSign.map = texture;
    this.hotelSign.emissiveMap = texture;
    this.hotelSign.needsUpdate = true;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.55 * aspect, 0.55), this.hotelSign);
    sign.position.set(-w / 4, FLOOR2_Y + FLOOR_SIGN_RISE, fz + 0.02);
    this.shell.add(sign);

    // Cầu thang ngoài: chân thang phía sau, đi lên dọc tường trái tới chiếu nghỉ ở ô đầu cầu thang.
    const landingZ = h / 2 - 0.5;
    const flight = stairs(FLOOR2_Y, wallMat, trim);
    flight.position.set(-(w / 2 + 0.72), 0, landingZ - 0.5);
    this.shell.add(flight);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.5, 0.7), mat('#a1887f'));
    door.position.set(-(w / 2 + 0.35), FLOOR2_Y + 0.75, landingZ);
    this.shell.add(door);
  }

  /**
   * Có tầng 3 spa: hàng cửa sổ khung tre kèm chậu cây, gờ sàn tầng 3, biển "Spa", và đợt
   * cầu thang thứ hai ở làn ngoài: từ chiếu nghỉ tầng 2 đi dọc ban công ra sau, rồi leo
   * ngược về phía trước tới chiếu nghỉ tầng 3 (cùng góc trước-trái như tầng 2).
   */
  private buildSpaFloor(size: GridSize, wallMat: THREE.Material, trim: THREE.Material): void {
    const { width: w, height: h } = size;
    const fz = this.facadeZ;
    const windowY = FLOOR3_Y + 1.3;
    const bamboo = mat('#5d7052');
    for (let x = 0; x < w; x++) {
      const cx = x - (w - 1) / 2;
      const glass = uniqueMat('#c8f0e0', { emissive: '#ffcf8a', rough: 0.1 });
      this.windowGlass.push(glass);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.1, 0.02), bamboo);
      frame.position.set(cx, windowY, fz);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.98, 0.03), glass);
      pane.position.set(cx, windowY, fz + 0.01);
      // Song cửa kiểu shoji: một thanh dọc, hai thanh ngang.
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.98, 0.04), bamboo);
      mullion.position.set(cx, windowY, fz + 0.03);
      this.shell.add(frame, pane, mullion);
      for (const dy of [-0.25, 0.25]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.025, 0.04), bamboo);
        bar.position.set(cx, windowY + dy, fz + 0.03);
        this.shell.add(bar);
      }
      const pot = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.16), mat('#7f8c8d'));
      pot.position.set(cx, windowY - 0.62, fz + 0.09);
      const leaves = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.1, 0.1), mat(x % 2 ? '#7cb342' : '#a5d6a7'));
      leaves.position.set(cx, windowY - 0.51, fz + 0.09);
      this.shell.add(pot, leaves);
    }
    const floorBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.12, 0.12), trim);
    floorBand.position.set(0, FLOOR3_Y - 0.02, fz + 0.04);
    this.shell.add(floorBand);

    const { texture, aspect } = signTexture('SPA', '🌿', '#2e8b57');
    this.spaSign.map?.dispose();
    this.spaSign.map = texture;
    this.spaSign.emissiveMap = texture;
    this.spaSign.needsUpdate = true;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.55 * aspect, 0.55), this.spaSign);
    sign.position.set(w / 4, FLOOR3_Y + FLOOR_SIGN_RISE, fz + 0.02);
    this.shell.add(sign);

    // Đợt thang thứ hai ở làn ngoài (cạnh đợt thang tầng 2).
    const landingZ = h / 2 - 0.5;
    const rise = FLOOR3_Y - FLOOR2_Y;
    const lane = -(w / 2 + 0.72 + 0.68);
    const flight = stairs(rise, wallMat, trim);
    flight.position.set(lane, FLOOR2_Y, landingZ - 0.5);
    this.shell.add(flight);
    // Ban công tầng 2 dọc làn ngoài: nối chiếu nghỉ tầng 2 ra chân đợt thang thứ hai.
    const run = Math.ceil(rise / 0.225) * 0.32;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, run + 1.2), wallMat);
    deck.position.set(lane, FLOOR2_Y - 0.06, landingZ + 0.5 - (run + 1.2) / 2);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.shell.add(deck);
    const backZ = landingZ + 0.5 - (run + 1.2);
    for (const z of [backZ + 0.1, landingZ + 0.4]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, FLOOR2_Y, 0.1), trim);
      post.position.set(lane - 0.25, FLOOR2_Y / 2, z);
      this.shell.add(post);
    }
    // Chiếu nghỉ tầng 3 nối sang tường + cửa vào spa.
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 1), wallMat);
    bridge.position.set(-(w / 2 + 0.72), FLOOR3_Y - 0.06, landingZ);
    this.shell.add(bridge);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.5, 0.7), mat('#6d8b5f'));
    door.position.set(-(w / 2 + 0.35), FLOOR3_Y + 0.75, landingZ);
    this.shell.add(door);
  }

  private syncSign(sign: Sign): void {
    this.signX = sign.x;
    const key = `${sign.text}|${sign.icon}|${sign.color}`;
    if (key !== this.signKey) {
      this.signKey = key;
      const old = this.signMesh.material.map;
      const { texture, aspect } = signTexture(sign.text, sign.icon, SIGN_HEX[sign.color]);
      this.signMesh.material.map = texture;
      this.signMesh.material.emissiveMap = texture;
      this.signMesh.material.needsUpdate = true;
      old?.dispose();
      const height = 0.62;
      this.signMesh.scale.set(Math.min(this.width * 0.7, height * aspect), height, 1);
    }
    this.placeSign();
  }

  private placeSign(): void {
    const w = this.width;
    const x = this.signPreviewX ?? this.signX;
    this.signMesh.position.set(-w / 2 + (w * x) / 100, this.height + 0.55, this.facadeZ + 0.06);
  }

  private syncItems(state: GameState): void {
    const alive = new Set<string>();
    for (const item of state.exterior) {
      alive.add(item.uid);
      let entry = this.items.get(item.uid);
      if (entry && entry.defId !== item.defId) {
        this.itemsLayer.remove(entry.root);
        entry = undefined;
      }
      const zone = zoneOf(item);
      if (!entry) {
        const model = exteriorItemModel(item.defId);
        const root = new THREE.Group();
        root.add(model.group);
        if (item.defId === 'ext-golden-cat') {
          const halo = lightPool(this.catPool, 0.7);
          halo.position.y = 0.005;
          root.add(halo);
        }
        this.itemsLayer.add(root);
        entry = { defId: item.defId, root, model, slot: { zone, slot: item.slot }, dropAt: performance.now() };
        this.items.set(item.uid, entry);
      }
      entry.slot = { zone, slot: item.slot };
      entry.root.userData.slot = entry.slot;
      entry.root.position.copy(this.slotWorld(zone, item.slot));
      entry.root.visible = zone === 'ground' || this.shell.visible;
    }
    for (const [uid, entry] of this.items) {
      if (!alive.has(uid)) {
        this.itemsLayer.remove(entry.root);
        this.items.delete(uid);
      }
    }
  }

  private syncTargets(state: GameState, ui: UiState): void {
    const { mode } = ui;
    this.targets = null;
    this.selectedSlot = null;
    if (mode.kind === 'place' && isExteriorId(mode.defId)) {
      this.targets = { zone: getExteriorDef(mode.defId).zone, selected: null };
    } else if (mode.kind === 'edit' && mode.selectedUid) {
      const selected = state.exterior.find((e) => e.uid === mode.selectedUid);
      if (selected) {
        const zone = zoneOf(selected);
        this.targets = { zone, selected: selected.uid };
        this.selectedSlot = `${zone}:${selected.slot}`;
      }
    }
    const occupied = new Set(state.exterior.map((e) => `${zoneOf(e)}:${e.slot}`));
    for (const [key, mesh] of this.slotMeshes) mesh.userData.free = !occupied.has(key);
  }

  // ---------------------------------------------------------------- Mỗi khung hình

  animate(now: number, dt: number, calm: boolean): void {
    const t = now / 1000;
    const pulse = 0.5 + Math.sin(t * 5) * 0.5;

    for (const [key, mesh] of this.slotMeshes) {
      const zone = key.split(':')[0] as ExteriorZone;
      let opacity = 0;
      let color = '#7bed9f';
      if (this.targets && this.targets.zone === zone && mesh.userData.free === true) opacity = 0.25 + pulse * 0.25;
      if (key === this.selectedSlot) {
        opacity = 0.55;
        color = '#0984e3';
      }
      if (key === this.hoverSlot) {
        opacity = Math.max(opacity, 0.45);
        if (key !== this.selectedSlot) color = '#ffeaa7';
      }
      mesh.material.opacity = opacity;
      mesh.material.color.set(color);
    }

    for (const entry of this.items.values()) {
      const model = entry.model.group;
      const k = Math.min(1, (performance.now() - entry.dropAt) / DROP_MS);
      if (k < 1 && !calm) {
        const bounce = 1 - Math.pow(1 - k, 3);
        model.position.y = (1 - bounce) * 0.5;
        model.scale.setScalar(0.8 + bounce * 0.2);
      } else {
        model.position.y = 0;
        model.scale.setScalar(1);
      }
      if (calm) continue;
      const hourHand = model.getObjectByName('hand-hour');
      const minuteHand = model.getObjectByName('hand-minute');
      if (hourHand && minuteHand) {
        const date = new Date(now + performance.timeOrigin);
        const minutes = date.getMinutes() + date.getSeconds() / 60;
        minuteHand.rotation.z = -(minutes / 60) * Math.PI * 2;
        hourHand.rotation.z = -(((date.getHours() % 12) + minutes / 60) / 12) * Math.PI * 2;
      }
      model.getObjectByName('jet')?.children.forEach((drop) => {
        const p = (t * 0.9 + (drop.userData.phase as number)) % 1;
        const angle = (drop.userData.phase as number) * Math.PI * 2;
        drop.position.set(Math.cos(angle) * p * 0.25, 0.7 + Math.sin(p * Math.PI) * 0.25, Math.sin(angle) * p * 0.25);
      });
      const paw = model.getObjectByName('paw');
      if (paw) paw.position.y = 0.74 + Math.sin(t * 4) * 0.06;
    }

    if (!calm) this.animateStreet(now, dt, t);
  }

  private animateStreet(now: number, dt: number, t: number): void {
    const w = this.width;
    if (!w) return;
    const edge = w / 2 + 8;
    const fz = this.facadeZ;

    if (now >= this.nextWalkerAt && this.walkerList.length < MAX_WALKERS && document.visibilityState === 'visible') {
      this.nextWalkerAt = now + random(1800, 3600);
      const toLeft = Math.random() < 0.5;
      const puppet = createPuppet('customer', `pho-${this.walkerSeq++}`);
      const root = puppet.root;
      root.position.set(toLeft ? edge : -edge, SIDEWALK_TOP, fz + SIDEWALK_DEPTH - random(0.25, 0.5));
      root.rotation.y = toLeft ? -Math.PI / 2 : Math.PI / 2;
      this.walkers.add(root);
      const mood: Mood = Math.random() < 0.6 ? 'neutral' : 'happy';
      this.walkerList.push({ root, speed: (toLeft ? -1 : 1) * random(0.7, 1.1), endX: toLeft ? -edge : edge, puppet, pose: 'idle', mood });
    }
    if (now >= this.nextVehicleAt && this.vehicleList.length < MAX_VEHICLES && document.visibilityState === 'visible') {
      this.nextVehicleAt = now + random(2200, 4500);
      const east = Math.random() < 0.5;
      const isCar = Math.random() < 0.5;
      const rider = isCar ? null : createPuppet('customer', `xe-${this.walkerSeq++}`);
      const root = rider ? scooter(pick(CAR_COLORS), rider.root) : car(pick(CAR_COLORS));
      const laneZ = fz + SIDEWALK_DEPTH + (east ? ROAD_DEPTH * 0.72 : ROAD_DEPTH * 0.28);
      root.position.set(east ? -edge : edge, -0.04, laneZ);
      root.rotation.y = east ? 0 : Math.PI;
      this.vehicles.add(root);
      this.vehicleList.push({ root, speed: (east ? 1 : -1) * random(isCar ? 3 : 2.2, isCar ? 4.5 : 3.2), endX: east ? edge : -edge, puppet: rider, pose: 'drive', mood: 'neutral' });
    }

    const move = (list: Mover[], layer: THREE.Group) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const m = list[i];
        if (!m) continue;
        m.root.position.x += m.speed * dt;
        const driving = m.pose === 'drive';
        m.puppet?.update({ moving: !driving, seated: driving, action: m.pose, mood: m.mood, lookAt: null, turnRate: 0, dt, t, calm: false });
        if ((m.speed > 0 && m.root.position.x > m.endX) || (m.speed < 0 && m.root.position.x < m.endX)) {
          m.puppet?.dispose();
          removeWithLabels(m.root);
          layer.remove(m.root);
          list.splice(i, 1);
        }
      }
    };
    move(this.walkerList, this.walkers);
    move(this.vehicleList, this.vehicles);
  }
}
