import * as THREE from 'three';
import { BLUSH_ANGRY, BLUSH_PINK, type CharacterTraits } from './characters';

/**
 * Hoạt hình thủ tục (procedural) cho nhân vật chibi: không cần file animation.
 * Mỗi khung hình nhận trạng thái (đi/ngồi, việc đang làm, tâm trạng, đang nhìn đâu) rồi
 * tạo dáng tay chân, đầu, nét mặt; thêm các chuyển động nhỏ cho đỡ "đơ": thở, chớp mắt,
 * nhìn quanh, đổi chân trụ, nghiêng người khi rẽ, nhún theo bước chân.
 */

export type Mood = 'neutral' | 'happy' | 'angry' | 'eating' | 'focused';
export type RigAction = 'idle' | 'carry' | 'clean' | 'sweep' | 'cook' | 'eat' | 'wait' | 'drive';
/** Động tác một lần: cúi chào, nhảy mừng, nảy khi ngồi xuống/xuất hiện, dậm chân. */
export type RigEvent = 'bow' | 'cheer' | 'hop' | 'stomp';

export interface PoseInput {
  readonly moving: boolean;
  readonly seated: boolean;
  readonly action: RigAction;
  readonly mood: Mood;
  /** Điểm (toạ độ thế giới) nhân vật quay đầu nhìn theo, nếu có. */
  readonly lookAt: THREE.Vector3 | null;
  /** Tốc độ quay người (rad/s), để nghiêng người khi rẽ. */
  readonly turnRate: number;
  readonly dt: number;
  readonly t: number;
  readonly calm: boolean;
}

const EVENT_MS: Readonly<Record<RigEvent, number>> = { bow: 650, cheer: 900, hop: 380, stomp: 700 };
const SPAWN_MS = 300;
const BLINK_MS = 130;

const smooth = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

function required(root: THREE.Object3D, name: string): THREE.Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`Character part missing: ${name}`);
  return found;
}

export class CharacterRig {
  readonly root: THREE.Object3D;
  private readonly traits: CharacterTraits;
  private readonly height: number;
  private readonly body: THREE.Object3D;
  private readonly torso: THREE.Object3D;
  private readonly head: THREE.Object3D;
  private readonly legL: THREE.Object3D;
  private readonly legR: THREE.Object3D;
  private readonly armL: THREE.Object3D;
  private readonly armR: THREE.Object3D;
  private readonly eyes: THREE.Object3D[];
  private readonly browL: THREE.Object3D;
  private readonly browR: THREE.Object3D;
  private readonly mouthSmile: THREE.Object3D;
  private readonly mouthOpen: THREE.Object3D;
  private readonly mouthFlat: THREE.Object3D;
  private readonly blush: THREE.Mesh[];
  private readonly broom: THREE.Object3D | undefined;
  private readonly pan: THREE.Object3D | undefined;
  private readonly panFood: THREE.Object3D | undefined;
  private readonly cane: THREE.Object3D | undefined;

  private walkPhase: number;
  private nextBlinkAt = 0;
  private blinkUntil = 0;
  private glanceYaw = 0;
  private nextGlanceAt = 0;
  private headYaw = 0;
  private headPitch = 0;
  private lean = 0;
  private pitch = 0;
  private event: { kind: RigEvent; start: number } | null = null;
  private readonly bornAt = performance.now();
  private readonly tmp = new THREE.Vector3();

  constructor(root: THREE.Object3D) {
    this.root = root;
    this.traits = root.userData.traits as CharacterTraits;
    this.height = (root.userData.height as number | undefined) ?? 1;
    this.body = required(root, 'body');
    this.torso = required(root, 'torso');
    this.head = required(root, 'head');
    this.legL = required(root, 'leg-l');
    this.legR = required(root, 'leg-r');
    this.armL = required(root, 'arm-l');
    this.armR = required(root, 'arm-r');
    this.eyes = [required(root, 'eye-l'), required(root, 'eye-r')];
    this.browL = required(root, 'brow-l');
    this.browR = required(root, 'brow-r');
    this.mouthSmile = required(root, 'mouth-smile');
    this.mouthOpen = required(root, 'mouth-open');
    this.mouthFlat = required(root, 'mouth-flat');
    this.blush = [required(root, 'blush-l'), required(root, 'blush-r')] as THREE.Mesh[];
    this.broom = root.getObjectByName('broom');
    this.pan = root.getObjectByName('pan');
    this.panFood = root.getObjectByName('pan-food');
    this.cane = root.getObjectByName('cane');
    this.walkPhase = this.traits.phase;
    root.scale.setScalar(0.001);
  }

  /** Bắt đầu một động tác ngắn (đè lên dáng hiện tại trong lúc chạy). */
  trigger(kind: RigEvent): void {
    this.event = { kind, start: performance.now() };
  }

  update(input: PoseInput): void {
    const { dt, t, calm, moving, seated, action, mood } = input;
    const now = performance.now();
    const { traits } = this;
    const elder = traits.age === 'elder';
    const kid = traits.age === 'kid';
    const ph = traits.phase;

    // Xuất hiện: phồng lên từ 0 với chút nảy.
    const born = Math.min(1, (now - this.bornAt) / SPAWN_MS);
    const pop = born < 1 ? 1 + Math.sin(born * Math.PI) * 0.15 : 1;
    this.root.scale.setScalar(this.height * Math.max(0.001, born) * pop);

    // ---- Chân + nhún theo bước.
    if (moving && !calm) this.walkPhase += dt * (6.5 * traits.cadence + (action === 'carry' ? -1.5 : 0));
    const stride = moving && !calm ? (elder ? 0.35 : kid ? 0.75 : 0.6) * (mood === 'angry' ? 0.7 : 1) : 0;
    const swing = Math.sin(this.walkPhase) * stride;
    const step = Math.abs(Math.sin(this.walkPhase));
    let bodyY = 0;
    let bodyPitch = 0;
    let squash = 1;

    if (seated) {
      bodyY = 0.07;
      // Ngồi đung đưa chân; sốt ruột thì rung chân nhanh.
      const dangle = calm ? 0 : Math.sin(t * (mood === 'angry' ? 14 : 2.6) + ph) * (mood === 'angry' ? 0.12 : 0.18);
      this.legL.rotation.x = -Math.PI / 2 + 0.15 + dangle;
      this.legR.rotation.x = -Math.PI / 2 + 0.15 - dangle;
    } else {
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
      if (moving && !calm) {
        bodyY = step * (kid ? 0.07 : elder ? 0.02 : 0.045);
        squash = 1 - (1 - step) * 0.04;
        bodyPitch = elder ? 0.18 : action === 'carry' ? 0.02 : 0.08;
      } else {
        bodyPitch = elder ? 0.14 : 0;
      }
    }

    // ---- Thở + đổi chân trụ khi đứng yên.
    const breath = calm ? 0 : Math.sin(t * 2.2 + ph) * 0.025;
    this.torso.scale.set(1 + breath * 0.5, 1 + breath, 1 + breath * 0.5);
    const sway = !moving && !seated && !calm ? Math.sin(t * 0.9 + ph) * 0.035 : 0;

    // ---- Nghiêng người khi rẽ (dồn trọng tâm vào phía trong vòng cua).
    this.lean = smooth(this.lean, THREE.MathUtils.clamp(-input.turnRate * 0.06, -0.22, 0.22), 10, dt);
    this.pitch = smooth(this.pitch, bodyPitch, 8, dt);

    // ---- Tay theo việc đang làm.
    this.armL.rotation.set(0, 0, 0.08);
    this.armR.rotation.set(0, 0, -0.08);
    const wave = (speed: number, amount: number, offset = 0): number => (calm ? 0 : Math.sin(t * speed + ph + offset) * amount);
    if (this.pan) this.pan.visible = action === 'cook';
    let twist = 0;
    switch (action) {
      case 'carry':
        this.armL.rotation.x = this.armR.rotation.x = -1.25 + wave(10, 0.04);
        this.armL.rotation.z = 0.35;
        this.armR.rotation.z = -0.35;
        break;
      case 'clean':
        // Lau bàn theo vòng tròn.
        this.armR.rotation.x = -1.2 + wave(9, 0.25);
        this.armR.rotation.z = -0.2 + wave(9, 0.35, Math.PI / 2);
        this.armL.rotation.x = -0.5;
        twist = wave(9, 0.12);
        break;
      case 'sweep':
        this.armR.rotation.x = -0.6 + wave(11, 0.35);
        this.armL.rotation.x = -0.4 + wave(11, 0.25);
        twist = wave(11, 0.25);
        break;
      case 'cook': {
        // Hất chảo theo nhịp: tay phải nhấc lên, món bay lên rồi rơi lại vào chảo.
        const cycle = calm ? 0 : ((t + ph) % 1.6) / 1.6;
        const toss = cycle < 0.35 ? Math.sin((cycle / 0.35) * Math.PI) : 0;
        this.armR.rotation.x = -1.05 - toss * 0.5;
        if (this.panFood) this.panFood.position.y = 0.03 + Math.sin(Math.min(1, cycle / 0.5) * Math.PI) * 0.28;
        this.armL.rotation.x = -0.8 + wave(7, 0.2);
        this.armL.rotation.z = 0.3;
        break;
      }
      case 'eat': {
        // Đưa thìa lên miệng rồi nhai.
        const bite = calm ? 0 : Math.max(0, Math.sin(t * 3.2 + ph));
        this.armR.rotation.x = -0.9 - bite * 1.0;
        this.armR.rotation.z = -0.35 * bite;
        this.armL.rotation.x = -0.6;
        break;
      }
      case 'wait':
        if (mood === 'angry') {
          // Khoanh tay, thỉnh thoảng giơ cổ tay xem đồng hồ.
          const checking = !calm && (t + ph) % 4 < 1.1;
          this.armL.rotation.x = checking ? -1.6 : -1.0;
          this.armL.rotation.z = checking ? 0.1 : 0.9;
          this.armR.rotation.x = -1.0;
          this.armR.rotation.z = -0.9;
        } else {
          this.armL.rotation.x = -0.55;
          this.armR.rotation.x = -0.55 + wave(1.5, 0.08);
        }
        break;
      case 'idle':
        this.armL.rotation.x = -swing * 0.9;
        this.armR.rotation.x = swing * 0.9;
        if (!moving && !calm) {
          this.armL.rotation.z = 0.08 + Math.sin(t * 2.2 + ph) * 0.03;
          this.armR.rotation.z = -0.08 - Math.sin(t * 2.2 + ph) * 0.03;
        }
        if (mood === 'happy' && moving) {
          // Vui vẻ: vung tay rộng, thỉnh thoảng giơ tay vẫy.
          if (!calm && (t + ph) % 3 < 0.9) this.armR.rotation.set(-2.6, 0, -0.3 + Math.sin(t * 14) * 0.35);
        }
        if (mood === 'angry' && moving) {
          this.armL.rotation.x *= 0.4;
          this.armR.rotation.x *= 0.4;
          this.armL.rotation.z = 0.25;
          this.armR.rotation.z = -0.25;
        }
        break;
    }
    if (this.broom) this.broom.rotation.x = action === 'sweep' ? wave(11, 0.55) : 0;
    if (this.cane) this.cane.rotation.x = moving ? swing * 0.6 : 0;

    // ---- Đầu: nhìn theo mục tiêu, hoặc thỉnh thoảng liếc quanh.
    let yawTarget = 0;
    let pitchTarget = action === 'cook' || action === 'sweep' || action === 'clean' || action === 'eat' ? 0.25 : 0;
    if (input.lookAt) {
      this.tmp.copy(input.lookAt);
      this.root.worldToLocal(this.tmp);
      yawTarget = THREE.MathUtils.clamp(Math.atan2(this.tmp.x, this.tmp.z), -1.0, 1.0);
    } else if (!calm && !moving && action !== 'cook' && action !== 'eat') {
      if (now >= this.nextGlanceAt) {
        this.glanceYaw = Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * 1.3;
        this.nextGlanceAt = now + 1200 + Math.random() * 2800;
      }
      yawTarget = this.glanceYaw;
    }
    if (mood === 'angry' && !calm) yawTarget += Math.sin(t * 9) * (seated ? 0.12 : 0.05);
    if (mood === 'eating' && !calm) pitchTarget += Math.max(0, Math.sin(t * 6.4 + ph)) * 0.08;
    this.headYaw = smooth(this.headYaw, yawTarget, 7, dt);
    this.headPitch = smooth(this.headPitch, pitchTarget, 7, dt);
    this.head.rotation.set(this.headPitch, this.headYaw, kid && !calm ? Math.sin(t * 1.3 + ph) * 0.06 : 0);

    // ---- Nét mặt.
    this.updateFace(mood, now, t, calm);

    // ---- Động tác một lần (đè lên dáng hiện tại).
    let eventY = 0;
    let eventPitch = 0;
    let eventRoll = 0;
    if (this.event && !calm) {
      const k = (now - this.event.start) / EVENT_MS[this.event.kind];
      if (k >= 1) {
        this.event = null;
      } else {
        const bell = Math.sin(k * Math.PI);
        switch (this.event.kind) {
          case 'bow':
            eventPitch = bell * 0.6;
            this.armL.rotation.x = this.armR.rotation.x = -0.2;
            break;
          case 'hop':
            eventY = bell * 0.12;
            squash *= 1 + bell * 0.08;
            break;
          case 'cheer':
            eventY = Math.abs(Math.sin(k * Math.PI * 2)) * 0.16;
            this.armL.rotation.set(-2.8, 0, 0.4);
            this.armR.rotation.set(-2.8, 0, -0.4);
            break;
          case 'stomp':
            eventY = Math.abs(Math.sin(k * Math.PI * 3)) * 0.05;
            eventRoll = Math.sin(k * Math.PI * 6) * 0.08;
            break;
        }
      }
    }
    // Vui vẻ ra về: nhảy chân sáo.
    if (mood === 'happy' && moving && !seated && !calm) eventY += step * 0.06;

    this.body.position.y = bodyY + eventY;
    this.body.rotation.set(this.pitch + eventPitch, twist, this.lean + sway + eventRoll);
    this.body.scale.set(2 - squash, squash, 2 - squash);
  }

  private updateFace(mood: Mood, now: number, t: number, calm: boolean): void {
    // Chớp mắt ngẫu nhiên 2–5 giây một lần.
    if (now >= this.nextBlinkAt) {
      this.blinkUntil = now + BLINK_MS;
      this.nextBlinkAt = now + 2000 + Math.random() * 3000;
    }
    const blinking = !calm && now < this.blinkUntil;
    const happyEyes = mood === 'happy';
    for (const eye of this.eyes) eye.scale.y = blinking ? 0.12 : happyEyes ? 0.55 : 1;

    const angry = mood === 'angry';
    const focused = mood === 'focused';
    this.browL.rotation.z = angry ? -0.45 : focused ? -0.15 : 0.05;
    this.browR.rotation.z = angry ? 0.45 : focused ? 0.15 : -0.05;
    this.browL.position.y = this.browR.position.y = angry ? 0.27 : happyEyes ? 0.305 : 0.29;

    const chewing = mood === 'eating' && !calm && Math.sin(t * 6.4) > 0;
    this.mouthSmile.visible = mood === 'neutral' || mood === 'happy' || (mood === 'eating' && !chewing);
    this.mouthSmile.scale.setScalar(mood === 'happy' ? 1.35 : 1);
    this.mouthOpen.visible = chewing;
    this.mouthFlat.visible = angry || focused;
    this.mouthFlat.rotation.z = angry ? Math.sin(t * 7) * 0.15 : 0;

    for (const blush of this.blush) {
      blush.visible = angry || mood === 'happy' || mood === 'eating';
      blush.material = angry ? BLUSH_ANGRY : BLUSH_PINK;
    }
  }
}
