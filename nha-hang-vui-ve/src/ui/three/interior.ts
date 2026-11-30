import * as THREE from 'three';
import { IMPATIENT_MS } from '../../game/config';
import { cellsOf, getDish, getItemDef, type ItemId } from '../../game/data';
import { itemTiles } from '../../game/footprint';
import { isExteriorId } from '../../game/exterior';
import { isDoorTile, type GridSize } from '../../game/grid';
import { chefPresentAt, findItem, isChefAtStation, readyDishesAt, unreachableItems, waiterServing } from '../../game/selectors';
import { UNSTAFFED_COOK_RATE } from '../../game/sim/stoves';
import type { Customer, GameState, PlacedItem, Staff, Trash } from '../../game/state';
import { esc } from '../format';
import type { UiState } from '../render';
import type { Mood, RigAction, RigEvent } from './animator';
import type { CharacterKind } from './characters';
import { glowMaterial, lightPool } from './glow';
import { Label, removeWithLabels } from './label';
import { doorModel, itemModel, mat, trashModel, uniqueMat, wallLamp } from './models';
import { createPuppet, type Puppet } from './puppet';

/**
 * Nội thất 3D: sàn, tường trong, đồ vật, nhân viên, khách, rác.
 * Gốc toạ độ ở giữa sàn; ô (x, y) có tâm tại (x - (w-1)/2, 0, y - (h-1)/2); hàng y = 0 sát tường sau.
 */

const WALL_HEIGHT = 3.0;
const SIDE_WALL_HEIGHT = 2.4;
/** Cửa sổ kính trên tường bên: từ bậu cửa tới đầu cửa (độ cao). */
const WINDOW_SILL = 0.85;
const WINDOW_HEAD = 2.05;
/** Lối vào trên tường trái cao tới đây (khớp khung cửa trong doorModel). */
const DOOR_TOP = 1.55;
const KITCHEN_ROWS = 2;
const DROP_MS = 380;
/** Tốc độ bám theo vị trí trong state (state cập nhật mỗi 100ms, khung hình 60fps). */
const FOLLOW_RATE = 14;
/** Độ cao đầu nhân vật khác nhìn vào (toạ độ thế giới). */
const LOOK_HEIGHT = 0.7;
const LABEL_Y = 1.4;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Góc quay quanh trục Y ứng với số lần xoay 90° theo chiều kim đồng hồ (nhìn từ trên xuống). */
export function rotationYaw(rotation: number | undefined): number {
  return -((rotation ?? 0) * Math.PI) / 2;
}

/** Vị trí ghế so với tâm bàn khi chưa xoay (phía sau bàn). */
const SEAT_OFFSET = 0.34;

export function tileCenter(size: GridSize, x: number, y: number): THREE.Vector3 {
  return new THREE.Vector3(x - (size.width - 1) / 2, 0, y - (size.height - 1) / 2);
}

function named(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  return root.getObjectByName(name) ?? undefined;
}

export interface TileRef {
  readonly x: number;
  readonly y: number;
}

interface ItemEntry {
  readonly defId: ItemId;
  readonly root: THREE.Group;
  readonly model: THREE.Group;
  readonly label: Label;
  readonly dirty: THREE.Group | null;
  readonly dish: THREE.Group | null;
  tile: TileRef;
  /** Hướng xoay đích; khung hình xoay dần tới đó cho mượt. */
  yaw: number;
  cooking: boolean;
  dropAt: number;
}

interface AgentEntry {
  readonly root: THREE.Object3D;
  readonly puppet: Puppet;
  readonly label: Label;
  readonly target: THREE.Vector3;
  facing: number;
  seated: boolean;
  walking: boolean;
  spawned: boolean;
  action: RigAction;
  mood: Mood;
  lookAt: THREE.Vector3 | null;
  /** Trạng thái lần trước (việc/pha), để nhận ra lúc chuyển việc và chạy động tác một lần. */
  lastState: string;
}

export class Interior3D {
  readonly group = new THREE.Group();
  private readonly room = new THREE.Group();
  private readonly tiles = new THREE.Group();
  private readonly itemsLayer = new THREE.Group();
  private readonly agentsLayer = new THREE.Group();
  private readonly trashLayer = new THREE.Group();
  private readonly selectRing: THREE.Mesh;
  private readonly inspectRing: THREE.Mesh;
  private readonly lampLights: THREE.PointLight[] = [];
  private readonly lampShades: THREE.MeshStandardMaterial[] = [];
  private readonly windowMats: THREE.MeshStandardMaterial[] = [];
  /** Đèn trần ẩn (nguồn sáng thật), tối đa 2 cái cho nhẹ máy; phần còn lại do ánh sáng nền ấm lo. */
  private readonly ceilingLights: THREE.PointLight[] = [];
  /** Vệt sáng giả: dưới đèn trần/đèn tường, trên mặt bàn (nến). */
  private readonly floorGlow = glowMaterial('#ffb35c');
  private readonly tableGlow = glowMaterial('#ffc46b');
  /** Chụp đèn ốp tường và ngọn nến trên bàn: dùng chung material, sáng dần khi trời tối. */
  private readonly sconceShade = uniqueMat('#ffe0a3', { emissive: '#ffb142' });
  private readonly candleFlame = uniqueMat('#ffd27a', { emissive: '#ff9f1a' });
  private readonly catGlow = glowMaterial('#ffcc33');

  private size: GridSize | null = null;
  private tileMeshes: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>[] = [];
  private tileBase: THREE.Color[] = [];
  private readonly targetTiles = new Set<number>();
  private hoverIndex = -1;
  private readonly items = new Map<string, ItemEntry>();
  private readonly agents = new Map<string, AgentEntry>();
  private readonly trash = new Map<string, THREE.Group>();
  private readonly highlight = new THREE.Color('#7bed9f');
  private readonly hoverColor = new THREE.Color('#ffeaa7');

  constructor() {
    this.group.add(this.room, this.tiles, this.itemsLayer, this.agentsLayer, this.trashLayer);
    const ringGeo = new THREE.RingGeometry(0.42, 0.5, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.selectRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#0984e3', transparent: true, opacity: 0.9 }));
    this.inspectRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#fdcb6e', transparent: true, opacity: 0.95 }));
    for (const ring of [this.selectRing, this.inspectRing]) {
      ring.position.y = 0.012;
      ring.visible = false;
      this.group.add(ring);
    }
  }

  /** Các vật bấm được (đồ vật, rác, ô sàn); mỗi vật có `userData.tile` ở chính nó hoặc tổ tiên. */
  get pickables(): THREE.Object3D[] {
    return [this.itemsLayer, this.trashLayer, this.tiles];
  }

  /** Đồng bộ với state. Trả về `true` khi kích thước sàn vừa đổi (cần đặt lại camera). */
  sync(state: GameState, ui: UiState): boolean {
    const resized = this.syncRoom(state.size);
    this.syncItems(state, ui);
    this.syncAgents(state, ui);
    this.syncTrash(state.trash);
    this.syncTargets(state, ui);
    return resized;
  }

  /**
   * Dựng lại toàn bộ nhân vật (ví dụ khi mô hình Kenney vừa tải xong thay cho nhân vật tạm).
   * Lần đồng bộ kế tiếp sẽ tạo lại ở đúng vị trí.
   */
  rebuildAgents(): void {
    for (const [id, entry] of this.agents) this.removeAgent(id, entry);
  }

  private removeAgent(id: string, entry: AgentEntry): void {
    entry.puppet.dispose();
    removeWithLabels(entry.root);
    this.agents.delete(id);
  }

  /** Bật/tắt nguồn sáng thật trong nhà (tắt khi xem ngoại thất để đỡ tốn GPU). */
  setLightsVisible(visible: boolean): void {
    for (const light of [...this.lampLights, ...this.ceilingLights]) light.visible = visible;
  }

  setHover(tile: TileRef | null): void {
    this.hoverIndex = tile && this.size ? tile.y * this.size.width + tile.x : -1;
  }

  /** Đèn tường bật dần khi trời tối. */
  syncSky(darkness: number, glow: number): void {
    // Nhà hàng mở cửa ban đêm: trong nhà đèn vàng ấm, bật dần từ lúc chạng vạng.
    for (const light of this.lampLights) light.intensity = lerp(0, 3, darkness);
    for (const shade of this.lampShades) shade.emissiveIntensity = lerp(0.15, 1.8, darkness);
    for (const light of this.ceilingLights) light.intensity = lerp(0, 2.4, darkness);
    this.floorGlow.opacity = lerp(0, 0.32, darkness);
    this.tableGlow.opacity = lerp(0, 0.55, darkness);
    this.sconceShade.emissiveIntensity = lerp(0.1, 2, darkness);
    this.candleFlame.emissiveIntensity = lerp(0.3, 2.2, darkness);
    this.catGlow.opacity = lerp(0.12, 0.75, darkness);
    for (const win of this.windowMats) {
      win.color.set(darkness > 0.5 ? '#2c3e70' : glow > 0.2 ? '#ffb07c' : '#a8dcff');
      win.emissive.set(darkness > 0.5 ? '#ffd77a' : '#000000');
      win.emissiveIntensity = darkness > 0.5 ? 0.25 : 0;
    }
  }

  dropIn(x: number, y: number): void {
    for (const entry of this.items.values()) {
      if (entry.tile.x === x && entry.tile.y === y) entry.dropAt = performance.now();
    }
  }

  // ---------------------------------------------------------------- Phòng

  private syncRoom(size: GridSize): boolean {
    if (this.size && this.size.width === size.width && this.size.height === size.height) return false;
    this.size = { ...size };
    this.buildRoom(size);
    // Gốc toạ độ đổi: dựng lại đồ vật và rác ở vị trí mới (nhân vật tự bám theo).
    for (const entry of this.items.values()) removeWithLabels(entry.root);
    this.items.clear();
    for (const group of this.trash.values()) this.trashLayer.remove(group);
    this.trash.clear();
    return true;
  }

  private buildRoom(size: GridSize): void {
    this.room.clear();
    this.tiles.clear();
    this.lampLights.length = 0;
    this.lampShades.length = 0;
    this.windowMats.length = 0;
    this.ceilingLights.length = 0;
    this.tileMeshes = [];
    this.tileBase = [];
    const { width: w, height: h } = size;

    // Sàn: gạch bếp sáng ở các hàng trên, sàn gỗ ở khu ăn.
    const tileGeo = new THREE.PlaneGeometry(0.98, 0.98);
    tileGeo.rotateX(-Math.PI / 2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const alt = (x + y) % 2 === 1;
        const kitchen = y < KITCHEN_ROWS;
        const base = new THREE.Color(kitchen ? (alt ? '#dfe6e9' : '#f7f7f2') : alt ? '#cf9b60' : '#d8a56b');
        const material = new THREE.MeshStandardMaterial({ color: base.clone(), roughness: kitchen ? 0.4 : 0.8 });
        const mesh = new THREE.Mesh(tileGeo, material);
        mesh.position.copy(tileCenter(size, x, y));
        mesh.position.y = 0.001;
        mesh.receiveShadow = true;
        mesh.userData.tile = { x, y } satisfies TileRef;
        this.tiles.add(mesh);
        this.tileMeshes.push(mesh);
        this.tileBase.push(base);
      }
    }
    const under = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.1, h + 0.3), mat('#7a4a22'));
    under.position.set(0, -0.05, 0);
    under.receiveShadow = true;
    this.room.add(under);

    // Tường sau cao (cửa sổ phía trên chụp hút mùi, đèn, ốp bếp).
    const wallMat = mat('#f3d9b1');
    const trimMat = mat('#8b5a2b');
    const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, WALL_HEIGHT, 0.15), wallMat);
    back.position.set(0, WALL_HEIGHT / 2, -h / 2 - 0.075);
    back.receiveShadow = true;
    this.room.add(back);
    const backCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, 0.08, 0.22), trimMat);
    backCap.position.set(0, WALL_HEIGHT, -h / 2 - 0.075);
    this.room.add(backCap);
    const skirting = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.18, 0.18), trimMat);
    skirting.position.set(0, 0.09, -h / 2 - 0.06);
    this.room.add(skirting);
    const backsplash = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, 0.02), mat('#dff9fb'));
    backsplash.position.set(0, 0.95, -h / 2 + 0.01);
    this.room.add(backsplash);

    // Hai tường bên: dãy cửa sổ kính, mỗi ô sàn một ô cửa. Kính trong nên tường cao vẫn
    // không che tầm nhìn vào nhà (bấm chuột cũng không bị tường chặn: tường không nằm trong danh sách bấm).
    this.buildSideWalls(size, wallMat, trimMat);

    const windowGeo = new THREE.BoxGeometry(1.1, 0.8, 0.03);
    for (const fx of [0.2, 0.8]) {
      const material = uniqueMat('#a8dcff', { emissive: '#000000' });
      this.windowMats.push(material);
      const win = new THREE.Mesh(windowGeo, material);
      win.position.set(-w / 2 + w * fx, 2.4, -h / 2 + 0.02);
      this.room.add(win);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.02), trimMat);
      frame.position.set(win.position.x, 2.4, -h / 2 + 0.005);
      this.room.add(frame);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.8, 0.04), trimMat);
      bar.position.set(win.position.x, 2.4, -h / 2 + 0.04);
      this.room.add(bar);
    }
    for (const fx of [0.38, 0.62]) {
      const lamp = wallLamp();
      lamp.group.position.set(-w / 2 + w * fx, 2.1, -h / 2);
      this.room.add(lamp.group);
      this.lampShades.push(lamp.shade);
      const light = new THREE.PointLight('#ffcf7a', 0, Math.max(w, h) * 1.2, 1.5);
      light.position.set(lamp.group.position.x, 1.8, -h / 2 + 0.6);
      this.room.add(light);
      this.lampLights.push(light);
    }

    // Vệt sáng dưới hai đèn tường sau.
    for (const light of this.lampLights) {
      const pool = lightPool(this.floorGlow, 2.2, 1.4);
      pool.position.set(light.position.x, 0.006, -h / 2 + 1.2);
      this.room.add(pool);
    }

    // Đèn ốp trên hai tường bên, cách nhau ~3 ô, kèm vệt sáng loang xuống sàn.
    for (const side of [-1, 1]) {
      for (let y = 1; y < h - 1; y += 3) {
        // Gắn trên trụ tường giữa hai ô cửa sổ.
        const z = tileCenter(size, 0, y).z + 0.5;
        const sconce = new THREE.Group();
        sconce.position.set(side * (w / 2 - 0.02), 1.75, z);
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.1), trimMat);
        sconce.add(plate);
        const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.14, 10), this.sconceShade);
        shade.position.set(-side * 0.09, 0.06, 0);
        sconce.add(shade);
        this.room.add(sconce);
        const pool = lightPool(this.floorGlow, 1.1, 1.5);
        pool.position.set(side * (w / 2 - 0.9), 0.006, z);
        this.room.add(pool);
      }
    }

    // Đèn trần ẩn: 1–2 cái dọc giữa khu ăn (mỗi nguồn sáng thật làm mọi bề mặt tốn thêm GPU).
    const cols = Math.min(2, Math.max(1, Math.round(w / 6)));
    const rows = 1;
    const reach = Math.max(w / cols, h / rows) * 1.25;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const light = new THREE.PointLight('#ffd39a', 0, reach, 1.1);
        const x = -w / 2 + (w / cols) * (c + 0.5);
        const z = -h / 2 + 1 + ((h - 1) / rows) * (r + 0.5);
        light.position.set(x, 2.9, z);
        this.room.add(light);
        this.ceilingLights.push(light);
        const pool = lightPool(this.floorGlow, reach * 0.42);
        pool.position.set(x, 0.005, z);
        this.room.add(pool);
      }
    }

    const door = doorModel();
    door.position.set(-w / 2, 0, tileCenter(size, 0, h - 1).z);
    this.room.add(door);
  }

  /**
   * Tường bên có dãy cửa sổ: chân tường, kính, đầu tường liền một dải; trụ gỗ ở ranh giới
   * từng ô. Tường trái chừa lối vào ở hàng cuối (ô cửa ra vào).
   */
  private buildSideWalls(size: GridSize, wallMat: THREE.Material, trimMat: THREE.Material): void {
    const { width: w, height: h } = size;
    const glass = new THREE.MeshStandardMaterial({
      color: '#d6f0ff',
      transparent: true,
      opacity: 0.22,
      roughness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const box = (sx: number, sy: number, sz: number, material: THREE.Material, x: number, y: number, z: number, shadow = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
      m.position.set(x, y, z);
      m.castShadow = shadow;
      m.receiveShadow = true;
      this.room.add(m);
      return m;
    };
    const wallX = (side: number) => side * (w / 2 + 0.075);

    for (const side of [-1, 1]) {
      const x = wallX(side);
      // Tường trái chừa ô cuối làm lối vào; tường phải liền.
      const openRows = side < 0 ? h - 1 : h;
      const zStart = -h / 2 - 0.15;
      const zEnd = -h / 2 + openRows;
      const span = zEnd - zStart;
      const mid = (zStart + zEnd) / 2;

      box(0.15, WINDOW_SILL, span, wallMat, x, WINDOW_SILL / 2, mid);
      box(0.24, 0.06, span, trimMat, x, WINDOW_SILL, mid);
      box(0.04, WINDOW_HEAD - WINDOW_SILL, span, glass, x, (WINDOW_SILL + WINDOW_HEAD) / 2, mid, false).castShadow = false;
      // Đầu tường liền suốt chiều dài (kể cả phía trên lối vào).
      box(0.15, SIDE_WALL_HEIGHT - WINDOW_HEAD, h + 0.3, wallMat, x, (WINDOW_HEAD + SIDE_WALL_HEIGHT) / 2, 0);
      box(0.2, 0.06, h + 0.34, trimMat, x, SIDE_WALL_HEIGHT, 0);
      // Trụ gỗ giữa các ô cửa + thanh ngang giữa kính.
      for (let row = 0; row <= openRows; row++) {
        box(0.17, WINDOW_HEAD - WINDOW_SILL, 0.1, trimMat, x, (WINDOW_SILL + WINDOW_HEAD) / 2, -h / 2 + row);
      }
      box(0.06, 0.04, span, trimMat, x, (WINDOW_SILL + WINDOW_HEAD) / 2 + 0.25, mid, false);
      if (side < 0) {
        // Phần tường phía trên lối vào.
        box(0.15, WINDOW_HEAD - DOOR_TOP, 1.15, wallMat, x, (DOOR_TOP + WINDOW_HEAD) / 2, h / 2 - 0.425);
      }
    }
  }

  // ---------------------------------------------------------------- Đồ vật

  private syncItems(state: GameState, ui: UiState): void {
    const size = this.size;
    if (!size) return;
    const blocked = unreachableItems(state);
    const now = Date.now();
    const alive = new Set<string>();

    for (const item of state.items) {
      alive.add(item.uid);
      let entry = this.items.get(item.uid);
      if (entry && entry.defId !== item.defId) {
        removeWithLabels(entry.root);
        entry = undefined;
      }
      if (!entry) entry = this.createItem(item);
      entry.tile = { x: item.x, y: item.y };
      entry.yaw = rotationYaw(item.rotation);
      entry.root.position.copy(tileCenter(size, item.x, item.y));
      entry.root.userData.tile = entry.tile;
      this.updateItem(entry, item, state, ui, blocked.has(item.uid), now);
    }
    for (const [uid, entry] of this.items) {
      if (!alive.has(uid)) {
        removeWithLabels(entry.root);
        this.items.delete(uid);
      }
    }

    // Vòng chọn: xanh khi đang sắp xếp, vàng khi đang xem bàn/bếp.
    const selected = ui.mode.kind === 'edit' && ui.mode.selectedUid ? findItem(state, ui.mode.selectedUid) : undefined;
    this.placeRing(this.selectRing, selected);
    const inspected = ui.mode.kind === 'play' && ui.inspectUid ? findItem(state, ui.inspectUid) : undefined;
    this.placeRing(this.inspectRing, inspected);
  }

  private placeRing(ring: THREE.Mesh, item: PlacedItem | undefined): void {
    ring.visible = item !== undefined && this.size !== null;
    if (!item || !this.size) return;
    // Đồ 2 ô: vòng nằm giữa hai ô.
    const tiles = itemTiles(item);
    const cx = tiles.reduce((sum, p) => sum + p.x, 0) / tiles.length;
    const cy = tiles.reduce((sum, p) => sum + p.y, 0) / tiles.length;
    const c = tileCenter(this.size, cx, cy);
    ring.position.set(c.x, 0.012, c.z);
    ring.scale.set(Math.abs(tiles[1] ? tiles[1].x - tiles[0]!.x : 0) + 1, 1, Math.abs(tiles[1] ? tiles[1].y - tiles[0]!.y : 0) + 1);
  }

  private createItem(item: PlacedItem): ItemEntry {
    const root = new THREE.Group();
    const model = itemModel(item.defId);
    root.add(model);
    const def = getItemDef(item.defId);
    let dirty: THREE.Group | null = null;
    let dish: THREE.Group | null = null;
    const wide = cellsOf(def) > 1;
    // Bàn đôi: mặt bàn trải từ ô gốc sang ô thứ hai (trục X của mô hình), tâm ở x = 0.5.
    const centerX = wide ? 0.5 : 0;
    if (def.kind === 'table') {
      dirty = new THREE.Group();
      dirty.position.x = centerX;
      for (const [x, z] of [
        [-0.12, 0.05],
        [0.13, 0.14],
      ] as const) {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.02, 14), mat('#ffffff'));
        plate.position.set(x, 0.55, z);
        const crumbs = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), mat('#c0392b'));
        crumbs.position.set(x, 0.57, z);
        dirty.add(plate, crumbs);
      }
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 10), mat('#74b9ff', { opacity: 0.7 }));
      cup.position.set(0.02, 0.59, -0.1);
      dirty.add(cup);
      dirty.visible = false;
      root.add(dirty);

      // Bát món ăn: mỗi ghế một bát (bàn đôi: trước mặt từng người).
      dish = new THREE.Group();
      const spots = wide
        ? [
            { seat: 0, x: 0, z: 0.05 },
            { seat: 1, x: 1, z: 0.05 },
          ]
        : [{ seat: 0, x: 0, z: 0.05 }];
      for (const spot of spots) {
        const serving = new THREE.Group();
        serving.userData.seat = spot.seat;
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.07, 0.08, 14), mat('#ffffff'));
        bowl.position.set(spot.x, 0.58, spot.z);
        const food = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.01, 14), mat('#f39c12'));
        food.position.set(spot.x, 0.615, spot.z);
        serving.add(bowl, food);
        serving.visible = false;
        dish.add(serving);
      }
      root.add(dish);

      // Nến nhỏ giữa bàn + vệt sáng ấm trên mặt bàn ban đêm.
      const candleX = wide ? 0.5 : 0.17;
      const candleZ = wide ? 0.24 : -0.08;
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.07, 8), mat('#fdf6e3'));
      candle.position.set(candleX, 0.57, candleZ);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), this.candleFlame);
      flame.position.set(candleX, 0.625, candleZ);
      flame.scale.set(1, 1.6, 1);
      const pool = lightPool(this.tableGlow, wide ? 0.6 : 0.42, 0.42);
      pool.position.set(centerX, 0.56, 0.08);
      root.add(candle, flame, pool);
    }
    const label = new Label(root, def.kind === 'stove' ? 1.05 : 1.15, 'l3d');
    // Nhãn ở giữa đồ 2 ô (xoay theo root nên luôn nằm giữa hai ô).
    label.object.position.x = centerX;
    // Nhãn gắn vào root (đứng yên), còn mô hình + bát đĩa xoay theo bàn.
    root.rotation.y = rotationYaw(item.rotation);
    if (item.defId === 'decor-lucky-cat') {
      // Mèo thần tài toả ánh vàng ban đêm.
      const halo = lightPool(this.catGlow, 0.75);
      halo.position.y = 0.01;
      root.add(halo);
    }
    this.itemsLayer.add(root);
    const entry: ItemEntry = {
      defId: item.defId,
      root,
      model,
      label,
      dirty,
      dish,
      tile: { x: item.x, y: item.y },
      yaw: rotationYaw(item.rotation),
      cooking: false,
      dropAt: performance.now(),
    };
    this.items.set(item.uid, entry);
    return entry;
  }

  private updateItem(entry: ItemEntry, item: PlacedItem, state: GameState, ui: UiState, blocked: boolean, now: number): void {
    const def = getItemDef(item.defId);
    const parts: string[] = [];
    if (blocked) parts.push('<span class="l3d-chip l3d-chip--warn" title="Bị chặn lối đi">🚫</span>');

    if (def.kind === 'stove') {
      const job = state.stoveJobs[item.uid];
      const chef = chefPresentAt(state, item);
      entry.cooking = job !== undefined;
      for (const name of ['flame', 'pot', 'steam']) {
        const part = named(entry.model, name);
        if (part) part.visible = entry.cooking;
      }
      // Tên đầu bếp đang đứng bếp nằm chung nhãn với bếp để không đè lên thanh tiến độ.
      if (chef) parts.push(`<span class="l3d-name l3d-name--chef">${esc(chef.name)}</span>`);
      else parts.push('<span class="l3d-chip" title="Không có đầu bếp: nấu chậm gấp đôi">🐢×2</span>');
      if (job) {
        const dish = getDish(job.dishId);
        const pct = Math.min(100, Math.max(0, (1 - job.remainingMs / job.totalMs) * 100));
        const leftS = Math.ceil(job.remainingMs / (chef ? 1 : UNSTAFFED_COOK_RATE) / 1000);
        parts.push(
          `<span class="l3d-chip l3d-chip--cook" title="Đang nấu ${esc(dish.name)}, còn ${leftS} giây">${dish.emoji}<span class="l3d-bar"><i style="width:${pct.toFixed(0)}%"></i></span></span>`,
        );
      }
      const ready = readyDishesAt(state, item.uid);
      if (ready.length) {
        const emojis = ready
          .slice(0, 3)
          .map((c) => (c.phase.kind === 'waiting' ? getDish(c.phase.dishId).emoji : ''))
          .join('');
        parts.push(
          `<span class="l3d-chip l3d-chip--ready" title="Món chờ phục vụ lấy">${emojis}${ready.length > 3 ? `+${ready.length - 3}` : ''}</span>`,
        );
      }
    } else if (def.kind === 'table') {
      const bill = state.bills[item.uid];
      if (entry.dirty) entry.dirty.visible = bill !== undefined;
      // Bát hiện trước mặt từng khách đang ăn.
      entry.dish?.children.forEach((serving) => {
        serving.visible = state.customers.some(
          (c) => c.tableUid === item.uid && c.phase.kind === 'eating' && (c.seat ?? 0) === serving.userData.seat,
        );
      });
      if (bill !== undefined) parts.push(`<span class="l3d-chip l3d-chip--bill" title="Bấm để tự dọn và nhận tiền">💰${esc(bill)}</span>`);
      for (const f of ui.floaters) {
        if (f.tableUid === item.uid && f.expiresAt > now) parts.push(`<span class="l3d-floater">+${esc(f.amount)}🪙</span>`);
      }
    }
    entry.label.set(parts.join(''), 'l3d l3d--item');
  }

  // ---------------------------------------------------------------- Nhân vật

  private syncAgents(state: GameState, ui: UiState): void {
    const size = this.size;
    if (!size) return;
    // Đang sắp xếp (hoặc mua đồ trong lúc sắp xếp): ẩn nhân vật cho dễ nhìn, dễ bấm ô.
    const arranging = ui.mode.kind === 'edit' || (ui.mode.kind === 'place' && ui.mode.fromEdit === true);
    this.agentsLayer.visible = !arranging;
    const alive = new Set<string>();
    for (const member of state.staff) {
      alive.add(member.id);
      this.updateStaff(this.agentEntry(member.id, member.role), member, state, size);
    }
    for (const customer of state.customers) {
      alive.add(customer.id);
      this.updateCustomer(this.agentEntry(customer.id, 'customer'), customer, state, size);
    }
    for (const [id, entry] of this.agents) {
      if (!alive.has(id)) this.removeAgent(id, entry);
      // Nhãn HTML không tự ẩn theo vật cha nên tắt riêng.
      else if (arranging) entry.label.object.visible = false;
    }
  }

  private agentEntry(id: string, kind: CharacterKind): AgentEntry {
    let entry = this.agents.get(id);
    if (entry) return entry;
    const puppet = createPuppet(kind, id);
    const root = puppet.root;
    this.agentsLayer.add(root);
    entry = {
      root,
      puppet,
      label: new Label(root, LABEL_Y, 'l3d'),
      target: new THREE.Vector3(),
      facing: 0,
      seated: false,
      walking: false,
      spawned: false,
      action: 'idle',
      mood: 'neutral',
      lookAt: null,
      lastState: '',
    };
    this.agents.set(id, entry);
    return entry;
  }

  /** Đặt đích đến theo vị trí trong state; lần đầu xuất hiện thì đặt thẳng tới nơi. */
  private moveTo(entry: AgentEntry, pos: THREE.Vector3, facing: number | null): void {
    entry.target.copy(pos);
    if (!entry.spawned) {
      entry.root.position.copy(pos);
      entry.spawned = true;
    }
    if (facing !== null) entry.facing = facing;
  }

  /** Ghi nhận trạng thái mới; nếu khác lần trước thì chạy động tác ứng với lần chuyển đó. */
  private transition(entry: AgentEntry, state: string, events: Readonly<Record<string, RigEvent>>): void {
    if (entry.lastState && entry.lastState !== state) {
      const event = events[`${entry.lastState}>${state}`] ?? events[`*>${state}`];
      if (event) entry.puppet.trigger(event);
    }
    entry.lastState = state;
  }

  /** Điểm ngang tầm đầu phía trên ô (x, y), để nhân vật quay đầu nhìn vào. */
  private lookPoint(size: GridSize, x: number, y: number): THREE.Vector3 {
    const p = tileCenter(size, x, y);
    p.y = LOOK_HEIGHT;
    return p;
  }

  private facingFrom(agent: { pos: TileRef; path: readonly TileRef[] }): number | null {
    const next = agent.path[0];
    if (!next) return null;
    const dx = next.x - agent.pos.x;
    const dz = next.y - agent.pos.y;
    if (Math.abs(dx) < 0.01 && Math.abs(dz) < 0.01) return null;
    return Math.atan2(dx, dz);
  }

  private updateStaff(entry: AgentEntry, member: Staff, state: GameState, size: GridSize): void {
    const pos = tileCenter(size, member.pos.x, member.pos.y);
    let facing = this.facingFrom(member);
    entry.seated = false;
    entry.walking = member.path.length > 0;
    entry.action = 'idle';
    entry.mood = 'neutral';
    entry.lookAt = null;
    let status = '';
    let showName = true;

    if (member.role === 'chef') {
      const stove = member.stationUid ? findItem(state, member.stationUid) : undefined;
      if (stove && isChefAtStation(member, stove)) {
        // Đứng sau bếp, quay mặt ra phía trước; tên hiện trong nhãn của bếp.
        pos.z -= 0.3;
        facing = 0;
        showName = false;
        if (state.stoveJobs[stove.uid]) {
          entry.action = 'cook';
          entry.mood = 'focused';
        }
      }
      this.transition(entry, entry.action, { 'idle>cook': 'hop', 'cook>idle': 'bow' });
    } else if (member.role === 'waiter') {
      const { task } = member;
      entry.mood = 'happy';
      if (task?.kind === 'deliver' || task?.kind === 'fetch') {
        const customer = state.customers.find((c) => c.id === task.customerId);
        if (task.kind === 'deliver') {
          entry.action = 'carry';
          if (customer?.phase.kind === 'waiting') status = getDish(customer.phase.dishId).emoji;
          if (customer) entry.lookAt = this.lookPoint(size, customer.pos.x, customer.pos.y);
        } else if (customer?.phase.kind === 'waiting' && customer.phase.readyAt) {
          const stove = findItem(state, customer.phase.readyAt);
          if (stove) entry.lookAt = this.lookPoint(size, stove.x, stove.y);
        }
      } else if (task?.kind === 'cleaning' || task?.kind === 'to-clean') {
        const table = findItem(state, task.tableUid);
        if (table) entry.lookAt = this.lookPoint(size, table.x, table.y);
        if (task.kind === 'cleaning') {
          entry.action = 'clean';
          entry.mood = 'focused';
          status = '🧽';
        }
      }
      // Đặt món xong (hết việc bưng) thì cúi chào khách.
      this.transition(entry, task?.kind ?? 'none', { 'deliver>none': 'bow', 'deliver>to-clean': 'bow', 'deliver>fetch': 'bow', 'cleaning>none': 'hop' });
    } else {
      const { task } = member;
      if (task) {
        const trash = state.trash.find((t) => t.id === task.trashId);
        if (trash) entry.lookAt = this.lookPoint(size, trash.x, trash.y);
        if (task.kind === 'sweeping') {
          entry.action = 'sweep';
          entry.mood = 'focused';
        }
      }
      this.transition(entry, task?.kind ?? 'none', { 'sweeping>none': 'hop' });
    }

    const tray = entry.root.getObjectByName('tray');
    if (tray) tray.visible = entry.action === 'carry';
    this.moveTo(entry, pos, facing);
    const name = showName ? `<span class="l3d-name l3d-name--${member.role}">${esc(member.name)}</span>` : '';
    entry.label.set(`${status ? `<span class="l3d-bubble">${status}</span>` : ''}${name}`, 'l3d l3d--agent');
  }

  private updateCustomer(entry: AgentEntry, customer: Customer, state: GameState, size: GridSize): void {
    const pos = tileCenter(size, customer.pos.x, customer.pos.y);
    const { phase } = customer;
    let facing = this.facingFrom(customer);
    entry.walking = customer.path.length > 0;
    entry.seated = phase.kind === 'waiting' || phase.kind === 'eating';
    entry.action = 'idle';
    entry.mood = 'neutral';
    entry.lookAt = null;
    let bubble = '';
    let mood = '';

    if (phase.kind === 'waiting' || phase.kind === 'eating') {
      // Ngồi trên ghế phía sau ô của mình, quay mặt vào bàn theo hướng xoay của bàn.
      // Bàn đôi: hai ghế liền nhau cùng một phía, mỗi người ngồi sau ô của mình.
      const yaw = rotationYaw(findItem(state, customer.tableUid)?.rotation);
      pos.x -= Math.sin(yaw) * SEAT_OFFSET;
      pos.z -= Math.cos(yaw) * SEAT_OFFSET;
      facing = yaw;
      if (phase.kind === 'eating') {
        bubble = '😋';
        entry.action = 'eat';
        entry.mood = 'eating';
      } else {
        const impatient = phase.patienceMs < IMPATIENT_MS;
        bubble = `${impatient ? '😤' : '💭'}${getDish(phase.dishId).emoji}`;
        if (impatient) mood = ' l3d-bubble--angry';
        entry.action = 'wait';
        entry.mood = impatient ? 'angry' : 'neutral';
        // Dõi theo phục vụ đang lo món của mình.
        const waiter = waiterServing(state, customer.id);
        if (waiter) entry.lookAt = this.lookPoint(size, waiter.pos.x, waiter.pos.y);
      }
    } else if (phase.kind === 'leaving') {
      bubble = phase.mood === 'happy' ? (customer.upstairs ? '😏🏩' : '😊❤️') : '😠💢';
      if (phase.mood === 'angry') mood = ' l3d-bubble--angry';
      entry.mood = phase.mood;
    } else {
      entry.mood = 'happy';
    }
    const stateKey = phase.kind === 'leaving' ? `leaving-${phase.mood}` : phase.kind;
    this.transition(entry, stateKey, {
      'arriving>waiting': 'hop',
      'waiting>eating': 'hop',
      'eating>leaving-happy': 'cheer',
      'waiting>leaving-angry': 'stomp',
    });
    this.moveTo(entry, pos, facing);
    entry.label.set(bubble ? `<span class="l3d-bubble${mood}">${bubble}</span>` : '', 'l3d l3d--agent');
  }

  private syncTrash(list: readonly Trash[]): void {
    const size = this.size;
    if (!size) return;
    const alive = new Set<string>();
    for (const t of list) {
      alive.add(t.id);
      let group = this.trash.get(t.id);
      if (!group) {
        group = trashModel(t.kind);
        group.rotation.y = (t.x * 7 + t.y * 13) % 6;
        this.trashLayer.add(group);
        this.trash.set(t.id, group);
      }
      const c = tileCenter(size, t.x, t.y);
      group.position.set(c.x + 0.15, 0, c.z + 0.15);
      group.userData.tile = { x: t.x, y: t.y } satisfies TileRef;
    }
    for (const [id, group] of this.trash) {
      if (!alive.has(id)) {
        this.trashLayer.remove(group);
        this.trash.delete(id);
      }
    }
  }

  /** Ô đích được tô xanh khi đang đặt đồ trong nhà hoặc dời đồ. */
  private syncTargets(state: GameState, ui: UiState): void {
    this.targetTiles.clear();
    const { mode } = ui;
    const placingInside = mode.kind === 'place' && !isExteriorId(mode.defId);
    const movingInside = mode.kind === 'edit' && mode.selectedUid !== null && findItem(state, mode.selectedUid) !== undefined;
    if (!placingInside && !movingInside) return;
    const { width, height } = state.size;
    const occupied = new Set(state.items.flatMap((i) => itemTiles(i).map((p) => p.y * width + p.x)));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        if (!isDoorTile(state.size, x, y) && !occupied.has(index)) this.targetTiles.add(index);
      }
    }
  }

  // ---------------------------------------------------------------- Mỗi khung hình

  animate(now: number, dt: number, calm: boolean): void {
    const t = now / 1000;
    const follow = 1 - Math.exp(-FOLLOW_RATE * dt);

    for (const entry of this.agents.values()) {
      const { root } = entry;
      root.position.lerp(entry.target, follow);
      let diff = entry.facing - root.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const turn = diff * Math.min(1, dt * 12);
      root.rotation.y += turn;
      const moving = entry.walking || root.position.distanceToSquared(entry.target) > 0.0004;
      entry.puppet.update({
        moving,
        seated: entry.seated,
        action: entry.action,
        mood: entry.mood,
        lookAt: entry.lookAt,
        turnRate: dt > 0 ? turn / dt : 0,
        dt,
        t,
        calm,
      });
    }

    for (const entry of this.items.values()) {
      let turn = entry.yaw - entry.root.rotation.y;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      entry.root.rotation.y = Math.abs(turn) < 0.001 || calm ? entry.yaw : entry.root.rotation.y + turn * Math.min(1, dt * 12);
      const k = Math.min(1, (performance.now() - entry.dropAt) / DROP_MS);
      if (k < 1 && !calm) {
        const bounce = 1 - Math.pow(1 - k, 3);
        entry.model.position.y = (1 - bounce) * 0.6;
        const squash = k > 0.6 ? 1 + Math.sin(((k - 0.6) / 0.4) * Math.PI) * 0.08 : 1;
        entry.model.scale.set(squash, 2 - squash, squash);
      } else {
        entry.model.position.y = 0;
        entry.model.scale.set(1, 1, 1);
      }
      if (calm) continue;
      if (entry.cooking) {
        const flame = named(entry.model, 'flame');
        if (flame) flame.scale.x = flame.scale.z = 0.85 + Math.sin(t * 23) * 0.1 + Math.sin(t * 37) * 0.08;
        named(entry.model, 'steam')?.children.forEach((puff) => {
          const p = (t * 0.6 + (puff.userData.phase as number)) % 1;
          puff.position.y = p * 0.4;
          puff.position.x = Math.sin(t * 3 + p * 6) * 0.04;
          puff.scale.setScalar(0.6 + p * 1.2);
        });
      }
      named(entry.model, 'fishes')?.children.forEach((fish) => {
        const phase = (fish.userData.phase as number) + t * 0.8;
        fish.position.set(Math.sin(phase) * 0.28, fish.userData.height as number, fish.userData.depth as number);
        fish.rotation.y = Math.cos(phase) > 0 ? 0 : Math.PI;
      });
      const paw = named(entry.model, 'paw');
      if (paw) paw.position.y = 0.7 + Math.sin(t * 4) * 0.06;
    }

    const pulse = 0.5 + Math.sin(t * 5) * 0.5;
    this.tileMeshes.forEach((mesh, i) => {
      const base = this.tileBase[i];
      if (!base) return;
      const color = mesh.material.color;
      color.copy(base);
      if (this.targetTiles.has(i)) color.lerp(this.highlight, 0.35 + pulse * 0.25);
      if (i === this.hoverIndex) color.lerp(this.hoverColor, 0.55);
    });
  }
}
