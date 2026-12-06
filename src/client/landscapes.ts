// Paisajes de fondo del mar 3D. El jugador elige uno de cinco mapas (ver `SCENE_THEMES`):
//  - lava (el principal): volcanes con ríos de lava, ruinas antiguas, islas con palmeras y brasas.
//  - archipelago: islas grandes con peñascos, playas y palmeras, y un faro.
//  - canyon: un estrecho entre paredes de roca altas con hierba.
//  - atoll: un anillo de arena y palmeras alrededor de la laguna donde está el tablero.
//  - graveyard: icebergs, remolinos, minas y barcos hundidos.
// Todo lo estático se devuelve como listas de geometrías para fusionarlas en pocas mallas;
// lo que se mueve (remolinos, naufragios, brasas) se devuelve como `props`.
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  Points,
  PointsMaterial,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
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
  /** Resplandor anaranjado sobre el agua junto a la lava. */
  heat: Parts;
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
  /** Agua poco profunda junto a las orillas: [color, opacidad]. */
  shallows: [number, number];
  /** Espuma o resplandor del borde de las orillas: [color, opacidad]. */
  surf: [number, number];
  /** Color (rojo, verde, azul) del halo que rodea el tablero. */
  halo: [number, number, number];
  /** Agua del tablero (centro y bordes) y cuadrícula. */
  board: { deep: number; shallow: number; grid: number; gridOpacity: number };
  /** Luces de la escena. */
  light: { sky: number; ground: number; sun: number; hemisphere: number; sunPower: number };
  /** Marco del tablero: muelle de madera con boyas o bloques de piedra con antorchas. */
  frame: 'wood' | 'stone';
  /** Si hay nubes y gaviotas (de día) o no (el mapa de lava es un atardecer sin cielo visible). */
  sky: boolean;
};

type LookBase = Omit<ThemeLook, 'stops' | 'haze' | 'sparkle'>;

const BASE_LOOK: LookBase = {
  shallows: [0x7ff2e2, 0.5],
  surf: [0xffffff, 0.6],
  halo: [235, 255, 250],
  board: { deep: 0x1fa6b8, shallow: 0x62e6d2, grid: 0xe6fffa, gridOpacity: 0.3 },
  light: { sky: 0xdff6ff, ground: 0x2a8aa0, sun: 0xfff0d2, hemisphere: 2, sunPower: 1.9 },
  frame: 'wood',
  sky: true,
};

export const themeLook = (theme: SceneTheme, half: number, far: number): ThemeLook => {
  const corner = (half + 2.1) * Math.SQRT2;
  switch (theme) {
    case 'lava':
      return {
        ...BASE_LOOK,
        stops: [[0, '#177f92'], [half + 3, '#126f8a'], [half + 12, '#0c5578'], [half + 30, '#083d62'], [far, '#052a48']],
        haze: 0x0b3f5e,
        sparkle: 0.3,
        shallows: [0x2fbfd0, 0.17],
        surf: [0x8ff6ff, 0.8],
        halo: [90, 235, 250],
        board: { deep: 0x167f92, shallow: 0x1f98a6, grid: 0x7ff0ea, gridOpacity: 0.45 },
        light: { sky: 0xb9dcec, ground: 0x173f5c, sun: 0xffd9b0, hemisphere: 1.35, sunPower: 1.25 },
        frame: 'stone',
        sky: false,
      };
    case 'canyon':
      return {
        ...BASE_LOOK,
        stops: [[0, '#3bd4cb'], [half + 4, '#1fb0d2'], [half + 10, '#1587c4'], [half + 30, '#0d63a0'], [far, '#094575']],
        haze: 0x9fd6e2,
        sparkle: 0.4,
      };
    case 'atoll':
      return {
        ...BASE_LOOK,
        stops: [[0, '#2fd0d0'], [half + 3, '#1fb6e0'], [corner + 1, '#1a9fdc'], [corner + 6, '#3ed8d2'], [corner + 12, '#0f86dc'], [corner + 28, '#0a5fb8'], [far, '#083f86']],
        haze: 0x9ddcee,
        sparkle: 0.4,
      };
    case 'graveyard':
      return {
        ...BASE_LOOK,
        stops: [[0, '#34c6ca'], [half + 4, '#1c9bbd'], [half + 12, '#146a93'], [half + 34, '#0e4c72'], [far, '#08334f']],
        haze: 0xa6c7d4,
        sparkle: 0.55,
      };
    default:
      return {
        ...BASE_LOOK,
        stops: [[0, '#40dccb'], [half + 3, '#25c4d6'], [half + 9, '#14a0e6'], [half + 18, '#0f7ad8'], [half + 38, '#0a56ad'], [far, '#083d82']],
        haze: 0x9bdcec,
        sparkle: 0.42,
      };
  }
};

const SAND = 0xf3e2ab;
const GRASS = 0x62c46a;
const GRASS_DARK = 0x3f9d57;

/** Tonos de roca (oscuro, medio, claro): arenisca en los mapas de día y basalto en el de lava. */
type Tones = [number, number, number];
const SANDSTONE: Tones = [0x9c866a, 0xb89d76, 0xcdb48c];
const BASALT: Tones = [0x2c2833, 0x3d3846, 0x544e5e];

const STONE_RUIN = 0x8d857a;
const STONE_RUIN_DARK = 0x6a645c;
const MOSS = 0x56804a;

type Draw = { land: Parts; shallows: Parts; surf: Parts; lamps: Parts; heat: Parts; tones: Tones; rng: () => number };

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
  const [dark, mid, light] = d.tones;
  const tiers: [number, number, number, number][] = [
    [1, 0.8, 0.5, dark],
    [0.78, 0.6, 0.3, mid],
    [0.56, 0.42, 0.2, light],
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
  prism(d, radius * 0.95, radius * 1.08, low + 0.4, 6, x, -0.4, z, d.tones[0], spin);
  prism(d, radius * 0.8, radius * 0.95, height - low, 6, x, low, z, d.tones[2], spin);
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

// ---- Mapa de lava ----

/** Agua poco profunda y borde luminoso en forma de elipse (para ruinas alargadas). */
const shore = (d: Draw, x: number, z: number, radiusX: number, radiusZ: number, yaw: number): void => {
  const lay = (geometry: BufferGeometry, level: number): BufferGeometry => {
    geometry.scale(radiusX, radiusZ, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.rotateY(yaw);
    geometry.translate(x, level, z);
    return geometry;
  };
  d.shallows.push(lay(new CircleGeometry(1.1, 20), -0.06));
  d.surf.push(lay(new RingGeometry(0.88, 1.04, 20), -0.05));
};

/**
 * Volcán en terrazas de basalto con dos ríos de lava que bajan hasta una poza en el agua.
 * `facing` es el ángulo (como `atan2(dx, dz)`) hacia el tablero: por ese lado no se ponen peñascos.
 */
const volcano = (d: Draw, x: number, z: number, radius: number, height: number, facing: number): void => {
  const spin = d.rng() * 3;
  const tiers: [number, number, number, number][] = [
    [1, 0.72, 0.36, d.tones[0]],
    [0.76, 0.5, 0.33, d.tones[1]],
    [0.52, 0.3, 0.31, d.tones[2]],
  ];
  const first = Math.floor(d.rng() * 6);
  const second = (first + 2 + Math.floor(d.rng() * 3)) % 6;
  let top = 0;
  tiers.forEach(([bottom, narrow, share, hex], index) => {
    const tier = height * share;
    const base = index === 0 ? -0.4 : top;
    const length = index === 0 ? tier + 0.4 : tier;
    const bottomRadius = radius * bottom;
    const topRadius = radius * narrow;
    const cx = x + (d.rng() - 0.5) * radius * 0.08;
    const cz = z + (d.rng() - 0.5) * radius * 0.08;
    const body = new CylinderGeometry(topRadius, bottomRadius, length, 6);
    body.rotateY(spin);
    body.translate(cx, base + length / 2, cz);
    d.land.push(painted(body, hex));
    // Las franjas de lava se apoyan sobre dos caras del tramo, inclinadas como la pared.
    const slope = Math.atan((bottomRadius - topRadius) / length);
    const from = Math.max(base, 0);
    const to = base + length;
    const middle = (from + to) / 2;
    const radiusHere = bottomRadius + ((topRadius - bottomRadius) * (middle - base)) / length;
    for (const facet of [first, second]) {
      const angle = spin + Math.PI / 6 + (facet * Math.PI) / 3;
      const reach = radiusHere * Math.cos(Math.PI / 6) + 0.03;
      const strip = (width: number, thickness: number, color: number): void => {
        const lava = new BoxGeometry(width, (to - from) / Math.cos(slope), thickness);
        lava.rotateX(-slope);
        lava.rotateY(angle);
        lava.translate(cx + Math.sin(angle) * reach, middle, cz + Math.cos(angle) * reach);
        d.lamps.push(painted(lava, color));
      };
      strip(radiusHere * 0.5, 0.04, 0xd8360f);
      strip(radiusHere * 0.24, 0.08, 0xffa51f);
    }
    top = to;
  });
  const crater = new CylinderGeometry(radius * 0.26, radius * 0.26, 0.05, 6);
  crater.rotateY(spin);
  crater.translate(x, top + 0.03, z);
  d.lamps.push(painted(crater, 0xff6a1a));
  const core = new ConeGeometry(radius * 0.12, radius * 0.3, 6);
  core.translate(x, top + 0.05 + radius * 0.15, z);
  d.lamps.push(painted(core, 0xffc13d));
  // Poza de lava al pie del primer río, con su resplandor sobre el agua.
  const poolAngle = spin + Math.PI / 6 + (first * Math.PI) / 3;
  const poolX = x + Math.sin(poolAngle) * radius * 0.98;
  const poolZ = z + Math.cos(poolAngle) * radius * 0.98;
  d.lamps.push(painted(flatten(new CircleGeometry(radius * 0.26, 9), poolX, 0.03, poolZ), 0xff7a1a));
  d.lamps.push(painted(flatten(new CircleGeometry(radius * 0.13, 7), poolX, 0.035, poolZ), 0xffc13d));
  d.heat.push(flatten(new CircleGeometry(radius * 0.55, 14), poolX, -0.05, poolZ));
  d.shallows.push(flatten(new CircleGeometry(radius * 1.45, 20), x, -0.06, z));
  d.surf.push(flatten(new RingGeometry(radius * 1.04, radius * 1.3, 20), x, -0.05, z));
  // Peñascos de basalto al pie, para romper la silueta (menos por el lado del tablero).
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2 + d.rng() * 0.6;
    const away = Math.abs(Math.atan2(Math.sin(angle - facing), Math.cos(angle - facing)));
    if (away < 1.15) continue;
    const reach = radius * (0.86 + d.rng() * 0.2);
    cliffRock(d, x + Math.sin(angle) * reach, z + Math.cos(angle) * reach, radius * (0.26 + d.rng() * 0.14), height * (0.22 + d.rng() * 0.3), false);
  }
};

/** Pieza de ruina con su posición local (`lx`, `ly`, `lz`) dentro de un conjunto girado y escalado. */
type Stand = { x: number; y: number; z: number; yaw: number; scale: number };

const setStone = (d: Draw, at: Stand, geometry: BufferGeometry, lx: number, ly: number, lz: number, hex: number): void => {
  geometry.scale(at.scale, at.scale, at.scale);
  geometry.translate(lx * at.scale, ly * at.scale, lz * at.scale);
  geometry.rotateY(at.yaw);
  geometry.translate(at.x, at.y, at.z);
  d.land.push(painted(geometry, hex));
};

/** Columna con base, franja de musgo y capitel; las rotas acaban en punta irregular. */
const column = (d: Draw, at: Stand, lx: number, lz: number, height: number, broken: boolean): void => {
  const piece = (geometry: BufferGeometry, ly: number, hex: number): void => setStone(d, at, geometry, lx, ly, lz, hex);
  piece(new CylinderGeometry(0.27, 0.31, 0.16, 7), 0.08, STONE_RUIN_DARK);
  piece(new CylinderGeometry(0.17, 0.2, height, 7), 0.16 + height / 2, STONE_RUIN);
  piece(new CylinderGeometry(0.205, 0.215, 0.14, 7), 0.24, MOSS);
  if (broken) {
    piece(new ConeGeometry(0.17, 0.18, 5), 0.16 + height + 0.08, STONE_RUIN);
  } else {
    piece(new CylinderGeometry(0.3, 0.19, 0.14, 7), 0.16 + height + 0.07, STONE_RUIN_DARK);
    piece(new BoxGeometry(0.62, 0.08, 0.62), 0.16 + height + 0.18, STONE_RUIN);
  }
};

/** Hilera de columnas sobre una losa; algunas están rotas y las intactas contiguas llevan dintel. */
const colonnade = (d: Draw, x: number, z: number, yaw: number, count: number, scale: number): void => {
  const at: Stand = { x, y: 0, z, yaw, scale };
  const length = count * 0.95;
  setStone(d, at, new BoxGeometry(length + 0.9, 0.6, 1.5), 0, -0.14, 0, STONE_RUIN_DARK);
  const deck: Stand = { ...at, y: 0.16 * scale };
  const heights = [2.4, 2.4, 1.2, 2.2, 0.8, 2.4];
  for (let i = 0; i < count; i += 1) {
    const height = heights[i % heights.length] ?? 2;
    const next = heights[(i + 1) % heights.length] ?? 2;
    const lx = (i - (count - 1) / 2) * 0.95;
    column(d, deck, lx, 0, height, height < 1.5);
    if (i + 1 < count && height === next && height > 1.5) {
      setStone(d, deck, new BoxGeometry(1.25, 0.22, 0.5), lx + 0.475, height + 0.49, 0, STONE_RUIN);
    }
  }
  shore(d, x, z, ((length + 0.9) / 2 + 0.7) * scale, 1.4 * scale, yaw);
};

/** Arco de piedra sobre una losa: dos pilares y media rosca. */
const arch = (d: Draw, x: number, z: number, yaw: number, scale: number): void => {
  const at: Stand = { x, y: 0, z, yaw, scale };
  setStone(d, at, new BoxGeometry(3, 0.6, 1.4), 0, -0.14, 0, STONE_RUIN_DARK);
  const deck: Stand = { ...at, y: 0.16 * scale };
  for (const side of [-1, 1]) {
    setStone(d, deck, new BoxGeometry(0.5, 2.4, 0.5), side * 1, 1.2, 0, STONE_RUIN);
    setStone(d, deck, new BoxGeometry(0.56, 0.3, 0.56), side * 1, 0.15, 0, MOSS);
  }
  setStone(d, deck, new TorusGeometry(1, 0.25, 4, 8, Math.PI), 0, 2.4, 0, STONE_RUIN);
  shore(d, x, z, 2.1 * scale, 1.2 * scale, yaw);
};

/** Racimo de lajas de basalto que sale del agua. */
const shards = (d: Draw, x: number, z: number, scale: number): void => {
  const pieces: [number, number, number, number, number][] = [
    [0, 0, 0.85, 3.6, 0.05],
    [0.95, 0.4, 0.7, 2.6, -0.12],
    [-0.9, 0.3, 0.62, 2.2, 0.14],
    [0.2, -0.9, 0.6, 3, 0.06],
    [0.55, 1, 0.42, 1.5, -0.16],
  ];
  pieces.forEach(([dx, dz, radius, height, lean], index) => {
    const shard = new CylinderGeometry(radius * 0.5 * scale, radius * scale, height * scale, 5);
    shard.translate(0, (height * scale) / 2 - 0.4, 0);
    shard.rotateZ(lean);
    shard.rotateY(d.rng() * 3);
    shard.translate(x + dx * scale, 0, z + dz * scale);
    d.land.push(painted(shard, index % 2 === 0 ? d.tones[1] : d.tones[2]));
  });
  shore(d, x + 0.2 * scale, z, 2.3 * scale, 2 * scale, 0);
};

/** Roca con un brasero encendido encima. */
const torchRock = (d: Draw, x: number, z: number): void => {
  rock(d, x, -0.1, z, 0.5, d.tones[1]);
  const pot = new CylinderGeometry(0.2, 0.14, 0.22, 6);
  pot.translate(x, 0.55, z);
  d.land.push(painted(pot, 0x3b3640));
  const flame = new ConeGeometry(0.16, 0.5, 6);
  flame.translate(x, 0.9, z);
  d.lamps.push(painted(flame, 0xff8a1f));
  const heart = new ConeGeometry(0.09, 0.3, 6);
  heart.translate(x, 0.84, z);
  d.lamps.push(painted(heart, 0xffd54a));
  d.surf.push(flatten(new RingGeometry(0.7, 0.95, 12), x, -0.05, z));
};

/** Flor luminosa sobre una hoja flotante. */
const bloom = (d: Draw, x: number, z: number): void => {
  d.land.push(painted(flatten(new CircleGeometry(0.4, 7), x, -0.03, z), 0x2f6b4a));
  const colors = [0x7fe9ff, 0xb98cff, 0x6fe6ff, 0xa8f0ff];
  colors.forEach((hex, index) => {
    const bud = new ConeGeometry(0.07, 0.5, 5);
    bud.translate(0, 0.25, 0);
    bud.rotateZ(0.35 + d.rng() * 0.2);
    bud.rotateY((index / colors.length) * Math.PI * 2 + d.rng());
    bud.translate(x, -0.03, z);
    d.lamps.push(painted(bud, hex));
  });
};

/** Volcán lejano: silueta oscura con el cráter encendido (la bruma lo funde con el fondo). */
const farVolcano = (d: Draw, x: number, z: number, radius: number, height: number): void => {
  const body = new CylinderGeometry(radius * 0.22, radius, height, 7);
  body.translate(x, height / 2 - 0.3, z);
  d.land.push(painted(body, 0x2b2f3d));
  const crater = new CylinderGeometry(radius * 0.2, radius * 0.2, 0.2, 7);
  crater.translate(x, height - 0.2, z);
  d.lamps.push(painted(crater, 0xff6a1a));
  const glow = new ConeGeometry(radius * 0.12, radius * 0.45, 7);
  glow.translate(x, height + radius * 0.2, z);
  d.lamps.push(painted(glow, 0xffa21f));
};

/** Brasas que suben flotando desde las cimas de los volcanes. */
const embers = (
  props: Prop[],
  disposables: { dispose: () => void }[],
  emitters: [number, number, number][],
  rng: () => number
): void => {
  type Spark = { source: [number, number, number]; offsetX: number; offsetZ: number; phase: number; life: number; drift: number };
  const sparks: Spark[] = [];
  for (let i = 0; i < 48; i += 1) {
    const source = emitters[i % Math.max(1, emitters.length)];
    if (!source) continue;
    sparks.push({
      source,
      offsetX: (rng() - 0.5) * 1.6,
      offsetZ: (rng() - 0.5) * 1.6,
      phase: rng(),
      life: 3.5 + rng() * 3,
      drift: rng() * Math.PI * 2,
    });
  }
  if (sparks.length === 0) return;
  const attribute = new Float32BufferAttribute(new Float32Array(sparks.length * 3), 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', attribute);
  const material = new PointsMaterial({ color: 0xffa23a, size: 0.18, transparent: true, opacity: 0.9, depthWrite: false });
  disposables.push(geometry, material);
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  const place = (now: number): void => {
    sparks.forEach((spark, index) => {
      const t = (now / (spark.life * 1000) + spark.phase) % 1;
      const [x, z, top] = spark.source;
      attribute.setXYZ(
        index,
        x + spark.offsetX + Math.sin(t * 7 + spark.drift) * 0.35,
        top + 0.1 + t * (2.6 + spark.life * 0.2),
        z + spark.offsetZ + Math.cos(t * 6 + spark.drift) * 0.35
      );
    });
    attribute.needsUpdate = true;
  };
  place(0);
  props.push({ object: points, update: place });
};

/**
 * Composición del mapa de lava. Las posiciones se dan en un tablero de referencia de 12 casillas
 * (x hacia el este, z hacia el sur; fuera de 0..12 es agua alrededor) y se adaptan al tamaño real:
 * dentro del tablero se estiran con él y fuera se alejan del borde más cuanto más grande sea el mar.
 */
const lavaWorld = (d: Draw, input: LandscapeInput, props: Prop[], disposables: { dispose: () => void }[]): void => {
  const { size } = input;
  const corner = (input.half + 2.1) * Math.SQRT2;
  const spread = Math.max(1, size / 12);
  const grow = Math.min(spread, 1.8);
  const axis = (v: number): number => (v < 0 ? v * spread : v > 12 ? size + (v - 12) * spread : (v * size) / 12);
  const at = (rx: number, rz: number): [number, number] => [axis(rx), axis(rz)];

  // Volcanes en tres esquinas (en la cuarta, hacia nosotros, hay una isla con ruinas).
  const emitters: [number, number, number][] = [];
  const masses: [number, number, number, number][] = [
    [-3.3, -3.9, 3.5, 4.8],
    [15.5, -3.7, 3.6, 5.2],
    [16, 14, 3, 3.2],
  ];
  for (const [rx, rz, radius, height] of masses) {
    const [x, z] = at(rx, rz);
    volcano(d, x, z, radius * grow, height * grow, Math.atan2(input.centerX - x, input.centerZ - z));
    emitters.push([x, z, height * grow]);
  }

  // Ruinas: columnas al norte y al oeste, arcos al nordeste, columnas sueltas y un arco al este.
  const [northX, northZ] = at(1, -4.4);
  colonnade(d, northX, northZ, 0.08, 4, grow);
  const [westX, westZ] = at(-5.2, 2.4);
  colonnade(d, westX, westZ, Math.PI / 2 + 0.1, 4, grow);
  const arches: [number, number, number][] = [
    [7.6, -4.5, 0.05],
    [10.2, -3.6, -0.35],
  ];
  for (const [rx, rz, yaw] of arches) {
    const [x, z] = at(rx, rz);
    arch(d, x, z, yaw, grow * 0.85);
  }
  const [stripX, stripZ] = at(-2.4, 9.6);
  colonnade(d, stripX, stripZ, 1.25, 3, grow * 0.8);
  const [eastArchX, eastArchZ] = at(14.4, 8.8);
  arch(d, eastArchX, eastArchZ, 0.5, grow * 0.7);
  rock(d, eastArchX + 1.4, -0.1, eastArchZ + 0.5, 0.5, d.tones[2]);

  // Islas con palmeras; la del sur y la del suroeste (con ruinas) llevan montículo de basalto.
  const islands: [number, number, number, number, boolean][] = [
    [5.4, -4.2, 1.3, 3, false],
    [-2, 3.6, 1.2, 3, false],
    [14, 3.6, 1.5, 3, false],
    [10.4, 15.4, 2, 2, true],
  ];
  for (const [rx, rz, radius, palms, mound] of islands) {
    const [x, z] = at(rx, rz);
    island(d, x, z, radius * grow, { palms, mound });
  }
  const [ruinX, ruinZ] = at(-5, 9);
  const ruinRadius = 2.4 * grow;
  island(d, ruinX, ruinZ, ruinRadius, { palms: 1, mound: true });
  const ruinTop: Stand = { x: ruinX + ruinRadius * 0.1, y: 0.37, z: ruinZ + ruinRadius * 0.5, yaw: 0, scale: grow };
  column(d, ruinTop, -0.9, 0, 2.2, false);
  column(d, ruinTop, 0.1, 0.1, 1.2, true);
  column(d, ruinTop, 1, -0.1, 2, false);

  const [shardsX, shardsZ] = at(2.6, 15);
  shards(d, shardsX, shardsZ, grow);
  const torches: [number, number][] = [[-3.8, 13.2], [6.6, 14.6]];
  for (const [rx, rz] of torches) {
    const [x, z] = at(rx, rz);
    torchRock(d, x, z);
  }
  const blooms: [number, number][] = [[8.4, -2.4], [13.6, 1.2], [-1.6, 13.8], [-2.2, -1.9]];
  for (const [rx, rz] of blooms) {
    const [x, z] = at(rx, rz);
    bloom(d, x, z);
  }

  // Rocas sueltas de basalto con su borde luminoso.
  for (let i = 0; i < 12; i += 1) {
    const [x, z] = polarOf(input, d.rng() * 360, corner + 1.5 + d.rng() * 5 * spread);
    const radius = 0.25 + d.rng() * 0.3;
    rock(d, x, -0.1, z, radius, d.rng() > 0.5 ? d.tones[1] : d.tones[2]);
    d.surf.push(flatten(new RingGeometry(radius * 1.2, radius * 1.9, 14), x, -0.05, z));
  }

  // Volcanes lejanos al norte.
  const far: [number, number, number, number][] = [
    [-2, -22, 7, 9],
    [8.5, -30, 8, 11],
    [18, -25, 6, 8],
  ];
  for (const [rx, rz, radius, height] of far) {
    const [x, z] = at(rx, rz);
    farVolcano(d, x, z, radius * grow, height * grow);
  }
  embers(props, disposables, emitters, d.rng);
};

export const buildLandscape = (theme: SceneTheme, input: LandscapeInput): Landscape => {
  const result: Landscape = { land: [], shallows: [], surf: [], lamps: [], heat: [], props: [], disposables: [] };
  const d: Draw = {
    land: result.land,
    shallows: result.shallows,
    surf: result.surf,
    lamps: result.lamps,
    heat: result.heat,
    tones: theme === 'lava' ? BASALT : SANDSTONE,
    rng: input.rng,
  };
  if (theme === 'lava') lavaWorld(d, input, result.props, result.disposables);
  else if (theme === 'canyon') canyon(d, input);
  else if (theme === 'atoll') atoll(d, input);
  else if (theme === 'graveyard') graveyard(d, input, result.props, result.disposables);
  else archipelago(d, input);
  return result;
};
