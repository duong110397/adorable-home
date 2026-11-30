import type * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

/**
 * Lớp (layer) riêng cho nhãn trong nhà: camera tắt lớp này khi xem ngoại thất để nhãn
 * không hiện xuyên qua mặt tiền (nhãn HTML không bị vật thể 3D che).
 */
export const INTERIOR_LABEL_LAYER = 1;
/** Lớp nhãn của tầng 2 khách sạn: chỉ hiện khi xem tầng 2. */
export const HOTEL_LABEL_LAYER = 2;
/** Lớp nhãn của tầng 3 spa: chỉ hiện khi xem tầng 3. */
export const SPA_LABEL_LAYER = 3;

/** Nhãn HTML gắn vào vật thể 3D (bong bóng, tên, huy hiệu). Chỉ ghi DOM khi nội dung đổi. */
export class Label {
  readonly object: CSS2DObject;
  private html = '';
  private className: string;

  constructor(parent: THREE.Object3D, y: number, baseClass: string, layer = INTERIOR_LABEL_LAYER) {
    const el = document.createElement('div');
    el.className = baseClass;
    this.className = baseClass;
    this.object = new CSS2DObject(el);
    this.object.position.set(0, y, 0);
    this.object.center.set(0.5, 1);
    this.object.layers.set(layer);
    this.object.visible = false;
    parent.add(this.object);
  }

  /** `html` phải đã được escape (chỉ ghép từ emoji, số và `esc()`). */
  set(html: string, className?: string): void {
    const el = this.object.element;
    if (html !== this.html) {
      this.html = html;
      el.innerHTML = html;
    }
    if (className !== undefined && className !== this.className) {
      this.className = className;
      el.className = className;
    }
    this.object.visible = html !== '';
  }
}

/**
 * Gỡ một vật thể khỏi cảnh kèm mọi nhãn HTML bên trong. CSS2DObject chỉ tự xoá phần tử DOM
 * khi chính nó bị gỡ, nên gỡ vật cha thì nhãn con sẽ bị bỏ lại trên màn hình.
 */
export function removeWithLabels(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (child instanceof CSS2DObject) child.element.remove();
  });
  object.removeFromParent();
}
