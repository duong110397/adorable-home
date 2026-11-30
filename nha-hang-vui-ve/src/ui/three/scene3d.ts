import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { ExteriorZone } from '../../game/exterior';
import type { GridSize } from '../../game/grid';
import type { GameState } from '../../game/state';
import type { Sky } from '../daynight';
import { prefersReducedMotion } from '../effects';
import type { UiState, View } from '../render';
import { Exterior3D, type SlotRef } from './exterior';
import { FLOOR2_Y, Hotel3D } from './hotel';
import { Interior3D, tileCenter, type TileRef } from './interior';
import { HOTEL_LABEL_LAYER, INTERIOR_LABEL_LAYER, SPA_LABEL_LAYER } from './label';
import { loadKenneyCharacters } from './puppet';
import { FLOOR3_Y, Spa3D } from './spa';

/**
 * Toàn bộ thế giới 3D: nội thất và ngoại thất nằm chung một cảnh. Đổi chế độ xem chỉ đổi
 * góc camera và ẩn/hiện mặt tiền. Lớp này chỉ hiển thị; mọi thao tác được chuyển về game-app.
 */

export interface Scene3DHandlers {
  readonly onTileClick: (x: number, y: number) => void;
  readonly onSlotClick: (zone: ExteriorZone, slot: number) => void;
  readonly onEditSign: () => void;
  readonly onMoveSign: (x: number) => void;
}

const CLICK_SLOP_PX = 6;
const CAMERA_MOVE_MS = 700;

interface CameraPose {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
}

interface Hit {
  readonly tile?: TileRef;
  readonly slot?: SlotRef;
  readonly sign?: true;
}

type Gesture =
  | { readonly kind: 'click'; readonly id: number; readonly x: number; readonly y: number }
  | { readonly kind: 'sign'; readonly id: number; readonly x: number; readonly y: number; moved: boolean; signX: number };

const easeInOut = (k: number): number => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

function isShown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

export class Scene3D {
  private readonly host: HTMLElement;
  private readonly handlers: Scene3DHandlers;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labels: CSS2DRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 300);
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver;
  private readonly interior = new Interior3D();
  private readonly hotel = new Hotel3D();
  private readonly spa = new Spa3D();
  private readonly exterior = new Exterior3D();

  private readonly hemi = new THREE.HemisphereLight('#fff6e5', '#8a6a4a', 1.1);
  private readonly sun = new THREE.DirectionalLight('#fff1d6', 2);
  private readonly skyDay = new THREE.Color('#9fd6ff');
  private readonly skyDusk = new THREE.Color('#ff9f6b');
  private readonly skyNight = new THREE.Color('#151a33');
  private readonly sunDisc: THREE.Mesh;
  private readonly moonDisc: THREE.Mesh;
  private readonly stars: THREE.Points;

  private size: GridSize | null = null;
  private view: View | null = null;
  private flight: { from: CameraPose; to: CameraPose; start: number } | null = null;
  private readonly anchor: HTMLElement;
  private frame = 0;
  private lastFrameAt = 0;
  private gesture: Gesture | null = null;

  constructor(host: HTMLElement, handlers: Scene3DHandlers) {
    this.host = host;
    this.handlers = handlers;

    // Ném lỗi nếu trình duyệt không có WebGL; game-app bắt lỗi và báo cho người chơi.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const canvas = this.renderer.domElement;
    canvas.className = 'scene3d__canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Nhà hàng 3D: kéo để xoay, cuộn để phóng to, bấm để thao tác');

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'scene3d__labels';
    host.append(canvas, this.labels.domElement);

    this.anchor = document.createElement('div');
    this.anchor.className = 'scene3d__anchor';
    this.anchor.setAttribute('aria-hidden', 'true');
    document.body.append(this.anchor);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;

    this.scene.background = this.skyDay.clone();
    this.scene.fog = new THREE.Fog(this.skyDay.clone(), 30, 70);
    this.scene.add(this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);

    this.sunDisc = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 14), new THREE.MeshBasicMaterial({ color: '#ffe066', fog: false }));
    this.moonDisc = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 14), new THREE.MeshBasicMaterial({ color: '#f5f6fa', fog: false }));
    const starPositions: number[] = [];
    for (let i = 0; i < 260; i++) {
      starPositions.push((Math.random() - 0.5) * 140, 8 + Math.random() * 40, -40 - Math.random() * 20);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.35, transparent: true, fog: false }));
    this.scene.add(this.sunDisc, this.moonDisc, this.stars);

    this.scene.add(this.interior.group, this.exterior.group, this.hotel.group, this.spa.group);

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.resize();
    this.start();

    // Nhân vật có xương + animation (Kenney): tải nền, xong thì thay cho nhân vật tạm.
    void loadKenneyCharacters().then((ok) => {
      if (!ok) return;
      this.interior.rebuildAgents();
      this.hotel.rebuildAgents();
      this.spa.rebuildAgents();
      this.exterior.resetStreetLife();
    });
  }

  // ---------------------------------------------------------------- Vòng vẽ

  private start(): void {
    if (this.frame || document.visibilityState === 'hidden') return;
    this.lastFrameAt = performance.now();
    const loop = (now: number): void => {
      this.frame = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - this.lastFrameAt) / 1000);
      this.lastFrameAt = now;
      const calm = prefersReducedMotion();
      this.interior.animate(now, dt, calm);
      this.exterior.animate(now, dt, calm);
      this.hotel.animate(now, dt, calm);
      this.spa.animate(now, dt, calm);
      this.flyCamera(now);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private stop(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.stop();
    else this.start();
  };

  private resize(): void {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false);
    this.labels.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.stop();
    this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.controls.dispose();
    this.renderer.dispose();
    this.anchor.remove();
    this.host.replaceChildren();
  }

  // ---------------------------------------------------------------- Đồng bộ

  sync(state: GameState, ui: UiState, sky: Sky): void {
    const resized = this.interior.sync(state, ui);
    this.exterior.sync(state, ui);
    this.hotel.sync(state, ui);
    this.spa.sync(state, ui);
    if (resized || !this.size) {
      this.size = { ...state.size };
      this.fitShadows(state.size);
    }
    if (resized || this.view !== ui.view) this.setView(ui.view, this.view === null || resized);
    this.syncSky(sky);
  }

  private fitShadows(size: GridSize): void {
    const span = Math.max(size.width, size.height) + 6;
    this.sun.position.set(-size.width * 0.4, span * 1.3, size.height * 0.9 + 4);
    this.sun.target.position.set(0, 0, size.height / 2);
    const cam = this.sun.shadow.camera;
    cam.left = -span;
    cam.right = span;
    cam.top = span;
    cam.bottom = -span;
    cam.near = 0.5;
    cam.far = span * 4;
    cam.updateProjectionMatrix();
  }

  /** Góc camera cho từng chế độ xem, tính theo kích thước nhà hàng. */
  private pose(view: View, size: GridSize): CameraPose {
    if (view !== 'exterior') {
      // Tầng 2, 3: cùng góc nhìn như tầng 1, chỉ nâng lên độ cao sàn tầng đó.
      const lift = view === 'hotel' ? FLOOR2_Y : view === 'spa' ? FLOOR3_Y : 0;
      const distance = Math.max(size.width * 1.05, size.height * 1.35) + 3;
      return {
        position: new THREE.Vector3(0, distance * 0.78 + lift, distance * 0.82),
        target: new THREE.Vector3(0, 0.3 + lift, 0.2),
      };
    }
    // Đứng giữa lòng đường nhìn vào mặt tiền, đủ xa để thấy cả hai nhà hàng xóm.
    const fz = size.height / 2;
    const halfWidth = size.width / 2 + 3;
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.5, this.camera.aspect));
    const facade = this.exterior.facadeHeight;
    // Nhà 2 tầng cao hơn: lùi xa thêm để thấy cả mái.
    const distance = Math.max(halfWidth / Math.tan(hFov / 2), facade * 2.1, 7);
    return {
      position: new THREE.Vector3(0, 2.2 + distance * 0.18, fz + distance),
      target: new THREE.Vector3(0, facade * 0.5, fz),
    };
  }

  private setView(view: View, instant: boolean): void {
    const size = this.size;
    if (!size) return;
    this.view = view;
    // Tầng nào đang xem thì bật đèn + nhãn của tầng đó; xem tầng 2 thì ẩn tầng 1 bên dưới.
    const inside = view !== 'exterior';
    this.exterior.setShellVisible(!inside);
    this.interior.group.visible = view === 'interior' || view === 'exterior';
    this.interior.setLightsVisible(view === 'interior');
    this.hotel.group.visible = view === 'hotel';
    this.hotel.setLightsVisible(view === 'hotel');
    this.spa.group.visible = view === 'spa';
    this.spa.setLightsVisible(view === 'spa');
    this.camera.layers.disable(INTERIOR_LABEL_LAYER);
    this.camera.layers.disable(HOTEL_LABEL_LAYER);
    this.camera.layers.disable(SPA_LABEL_LAYER);
    if (view === 'interior') this.camera.layers.enable(INTERIOR_LABEL_LAYER);
    if (view === 'hotel') this.camera.layers.enable(HOTEL_LABEL_LAYER);
    if (view === 'spa') this.camera.layers.enable(SPA_LABEL_LAYER);
    this.interior.setHover(null);
    this.exterior.setHover(null);
    this.hotel.setHover(null);
    this.spa.setHover(null);

    const to = this.pose(view, size);
    const c = this.controls;
    c.minPolarAngle = inside ? 0.35 : 0.9;
    c.maxPolarAngle = inside ? 1.2 : 1.5;
    c.minAzimuthAngle = inside ? -0.9 : -0.7;
    c.maxAzimuthAngle = inside ? 0.9 : 0.7;
    const distance = to.position.distanceTo(to.target);
    c.minDistance = distance * 0.45;
    c.maxDistance = distance * 1.6;

    if (instant || prefersReducedMotion()) {
      this.flight = null;
      this.camera.position.copy(to.position);
      c.target.copy(to.target);
      c.enabled = true;
      c.update();
      return;
    }
    this.flight = { from: { position: this.camera.position.clone(), target: c.target.clone() }, to, start: performance.now() };
    c.enabled = false;
  }

  private flyCamera(now: number): void {
    const flight = this.flight;
    if (!flight) return;
    const k = Math.min(1, (now - flight.start) / CAMERA_MOVE_MS);
    const e = easeInOut(k);
    this.camera.position.lerpVectors(flight.from.position, flight.to.position, e);
    this.controls.target.lerpVectors(flight.from.target, flight.to.target, e);
    if (k >= 1) {
      this.flight = null;
      this.controls.enabled = true;
    }
  }

  private syncSky(sky: Sky): void {
    const d = sky.darkness;
    // Đêm: trời tối nhưng có ánh trăng xanh nhạt để vẫn nhìn rõ cảnh; phần ấm áp do đèn lo.
    // Trong nhà ban đêm: ánh sáng nền vàng ấm như đèn trần (thay cho nhiều nguồn sáng thật).
    const inside = this.view !== 'exterior';
    this.hemi.intensity = THREE.MathUtils.lerp(1.15, inside ? 0.95 : 0.55, d);
    this.hemi.color.set(d > 0.5 ? (inside ? '#ffd9a8' : '#9fb0e0') : '#fff6e5');
    this.sun.intensity = THREE.MathUtils.lerp(2.1, 0.45, d);
    this.sun.color.set(sky.glow > 0.2 ? '#ffb27a' : d > 0.5 ? '#8fa8ff' : '#fff1d6');
    const bg = this.scene.background as THREE.Color;
    bg.copy(this.skyDay).lerp(this.skyNight, d).lerp(this.skyDusk, sky.glow * 0.45);
    this.scene.fog?.color.copy(bg);
    (this.stars.material as THREE.PointsMaterial).opacity = Math.max(0, d * 1.2 - 0.2);
    this.stars.visible = d > 0.2;

    // Mặt trời/mặt trăng đi theo vòng cung phía sau nhà hàng (toạ độ % giống bầu trời 2D cũ).
    const backZ = -(this.size?.height ?? 7) / 2 - 38;
    const place = (disc: THREE.Mesh, p: { x: number; y: number }) => {
      disc.visible = p.y < 100;
      disc.position.set((p.x - 50) * 0.9, 34 - p.y * 0.36, backZ);
    };
    place(this.sunDisc, sky.sun);
    place(this.moonDisc, sky.moon);

    this.interior.syncSky(d, sky.glow);
    this.exterior.syncSky(d);
    this.hotel.syncSky(d);
    this.spa.syncSky(d);
  }

  // ---------------------------------------------------------------- Hiệu ứng

  dropIn(x: number, y: number): void {
    this.interior.dropIn(x, y);
  }

  dropInSlot(zone: ExteriorZone, slot: number): void {
    this.exterior.dropIn(zone, slot);
  }

  /** Điểm neo vô hình trên màn hình tại ô (x, y), cho các hiệu ứng DOM (xu bay, pháo giấy). */
  anchorAt(x: number, y: number): HTMLElement {
    if (!this.size) return this.anchorAtWorld(null);
    const p = tileCenter(this.size, x, y);
    p.y = 0.6;
    return this.anchorAtWorld(p);
  }

  /** Điểm neo trên màn hình tại phòng của tầng 2 (khách sạn) hoặc tầng 3 (spa). */
  anchorAtRoom(floor: 'hotel' | 'spa', roomId: string): HTMLElement {
    return this.anchorAtWorld((floor === 'hotel' ? this.hotel : this.spa).roomCenter(roomId));
  }

  anchorAtSlot(zone: ExteriorZone, slot: number): HTMLElement {
    return this.anchorAtWorld(this.size ? this.exterior.slotWorld(zone, slot) : null);
  }

  private anchorAtWorld(point: THREE.Vector3 | null): HTMLElement {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const px = Math.max(24, rect.width / ((this.size?.width ?? 10) + 3));
    let sx = rect.left + rect.width / 2;
    let sy = rect.top + rect.height / 2;
    if (point && rect.width > 0) {
      const p = point.clone().project(this.camera);
      sx = rect.left + ((p.x + 1) / 2) * rect.width;
      sy = rect.top + ((1 - p.y) / 2) * rect.height;
    }
    this.anchor.style.cssText = `left:${sx - px / 2}px;top:${sy - px / 2}px;width:${px}px;height:${px}px`;
    return this.anchor;
  }

  // ---------------------------------------------------------------- Chuột / chạm

  private setPointer(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  /** Vật dưới con trỏ trong chế độ xem hiện tại (bỏ qua vật đang ẩn). */
  private pick(clientX: number, clientY: number): Hit | null {
    this.setPointer(clientX, clientY);
    const targets =
      this.view === 'exterior'
        ? this.exterior.pickables
        : this.view === 'hotel'
          ? this.hotel.pickables
          : this.view === 'spa'
            ? this.spa.pickables
            : this.interior.pickables;
    for (const hit of this.raycaster.intersectObjects(targets, true)) {
      if (!isShown(hit.object)) continue;
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
        if (o.userData.sign === true) return { sign: true };
        const tile = o.userData.tile as TileRef | undefined;
        if (tile) return { tile };
        const slot = o.userData.slot as SlotRef | undefined;
        if (slot) return { slot };
      }
    }
    return null;
  }

  /** Toạ độ x trên mặt tiền dưới con trỏ (để kéo biển hiệu). */
  private facadeX(clientX: number, clientY: number): number | null {
    this.setPointer(clientX, clientY);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -this.exterior.facadeZ);
    const point = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, point) ? point.x : null;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.flight) return;
    const hit = this.view === 'exterior' ? this.pick(event.clientX, event.clientY) : null;
    if (hit?.sign) {
      // Kéo biển hiệu: tạm tắt xoay camera cho tới khi thả.
      this.controls.enabled = false;
      this.renderer.domElement.setPointerCapture(event.pointerId);
      this.gesture = { kind: 'sign', id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, signX: 50 };
      return;
    }
    this.gesture = { kind: 'click', id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const g = this.gesture;
    if (g?.kind === 'sign' && g.id === event.pointerId) {
      if (!g.moved && Math.hypot(event.clientX - g.x, event.clientY - g.y) < CLICK_SLOP_PX) return;
      g.moved = true;
      const worldX = this.facadeX(event.clientX, event.clientY);
      if (worldX === null) return;
      g.signX = this.exterior.signXFromWorld(worldX);
      this.exterior.previewSignX(g.signX);
      return;
    }
    if (event.pointerType !== 'mouse' || event.buttons !== 0 || this.flight) return;
    const hit = this.pick(event.clientX, event.clientY);
    this.interior.setHover(this.view === 'interior' ? (hit?.tile ?? null) : null);
    this.hotel.setHover(this.view === 'hotel' ? (hit?.tile ?? null) : null);
    this.spa.setHover(this.view === 'spa' ? (hit?.tile ?? null) : null);
    this.exterior.setHover(hit?.slot ?? null);
    this.renderer.domElement.style.cursor = hit ? (hit.sign ? 'ew-resize' : 'pointer') : 'grab';
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const g = this.gesture;
    this.gesture = null;
    if (!g || g.id !== event.pointerId) return;
    if (g.kind === 'sign') {
      this.controls.enabled = true;
      if (g.moved) this.handlers.onMoveSign(g.signX);
      else this.handlers.onEditSign();
      this.exterior.previewSignX(null);
      return;
    }
    // Kéo để xoay camera thì không tính là bấm.
    if (Math.hypot(event.clientX - g.x, event.clientY - g.y) > CLICK_SLOP_PX) return;
    const hit = this.pick(event.clientX, event.clientY);
    if (hit?.tile) this.handlers.onTileClick(hit.tile.x, hit.tile.y);
    else if (hit?.slot) this.handlers.onSlotClick(hit.slot.zone, hit.slot.slot);
    else if (hit?.sign) this.handlers.onEditSign();
  };

  private readonly onPointerCancel = (): void => {
    if (this.gesture?.kind === 'sign') {
      this.controls.enabled = true;
      this.exterior.previewSignX(null);
    }
    this.gesture = null;
  };

  private readonly onPointerLeave = (): void => {
    this.hotel.setHover(null);
    this.spa.setHover(null);
    this.interior.setHover(null);
    this.exterior.setHover(null);
  };
}
