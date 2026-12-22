import { BoxGeometry, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, NearestFilter, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer } from 'three';

const STOPS: [number, string][] = [[0, '#0B1220'], [0.35, '#17407A'], [0.62, '#3F86DB'], [0.85, '#A9CCF7'], [1, '#F4F9FF']];
const ramp = (v: number) => {
  const next = Math.max(1, STOPS.findIndex(([at]) => at >= v));
  const [a, b] = [STOPS[next - 1]!, STOPS[next]!];
  return new Color(a[1]).lerp(new Color(b[1]), (v - a[0]) / (b[0] - a[0]));
};
const CUT = 88;
const MID = new Vector3(CUT - 34, 116, 92);

interface Cube { home: Vector3; drift: Vector3; size: number; phase: number }

/** The brand's brain, made of the voxels of a real MRI. It turns with the pointer, and loose cubes move away and back. */
export async function startHero(host: HTMLElement): Promise<void> {
  const [bytes, texture] = await Promise.all([
    fetch('/samples/brain-voxels.bin').then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)),
    new TextureLoader().loadAsync('/images/brain-cut.webp'),
  ]);
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  const scene = new Scene();
  const brain = new Group();
  scene.add(brain, new HemisphereLight(0xffffff, 0x9cc0ee, 2.1));
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(1, 1.4, 1.6);
  scene.add(sun);

  // The patient's left-right is x, front-back is y, and height is z. On screen: depth, across and up.
  const put = (x: number, y: number, z: number) => new Vector3(y - MID.y, z - MID.z, x - MID.x);

  texture.magFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  const cut = new Mesh(new PlaneGeometry(104, 193), new MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.5, side: DoubleSide }));
  cut.position.copy(put(CUT + 0.05, 52, 96.5));
  brain.add(cut);

  const cubes: Cube[] = [];
  const colors: Color[] = [];
  for (let i = 0; i < bytes.length; i += 5) {
    const [x, y, z, s, c] = bytes.subarray(i, i + 5) as unknown as [number, number, number, number, number];
    const home = put(x + s / 2, y + s / 2, z + s / 2);
    const loose = Math.max(0, (y - 118) / 100);
    const drift = new Vector3(loose * loose * 26, (z - 85) * 0.22 * loose, (x - 50) * 0.2 * loose);
    cubes.push({ home, drift, size: s === 4 && y < 104 ? 4 : s * (s > 8 ? 0.92 : 0.95), phase: (x * 7 + y * 3 + z * 5) % 63 });
    colors.push(ramp(c / 255));
  }
  // The single voxel that matters.
  const target = put(CUT + 9, 140, 84);
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), cubes.length + 1);
  colors.forEach((c, i) => mesh.setColorAt(i, c));
  mesh.setColorAt(cubes.length, new Color('#FF4F1F'));
  brain.add(mesh);

  const camera = new PerspectiveCamera(24, 1, 10, 3000);
  const fit = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(innerWidth < 768 ? 1.5 : 2, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(0, 0, 505 / Math.min(1, camera.aspect / 1.12));
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(fit).observe(host);
  fit();
  host.append(renderer.domElement);

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let [aimX, aimY, turnX, turnY, open, held, extra] = [0, 0, 0, 0, 0, 0, 0];
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    aimX = (e.clientX / innerWidth - 0.5) * 0.5;
    aimY = (e.clientY / innerHeight - 0.5) * 0.24;
  });
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'pan-y';
  canvas.addEventListener('pointerdown', (e) => { held = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (held) { extra += (e.clientX - held) * 0.006; held = e.clientX; } });
  const drop = () => (held = 0);
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  const place = new Matrix4();
  const spot = new Vector3();
  const started = performance.now();
  const paint = (now: number) => {
    const time = (now - started) / 1000;
    open = still ? 1 : 1 - Math.pow(1 - Math.min(1, time / 2.2), 3);
    turnX += (aimX - turnX) * 0.05;
    turnY += (aimY - turnY) * 0.05;
    if (!held) extra *= 0.97;
    brain.rotation.set(0.24 + turnY, -0.52 + turnX + extra, 0, 'XYZ');
    cubes.forEach((cube, i) => {
      const breathe = still ? 1 : 1 + 0.1 * Math.sin(time * 0.8 + cube.phase);
      spot.copy(cube.home).addScaledVector(cube.drift, open * breathe);
      mesh.setMatrixAt(i, place.makeScale(cube.size, cube.size, cube.size).setPosition(spot));
    });
    const pulse = 9.5 + (still ? 0 : Math.sin(time * 2) * 0.5);
    mesh.setMatrixAt(cubes.length, place.makeScale(pulse, pulse, pulse).setPosition(target));
    mesh.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
  };
  paint(performance.now());
  host.classList.add('is-live');

  let frame = 0;
  const loop = (now: number) => { paint(now); frame = requestAnimationFrame(loop); };
  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry!.isIntersecting) frame = requestAnimationFrame(loop);
  }).observe(host);
}
