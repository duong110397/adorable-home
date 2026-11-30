import * as THREE from 'three';

/**
 * Thay trang phục cho mô hình Kenney bằng cách dời UV sang ô màu khác trên bảng màu
 * (colormap 512×512 gồm các ô màu). Mỗi đỉnh chỉ gắn một xương nên phân loại theo xương:
 * thân/tay là áo, chân là quần + giày, đầu có mắt/miệng.
 *
 * Lễ tân: váy đỏ (áo + tay áo), chân trần (quần → màu da), giày cao gót đỏ, son đỏ.
 */

type Rgb = readonly [number, number, number];

/** Ô đỏ đậm trên colormap (cột đỏ ở hàng thứ hai), toạ độ UV kiểu glTF (gốc trên-trái). */
const RED_UV: readonly [number, number] = [0.906, 0.625];

const samplers = new WeakMap<object, (u: number, v: number) => Rgb>();

/** Đọc màu texture tại UV (vẽ ảnh ra canvas một lần cho mỗi ảnh). */
function samplerFor(image: CanvasImageSource & { width: number; height: number }): ((u: number, v: number) => Rgb) | null {
  const cached = samplers.get(image);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const sample = (u: number, v: number): Rgb => {
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(u * canvas.width)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(v * canvas.height)));
    const i = (y * canvas.width + x) * 4;
    return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
  };
  samplers.set(image, sample);
  return sample;
}

const near = (a: Rgb, b: Rgb, tolerance = 24): boolean =>
  Math.abs(a[0] - b[0]) <= tolerance && Math.abs(a[1] - b[1]) <= tolerance && Math.abs(a[2] - b[2]) <= tolerance;
const brightness = (c: Rgb): number => (c[0] + c[1] + c[2]) / 3;

/** Một tam giác (3 đỉnh liên tiếp của hình học không đánh chỉ số). */
interface Tri {
  readonly index: number;
  readonly bone: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly color: Rgb;
}

/**
 * Bỏ chỉ số đỉnh để đổi màu từng tam giác độc lập (đỉnh dùng chung sẽ làm màu bị pha
 * thành sọc). Màu tam giác = màu texture tại trọng tâm UV.
 */
function triangles(mesh: THREE.SkinnedMesh, sample: (u: number, v: number) => Rgb): Tri[] {
  mesh.geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const skinIndex = geometry.getAttribute('skinIndex');
  const skinWeight = geometry.getAttribute('skinWeight');
  const bones = mesh.skeleton.bones;
  const list: Tri[] = [];
  for (let t = 0; t * 3 < position.count; t++) {
    const i = t * 3;
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    let u = 0;
    let v = 0;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let j = i; j < i + 3; j++) {
      u += uv.getX(j) / 3;
      v += uv.getY(j) / 3;
      x += position.getX(j) / 3;
      y += position.getY(j) / 3;
      z += position.getZ(j) / 3;
    }
    list.push({ index: t, bone: bones[skinIndex.getComponent(i, best)]?.name ?? '', x, y, z, color: sample(u, v) });
  }
  return list;
}

/** Màu xuất hiện nhiều nhất. */
function dominant(list: readonly Tri[]): Rgb | undefined {
  const counts = new Map<string, { count: number; color: Rgb }>();
  for (const tri of list) {
    const key = tri.color.join(',');
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { count: 1, color: tri.color });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0]?.color;
}

function paint(mesh: THREE.SkinnedMesh, tri: Tri, u: number, v: number): void {
  const uv = mesh.geometry.getAttribute('uv');
  for (let j = tri.index * 3; j < tri.index * 3 + 3; j++) uv.setXY(j, u, v);
  uv.needsUpdate = true;
}

/** UV của một tam giác bất kỳ có màu `color` (để tô màu da lên chỗ khác). */
function uvOf(mesh: THREE.SkinnedMesh, list: readonly Tri[], color: Rgb): [number, number] | null {
  const tri = list.find((t) => near(t.color, color, 2));
  if (!tri) return null;
  const uv = mesh.geometry.getAttribute('uv');
  let u = 0;
  let v = 0;
  for (let j = tri.index * 3; j < tri.index * 3 + 3; j++) {
    u += uv.getX(j) / 3;
    v += uv.getY(j) / 3;
  }
  return [u, v];
}

/**
 * Mặc đồ lễ tân cho một bản sao mô hình Kenney (đã clone bằng SkeletonUtils). Hình học được
 * thay bằng bản riêng nên không ảnh hưởng mô hình gốc dùng chung. Trả về `false` nếu không làm được.
 */
export function dressReceptionist(model: THREE.Object3D): boolean {
  const meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) meshes.push(o);
  });
  const body = meshes.find((m) => m.name.includes('body'));
  const head = meshes.find((m) => m.name.includes('head'));
  const image = (body?.material as THREE.MeshToonMaterial | undefined)?.map?.image as
    | (CanvasImageSource & { width: number; height: number })
    | undefined;
  if (!body || !image) return false;
  const sample = samplerFor(image);
  if (!sample) return false;

  // ---- Đầu: màu da lấy từ mặt (tam giác phía trước, giữa mặt, không tối như mắt/miệng).
  const skinTones: Rgb[] = [];
  if (head) {
    const faces = triangles(head, sample);
    const ys = faces.map((t) => t.y);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const halfWidth = Math.max(...faces.map((t) => Math.abs(t.x)));
    const front = Math.max(...faces.map((t) => t.z));
    const depth = front - Math.min(...faces.map((t) => t.z));
    const facing = faces.filter((t) => t.z > front - depth * 0.2 && Math.abs(t.x) < halfWidth * 0.5);
    const cheeks = facing.filter((t) => t.y < minY + (maxY - minY) * 0.5 && brightness(t.color) >= 70);
    const face = dominant(cheeks);
    if (face) {
      // Gom các sắc độ gần màu mặt (ô màu là dải chuyển nên da có vài sắc độ).
      for (const tri of faces) if (near(tri.color, face, 22) && !skinTones.some((c) => near(c, tri.color, 4))) skinTones.push(tri.color);
    }
    // Miệng (tam giác tối ở dải thấp giữa mặt) → son đỏ. Dải đủ thấp để không dính mi mắt.
    for (const tri of facing) {
      if (tri.y < minY + (maxY - minY) * 0.3 && Math.abs(tri.x) < halfWidth * 0.4 && brightness(tri.color) < 70) {
        paint(head, tri, RED_UV[0], RED_UV[1]);
      }
    }
  }
  const isSkin = (c: Rgb, tolerance = 14) => skinTones.some((tone) => near(c, tone, tolerance));

  // ---- Thân: áo/tay áo → váy đỏ, quần → chân trần, giày → giày cao gót đỏ. Tay để nguyên da.
  const tris = triangles(body, sample);
  const legs = tris.filter((t) => t.bone.startsWith('leg'));
  const skinTri = tris.find((t) => isSkin(t.color));
  const skinUv = skinTri ? uvOf(body, tris, skinTri.color) : null;
  if (!skinUv || legs.length === 0) return false;
  const legBottom = Math.min(...legs.map((t) => t.y));
  const legTop = Math.max(...legs.map((t) => t.y));
  // Cổ chân trở xuống là giày cao gót đỏ, phía trên là chân trần.
  const ankle = legBottom + (legTop - legBottom) * 0.28;
  for (const tri of tris) {
    if (tri.bone.startsWith('leg')) {
      if (tri.y <= ankle) paint(body, tri, RED_UV[0], RED_UV[1]);
      else if (!isSkin(tri.color)) paint(body, tri, skinUv[0], skinUv[1]);
    } else if (!isSkin(tri.color, tri.bone.startsWith('arm') ? 30 : 14)) {
      // Tay: nới ngưỡng vì bàn tay có nhiều sắc độ da hơn mặt.
      paint(body, tri, RED_UV[0], RED_UV[1]);
    }
  }
  return true;
}
