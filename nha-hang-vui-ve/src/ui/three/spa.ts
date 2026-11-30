import * as THREE from 'three';
import type { GridSize } from '../../game/grid';
import type { HotelLayout, RoomSlot } from '../../game/hotel/layout';
import { SPA_PATIENCE_MS } from '../../game/spa/config';
import { bedTiles, spaSuites, suiteOpening, tubSpot, type SpaSuite } from '../../game/spa/layout';
import type { GameState, Spa, SpaCabin, SpaGuest, Therapist } from '../../game/state';
import { esc } from '../format';
import type { UiState } from '../render';
import { pottedPlant, sofa } from './hotel-models';
import { tileCenter } from './interior';
import { Label, SPA_LABEL_LAYER } from './label';
import { uniqueMat } from './models';
import { romanceLine, spaLine, specialLine } from './romance-lines';
import { bambooPot, candles, hotStones, jacuzzi, massageTable, pebbleFountain, privacyScreen, shower, TABLE_LENGTH, TABLE_TOP, splashDrops, steamPuffs, teaCounter, towelHeap, towelShelf, WATER_TOP } from './spa-models';
import { LABEL_Y, partnerId, UpperFloor3D, type AgentView, type FloorColorPair, type Rhythm } from './upper-floor';

/**
 * Tầng 3 spa (3D). Cùng khung phòng với tầng 2, nâng lên FLOOR3_Y; từng cặp phòng gộp thành
 * một suite (game/spa/layout.ts):
 *   - Phòng massage: hai giường ở hàng trong cùng, vách ngăn shoji ở giữa. Khách nữ nằm giường
 *     trái (KTV nam đứng phía ngoài), khách nam nằm giường phải (KTV nữ đứng phía ngoài).
 *   - Phòng tắm: bồn sục bầu dục rộng gần hai ô, vòi sen, kệ khăn; không có cửa ra hành lang,
 *     thông sang phòng massage qua một ô trống trên vách.
 */

export const FLOOR3_Y = 6.3;

const CABIN_COLORS: Readonly<Record<'locked' | SpaCabin['tier'], FloorColorPair>> = {
  locked: ['#a4a4a4', '#959595'],
  massage: ['#e6d5b8', '#dccaa9'],
  stone: ['#a68a6d', '#9c8063'],
  jacuzzi: ['#e8c4cf', '#dfb7c3'],
};
/** Sàn phòng tắm: gạch men xanh nhạt (VIP: đá cẩm thạch hồng). */
const BATH_COLORS: Readonly<Record<SpaCabin['tier'], FloorColorPair>> = {
  massage: ['#bfe3e0', '#b2dad6'],
  stone: ['#9fc9c4', '#93bfba'],
  jacuzzi: ['#f3dfe5', '#ead2da'],
};

interface CabinView {
  readonly group: THREE.Group;
  readonly label: Label;
  key: string;
  /** Bọt bồn sục (sủi khi có khách). */
  bubbles: THREE.Group | null;
  /** Khăn trùm trên hai giường khi đang làm dịch vụ đặc biệt (nhún nhảy mỗi khung hình). */
  heaps: THREE.Object3D[];
  /** Cảnh "bận" trong bồn: mặt nước dập dềnh, nước bắn, hơi nước (chỉ có khi đang tắm). */
  bath: { readonly water: THREE.Mesh; readonly splash: THREE.Group; readonly steam: THREE.Group } | null;
}

/** Nhịp nhún của cặp đôi trong bồn: nữ ngồi trên lòng nam nhún mạnh, nam nhấp ngược pha. */
const BATH_RHYTHM_HER: Rhythm = { lift: 0.06, thrust: 0.025, speed: 7.5, phase: 0 };
const BATH_RHYTHM_HIM: Rhythm = { lift: 0.02, thrust: 0.03, speed: 7.5, phase: Math.PI / 2 };

type Stage = '' | 'massage' | 'special' | 'bath';

/** Tâm hai giường massage (toạ độ cục bộ của tầng): [trái (khách nữ), phải (khách nam)]. */
function bedSpots(size: GridSize, suite: SpaSuite): [THREE.Vector3, THREE.Vector3] {
  const [l, r] = bedTiles(suite);
  const left = tileCenter(size, l.x, l.y);
  const right = tileCenter(size, r.x, r.y);
  const z = left.z - 0.5 + TABLE_LENGTH / 2 + 0.05;
  // Dịch hai giường vào gần vách ngăn để phía ngoài đủ chỗ cho kỹ thuật viên đứng.
  return [new THREE.Vector3(left.x + 0.06, 0, z), new THREE.Vector3(right.x - 0.06, 0, z)];
}

/** Khoảng cách từ tâm giường tới chỗ kỹ thuật viên đứng (phía ngoài giường, xa vách ngăn). */
const THERAPIST_SIDE = 0.38;
/** Bồn phòng tắm rộng gấp bấy nhiêu lần theo chiều ngang. */
const TUB_STRETCH = 1.75;

/** Tâm bồn sục: giữa hai ô hàng trong cùng của phòng tắm. */
function tubCenter(size: GridSize, suite: SpaSuite): THREE.Vector3 {
  const spot = tubSpot(suite);
  const c = tileCenter(size, spot.x - 0.5, spot.y);
  c.z += 0.02;
  return c;
}

export class Spa3D extends UpperFloor3D {
  protected readonly constructionText = '🏗️ Tầng 3 spa chưa xây';
  private readonly cabins = new Map<string, CabinView>();
  private readonly flame = uniqueMat('#ffb142', { emissive: '#ff9f43' });
  /** Độ sáng nến theo giờ trong ngày (trước khi lập loè). */
  private flameBase = 1;

  constructor() {
    super(FLOOR3_Y, SPA_LABEL_LAYER, {
      corridor: ['#d9cbb3', '#cfc0a6'],
      lobby: ['#e3ece0', '#d6e2d2'],
      locked: CABIN_COLORS.locked,
      wall: '#e8efe6',
      partition: '#f3eee2',
      trim: '#5d7052',
      partitionTrim: '#7cb342',
      slab: '#7d6f60',
      light: '#ffd9b3',
      glow: '#ff9f6b',
    });
  }

  override syncSky(darkness: number): void {
    super.syncSky(darkness);
    this.flameBase = THREE.MathUtils.lerp(0.6, 2.4, darkness);
  }

  protected override clearRooms(): void {
    super.clearRooms();
    this.cabins.clear();
  }

  /** Hai phòng của một suite tô sáng cùng nhau; phòng lẻ không thuộc suite thì không chọn được. */
  protected override roomGroup(slot: RoomSlot): string | null {
    return this.layout ? (spaSuites(this.layout).find((s) => s.massage === slot || s.bath === slot)?.id ?? null) : null;
  }

  /** Phòng tắm không có cửa ra hành lang (chỉ vào từ phòng massage). */
  protected override roomDoor(slot: RoomSlot): { x: number; y: number } | null {
    return this.layout && spaSuites(this.layout).some((s) => s.bath === slot) ? null : slot.door;
  }

  /** Cửa thông giữa phòng massage và phòng tắm của mỗi suite. */
  protected override wallOpenings(layout: HotelLayout): ReadonlySet<string> {
    return new Set(spaSuites(layout).map((s) => `${s.bath.x}:${suiteOpening(s)[1].y}`));
  }

  sync(state: GameState, ui: UiState): void {
    this.ensureBuilt(state.size, state.spa !== null);
    this.selectedRoom = ui.view === 'spa' ? ui.inspectRoomId : null;
    const spa = state.spa;
    if (!spa || !this.layout || !this.size) {
      this.removeAllAgents();
      return;
    }
    this.syncCabins(spa, this.layout, this.size, ui);
    this.syncAgents(spa, this.layout, this.size);
  }

  // ---------------------------------------------------------------- Dựng tầng

  /** Sảnh cột 0: quầy trà thảo mộc, bể cuội, tre, ghế chờ. */
  protected buildLobby(size: GridSize, layout: HotelLayout): void {
    const desk = teaCounter();
    desk.position.copy(tileCenter(size, layout.desk.x, layout.desk.y));
    desk.position.x -= 0.2;
    this.structure.add(desk);
    const signAnchor = new THREE.Object3D();
    signAnchor.position.copy(tileCenter(size, layout.desk.x, layout.desk.y));
    signAnchor.position.y = 1.5;
    this.structure.add(signAnchor);
    new Label(signAnchor, 0, 'l3d', this.labelLayer).set('<span class="l3d-name l3d-name--therapist">🌿 Spa thư giãn</span>');

    for (let y = 0; y < layout.desk.y; y++) {
      const c = tileCenter(size, 0, y);
      const piece = y % 3 === 0 ? pebbleFountain() : y % 3 === 1 ? bambooPot() : sofa('#81b29a');
      piece.position.set(c.x - 0.1, 0, c.z);
      piece.rotation.y = Math.PI / 2;
      this.structure.add(piece);
    }
  }

  // ---------------------------------------------------------------- Phòng trị liệu

  private syncCabins(spa: Spa, layout: HotelLayout, size: GridSize, ui: UiState): void {
    const now = Date.now();
    for (const suite of spaSuites(layout)) {
      const cabin = spa.cabins[suite.id];
      let view = this.cabins.get(suite.id);
      if (!view) {
        const group = new THREE.Group();
        this.roomsLayer.add(group);
        const labelAnchor = new THREE.Object3D();
        const { massage, bath } = suite;
        const center = tileCenter(size, (massage.x + bath.x + bath.width - 1) / 2, massage.y + (massage.height - 1) / 2);
        labelAnchor.position.set(center.x, LABEL_Y, center.z);
        this.roomsLayer.add(labelAnchor);
        view = { group, label: new Label(labelAnchor, 0, 'l3d l3d--item', this.labelLayer), key: '', bubbles: null, heaps: [], bath: null };
        this.cabins.set(suite.id, view);
      }
      const guest = cabin?.guestId ? spa.guests.find((g) => g.id === cabin.guestId) : undefined;
      const phase = guest?.phase.kind;
      const stage: Stage = phase === 'massage' ? (guest?.special ? 'special' : 'massage') : phase === 'bathing' ? 'bath' : '';
      const key = cabin ? `${cabin.tier}|${cabin.dirty ? 1 : 0}|${stage}` : 'locked';
      if (view.key !== key) {
        view.key = key;
        view.group.clear();
        view.bubbles = null;
        view.heaps = [];
        view.bath = null;
        if (cabin) this.furnish(view, suite, size, cabin, stage);
        this.paintRoomFloor(suite.massage, size, CABIN_COLORS[cabin ? cabin.tier : 'locked']);
        this.paintRoomFloor(suite.bath, size, cabin ? BATH_COLORS[cabin.tier] : CABIN_COLORS.locked);
      }
      const parts: string[] = [];
      if (!cabin) parts.push('<span class="l3d-chip">🔒</span>');
      else if (cabin.dirty) parts.push('<span class="l3d-chip l3d-chip--bill">🧺 Thay khăn, xả bồn</span>');
      else if (stage === 'massage') {
        const line = spaLine(suite.id, now);
        if (line) parts.push(`<span class="l3d-bubble l3d-bubble--love l3d-bubble--${line.speaker}">${esc(line.text)}</span>`);
        parts.push('<span class="l3d-chip l3d-chip--spa">💆 Massage tinh dầu</span>');
      } else if (stage === 'special') {
        // Dịch vụ đặc biệt: khăn trùm, chỉ nghe thoại vọng ra (bộ thoại riêng).
        const line = specialLine(suite.id, now);
        if (line) parts.push(`<span class="l3d-bubble l3d-bubble--love l3d-bubble--${line.speaker}">${esc(line.text)}</span>`);
        parts.push('<span class="l3d-hearts">💕</span><span class="l3d-chip l3d-chip--love">🔞 Dịch vụ đặc biệt · 🚫 Đừng làm phiền</span>');
      } else if (stage === 'bath') {
        // Tắm sục riêng tư: dùng chung thoại "bận" với phòng khách sạn.
        const line = romanceLine(`spa:${suite.id}`, now);
        if (line) parts.push(`<span class="l3d-bubble l3d-bubble--love l3d-bubble--${line.speaker}">${esc(line.text)}</span>`);
        parts.push('<span class="l3d-hearts">💕</span><span class="l3d-chip l3d-chip--love">🛁 Tắm sục · 🚫 Đừng làm phiền</span>');
      } else if (phase === 'waiting') parts.push('<span class="l3d-chip l3d-chip--warn">⏳ Chờ đủ 2 KTV</span>');
      for (const f of ui.roomFloaters) {
        if (f.floor === 'spa' && f.roomId === suite.id && f.expiresAt > now) parts.push(`<span class="l3d-floater">+${esc(f.amount)}🪙</span>`);
      }
      view.label.set(parts.join(''), 'l3d l3d--item');
    }
  }

  /**
   * Bày nội thất suite theo hạng. Phòng massage: hai giường, vách ngăn ở giữa, nến, cây.
   * Phòng tắm: bồn sục bầu dục, vòi sen, kệ khăn.
   */
  private furnish(view: CabinView, suite: SpaSuite, size: GridSize, cabin: SpaCabin, stage: Stage): void {
    const { group } = view;
    const { massage, bath } = suite;
    const spots = bedSpots(size, suite);
    for (const spot of spots) {
      const table = massageTable(cabin.tier, cabin.dirty);
      table.position.copy(spot);
      group.add(table);
      if (stage === 'special') {
        // Khách và kỹ thuật viên chui dưới khăn (nhân vật được ẩn đi).
        const heap = towelHeap();
        heap.position.set(spot.x, TABLE_TOP, spot.z + 0.04);
        group.add(heap);
        view.heaps.push(heap);
      } else if (stage === 'massage' && cabin.tier === 'stone') {
        // Đá nóng đặt dọc lưng khách đang nằm.
        const stones = hotStones();
        stones.position.set(spot.x, TABLE_TOP + 0.17, spot.z + 0.1);
        group.add(stones);
      }
    }
    // Vách ngăn giữa hai giường: ngay trên đường ranh hai ô, dài bằng giường.
    const screen = privacyScreen(TABLE_LENGTH + 0.1);
    screen.position.set((spots[0].x + spots[1].x) / 2, 0, spots[0].z);
    group.add(screen);
    for (const spot of spots) {
      const lit = candles(this.flame);
      lit.position.set(spot.x + (spot === spots[0] ? -0.36 : 0.36), 0, spot.z - TABLE_LENGTH / 2 + 0.08);
      lit.scale.setScalar(0.8);
      group.add(lit);
    }
    if (massage.height >= 3 && cabin.tier !== 'massage') {
      const plant = cabin.tier === 'jacuzzi' ? pottedPlant() : bambooPot();
      const front = tileCenter(size, massage.x + 1, massage.y + massage.height - 1);
      plant.position.set(front.x + 0.25, 0, front.z + 0.2);
      group.add(plant);
    }

    const tub = jacuzzi(cabin.dirty, cabin.tier === 'jacuzzi', TUB_STRETCH);
    tub.group.position.copy(tubCenter(size, suite));
    tub.bubbles.visible = stage === 'bath';
    group.add(tub.group);
    view.bubbles = tub.bubbles;
    if (stage === 'bath') {
      // Nước bắn và hơi nước quanh chỗ cặp đôi ngồi.
      const splash = splashDrops();
      const steam = steamPuffs();
      for (const fx of [splash, steam]) {
        fx.position.copy(tub.group.position);
        group.add(fx);
      }
      view.bath = { water: tub.water, splash, steam };
    }
    const corner = tileCenter(size, bath.x + bath.width - 1, bath.y + bath.height - 1);
    if (bath.height >= 3) {
      const rain = shower();
      rain.position.set(corner.x + 0.2, 0, corner.z + 0.2);
      group.add(rain);
    }
    const shelf = towelShelf();
    const shelfTile = tileCenter(size, bath.x + bath.width - 1, bath.y + 1);
    shelf.position.set(shelfTile.x + 0.32, 0, shelfTile.z + (bath.height >= 3 ? 0 : 0.2));
    shelf.rotation.y = -Math.PI / 2;
    group.add(shelf);
    if (cabin.tier === 'jacuzzi') {
      const lit = candles(this.flame);
      const c = tubCenter(size, suite);
      lit.position.set(c.x, 0, c.z - 0.44);
      group.add(lit);
    }
  }

  // ---------------------------------------------------------------- Nhân vật

  private syncAgents(spa: Spa, layout: HotelLayout, size: GridSize): void {
    const alive = new Set<string>();
    for (const guest of spa.guests) {
      alive.add(guest.id);
      alive.add(partnerId(guest.id));
      // Người dẫn là khách nam, người đi cùng là khách nữ.
      this.updateGuest(this.agent(guest.id, 'man'), this.agent(partnerId(guest.id), 'woman'), guest, layout, size);
    }
    // Phòng đang làm dịch vụ đặc biệt: kỹ thuật viên ở đó "biến" dưới khăn cùng khách.
    const special = new Set(spa.guests.filter((g) => g.special && g.phase.kind === 'massage').map((g) => g.cabinId));
    for (const member of spa.staff) {
      alive.add(member.id);
      this.updateTherapist(this.agent(member.id, member.gender === 'female' ? 'receptionist' : 'masseur'), member, layout, size, special);
    }
    this.pruneAgents(alive);
  }

  /**
   * Cặp đôi: đi cạnh nhau ngoài hành lang; massage thì nằm sấp mỗi người một giường (nam bên
   * phải, nữ bên trái); tắm sục thì ngồi đối mặt nhau trong bồn.
   */
  private updateGuest(view: AgentView, partner: AgentView, guest: SpaGuest, layout: HotelLayout, size: GridSize): void {
    const { phase } = guest;
    const pos = tileCenter(size, guest.pos.x, guest.pos.y);
    view.walking = guest.path.length > 0;
    view.hidden = phase.kind === 'climbing';
    view.lying = false;
    view.seated = false;
    view.action = 'idle';
    view.mood = 'happy';
    view.rhythm = null;
    partner.rhythm = null;
    let bubble = '';
    let facing = this.facingFrom(guest);

    if (phase.kind === 'to-cabin') bubble = '😌🌿';
    else if (phase.kind === 'to-tub') bubble = '😏🛁';
    else if (phase.kind === 'waiting') {
      const impatient = phase.patienceMs < SPA_PATIENCE_MS / 3;
      view.mood = impatient ? 'angry' : 'neutral';
      bubble = impatient ? '😤⏳' : '⏳';
    } else if (phase.kind === 'leaving') {
      view.mood = phase.mood;
      bubble = phase.mood === 'happy' ? '🥰✨' : '😠💢';
    }
    this.transition(view, phase.kind === 'leaving' ? `leaving-${phase.mood}` : phase.kind, {
      'massage>to-tub': 'hop',
      'bathing>leaving-happy': 'cheer',
      'waiting>leaving-angry': 'stomp',
    });

    const slot = spaSuites(layout).find((s) => s.id === guest.cabinId);
    if (slot && (phase.kind === 'waiting' || phase.kind === 'massage')) {
      // Nằm sấp trên giường, đầu về phía vách sau.
      const [left, right] = bedSpots(size, slot);
      for (const spot of [left, right]) spot.set(spot.x, TABLE_TOP + 0.08, spot.z + 0.1);
      view.lying = true;
      // Dịch vụ đặc biệt: cả hai ẩn dưới khăn trùm.
      view.hidden = phase.kind === 'massage' && guest.special === true;
      this.place(view, right, Math.PI);
      this.place(partner, left, Math.PI);
      this.copyPose(view, partner);
    } else if (slot && phase.kind === 'bathing') {
      // Ôm nhau giữa bồn: nam ngồi ngâm tới vai, nữ ngồi trên lòng nam, mặt đối mặt, nhún theo nhịp.
      const tub = tubCenter(size, slot);
      view.seated = true;
      this.place(view, new THREE.Vector3(tub.x + 0.12, WATER_TOP - 0.42, tub.z), -Math.PI / 2);
      this.place(partner, new THREE.Vector3(tub.x - 0.07, WATER_TOP - 0.33, tub.z), Math.PI / 2);
      this.copyPose(view, partner);
      view.rhythm = BATH_RHYTHM_HIM;
      partner.rhythm = BATH_RHYTHM_HER;
    } else {
      this.place(view, pos, facing);
      this.placePartner(view, partner, pos);
    }
    view.label.set(
      bubble ? `<span class="l3d-bubble${view.mood === 'angry' ? ' l3d-bubble--angry' : ''}">${bubble}</span>` : '',
      'l3d l3d--agent',
    );
  }

  private updateTherapist(view: AgentView, member: Therapist, layout: HotelLayout, size: GridSize, specialCabins: ReadonlySet<string>): void {
    const pos = tileCenter(size, member.pos.x, member.pos.y);
    let facing = this.facingFrom(member);
    view.walking = member.path.length > 0;
    view.lying = false;
    view.seated = false;
    view.action = 'idle';
    view.mood = 'happy';
    let status = '';
    const task = member.task;
    view.hidden = task?.kind === 'massaging' && specialCabins.has(task.cabinId);
    const slot = task ? spaSuites(layout).find((s) => s.id === task.cabinId) : undefined;
    // KTV nữ phụ trách khách nam (giường phải), KTV nam phụ trách khách nữ (giường trái).
    const side = member.gender === 'female' ? 1 : -1;
    if ((task?.kind === 'massaging' || task?.kind === 'to-massage') && slot && !view.walking) {
      // Đứng phía ngoài giường của khách mình, quay vào giường.
      const [left, right] = bedSpots(size, slot);
      const bed = side > 0 ? right : left;
      pos.set(bed.x + side * THERAPIST_SIDE, 0, bed.z + 0.1);
      facing = -side * (Math.PI / 2);
      if (task.kind === 'massaging') {
        view.action = 'clean';
        view.mood = 'focused';
        status = '✋';
      } else {
        view.action = 'wait';
        status = '🙇';
      }
    } else if (task?.kind === 'towels') {
      view.action = 'clean';
      view.mood = 'focused';
      status = '🧺';
    } else if (!task && !view.walking) {
      // Đứng chờ ở hành lang dọc, quay mặt về phía các phòng.
      facing = Math.PI / 2;
      status = '🍵';
    }
    this.transition(view, task?.kind ?? 'idle', { 'towels>idle': 'hop', 'massaging>idle': 'bow' });
    this.place(view, pos, facing);
    // Nhãn HTML không tự ẩn theo nhân vật: ẩn luôn khi đang dưới khăn.
    view.label.set(
      view.hidden
        ? ''
        : `${status ? `<span class="l3d-bubble">${status}</span>` : ''}<span class="l3d-name l3d-name--therapist${member.gender === 'male' ? ' l3d-name--therapist-m' : ''}">${esc(member.name)}</span>`,
      'l3d l3d--agent',
    );
  }

  // ---------------------------------------------------------------- Mỗi khung hình

  /** Mặt nước dập dềnh theo nhịp, giọt nước bắn lên rơi xuống, hơi nước bốc lên tan dần. */
  private animateBath(fx: NonNullable<CabinView['bath']>, t: number, calm: boolean): void {
    const beat = calm ? 0 : Math.abs(Math.sin(t * 7.5));
    fx.water.position.y = WATER_TOP + beat * 0.025;
    fx.water.rotation.z = calm ? 0 : Math.sin(t * 3.7) * 0.05;
    fx.water.rotation.x = calm ? 0 : Math.cos(t * 3.1) * 0.04;
    fx.splash.visible = !calm;
    fx.splash.children.forEach((drop, i) => {
      // Mỗi giọt một vòng parabol riêng, toả ra quanh chỗ hai người.
      const k = (t * 1.6 + i * 0.37) % 1;
      const a = i * 2.39;
      const reach = 0.12 + k * (0.25 + (i % 4) * 0.05);
      drop.position.set(Math.cos(a) * reach * 1.4, WATER_TOP + 0.05 + Math.sin(k * Math.PI) * (0.18 + (i % 3) * 0.06), Math.sin(a) * reach * 0.7);
    });
    fx.steam.children.forEach((puff, i) => {
      const k = (t * 0.25 + i / fx.steam.children.length) % 1;
      puff.position.set(Math.sin(i * 1.9 + t * 0.6) * 0.3, WATER_TOP + 0.15 + k * 0.9, Math.cos(i * 2.3) * 0.15);
      puff.scale.setScalar(0.6 + k * 1.2 * (1 - k * 0.6));
      puff.visible = k < 0.92;
    });
  }

  protected animateRooms(t: number, _dt: number, calm: boolean): void {
    // Nến lập loè, bọt bồn sục nhấp nhô (sủi mạnh khi cặp đôi đang tắm).
    this.flame.emissiveIntensity = this.flameBase * (calm ? 1 : 0.9 + Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1)) * 0.2);
    for (const cabin of this.cabins.values()) {
      cabin.heaps.forEach((heap, i) => {
        const beat = Math.abs(Math.sin(t * (calm ? 3 : 8.5) + i * 1.3));
        heap.scale.set(1 + beat * 0.05, 1 - beat * 0.25, 1);
        heap.rotation.z = Math.sin(t * 4 + i) * 0.04;
      });
    }
    for (const cabin of this.cabins.values()) if (cabin.bath) this.animateBath(cabin.bath, t, calm);
    if (calm) return;
    for (const cabin of this.cabins.values()) {
      if (!cabin.bubbles?.visible) continue;
      cabin.bubbles.children.forEach((b, i) => {
        b.position.y = WATER_TOP + 0.02 + Math.abs(Math.sin(t * 7 + i * 1.7)) * 0.06;
      });
    }
  }
}
