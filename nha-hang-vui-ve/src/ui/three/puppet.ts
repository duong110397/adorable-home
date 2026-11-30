import type * as THREE from 'three';
import { CharacterRig, type PoseInput, type RigEvent } from './animator';
import { characterModel, type CharacterKind } from './characters';
import { createKenneyPuppet, kenneyReady } from './kenney';

/**
 * Nhân vật trong cảnh, không phụ thuộc cách vẽ: mô hình Kenney có xương + animation khi đã tải
 * xong, hoặc nhân vật chibi tự dựng (tạo dáng bằng code) trong lúc chờ / khi tải lỗi.
 * `root` do nơi gọi đặt vị trí và hướng mặt; puppet lo tạo dáng bên trong.
 */
export interface Puppet {
  readonly root: THREE.Object3D;
  update(input: PoseInput): void;
  trigger(event: RigEvent): void;
  /** Giải phóng animation mixer khi nhân vật rời cảnh. */
  dispose(): void;
}

class ChibiPuppet implements Puppet {
  readonly root: THREE.Object3D;
  private readonly rig: CharacterRig;

  constructor(kind: CharacterKind, id: string) {
    this.root = characterModel(kind, id);
    this.rig = new CharacterRig(this.root);
  }

  update(input: PoseInput): void {
    this.rig.update(input);
  }

  trigger(event: RigEvent): void {
    this.rig.trigger(event);
  }

  dispose(): void {}
}

export function createPuppet(kind: CharacterKind, id: string): Puppet {
  return (kenneyReady() && createKenneyPuppet(kind, id)) || new ChibiPuppet(kind, id);
}

export { loadKenneyCharacters } from './kenney';
