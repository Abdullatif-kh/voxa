import { BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { t } from './dom';
import type { Region } from './viewer';
import type { Volume } from './volume';

/** Shows the model's regions as solid cubes inside a see-through head. Drag to turn it. */
export function showSolid(host: HTMLElement, volume: Volume, mask: { data: Uint8Array; labels: Region[] }, body: number): { dispose: () => void } {
  const [w, h, n] = volume.dims;
  const [sx, sy, sz] = volume.spacing;
  const at = (x: number, y: number, z: number) => x + w * (y + h * z);
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    host.textContent = t('This device cannot show 3D.', 'هذا الجهاز لا يعرض المشهد المجسّم.');
    return { dispose: () => host.replaceChildren() };
  }
  const scene = new Scene();
  const group = new Group();
  scene.add(group, new HemisphereLight(0xffffff, 0x4a6a94, 2.4));
  const sun = new DirectionalLight(0xffffff, 1.8);
  sun.position.set(-120, 200, 260);
  scene.add(sun);

  const place = new Matrix4();
  const cubes = (mm: number, gap: number, inside: (x: number, y: number, z: number) => boolean) => {
    const step = [sx, sy, sz].map((s) => Math.max(1, Math.round(mm / s))) as [number, number, number];
    const size = [Math.floor(w / step[0]), Math.floor(h / step[1]), Math.floor(n / step[2])] as const;
    const grid = new Uint8Array(size[0] * size[1] * size[2]);
    const g = (x: number, y: number, z: number) => (x < 0 || y < 0 || z < 0 || x >= size[0] || y >= size[1] || z >= size[2] ? 0 : grid[x + size[0] * (y + size[1] * z)]!);
    for (let z = 0; z < size[2]; z++)
      for (let y = 0; y < size[1]; y++)
        for (let x = 0; x < size[0]; x++) grid[x + size[0] * (y + size[1] * z)] = inside(x * step[0] + (step[0] >> 1), y * step[1] + (step[1] >> 1), z * step[2] + (step[2] >> 1)) ? 1 : 0;
    const found: [number, number, number][] = [];
    for (let z = 0; z < size[2]; z++)
      for (let y = 0; y < size[1]; y++)
        for (let x = 0; x < size[0]; x++)
          if (g(x, y, z) && !(g(x - 1, y, z) && g(x + 1, y, z) && g(x, y - 1, z) && g(x, y + 1, z) && g(x, y, z - 1) && g(x, y, z + 1))) found.push([x, y, z]);
    return { found, geometry: new BoxGeometry(step[0] * sx * gap, step[1] * sy * gap, step[2] * sz * gap), step };
  };
  const add = ({ found, geometry, step }: ReturnType<typeof cubes>, material: MeshLambertMaterial | MeshBasicMaterial) => {
    const mesh = new InstancedMesh(geometry, material, found.length);
    found.forEach(([x, y, z], i) => mesh.setMatrixAt(i, place.makeTranslation(((x + 0.5) * step[0] - w / 2) * sx, (n / 2 - (z + 0.5) * step[2]) * sz, ((y + 0.5) * step[1] - h / 2) * -sy)));
    group.add(mesh);
  };

  // `body` separates the patient from the empty air around them.
  const shell = new MeshBasicMaterial({ color: new Color('#5C9BE0'), transparent: true, opacity: 0.07, depthWrite: false });
  add(cubes(w * sx > 220 ? 8 : 5, 0.86, (x, y, z) => volume.data[at(Math.min(w - 1, x), Math.min(h - 1, y), Math.min(n - 1, z))]! > body), shell);
  for (const label of [...mask.labels].reverse()) add(cubes(2, 0.96, (x, y, z) => mask.data[at(x, y, z)] === label.value), new MeshLambertMaterial({ color: new Color(label.color), ...(label.key === 'edema' ? { transparent: true, opacity: 0.13, depthWrite: false } : {}) }));

  const reach = Math.max(w * sx, h * sy, n * sz);
  const camera = new PerspectiveCamera(32, 1, 1, reach * 10);
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'pan-y';
  canvas.setAttribute('aria-label', t('3D view. Drag to turn.', 'عرض مجسّم. اسحب لتدويره.'));
  host.replaceChildren(canvas);

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let yaw = 0.7;
  let pitch = 0.25;
  let distance = reach * 2.15;
  let held: [number, number] | null = null;
  let touched = false;
  let frame = 0;
  const fit = () => {
    const { clientWidth: cw, clientHeight: ch } = host;
    if (!cw || !ch) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(cw, ch, false);
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
  };
  const watcher = new ResizeObserver(fit);
  watcher.observe(host);
  fit();
  const loop = () => {
    frame = requestAnimationFrame(loop);
    if (!touched && !still) yaw += 0.004;
    group.rotation.set(pitch, yaw, 0, 'XYZ');
    camera.position.z = distance / Math.min(1, camera.aspect);
    renderer.render(scene, camera);
  };
  loop();
  canvas.addEventListener('pointerdown', (e) => { held = [e.clientX, e.clientY]; touched = true; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!held) return;
    yaw += (e.clientX - held[0]) * 0.01;
    pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - held[1]) * 0.01));
    held = [e.clientX, e.clientY];
  });
  const drop = () => (held = null);
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); distance = Math.max(reach, Math.min(reach * 5, distance * Math.exp(e.deltaY * 0.002))); }, { passive: false });

  return {
    dispose() {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      group.traverse((o) => { if (o instanceof InstancedMesh) { o.geometry.dispose(); (o.material as MeshBasicMaterial).dispose(); o.dispose(); } });
      renderer.dispose();
      host.replaceChildren();
    },
  };
}
