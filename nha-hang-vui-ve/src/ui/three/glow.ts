import * as THREE from 'three';

/**
 * Vệt sáng giả (light pool): hình tròn mờ dần, cộng sáng (additive) lên bề mặt bên dưới.
 * Không phải nguồn sáng thật nên gần như không tốn GPU: dùng để tạo cảm giác đèn hắt
 * xuống sàn/bàn/vỉa hè ban đêm, bổ sung cho vài PointLight thật.
 */

let radialTexture: THREE.CanvasTexture | null = null;

function radial(): THREE.CanvasTexture {
  if (radialTexture) return radialTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  radialTexture = new THREE.CanvasTexture(canvas);
  return radialTexture;
}

/** Material dùng chung cho một nhóm vệt sáng; đổi `opacity` để bật/tắt cả nhóm theo độ tối. */
export function glowMaterial(color: string): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    map: radial(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
}

const poolGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** Vệt sáng nằm ngang, bán kính theo trục X/Z (để kéo dài thành hình bầu dục). */
export function lightPool(material: THREE.Material, radiusX: number, radiusZ = radiusX): THREE.Mesh {
  const mesh = new THREE.Mesh(poolGeometry, material);
  mesh.scale.set(radiusX * 2, 1, radiusZ * 2);
  mesh.renderOrder = 1;
  mesh.raycast = () => {};
  return mesh;
}
