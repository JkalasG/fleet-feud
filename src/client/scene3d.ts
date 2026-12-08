// Escena 3D del mar con three.js. Se carga solo al abrir el juego (import dinámico).
// Reglas de rendimiento: instancing, pocos materiales, sin sombras, dibujar solo cuando hace falta,
// pausa con la pestaña oculta y bajada automática de calidad (si va mal, el llamador pasa al 2D).
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { MAX_HP } from '../shared/rules.ts';
import { cellKey, cellLabel, type Cell } from '../shared/sea.ts';
import { el } from './dom.ts';
import { tr } from './i18n.ts';
import { icon, type IconName } from './icons.ts';
import { createScenery, type Scenery } from './scenery.ts';
import { buildShipGeometries } from './shipModel.ts';
import { seaLayout, splitFor, type BoardSlot, type SeaLayout, type Split } from './layout.ts';
import {
  SHIP_COLORS,
  SIDE_COLORS,
  fillTag,
  type BoardData,
  type BoardKey,
  type Duel,
  type DuelView,
  type SceneTheme,
  type SeaEffect,
} from './seaView.ts';

const TILT = (42 * Math.PI) / 180;
const FOV = 50;
/** La vista inicial se aleja este factor sobre el encuadre justo del tablero, para que se vean los alrededores. */
const START_FAR = 1.02;
/** Distancia de cámara para la que están pensadas las brumas de cada mapa; más lejos, la bruma se aleja con la cámara. */
const FOG_REF = 18;
const HAZE = 0x9bdcec;
const MAX_PARTICLES = 200;
const SLOW_FPS = 15;
const DEGRADE_AFTER_MS = 3000;
const MAP_SIZE = 96;
const MAX_SHELLS = 30;
const GUIDE_POINTS = 30;
const TRAIL_POINTS = 240;

/** Punto redondo y suave: sin esta textura los puntos de WebGL se dibujan como cuadrados. */
const dotTexture = (): CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext('2d');
  if (context) {
    const radial = context.createRadialGradient(16, 16, 0, 16, 16, 16);
    radial.addColorStop(0, 'rgba(255,255,255,1)');
    radial.addColorStop(0.55, 'rgba(255,255,255,0.85)');
    radial.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = radial;
    context.fillRect(0, 0, 32, 32);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

/** Punto de una parábola entre `from` y `to` (`t` de 0 a 1): sube `apex` por encima de la recta que los une. */
const arcPoint = (from: Vector3, to: Vector3, apex: number, t: number, out: Vector3): Vector3 =>
  out.set(
    from.x + (to.x - from.x) * t,
    from.y + (to.y - from.y) * t + apex * 4 * t * (1 - t),
    from.z + (to.z - from.z) * t
  );

/**
 * Agua del tablero como textura: un degradado radial (profundo en el centro, más claro hacia las esquinas) pintado por
 * píxel. Con el degradado en los vértices del plano cada triángulo interpolaba el color por su cuenta y, al ser el
 * cambio de tono tan pequeño, se marcaban bandas y cuñas diagonales que se movían al mover la cámara.
 */
const boardWaterTexture = (board: { deep: number; shallow: number }): CanvasTexture => {
  const side = 256;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext('2d');
  if (context) {
    const radial = context.createRadialGradient(side / 2, side / 2, 0, side / 2, side / 2, side * Math.SQRT1_2);
    const deep = new Color(board.deep);
    const shallow = new Color(board.shallow);
    const mix = new Color();
    for (let step = 0; step <= 8; step += 1) {
      const t = step / 8;
      mix.copy(deep).lerp(shallow, t * t * 0.9);
      radial.addColorStop(t, `#${mix.getHexString()}`);
    }
    context.fillStyle = radial;
    context.fillRect(0, 0, side, side);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

type SceneOptions = {
  /** Toque en una casilla de uno de los dos tableros. */
  onSelect: (board: BoardKey, cell: Cell) => void;
  /** Diseño del mapa con el que arranca. */
  theme: SceneTheme;
  /** El navegador perdió el contexto WebGL (memoria o GPU): el llamador pasa al 2D sin guardar la preferencia. */
  onLost: () => void;
};

type Anim = { update: (now: number) => boolean };

export const createScene = ({ onSelect, onLost, theme: initialTheme }: SceneOptions): DuelView => {
  const renderer = new WebGLRenderer({
    // Suavizado de bordes: sin él, las siluetas de rocas, islas y lava salen dentadas (pixeladas).
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(HAZE);
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    if (!disposed) onLost();
  });

  const wrap = el('div', 'scene-wrap');
  const minimap = el('canvas', 'minimap');
  minimap.width = MAP_SIZE;
  minimap.height = MAP_SIZE;
  // Esquina de abajo a la derecha: el mando de la cámara (se añade más abajo) y, debajo, el minimapa.
  const dock = el('div', 'sea-dock', minimap);
  wrap.append(canvas, dock);

  const scene = new Scene();
  // Luz de cielo (azul claro arriba, verdemar abajo) y sol cálido; la bruma funde el mar lejano con el cielo.
  const hemisphere = new HemisphereLight(0xdff6ff, 0x2a8aa0, 2);
  scene.add(hemisphere);
  const sun = new DirectionalLight(0xfff0d2, 1.9);
  sun.position.set(-6, 12, 7);
  scene.add(sun);
  scene.fog = new Fog(HAZE, 26, 85);

  const camera = new PerspectiveCamera(FOV, 1, 0.5, 400);
  const target = new Vector3(5, 0, 5);
  let distance = 14;
  let theme = initialTheme;
  // Rango de la bruma del mapa (cerca, lejos); se desplaza con la distancia de la cámara para no tapar mares grandes.
  let fogBase: [number, number] = [26, 85];
  // Cómo van los dos tableros en el mapa (de lado o uno sobre otro) depende de la forma de la pantalla.
  let split: Split = 'x';
  let layout: SeaLayout | null = null;
  let duel: Duel | null = null;

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // ---- Materiales y geometrías compartidos ----
  const flat = (color: number, opacity = 1): MeshBasicMaterial =>
    track(new MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }));
  // Se ven por dentro y por fuera (velas, banderín): sin recorte de caras traseras.
  const shipMaterial = track(new MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: DoubleSide }));
  const tileGeometry = track(new BoxGeometry(0.96, 0.04, 0.96));
  // Barras de vida: un rectángulo oscuro de fondo y otro de color encima, siempre de cara a la cámara y por delante.
  const barGeometry = track(new PlaneGeometry(1, 1));
  const barBackMaterial = track(
    new MeshBasicMaterial({ color: 0x06171f, transparent: true, opacity: 0.88, depthTest: false, depthWrite: false, fog: false })
  );
  // Transparente aunque se vea sólido: así va en el mismo pase que el fondo y manda el renderOrder (el opaco se pintaría antes).
  const barFillMaterial = track(
    new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthTest: false, depthWrite: false, fog: false })
  );
  const ship = buildShipGeometries();
  const hullGeometry = track(ship.hull);
  const fittingsGeometry = track(ship.fittings);
  const sailGeometry = track(ship.sails);
  const dropGeometry = track(new CylinderGeometry(0.2, 0.2, 0.05, 14));
  // Restos en llamas: llama naranja con corazón amarillo (parpadean) y humo que sube.
  const flameGeometry = track(new ConeGeometry(0.2, 0.62, 7));
  flameGeometry.translate(0, 0.31, 0);
  const emberGeometry = track(new ConeGeometry(0.12, 0.42, 6));
  emberGeometry.translate(0, 0.21, 0);
  const smokeGeometry = track(new SphereGeometry(0.2, 7, 5));
  // Espuma elíptica alrededor del casco, alargada en el sentido del barco.
  const foamGeometry = track(new RingGeometry(0.3, 0.52, 20));
  foamGeometry.rotateX(-Math.PI / 2);
  foamGeometry.scale(0.95, 1, 1.5);
  // `dithering` reparte el color con un tramado fino: sin él, un degradado tan suave se ve en escalones.
  const waterMaterial = track(new MeshLambertMaterial({ color: 0xffffff, dithering: true }));
  const gridMaterial = track(
    new LineBasicMaterial({ color: 0xe6fffa, transparent: true, opacity: 0.3 })
  );

  let waterTexture: CanvasTexture | null = null;
  let scenery: Scenery | null = null;

  // ---- Disparo: balas en parábola, estela de puntos y guía del arco ----
  const dots = track(dotTexture());
  const shells = new InstancedMesh(track(new SphereGeometry(0.21, 10, 8)), flat(0xffd23f), MAX_SHELLS);
  shells.count = 0;
  shells.frustumCulled = false;
  scene.add(shells);
  const dotPoints = (
    count: number,
    color: number,
    size: number,
    opacity: number
  ): { points: Points; positions: Float32BufferAttribute; material: PointsMaterial } => {
    const positions = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    for (let i = 0; i < count; i += 1) positions.setY(i, -10);
    const geometry = track(new BufferGeometry());
    geometry.setAttribute('position', positions);
    const material = track(new PointsMaterial({ color, size, map: dots, transparent: true, opacity, depthWrite: false }));
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    scene.add(points);
    return { points, positions, material };
  };
  const guide = dotPoints(GUIDE_POINTS, 0xffd23f, 11, 0);
  // La guía mide lo mismo en pantalla se acerque o se aleje la cámara: así siempre se ve como una línea de trazos.
  guide.material.sizeAttenuation = false;
  guide.points.visible = false;
  const trail = dotPoints(TRAIL_POINTS, 0xffe19a, 0.24, 0.95);
  const trailLife = new Float32Array(TRAIL_POINTS);
  let trailCursor = 0;
  const dropTrail = (at: Vector3): void => {
    const slot = trailCursor;
    trailCursor = (trailCursor + 1) % TRAIL_POINTS;
    trail.positions.setXYZ(slot, at.x, at.y, at.z);
    trailLife[slot] = 0.5;
    trail.positions.needsUpdate = true;
  };

  // ---- Partículas: un conjunto fijo que se reutiliza ----
  const particlePositions = new Float32BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3);
  const particleGeometry = track(new BufferGeometry());
  particleGeometry.setAttribute('position', particlePositions);
  for (let i = 0; i < MAX_PARTICLES; i += 1) particlePositions.setY(i, -10);
  const particleMaterial = track(
    new PointsMaterial({ color: 0xffffff, size: 0.34, map: dots, transparent: true, depthWrite: false })
  );
  const shockMaterial = track(new MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false }));
  const shock = new Mesh(track(new RingGeometry(0.55, 0.75, 40)), shockMaterial);
  shock.rotation.x = -Math.PI / 2;
  shock.visible = false;
  scene.add(shock);
  const fireMaterial = track(new MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0, depthWrite: false }));
  const fireball = new Mesh(track(new SphereGeometry(0.5, 12, 10)), fireMaterial);
  fireball.visible = false;
  scene.add(fireball);
  let impact: { at: Vector3; start: number; hit: boolean } | null = null;
  const particles = new Points(particleGeometry, particleMaterial);
  particles.frustumCulled = false;
  scene.add(particles);
  const velocity = new Float32Array(MAX_PARTICLES * 3);
  const life = new Float32Array(MAX_PARTICLES);
  let particleCursor = 0;

  const burst = (at: Vector3, count: number, upward: number, height = 0.3): void => {
    for (let i = 0; i < count; i += 1) {
      const slot = particleCursor;
      particleCursor = (particleCursor + 1) % MAX_PARTICLES;
      particlePositions.setXYZ(slot, at.x, height, at.z);
      velocity[slot * 3] = (Math.random() - 0.5) * 2.4;
      velocity[slot * 3 + 1] = upward * (0.6 + Math.random());
      velocity[slot * 3 + 2] = (Math.random() - 0.5) * 2.4;
      life[slot] = 0.7 + Math.random() * 0.3;
    }
  };

  // ---- Estado ----
  const anims: Anim[] = [];
  // Letreros con el resultado, pegados a la casilla en pantalla mientras duran.
  type Callout = { node: HTMLElement; at: Vector3; start: number };
  const callouts: Callout[] = [];
  const CALLOUT_MS = 2200;
  const showCallout = (at: Vector3, text: string, tone: 'water' | 'hit'): void => {
    const node = el('div', `shot-callout ${tone}`, icon(tone === 'hit' ? 'flame' : 'droplet'), text);
    wrap.append(node);
    callouts.push({ node, at: at.clone(), start: performance.now() });
    requestLoop();
  };
  let quality = 0;
  let disposed = false;
  let raf = 0;
  let lastWave = 0;
  const frameTimes: number[] = [];

  // ---- Dibujo de los datos ----
  const dummy = new Object3D();
  // Primero el rumbo (eje Y), después el cabeceo y el balanceo en los ejes del propio barco.
  dummy.rotation.order = 'YXZ';
  const tint = new Color();

  const fill = (mesh: InstancedMesh, cells: Cell[], y = 0): void => {
    cells.forEach((cell, index) => {
      dummy.position.set(cell.x + 0.5, y, cell.y + 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.count = cells.length;
    mesh.instanceMatrix.needsUpdate = true;
  };

  type Ship = { cell: Cell; color: string; scale: number; sunk: boolean; mine: boolean; heading: number };

  // Cada barco apunta hacia +x con una pequeña variación fija (no cambia entre repintados).
  const headingFor = (cell: Cell): number => {
    const noise = Math.sin(cell.x * 12.9898 + cell.y * 78.233) * 43758.5453;
    return Math.PI / 2 + (noise - Math.floor(noise) - 0.5) * 0.5;
  };

  // Capas con instancing; cada tablero tiene las suyas y se recrean cuando cambia el mapa o su tamaño.
  type Layers = {
    fog: InstancedMesh;
    scan: InstancedMesh;
    dim: InstancedMesh;
    preview: InstancedMesh;
    drops: InstancedMesh;
    flames: InstancedMesh;
    embers: InstancedMesh;
    smoke: InstancedMesh;
    foam: InstancedMesh;
    hulls: InstancedMesh;
    fittings: InstancedMesh;
    sails: InstancedMesh;
    barBack: InstancedMesh;
    barFill: InstancedMesh;
  };

  /**
   * Un tablero dentro del mapa: agua, cuadrícula, casillas, barcos, restos en llamas y marcadores. Vive en un grupo con
   * su esquina noroeste como origen, así que dentro todo se mide en casillas; `world` pasa a coordenadas del mapa.
   */
  const createBoardView = (key: BoardKey) => {
    const group = new Group();
    scene.add(group);
    let slot: BoardSlot = { size: 10, x: 0, z: 0 };
    let water: Mesh | null = null;
    let grid: LineSegments | null = null;
    let layers: Layers | null = null;
    let data: BoardData | null = null;
    let shipList: Ship[] = [];
    let hitCells: Cell[] = [];
    // Posición y rumbo del barco propio mientras se desliza al moverlo.
    let glide: { x: number; z: number; heading: number } | null = null;
    let moving: { from: Cell; to: Cell } | null = null;
    // Rumbo del barco que dispara (se queda apuntando al último blanco) y retroceso del cañonazo (de 1 a 0).
    let aim: number | null = null;
    let kick = 0;

    const materials = {
      fog: flat(0x0b3d56, 0.36),
      scan: flat(0xb794f6, 0.3),
      dim: flat(0x000000, 0.55),
      preview: flat(0xffffff, 0.35),
      drops: flat(0xe9f7f2),
      flames: flat(0xff7a1a),
      embers: flat(0xffd23f),
      smoke: flat(0x2f353c, 0.55),
      foam: flat(0xffffff, 0.55),
    };

    const selectionMaterial = track(new MeshBasicMaterial({ color: 0xffffff, wireframe: true }));
    const selection = new Mesh(track(new BoxGeometry(0.98, 0.3, 0.98)), selectionMaterial);
    selection.visible = false;
    group.add(selection);
    const ringMaterial = track(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
    const ring = new Mesh(track(new RingGeometry(0.5, 0.58, 24)), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.07;
    ring.visible = false;
    group.add(ring);

    const makeLayer = (geometry: BufferGeometry, material: Material, capacity: number): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, material, capacity);
      mesh.count = 0;
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    };

    const dispose = (): void => {
      for (const item of [water, grid]) {
        if (!item) continue;
        group.remove(item);
        item.geometry.dispose();
      }
      water = null;
      grid = null;
      if (layers) {
        for (const mesh of Object.values(layers)) {
          group.remove(mesh);
          mesh.dispose();
        }
      }
      layers = null;
    };

    const build = (next: BoardSlot): void => {
      dispose();
      slot = next;
      const size = next.size;
      group.position.set(next.x, 0, next.z);

      // Agua del tablero: más clara en los bordes y un poco más profunda hacia el centro.
      const plane = new PlaneGeometry(size, size);
      plane.rotateX(-Math.PI / 2);
      plane.translate(size / 2, 0, size / 2);
      water = new Mesh(plane, waterMaterial);
      group.add(water);

      // Toda la cuadrícula es una sola geometría de líneas.
      const lines: number[] = [];
      for (let i = 0; i <= size; i += 1) {
        lines.push(i, 0.03, 0, i, 0.03, size, 0, 0.03, i, size, 0.03, i);
      }
      const gridGeometry = new BufferGeometry();
      gridGeometry.setAttribute('position', new Float32BufferAttribute(lines, 3));
      grid = new LineSegments(gridGeometry, gridMaterial);
      group.add(grid);

      const cap = size * size + 4;
      layers = {
        fog: makeLayer(tileGeometry, materials.fog, cap),
        scan: makeLayer(tileGeometry, materials.scan, cap),
        dim: makeLayer(tileGeometry, materials.dim, cap),
        preview: makeLayer(tileGeometry, materials.preview, cap),
        drops: makeLayer(dropGeometry, materials.drops, cap),
        flames: makeLayer(flameGeometry, materials.flames, cap),
        embers: makeLayer(emberGeometry, materials.embers, cap),
        smoke: makeLayer(smokeGeometry, materials.smoke, cap * 2),
        foam: makeLayer(foamGeometry, materials.foam, cap),
        hulls: makeLayer(hullGeometry, shipMaterial, cap),
        fittings: makeLayer(fittingsGeometry, shipMaterial, cap),
        sails: makeLayer(sailGeometry, shipMaterial, cap),
        barBack: makeLayer(barGeometry, barBackMaterial, cap),
        barFill: makeLayer(barGeometry, barFillMaterial, cap),
      };
      layers.barBack.renderOrder = 20;
      layers.barFill.renderOrder = 21;
      layers.fog.position.y = 0.1;
      layers.scan.position.y = 0.11;
      layers.dim.position.y = 0.2;
      layers.preview.position.y = 0.15;
    };

    /** Centro de una casilla en coordenadas del propio tablero y en las del mapa. */
    const local = (cell: Cell): Vector3 => new Vector3(cell.x + 0.5, 0, cell.y + 0.5);
    const world = (cell: Cell): Vector3 => new Vector3(cell.x + 0.5 + slot.x, 0, cell.y + 0.5 + slot.z);

    /** Casilla bajo un punto del mapa, o null si el punto cae fuera de este tablero. */
    const cellAt = (point: Vector3): Cell | null => {
      const cell = { x: Math.floor(point.x - slot.x), y: Math.floor(point.z - slot.z) };
      return cell.x < 0 || cell.y < 0 || cell.x >= slot.size || cell.y >= slot.size ? null : cell;
    };

    // Posición de cada barco; con calidad completa se mecen suavemente sobre las olas.
    const writeShips = (now: number): void => {
      const current = layers;
      if (!current) return;
      const sway = quality === 0 && now > 0;
      shipList.forEach((boat, index) => {
        const gliding = boat.mine ? glide : null;
        const bob = sway && !boat.sunk ? Math.sin(now / 650 + index * 1.7) : 0;
        let x = gliding ? gliding.x : boat.cell.x + 0.5;
        let z = gliding ? gliding.z : boat.cell.y + 0.5;
        const heading = gliding ? gliding.heading : boat.mine && aim !== null ? aim : boat.heading;
        // El cañonazo empuja al barco hacia atrás y vuelve.
        if (boat.mine && kick > 0) {
          x -= Math.sin(heading) * 0.22 * kick;
          z -= Math.cos(heading) * 0.22 * kick;
        }
        // Hundido: proa arriba, escorado y bajo el agua. Si no, cabeceo y balanceo suaves.
        dummy.position.set(x, boat.sunk ? -0.12 : bob * 0.03, z);
        dummy.rotation.set(boat.sunk ? -0.3 : bob * 0.05, heading, boat.sunk ? 0.5 : Math.cos(now / 800 + index) * 0.04);
        dummy.scale.setScalar(boat.scale);
        dummy.updateMatrix();
        current.hulls.setMatrixAt(index, dummy.matrix);
        current.fittings.setMatrixAt(index, dummy.matrix);
        // Los restos pierden las velas.
        if (boat.sunk) {
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
        }
        current.sails.setMatrixAt(index, dummy.matrix);
        // Espuma pegada al agua (sin mecerse); un barco hundido no la tiene.
        dummy.position.set(x, 0.05, z);
        dummy.rotation.set(0, heading, 0);
        dummy.scale.setScalar(boat.sunk ? 0.0001 : boat.scale * (1 + Math.sin(now / 500 + index) * 0.04));
        dummy.updateMatrix();
        current.foam.setMatrixAt(index, dummy.matrix);
      });
      current.hulls.instanceMatrix.needsUpdate = true;
      current.fittings.instanceMatrix.needsUpdate = true;
      current.sails.instanceMatrix.needsUpdate = true;
      current.foam.instanceMatrix.needsUpdate = true;
    };

    // Restos en llamas: la llama parpadea y dos bocanadas de humo suben y se disipan.
    const writeFlames = (now: number): void => {
      const current = layers;
      if (!current) return;
      const animate = quality === 0;
      hitCells.forEach((cell, index) => {
        const flicker = animate ? 1 + Math.sin(now / 90 + index * 2.3) * 0.18 + Math.sin(now / 47 + index) * 0.1 : 1;
        dummy.position.set(cell.x + 0.5, 0.2, cell.y + 0.5);
        dummy.rotation.set(0, now / 900 + index, 0);
        dummy.scale.set(1, flicker, 1);
        dummy.updateMatrix();
        current.flames.setMatrixAt(index, dummy.matrix);
        dummy.scale.set(1, flicker * 1.12, 1);
        dummy.updateMatrix();
        current.embers.setMatrixAt(index, dummy.matrix);
        if (!animate) return;
        for (let puff = 0; puff < 2; puff += 1) {
          const phase = (now / 2600 + index * 0.37 + puff * 0.5) % 1;
          dummy.position.set(
            cell.x + 0.5 + Math.sin(phase * 6 + index) * 0.1,
            0.6 + phase * 1.2,
            cell.y + 0.5 + Math.cos(phase * 5 + index) * 0.08
          );
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.001 + Math.sin(Math.PI * phase) * 0.9);
          dummy.updateMatrix();
          current.smoke.setMatrixAt(index * 2 + puff, dummy.matrix);
        }
      });
      current.flames.instanceMatrix.needsUpdate = true;
      current.embers.instanceMatrix.needsUpdate = true;
      current.smoke.instanceMatrix.needsUpdate = true;
    };

    const BAR_WIDTH = 0.92;
    const BAR_HEIGHT = 0.2;
    /** Barras de vida sobre los barcos que han recibido daño. */
    const writeBars = (bars: { cell: Cell; hp: number }[]): void => {
      if (!layers) return;
      bars.forEach((bar, index) => {
        const fraction = Math.max(0, Math.min(1, bar.hp / MAX_HP));
        const x = bar.cell.x + 0.5;
        const z = bar.cell.y + 0.5;
        // El plano mira a la cámara (que siempre tiene la misma inclinación) y la barra llena crece desde la izquierda.
        dummy.rotation.set(-TILT, 0, 0);
        dummy.position.set(x, 1.9, z);
        dummy.scale.set(BAR_WIDTH + 0.08, BAR_HEIGHT + 0.06, 1);
        dummy.updateMatrix();
        layers?.barBack.setMatrixAt(index, dummy.matrix);
        dummy.position.set(x - (BAR_WIDTH * (1 - fraction)) / 2, 1.9, z);
        dummy.scale.set(Math.max(0.001, BAR_WIDTH * fraction), BAR_HEIGHT, 1);
        dummy.updateMatrix();
        layers?.barFill.setMatrixAt(index, dummy.matrix);
        layers?.barFill.setColorAt(index, tint.set(fraction > 0.6 ? '#3ddc97' : fraction > 0.3 ? '#ffd23f' : '#ff4d4d'));
      });
      for (const mesh of [layers.barBack, layers.barFill]) {
        mesh.count = bars.length;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    };

    const draw = (next: BoardData): void => {
      data = next;
      if (!layers) return;

      const known = new Set([...next.hits, ...next.damaged, ...next.waters, ...next.scanned].map(cellKey));
      const unknown: Cell[] = [];
      if (next.fog) {
        for (let x = 0; x < next.size; x += 1) {
          for (let y = 0; y < next.size; y += 1) {
            if (!known.has(cellKey({ x, y }))) unknown.push({ x, y });
          }
        }
      }
      fill(layers.fog, unknown);
      fill(layers.scan, next.fog ? next.scanned : []);
      fill(layers.dim, next.dim);
      fill(layers.preview, next.preview);
      fill(layers.drops, next.waters, 0.1);
      hitCells = next.hits;
      layers.flames.count = hitCells.length;
      layers.embers.count = hitCells.length;
      layers.smoke.count = quality === 0 ? hitCells.length * 2 : 0;
      writeFlames(performance.now());

      // Barcos: aliados, avistados, restos y el mío. Una capa de cascos, otra de herrajes y otra de velas.
      const ships: Ship[] = [];
      for (const ally of next.allies) {
        ships.push({
          cell: ally,
          color: ally.alive ? SIDE_COLORS[next.side] : '#555555',
          scale: 1.3,
          sunk: !ally.alive,
          mine: false,
          heading: headingFor(ally),
        });
      }
      // Los enemigos avistados miran hacia el lado contrario.
      const damagedKeys = new Set(next.damaged.map(cellKey));
      for (const cell of next.spotted) {
        if (damagedKeys.has(cellKey(cell))) continue;
        ships.push({ cell, color: '#b794f6', scale: 1.4, sunk: false, mine: false, heading: headingFor(cell) + Math.PI });
      }
      // Un barco enemigo tocado que sigue a flote se ve igual que uno avistado, con su barra de vida.
      for (const cell of next.damaged) {
        ships.push({ cell, color: '#b794f6', scale: 1.4, sunk: false, mine: false, heading: headingFor(cell) + Math.PI });
      }
      for (const cell of next.hits) {
        ships.push({ cell, color: '#3d3d3d', scale: 1.2, sunk: true, mine: false, heading: headingFor(cell) });
      }
      if (next.mine) {
        ships.push({
          cell: moving ? moving.from : next.mine,
          color: SHIP_COLORS[next.mineColor] ?? '#ffffff',
          scale: 1.65,
          sunk: false,
          mine: true,
          heading: Math.PI / 2,
        });
      }
      shipList = ships;
      ships.forEach((boat, index) => {
        layers?.hulls.setColorAt(index, tint.set(boat.color));
        layers?.fittings.setColorAt(index, tint.set(boat.sunk ? '#4d4d4d' : '#ffffff'));
        layers?.sails.setColorAt(index, tint.set('#fff6e0'));
      });
      for (const mesh of [layers.hulls, layers.fittings, layers.sails]) {
        mesh.count = ships.length;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      layers.foam.count = ships.length;
      writeShips(performance.now());

      const bars: { cell: Cell; hp: number }[] = next.damaged.map((ship) => ({ cell: ship, hp: ship.hp }));
      for (const ally of next.allies) {
        if (ally.alive && ally.hp < MAX_HP) bars.push({ cell: ally, hp: ally.hp });
      }
      if (next.mine && next.mineHp > 0 && next.mineHp < MAX_HP) {
        bars.push({ cell: moving ? moving.from : next.mine, hp: next.mineHp });
      }
      writeBars(bars);

      selection.visible = next.selected !== null;
      if (next.selected) {
        selection.position.copy(local(next.selected)).setY(0.15);
        selectionMaterial.color.set(SIDE_COLORS[next.side]);
      }
      ring.visible = next.mine !== null;
      if (next.mine && !moving) ring.position.copy(local(next.mine)).setY(0.07);
      ringMaterial.color.set(next.mineSpotted ? '#ff4d6d' : '#ffffff');
    };

    /** Tu barco se desliza de una casilla a otra. */
    const glideShip = (from: Cell, to: Cell, begin: number): Promise<void> => {
      moving = { from, to };
      aim = null;
      const dx = to.x - from.x;
      const dz = to.y - from.y;
      const heading = dx === 0 && dz === 0 ? Math.PI / 2 : Math.atan2(dx, dz);
      return new Promise((resolve) => {
        anims.push({
          update: (now) => {
            const t = Math.min((now - begin) / 1000, 1);
            const eased = t * t * (3 - 2 * t);
            const x = from.x + 0.5 + dx * eased;
            const z = from.y + 0.5 + dz * eased;
            glide = { x, z, heading };
            ring.position.set(x, 0.07, z);
            writeShips(now);
            if (t < 1) return true;
            glide = null;
            moving = null;
            resolve();
            return false;
          },
        });
        requestLoop();
      });
    };

    /** Onda que se expande desde el centro de la zona escaneada. */
    const scanWave = (area: Cell[], begin: number): Promise<void> =>
      new Promise((resolve) => {
        const wave = new Mesh(track(new RingGeometry(0.9, 1, 32)), flat(0xb794f6, 0.8));
        wave.rotation.x = -Math.PI / 2;
        const middle = area[Math.floor(area.length / 2)];
        if (middle) wave.position.copy(local(middle)).setY(0.25);
        group.add(wave);
        anims.push({
          update: (now) => {
            const t = Math.min((now - begin) / 1500, 1);
            wave.scale.setScalar(0.5 + t * 4);
            if (t < 1) return true;
            group.remove(wave);
            resolve();
            return false;
          },
        });
        requestLoop();
      });

    /** Tu barco en este tablero: su sitio en el mapa y hacia dónde mira (hacia el último blanco, si apuntó). */
    const shipAt = (): { at: Vector3; heading: number } | null => {
      const found = shipList.find((boat) => boat.mine);
      if (!found) return null;
      return { at: new Vector3(found.cell.x + 0.5 + slot.x, 0, found.cell.y + 0.5 + slot.z), heading: aim ?? found.heading };
    };

    return {
      key,
      group,
      get slot() {
        return slot;
      },
      get data() {
        return data;
      },
      get ring() {
        return ring;
      },
      get moving() {
        return moving;
      },
      build,
      dispose,
      draw,
      local,
      world,
      cellAt,
      writeShips,
      writeFlames,
      glideShip,
      scanWave,
      shipAt,
      turn: (heading: number): void => {
        aim = heading;
      },
      kick: (): void => {
        kick = 1;
      },
      relax: (dt: number): void => {
        if (kick > 0) kick = Math.max(0, kick - dt * 3);
      },
      /** Olas del agua del tablero (con calidad completa), barcos y llamas. */
      waves: (now: number): void => {
        if (water) {
          const position = water.geometry.getAttribute('position');
          for (let i = 0; i < position.count; i += 1) {
            position.setY(i, Math.sin(now / 700 + position.getX(i) * 0.9 + position.getZ(i) * 0.7) * 0.035);
          }
          position.needsUpdate = true;
        }
        writeShips(now);
        writeFlames(now);
      },
      /** Sin humo (equipo lento). */
      clearSmoke: (): void => {
        if (layers) layers.smoke.count = 0;
      },
      pulse: (now: number): void => {
        if (ring.visible && !moving) ring.scale.setScalar(1 + Math.sin(now / 250) * 0.08);
      },
    };
  };

  const enemy = createBoardView('enemy');
  const mine = createBoardView('mine');
  const boards = [enemy, mine];

  const disposeSea = (): void => {
    for (const board of boards) board.dispose();
    waterTexture?.dispose();
    waterTexture = null;
    scenery?.dispose();
    scenery = null;
  };

  // ---- Rótulos de cada mar, pegados a la parte de arriba de su tablero ----
  const tags = boards.map((board) => {
    const node = el('div', `board-tag ${board.key}`);
    wrap.append(node);
    return { board, node };
  });

  // ---- Cámara ----
  const raycaster = new Raycaster();
  const seaPlane = new Plane(new Vector3(0, 1, 0), 0);

  const pointOnSea = (ndc: Vector2): Vector3 | null => {
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(seaPlane, new Vector3());
  };

  const mapContext = minimap.getContext('2d');
  const drawMinimap = (): void => {
    if (!mapContext || !duel || !layout) return;
    const scale = minimap.width / layout.width;
    mapContext.fillStyle = '#06171f';
    mapContext.fillRect(0, 0, minimap.width, minimap.height);
    for (const board of boards) {
      const data = board.data;
      if (!data) continue;
      const { x, z, size } = board.slot;
      mapContext.fillStyle = 'rgba(233, 247, 242, 0.1)';
      mapContext.fillRect(x * scale, z * scale, size * scale, size * scale);
      const mark = (cells: Cell[], color: string): void => {
        mapContext.fillStyle = color;
        for (const cell of cells) {
          mapContext.fillRect((x + cell.x) * scale, (z + cell.y) * scale, Math.max(2, scale), Math.max(2, scale));
        }
      };
      mark(data.waters, '#e9f7f2');
      mark(data.hits, '#ffd23f');
      mark(data.spotted, '#b794f6');
      mark(data.allies, SIDE_COLORS[data.side]);
      if (data.mine) mark([data.mine], '#ffffff');
    }

    // Rectángulo con la zona que se está viendo.
    const corners = [new Vector2(-1, -1), new Vector2(1, -1), new Vector2(1, 1), new Vector2(-1, 1)];
    mapContext.strokeStyle = '#ffffff';
    mapContext.lineWidth = 1.5;
    mapContext.beginPath();
    corners.forEach((corner, index) => {
      const point = pointOnSea(corner) ?? target;
      const px = Math.min(Math.max(point.x, 0), layout?.width ?? 0) * scale;
      const py = Math.min(Math.max(point.z, 0), layout?.depth ?? 0) * scale;
      if (index === 0) mapContext.moveTo(px, py);
      else mapContext.lineTo(px, py);
    });
    mapContext.closePath();
    mapContext.stroke();
  };

  const requestLoop = (): void => {
    if (!raf && !disposed) raf = requestAnimationFrame(step);
  };

  const placeCamera = (): void => {
    const width = layout?.width ?? 10;
    const depth = layout?.depth ?? 10;
    distance = Math.min(Math.max(distance, 5), Math.max(width, depth) * 2.6 + 14);
    target.x = Math.min(Math.max(target.x, 0), width);
    target.z = Math.min(Math.max(target.z, 0), depth);
    camera.position.set(target.x, distance * Math.sin(TILT), target.z + distance * Math.cos(TILT));
    camera.lookAt(target);
    camera.updateMatrixWorld();
    if (scene.fog instanceof Fog) {
      const push = Math.max(0, distance - FOG_REF);
      scene.fog.near = fogBase[0] + push;
      scene.fog.far = fogBase[1] + push;
    }
    // En vertical el mando solo aparece cuando la cámara ya no está encuadrada (ver el CSS).
    dock.classList.toggle('adrift', !autoFit);
    drawMinimap();
    requestLoop();
  };

  // Mientras el jugador no toque la cámara, el encuadre se recalcula con cada cambio de tamaño de la pantalla.
  let autoFit = true;
  const fitView = (): void => {
    autoFit = true;
    const width = layout?.width ?? 10;
    const depth = layout?.depth ?? 10;
    // Zona que debe verse entera: los dos tableros, los rótulos por arriba y, por abajo, las letras del borde de
    // delante y tu barco, que espera delante.
    const front = 1.3;
    const minX = -0.8;
    const maxX = width + 0.8;
    const minZ = -1.6;
    const maxZ = depth + front;
    target.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    const corners = [
      new Vector3(minX, 0, minZ),
      new Vector3(maxX, 0, minZ),
      new Vector3(maxX, 0, maxZ),
      new Vector3(minX, 0, maxZ),
    ];
    const probe = new Vector3();
    // ¿Caben las cuatro esquinas a esta distancia? (con un pequeño margen en los bordes de la pantalla)
    const fits = (away: number): boolean => {
      camera.position.set(target.x, away * Math.sin(TILT), target.z + away * Math.cos(TILT));
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return corners.every((corner) => {
        probe.copy(corner).project(camera);
        return Math.abs(probe.x) <= 0.96 && Math.abs(probe.y) <= 0.94;
      });
    };
    let near = 6;
    let far = Math.max(width, depth) * 2.6 + 14;
    for (let step = 0; step < 24; step += 1) {
      const middle = (near + far) / 2;
      if (fits(middle)) far = middle;
      else near = middle;
    }
    distance = far * START_FAR;
    placeCamera();
  };

  // Mueve la cámara con suavidad (en lugar de saltar) hacia un punto y una distancia.
  const flyTo = (x: number, z: number, nextDistance: number, duration: number): void => {
    const fromX = target.x;
    const fromZ = target.z;
    const fromDistance = distance;
    const begin = performance.now();
    anims.push({
      update: (now) => {
        const t = Math.min((now - begin) / duration, 1);
        const eased = t * t * (3 - 2 * t);
        target.x = fromX + (x - fromX) * eased;
        target.z = fromZ + (z - fromZ) * eased;
        distance = fromDistance + (nextDistance - fromDistance) * eased;
        placeCamera();
        return t < 1;
      },
    });
    requestLoop();
  };

  // ---- Entrada: un dedo arrastra, dos hacen zoom, un toque selecciona, doble toque acerca ----
  const pointers = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let pinch = 0;
  let lastTap = 0;

  const onDown = (event: PointerEvent): void => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) moved = 0;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    }
  };

  const onMove = (event: PointerEvent): void => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, next);
    if (pointers.size === 1) {
      const dx = next.x - previous.x;
      const dy = next.y - previous.y;
      moved += Math.abs(dx) + Math.abs(dy);
      autoFit = false;
      const unit = (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / canvas.clientHeight;
      target.x -= dx * unit;
      target.z -= (dy * unit) / Math.sin(TILT);
      placeCamera();
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      if (!a || !b) return;
      const current = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0 && current > 0) distance *= pinch / current;
      pinch = current;
      moved = 99;
      autoFit = false;
      placeCamera();
    }
  };

  const onUp = (event: PointerEvent): void => {
    const single = pointers.size === 1;
    pointers.delete(event.pointerId);
    if (!single || moved > 8) return;
    const rect = canvas.getBoundingClientRect();
    const point = pointOnSea(
      new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      )
    );
    if (!point) return;
    // El toque cae en uno de los dos tableros (o fuera de los dos: no hace nada).
    for (const board of boards) {
      const cell = board.cellAt(point);
      if (!cell) continue;
      const now = performance.now();
      if (now - lastTap < 300) {
        const at = board.world(cell);
        flyTo(at.x, at.z, 8, 450);
        autoFit = false;
      }
      lastTap = now;
      onSelect(board.key, cell);
      return;
    }
  };

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    autoFit = false;
    distance *= Math.exp(event.deltaY * 0.001);
    placeCamera();
  };

  const onMinimap = (event: PointerEvent): void => {
    if (!layout) return;
    autoFit = false;
    const rect = minimap.getBoundingClientRect();
    target.set(
      ((event.clientX - rect.left) / rect.width) * layout.width,
      0,
      ((event.clientY - rect.top) / rect.height) * layout.depth
    );
    placeCamera();
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  minimap.addEventListener('pointerdown', onMinimap);

  // Controles táctiles de la cámara: acercar, alejar y encuadrar todo el mar.
  const control = (symbol: IconName, name: string, action: () => void): HTMLButtonElement => {
    const button = el('button', 'secondary', icon(symbol));
    button.setAttribute('aria-label', name);
    button.addEventListener('click', action);
    return button;
  };
  wrap.append(
    el(
      'div',
      'sea-controls',
      control('plus', 'Zoom in', () => {
        autoFit = false;
        distance *= 0.75;
        placeCamera();
      }),
      control('minus', 'Zoom out', () => {
        autoFit = false;
        distance /= 0.75;
        placeCamera();
      }),
      control('locate-fixed', 'Fit view', fitView)
    )
  );

  // Mando de la cámara: cada flecha desplaza el encuadre mientras la mantienes pulsada (con teclado, un paso por
  // pulsación) y el botón del centro lleva la cámara a tu barco.
  const PAN_SCREENS_PER_SECOND = 0.5;
  const pan = (dx: number, dz: number, name: string, symbol: IconName): HTMLButtonElement => {
    const button = el('button', `secondary pad-${name}`, icon(symbol));
    button.setAttribute('aria-label', `Move view ${name}`);
    let held = false;
    const release = (event: PointerEvent): void => {
      if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
      held = false;
    };
    const visibleHeight = (): number => 2 * distance * Math.tan((camera.fov * Math.PI) / 360);
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      autoFit = false;
      held = true;
      let last = performance.now();
      anims.push({
        update: (now) => {
          const seconds = Math.min((now - last) / 1000, 0.1);
          last = now;
          const step = visibleHeight() * PAN_SCREENS_PER_SECOND * seconds;
          target.x += dx * step;
          target.z += (dz * step) / Math.sin(TILT);
          placeCamera();
          return held;
        },
      });
      requestLoop();
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('click', (event) => {
      // Un clic de ratón o de dedo ya se movió al mantener pulsado; solo el teclado llega aquí sin puntero.
      if (event.detail !== 0) return;
      autoFit = false;
      const step = visibleHeight() * 0.25;
      target.x += dx * step;
      target.z += (dz * step) / Math.sin(TILT);
      placeCamera();
    });
    return button;
  };
  const home = control('ship', 'Center on my ship', () => {
    const ship = mine.shipAt();
    if (!ship) {
      fitView();
      return;
    }
    autoFit = false;
    flyTo(ship.at.x, ship.at.z, Math.min(distance, 18), 450);
  });
  home.classList.add('pad-home');
  dock.prepend(
    el(
      'div',
      'sea-pad',
      pan(0, -1, 'up', 'chevron-up'),
      pan(-1, 0, 'left', 'chevron-left'),
      home,
      pan(1, 0, 'right', 'chevron-right'),
      pan(0, 1, 'down', 'chevron-down')
    )
  );

  // ---- El mapa: océano, paisaje, tablero enemigo y tablero propio, con la forma que toca según la pantalla ----
  const buildSea = (): void => {
    if (!duel) return;
    disposeSea();
    layout = seaLayout(duel.enemy.size, duel.mine.size, split);

    scenery = createScenery(layout, theme);
    scene.add(scenery.group);
    // La bruma lejana, el fondo, las luces y la cuadrícula toman los colores del mapa.
    if (scene.fog instanceof Fog) {
      scene.fog.color.set(scenery.haze);
      fogBase = scenery.fog;
    }
    renderer.setClearColor(scenery.haze);
    const { light, board } = scenery;
    hemisphere.color.set(light.sky);
    hemisphere.groundColor.set(light.ground);
    hemisphere.intensity = light.hemisphere;
    sun.color.set(light.sun);
    sun.intensity = light.sunPower;
    sun.position.set(...light.sunAt);
    gridMaterial.color.set(board.grid);
    gridMaterial.opacity = board.gridOpacity;
    waterTexture = boardWaterTexture(board);
    waterMaterial.map = waterTexture;
    waterMaterial.needsUpdate = true;

    enemy.build(layout.enemy);
    mine.build(layout.mine);

    // El minimapa tiene la forma del mapa.
    const scale = MAP_SIZE / Math.max(layout.width, layout.depth);
    minimap.width = Math.max(24, Math.round(layout.width * scale));
    minimap.height = Math.max(24, Math.round(layout.depth * scale));
    minimap.style.width = `${minimap.width}px`;
    minimap.style.height = `${minimap.height}px`;
    // La bruma del mapa nuevo se aplica ya, sin esperar a que se mueva la cámara.
    placeCamera();
  };

  /** Punto desde el que sale la bala: delante de la proa de tu barco. */
  const muzzleAt = (origin: Vector3, heading: number): Vector3 =>
    new Vector3(origin.x + Math.sin(heading) * 0.6, 0.8, origin.z + Math.cos(heading) * 0.6);
  const arcApex = (from: Vector3, to: Vector3): number => 1.2 + Math.hypot(to.x - from.x, to.z - from.z) * 0.16;

  /** Guía punteada: dibuja de antemano el arco desde el cañón hasta el blanco. */
  const setGuide = (from: Vector3, to: Vector3): void => {
    const end = to.clone().setY(0.12);
    const apex = arcApex(from, end);
    const point = new Vector3();
    for (let i = 0; i < GUIDE_POINTS; i += 1) {
      arcPoint(from, end, apex, i / (GUIDE_POINTS - 1), point);
      guide.positions.setXYZ(i, point.x, point.y, point.z);
    }
    guide.positions.needsUpdate = true;
  };

  /** Centro de las casillas que cubriría el disparo (o de la casilla elegida), en el mapa. */
  const aimPoint = (data: BoardData): Vector3 | null => {
    const cells = data.preview.length > 0 ? data.preview : data.selected ? [data.selected] : [];
    if (cells.length === 0) return null;
    const middle = new Vector3();
    for (const cell of cells) middle.add(enemy.world(cell));
    return middle.divideScalar(cells.length);
  };

  // Mientras apuntas, tu barco gira hacia la casilla elegida y la guía dibuja el arco hasta ella.
  let shooting = false;
  const refreshAim = (): void => {
    if (shooting) return;
    const ship = mine.shipAt();
    const data = duel?.enemy;
    const point = data ? aimPoint(data) : null;
    const moving = duel !== null && duel.mine.selected !== null;
    if (!duel || duel.enemy.gunner === null || !ship || !point || moving) {
      guide.points.visible = false;
      return;
    }
    const heading = Math.atan2(point.x - ship.at.x, point.z - ship.at.z);
    mine.turn(heading);
    mine.writeShips(performance.now());
    setGuide(muzzleAt(ship.at, heading), point);
    guide.material.opacity = 0.85;
    guide.points.visible = true;
  };

  const redraw = (): void => {
    if (!duel) return;
    enemy.draw(duel.enemy);
    mine.draw(duel.mine);
    for (const tag of tags) fillTag(tag.node, tag.board.key, duel[tag.board.key]);
    refreshAim();
    drawMinimap();
    requestLoop();
  };

  const draw = (next: Duel): void => {
    if (disposed) return;
    duel = next;
    if (!layout || layout.split !== split || layout.enemy.size !== next.enemy.size || layout.mine.size !== next.mine.size) {
      buildSea();
      fitView();
    }
    redraw();
  };

  /** Fuego enemigo: las balas salen del mar contrario, una tras otra, y caen en el tuyo. */
  const incomingFire = (cells: Extract<SeaEffect, { kind: 'incoming' }>['cells'], begin: number): Promise<void> => {
    const { x, z, size } = enemy.slot;
    const origins = cells.map((_, index) => new Vector3(x + (size * (index + 1)) / (cells.length + 1), 0.8, z + size / 2));
    const stagger = 260;
    const flight = 900;
    const lastLanding = flight + stagger * Math.max(0, cells.length - 1);
    const landed = new Set<number>();
    const point = new Vector3();
    const end = new Vector3();
    return new Promise((resolve) => {
      anims.push({
        update: (now) => {
          const elapsed = now - begin;
          cells.forEach((cell, index) => {
            const origin = origins[index];
            if (!origin || index >= MAX_SHELLS) return;
            const t = (elapsed - index * stagger) / flight;
            end.copy(mine.world(cell)).setY(0.12);
            dummy.rotation.set(0, 0, 0);
            if (t >= 0 && t < 1) {
              arcPoint(origin, end, arcApex(origin, end), t, point);
              dummy.position.copy(point);
              dummy.scale.setScalar(1.2);
              dropTrail(point);
            } else {
              dummy.position.set(0, -10, 0);
              dummy.scale.setScalar(0.0001);
              if (t >= 1 && !landed.has(index)) {
                landed.add(index);
                const water = cell.result !== 'hit';
                particleMaterial.color.set(water ? 0xe9f7f2 : 0xff6b57);
                burst(mine.world(cell), cell.onYou ? 60 : water ? 26 : 40, water ? 4.2 : 5.5);
                impact = { at: mine.world(cell), start: now, hit: !water };
                shockMaterial.color.set(water ? 0xe9f7f2 : 0xff6b57);
                if (cell.onYou) {
                  showCallout(mine.world(cell), `${tr('Your ship is hit!', '¡Le dieron a tu barco!')} −${cell.damage ?? 0} HP`, 'hit');
                } else if (index === 0) {
                  showCallout(mine.world(cell), tr('Enemy fire!', '¡Fuego enemigo!'), water ? 'water' : 'hit');
                }
              }
            }
            dummy.updateMatrix();
            shells.setMatrixAt(index, dummy.matrix);
          });
          shells.count = Math.min(cells.length, MAX_SHELLS);
          shells.instanceMatrix.needsUpdate = true;
          if (elapsed < lastLanding + 600) return true;
          shells.count = 0;
          resolve();
          return false;
        },
      });
      requestLoop();
    });
  };

  // ---- Efectos: disparo, escaneo, movimiento y fuego enemigo ----
  const play = (effect: SeaEffect): Promise<void> => {
    if (disposed) return Promise.resolve();
    const begin = performance.now();
    if (effect.kind === 'move') return mine.glideShip(effect.from, effect.to, begin);
    if (effect.kind === 'scan') return enemy.scanWave(effect.cells, begin);
    if (effect.kind === 'incoming') return incomingFire(effect.cells, begin);

    const cells = effect.cells;
    // El disparo sale de tu barco (en el tablero aliado) y cruza el mapa hasta el enemigo.
    const ship = mine.shipAt();
    const { x: boardX, z: boardZ, size } = mine.slot;
    const origin = ship ? ship.at : new Vector3(boardX + size / 2, 0, boardZ + size / 2);
    const aim = new Vector3();
    for (const cell of cells) aim.add(enemy.world(cell));
    if (cells.length > 0) aim.divideScalar(cells.length);
    // El barco gira hacia el blanco, dispara con un retroceso y la bala sigue una parábola hasta la casilla.
    const aimHeading = Math.atan2(aim.x - origin.x, aim.z - origin.z);
    const fromHeading = ship?.heading ?? Math.PI / 2;
    const turn = Math.atan2(Math.sin(aimHeading - fromHeading), Math.cos(aimHeading - fromHeading));
    const muzzle = muzzleAt(origin, aimHeading);
    // La cámara encuadra el barco y el blanco; al terminar vuelve a la vista de antes.
    const focus = cells[0];
    const before = { x: target.x, z: target.z, distance };
    const span = Math.hypot(aim.x - origin.x, aim.z - origin.z);
    if (focus) flyTo((origin.x + aim.x) / 2, (origin.z + aim.z) / 2, Math.min(24, Math.max(9, 7 + span * 0.95)), 450);

    const aimTime = 340;
    const fireAt = 400;
    const stagger = 55;
    const reach = (end: Vector3): number => Math.hypot(end.x - muzzle.x, end.z - muzzle.z);
    const flights = cells.map((cell) => Math.min(1500, Math.max(700, 520 + reach(enemy.world(cell)) * 55)));
    const apexOf = (end: Vector3): number => arcApex(muzzle, end);
    const lastLanding = flights.reduce((latest, flight, index) => Math.max(latest, fireAt + index * stagger + flight), 0);
    // En volleys grandes solo algunas balas dejan estela, para no llenar la pantalla de puntos.
    const trailEvery = Math.max(1, Math.ceil(cells.length / 5));
    const point = new Vector3();
    const end = new Vector3();

    // Guía: puntos que dibujan de antemano el arco hacia el centro del blanco.
    shooting = true;
    setGuide(muzzle, aim);
    aim.y = 0.12;

    const hits = cells.filter((cell) => cell.result === 'hit').length;
    const single = cells.length === 1 && focus ? cellLabel(focus) : null;
    const verdict = (): string => {
      if (hits > 0) {
        const first = cells.find((cell) => cell.result === 'hit');
        if (single) {
          if (first?.hp === 0) return `${tr('Sunk!', '¡Hundido!')} · ${single}`;
          return `${first?.damage !== undefined ? `−${first.damage} HP` : tr('Hit!', '¡Impacto!')} · ${single}`;
        }
        const total = `${hits} ${tr(hits === 1 ? 'hit' : 'hits', hits === 1 ? 'impacto' : 'impactos')}`;
        const sunkCount = cells.filter((cell) => cell.result === 'hit' && cell.hp === 0).length;
        return sunkCount > 0 ? `${total} · ${sunkCount} ${tr('sunk', sunkCount === 1 ? 'hundido' : 'hundidos')}` : total;
      }
      return single ? `${tr('Miss', 'Agua')} · ${single}` : tr('Miss', 'Agua');
    };
    const landed = new Set<number>();
    let fired = false;
    return new Promise((resolve) => {
      anims.push({
        update: (now) => {
          const elapsed = now - begin;
          if (ship) {
            const turning = Math.min(1, elapsed / aimTime);
            mine.turn(fromHeading + turn * turning * turning * (3 - 2 * turning));
          }
          if (!fired && elapsed >= fireAt) {
            fired = true;
            mine.kick();
            particleMaterial.color.set(0xffe2a0);
            burst(muzzle, 16, 1.4, muzzle.y);
          }
          const fadeIn = Math.min(1, Math.max(0, (elapsed - 120) / 250));
          const fadeOut = 1 - Math.min(1, Math.max(0, (elapsed - lastLanding) / 500));
          guide.material.opacity = 0.75 * fadeIn * fadeOut;
          guide.points.visible = fadeIn > 0 && fadeOut > 0;

          cells.forEach((cell, index) => {
            if (index >= MAX_SHELLS) return;
            const t = (elapsed - fireAt - index * stagger) / (flights[index] ?? 1000);
            end.copy(enemy.world(cell)).setY(0.12);
            dummy.rotation.set(0, 0, 0);
            if (t >= 0 && t < 1) {
              // Proyectil en parábola: sale del cañón y cae sobre la casilla.
              arcPoint(muzzle, end, apexOf(end), t, point);
              dummy.position.copy(point);
              dummy.scale.setScalar(1);
              if (index % trailEvery === 0) dropTrail(point);
            } else {
              dummy.position.set(0, -10, 0);
              dummy.scale.setScalar(0.0001);
              if (t >= 1 && !landed.has(index)) {
                landed.add(index);
                const water = cell.result !== 'hit';
                particleMaterial.color.set(water ? 0xe9f7f2 : 0xffd23f);
                burst(enemy.world(cell), water ? 26 : 40, water ? 4.2 : 5);
                impact = { at: enemy.world(cell), start: now, hit: !water };
                shockMaterial.color.set(water ? 0xe9f7f2 : 0xffd23f);
                if (landed.size === cells.length) {
                  const firstHit = cells.find((candidate) => candidate.result === 'hit');
                  showCallout(firstHit ? enemy.world(firstHit) : new Vector3(aim.x, 0, aim.z), verdict(), hits > 0 ? 'hit' : 'water');
                }
              }
            }
            dummy.updateMatrix();
            shells.setMatrixAt(index, dummy.matrix);
          });
          shells.count = Math.min(cells.length, MAX_SHELLS);
          shells.instanceMatrix.needsUpdate = true;
          mine.writeShips(now);
          if (elapsed < lastLanding + 700) return true;
          shells.count = 0;
          shooting = false;
          guide.points.visible = false;
          if (focus) flyTo(before.x, before.z, before.distance, 700);
          resolve();
          return false;
        },
      });
      requestLoop();
    });
  };

  // ---- Bucle de dibujado: solo mientras haya algo que animar y la pestaña sea visible ----
  const resize = (): void => {
    const width = wrap.clientWidth;
    const height = wrap.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    // Si la pantalla cambia de forma (por ejemplo, al girar el móvil), los tableros cambian de sitio.
    const wanted = splitFor(camera.aspect);
    if (wanted !== split) {
      split = wanted;
      if (duel) {
        buildSea();
        redraw();
        autoFit = true;
      }
    }
    if (autoFit) fitView();
    else placeCamera();
  };

  const hasLiveParticles = (): boolean => life.some((value) => value > 0) || trailLife.some((value) => value > 0);
  const projected = new Vector3();

  const checkQuality = (now: number): void => {
    const first = frameTimes[0];
    if (first === undefined || now - first < DEGRADE_AFTER_MS) return;
    const fps = ((frameTimes.length - 1) * 1000) / (now - first);
    if (fps >= SLOW_FPS) return;
    frameTimes.length = 0;
    // Equipo lento: se quitan las olas y se baja la resolución, pero nunca se cambia de modo solo.
    if (quality === 0) {
      quality = 1;
      for (const board of boards) board.clearSmoke();
      renderer.setPixelRatio(1);
      resize();
    }
  };

  let lastRender = 0;
  let lastStep = 0;

  function step(now: number): void {
    raf = 0;
    if (disposed || document.visibilityState === 'hidden') return;

    // En reposo solo se mueven las olas: basta con ~20 fps.
    const idle = anims.length === 0 && !impact && !hasLiveParticles() && callouts.length === 0;
    if (idle && now - lastRender < 48) {
      if (quality === 0) requestLoop();
      return;
    }
    lastRender = now;
    const dt = lastStep === 0 ? 0.016 : Math.min(0.05, (now - lastStep) / 1000);
    lastStep = now;

    frameTimes.push(now);
    while (frameTimes.length > 0 && now - (frameTimes[0] ?? now) > DEGRADE_AFTER_MS + 500) {
      frameTimes.shift();
    }
    checkQuality(now);

    for (let i = anims.length - 1; i >= 0; i -= 1) {
      if (!anims[i]?.update(now)) anims.splice(i, 1);
    }

    let alive = false;
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      if ((life[i] ?? 0) <= 0) continue;
      alive = true;
      life[i] = (life[i] ?? 0) - 0.016;
      velocity[i * 3 + 1] = (velocity[i * 3 + 1] ?? 0) - 0.14;
      if ((life[i] ?? 0) <= 0) {
        particlePositions.setY(i, -10);
        continue;
      }
      particlePositions.setXYZ(
        i,
        particlePositions.getX(i) + (velocity[i * 3] ?? 0) * 0.016,
        particlePositions.getY(i) + (velocity[i * 3 + 1] ?? 0) * 0.016,
        particlePositions.getZ(i) + (velocity[i * 3 + 2] ?? 0) * 0.016
      );
    }
    if (alive) particlePositions.needsUpdate = true;

    // Estela de la bala (los puntos se apagan solos), retroceso del barco y letreros pegados a su casilla.
    mine.relax(dt);
    for (let i = 0; i < TRAIL_POINTS; i += 1) {
      const left = trailLife[i] ?? 0;
      if (left <= 0) continue;
      trailLife[i] = left - dt;
      if (left - dt <= 0) {
        trail.positions.setY(i, -10);
        trail.positions.needsUpdate = true;
      }
    }
    for (let i = callouts.length - 1; i >= 0; i -= 1) {
      const callout = callouts[i];
      if (!callout) continue;
      const t = (now - callout.start) / CALLOUT_MS;
      if (t >= 1) {
        callout.node.remove();
        callouts.splice(i, 1);
        continue;
      }
      // Sube despacio y se desvanece al final.
      projected.copy(callout.at).setY(0.9 + t * 0.9).project(camera);
      const x = (projected.x * 0.5 + 0.5) * wrap.clientWidth;
      const y = (-projected.y * 0.5 + 0.5) * wrap.clientHeight;
      callout.node.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      callout.node.style.opacity = String(Math.max(0, Math.min(1, t / 0.08, (1 - t) / 0.25)));
      callout.node.style.visibility = projected.z > 1 ? 'hidden' : 'visible';
    }

    // Rótulos de los dos mares: encima del borde norte de cada tablero, siempre dentro de la pantalla.
    for (const { board, node } of tags) {
      const { x, z, size } = board.slot;
      projected.set(x + size / 2, 0.2, z - 1.4).project(camera);
      const left = Math.min(Math.max((projected.x * 0.5 + 0.5) * wrap.clientWidth, 70), wrap.clientWidth - 70);
      const top = Math.max((-projected.y * 0.5 + 0.5) * wrap.clientHeight, 30);
      node.style.transform = `translate(${left}px, ${top}px) translate(-50%, -100%)`;
      node.style.visibility = projected.z > 1 ? 'hidden' : 'visible';
    }

    // Olas a 30 fps (solo con calidad completa) y anillo pulsante de mi barco.
    if (quality === 0 && now - lastWave > 33) {
      lastWave = now;
      for (const board of boards) board.waves(now);
      scenery?.update(now);
    }
    if (impact) {
      const t = (now - impact.start) / 600;
      if (t >= 1) {
        impact = null;
        shock.visible = false;
        fireball.visible = false;
      } else {
        shock.visible = true;
        shock.position.set(impact.at.x, 0.12, impact.at.z);
        shock.scale.setScalar(0.4 + t * 2.4);
        shockMaterial.opacity = 0.9 * (1 - t);
        fireball.visible = impact.hit;
        if (impact.hit) {
          fireball.position.set(impact.at.x, 0.5, impact.at.z);
          fireball.scale.setScalar(0.5 + Math.sin(t * Math.PI) * 1.4);
          fireMaterial.opacity = 0.85 * (1 - t);
        }
      }
    }
    for (const board of boards) board.pulse(now);

    renderer.render(scene, camera);
    if (anims.length > 0 || alive || impact || callouts.length > 0 || hasLiveParticles() || quality === 0) requestLoop();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(wrap);

  const onVisible = (): void => {
    if (document.visibilityState === 'visible') requestLoop();
  };
  document.addEventListener('visibilitychange', onVisible);
  placeCamera();

  const dispose = (): void => {
    disposed = true;
    for (const callout of callouts) callout.node.remove();
    cancelAnimationFrame(raf);
    observer.disconnect();
    document.removeEventListener('visibilitychange', onVisible);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('wheel', onWheel);
    minimap.removeEventListener('pointerdown', onMinimap);
    disposeSea();
    for (const item of disposables) item.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };

  // Cambiar de mapa reconstruye el mar y las capas, sin mover la cámara ni perder lo dibujado.
  const setTheme = (next: SceneTheme): void => {
    if (disposed || next === theme) return;
    theme = next;
    if (!duel) return;
    buildSea();
    redraw();
  };

  return { element: wrap, draw, play, setTheme, dispose };
};
