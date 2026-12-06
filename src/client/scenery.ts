// Alrededores del tablero: océano abierto, islas con palmeras, faro, montañas lejanas, muelle con
// coordenadas, boyas, nubes y gaviotas. Lo estático va en muy pocas geometrías fusionadas; solo se
// mueven nubes, gaviotas, boyas y el brillo del agua (y solo con calidad completa).
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineLoop,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cellLabel } from '../shared/sea.ts';

export type Scenery = {
  group: Group;
  /** Mueve nubes, gaviotas, boyas y el brillo del mar. `now` en milisegundos. */
  update: (now: number) => void;
  dispose: () => void;
};

type Parts = BufferGeometry[];

const WOOD_DARK = 0x7b4a2a;
const WOOD_POST = 0x5f3920;
const WOOD_TOP = 0xd7ad74;
const SAND = 0xf3e2ab;

/** Generador pseudoaleatorio con semilla: el paisaje es idéntico en cada partida. */
const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Geometría sin índice y con un único color por vértice, lista para fusionar. */
const painted = (geometry: BufferGeometry, hex: number): BufferGeometry => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const color = new Color(hex);
  const values: number[] = [];
  const count = flat.getAttribute('position').count;
  for (let i = 0; i < count; i += 1) values.push(color.r, color.g, color.b);
  flat.setAttribute('color', new Float32BufferAttribute(values, 3));
  flat.deleteAttribute('uv');
  return flat;
};

const makeCanvas = (width: number, height: number): CanvasRenderingContext2D | null => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
};

export const createScenery = (size: number): Scenery => {
  const group = new Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const half = size / 2;
  const centerX = half;
  const centerZ = half;
  const spread = Math.max(1, half / 6);
  const rng = seeded(size * 7919 + 13);

  const add = (geometry: BufferGeometry, material: Material, y = 0): Mesh => {
    const mesh = new Mesh(track(geometry), material);
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  };

  const solid = track(new MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true }));
  const glowing = track(new MeshBasicMaterial({ color: 0xffffff, vertexColors: true }));
  const translucent = (color: number, opacity: number): MeshBasicMaterial =>
    track(
      new MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );

  const flatten = (geometry: BufferGeometry, x: number, y: number, z: number): BufferGeometry => {
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(x, y, z);
    return geometry;
  };

  // ---- Océano: degradado radial (turquesa junto al tablero, azul profundo lejos) y brillo que se desplaza ----
  const oceanSize = 260 + size * 8;
  const gradient = makeCanvas(512, 512);
  if (gradient) {
    const radial = gradient.createRadialGradient(256, 256, 0, 256, 256, 256);
    const stops: [number, string][] = [
      [0, '#46dccb'],
      [half + 3, '#2fc6c5'],
      [half + 9, '#1ea6d2'],
      [half + 18, '#1678bd'],
      [half + 38, '#0c4f92'],
      [oceanSize / 2, '#08386c'],
    ];
    for (const [distance, color] of stops) radial.addColorStop(Math.min(1, distance / (oceanSize / 2)), color);
    gradient.fillStyle = radial;
    gradient.fillRect(0, 0, 512, 512);
  }
  const oceanTexture = track(new CanvasTexture(gradient?.canvas ?? document.createElement('canvas')));
  oceanTexture.colorSpace = SRGBColorSpace;
  const oceanPlane = new PlaneGeometry(oceanSize, oceanSize);
  flatten(oceanPlane, centerX, 0, centerZ);
  add(oceanPlane, track(new MeshBasicMaterial({ map: oceanTexture })), -0.1);

  const streaks = makeCanvas(256, 256);
  if (streaks) {
    streaks.lineCap = 'round';
    const wrapped = (draw: (dx: number, dy: number) => void): void => {
      for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) draw(dx, dy);
    };
    for (let i = 0; i < 26; i += 1) {
      const x = rng() * 256;
      const y = rng() * 256;
      const length = 26 + rng() * 40;
      streaks.strokeStyle = `rgba(255,255,255,${0.35 + rng() * 0.35})`;
      streaks.lineWidth = 1.5 + rng() * 2;
      wrapped((dx, dy) => {
        streaks.beginPath();
        streaks.moveTo(x + dx, y + dy);
        streaks.quadraticCurveTo(x + dx + length / 2, y + dy - 5, x + dx + length, y + dy);
        streaks.stroke();
      });
    }
    for (let i = 0; i < 16; i += 1) {
      const x = rng() * 256;
      const y = rng() * 256;
      const radius = 14 + rng() * 22;
      wrapped((dx, dy) => {
        const blob = streaks.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, radius);
        blob.addColorStop(0, 'rgba(255,255,255,0.16)');
        blob.addColorStop(1, 'rgba(255,255,255,0)');
        streaks.fillStyle = blob;
        streaks.fillRect(x + dx - radius, y + dy - radius, radius * 2, radius * 2);
      });
    }
  }
  const streakTexture = track(new CanvasTexture(streaks?.canvas ?? document.createElement('canvas')));
  streakTexture.wrapS = RepeatWrapping;
  streakTexture.wrapT = RepeatWrapping;
  streakTexture.colorSpace = SRGBColorSpace;
  streakTexture.repeat.set(oceanSize / 16, oceanSize / 16);
  const sparklePlane = new PlaneGeometry(oceanSize, oceanSize);
  flatten(sparklePlane, centerX, 0, centerZ);
  add(
    sparklePlane,
    track(new MeshBasicMaterial({ map: streakTexture, transparent: true, opacity: 0.4, depthWrite: false })),
    -0.09
  );

  // ---- Halo de espuma alrededor del muelle ----
  const pad = 1.7;
  const haloSide = size + pad * 2;
  const haloCanvas = makeCanvas(128, 128);
  if (haloCanvas) {
    const image = haloCanvas.createImageData(128, 128);
    for (let py = 0; py < 128; py += 1) {
      for (let px = 0; px < 128; px += 1) {
        const edge = Math.min(px, 127 - px, py, 127 - py) / 128;
        const limit = pad / haloSide;
        const t = Math.min(1, edge / limit);
        const alpha = t * t * (3 - 2 * t);
        const at = (py * 128 + px) * 4;
        image.data[at] = 235;
        image.data[at + 1] = 255;
        image.data[at + 2] = 250;
        image.data[at + 3] = Math.round(alpha * 190);
      }
    }
    haloCanvas.putImageData(image, 0, 0);
  }
  const haloTexture = track(new CanvasTexture(haloCanvas?.canvas ?? document.createElement('canvas')));
  haloTexture.colorSpace = SRGBColorSpace;
  const halo = new PlaneGeometry(haloSide, haloSide);
  flatten(halo, centerX, 0, centerZ);
  add(halo, track(new MeshBasicMaterial({ map: haloTexture, transparent: true, depthWrite: false })), -0.07);

  // ---- Muelle de madera con postes, faroles y coordenadas ----
  const frame = 0.5;
  const wood: Parts = [];
  const lamps: Parts = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): void => {
    const geometry = new BoxGeometry(w, h, d);
    geometry.translate(x, y, z);
    wood.push(painted(geometry, hex));
  };
  for (const side of [-1, 1]) {
    const z = side < 0 ? -frame / 2 : size + frame / 2;
    box(size + frame * 2, 0.22, frame, centerX, 0, z, WOOD_DARK);
    box(size + frame * 2, 0.03, frame * 0.84, centerX, 0.125, z, WOOD_TOP);
    const x = side < 0 ? -frame / 2 : size + frame / 2;
    box(frame, 0.22, size, x, 0, centerZ, WOOD_DARK);
    box(frame * 0.84, 0.03, size, x, 0.125, centerZ, WOOD_TOP);
  }
  const corner = frame * 0.5;
  const corners: [number, number][] = [
    [-corner, -corner],
    [size + corner, -corner],
    [-corner, size + corner],
    [size + corner, size + corner],
  ];
  for (const [cx, cz] of corners) {
    box(0.36, 0.95, 0.36, cx, 0.36, cz, WOOD_POST);
    box(0.46, 0.08, 0.46, cx, 0.88, cz, WOOD_TOP);
    const lamp = new SphereGeometry(0.15, 8, 6);
    lamp.translate(cx, 1.04, cz);
    lamps.push(painted(lamp, 0xffe28a));
  }
  for (let along = 3; along < size; along += 3) {
    for (const edge of [-frame * 0.9, size + frame * 0.9]) {
      box(0.2, 0.42, 0.2, along, 0.2, edge, WOOD_POST);
      box(0.2, 0.42, 0.2, edge, 0.2, along, WOOD_POST);
    }
  }
  const woodMerged = mergeGeometries(wood);
  if (woodMerged) add(woodMerged, solid);

  // Letras (columnas) y números (filas) pintados sobre el muelle, con un atlas de texto.
  const labels: string[] = [];
  for (let i = 0; i < size; i += 1) labels.push(cellLabel({ x: i, y: 0 }).replace(/\d+/u, ''));
  for (let i = 0; i < size; i += 1) labels.push(String(i + 1));
  const columns = 8;
  const rows = Math.ceil(labels.length / columns);
  const atlas = makeCanvas(columns * 64, rows * 64);
  if (atlas) {
    atlas.font = "bold 40px Georgia, 'Times New Roman', serif";
    atlas.textAlign = 'center';
    atlas.textBaseline = 'middle';
    atlas.fillStyle = '#3b2412';
    labels.forEach((text, index) => {
      atlas.fillText(text, (index % columns) * 64 + 32, Math.floor(index / columns) * 64 + 34);
    });
  }
  const atlasTexture = track(new CanvasTexture(atlas?.canvas ?? document.createElement('canvas')));
  atlasTexture.colorSpace = SRGBColorSpace;
  const labelQuads: Parts = [];
  const label = (index: number, x: number, z: number): void => {
    const quad = new PlaneGeometry(0.34, 0.34);
    const uv = quad.getAttribute('uv');
    const column = index % columns;
    const row = Math.floor(index / columns);
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, (column + uv.getX(i)) / columns, 1 - (row + 1) / rows + uv.getY(i) / rows);
    }
    flatten(quad, x, 0.145, z);
    labelQuads.push(quad);
  };
  for (let i = 0; i < size; i += 1) {
    label(i, i + 0.5, -frame / 2);
    label(i, i + 0.5, size + frame / 2);
    label(size + i, -frame / 2, i + 0.5);
    label(size + i, size + frame / 2, i + 0.5);
  }
  const labelMerged = mergeGeometries(labelQuads);
  if (labelMerged) {
    add(labelMerged, track(new MeshBasicMaterial({ map: atlasTexture, transparent: true, depthWrite: false })));
  }

  // ---- Islas, faro, rocas y montañas lejanas ----
  const land: Parts = [];
  const shallows: Parts = [];
  const surf: Parts = [];

  const palm = (x: number, y: number, z: number, height: number, lean: number, spin: number): void => {
    const trunk = new CylinderGeometry(0.035, 0.065, height, 5);
    trunk.translate(0, height / 2, 0);
    trunk.rotateZ(lean);
    trunk.rotateY(spin);
    trunk.translate(x, y, z);
    land.push(painted(trunk, 0x8b5a2b));
    const topX = x + -Math.sin(lean) * height * Math.cos(spin);
    const topY = y + Math.cos(lean) * height;
    const topZ = z + Math.sin(lean) * height * Math.sin(spin);
    for (let i = 0; i < 6; i += 1) {
      const leaf = new ConeGeometry(0.1, 0.78, 4);
      leaf.translate(0, 0.39, 0);
      leaf.rotateZ(-Math.PI / 2 - 0.45);
      leaf.scale(1, 0.5, 2.3);
      leaf.rotateY((i / 6) * Math.PI * 2 + spin);
      leaf.translate(topX, topY, topZ);
      land.push(painted(leaf, i % 2 === 0 ? 0x2fa655 : 0x47bf64));
    }
  };

  const rock = (x: number, y: number, z: number, radius: number): void => {
    const stone = new DodecahedronGeometry(radius, 0);
    stone.scale(1, 0.7 + rng() * 0.4, 1);
    stone.rotateY(rng() * 6);
    stone.translate(x, y + radius * 0.35, z);
    land.push(painted(stone, rng() > 0.5 ? 0x8b929c : 0x6f7782));
  };

  const lagoon = (x: number, z: number, radius: number): void => {
    shallows.push(flatten(new CircleGeometry(radius * 1.9, 24), x, -0.06, z));
    surf.push(flatten(new RingGeometry(radius * 1.12, radius * 1.4, 24), x, -0.05, z));
  };

  const island = (x: number, z: number, radius: number, kind: 'palm' | 'rock' | 'lighthouse'): void => {
    const base = new CylinderGeometry(radius * 0.95, radius * 1.2, 0.5, 10);
    base.translate(x, -0.12, z);
    land.push(painted(base, kind === 'rock' ? 0x9aa1a9 : SAND));
    lagoon(x, z, radius);
    if (kind === 'rock') {
      for (let i = 0; i < 4; i += 1) {
        const angle = rng() * Math.PI * 2;
        rock(x + Math.cos(angle) * radius * 0.45, 0.1, z + Math.sin(angle) * radius * 0.45, radius * (0.35 + rng() * 0.3));
      }
      return;
    }
    const grass = new CylinderGeometry(radius * 0.72, radius * 0.88, 0.26, 9);
    grass.translate(x, 0.24, z);
    land.push(painted(grass, 0x62c46a));
    if (kind === 'lighthouse') {
      rock(x + radius * 0.4, 0.2, z + radius * 0.3, radius * 0.4);
      rock(x - radius * 0.45, 0.2, z - radius * 0.1, radius * 0.32);
      const bands = [0xf6f6f6, 0xe04646, 0xf6f6f6, 0xe04646];
      bands.forEach((hex, index) => {
        const bottom = 0.52 - index * 0.04;
        const top = 0.52 - (index + 1) * 0.04;
        const part = new CylinderGeometry(top, bottom, 0.8, 10);
        part.translate(x, 0.37 + 0.4 + index * 0.8, z);
        land.push(painted(part, hex));
      });
      const gallery = new CylinderGeometry(0.5, 0.42, 0.14, 10);
      gallery.translate(x, 3.97, z);
      land.push(painted(gallery, 0x3b3f4a));
      const roof = new ConeGeometry(0.36, 0.5, 10);
      roof.translate(x, 4.5, z);
      land.push(painted(roof, 0xe04646));
      const lantern = new CylinderGeometry(0.26, 0.26, 0.34, 10);
      lantern.translate(x, 4.2, z);
      lamps.push(painted(lantern, 0xffe9a0));
      return;
    }
    const hill = new ConeGeometry(radius * 0.52, radius * 0.9, 7);
    hill.translate(x + radius * (rng() - 0.5) * 0.3, 0.35 + radius * 0.45, z + radius * (rng() - 0.5) * 0.3);
    land.push(painted(hill, 0x3f9d57));
    const palms = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < palms; i += 1) {
      const angle = rng() * Math.PI * 2;
      palm(
        x + Math.cos(angle) * radius * 0.55,
        0.35,
        z + Math.sin(angle) * radius * 0.55,
        1.1 + rng() * 0.5,
        0.15 + rng() * 0.2,
        angle
      );
    }
    rock(x + radius * 0.7, 0.05, z - radius * 0.2, 0.28);
  };

  const mountain = (x: number, z: number, radius: number, height: number): void => {
    const foot = new CylinderGeometry(radius * 0.85, radius * 1.1, 1, 9);
    foot.translate(x, 0.2, z);
    land.push(painted(foot, 0x5a8f97));
    const peak = new ConeGeometry(radius, height, 7);
    peak.translate(x, height / 2 + 0.6, z);
    land.push(painted(peak, 0x78a9b4));
    const cap = new ConeGeometry(radius * 0.4, height * 0.4, 7);
    cap.translate(x, height * 0.8 + 0.6, z);
    land.push(painted(cap, 0xf2f8fa));
  };

  const polar = (angle: number, distance: number): [number, number] => {
    const radians = (angle * Math.PI) / 180;
    return [centerX + Math.sin(radians) * distance, centerZ - Math.cos(radians) * distance];
  };
  const out = (extra: number): number => half + extra * spread;
  const islands: { a: number; d: number; r: number; kind: 'palm' | 'rock' | 'lighthouse' }[] = [
    { a: -38, d: out(9), r: 2.4, kind: 'palm' },
    { a: 36, d: out(10.5), r: 2.9, kind: 'lighthouse' },
    { a: -80, d: out(8), r: 1.9, kind: 'rock' },
    { a: 84, d: out(7.5), r: 2.1, kind: 'palm' },
    { a: -108, d: out(12), r: 2.3, kind: 'palm' },
    { a: 112, d: out(13), r: 2.2, kind: 'rock' },
    { a: 6, d: out(19), r: 3.4, kind: 'palm' },
  ];
  for (const spec of islands) {
    const [x, z] = polar(spec.a, spec.d);
    island(x, z, spec.r * Math.min(spread, 1.8), spec.kind);
  }
  for (const spec of [
    { a: -14, d: out(30), r: 8, h: 7 },
    { a: 14, d: out(35), r: 10, h: 9 },
    { a: -40, d: out(32), r: 6, h: 5 },
    { a: 44, d: out(31), r: 7, h: 6 },
  ]) {
    const [x, z] = polar(spec.a, spec.d);
    mountain(x, z, spec.r * Math.min(spread, 1.8), spec.h * Math.min(spread, 1.8));
  }
  for (let i = 0; i < 9; i += 1) {
    const [x, z] = polar(rng() * 360, out(4.5 + rng() * 3));
    const radius = 0.25 + rng() * 0.3;
    rock(x, -0.1, z, radius);
    surf.push(flatten(new RingGeometry(radius * 1.2, radius * 1.9, 14), x, -0.05, z));
  }

  const landMerged = mergeGeometries(land);
  if (landMerged) add(landMerged, solid);
  const lampMerged = mergeGeometries(lamps);
  if (lampMerged) add(lampMerged, glowing);
  const shallowsMerged = mergeGeometries(shallows);
  if (shallowsMerged) add(shallowsMerged, translucent(0x7ff2e2, 0.5), 0);
  const surfMerged = mergeGeometries(surf);
  if (surfMerged) add(surfMerged, translucent(0xffffff, 0.6), 0);

  // ---- Boyas con cuerda alrededor del muelle ----
  const buoyGap = frame + 1.6;
  const buoyPoints: [number, number][] = [];
  const ringLength = size + buoyGap * 2;
  const perSide = Math.max(3, Math.ceil(ringLength / 2.2));
  const step = ringLength / perSide;
  // En orden de perímetro (norte, este, sur, oeste) para que la cuerda siga el borde.
  for (let i = 0; i < perSide; i += 1) buoyPoints.push([-buoyGap + i * step, -buoyGap]);
  for (let i = 0; i < perSide; i += 1) buoyPoints.push([size + buoyGap, -buoyGap + i * step]);
  for (let i = 0; i < perSide; i += 1) buoyPoints.push([size + buoyGap - i * step, size + buoyGap]);
  for (let i = 0; i < perSide; i += 1) buoyPoints.push([-buoyGap, size + buoyGap - i * step]);
  const buoyBody = new SphereGeometry(0.2, 8, 6);
  buoyBody.scale(1, 0.85, 1);
  buoyBody.translate(0, 0.04, 0);
  const buoyMast = new CylinderGeometry(0.025, 0.025, 0.45, 5);
  buoyMast.translate(0, 0.38, 0);
  const buoyTop = new SphereGeometry(0.06, 6, 4);
  buoyTop.translate(0, 0.62, 0);
  const buoyGeometry = mergeGeometries([buoyBody, buoyMast, buoyTop]);
  const buoys = new InstancedMesh(
    track(buoyGeometry ?? new SphereGeometry(0.2, 8, 6)),
    track(new MeshLambertMaterial({ color: 0xffffff })),
    buoyPoints.length
  );
  buoys.instanceMatrix.setUsage(DynamicDrawUsage);
  buoys.frustumCulled = false;
  const red = new Color(0xff4d4d);
  const white = new Color(0xffffff);
  buoyPoints.forEach((_, index) => buoys.setColorAt(index, index % 2 === 0 ? red : white));
  group.add(buoys);
  const ropeGeometry = new BufferGeometry();
  const ropePositions: number[] = [];
  for (const [x, z] of buoyPoints) ropePositions.push(x, 0.02, z);
  ropeGeometry.setAttribute('position', new Float32BufferAttribute(ropePositions, 3));
  const rope = new LineLoop(
    track(ropeGeometry),
    track(new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }))
  );
  group.add(rope);

  const dummy = new Object3D();
  const placeBuoys = (now: number): void => {
    buoyPoints.forEach(([x, z], index) => {
      const bob = Math.sin(now / 600 + index * 1.3);
      dummy.position.set(x, 0.02 + bob * 0.035, z);
      dummy.rotation.set(Math.sin(now / 900 + index) * 0.09, 0, Math.cos(now / 800 + index * 2) * 0.09);
      dummy.updateMatrix();
      buoys.setMatrixAt(index, dummy.matrix);
    });
    buoys.instanceMatrix.needsUpdate = true;
  };
  placeBuoys(0);

  // ---- Nubes (con su sombra en el mar) y gaviotas ----
  const cloudParts: Parts = [];
  const puffs: [number, number, number, number][] = [
    [0, 0, 0, 1.5],
    [1.5, -0.1, 0.2, 1.15],
    [-1.5, -0.15, -0.1, 1.05],
    [0.5, 0.35, -0.5, 1.0],
    [2.6, -0.3, 0.1, 0.7],
  ];
  for (const [x, y, z, radius] of puffs) {
    const puff = new SphereGeometry(radius, 7, 5);
    puff.scale(1, 0.58, 0.9);
    puff.translate(x, y, z);
    cloudParts.push(puff);
  }
  const cloudGeometry = track(mergeGeometries(cloudParts) ?? new SphereGeometry(1.5, 7, 5));
  const cloudMaterial = track(new MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
  const shadowGeometry = track(new CircleGeometry(1, 16));
  shadowGeometry.rotateX(-Math.PI / 2);
  const shadowMaterial = translucent(0x04243a, 0.18);
  type Cloud = { cloud: Mesh; shadow: Mesh; speed: number };
  const clouds: Cloud[] = [];
  const span = size * 3.4 + 40;
  for (let i = 0; i < 5; i += 1) {
    const scale = (1 + rng() * 0.9) * Math.min(spread, 1.8);
    const cloud = new Mesh(cloudGeometry, cloudMaterial);
    const shadow = new Mesh(shadowGeometry, shadowMaterial);
    cloud.scale.set(scale, scale, scale);
    shadow.scale.set(scale * 2.6, 1, scale * 1.9);
    cloud.position.set(-span / 2 + centerX + rng() * span, 6 + rng() * 2.2, -4 - rng() * (size * 0.9 + 8) * spread);
    group.add(cloud, shadow);
    clouds.push({ cloud, shadow, speed: 0.25 + rng() * 0.35 });
  }

  const wingShape = new BufferGeometry();
  wingShape.setAttribute(
    'position',
    new Float32BufferAttribute([0, 0, 0.1, 0.42, 0.04, -0.02, 0, 0, -0.12], 3)
  );
  wingShape.computeVertexNormals();
  const gullMaterial = track(new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide }));
  const bodyGeometry = track(new BoxGeometry(0.09, 0.07, 0.26));
  type Gull = { root: Group; left: Mesh; right: Mesh; orbit: number; phase: number; radius: number; height: number };
  const gulls: Gull[] = [];
  track(wingShape);
  for (let i = 0; i < 3; i += 1) {
    const root = new Group();
    const left = new Mesh(wingShape, gullMaterial);
    const right = new Mesh(wingShape, gullMaterial);
    right.scale.x = -1;
    root.add(new Mesh(bodyGeometry, gullMaterial), left, right);
    group.add(root);
    gulls.push({
      root,
      left,
      right,
      orbit: 5200 + i * 1300,
      phase: i * 2.1,
      radius: half * 1.5 + 4.5 + i * 1.7,
      height: 3.4 + i * 0.7,
    });
  }

  let lastTime = 0;
  const update = (now: number): void => {
    const delta = lastTime === 0 ? 16 : Math.min(100, now - lastTime);
    lastTime = now;
    streakTexture.offset.x = (now / 70000) % 1;
    streakTexture.offset.y = (now / 110000) % 1;
    placeBuoys(now);
    for (const entry of clouds) {
      entry.cloud.position.x += (entry.speed * delta) / 1000;
      if (entry.cloud.position.x > centerX + span / 2) entry.cloud.position.x = centerX - span / 2;
      entry.shadow.position.set(entry.cloud.position.x + 2.2, -0.04, entry.cloud.position.z + 3.2);
    }
    for (const gull of gulls) {
      const angle = gull.phase + (now / gull.orbit) * Math.PI * 2;
      gull.root.position.set(
        centerX + Math.cos(angle) * gull.radius,
        gull.height + Math.sin(now / 900 + gull.phase) * 0.15,
        centerZ + Math.sin(angle) * gull.radius
      );
      gull.root.rotation.y = -angle - Math.PI;
      const flap = Math.sin(now / 130 + gull.phase * 3) * 0.55;
      gull.left.rotation.z = flap;
      gull.right.rotation.z = -flap;
    }
  };
  update(0);

  const dispose = (): void => {
    group.removeFromParent();
    for (const item of disposables) item.dispose();
    buoys.dispose();
  };

  return { group, update, dispose };
};
