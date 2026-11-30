import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { PoseInput, RigEvent } from './animator';
import { toon, type CharacterKind } from './characters';
import { dressReceptionist } from './kenney-outfit';
import { hashId } from './models';
import type { Puppet } from './puppet';

/**
 * Nhân vật Kenney "Mini Characters" (CC0, kenney.nl): có xương và 32 animation dùng chung.
 * Animation được tách làm hai lớp chạy song song để ghép tự do:
 * - lớp dưới (hông, chân): đứng / đi / ngồi / lái xe
 * - lớp trên (thân, tay, đầu): vung tay / bưng khay / làm việc / lắc đầu…
 * Sau khi mixer chạy, chồng thêm động tác tự tính: quay đầu nhìn, gù lưng, nghiêng khi rẽ.
 */

const BASE_URL = '/models/kenney-mini/';
const CUSTOMER_MODELS = [
  'female-a',
  'female-b',
  'female-c',
  'female-d',
  'female-e',
  'female-f',
  'male-a',
  'male-b',
  'male-c',
  'male-d',
  'male-e',
  'male-f',
  'male-g',
] as const;
const WORKER_MODEL = 'worker';
const FEMALE_MODELS = CUSTOMER_MODELS.filter((name) => name.startsWith('female'));
const MALE_MODELS = CUSTOMER_MODELS.filter((name) => name.startsWith('male'));
/** Chiều cao mục tiêu (đơn vị ô) để khớp bàn ghế trong cảnh. */
const TARGET_HEIGHT = 0.78;
const FADE_S = 0.18;
const LOWER_BONES = new Set(['root', 'leg-left', 'leg-right']);
/** Độ cao mặt ghế trong cảnh (xem chair() ở models.ts) và độ hạ hông của clip `sit` (đơn vị gốc). */
const SEAT_Y = 0.35;
const SIT_DROP = 0.15;

type ClipName = 'idle' | 'walk' | 'sit' | 'drive' | 'jump' | 'pick-up' | 'emote-yes' | 'emote-no' | 'holding-both' | 'interact-right';
const CLIP_NAMES: readonly ClipName[] = ['idle', 'walk', 'sit', 'drive', 'jump', 'pick-up', 'emote-yes', 'emote-no', 'holding-both', 'interact-right'];

interface LayeredClip {
  readonly full: THREE.AnimationClip;
  readonly lower: THREE.AnimationClip | null;
  readonly upper: THREE.AnimationClip | null;
}

interface Template {
  readonly scene: THREE.Object3D;
  /** Hệ số phóng để cao bằng TARGET_HEIGHT. */
  readonly scale: number;
  /** Đỉnh đầu và mặt trước ngực, tính trong hệ toạ độ của xương đầu/thân (đơn vị gốc của mô hình). */
  readonly headTop: number;
  readonly chestFront: number;
  /** Độ cao khớp hông khi đứng (đơn vị gốc). */
  readonly hipY: number;
}

interface Library {
  readonly templates: ReadonlyMap<string, Template>;
  readonly clips: ReadonlyMap<ClipName, LayeredClip>;
}

let library: Library | null = null;
let loading: Promise<boolean> | null = null;

export const kenneyReady = (): boolean => library !== null;

function boneOf(trackName: string): string {
  return trackName.split('.')[0] ?? '';
}

function splitClip(clip: THREE.AnimationClip): LayeredClip {
  const lowerTracks = clip.tracks.filter((t) => LOWER_BONES.has(boneOf(t.name)));
  const upperTracks = clip.tracks.filter((t) => !LOWER_BONES.has(boneOf(t.name)));
  return {
    full: clip,
    lower: lowerTracks.length ? new THREE.AnimationClip(`${clip.name}:lower`, clip.duration, lowerTracks) : null,
    upper: upperTracks.length ? new THREE.AnimationClip(`${clip.name}:upper`, clip.duration, upperTracks) : null,
  };
}

/** Đổi vật liệu sang toon (cùng texture) cho hợp phong cách cảnh, bật đổ bóng. */
function toonify(scene: THREE.Object3D, cache: Map<THREE.Material, THREE.Material>): void {
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    o.receiveShadow = false;
    const source = o.material as THREE.MeshStandardMaterial;
    let material = cache.get(source);
    if (!material) {
      if (source.map) {
        source.map.magFilter = THREE.NearestFilter;
        source.map.colorSpace = THREE.SRGBColorSpace;
      }
      const t = toon('#ffffff').clone();
      t.map = source.map;
      material = t;
      cache.set(source, material);
    }
    o.material = material;
  });
}

function measure(scene: THREE.Object3D): Template {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const height = Math.max(0.01, box.max.y - box.min.y);
  const head = scene.getObjectByName('head');
  const torso = scene.getObjectByName('torso');
  const headY = head ? head.getWorldPosition(new THREE.Vector3()).y : box.max.y * 0.6;
  const torsoZ = torso ? torso.getWorldPosition(new THREE.Vector3()).z : 0;
  const leg = scene.getObjectByName('leg-left');
  const hipY = leg ? leg.getWorldPosition(new THREE.Vector3()).y - box.min.y : height * 0.27;
  return { scene, scale: TARGET_HEIGHT / height, headTop: box.max.y - headY, chestFront: box.max.z - torsoZ, hipY };
}

/**
 * Tải toàn bộ mô hình (một lần). Trả về `true` nếu thành công; lỗi thì ghi log và để game
 * tiếp tục dùng nhân vật chibi.
 */
export function loadKenneyCharacters(): Promise<boolean> {
  if (library) return Promise.resolve(true);
  if (loading) return loading;
  const loader = new GLTFLoader().setPath(BASE_URL);
  const materials = new Map<THREE.Material, THREE.Material>();
  const names = [...CUSTOMER_MODELS, WORKER_MODEL];
  loading = Promise.all(names.map((name) => loader.loadAsync(`character-${name}.glb`)))
    .then((gltfs) => {
      const templates = new Map<string, Template>();
      gltfs.forEach((gltf, i) => {
        toonify(gltf.scene, materials);
        templates.set(names[i] ?? '', measure(gltf.scene));
      });
      // Mọi nhân vật chung bộ xương nên dùng chung clip của mô hình đầu tiên.
      const source = gltfs[0]?.animations ?? [];
      const clips = new Map<ClipName, LayeredClip>();
      for (const name of CLIP_NAMES) {
        const clip = source.find((c) => c.name === name);
        if (clip) clips.set(name, splitClip(clip));
      }
      if (!clips.has('idle') || !clips.has('walk') || !clips.has('sit')) throw new Error('Kenney pack is missing core animations');
      library = { templates, clips };
      return true;
    })
    .catch((error: unknown) => {
      console.warn('Không tải được nhân vật 3D Kenney, dùng nhân vật dựng sẵn:', error);
      return false;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

// ------------------------------------------------------------------ Đồ nghề gắn vào xương

/** Đồ nghề được dựng theo đơn vị cảnh (1 = một ô) rồi thu về đơn vị gốc của mô hình. */
function propGroup(name: string, unitsPerModel: number): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.scale.setScalar(1 / unitsPerModel);
  return g;
}

function add(geometry: THREE.BufferGeometry, color: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geometry, toon(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function chefHat(scale: number): THREE.Group {
  const g = propGroup('chef-hat', scale);
  add(new THREE.CylinderGeometry(0.15, 0.14, 0.09, 16), '#ffffff', g, 0, 0.03, 0);
  add(new THREE.SphereGeometry(0.17, 14, 10), '#ffffff', g, 0, 0.15, 0).scale.set(1, 0.75, 1);
  return g;
}

function tray(scale: number): THREE.Group {
  const g = propGroup('tray', scale);
  add(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 18), '#c8d6e5', g, 0, 0, 0);
  add(new THREE.CylinderGeometry(0.08, 0.05, 0.05, 14), '#ffffff', g, 0, 0.035, 0);
  add(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 14), '#f39c12', g, 0, 0.06, 0);
  g.visible = false;
  return g;
}

function broom(scale: number): THREE.Group {
  const g = propGroup('broom', scale);
  add(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 6), '#a0522d', g, 0, 0.05, 0);
  add(new THREE.BoxGeometry(0.17, 0.09, 0.05), '#f4d03f', g, 0, -0.27, 0);
  g.visible = false;
  return g;
}

function pan(scale: number): THREE.Group {
  const g = propGroup('pan', scale);
  add(new THREE.CylinderGeometry(0.1, 0.08, 0.03, 16), '#2d3436', g, 0, 0, 0.1);
  add(new THREE.BoxGeometry(0.025, 0.02, 0.12), '#6d4c41', g, 0, 0, 0);
  const food = add(new THREE.SphereGeometry(0.04, 8, 6), '#f39c12', g, 0, 0.03, 0.1);
  food.name = 'pan-food';
  food.scale.set(1.3, 0.6, 1.3);
  g.visible = false;
  return g;
}

/** Hoa dâm bụt đỏ cài tóc (lễ tân). */
function hairFlower(scale: number): THREE.Group {
  const g = propGroup('hair-flower', scale);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(new THREE.SphereGeometry(0.035, 8, 6), '#e3173e', g, Math.cos(a) * 0.035, Math.sin(a) * 0.035, 0).scale.set(1, 1, 0.45);
  }
  add(new THREE.SphereGeometry(0.018, 8, 6), '#ffd32a', g, 0, 0, 0.012);
  return g;
}

/** Dây chuyền vàng mảnh có mặt đá đỏ (lễ tân), nằm trên cổ áo. */
function necklace(scale: number): THREE.Group {
  const g = propGroup('necklace', scale);
  add(new THREE.TorusGeometry(0.07, 0.007, 6, 20), '#f5c542', g, 0, 0, 0).rotation.x = Math.PI / 2 - 0.35;
  add(new THREE.OctahedronGeometry(0.018), '#ff2e63', g, 0, -0.03, 0.07);
  return g;
}

/** Hoa tai vàng nhỏ (lễ tân). */
function earrings(scale: number, headWidth: number): THREE.Group {
  const g = propGroup('earrings', scale);
  for (const side of [-1, 1]) add(new THREE.SphereGeometry(0.014, 8, 6), '#f5c542', g, side * headWidth, 0, 0);
  return g;
}

function cane(scale: number): THREE.Group {
  const g = propGroup('cane', scale);
  add(new THREE.CylinderGeometry(0.015, 0.015, 0.55, 6), '#6d4c41', g, 0, -0.2, 0.04);
  return g;
}

// ------------------------------------------------------------------ Puppet

type Age = 'kid' | 'adult' | 'elder';
type Layer = 'lower' | 'upper';

interface OneShot {
  readonly action: THREE.AnimationAction;
  readonly layers: readonly Layer[];
  readonly endsAt: number;
}

/** Động tác một lần ứng với animation nào, chạy trên lớp nào. */
const EVENT_CLIPS: Readonly<Record<RigEvent, { clip: ClipName; layers: readonly Layer[]; repeat: number; speed: number }>> = {
  bow: { clip: 'emote-yes', layers: ['upper'], repeat: 1, speed: 1 },
  stomp: { clip: 'emote-no', layers: ['upper'], repeat: 2, speed: 1.3 },
  hop: { clip: 'jump', layers: ['lower', 'upper'], repeat: 1, speed: 1.2 },
  cheer: { clip: 'jump', layers: ['lower', 'upper'], repeat: 2, speed: 1 },
};

const smooth = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

class KenneyPuppet implements Puppet {
  readonly root = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips: ReadonlyMap<ClipName, LayeredClip>;
  private readonly head: THREE.Object3D | undefined;
  private readonly torso: THREE.Object3D | undefined;
  private readonly propTray: THREE.Object3D | null;
  private readonly propBroom: THREE.Object3D | null;
  private readonly propPan: THREE.Object3D | null;
  private readonly panFood: THREE.Object3D | null;
  private readonly size: number;
  /** Nâng cả người khi ngồi để hông nằm đúng trên mặt ghế. */
  private readonly seatLift: number;
  private readonly age: Age;
  /** Lễ tân đi lắc hông nhẹ. */
  private readonly sway: boolean;
  private readonly cadence: number;
  private readonly phase: number;
  private readonly bornAt = performance.now();
  private readonly layers: Record<Layer, THREE.AnimationAction | null> = { lower: null, upper: null };
  private oneShot: OneShot | null = null;
  private headYaw = 0;
  private lean = 0;
  private glanceYaw = 0;
  private nextGlanceAt = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly qTmp = new THREE.Quaternion();
  private readonly axisX = new THREE.Vector3(1, 0, 0);
  private readonly axisY = new THREE.Vector3(0, 1, 0);

  constructor(kind: CharacterKind, id: string, lib: Library) {
    const seed = hashId(id);
    this.age = kind === 'customer' ? (seed % 10 < 2 ? 'kid' : seed % 10 < 4 ? 'elder' : 'adult') : 'adult';
    this.cadence = this.age === 'kid' ? 1.25 : this.age === 'elder' ? 0.75 : 0.95 + ((seed >>> 9) % 20) / 100;
    this.phase = ((seed >>> 4) % 628) / 100;
    this.sway = kind === 'receptionist';
    const modelName =
      kind === 'janitor'
        ? WORKER_MODEL
        : kind === 'receptionist' || kind === 'woman'
          ? (FEMALE_MODELS[(seed >>> 6) % FEMALE_MODELS.length] ?? 'female-a')
          : kind === 'man' || kind === 'masseur'
            ? (MALE_MODELS[(seed >>> 6) % MALE_MODELS.length] ?? 'male-a')
            : (CUSTOMER_MODELS[(seed >>> 6) % CUSTOMER_MODELS.length] ?? 'male-a');
    const template = lib.templates.get(modelName) ?? lib.templates.values().next().value;
    if (!template) throw new Error('No Kenney templates loaded');

    this.model = cloneSkinned(template.scene);
    if (kind === 'receptionist') dressReceptionist(this.model);
    this.size = template.scale * (this.age === 'kid' ? 0.74 : 1);
    this.seatLift = SEAT_Y - (template.hipY - SIT_DROP) * this.size;
    this.model.scale.setScalar(0.001);
    this.root.add(this.model);
    this.clips = lib.clips;
    this.mixer = new THREE.AnimationMixer(this.model);
    this.head = this.model.getObjectByName('head');
    this.torso = this.model.getObjectByName('torso');
    const armR = this.model.getObjectByName('arm-right');

    // Đồ nghề theo vai trò, gắn vào xương để cử động theo animation.
    const s = template.scale;
    if (kind === 'chef' && this.head) {
      const hat = chefHat(s);
      hat.position.set(0, template.headTop * 0.92, 0);
      this.head.add(hat);
    }
    if (kind === 'receptionist' && this.head) {
      const flower = hairFlower(s);
      flower.position.set(0.12 / s, template.headTop * 0.72, 0.02 / s);
      flower.rotation.y = 0.9;
      this.head.add(flower);
      const rings = earrings(s, 0.13);
      rings.position.set(0, template.headTop * 0.3, 0);
      this.head.add(rings);
    }
    if (kind === 'receptionist' && this.torso) {
      const chain = necklace(s);
      chain.position.set(0, 0.1 / s, template.chestFront * 0.35);
      this.torso.add(chain);
    }
    this.propTray = kind === 'waiter' && this.torso ? tray(s) : null;
    if (this.propTray && this.torso) {
      this.propTray.position.set(0, 0.02, template.chestFront + 0.06);
      this.torso.add(this.propTray);
    }
    this.propBroom = kind === 'janitor' && armR ? broom(s) : null;
    if (this.propBroom && armR) {
      this.propBroom.position.set(0, -0.1, 0.03);
      armR.add(this.propBroom);
    }
    this.propPan = kind === 'chef' && armR ? pan(s) : null;
    if (this.propPan && armR) {
      this.propPan.position.set(0, -0.1, 0.02);
      armR.add(this.propPan);
    }
    this.panFood = this.propPan?.getObjectByName('pan-food') ?? null;
    if (this.age === 'elder' && armR) {
      const c = cane(s);
      c.position.set(0, -0.1, 0.02);
      armR.add(c);
    }
  }

  // ---------------------------------------------------------------- Phát animation

  private action(clip: THREE.AnimationClip): THREE.AnimationAction {
    return this.mixer.clipAction(clip);
  }

  /** Chuyển mượt lớp `layer` sang clip mới (null = về tư thế đứng thẳng). */
  private play(layer: Layer, clip: THREE.AnimationClip | null, timeScale = 1): void {
    const current = this.layers[layer];
    if (current && clip && current.getClip() === clip) {
      current.timeScale = timeScale;
      return;
    }
    if (!current && !clip) return;
    current?.fadeOut(FADE_S);
    if (clip) {
      const next = this.action(clip);
      next.reset();
      next.setLoop(THREE.LoopRepeat, Infinity);
      next.timeScale = timeScale;
      // Lệch pha để cả phòng không cử động đồng loạt.
      next.time = (this.phase / (Math.PI * 2)) * clip.duration;
      next.fadeIn(FADE_S).play();
      this.layers[layer] = next;
    } else {
      this.layers[layer] = null;
    }
  }

  private clip(name: ClipName, layer: Layer): THREE.AnimationClip | null {
    const c = this.clips.get(name);
    return c ? c[layer] : null;
  }

  trigger(event: RigEvent): void {
    const spec = EVENT_CLIPS[event];
    const source = this.clips.get(spec.clip);
    if (!source) return;
    const clip = spec.layers.length === 2 ? source.full : source[spec.layers[0] ?? 'upper'];
    if (!clip) return;
    this.oneShot?.action.fadeOut(FADE_S);
    for (const layer of spec.layers) {
      this.layers[layer]?.fadeOut(FADE_S);
      this.layers[layer] = null;
    }
    const action = this.action(clip);
    action.reset();
    action.setLoop(THREE.LoopRepeat, spec.repeat);
    action.clampWhenFinished = false;
    action.timeScale = spec.speed;
    action.fadeIn(0.08).play();
    this.oneShot = { action, layers: spec.layers, endsAt: performance.now() + ((clip.duration * spec.repeat) / spec.speed) * 1000 };
  }

  // ---------------------------------------------------------------- Mỗi khung hình

  update(input: PoseInput): void {
    const { dt, t, calm, moving, seated, action, mood } = input;
    const now = performance.now();

    // Xuất hiện: phồng lên từ 0 với chút nảy.
    const born = Math.min(1, (now - this.bornAt) / 300);
    const pop = born < 1 ? 1 + Math.sin(born * Math.PI) * 0.15 : 1;
    this.model.scale.setScalar(this.size * Math.max(0.001, born) * pop);

    if (this.oneShot && now >= this.oneShot.endsAt) {
      this.oneShot.action.fadeOut(FADE_S);
      this.oneShot = null;
    }
    const busy = new Set(this.oneShot?.layers ?? []);
    const walkSpeed = (action === 'carry' ? 1.2 : 1.45) * this.cadence;

    // Lớp dưới: ngồi / lái xe / đi / đứng.
    if (!busy.has('lower')) {
      if (action === 'drive') this.play('lower', this.clip('drive', 'lower'));
      else if (seated) this.play('lower', this.clip('sit', 'lower'));
      else if (moving && !calm) this.play('lower', this.clip('walk', 'lower'), walkSpeed);
      else this.play('lower', null);
    }

    // Lớp trên: theo việc đang làm.
    if (!busy.has('upper')) {
      let upper: THREE.AnimationClip | null;
      let speed = 1;
      switch (action) {
        case 'carry':
          upper = this.clip('holding-both', 'upper');
          break;
        case 'cook':
          upper = this.clip('interact-right', 'upper');
          speed = 1.3;
          break;
        case 'clean':
          upper = this.clip('interact-right', 'upper');
          speed = 1.6;
          break;
        case 'sweep':
          upper = this.clip('pick-up', 'upper');
          speed = 0.9;
          break;
        case 'eat':
          upper = this.clip('interact-right', 'upper');
          speed = 0.7;
          break;
        case 'drive':
          upper = this.clip('drive', 'upper');
          break;
        case 'wait':
          upper = mood === 'angry' ? this.clip('emote-no', 'upper') : this.clip('idle', 'upper');
          speed = mood === 'angry' ? 0.8 : 1;
          break;
        default:
          upper = moving && !calm ? this.clip('walk', 'upper') : this.clip('idle', 'upper');
          speed = moving ? walkSpeed : 1;
      }
      this.play('upper', calm && action === 'idle' ? null : upper, speed);
    }

    if (this.propTray) this.propTray.visible = action === 'carry';
    if (this.propBroom) this.propBroom.visible = action === 'sweep' || action === 'idle';
    if (this.propPan) this.propPan.visible = action === 'cook';
    if (this.panFood) {
      const cycle = calm ? 0 : ((t + this.phase) % 1.6) / 1.6;
      this.panFood.position.y = 0.03 + Math.sin(Math.min(1, cycle / 0.5) * Math.PI) * 0.28;
    }

    // Xương đầu/thân về tư thế gốc trước khi mixer ghi đè, để phần chồng thêm không cộng dồn.
    this.head?.quaternion.identity();
    this.torso?.quaternion.identity();
    this.mixer.update(calm ? 0 : dt);

    // ---- Chồng thêm: quay đầu nhìn theo mục tiêu / liếc quanh.
    let yawTarget = 0;
    if (input.lookAt) {
      this.tmp.copy(input.lookAt);
      this.root.worldToLocal(this.tmp);
      yawTarget = THREE.MathUtils.clamp(Math.atan2(this.tmp.x, this.tmp.z), -1.0, 1.0);
    } else if (!calm && !moving && action === 'idle') {
      if (now >= this.nextGlanceAt) {
        this.glanceYaw = Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * 1.2;
        this.nextGlanceAt = now + 1200 + Math.random() * 2800;
      }
      yawTarget = this.glanceYaw;
    }
    this.headYaw = smooth(this.headYaw, yawTarget, 7, dt);
    if (this.head && Math.abs(this.headYaw) > 0.001) this.head.quaternion.multiply(this.qTmp.setFromAxisAngle(this.axisY, this.headYaw));

    // Cụ già hơi còng lưng.
    if (this.torso && this.age === 'elder' && !seated) this.torso.quaternion.premultiply(this.qTmp.setFromAxisAngle(this.axisX, 0.22));

    // Nghiêng người khi rẽ; ngồi thì hạ thấp cho khớp mặt ghế.
    this.lean = smooth(this.lean, THREE.MathUtils.clamp(-input.turnRate * 0.06, -0.2, 0.2), 10, dt);
    // Lễ tân: hông lắc nhịp nhàng theo bước, đứng yên thì nghiêng hông nhẹ tạo dáng.
    const swing = this.sway && !calm ? (moving ? Math.sin((t + this.phase) * 9 * this.cadence) * 0.07 : 0.05) : 0;
    this.model.rotation.z = calm ? 0 : this.lean + swing;
    this.model.position.y = seated && action !== 'drive' ? this.seatLift : 0;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
  }
}

/** Tạo nhân vật Kenney, hoặc `null` nếu mô hình chưa tải xong. */
export function createKenneyPuppet(kind: CharacterKind, id: string): Puppet | null {
  return library ? new KenneyPuppet(kind, id, library) : null;
}
