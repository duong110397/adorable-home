import * as THREE from 'three';
import type { GridSize, Point } from '../../game/grid';
import { hotelLayout, type HotelLayout, type RoomSlot } from '../../game/hotel/layout';
import type { Mood, RigAction } from './animator';
import type { CharacterKind } from './characters';
import { glowMaterial, lightPool } from './glow';
import { tileCenter, type TileRef } from './interior';
import { Label, removeWithLabels } from './label';
import { doorModel, mat, uniqueMat } from './models';
import { createPuppet, type Puppet } from './puppet';

/**
 * Khung chung cho các tầng trên (tầng 2 khách sạn, tầng 3 spa): cùng bố cục phòng
 * (hotel/layout.ts), sàn ô vuông bấm được, tường ngoài, vách ngăn phòng, đèn trần và
 * nhân vật đi lại. Lớp con lo phần riêng: sảnh, nội thất phòng, nhãn và hành vi nhân vật.
 */

const PARTITION_HEIGHT = 1.0;
const OUTER_LOW = 0.9;
const OUTER_GLASS_TOP = 2.0;
const OUTER_TOP = 2.4;
const BACK_WALL_HEIGHT = 2.6;
export const LABEL_Y = 1.4;
const FOLLOW_RATE = 14;
/** Cặp đôi đi cạnh nhau: mỗi người lệch khỏi tâm ô chừng này (theo phương ngang hướng đi). */
const COUPLE_GAP = 0.16;
export const partnerId = (guestId: string) => `${guestId}~p`;

export type FloorColorPair = readonly [string, string];

/** Bảng màu riêng của từng tầng. */
export interface FloorPalette {
  readonly corridor: FloorColorPair;
  readonly lobby: FloorColorPair;
  readonly locked: FloorColorPair;
  readonly wall: string;
  readonly partition: string;
  readonly trim: string;
  readonly partitionTrim: string;
  readonly slab: string;
  /** Màu đèn trần. */
  readonly light: string;
  /** Màu vệt sáng trên sàn khi tối. */
  readonly glow: string;
}

type PuppetEvent = 'bow' | 'cheer' | 'hop' | 'stomp';

export interface AgentView {
  readonly puppet: Puppet;
  readonly label: Label;
  readonly target: THREE.Vector3;
  facing: number;
  hidden: boolean;
  lying: boolean;
  seated: boolean;
  walking: boolean;
  spawned: boolean;
  action: RigAction;
  mood: Mood;
  lastState: string;
  /** Sự kiện vừa phát khi đổi trạng thái (để người đi cùng làm theo). */
  lastEvent: PuppetEvent | null;
  /** Vị trí đang trôi dần tới `target` (trước khi cộng nhịp nhún). */
  readonly current: THREE.Vector3;
  /** Nhún theo nhịp tại chỗ (lên xuống + nhấp tới trước theo hướng mặt); `null` = đứng yên. */
  rhythm: Rhythm | null;
}

export interface Rhythm {
  /** Biên độ lên xuống (đơn vị ô). */
  readonly lift: number;
  /** Biên độ nhấp tới theo hướng mặt. */
  readonly thrust: number;
  /** Nhịp (rad/giây). */
  readonly speed: number;
  readonly phase: number;
}

export abstract class UpperFloor3D {
  readonly group = new THREE.Group();
  protected readonly structure = new THREE.Group();
  protected readonly tiles = new THREE.Group();
  protected readonly roomsLayer = new THREE.Group();
  protected readonly agentsLayer = new THREE.Group();
  protected readonly lights: THREE.PointLight[] = [];
  protected readonly lampShade = uniqueMat('#ffe0a3', { emissive: '#ffb142' });
  private readonly floorGlow: THREE.MeshBasicMaterial;
  private readonly highlight = new THREE.Color('#ffeaa7');
  private readonly selectedColor = new THREE.Color('#fdcb6e');

  private key = '';
  protected size: GridSize | null = null;
  protected layout: HotelLayout | null = null;
  private tileMeshes: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>[] = [];
  protected tileBase: THREE.Color[] = [];
  /** Phòng của từng ô (theo chỉ số y * width + x), để tô cả phòng khi rê chuột. */
  private tileRoom: (string | null)[] = [];
  private hoverIndex = -1;
  protected selectedRoom: string | null = null;
  protected readonly agents = new Map<string, AgentView>();

  protected constructor(
    readonly floorY: number,
    protected readonly labelLayer: number,
    protected readonly palette: FloorPalette,
  ) {
    this.floorGlow = glowMaterial(palette.glow);
    this.group.position.y = floorY;
    this.group.add(this.structure, this.tiles, this.roomsLayer, this.agentsLayer);
  }

  get pickables(): THREE.Object3D[] {
    return [this.tiles];
  }

  /** Dựng lại nhân vật (ví dụ khi mô hình Kenney vừa tải xong); lần đồng bộ sau tạo lại. */
  rebuildAgents(): void {
    for (const [id, view] of this.agents) this.removeAgent(id, view);
  }

  setLightsVisible(visible: boolean): void {
    for (const light of this.lights) light.visible = visible;
  }

  setHover(tile: TileRef | null): void {
    this.hoverIndex = tile && this.size ? tile.y * this.size.width + tile.x : -1;
  }

  syncSky(darkness: number): void {
    for (const light of this.lights) light.intensity = THREE.MathUtils.lerp(0.6, 2.6, darkness);
    this.lampShade.emissiveIntensity = THREE.MathUtils.lerp(0.2, 2, darkness);
    this.floorGlow.opacity = THREE.MathUtils.lerp(0, 0.3, darkness);
  }

  /** Tâm phòng (toạ độ thế giới), để hiệu ứng xu bay xuất phát đúng chỗ. */
  roomCenter(roomId: string): THREE.Vector3 | null {
    const slot = this.layout?.rooms.find((r) => r.id === roomId);
    if (!slot || !this.size) return null;
    const c = tileCenter(this.size, slot.x + (slot.width - 1) / 2, slot.y + (slot.height - 1) / 2);
    c.y = this.floorY + 0.8;
    return c;
  }

  /** Dựng lại tầng khi kích thước sàn hoặc trạng thái xây đổi. Trả về `true` nếu vừa dựng. */
  protected ensureBuilt(size: GridSize, built: boolean): boolean {
    const key = `${size.width}x${size.height}:${built ? 1 : 0}`;
    if (key === this.key) return false;
    this.key = key;
    this.size = { ...size };
    this.layout = hotelLayout(size);
    this.build(this.size, this.layout, built);
    return true;
  }

  // ---------------------------------------------------------------- Phần riêng của từng tầng

  /** Nhãn công trường khi chưa xây. */
  protected abstract readonly constructionText: string;
  /** Sảnh cột 0 và đồ trang trí chung (sau khi đã có tường + vách). */
  protected abstract buildLobby(size: GridSize, layout: HotelLayout): void;
  /** Hoạt cảnh riêng của phòng mỗi khung hình. */
  protected abstract animateRooms(t: number, dt: number, calm: boolean): void;

  /** Mã nhóm để tô sáng khi rê chuột/chọn (nhiều phòng gộp chung một mã); `null` = không chọn được. */
  protected roomGroup(slot: RoomSlot): string | null {
    return slot.id;
  }

  /** Ô cửa ra hành lang của phòng (chừa trống ở vách dưới); `null` = vách kín. */
  protected roomDoor(slot: RoomSlot): Point | null {
    return slot.door;
  }

  /** Các đoạn vách dọc bỏ trống (cửa thông giữa hai phòng), khoá `${x}:${y}` = vách tại cột x, hàng y. */
  protected wallOpenings(_layout: HotelLayout): ReadonlySet<string> {
    return new Set();
  }

  // ---------------------------------------------------------------- Dựng tầng

  /** Xoá nội thất phòng (lớp con giữ thêm dữ liệu riêng thì xoá theo). */
  protected clearRooms(): void {
    for (const child of [...this.roomsLayer.children]) removeWithLabels(child);
  }

  private build(size: GridSize, layout: HotelLayout, built: boolean): void {
    // Gỡ kèm nhãn HTML (nhãn con không tự gỡ khi gỡ vật cha).
    this.clearRooms();
    for (const child of [...this.structure.children]) removeWithLabels(child);
    for (const [id, view] of this.agents) this.removeAgent(id, view);
    this.tiles.clear();
    this.lights.length = 0;
    this.tileMeshes = [];
    this.tileBase = [];
    this.tileRoom = [];
    const { width: w, height: h } = size;
    const { palette } = this;

    // Sàn bê tông dày (cũng là trần tầng dưới).
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.16, h + 0.3), mat(palette.slab));
    slab.position.y = -0.08;
    slab.receiveShadow = true;
    this.structure.add(slab);

    const tileGeo = new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const room = built ? layout.rooms.find((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) : undefined;
        const material = new THREE.MeshStandardMaterial({ color: '#cccccc', roughness: 0.8 });
        const mesh = new THREE.Mesh(tileGeo, material);
        mesh.position.copy(tileCenter(size, x, y));
        mesh.position.y = 0.002;
        mesh.receiveShadow = true;
        mesh.userData.tile = { x, y } satisfies TileRef;
        this.tiles.add(mesh);
        this.tileMeshes.push(mesh);
        this.tileRoom.push(room ? this.roomGroup(room) : null);
        const pair = !built ? palette.locked : x === 0 ? palette.lobby : room ? palette.locked : palette.corridor;
        const base = new THREE.Color((x + y) % 2 ? pair[1] : pair[0]);
        this.tileBase.push(base);
        material.color.copy(base);
      }
    }

    this.buildOuterWalls(size, layout);
    if (!built) {
      // Chưa xây: sàn trống kèm biển công trường.
      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0.6, 0);
      this.structure.add(anchor);
      new Label(anchor, 0, 'l3d', this.labelLayer).set(`<span class="l3d-chip l3d-chip--warn">${this.constructionText}</span>`);
      return;
    }
    this.buildPartitions(size, layout);
    this.buildLobby(size, layout);

    // Đèn trần ẩn (bật cả ngày, sáng hơn khi tối) + vệt sáng giả trên sàn.
    for (const fx of [0.3, 0.75]) {
      const light = new THREE.PointLight(palette.light, 0, Math.max(w, h) * 0.9, 1.1);
      light.position.set(-w / 2 + w * fx, 2.3, 0);
      this.structure.add(light);
      this.lights.push(light);
      const pool = lightPool(this.floorGlow, Math.max(w, h) * 0.28);
      pool.position.set(light.position.x, 0.005, 0);
      this.structure.add(pool);
    }
  }

  protected wall(sx: number, sy: number, sz: number, material: THREE.Material, x: number, y: number, z: number, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    this.structure.add(m);
    return m;
  }

  /** Tường sau cao có cửa sổ, tường bên thấp + kính (tường trái chừa cửa ra cầu thang), lan can phía trước. */
  private buildOuterWalls(size: GridSize, layout: HotelLayout): void {
    const { width: w, height: h } = size;
    const wallMat = mat(this.palette.wall);
    const trim = mat(this.palette.trim);
    const glass = new THREE.MeshStandardMaterial({ color: '#d6f0ff', transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false });

    this.wall(w + 0.3, BACK_WALL_HEIGHT, 0.15, wallMat, 0, BACK_WALL_HEIGHT / 2, -h / 2 - 0.075);
    for (const fx of [0.25, 0.75]) {
      const win = this.wall(1.1, 0.8, 0.03, mat('#a8dcff', { emissive: '#000000' }), -w / 2 + w * fx, 1.6, -h / 2 + 0.01, false);
      win.castShadow = false;
      this.wall(1.2, 0.9, 0.02, trim, win.position.x, 1.6, -h / 2 - 0.005, false);
    }

    const landingZ = tileCenter(size, layout.landing.x, layout.landing.y).z;
    for (const side of [-1, 1]) {
      const x = side * (w / 2 + 0.075);
      // Tường trái chừa ô đầu cầu thang (cửa ra cầu thang ngoài).
      const end = side < 0 ? landingZ - 0.5 : h / 2 + 0.15;
      const start = -h / 2 - 0.15;
      const mid = (start + end) / 2;
      const span = end - start;
      this.wall(0.15, OUTER_LOW, span, wallMat, x, OUTER_LOW / 2, mid);
      this.wall(0.04, OUTER_GLASS_TOP - OUTER_LOW, span, glass, x, (OUTER_LOW + OUTER_GLASS_TOP) / 2, mid, false);
      this.wall(0.15, OUTER_TOP - OUTER_GLASS_TOP, h + 0.3, wallMat, x, (OUTER_GLASS_TOP + OUTER_TOP) / 2, 0);
      this.wall(0.2, 0.06, h + 0.34, trim, x, OUTER_TOP, 0);
      this.wall(0.22, 0.05, span, trim, x, OUTER_LOW, mid);
    }
    const door = doorModel();
    door.position.set(-w / 2, 0, landingZ);
    this.structure.add(door);

    // Lan can phía trước (thấp để camera nhìn vào được).
    this.wall(w + 0.3, 0.45, 0.08, wallMat, 0, 0.225, h / 2 + 0.11);
    this.wall(w + 0.34, 0.05, 0.14, trim, 0, 0.47, h / 2 + 0.11);
  }

  /**
   * Vách ngăn giữa các phòng: gom các cạnh ô (bỏ trùng), nối các đoạn liền nhau thành một
   * khối, chừa ô cửa ở cạnh dưới mỗi phòng. Cạnh trùng tường ngoài thì bỏ.
   */
  private buildPartitions(size: GridSize, layout: HotelLayout): void {
    const { width: w, height: h } = size;
    const horizontal = new Map<number, Set<number>>(); // y → các ô x có cạnh
    const vertical = new Map<number, Set<number>>(); // x → các ô y có cạnh
    const addH = (y: number, x: number) => (y > 0 && y < h ? (horizontal.get(y) ?? horizontal.set(y, new Set()).get(y)!).add(x) : undefined);
    const addV = (x: number, y: number) => (x > 0 && x < w ? (vertical.get(x) ?? vertical.set(x, new Set()).get(x)!).add(y) : undefined);
    const openings = this.wallOpenings(layout);
    for (const r of layout.rooms) {
      const door = this.roomDoor(r);
      for (let x = r.x; x < r.x + r.width; x++) {
        addH(r.y, x);
        if (x !== door?.x) addH(r.y + r.height, x);
      }
      for (let y = r.y; y < r.y + r.height; y++) {
        for (const x of [r.x, r.x + r.width]) if (!openings.has(`${x}:${y}`)) addV(x, y);
      }
    }
    const wallMat = mat(this.palette.partition);
    const trim = mat(this.palette.partitionTrim);
    const runs = (cells: Set<number>) => {
      const sorted = [...cells].sort((a, b) => a - b);
      const result: [number, number][] = [];
      for (const c of sorted) {
        const last = result[result.length - 1];
        if (last && last[1] === c) last[1] = c + 1;
        else result.push([c, c + 1]);
      }
      return result;
    };
    for (const [y, cells] of horizontal) {
      for (const [a, b] of runs(cells)) {
        const x = (a + b) / 2 - w / 2;
        this.wall(b - a + 0.07, PARTITION_HEIGHT, 0.07, wallMat, x, PARTITION_HEIGHT / 2, y - h / 2);
        this.wall(b - a + 0.09, 0.04, 0.11, trim, x, PARTITION_HEIGHT, y - h / 2, false);
      }
    }
    for (const [x, cells] of vertical) {
      for (const [a, b] of runs(cells)) {
        const z = (a + b) / 2 - h / 2;
        this.wall(0.07, PARTITION_HEIGHT, b - a + 0.07, wallMat, x - w / 2, PARTITION_HEIGHT / 2, z);
        this.wall(0.11, 0.04, b - a + 0.09, trim, x - w / 2, PARTITION_HEIGHT, z, false);
      }
    }
  }

  /** Tô màu sàn một phòng theo trạng thái (chưa mở / hạng). */
  protected paintRoomFloor(slot: RoomSlot, size: GridSize, colors: FloorColorPair): void {
    for (let y = slot.y; y < slot.y + slot.height; y++) {
      for (let x = slot.x; x < slot.x + slot.width; x++) {
        const base = this.tileBase[y * size.width + x];
        base?.set((x + y) % 2 ? colors[1] : colors[0]);
      }
    }
  }

  // ---------------------------------------------------------------- Nhân vật

  protected removeAgent(id: string, view: AgentView): void {
    view.puppet.dispose();
    removeWithLabels(view.puppet.root);
    this.agents.delete(id);
  }

  protected removeAllAgents(): void {
    for (const [id, view] of this.agents) this.removeAgent(id, view);
  }

  protected agent(id: string, kind: CharacterKind): AgentView {
    let view = this.agents.get(id);
    if (view) return view;
    const puppet = createPuppet(kind, id);
    this.agentsLayer.add(puppet.root);
    view = {
      puppet,
      label: new Label(puppet.root, LABEL_Y, 'l3d', this.labelLayer),
      target: new THREE.Vector3(),
      facing: 0,
      hidden: false,
      lying: false,
      seated: false,
      walking: false,
      spawned: false,
      action: 'idle',
      mood: 'neutral',
      lastState: '',
      lastEvent: null,
      current: new THREE.Vector3(),
      rhythm: null,
    };
    this.agents.set(id, view);
    return view;
  }

  /** Gỡ nhân vật không còn trong danh sách `alive`. */
  protected pruneAgents(alive: ReadonlySet<string>): void {
    for (const [id, view] of this.agents) if (!alive.has(id)) this.removeAgent(id, view);
  }

  protected place(view: AgentView, pos: THREE.Vector3, facing: number | null): void {
    view.target.copy(pos);
    if (!view.spawned) {
      view.puppet.root.position.copy(pos);
      view.current.copy(pos);
      view.spawned = true;
    }
    if (facing !== null) view.facing = facing;
  }

  protected facingFrom(agent: { pos: TileRef; path: readonly TileRef[] }): number | null {
    const next = agent.path[0];
    if (!next) return null;
    const dx = next.x - agent.pos.x;
    const dz = next.y - agent.pos.y;
    return Math.abs(dx) < 0.01 && Math.abs(dz) < 0.01 ? null : Math.atan2(dx, dz);
  }

  /** Đổi trạng thái hiển thị; phát sự kiện (nhảy, reo…) nếu cặp `trước>sau` có trong `events`. */
  protected transition(view: AgentView, state: string, events: Readonly<Record<string, PuppetEvent>>): void {
    if (view.lastState !== state) {
      const event = view.lastState ? (events[`${view.lastState}>${state}`] ?? null) : null;
      if (event) view.puppet.trigger(event);
      view.lastEvent = event;
    }
    view.lastState = state;
  }

  /** Hai người đứng/đi cạnh nhau: dời người dẫn sang phải, người kia sang trái hướng mặt. */
  protected placePartner(lead: AgentView, partner: AgentView, center: THREE.Vector3): void {
    const rightX = Math.cos(lead.facing);
    const rightZ = -Math.sin(lead.facing);
    lead.target.set(center.x + rightX * COUPLE_GAP, center.y, center.z + rightZ * COUPLE_GAP);
    const spot = new THREE.Vector3(center.x - rightX * COUPLE_GAP, center.y, center.z - rightZ * COUPLE_GAP);
    if (!partner.spawned) {
      // Lần đầu: đặt người dẫn đúng chỗ luôn (place() đã đặt ở tâm ô).
      lead.puppet.root.position.copy(lead.target);
      lead.current.copy(lead.target);
    }
    this.place(partner, spot, lead.facing);
    this.copyPose(lead, partner);
  }

  /** Người đi cùng làm theo người dẫn (dáng, tâm trạng, nhún nhảy khi có sự kiện). */
  protected copyPose(lead: AgentView, partner: AgentView): void {
    partner.walking = lead.walking;
    partner.hidden = lead.hidden;
    partner.lying = lead.lying;
    partner.seated = lead.seated;
    partner.action = lead.action;
    partner.mood = lead.mood;
    if (partner.lastState !== lead.lastState) {
      partner.lastState = lead.lastState;
      if (lead.lastEvent) partner.puppet.trigger(lead.lastEvent);
    }
  }

  // ---------------------------------------------------------------- Mỗi khung hình

  animate(now: number, dt: number, calm: boolean): void {
    const t = now / 1000;
    const follow = 1 - Math.exp(-FOLLOW_RATE * dt);
    for (const view of this.agents.values()) {
      const root = view.puppet.root;
      root.visible = !view.hidden;
      if (view.hidden) continue;
      view.current.lerp(view.target, follow);
      root.position.copy(view.current);
      const r = view.rhythm;
      if (r && !calm) {
        const beat = Math.sin(t * r.speed + r.phase);
        root.position.y += Math.abs(beat) * r.lift;
        root.position.x += Math.sin(view.facing) * beat * r.thrust;
        root.position.z += Math.cos(view.facing) * beat * r.thrust;
      }
      let diff = view.facing - root.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const turn = diff * Math.min(1, dt * 12);
      root.rotation.y += turn;
      // Nằm xuống giường / ngồi dậy.
      root.rotation.x += ((view.lying ? -Math.PI / 2 : 0) - root.rotation.x) * Math.min(1, dt * 8);
      const moving = view.walking || view.current.distanceToSquared(view.target) > 0.0004;
      view.puppet.update({
        moving: moving && !view.lying,
        seated: view.seated,
        action: view.action,
        mood: view.mood,
        lookAt: null,
        turnRate: dt > 0 ? turn / dt : 0,
        dt,
        t,
        calm,
      });
    }

    this.animateRooms(t, dt, calm);

    const hoverRoom = this.hoverIndex >= 0 ? (this.tileRoom[this.hoverIndex] ?? null) : null;
    this.tileMeshes.forEach((mesh, i) => {
      const base = this.tileBase[i];
      if (!base) return;
      const color = mesh.material.color.copy(base);
      const room = this.tileRoom[i] ?? null;
      if (room && room === this.selectedRoom) color.lerp(this.selectedColor, 0.45);
      if (i === this.hoverIndex || (room && room === hoverRoom)) color.lerp(this.highlight, 0.4);
    });
  }
}
