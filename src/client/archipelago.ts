// Paisaje de fondo del mar 3D: un archipiélago con islas de playa ancha, peñascos con hierba,
// palmeras, un faro y montañas lejanas con nieve. Todo lo estático se devuelve como listas de
// geometrías para fusionarlas en pocas mallas.
import {
  type BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  RingGeometry,
} from 'three';
import { painted } from './paint.ts';

type Parts = BufferGeometry[];

export type LandscapeInput = {
  half: number;
  centerX: number;
  centerZ: number;
  /** Factor para tableros grandes: las distancias y los tamaños crecen con el mar. */
  spread: number;
  rng: () => number;
};

export type Landscape = { land: Parts; shallows: Parts; surf: Parts; lamps: Parts };

const SAND = 0xf3e2ab;
const GRASS = 0x62c46a;
const ROCK_LIGHT = 0xcdb48c;
const ROCK_MID = 0xb89d76;
const ROCK_DARK = 0x9c866a;

type Draw = Landscape & { rng: () => number };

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

const rock = (d: Draw, x: number, y: number, z: number, radius: number): void => {
  const stone = new DodecahedronGeometry(radius, 0);
  stone.scale(1, 0.7 + d.rng() * 0.4, 1);
  stone.rotateY(d.rng() * 6);
  stone.translate(x, y + radius * 0.35, z);
  d.land.push(painted(stone, d.rng() > 0.5 ? 0x8b929c : 0x6f7782));
};

/** Agua poco profunda turquesa alrededor de una orilla, con un anillo de espuma. */
const lagoon = (d: Draw, x: number, z: number, radius: number): void => {
  d.shallows.push(flatten(new CircleGeometry(radius * 1.9, 24), x, -0.06, z));
  d.surf.push(flatten(new RingGeometry(radius * 1.12, radius * 1.4, 24), x, -0.05, z));
};

/** Peñasco de tres tramos (oscuro, medio, claro) con una capa de hierba arriba. */
const mound = (d: Draw, x: number, z: number, radius: number, height: number, base: number): void => {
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

export const buildLandscape = (input: LandscapeInput): Landscape => {
  const d: Draw = { land: [], shallows: [], surf: [], lamps: [], rng: input.rng };
  const corner = (input.half + 2.1) * Math.SQRT2;
  const grow = Math.min(input.spread, 1.8);
  const polar = (angle: number, distance: number): [number, number] => {
    const radians = (angle * Math.PI) / 180;
    return [input.centerX + Math.sin(radians) * distance, input.centerZ - Math.cos(radians) * distance];
  };

  // Islas alrededor del muelle: la distancia deja siempre un margen respecto a la esquina del tablero.
  const spots: { a: number; extra: number; r: number; kind: 'palms' | 'mound' | 'lighthouse' }[] = [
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
    const radius = spot.r * grow;
    const [x, z] = polar(spot.a, corner + radius * 1.5 + 1 + spot.extra * input.spread);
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
    const [x, z] = polar(angle, corner + extra * input.spread);
    mountain(d, x, z, radius * grow, height * grow);
  }

  for (let i = 0; i < 9; i += 1) {
    const [x, z] = polar(d.rng() * 360, corner + 3 + d.rng() * 5 * input.spread);
    const radius = 0.25 + d.rng() * 0.3;
    rock(d, x, -0.1, z, radius);
    d.surf.push(flatten(new RingGeometry(radius * 1.2, radius * 1.9, 14), x, -0.05, z));
  }

  return { land: d.land, shallows: d.shallows, surf: d.surf, lamps: d.lamps };
};
