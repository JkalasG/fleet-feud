// Paisajes de fondo del mar 3D. Hay cuatro mapas que rotan por día (ver `themeForDay`):
//  - archipelago: islas grandes con peñascos, playas y palmeras, y un faro.
//  - canyon: un estrecho entre paredes de roca altas con hierba.
//  - atoll: un anillo de arena y palmeras alrededor de la laguna donde está el tablero.
//  - graveyard: icebergs, remolinos, minas y barcos hundidos.
// Todo lo estático se devuelve como listas de geometrías para fusionarlas en pocas mallas;
// lo que se mueve (remolinos, naufragios) se devuelve como `props`.
import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { painted } from './paint.ts';
import type { SceneTheme } from './seaView.ts';
import { buildShipGeometries } from './shipModel.ts';

type Parts = BufferGeometry[];

export type LandscapeInput = {
  size: number;
  half: number;
  centerX: number;
  centerZ: number;
  /** Factor para tableros grandes: las distancias y los tamaños crecen con el mar. */
  spread: number;
  rng: () => number;
};

export type Prop = { object: Object3D; update?: (now: number) => void };

export type Landscape = {
  land: Parts;
  shallows: Parts;
  surf: Parts;
  lamps: Parts;
  props: Prop[];
  disposables: { dispose: () => void }[];
};

export type ThemeLook = {
  /** Degradado radial del océano: [distancia al centro, color]. */
  stops: [number, string][];
  /** Color de la bruma lejana y del fondo. */
  haze: number;
  /** Opacidad del brillo animado del agua. */
  sparkle: number;
};

export const themeLook = (theme: SceneTheme, half: number, far: number): ThemeLook => {
  const corner = (half + 2.1) * Math.SQRT2;
  switch (theme) {
    case 'canyon':
      return {
        stops: [[0, '#3bd4cb'], [half + 4, '#1fb0d2'], [half + 10, '#1587c4'], [half + 30, '#0d63a0'], [far, '#094575']],
        haze: 0x9fd6e2,
        sparkle: 0.4,
      };
    case 'atoll':
      return {
        stops: [[0, '#2fd0d0'], [half + 3, '#1fb6e0'], [corner + 1, '#1a9fdc'], [corner + 6, '#3ed8d2'], [corner + 12, '#0f86dc'], [corner + 28, '#0a5fb8'], [far, '#083f86']],
        haze: 0x9ddcee,
        sparkle: 0.4,
      };
    case 'graveyard':
      return {
        stops: [[0, '#34c6ca'], [half + 4, '#1c9bbd'], [half + 12, '#146a93'], [half + 34, '#0e4c72'], [far, '#08334f']],
        haze: 0xa6c7d4,
        sparkle: 0.55,
      };
    default:
      return {
        stops: [[0, '#40dccb'], [half + 3, '#25c4d6'], [half + 9, '#14a0e6'], [half + 18, '#0f7ad8'], [half + 38, '#0a56ad'], [far, '#083d82']],
        haze: 0x9bdcec,
        sparkle: 0.42,
      };
  }
};

const SAND = 0xf3e2ab;
const GRASS = 0x62c46a;
const GRASS_DARK = 0x3f9d57;
const ROCK_LIGHT = 0xcdb48c;
const ROCK_MID = 0xb89d76;
const ROCK_DARK = 0x9c866a;

type Draw = { land: Parts; shallows: Parts; surf: Parts; lamps: Parts; rng: () => number };

const flatten = (geometry: BufferGeometry, x: number, y: number, z: number): BufferGeometry => {
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(x, y, z);
  return geometry;
};

/** Tronco de cono con facetas (`y` es la base). */
const prism = (
  d: Draw,
  top: number,
  bottom: number,
  height: number,
  sides: number,
  x: number,
  y: number,
  z: number,
  hex: number,
  spin = 0
): void => {
  const geometry = new CylinderGeometry(top, bottom, height, sides);
  geometry.rotateY(spin);
  geometry.translate(x, y + height / 2, z);
  d.land.push(painted(geometry, hex));
};

const palm = (d: Draw, x: number, y: number, z: number, height: number, lean: number, spin: number): void => {
  const trunk = new CylinderGeometry(0.035, 0.065, height, 5);
  trunk.translate(0, height / 2, 0);
  trunk.rotateZ(lean);
  trunk.rotateY(spin);
  trunk.translate(x, y, z);
  d.land.push(painted(trunk, 0x8b5a2b));
  const topX = x - Math.sin(lean) * height * Math.cos(spin);
  const topY = y + Math.cos(lean) * height;
  const topZ = z + Math.sin(lean) * height * Math.sin(spin);
  for (let i = 0; i < 6; i += 1) {
    const leaf = new ConeGeometry(0.1, 0.78, 4);
    leaf.translate(0, 0.39, 0);
    leaf.rotateZ(-Math.PI / 2 - 0.45);
    leaf.scale(1, 0.5, 2.3);
    leaf.rotateY((i / 6) * Math.PI * 2 + spin);
    leaf.translate(topX, topY, topZ);
    d.land.push(painted(leaf, i % 2 === 0 ? 0x2fa655 : 0x47bf64));
  }
};

const rock = (d: Draw, x: number, y: number, z: number, radius: number, hex?: number): void => {
  const stone = new DodecahedronGeometry(radius, 0);
  stone.scale(1, 0.7 + d.rng() * 0.4, 1);
  stone.rotateY(d.rng() * 6);
  stone.translate(x, y + radius * 0.35, z);
  d.land.push(painted(stone, hex ?? (d.rng() > 0.5 ? 0x8b929c : 0x6f7782)));
};

/** Agua poco profunda turquesa alrededor de una orilla, con un anillo de espuma. */
const lagoon = (d: Draw, x: number, z: number, radius: number): void => {
  d.shallows.push(flatten(new CircleGeometry(radius * 1.9, 24), x, -0.06, z));
  d.surf.push(flatten(new RingGeometry(radius * 1.12, radius * 1.4, 24), x, -0.05, z));
};

/** Peñasco de tres tramos (oscuro, medio, claro) con una capa de hierba arriba. Devuelve la altura de la cima. */
const mound = (d: Draw, x: number, z: number, radius: number, height: number, base: number): number => {
  const tiers: [number, number, number, number][] = [
    [1, 0.8, 0.5, ROCK_DARK],
    [0.78, 0.6, 0.3, ROCK_MID],
    [0.56, 0.42, 0.2, ROCK_LIGHT],
  ];
  let y = base;
  for (const [bottom, top, share, hex] of tiers) {
    const tier = height * share;
    prism(d, radius * top, radius * bottom, tier, 7, x + (d.rng() - 0.5) * radius * 0.12, y, z + (d.rng() - 0.5) * radius * 0.12, hex, d.rng() * 3);
    y += tier;
  }
  prism(d, radius * 0.4, radius * 0.47, 0.2, 7, x, y, z, GRASS);
  return y + 0.2;
};

type IslandOptions = { palms: number; mound: boolean };

const island = (d: Draw, x: number, z: number, radius: number, options: IslandOptions): void => {
  prism(d, radius * 0.95, radius * 1.2, 0.5, 10, x, -0.37, z, SAND);
  lagoon(d, x, z, radius);
  prism(d, radius * 0.72, radius * 0.88, 0.26, 9, x, 0.11, z, GRASS);
  if (options.mound) mound(d, x + radius * 0.05, z - radius * 0.05, radius * 0.5, radius * 0.85, 0.3);
  for (let i = 0; i < options.palms; i += 1) {
    const angle = d.rng() * Math.PI * 2;
    palm(d, x + Math.cos(angle) * radius * 0.62, 0.35, z + Math.sin(angle) * radius * 0.62, 1.1 + d.rng() * 0.5, 0.15 + d.rng() * 0.2, angle);
  }
  rock(d, x + radius * 0.78, 0.05, z - radius * 0.25, 0.28 + d.rng() * 0.2);
};

const lighthouse = (d: Draw, x: number, z: number, radius: number): void => {
  prism(d, radius * 0.95, radius * 1.2, 0.5, 10, x, -0.37, z, SAND);
  lagoon(d, x, z, radius);
  prism(d, radius * 0.72, radius * 0.88, 0.26, 9, x, 0.11, z, GRASS);
  rock(d, x + radius * 0.4, 0.2, z + radius * 0.3, radius * 0.4);
  rock(d, x - radius * 0.45, 0.2, z - radius * 0.1, radius * 0.32);
  const bands = [0xf6f6f6, 0xe04646, 0xf6f6f6, 0xe04646];
  bands.forEach((hex, index) => {
    prism(d, 0.52 - (index + 1) * 0.04, 0.52 - index * 0.04, 0.8, 10, x, 0.37 + index * 0.8, z, hex);
  });
  prism(d, 0.5, 0.42, 0.14, 10, x, 3.9, z, 0x3b3f4a);
  const roof = new ConeGeometry(0.36, 0.5, 10);
  roof.translate(x, 4.5, z);
  d.land.push(painted(roof, 0xe04646));
  const lantern = new CylinderGeometry(0.26, 0.26, 0.34, 10);
  lantern.translate(x, 4.2, z);
  d.lamps.push(painted(lantern, 0xffe9a0));
};

/** Pico lejano con nieve: se funde con la bruma. */
const mountain = (d: Draw, x: number, z: number, radius: number, height: number): void => {
  prism(d, radius * 0.85, radius * 1.1, 1, 9, x, -0.3, z, 0x5a8f97);
  const peak = new ConeGeometry(radius, height, 7);
  peak.translate(x, height / 2 + 0.6, z);
  d.land.push(painted(peak, 0x78a9b4));
  const cap = new ConeGeometry(radius * 0.4, height * 0.4, 7);
  cap.translate(x, height * 0.8 + 0.6, z);
  d.land.push(painted(cap, 0xf2f8fa));
};

/** Roca de acantilado: columna facetada (oscura abajo, clara arriba), a veces con hierba y palmeras. Devuelve la cima. */
const cliffRock = (d: Draw, x: number, z: number, radius: number, height: number, grass: boolean): number => {
  const spin = d.rng() * 3;
  const low = height * 0.58;
  prism(d, radius * 0.95, radius * 1.08, low + 0.4, 6, x, -0.4, z, ROCK_DARK, spin);
  prism(d, radius * 0.8, radius * 0.95, height - low, 6, x, low, z, ROCK_LIGHT, spin);
  if (grass) {
    prism(d, radius * 0.78, radius * 0.84, 0.24, 6, x, height, z, d.rng() > 0.5 ? GRASS : GRASS_DARK, spin);
    if (d.rng() > 0.45) palm(d, x + (d.rng() - 0.5) * radius * 0.4, height + 0.1, z + (d.rng() - 0.5) * radius * 0.4, 1 + d.rng() * 0.5, 0.15, d.rng() * 6);
  }
  return height;
};

const iceberg = (d: Draw, x: number, z: number, scale: number): void => {
  const main = new ConeGeometry(1.1 * scale, 3.6 * scale, 5);
  main.rotateY(d.rng() * 3);
  main.translate(x, -0.5 + 1.8 * scale, z);
  d.land.push(painted(main, 0xf2fcff));
  const side = new ConeGeometry(0.7 * scale, 2.3 * scale, 5);
  side.rotateZ(0.28);
  side.rotateY(d.rng() * 6);
  side.translate(x + 0.9 * scale, -0.5 + 1.1 * scale, z + 0.4 * scale);
  d.land.push(painted(side, 0xcdeffc));
  const small = new ConeGeometry(0.5 * scale, 1.5 * scale, 4);
  small.rotateZ(-0.35);
  small.translate(x - 0.8 * scale, -0.5 + 0.7 * scale, z - 0.5 * scale);
  d.land.push(painted(small, 0xe2f6ff));
  d.shallows.push(flatten(new CircleGeometry(2.2 * scale, 18), x, -0.06, z));
  d.surf.push(flatten(new RingGeometry(1.1 * scale, 1.7 * scale, 16), x, -0.05, z));
};

const MINE_DIRECTIONS: Vector3[] = [
  new Vector3(1, 0, 0),
  new Vector3(-1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, 0, 1),
  new Vector3(0, 0, -1),
  new Vector3(1, 1, 0),
  new Vector3(-1, 1, 0),
  new Vector3(0, 1, 1),
  new Vector3(0, 1, -1),
  new Vector3(1, 0, 1),
  new Vector3(-1, 0, -1),
  new Vector3(1, 0, -1),
  new Vector3(-1, 0, 1),
].map((direction) => direction.normalize());

const mine = (d: Draw, x: number, z: number): void => {
  const body = new SphereGeometry(0.3, 8, 6);
  body.translate(x, 0.08, z);
  d.land.push(painted(body, 0x2d3138));
  const up = new Vector3(0, 1, 0);
  for (const direction of MINE_DIRECTIONS) {
    const spike = new ConeGeometry(0.07, 0.24, 5);
    spike.translate(0, 0.36, 0);
    spike.applyQuaternion(new Quaternion().setFromUnitVectors(up, direction));
    spike.translate(x, 0.08, z);
    d.land.push(painted(spike, 0x8d939a));
  }
  d.surf.push(flatten(new RingGeometry(0.4, 0.62, 12), x, -0.05, z));
};

const plank = (d: Draw, x: number, z: number): void => {
  const board = new BoxGeometry(0.7 + d.rng() * 0.5, 0.05, 0.14);
  board.rotateY(d.rng() * 3);
  board.translate(x, 0.0, z);
  d.land.push(painted(board, 0x7a5535));
};

/** Remolino: disco con espiral que gira sin parar. */
const spiralTexture = (): CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (context) {
    context.translate(128, 128);
    const center = context.createRadialGradient(0, 0, 0, 0, 0, 128);
    center.addColorStop(0, 'rgba(4,38,70,0.95)');
    center.addColorStop(0.35, 'rgba(10,80,130,0.7)');
    center.addColorStop(1, 'rgba(20,120,170,0)');
    context.fillStyle = center;
    context.beginPath();
    context.arc(0, 0, 128, 0, Math.PI * 2);
    context.fill();
    context.lineCap = 'round';
    for (let arm = 0; arm < 4; arm += 1) {
      for (const pass of [0, 1]) {
        context.beginPath();
        for (let step = 0; step <= 40; step += 1) {
          const t = step / 40;
          const theta = (arm * Math.PI) / 2 + t * 5.2;
          const radius = 14 + t * 100;
          context.lineTo(Math.cos(theta) * radius, Math.sin(theta) * radius);
        }
        context.strokeStyle = pass === 0 ? 'rgba(180,235,255,0.25)' : 'rgba(240,252,255,0.85)';
        context.lineWidth = pass === 0 ? 14 : 4;
        context.stroke();
      }
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

const polarOf = (input: LandscapeInput, angle: number, distance: number): [number, number] => {
  const radians = (angle * Math.PI) / 180;
  return [input.centerX + Math.sin(radians) * distance, input.centerZ - Math.cos(radians) * distance];
};

type Spot = { a: number; extra: number; r: number };

const archipelago = (d: Draw, input: LandscapeInput): void => {
  const corner = (input.half + 2.1) * Math.SQRT2;
  const grow = Math.min(input.spread, 1.8);
  const at = (spot: Spot): [number, number, number] => {
    const radius = spot.r * grow;
    const [x, z] = polarOf(input, spot.a, corner + radius * 1.5 + 1 + spot.extra * input.spread);
    return [x, z, radius];
  };
  const spots: (Spot & { kind: 'palms' | 'mound' | 'lighthouse' })[] = [
    { a: -40, extra: 0, r: 3.2, kind: 'mound' },
    { a: 38, extra: 1.5, r: 3, kind: 'lighthouse' },
    { a: -86, extra: 0, r: 2.8, kind: 'palms' },
    { a: 88, extra: 0, r: 3.3, kind: 'mound' },
    { a: -112, extra: 1, r: 3, kind: 'palms' },
    { a: 114, extra: 2, r: 2.8, kind: 'palms' },
    { a: 6, extra: 9, r: 4.4, kind: 'mound' },
    { a: -24, extra: 16, r: 3.4, kind: 'palms' },
    { a: 26, extra: 15, r: 3.2, kind: 'palms' },
  ];
  for (const spot of spots) {
    const [x, z, radius] = at(spot);
    if (spot.kind === 'lighthouse') lighthouse(d, x, z, radius * 0.85);
    else island(d, x, z, radius, { palms: spot.kind === 'palms' ? 4 : 2, mound: spot.kind === 'mound' });
  }
  const peaks: [number, number, number, number][] = [
    [-14, 30, 8, 7],
    [14, 35, 10, 9],
    [-40, 32, 6, 5],
    [44, 31, 7, 6],
  ];
  for (const [angle, extra, radius, height] of peaks) {
    const [x, z] = polarOf(input, angle, corner + extra * input.spread);
    mountain(d, x, z, radius * grow, height * grow);
  }
  for (let i = 0; i < 9; i += 1) {
    const [x, z] = polarOf(input, d.rng() * 360, corner + 3 + d.rng() * 5 * input.spread);
    const radius = 0.25 + d.rng() * 0.3;
    rock(d, x, -0.1, z, radius);
    d.surf.push(flatten(new RingGeometry(radius * 1.2, radius * 1.9, 14), x, -0.05, z));
  }
};

const canyon = (d: Draw, input: LandscapeInput): void => {
  const { size, rng } = input;
  const inner = 6.4;
  const zStart = -(size * 0.8 + 26);
  const zEnd = size + 12;
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row += 1) {
      for (let z = zStart + rng() * 1.2; z < zEnd; z += 1.55 + rng() * 0.5) {
        const radius = 1.2 + rng() * 0.9;
        const height = 3 + row * 3.2 + rng() * 3.2;
        const offset = inner + radius + row * 2.1 + rng() * 0.8;
        const x = side < 0 ? -offset : size + offset;
        cliffRock(d, x, z, radius, height, rng() > 0.35);
        if (row === 0) d.surf.push(flatten(new RingGeometry(radius * 1.05, radius * 1.45, 10), x, -0.05, z));
      }
    }
  }
  // Rocas sueltas dentro del canal.
  for (let i = 0; i < 16; i += 1) {
    const side = rng() > 0.5 ? 1 : -1;
    const x = side < 0 ? -(2.6 + rng() * 3) : size + 2.6 + rng() * 3;
    const z = zStart * 0.6 + rng() * (size + 10 - zStart * 0.6);
    const radius = 0.3 + rng() * 0.45;
    rock(d, x, -0.1, z, radius, rng() > 0.5 ? 0xa88b66 : 0x8b929c);
    d.surf.push(flatten(new RingGeometry(radius * 1.2, radius * 1.9, 12), x, -0.05, z));
  }
  const grow = Math.min(input.spread, 1.8);
  const [peakX, peakZ] = polarOf(input, 0, (input.half + 2.1) * Math.SQRT2 + 36 * input.spread);
  mountain(d, peakX, peakZ, 9 * grow, 8 * grow);
  island(d, input.centerX - 3, zStart * 0.7, 4 * grow, { palms: 4, mound: true });
};

const atoll = (d: Draw, input: LandscapeInput): void => {
  const corner = (input.half + 2.1) * Math.SQRT2;
  const grow = Math.min(input.spread, 1.8);
  const ring = corner + 3.8 * grow;
  const arcs: [number, number][] = [
    [-72, 46],
    [-8, 40],
    [52, 44],
    [118, 48],
    [190, 42],
  ];
  for (const [center, span] of arcs) {
    const pieces = 5;
    for (let i = 0; i < pieces; i += 1) {
      const angle = center - span / 2 + (span * i) / (pieces - 1);
      const [x, z] = polarOf(input, angle, ring + (d.rng() - 0.5) * 0.8);
      const radius = (2.5 + d.rng() * 0.9) * grow;
      const middle = i === Math.floor(pieces / 2);
      island(d, x, z, radius, { palms: middle ? 2 : 3, mound: middle });
    }
  }
  const peaks: [number, number, number, number][] = [
    [-10, 36, 9, 8],
    [22, 40, 8, 7],
    [-44, 38, 7, 6],
  ];
  for (const [angle, extra, radius, height] of peaks) {
    const [x, z] = polarOf(input, angle, ring + extra * input.spread);
    mountain(d, x, z, radius * grow, height * grow);
  }
  const islets: [number, number][] = [
    [24, 12],
    [-40, 14],
    [160, 13],
    [-130, 12],
  ];
  for (const [angle, extra] of islets) {
    const [x, z] = polarOf(input, angle, ring + extra * input.spread);
    island(d, x, z, 2.2 * grow, { palms: 2, mound: false });
  }
};

const graveyard = (d: Draw, input: LandscapeInput, props: Prop[], disposables: { dispose: () => void }[]): void => {
  const corner = (input.half + 2.1) * Math.SQRT2;
  const grow = Math.min(input.spread, 1.8);
  const ringAt = (angle: number, extra: number, radius: number): [number, number] =>
    polarOf(input, angle, corner + radius * 1.5 + 1 + extra * input.spread);

  const bergs: [number, number, number][] = [
    [-38, 1, 1.5],
    [34, 2, 1.8],
    [-82, 2, 1.3],
    [84, 0, 1.9],
    [-120, 3, 1.5],
    [122, 4, 1.6],
    [8, 10, 2.4],
    [-22, 17, 2.1],
    [30, 16, 2.2],
  ];
  for (const [angle, extra, scale] of bergs) {
    const [x, z] = ringAt(angle, extra, scale * 1.1);
    iceberg(d, x, z, scale * grow);
  }

  const spiral = spiralTexture();
  disposables.push(spiral);
  const whirlMaterial = new MeshBasicMaterial({ map: spiral, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  disposables.push(whirlMaterial);
  const whirls: [number, number, number][] = [
    [-60, 3, 3.2],
    [62, 5, 3.6],
    [150, 6, 3],
    [-3, 13, 4.2],
  ];
  whirls.forEach(([angle, extra, radius], index) => {
    const [x, z] = ringAt(angle, extra, radius * 0.7);
    const geometry = new CircleGeometry(radius * grow, 36);
    geometry.rotateX(-Math.PI / 2);
    disposables.push(geometry);
    const whirl = new Mesh(geometry, whirlMaterial);
    whirl.position.set(x, -0.04, z);
    props.push({ object: whirl, update: (now) => { whirl.rotation.y = -(now / 1700) * (0.8 + index * 0.15); } });
  });

  const ship = buildShipGeometries();
  disposables.push(ship.hull, ship.fittings, ship.sails);
  const hullMaterial = new MeshLambertMaterial({ color: 0x7a5535, vertexColors: true, side: DoubleSide, flatShading: true });
  const fittingsMaterial = new MeshLambertMaterial({ color: 0x4d4038, vertexColors: true, side: DoubleSide, flatShading: true });
  disposables.push(hullMaterial, fittingsMaterial);
  const wrecks: [number, number, number][] = [
    [-96, 3, 1.7],
    [100, 2, 1.5],
    [14, 8, 2],
    [-152, 4, 1.6],
  ];
  wrecks.forEach(([angle, extra, scale], index) => {
    const [x, z] = ringAt(angle, extra, scale * 0.8);
    const wreck = new Group();
    wreck.add(new Mesh(ship.hull, hullMaterial), new Mesh(ship.fittings, fittingsMaterial));
    wreck.rotation.order = 'YXZ';
    wreck.rotation.set(-0.3 - index * 0.04, d.rng() * 6, 0.5 + (index % 2) * 0.2);
    wreck.position.set(x, -0.34, z);
    wreck.scale.setScalar(scale * Math.min(grow, 1.4));
    props.push({ object: wreck });
    d.surf.push(flatten(new RingGeometry(0.9 * scale, 1.6 * scale, 18), x, -0.05, z));
    for (let i = 0; i < 3; i += 1) plank(d, x + (d.rng() - 0.5) * 3.4 * scale, z + (d.rng() - 0.5) * 3.4 * scale);
  });

  for (let i = 0; i < 11; i += 1) {
    const angle = (i / 11) * 360 + (d.rng() - 0.5) * 20;
    const [x, z] = polarOf(input, angle, corner + 2.4 + d.rng() * 3.6 * input.spread);
    mine(d, x, z);
  }
};

export const buildLandscape = (theme: SceneTheme, input: LandscapeInput): Landscape => {
  const result: Landscape = { land: [], shallows: [], surf: [], lamps: [], props: [], disposables: [] };
  const d: Draw = { land: result.land, shallows: result.shallows, surf: result.surf, lamps: result.lamps, rng: input.rng };
  if (theme === 'canyon') canyon(d, input);
  else if (theme === 'atoll') atoll(d, input);
  else if (theme === 'graveyard') graveyard(d, input, result.props, result.disposables);
  else archipelago(d, input);
  return result;
};
