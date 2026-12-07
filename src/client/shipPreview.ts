// Vista previa del barco en el taller: el mismo modelo 3D de la partida, sobre un mar al atardecer, girando despacio.
// Se puede arrastrar para verlo desde otro lado. Si el navegador no tiene WebGL se dibuja la versión plana de siempre.
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import type { ShipLook } from '../shared/ship.ts';
import { el } from './dom.ts';
import { tr } from './i18n.ts';
import { SHIP_COLORS } from './seaView.ts';
import { drawShip } from './shipArt.ts';
import { buildShipGeometries, mainSail } from './shipModel.ts';

export type ShipPreview = {
  /** Marco con el barco, el rótulo con su nombre y la pista de arrastrar. */
  element: HTMLElement;
  setLook: (look: ShipLook) => void;
  setName: (name: string) => void;
  dispose: () => void;
};

/** Cielo de atardecer de abajo (horizonte) arriba. El primer tono también es el de la bruma del mar lejano. */
const SKY: [number, string][] = [
  [0, '#f7b26c'],
  [0.08, '#f4a259'],
  [0.28, '#c9777a'],
  [0.62, '#3f6f88'],
  [1, '#0a3040'],
];
const HAZE = '#f7b26c';

const WOOD = 0x6b4a2e;
/** Cuánto se alarga el casco de la fragata respecto al balandro. */
const FRIGATE_LENGTH = 1.35;
const SHIP_SCALE = 1.4;
const AUTO_SPIN = 0.4;
/** Lo que se hunde el casco en el agua: la línea de flotación queda por encima de la quilla. */
const SINK = -0.17;

const skyColor = (height: number): Color => {
  const t = Math.min(1, Math.max(0, height));
  for (let index = 1; index < SKY.length; index += 1) {
    const upper = SKY[index];
    const lower = SKY[index - 1];
    if (!upper || !lower) continue;
    if (t <= upper[0]) {
      const span = (t - lower[0]) / (upper[0] - lower[0]);
      return new Color(lower[1]).lerp(new Color(upper[1]), span);
    }
  }
  return new Color(SKY[SKY.length - 1]?.[1] ?? '#0a3040');
};

const radialTexture = (stops: [number, string][]): CanvasTexture => {
  const side = 128;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(side / 2, side / 2, 0, side / 2, side / 2, side / 2);
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    context.fillStyle = gradient;
    context.fillRect(0, 0, side, side);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

/** Bandera pirata: fondo negro, calavera y dos huesos cruzados. */
const skullTexture = (): CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (context) {
    const bone = '#f2efe6';
    context.fillStyle = '#0d0d12';
    context.fillRect(0, 0, 192, 128);
    context.strokeStyle = bone;
    context.lineWidth = 9;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(50, 100);
    context.lineTo(142, 36);
    context.moveTo(142, 100);
    context.lineTo(50, 36);
    context.stroke();
    context.fillStyle = bone;
    context.beginPath();
    context.arc(96, 54, 28, 0, Math.PI * 2);
    context.fill();
    context.fillRect(80, 64, 32, 28);
    context.fillStyle = '#0d0d12';
    for (const x of [86, 106]) {
      context.beginPath();
      context.arc(x, 56, 7.5, 0, Math.PI * 2);
      context.fill();
    }
    context.beginPath();
    context.moveTo(96, 64);
    context.lineTo(91, 74);
    context.lineTo(101, 74);
    context.closePath();
    context.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

/** Banderín triangular que sale del palo hacia popa (el origen es la punta del palo). */
const pennantGeometry = (): BufferGeometry => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, -0.13, 0, 0, -0.06, -0.34], 3));
  geometry.computeVertexNormals();
  return geometry;
};

/** Vértices de la vela mayor dentro de la malla de velas (6 filas x 4 columnas x 2 triángulos); detrás va el foque. */
const MAIN_SAIL_VERTICES = 6 * 4 * 6;

/** Pinta de `stripe` las bandas alternas de la vela mayor (cada fila mide 0,153 y empieza a 0,43 de alto). El foque queda liso. */
const stripeSails = (source: BufferGeometry, stripe: string): BufferGeometry => {
  const geometry = source.clone();
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  const tint = new Color(stripe);
  for (let first = 0; first + 2 < Math.min(position.count, MAIN_SAIL_VERTICES); first += 3) {
    const centerY = (position.getY(first) + position.getY(first + 1) + position.getY(first + 2)) / 3;
    if (Math.floor(Math.max(0, centerY - 0.43) / 0.1533) % 2 !== 0) continue;
    for (let corner = 0; corner < 3; corner += 1) color.setXYZ(first + corner, tint.r, tint.g, tint.b);
  }
  color.needsUpdate = true;
  return geometry;
};

const waves = (x: number, z: number, time: number): number =>
  Math.sin(x * 0.9 + time * 1.2) * 0.04 + Math.sin(z * 0.7 - time * 0.9) * 0.04 + Math.sin((x + z) * 1.7 + time * 1.9) * 0.015;

/** Marco de la vista previa: el lienzo, el rótulo con el nombre del barco y la pista de arrastrar. */
const stage = (canvas: HTMLElement, name: string): { element: HTMLElement; plate: HTMLElement } => {
  const plate = el('div', 'ship-nameplate', name);
  const hint = el('div', 'ship-drag-hint', tr('Drag to turn the ship', 'Arrastra para girar el barco'));
  return { element: el('div', 'ship-stage', canvas, plate, hint), plate };
};

/** Versión plana de siempre, para navegadores sin WebGL. */
const flatPreview = (look: ShipLook, name: string): ShipPreview => {
  const canvas = el('canvas', 'ship-preview');
  canvas.width = 320;
  canvas.height = 190;
  const { element, plate } = stage(canvas, name);
  element.classList.add('flat');
  drawShip(canvas, look);
  return {
    element,
    setLook: (next) => drawShip(canvas, next),
    setName: (next) => {
      plate.textContent = next;
    },
    dispose: () => undefined,
  };
};

export const createShipPreview = (initial: ShipLook, initialName: string): ShipPreview => {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  } catch {
    return flatPreview(initial, initialName);
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  const { element, plate } = stage(canvas, initialName);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const scene = new Scene();
  scene.fog = new Fog(new Color(HAZE), 7, 19);
  scene.add(new HemisphereLight(0xfff0dc, 0x1d6f7c, 1.7));
  const key = new DirectionalLight(0xffe2b8, 2.1);
  key.position.set(4, 5, 6);
  scene.add(key);
  // Contraluz cálido del sol: ilumina el borde de velas y casco.
  const rim = new DirectionalLight(0xffa860, 1.2);
  rim.position.set(-6, 3, -8);
  scene.add(rim);

  const camera = new PerspectiveCamera(34, 1, 0.5, 400);

  // ---- Cielo, sol e islas lejanas ----
  const domeGeometry = track(new SphereGeometry(150, 32, 16));
  const domeColors: number[] = [];
  const domePosition = domeGeometry.getAttribute('position');
  for (let index = 0; index < domePosition.count; index += 1) {
    const color = skyColor(domePosition.getY(index) / 150);
    domeColors.push(color.r, color.g, color.b);
  }
  domeGeometry.setAttribute('color', new Float32BufferAttribute(domeColors, 3));
  const dome = new Mesh(domeGeometry, track(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false, depthWrite: false })));
  dome.renderOrder = -3;
  scene.add(dome);

  const glowTexture = track(
    radialTexture([
      [0, 'rgba(255, 232, 170, 0.95)'],
      [0.3, 'rgba(255, 176, 100, 0.45)'],
      [1, 'rgba(255, 150, 90, 0)'],
    ])
  );
  const glow = new Sprite(
    track(new SpriteMaterial({ map: glowTexture, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }))
  );
  glow.scale.set(90, 90, 1);
  glow.position.set(-26, 6, -112);
  glow.renderOrder = -2;
  scene.add(glow);
  const sun = new Mesh(track(new CircleGeometry(5, 40)), track(new MeshBasicMaterial({ color: 0xfff3d1, fog: false })));
  sun.position.set(-26, 6, -110);
  sun.renderOrder = -1;
  scene.add(sun);

  const islandMaterial = track(new MeshBasicMaterial({ color: 0x6b5a73, fog: false }));
  for (const [x, z, radius, height] of [
    [-55, -106, 15, 7],
    [-30, -112, 9, 4.5],
    [44, -102, 17, 6.5],
  ] as const) {
    const island = new Mesh(track(new ConeGeometry(radius, height, 5)), islandMaterial);
    island.position.set(x, -1.2 + height / 2, z);
    scene.add(island);
  }

  // ---- Mar ----
  const waterGeometry = track(new PlaneGeometry(44, 44, 70, 70));
  waterGeometry.rotateX(-Math.PI / 2);
  const water = new Mesh(
    waterGeometry,
    track(new MeshPhongMaterial({ color: 0x167a86, specular: 0xffb36b, shininess: 36, flatShading: true }))
  );
  scene.add(water);
  const waterPosition = waterGeometry.getAttribute('position');

  // ---- Barco ----
  const parts = buildShipGeometries({ pennant: false });
  track(parts.hull);
  track(parts.fittings);
  track(parts.sails);
  const hullMaterial = track(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
  const fittingsMaterial = track(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
  const sailMaterial = track(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, color: 0xfff6e0 }));
  const woodMaterial = track(new MeshLambertMaterial({ color: WOOD }));
  const flagMaterial = track(new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide }));
  const skullMaterial = track(new MeshBasicMaterial({ map: track(skullTexture()), side: DoubleSide }));
  const pennant = track(pennantGeometry());
  const skullGeometry = track(new PlaneGeometry(0.34, 0.23));
  skullGeometry.rotateY(Math.PI / 2);
  skullGeometry.translate(0, -0.105, -0.19);

  const hull = new Mesh(parts.hull, hullMaterial);
  const fittings = new Mesh(parts.fittings, fittingsMaterial);
  const sails = new Mesh(parts.sails, sailMaterial);
  let sailGeometry: BufferGeometry = parts.sails;
  let stripedGeometry: BufferGeometry | null = null;

  // Segundo palo de la fragata: palo, vela y su bandera.
  const foremast = new Group();
  const foremastPole = new Mesh(track(new CylinderGeometry(0.016, 0.026, 0.92, 6)), woodMaterial);
  foremastPole.position.set(0, 0.76, 0.46);
  const foresailGeometry = track(mainSail());
  let foresailStriped: BufferGeometry | null = null;
  const foresail = new Mesh(foresailGeometry, sailMaterial);
  const foreScale = 0.78;
  foresail.scale.setScalar(foreScale);
  foresail.position.set(0, 0.46 - 0.43 * foreScale, 0.46 - 0.12 * foreScale);
  foremast.add(foremastPole, foresail);

  // Banderas: la de cada palo es un banderín del color del barco o la bandera pirata.
  const mainFlag = new Group();
  const foreFlag = new Group();
  foreFlag.scale.setScalar(0.8);
  mainFlag.position.set(0, 1.44, 0.12);
  foreFlag.position.set(0, 1.22, 0.46);
  const mainFlagMesh = new Mesh(pennant, flagMaterial);
  const foreFlagMesh = new Mesh(pennant, flagMaterial);
  const mainSkull = new Mesh(skullGeometry, skullMaterial);
  const foreSkull = new Mesh(skullGeometry, skullMaterial);
  mainFlag.add(mainFlagMesh, mainSkull);
  foreFlag.add(foreFlagMesh, foreSkull);

  const foam = new Mesh(
    track(new RingGeometry(0.86, 1, 48)),
    track(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false, side: DoubleSide }))
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.y = 0.1;

  const boat = new Group();
  boat.add(hull, fittings, sails, foremast, mainFlag, foreFlag);
  const turn = new Group();
  turn.add(boat, foam);
  scene.add(turn);

  // Copia propia: el taller cambia el objeto que le pasa y la comparación con el anterior no serviría.
  let look = { ...initial };
  let frigate = false;
  let pulse = 0;

  const applyLook = (next: ShipLook): void => {
    look = { ...next };
    const color = SHIP_COLORS[next.color] ?? '#ffffff';
    frigate = next.hull === 'frigate';
    hullMaterial.color.set(color);
    flagMaterial.color.set(color);
    // Casco y aparejo se alargan en la fragata; la vela sigue al palo mayor.
    const length = frigate ? FRIGATE_LENGTH : 1;
    hull.scale.z = length;
    fittings.scale.z = length;
    sails.position.z = 0.12 * (length - 1);
    foremast.visible = frigate;
    foreFlag.visible = frigate;
    mainFlag.position.z = 0.12 * length;
    // Vela lisa o a rayas del color del barco.
    stripedGeometry?.dispose();
    foresailStriped?.dispose();
    stripedGeometry = null;
    foresailStriped = null;
    if (next.sail === 'striped') {
      stripedGeometry = stripeSails(parts.sails, color);
      foresailStriped = stripeSails(foresailGeometry, color);
    }
    sailGeometry = stripedGeometry ?? parts.sails;
    sails.geometry = sailGeometry;
    foresail.geometry = foresailStriped ?? foresailGeometry;
    // Bandera pirata o banderín liso.
    const skull = next.flag === 'skull';
    mainFlagMesh.visible = !skull;
    foreFlagMesh.visible = !skull;
    mainSkull.visible = skull;
    foreSkull.visible = skull;
    element.style.setProperty('--ship', color);
    fit();
  };

  // ---- Cámara, tamaño y giro ----
  let aspect = 1.5;
  function fit(): void {
    const base = frigate ? 6 : 5.1;
    const distance = base * Math.max(1, 1.3 / aspect) ** 0.8;
    camera.position.set(0, 0.76 + distance * 0.075, distance);
    camera.lookAt(0, 0.78, 0);
  }
  const resize = (): void => {
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    aspect = width / height;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    fit();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(element);

  let yaw = -0.85;
  let spin = AUTO_SPIN;
  let dragging = false;
  let lastX = 0;
  let lastTime = 0;
  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    lastX = event.clientX;
    lastTime = event.timeStamp;
    canvas.setPointerCapture(event.pointerId);
    element.classList.add('dragged');
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const delta = (event.clientX - lastX) * 0.012;
    const elapsed = Math.max(8, event.timeStamp - lastTime) / 1000;
    yaw += delta;
    spin = Math.max(-6, Math.min(6, delta / elapsed));
    lastX = event.clientX;
    lastTime = event.timeStamp;
  });
  const release = (): void => {
    dragging = false;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // ---- Bucle ----
  let raf = 0;
  let seen = false;
  let waited = 0;
  let previous = 0;
  let disposed = false;

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    observer.disconnect();
    stripedGeometry?.dispose();
    foresailStriped?.dispose();
    for (const item of disposables) item.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };

  const tick = (now: number): void => {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    // El taller se quita de la pantalla sin avisar: cuando el lienzo deja de estar en el documento se libera todo.
    if (!canvas.isConnected) {
      waited += 1;
      if (seen || waited > 180) dispose();
      return;
    }
    if (!seen) {
      seen = true;
      resize();
    }
    const time = now / 1000;
    const dt = Math.min(0.05, previous === 0 ? 0.016 : time - previous);
    previous = time;

    if (!dragging) {
      spin += (AUTO_SPIN - spin) * Math.min(1, dt * 1.6);
      yaw += spin * dt;
    }
    pulse = Math.max(0, pulse - dt * 3.2);
    turn.rotation.y = yaw;
    boat.position.y = SINK + Math.sin(time * 1.4) * 0.035;
    boat.rotation.z = Math.sin(time * 1.1) * 0.035;
    boat.rotation.x = Math.sin(time * 0.9 + 1) * 0.022;
    boat.scale.setScalar(SHIP_SCALE * (1 + Math.sin(Math.min(1, pulse) * Math.PI) * 0.07));
    foam.scale.set(0.52, 0.98 * (frigate ? FRIGATE_LENGTH : 1), 1);
    mainFlag.rotation.y = Math.sin(time * 3.1) * 0.3;
    foreFlag.rotation.y = Math.sin(time * 3.1 + 1.3) * 0.3;

    for (let index = 0; index < waterPosition.count; index += 1) {
      waterPosition.setY(index, waves(waterPosition.getX(index), waterPosition.getZ(index), time));
    }
    waterPosition.needsUpdate = true;
    renderer.render(scene, camera);
  };

  applyLook(initial);
  raf = requestAnimationFrame(tick);

  return {
    element,
    setLook: (next) => {
      if (next.color === look.color && next.hull === look.hull && next.sail === look.sail && next.flag === look.flag) return;
      applyLook(next);
      pulse = 1;
    },
    setName: (next) => {
      plate.textContent = next;
    },
    dispose,
  };
};
