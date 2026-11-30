import * as THREE from 'three';
import type { HotelLayout, RoomSlot } from '../../game/hotel/layout';
import type { GridSize } from '../../game/grid';
import type { GameState, Hotel, HotelGuest, HotelStaff, HotelRoom } from '../../game/state';
import { esc } from '../format';
import type { UiState } from '../render';
import { bedModel, BED_LENGTH, coupleDuvet, laundryPile, MATTRESS_TOP, nightstand, pottedPlant, receptionDesk, rug, sofa, tvStand, wardrobe } from './hotel-models';
import { tileCenter } from './interior';
import { HOTEL_LABEL_LAYER, Label } from './label';
import { romanceLine } from './romance-lines';
import { LABEL_Y, partnerId, UpperFloor3D, type AgentView, type FloorColorPair } from './upper-floor';

/**
 * Tầng 2 khách sạn (3D). Toạ độ ô giống tầng 1 (cùng kích thước sàn), cả nhóm được nâng
 * lên FLOOR2_Y. Chỉ hiện khi xem tầng 2; bấm ô được chuyển về game-app như tầng 1.
 */

export const FLOOR2_Y = 3.15;

const ROOM_COLORS: Readonly<Record<'locked' | HotelRoom['tier'], FloorColorPair>> = {
  locked: ['#a4a4a4', '#959595'],
  standard: ['#9dbbdc', '#93b2d4'],
  double: ['#7ccab8', '#71c0ad'],
  vip: ['#b8485c', '#ad4054'],
};

interface RoomView {
  readonly group: THREE.Group;
  readonly label: Label;
  key: string;
  /** Chăn trùm cặp đôi khi phòng đang "bận" (nhún nhảy mỗi khung hình). */
  duvet: THREE.Object3D | null;
}

export class Hotel3D extends UpperFloor3D {
  protected readonly constructionText = '🏗️ Tầng 2 chưa xây';
  private readonly rooms = new Map<string, RoomView>();

  constructor() {
    super(FLOOR2_Y, HOTEL_LABEL_LAYER, {
      corridor: ['#c9a27c', '#bf966f'],
      lobby: ['#ece6da', '#ded6c6'],
      locked: ROOM_COLORS.locked,
      wall: '#efe2cf',
      partition: '#f6ead8',
      trim: '#7a4a22',
      partitionTrim: '#a47148',
      slab: '#8d7b68',
      light: '#ffe2b0',
      glow: '#ffb35c',
    });
  }

  protected override clearRooms(): void {
    super.clearRooms();
    this.rooms.clear();
  }

  sync(state: GameState, ui: UiState): void {
    this.ensureBuilt(state.size, state.hotel !== null);
    this.selectedRoom = ui.view === 'hotel' ? ui.inspectRoomId : null;
    const hotel = state.hotel;
    if (!hotel || !this.layout || !this.size) {
      this.removeAllAgents();
      return;
    }
    this.syncRooms(hotel, this.layout, this.size, ui);
    this.syncAgents(hotel, this.layout, this.size);
  }

  // ---------------------------------------------------------------- Dựng tầng

  /** Sảnh cột 0: quầy lễ tân, sofa và cây ở góc nghỉ phía trên. */
  protected buildLobby(size: GridSize, layout: HotelLayout): void {
    const desk = receptionDesk();
    desk.position.copy(tileCenter(size, layout.desk.x, layout.desk.y));
    this.structure.add(desk);
    const signAnchor = new THREE.Object3D();
    signAnchor.position.copy(tileCenter(size, layout.desk.x, layout.desk.y));
    signAnchor.position.y = 1.5;
    this.structure.add(signAnchor);
    new Label(signAnchor, 0, 'l3d', this.labelLayer).set('<span class="l3d-name l3d-name--waiter">🛎️ Lễ tân</span>');

    for (let y = 0; y < layout.desk.y; y += 2) {
      const c = tileCenter(size, 0, y);
      const piece = y % 4 === 0 ? sofa('#6c5ce7') : pottedPlant();
      piece.position.set(c.x - 0.15, 0, c.z);
      piece.rotation.y = Math.PI / 2;
      this.structure.add(piece);
    }
  }

  // ---------------------------------------------------------------- Phòng

  private syncRooms(hotel: Hotel, layout: HotelLayout, size: GridSize, ui: UiState): void {
    const now = Date.now();
    for (const slot of layout.rooms) {
      const room = hotel.rooms[slot.id];
      let view = this.rooms.get(slot.id);
      if (!view) {
        const group = new THREE.Group();
        this.roomsLayer.add(group);
        const labelAnchor = new THREE.Object3D();
        const center = tileCenter(size, slot.x + (slot.width - 1) / 2, slot.y + (slot.height - 1) / 2);
        labelAnchor.position.set(center.x, LABEL_Y, center.z);
        this.roomsLayer.add(labelAnchor);
        view = { group, label: new Label(labelAnchor, 0, 'l3d l3d--item', this.labelLayer), key: '', duvet: null };
        this.rooms.set(slot.id, view);
      }
      const busy = room?.guestId ? hotel.guests.some((g) => g.id === room.guestId && g.phase.kind === 'staying') : false;
      const key = room ? `${room.tier}|${room.dirty ? 1 : 0}|${busy ? 1 : 0}` : 'locked';
      if (view.key !== key) {
        view.key = key;
        view.group.clear();
        view.duvet = null;
        if (room) this.furnish(view, slot, size, room, busy);
        this.paintRoomFloor(slot, size, ROOM_COLORS[room ? room.tier : 'locked']);
      }
      const parts: string[] = [];
      if (!room) parts.push('<span class="l3d-chip">🔒</span>');
      else if (room.dirty) parts.push('<span class="l3d-chip l3d-chip--bill">🧺 Cần dọn</span>');
      else if (busy) {
        const line = romanceLine(slot.id, now);
        if (line) parts.push(`<span class="l3d-bubble l3d-bubble--love l3d-bubble--${line.speaker}">${esc(line.text)}</span>`);
        parts.push('<span class="l3d-hearts">💕</span><span class="l3d-chip l3d-chip--love">🚫 Đừng làm phiền</span>');
      }
      for (const f of ui.roomFloaters) {
        if (f.floor === 'hotel' && f.roomId === slot.id && f.expiresAt > now) parts.push(`<span class="l3d-floater">+${esc(f.amount)}🪙</span>`);
      }
      view.label.set(parts.join(''), 'l3d l3d--item');
    }
  }

  /** Bày nội thất theo hạng: giường ở ô giường (đầu giường sát vách sau), tủ, đèn, đồ VIP. */
  private furnish(view: RoomView, slot: RoomSlot, size: GridSize, room: HotelRoom, busy: boolean): void {
    const { group } = view;
    const bedTile = tileCenter(size, slot.bed.x, slot.bed.y);
    const bed = bedModel(room.tier, room.dirty);
    bed.position.set(bedTile.x, 0, bedTile.z - 0.5 + BED_LENGTH / 2 + 0.03);
    group.add(bed);
    if (busy) {
      // Cặp đôi chui vào chăn: chỉ thấy chăn phồng nhún nhảy (nhân vật được ẩn đi).
      const duvet = coupleDuvet(room.tier);
      duvet.position.set(bed.position.x, MATTRESS_TOP, bed.position.z + 0.08);
      group.add(duvet);
      view.duvet = duvet;
    }

    const stand = nightstand(this.lampShade);
    stand.position.set(bedTile.x - 0.68, 0, bedTile.z - 0.32);
    group.add(stand);

    const corner = tileCenter(size, slot.x + slot.width - 1, slot.y + slot.height - 1);
    const robe = wardrobe();
    robe.position.set(corner.x + 0.3, 0, corner.z);
    robe.rotation.y = -Math.PI / 2;
    group.add(robe);

    if (room.tier !== 'standard') {
      const rugMesh = rug(room.tier === 'vip' ? '#f6d55c' : '#dfe6e9', 1.2, 1.1);
      rugMesh.position.set(bedTile.x - 0.4, 0.007, bedTile.z + 0.5);
      group.add(rugMesh);
    }
    if (room.tier === 'vip') {
      const tv = tvStand();
      const front = tileCenter(size, slot.x, slot.y + slot.height - 1);
      tv.position.set(front.x - 0.3, 0, front.z - 0.2);
      tv.rotation.y = Math.PI / 2;
      group.add(tv);
      const plant = pottedPlant();
      plant.position.set(tileCenter(size, slot.x, slot.y).x - 0.3, 0, tileCenter(size, slot.x, slot.y).z - 0.3);
      group.add(plant);
    }
    if (room.dirty) {
      const pile = laundryPile();
      pile.position.set(bedTile.x - 0.5, 0, bedTile.z + 0.4);
      group.add(pile);
    }
  }

  // ---------------------------------------------------------------- Nhân vật

  private syncAgents(hotel: Hotel, layout: HotelLayout, size: GridSize): void {
    const alive = new Set<string>();
    const queue = hotel.guests.filter((g) => g.phase.kind === 'checkin');
    for (const guest of hotel.guests) {
      alive.add(guest.id);
      alive.add(partnerId(guest.id));
      this.updateGuest(this.agent(guest.id, 'man'), this.agent(partnerId(guest.id), 'woman'), guest, layout, size, queue.indexOf(guest));
    }
    for (const member of hotel.staff) {
      alive.add(member.id);
      this.updateStaff(this.agent(member.id, member.role === 'receptionist' ? 'receptionist' : 'janitor'), member, layout, size);
    }
    this.pruneAgents(alive);
  }

  /** Khách sạn chỉ đón cặp đôi: `view` là người dẫn (mang bong bóng), `partner` đi bên cạnh. */
  private updateGuest(view: AgentView, partner: AgentView, guest: HotelGuest, layout: HotelLayout, size: GridSize, queueIndex: number): void {
    const { phase } = guest;
    const pos = tileCenter(size, guest.pos.x, guest.pos.y);
    let facing = this.facingFrom(guest);
    view.walking = guest.path.length > 0;
    view.hidden = false;
    view.lying = false;
    view.action = 'idle';
    view.mood = 'neutral';
    let bubble = '🧳';

    if (phase.kind === 'checkin') {
      // Xếp hàng: người đầu đứng trước quầy, người sau lùi dần ra hành lang.
      if (queueIndex > 0) pos.copy(tileCenter(size, Math.min(queueIndex, size.width - 1), size.height - 1));
      facing = queueIndex === 0 ? -Math.PI / 2 : Math.atan2(-1, -1);
      view.action = 'wait';
      const impatient = phase.patienceMs < 12_000;
      view.mood = impatient ? 'angry' : 'neutral';
      bubble = impatient ? '😤🛎️' : '😏🛎️';
    } else if (phase.kind === 'staying') {
      // Đang "bận" dưới chăn: ẩn hai nhân vật, phòng hiện chăn nhún + biển đừng làm phiền.
      const slot = layout.rooms.find((r) => r.id === guest.roomId);
      if (slot) {
        const bed = tileCenter(size, slot.bed.x, slot.bed.y);
        pos.set(bed.x, MATTRESS_TOP, bed.z);
      }
      view.hidden = true;
      bubble = '';
    } else if (phase.kind === 'leaving') {
      view.mood = phase.mood;
      // Trả phòng xong rủ nhau lên spa tầng 3.
      bubble = phase.mood === 'angry' ? '😠💢' : phase.spa ? '🥰💆' : '🥰💰';
    } else if (phase.kind === 'to-room') {
      view.mood = 'happy';
      bubble = '😍🔑';
    } else {
      view.mood = 'happy';
      bubble = '💑';
    }
    this.transition(view, phase.kind === 'leaving' ? `leaving-${phase.mood}` : phase.kind, {
      'checkin>to-room': 'hop',
      'staying>leaving-happy': 'cheer',
      'checkin>leaving-angry': 'stomp',
    });
    this.place(view, pos, facing);
    this.placePartner(view, partner, pos);
    view.label.set(
      bubble ? `<span class="l3d-bubble${view.mood === 'angry' ? ' l3d-bubble--angry' : ''}">${bubble}</span>` : '',
      'l3d l3d--agent',
    );
  }

  private updateStaff(view: AgentView, member: HotelStaff, layout: HotelLayout, size: GridSize): void {
    const pos = tileCenter(size, member.pos.x, member.pos.y);
    let facing = this.facingFrom(member);
    view.walking = member.path.length > 0;
    view.lying = false;
    view.action = 'idle';
    view.mood = 'happy';
    let status = '';
    if (member.role === 'receptionist') {
      if (!view.walking && member.pos.x === layout.desk.x && member.pos.y === layout.desk.y) {
        // Đứng sau quầy, quay mặt ra phía khách.
        pos.x -= 0.15;
        facing = Math.PI / 2;
      }
      this.transition(view, 'desk', {});
    } else if (member.task?.kind === 'cleaning') {
      view.action = 'clean';
      view.mood = 'focused';
      status = '🧽';
      this.transition(view, 'cleaning', {});
    } else {
      if (!member.task && !view.walking) {
        // Đứng chờ ở hành lang dọc, quay mặt về phía các phòng.
        facing = Math.PI / 2;
        status = '☕';
      }
      this.transition(view, member.task ? 'to-room' : 'idle', { 'cleaning>idle': 'hop' });
    }
    this.place(view, pos, facing);
    const role = member.role === 'receptionist' ? 'waiter' : 'janitor';
    view.label.set(
      `${status ? `<span class="l3d-bubble">${status}</span>` : ''}<span class="l3d-name l3d-name--${role}">${esc(member.name)}</span>`,
      'l3d l3d--agent',
    );
  }

  // ---------------------------------------------------------------- Mỗi khung hình

  protected animateRooms(t: number, _dt: number, calm: boolean): void {
    // Chăn của các phòng đang "bận" nhún nhảy (chậm lại khi bật giảm chuyển động).
    const speed = calm ? 3 : 9;
    for (const room of this.rooms.values()) {
      if (!room.duvet) continue;
      const beat = Math.abs(Math.sin(t * speed));
      room.duvet.scale.set(1 + beat * 0.04, 1 - beat * 0.18, 1);
      room.duvet.rotation.z = Math.sin(t * speed * 0.5) * 0.04;
    }
  }
}
