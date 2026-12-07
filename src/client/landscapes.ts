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
  Color,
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
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { painted } from './paint.ts';
import type { SceneTheme } from './seaView.ts';
import { buildShipGeometries } from './shipModel.ts';

type Parts = BufferGeometry[];

export type LandscapeInput = {
  /** Extensión de los dos tableros juntos (con el hueco entre ellos): x hacia el este y z hacia el sur. */
  width: number;
  depth: number;
  /** Mitad de la dimensión mayor: la referencia de los anillos de islas. */
  half: number;
  centerX: number;
  centerZ: number;
  /** Factor para mares grandes: las distancias y los tamaños crecen con el mar. */
  spread: number;
  rng: () => number;
};

export type Prop = { object: Object3D; update?: (now: number) => void };

/**
 * Punto de luz que brilla (fuego, lava, flores): la escena lo dibuja como un halo aditivo. Si `ground` es
 * verdadero es un disco plano sobre el agua (para pozas); si no, un halo que mira siempre a la cámara.
 */
export type Glow = { x: number; y: number; z: number; size: number; color: number; opacity: number; ground: boolean };

export type Landscape = {
  land: Parts;
  shallows: Parts;
  surf: Parts;
  lamps: Parts;
  glows: Glow[];
  props: Prop[];
  disposables: { dispose: () => void }[];
};

export type ThemeLook = {
  /** Degradado radial del océano: [distancia al centro, color]. */
  stops: [number, string][];
  /** Color de la bruma lejana y del fondo. */
  haze: number;
  /** Distancias de la bruma: dónde empieza a teñir de `haze` y dónde tapa del todo. */
  fog: [number, number];
  /** Opacidad del brillo animado del agua. */
  sparkle: number;
  /** Color de los destellos del agua (cian de noche, dorado al atardecer). */
  glint: number;
  /** Color de las nubes. */
  cloud: number;
  /** Si el borde luminoso de las orillas se suma a la luz del fondo en vez de pintarse encima. */
  glowShore: boolean;
  /** Agua poco profunda junto a las orillas: [color, opacidad]. */
  shallows: [number, number];
  /** Si el agua poco profunda se desvanece hacia fuera (resplandor suave) en vez de acabar en un borde duro. */
  softShore: boolean;
  /** Espuma o resplandor del borde de las orillas: [color, opacidad]. */
  surf: [number, number];
  /** Agua del tablero (centro y bordes) y cuadrícula. */
  board: { deep: number; shallow: number; grid: number; gridOpacity: number };
  /** Luces de la escena; `sunAt` es de dónde viene el sol respecto al centro del tablero. */
  light: { sky: number; ground: number; sun: number; hemisphere: number; sunPower: number; sunAt: [number, number, number] };
  /**
   * Marco del tablero: muelle de madera con boyas, bloques de piedra con antorchas, o solo cuatro torres con fuego en
   * las esquinas y una cuerda de boyas (con las coordenadas flotando en cian).
   */
  frame: 'stone' | 'torch';
  /** Si hay nubes y gaviotas (de día) o no (el mapa de lava es un atardecer sin cielo visible). */
  sky: boolean;
};

type LookBase = Omit<ThemeLook, 'stops' | 'haze' | 'sparkle'>;

const BASE_LOOK: LookBase = {
  fog: [26, 85],
  glint: 0x73daff,
  cloud: 0xffffff,
  glowShore: false,
  shallows: [0x7ff2e2, 0.5],
  softShore: false,
  surf: [0xffffff, 0.6],
  board: { deep: 0x1fa6b8, shallow: 0x62e6d2, grid: 0xe6fffa, gridOpacity: 0.3 },
  light: { sky: 0xdff6ff, ground: 0x2a8aa0, sun: 0xfff0d2, hemisphere: 2, sunPower: 1.9, sunAt: [-6, 12, 7] },
  frame: 'torch',
  sky: true,
};

export const themeLook = (theme: SceneTheme, half: number, far: number): ThemeLook => {
  const corner = (half + 2.1) * Math.SQRT2;
  switch (theme) {
    case 'lava':
      return {
        ...BASE_LOOK,
        stops: [[0, '#117088'], [half + 3, '#0e5f80'], [half + 12, '#0b5072'], [half + 30, '#083f5e'], [far, '#06344c']],
        haze: 0x0b3f5e,
        sparkle: 0.3,
        shallows: [0x35d0dc, 0.5],
        softShore: true,
        surf: [0x8ff6ff, 0.85],
        board: { deep: 0x1f98a8, shallow: 0x34bac4, grid: 0xb4fff4, gridOpacity: 0.7 },
        light: { sky: 0xb4d3e4, ground: 0x2b2432, sun: 0xffe3c4, hemisphere: 1.2, sunPower: 1.7, sunAt: [-6, 12, 7] },
        frame: 'stone',
        sky: false,
      };
    case 'canyon':
      // Atardecer en el cañón: agua azul marino, paredes de arenisca que el sol bajo enciende desde el oeste y bruma naranja al fondo.
      return {
        ...BASE_LOOK,
        stops: [[0, '#17406f'], [half + 3, '#143a68'], [half + 12, '#10305a'], [half + 30, '#0c2547'], [far, '#091c38']],
        haze: 0xf0b078,
        fog: [18, 68],
        sparkle: 0.5,
        glint: 0xffd9a0,
        cloud: 0xffd2a8,
        glowShore: true,
        shallows: [0x3fd6e0, 0.45],
        softShore: true,
        surf: [0x8ff6ff, 0.95],
        board: { deep: 0x1c8fb0, shallow: 0x2fb8cc, grid: 0xb4fff4, gridOpacity: 0.75 },
        light: { sky: 0xa9bfe8, ground: 0x6b4a3c, sun: 0xffa55e, hemisphere: 1.75, sunPower: 2.6, sunAt: [-16, 8, 4] },
      };
    case 'atoll':
      // Atardecer sobre la laguna: turquesa dentro del anillo de islas y azul oscuro fuera, con cielo rosa y nubes doradas.
      return {
        ...BASE_LOOK,
        stops: [[0, '#1f9fb0'], [half + 3, '#1a8fb0'], [corner + 1, '#16739f'], [corner + 6, '#1fa6b0'], [corner + 12, '#113f78'], [corner + 28, '#0c2b5e'], [far, '#0a1f4a']],
        haze: 0xd99a96,
        fog: [20, 72],
        sparkle: 0.5,
        glint: 0xffe2b0,
        cloud: 0xffd9a8,
        glowShore: true,
        shallows: [0x4ff0d8, 0.5],
        softShore: true,
        surf: [0xbffcff, 0.95],
        board: { deep: 0x22b2b8, shallow: 0x45dcc8, grid: 0xcafff0, gridOpacity: 0.8 },
        light: { sky: 0xb7c8f0, ground: 0x4a5a4a, sun: 0xffb070, hemisphere: 1.4, sunPower: 2.4, sunAt: [12, 9, 6] },
      };
    case 'graveyard':
      // Noche con luna fría sobre un mar oscuro.
      return {
        ...BASE_LOOK,
        stops: [[0, '#0f4a63'], [half + 4, '#0d3f58'], [half + 12, '#0a3047'], [half + 34, '#082538'], [far, '#061c2c']],
        haze: 0x2c5870,
        sparkle: 0.7,
        glint: 0xbfe8ff,
        cloud: 0x9fb4cc,
        glowShore: true,
        shallows: [0x5fd8e8, 0.45],
        softShore: true,
        surf: [0xc9f7ff, 0.9],
        board: { deep: 0x1a8aa0, shallow: 0x3fc0cc, grid: 0xb4fff4, gridOpacity: 0.7 },
        light: { sky: 0x9fc0e0, ground: 0x1c2a3a, sun: 0xbcd8ff, hemisphere: 1.1, sunPower: 1.5, sunAt: [-8, 12, 5] },
      };
    default:
      // Hora dorada sobre las islas: agua azul que se oscurece con la distancia y cielo anaranjado.
      return {
        ...BASE_LOOK,
        stops: [[0, '#1a7da6'], [half + 3, '#166d9c'], [half + 9, '#115a8c'], [half + 18, '#0e477a'], [half + 38, '#0a3466'], [far, '#082a56']],
        haze: 0xe6a78a,
        fog: [22, 76],
        sparkle: 0.5,
        glint: 0xfff0c0,
        cloud: 0xffe2c0,
        glowShore: true,
        shallows: [0x4fe6d6, 0.5],
        softShore: true,
        surf: [0xcffcff, 0.9],
        board: { deep: 0x1fa0ae, shallow: 0x44cfc4, grid: 0xd2fff4, gridOpacity: 0.75 },
        light: { sky: 0xb8d0f0, ground: 0x3a6a70, sun: 0xffc080, hemisphere: 1.5, sunPower: 2.3, sunAt: [-8, 10, 6] },
      };
  }
};

const SAND = 0xf3e2ab;
const GRASS = 0x62c46a;
const GRASS_DARK = 0x3f9d57;

/** Tonos de roca (oscuro, medio, claro): arenisca en los mapas de día y basalto en el de lava. */
type Tones = [number, number, number];
const SANDSTONE: Tones = [0x9c866a, 0xb89d76, 0xcdb48c];
const BASALT: Tones = [0x43363f, 0x5f4a55, 0x80666d];

const STONE_RUIN = 0x9a9186;
const STONE_RUIN_DARK = 0x716a62;
const MOSS = 0x5f8a4e;

type Draw = {
  land: Parts;
  shallows: Parts;
  surf: Parts;
  lamps: Parts;
  glows: Glow[];
  tones: Tones;
  /** Orillas con un borde luminoso fino en vez de un anillo ancho de espuma. */
  thin: boolean;
  /** Antorchas clavadas en las islas y playas (mapas de atardecer). */
  torches: boolean;
  rng: () => number;
};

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

const FOREST: [number, number] = [0x1f7a42, 0x2a9150];

const palm = (
  d: Draw,
  x: number,
  y: number,
  z: number,
  height: number,
  lean: number,
  spin: number,
  leaves: [number, number] = [0x2fa655, 0x47bf64]
): void => {
  const [leafA, leafB] = leaves;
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
    d.land.push(painted(leaf, i % 2 === 0 ? leafA : leafB));
  }
};

/** Antorcha clavada en la arena: poste, cuenco, llama y resplandor. `y` es el suelo. */
const beachTorch = (d: Draw, x: number, y: number, z: number, scale = 1): void => {
  const pole = new CylinderGeometry(0.035 * scale, 0.05 * scale, 0.62 * scale, 5);
  pole.translate(x, y + 0.31 * scale, z);
  d.land.push(painted(pole, 0x4a2f1f));
  const bowl = new CylinderGeometry(0.1 * scale, 0.06 * scale, 0.1 * scale, 6);
  bowl.translate(x, y + 0.65 * scale, z);
  d.land.push(painted(bowl, 0x3b3640));
  const flame = new ConeGeometry(0.1 * scale, 0.32 * scale, 6);
  flame.translate(x, y + 0.84 * scale, z);
  d.lamps.push(painted(flame, 0xff8a1f));
  const heart = new ConeGeometry(0.055 * scale, 0.2 * scale, 6);
  heart.translate(x, y + 0.8 * scale, z);
  d.lamps.push(painted(heart, 0xffd54a));
  d.glows.push({ x, y: y + 0.95 * scale, z, size: 1.5 * scale, color: 0xff8a2a, opacity: 0.65, ground: false });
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
  d.surf.push(flatten(new RingGeometry(radius * 1.12, radius * (d.thin ? 1.22 : 1.4), 24), x, -0.05, z));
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
  if (d.torches && d.rng() > 0.3) {
    const angle = d.rng() * Math.PI * 2;
    beachTorch(d, x + Math.cos(angle) * radius * 0.62, 0.37, z + Math.sin(angle) * radius * 0.62);
  }
};

/**
 * Isla de bosque denso (atolón): playa de arena, palmeras oscuras apretadas, matorrales y rocas, con antorchas en la
 * orilla que da a la laguna (`lagoonX`, `lagoonZ` es el centro de la laguna).
 */
const forestIsland = (
  d: Draw,
  x: number,
  z: number,
  radius: number,
  lagoonX: number,
  lagoonZ: number,
  withMound: boolean,
  torch: boolean
): void => {
  prism(d, radius * 0.95, radius * 1.2, 0.5, 10, x, -0.37, z, SAND);
  lagoon(d, x, z, radius);
  prism(d, radius * 0.74, radius * 0.9, 0.3, 9, x, 0.11, z, GRASS_DARK);
  if (withMound) mound(d, x + radius * 0.05, z - radius * 0.05, radius * 0.45, radius * 0.7, 0.3);
  const count = Math.round(5 + radius * 2.4);
  for (let i = 0; i < count; i += 1) {
    const angle = d.rng() * Math.PI * 2;
    const reach = radius * (0.12 + d.rng() * 0.58);
    palm(d, x + Math.cos(angle) * reach, 0.4, z + Math.sin(angle) * reach, 1.1 + d.rng() * 1, 0.08 + d.rng() * 0.22, angle, FOREST);
  }
  for (let i = 0; i < 4; i += 1) {
    const angle = d.rng() * Math.PI * 2;
    const reach = radius * (0.2 + d.rng() * 0.5);
    const bush = new DodecahedronGeometry(0.28 + d.rng() * 0.2, 0);
    bush.scale(1.2, 0.7, 1.2);
    bush.translate(x + Math.cos(angle) * reach, 0.5, z + Math.sin(angle) * reach);
    d.land.push(painted(bush, d.rng() > 0.5 ? 0x2d7a3f : 0x3f9d57));
  }
  rock(d, x + radius * 0.78, 0.05, z - radius * 0.25, 0.28 + d.rng() * 0.2);
  if (torch) {
    const toward = Math.atan2(lagoonZ - z, lagoonX - x);
    beachTorch(d, x + Math.cos(toward) * radius * 0.84, 0.13, z + Math.sin(toward) * radius * 0.84);
  }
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

/** Colores de un pico lejano: base, cuerpo y cima (sin cima, sin nieve). */
type Peak = { base: number; body: number; cap: number | null };
const SNOW_PEAK: Peak = { base: 0x5a8f97, body: 0x78a9b4, cap: 0xf2f8fa };
/** Silueta de atardecer: roca violeta sin nieve, que la bruma funde con el cielo. */
const DUSK_PEAK: Peak = { base: 0x3a3f66, body: 0x4a4e7a, cap: null };

/** Pico lejano: se funde con la bruma. */
const mountain = (d: Draw, x: number, z: number, radius: number, height: number, colors: Peak = SNOW_PEAK): void => {
  prism(d, radius * 0.85, radius * 1.1, 1, 9, x, -0.3, z, colors.base);
  const peak = new ConeGeometry(radius, height, 7);
  peak.translate(x, height / 2 + 0.6, z);
  d.land.push(painted(peak, colors.body));
  if (colors.cap !== null) {
    const cap = new ConeGeometry(radius * 0.4, height * 0.4, 7);
    cap.translate(x, height * 0.8 + 0.6, z);
    d.land.push(painted(cap, colors.cap));
  }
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

/**
 * Punto a un ángulo (0 = norte, en grados) y una distancia del centro. Las distancias se piensan como "el círculo que
 * rodea el tablero más un margen"; con dos tableros uno junto al otro el círculo pasa a ser una elipse que rodea el
 * rectángulo entero, y el margen se mantiene.
 */
const polarOf = (input: LandscapeInput, angle: number, distance: number): [number, number] => {
  const radians = (angle * Math.PI) / 180;
  const margin = distance - (input.half + 2.1) * Math.SQRT2;
  const radiusX = (input.width / 2 + 2.1) * Math.SQRT2 + margin;
  const radiusZ = (input.depth / 2 + 2.1) * Math.SQRT2 + margin;
  return [input.centerX + Math.sin(radians) * radiusX, input.centerZ - Math.cos(radians) * radiusZ];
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
    mountain(d, x, z, radius * grow, height * grow, DUSK_PEAK);
  }
  for (let i = 0; i < 9; i += 1) {
    const [x, z] = polarOf(input, d.rng() * 360, corner + 3 + d.rng() * 5 * input.spread);
    const radius = 0.25 + d.rng() * 0.3;
    rock(d, x, -0.1, z, radius);
    d.surf.push(flatten(new RingGeometry(radius * 1.2, radius * 1.9, 14), x, -0.05, z));
  }
};

/** Capas de arenisca del cañón (de abajo arriba, se repiten): así las bandas quedan alineadas entre vecinos. */
const STRATA = [0x80593b, 0xa87c4f, 0xc79e6c, 0x93694a];
const CLIFF_GRASS = [0x5f9a3e, 0x74b04c, 0x437f38];

const pick = (list: number[], index: number): number => list[index % list.length] ?? list[0] ?? 0;

/** Pared del cañón a un lado: tres terrazas que suben hacia fuera, con bandas de roca, hierba, palmeras y antorchas. */
const cliffWall = (d: Draw, input: LandscapeInput, side: -1 | 1, zStart: number, zEnd: number, inner: number): void => {
  const { width, rng } = input;
  const edge = (offset: number): number => (side < 0 ? -offset : width + offset);
  const layer = 1.15;
  for (let row = 0; row < 3; row += 1) {
    for (let z = zStart + rng() * 1.2; z < zEnd; z += 1.55 + rng() * 0.4) {
      const offset = inner + row * 2.4 + rng() * 0.7;
      const total = 3.2 + row * 3.6 + rng() * 2.6;
      const slabs = Math.max(2, Math.round(total / layer));
      const width = 2.3 + rng() * 0.9;
      const depth = 2.7 + rng() * 0.9;
      const yaw = (rng() - 0.5) * 0.14;
      const x = edge(offset) + (rng() - 0.5) * 0.3;
      let y = -0.4;
      for (let i = 0; i < slabs; i += 1) {
        const taper = 1 - (i / slabs) * 0.12;
        const slab = new BoxGeometry(depth * taper, layer, width * taper);
        slab.rotateY(yaw);
        slab.translate(x, y + layer / 2, z);
        d.land.push(painted(slab, pick(STRATA, i + row)));
        y += layer;
      }
      const grass = rng() > 0.3;
      const cap = new BoxGeometry(depth * 0.86, 0.26, width * 0.86);
      cap.rotateY(yaw);
      cap.translate(x, y + 0.13, z);
      d.land.push(painted(cap, grass ? pick(CLIFF_GRASS, Math.floor(rng() * 3)) : STRATA[2] ?? 0xc79e6c));
      if (grass && rng() > 0.5) {
        palm(d, x + (rng() - 0.5) * depth * 0.4, y + 0.2, z + (rng() - 0.5) * width * 0.4, 1.1 + rng() * 0.7, 0.14, rng() * 6);
      }
      if (row < 2 && rng() > 0.92) beachTorch(d, x - side * depth * 0.28, y + 0.26, z, 1.3);
    }
  }
  // Orilla luminosa pegada al pie de la pared: tramos algo desiguales que siguen el borde.
  const shore = edge(inner - 0.1);
  for (let z = zStart; z < zEnd; z += 1.4) {
    const jitter = (rng() - 0.5) * 0.5;
    const piece = new PlaneGeometry(1.7, 0.42);
    piece.rotateX(-Math.PI / 2);
    piece.rotateY((rng() - 0.5) * 0.5);
    piece.translate(shore - side * 0.1 + jitter, -0.05, z);
    d.surf.push(piece);
  }
  for (let z = zStart; z < zEnd; z += 2.4) {
    d.shallows.push(flatten(new CircleGeometry(2.1, 14), shore - side * 0.9, -0.06, z));
  }
  // Repisas de roca al pie de la pared, cada una con su antorcha: dan luz cálida a la orilla.
  for (let z = zStart + 2 + rng() * 2; z < zEnd; z += 4.4 + rng() * 1.6) {
    const x = shore - side * 1.1;
    const shelf = new BoxGeometry(1.1, 0.5, 1.5);
    shelf.rotateY((rng() - 0.5) * 0.4);
    shelf.translate(x, -0.12, z);
    d.land.push(painted(shelf, pick(STRATA, 2)));
    beachTorch(d, x, 0.13, z, 1.35);
  }
};

/** Torre de piedra con linterna sobre una isla pequeña. */
const stoneTower = (d: Draw, x: number, z: number, radius: number): void => {
  prism(d, radius * 0.95, radius * 1.2, 0.5, 10, x, -0.37, z, SAND);
  lagoon(d, x, z, radius);
  prism(d, radius * 0.72, radius * 0.88, 0.26, 9, x, 0.11, z, GRASS_DARK);
  rock(d, x + radius * 0.4, 0.2, z + radius * 0.3, radius * 0.35);
  rock(d, x - radius * 0.45, 0.2, z - radius * 0.1, radius * 0.28);
  const tiers: [number, number, number, number][] = [
    [0.8, 0.66, 1.5, STRATA[1] ?? 0xa87c4f],
    [0.66, 0.54, 1.3, STRATA[2] ?? 0xc79e6c],
    [0.54, 0.46, 1.1, STRATA[1] ?? 0xa87c4f],
  ];
  let y = 0.37;
  for (const [bottom, top, height, hex] of tiers) {
    prism(d, top, bottom, height, 8, x, y, z, hex);
    y += height;
  }
  prism(d, 0.62, 0.5, 0.16, 8, x, y, z, STRATA[0] ?? 0x80593b);
  const lantern = new CylinderGeometry(0.28, 0.28, 0.42, 8);
  lantern.translate(x, y + 0.37, z);
  d.lamps.push(painted(lantern, 0xffe08a));
  const roof = new ConeGeometry(0.4, 0.55, 8);
  roof.translate(x, y + 0.85, z);
  d.land.push(painted(roof, 0x80593b));
  d.glows.push({ x, y: y + 0.4, z, size: 4.2, color: 0xffb060, opacity: 0.8, ground: false });
};

const canyon = (d: Draw, input: LandscapeInput): void => {
  const { width, depth, rng } = input;
  const inner = 5.6;
  const zStart = -(depth * 0.8 + 26);
  const zEnd = depth + 12;
  cliffWall(d, input, -1, zStart, zEnd, inner);
  cliffWall(d, input, 1, zStart, zEnd, inner);
  // Rocas sueltas dentro del canal, con su borde luminoso.
  for (let i = 0; i < 16; i += 1) {
    const side = rng() > 0.5 ? 1 : -1;
    const x = side < 0 ? -(2.4 + rng() * 2.4) : width + 2.4 + rng() * 2.4;
    const z = zStart * 0.6 + rng() * (depth + 10 - zStart * 0.6);
    const radius = 0.3 + rng() * 0.45;
    rock(d, x, -0.1, z, radius, rng() > 0.5 ? 0xa88b66 : 0x7f8794);
    d.surf.push(flatten(new RingGeometry(radius * 1.2, radius * 1.75, 12), x, -0.05, z));
  }
  const grow = Math.min(input.spread, 1.8);
  stoneTower(d, input.centerX - 1, zStart * 0.72, 3.2 * grow);
};

const atoll = (d: Draw, input: LandscapeInput): void => {
  const corner = (input.half + 2.1) * Math.SQRT2;
  const grow = Math.min(input.spread, 1.8);
  const ring = corner + 3.8 * grow;
  const arcs: [number, number][] = [
    [-72, 52],
    [-8, 44],
    [52, 48],
    [118, 52],
    [190, 46],
  ];
  for (const [center, span] of arcs) {
    const pieces = 6;
    for (let i = 0; i < pieces; i += 1) {
      const angle = center - span / 2 + (span * i) / (pieces - 1);
      const [x, z] = polarOf(input, angle, ring + (d.rng() - 0.5) * 0.8);
      const radius = (2.5 + d.rng() * 0.9) * grow;
      const middle = i === Math.floor(pieces / 2);
      forestIsland(d, x, z, radius, input.centerX, input.centerZ, middle, i % 2 === 0);
    }
  }
  const peaks: [number, number, number, number][] = [
    [-10, 36, 9, 8],
    [22, 40, 8, 7],
    [-44, 38, 7, 6],
  ];
  for (const [angle, extra, radius, height] of peaks) {
    const [x, z] = polarOf(input, angle, ring + extra * input.spread);
    mountain(d, x, z, radius * grow, height * grow, DUSK_PEAK);
  }
  const islets: [number, number][] = [
    [24, 12],
    [-40, 14],
    [160, 13],
    [-130, 12],
  ];
  for (const [angle, extra] of islets) {
    const [x, z] = polarOf(input, angle, ring + extra * input.spread);
    forestIsland(d, x, z, 2.2 * grow, input.centerX, input.centerZ, false, false);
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
  d.surf.push(lay(new RingGeometry(0.96, 1.04, 20), -0.05));
};

/** Degradado de la lava: de dentro (0, núcleo amarillo) a fuera (1, costra roja oscura). */
const LAVA_RAMP: [number, number][] = [
  [0, 0xffe27a],
  [0.25, 0xffc23a],
  [0.55, 0xff8a1f],
  [0.85, 0xd8360f],
  [1, 0x8f1f08],
];

const lavaColor = (amount: number, into: Color): Color => {
  for (let i = 1; i < LAVA_RAMP.length; i += 1) {
    const low = LAVA_RAMP[i - 1];
    const high = LAVA_RAMP[i];
    if (!low || !high || amount > high[0]) continue;
    return into.set(low[1]).lerp(new Color(high[1]), (amount - low[0]) / (high[0] - low[0]));
  }
  return into.set(LAVA_RAMP[LAVA_RAMP.length - 1]?.[1] ?? 0x8f1f08);
};

/**
 * Cinta plana de lava en el plano XZ (de z = -length/2 a z = +length/2): se ensancha hacia abajo, serpentea y
 * tiene un degradado continuo de color (sin tramos ni franjas sueltas, que se verían como escalones).
 */
const lavaRibbon = (width: number, length: number, meander: number): BufferGeometry => {
  const rows = 18;
  const across = [-1, -0.8, -0.5, -0.2, 0, 0.2, 0.5, 0.8, 1];
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tint = new Color();
  for (let row = 0; row <= rows; row += 1) {
    const t = row / rows;
    const half = (width * (0.4 + 0.38 * t) * (1 + Math.sin(t * 17 + meander) * 0.07)) / 2;
    const sway = Math.sin(meander + t * 5) * width * 0.08;
    // Franjas de calor que bajan por el río: el núcleo se aviva y se apaga a lo largo.
    const heat = 0.5 + 0.5 * Math.sin(t * 13 + meander);
    for (const u of across) {
      const edge = Math.abs(u);
      positions.push(sway + u * half, 0, -length / 2 + t * length);
      lavaColor(Math.min(1, edge + (0.5 - heat) * 0.18 * (1 - edge)), tint);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  const columns = across.length;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const a = row * columns + column;
      const b = a + columns;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry.toNonIndexed();
};

/**
 * Disco de lava con el núcleo amarillo en el centro y la costra roja en el borde. Va en varios anillos: con solo el
 * centro y el borde, cada gajo interpolaba el color por su cuenta y el degradado se veía como una estrella.
 */
const lavaPool = (radius: number, x: number, y: number, z: number): BufferGeometry => {
  const rings = 6;
  const segments = 24;
  const tint = new Color();
  const positions: number[] = [x, y, z];
  const colors: number[] = [];
  lavaColor(0, tint);
  colors.push(tint.r, tint.g, tint.b);
  for (let ring = 1; ring <= rings; ring += 1) {
    const t = ring / rings;
    lavaColor(t * 0.9, tint);
    for (let step = 0; step < segments; step += 1) {
      const angle = (step / segments) * Math.PI * 2;
      positions.push(x + Math.cos(angle) * radius * t, y, z + Math.sin(angle) * radius * t);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  const indices: number[] = [];
  for (let step = 0; step < segments; step += 1) {
    indices.push(0, 1 + ((step + 1) % segments), 1 + step);
  }
  for (let ring = 1; ring < rings; ring += 1) {
    const inner = 1 + (ring - 1) * segments;
    const outer = 1 + ring * segments;
    for (let step = 0; step < segments; step += 1) {
      const next = (step + 1) % segments;
      indices.push(inner + step, inner + next, outer + step, inner + next, outer + next, outer + step);
    }
  }
  const normals: number[] = [];
  for (let i = 0; i < positions.length / 3; i += 1) normals.push(0, 1, 0);
  const disc = new BufferGeometry();
  disc.setAttribute('position', new Float32BufferAttribute(positions, 3));
  disc.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  disc.setAttribute('color', new Float32BufferAttribute(colors, 3));
  disc.setIndex(indices);
  return disc.toNonIndexed();
};

/**
 * Masa de roca de basalto (varias columnas inclinadas, la más alta al fondo) de cuya cima baja un río
 * de lava ancho por una rampa hasta una poza en el agua. `flow` es el ángulo hacia el que corre la
 * lava (como `atan2(dx, dz)`). Devuelve el punto de la cima, de donde salen las brasas.
 */
const lavaCliff = (d: Draw, x: number, z: number, radius: number, height: number, flow: number): [number, number] => {
  const flowX = Math.sin(flow);
  const flowZ = Math.cos(flow);
  // [ángulo respecto al lado contrario al río, distancia (× radio), radio (× radio), altura (× altura)]
  const pieces: [number, number, number, number][] = [
    [0, 0.12, 0.52, 1],
    [0.95, 0.62, 0.42, 0.74],
    [-0.9, 0.64, 0.44, 0.66],
    [2.15, 0.72, 0.34, 0.5],
    [-2.2, 0.74, 0.36, 0.44],
    [0.35, 1.05, 0.3, 0.34],
    [-0.45, 1.02, 0.32, 0.3],
  ];
  pieces.forEach(([relative, distance, share, tall], index) => {
    const angle = flow + Math.PI + relative;
    const baseRadius = radius * share;
    const total = height * tall + 0.4;
    const bodyHeight = total * 0.74;
    const capHeight = total - bodyHeight;
    const sides = index % 2 === 0 ? 6 : 7;
    const body = new CylinderGeometry(baseRadius * 0.7, baseRadius, bodyHeight, sides);
    body.translate(0, bodyHeight / 2, 0);
    const cap = new CylinderGeometry(baseRadius * 0.5, baseRadius * 0.7, capHeight, sides);
    cap.translate(0, bodyHeight + capHeight / 2, 0);
    const spin = d.rng() * 3;
    const leanX = index === 0 ? 0 : (d.rng() - 0.5) * 0.16;
    const leanZ = index === 0 ? 0 : (d.rng() - 0.5) * 0.16;
    const place = (geometry: BufferGeometry, hex: number): void => {
      geometry.rotateY(spin);
      geometry.rotateX(leanX);
      geometry.rotateZ(leanZ);
      geometry.translate(x + Math.sin(angle) * distance * radius, -0.4, z + Math.cos(angle) * distance * radius);
      d.land.push(painted(geometry, hex));
    };
    place(body, index % 2 === 0 ? d.tones[0] : d.tones[1]);
    place(cap, d.tones[2]);
  });

  // Cráter en la cima de la columna más alta y rampa de roca por donde baja la lava.
  const crestX = x - flowX * 0.12 * radius;
  const crestZ = z - flowZ * 0.12 * radius;
  const endX = x + flowX * 1.45 * radius;
  const endZ = z + flowZ * 1.45 * radius;
  const run = Math.hypot(endX - crestX, endZ - crestZ);
  const theta = Math.atan2(height, run);
  const length = Math.hypot(run, height);
  const normal = new Vector3(flowX * Math.sin(theta), Math.cos(theta), flowZ * Math.sin(theta));
  /** Coloca una pieza plana sobre la rampa: `t` va de la cima (0) al agua (1) y `lift` la separa de la superficie. */
  const placeOnRamp = (geometry: BufferGeometry, t: number, lift: number): BufferGeometry => {
    geometry.rotateX(theta);
    geometry.rotateY(flow);
    geometry.translate(
      crestX + (endX - crestX) * t + normal.x * lift,
      height * (1 - t) + normal.y * lift,
      crestZ + (endZ - crestZ) * t + normal.z * lift
    );
    return geometry;
  };
  const width = radius * 0.78;
  d.land.push(painted(placeOnRamp(new BoxGeometry(width, 0.5, length), 0.5, -0.25), d.tones[1]));
  d.lamps.push(placeOnRamp(lavaRibbon(width, length, d.rng() * 6), 0.5, 0.05));
  const crater = new CylinderGeometry(radius * 0.2, radius * 0.2, 0.05, 7);
  crater.translate(crestX, height + 0.03, crestZ);
  d.lamps.push(painted(crater, 0xff6a1a));
  const core = new ConeGeometry(radius * 0.09, radius * 0.24, 6);
  core.translate(crestX, height + 0.05 + radius * 0.12, crestZ);
  d.lamps.push(painted(core, 0xffc13d));

  // Poza de lava al pie de la rampa.
  d.lamps.push(lavaPool(radius * 0.55, endX, 0.03, endZ));
  d.glows.push({ x: crestX, y: height + 0.4, z: crestZ, size: radius * 2.2, color: 0xff7a1a, opacity: 0.7, ground: false });
  d.glows.push({ x: (crestX + endX) / 2, y: height * 0.5 + 0.3, z: (crestZ + endZ) / 2, size: radius * 1.5, color: 0xff6a1a, opacity: 0.45, ground: false });
  d.glows.push({ x: endX, y: 0.03, z: endZ, size: radius * 3.6, color: 0xff6a1a, opacity: 0.8, ground: true });

  d.shallows.push(flatten(new CircleGeometry(radius * 1.6, 22), x, -0.06, z));
  d.surf.push(flatten(new RingGeometry(radius * 1.14, radius * 1.21, 22), x, -0.05, z));
  return [crestX, crestZ];
};

/** Humo del cráter: bocanadas que suben, crecen, se enfrían de naranja a gris y se desvanecen empujadas hacia el este. */
const smokePlume = (
  props: Prop[],
  disposables: { dispose: () => void }[],
  x: number,
  z: number,
  top: number,
  scale: number
): void => {
  // Cada bocanada es un sprite con un círculo difuso: una esfera de pocos polígonos se veía como un hexágono oscuro.
  const soft = document.createElement('canvas');
  soft.width = 64;
  soft.height = 64;
  const paint = soft.getContext('2d');
  if (paint) {
    const radial = paint.createRadialGradient(32, 32, 0, 32, 32, 32);
    radial.addColorStop(0, 'rgba(255,255,255,0.9)');
    radial.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    radial.addColorStop(1, 'rgba(255,255,255,0)');
    paint.fillStyle = radial;
    paint.fillRect(0, 0, 64, 64);
  }
  const puffTexture = new CanvasTexture(soft);
  puffTexture.colorSpace = SRGBColorSpace;
  disposables.push(puffTexture);
  const group = new Group();
  const warm = new Color(0x9a4a28);
  const cool = new Color(0x4a4452);
  type Puff = { sprite: Sprite; material: SpriteMaterial; phase: number; life: number; sway: number };
  const puffs: Puff[] = [];
  for (let i = 0; i < 8; i += 1) {
    const material = new SpriteMaterial({ map: puffTexture, color: cool, transparent: true, opacity: 0, depthWrite: false });
    disposables.push(material);
    const sprite = new Sprite(material);
    group.add(sprite);
    puffs.push({ sprite, material, phase: i / 8, life: 7 + (i % 3), sway: i * 1.7 });
  }
  const place = (now: number): void => {
    for (const puff of puffs) {
      const t = (now / (puff.life * 1000) + puff.phase) % 1;
      puff.sprite.position.set(
        x + t * scale * 1.1 + Math.sin(t * 5 + puff.sway) * scale * 0.12,
        top + 0.3 + t * scale * 2.4,
        z + Math.cos(t * 4 + puff.sway) * scale * 0.12
      );
      const size = scale * (0.35 + t * 1.3);
      puff.sprite.scale.set(size, size, 1);
      puff.material.color.copy(warm).lerp(cool, Math.min(1, t * 2.2));
      puff.material.opacity = 0.6 * (1 - t) * Math.min(1, t * 8);
    }
  };
  place(0);
  props.push({ object: group, update: place });
};

/**
 * Volcán de cono: faldas de basalto en tres tramos con una misma pendiente, cráter con un lago de lava y una
 * fuente encendida, ríos que bajan por varias laderas hasta pozas al pie y humo. A diferencia de las masas del
 * norte (una sola rampa), este se ve igual de bien desde cualquier lado. Devuelve la boca: [x, z, altura].
 */
const coneVolcano = (
  d: Draw,
  props: Prop[],
  disposables: { dispose: () => void }[],
  x: number,
  z: number,
  radius: number,
  height: number
): [number, number, number] => {
  const sides = 9;
  const apothem = Math.cos(Math.PI / sides);
  const base = -0.4;
  const span = height - base;
  const rim = radius * 0.24;
  const radiusAt = (y: number): number => radius + (rim - radius) * ((y - base) / span);
  const [dark, mid, light] = d.tones;
  const tiers: [number, number, number][] = [
    [base, base + span * 0.4, dark],
    [base + span * 0.4, base + span * 0.74, mid],
    [base + span * 0.74, height, light],
  ];
  for (const [low, high, hex] of tiers) {
    const tier = new CylinderGeometry(radiusAt(high), radiusAt(low), high - low, sides);
    tier.translate(x, (low + high) / 2, z);
    d.land.push(painted(tier, hex));
  }

  // Borde del cráter, lago de lava y la fuente que sube del centro.
  const lip = new TorusGeometry(rim * 0.98, radius * 0.05, 5, sides);
  lip.rotateX(Math.PI / 2);
  lip.translate(x, height + 0.02, z);
  d.land.push(painted(lip, light));
  d.lamps.push(lavaPool(rim * 0.92, x, height + 0.04, z));
  const flame = new ConeGeometry(rim * 0.55, rim * 1.1, 6);
  flame.translate(x, height + 0.05 + rim * 0.55, z);
  d.lamps.push(painted(flame, 0xff7a1a));
  const fountain = new ConeGeometry(rim * 0.3, rim * 1.7, 6);
  fountain.translate(x, height + 0.05 + rim * 0.85, z);
  d.lamps.push(painted(fountain, 0xffd04a));

  // Cuatro ríos de lava, cada uno sobre el centro de una faceta (así el río queda plano sobre la ladera).
  const crest = rim * apothem;
  const foot = radiusAt(0) * apothem;
  const run = foot - crest;
  const theta = Math.atan2(height, run);
  const length = Math.hypot(run, height);
  const lift = 0.05;
  for (const facet of [8, 1, 3, 6]) {
    const flow = ((facet + 0.5) * Math.PI * 2) / sides;
    const flowX = Math.sin(flow);
    const flowZ = Math.cos(flow);
    const ribbon = lavaRibbon(radius * 0.34, length, d.rng() * 6);
    ribbon.rotateX(theta);
    ribbon.rotateY(flow);
    const middle = (crest + foot) / 2;
    ribbon.translate(
      x + flowX * (middle + Math.sin(theta) * lift),
      height / 2 + Math.cos(theta) * lift,
      z + flowZ * (middle + Math.sin(theta) * lift)
    );
    d.lamps.push(ribbon);
    const poolX = x + flowX * (foot + radius * 0.1);
    const poolZ = z + flowZ * (foot + radius * 0.1);
    d.lamps.push(lavaPool(radius * 0.17, poolX, 0.03, poolZ));
    d.glows.push({ x: poolX, y: 0.03, z: poolZ, size: radius * 1.5, color: 0xff6a1a, opacity: 0.65, ground: true });
  }

  // Rocas caídas al pie, entre los ríos, y el agua clara con su borde luminoso alrededor.
  for (let i = 0; i < 9; i += 1) {
    if (i % 3 === 2) continue;
    const angle = ((i + d.rng() * 0.3) * Math.PI * 2) / sides;
    const out = radius * (1.02 + d.rng() * 0.12);
    rock(d, x + Math.sin(angle) * out, -0.1, z + Math.cos(angle) * out, radius * (0.08 + d.rng() * 0.07), d.rng() > 0.5 ? dark : mid);
  }
  d.shallows.push(flatten(new CircleGeometry(radius * 1.75, 24), x, -0.06, z));
  d.surf.push(flatten(new RingGeometry(radius * 1.28, radius * 1.35, 24), x, -0.05, z));
  d.glows.push({ x, y: height + 0.5, z, size: radius * 2.6, color: 0xff7a1a, opacity: 0.75, ground: false });
  d.glows.push({ x, y: height * 0.45, z, size: radius * 2.2, color: 0xff6a1a, opacity: 0.25, ground: false });
  smokePlume(props, disposables, x, z, height + rim, radius);
  return [x, z, height];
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
  d.glows.push({ x, y: 1, z, size: 1.9, color: 0xff8a2a, opacity: 0.7, ground: false });
  d.glows.push({ x, y: 0.03, z, size: 3.2, color: 0xff8a2a, opacity: 0.4, ground: true });
  d.surf.push(flatten(new RingGeometry(0.8, 0.9, 12), x, -0.05, z));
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
  d.glows.push({ x, y: 0.03, z, size: 1.8, color: 0x7fe0ff, opacity: 0.55, ground: true });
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
  d.glows.push({ x, y: height + radius * 0.2, z, size: radius * 2.2, color: 0xff7a1a, opacity: 0.7, ground: false });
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
 * (x hacia el este, z hacia el sur; fuera de 0..12 es agua alrededor) y se adaptan al tamaño real de los dos tableros
 * juntos, cada eje con el suyo: dentro se estiran con él y fuera se alejan del borde más cuanto más grande sea el mar.
 */
const lavaWorld = (d: Draw, input: LandscapeInput, props: Prop[], disposables: { dispose: () => void }[]): void => {
  const { width, depth } = input;
  const corner = (input.half + 2.1) * Math.SQRT2;
  const spreadX = Math.max(1, width / 12);
  const spreadZ = Math.max(1, depth / 12);
  const spread = Math.max(spreadX, spreadZ);
  const grow = Math.min(spread, 1.8);
  const axis = (v: number, extent: number, stretch: number): number =>
    v < 0 ? v * stretch : v > 12 ? extent + (v - 12) * stretch : (v * extent) / 12;
  const at = (rx: number, rz: number): [number, number] => [axis(rx, width, spreadX), axis(rz, depth, spreadZ)];

  // Dos masas de roca con su río de lava al norte; al sureste, un volcán de cono con ríos por todas sus laderas; al
  // suroeste, la isla con ruinas.
  const emitters: [number, number, number][] = [];
  const masses: [number, number, number, number, number][] = [
    [-5, -5.2, 3.3, 3.7, 0],
    [17, -5.2, 3.4, 4, 0],
  ];
  for (const [rx, rz, radius, height, flow] of masses) {
    const [x, z] = at(rx, rz);
    const [crestX, crestZ] = lavaCliff(d, x, z, radius * grow, height * grow, flow);
    emitters.push([crestX, crestZ, height * grow]);
  }
  const [coneX, coneZ] = at(16.8, 10.6);
  emitters.push(coneVolcano(d, props, disposables, coneX, coneZ, 2 * grow, 3.7 * grow));

  // Ruinas: columnas al norte y al oeste, arcos al nordeste, columnas sueltas y un arco al este.
  const [northX, northZ] = at(1, -4.4);
  colonnade(d, northX, northZ, 0.08, 4, grow);
  const [westX, westZ] = at(-5.6, 3.6);
  colonnade(d, westX, westZ, Math.PI / 2 + 0.1, 4, grow);
  const arches: [number, number, number][] = [
    [7.6, -4.5, 0.05],
    [10.2, -3.6, -0.35],
  ];
  for (const [rx, rz, yaw] of arches) {
    const [x, z] = at(rx, rz);
    arch(d, x, z, yaw, grow * 0.85);
  }
  const [stripX, stripZ] = at(-3.2, 9.6);
  colonnade(d, stripX, stripZ, 1.25, 3, grow * 0.8);
  const [eastArchX, eastArchZ] = at(15.6, 14.8);
  arch(d, eastArchX, eastArchZ, 0.5, grow * 0.7);
  rock(d, eastArchX + 1.4, -0.1, eastArchZ + 0.5, 0.5, d.tones[2]);

  // Islas con palmeras; la del sur y la del suroeste (con ruinas) llevan montículo de basalto.
  const islands: [number, number, number, number, boolean][] = [
    [5.4, -4.2, 1.3, 3, false],
    [-2.7, 3.4, 1.2, 3, false],
    [14.9, 3.6, 1.5, 3, false],
    [8.6, 15.8, 2, 2, true],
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

  // Las lajas quedan al suroeste y bajas: delante del tablero, de cerca, se veían enormes y tapaban las letras.
  const [shardsX, shardsZ] = at(-2.2, 16.6);
  shards(d, shardsX, shardsZ, grow * 0.7);
  const torches: [number, number][] = [[-3.8, 13.2], [6.6, 14.6]];
  for (const [rx, rz] of torches) {
    const [x, z] = at(rx, rz);
    torchRock(d, x, z);
  }
  const blooms: [number, number][] = [[8.4, -2.4], [14.2, 1], [-1.8, 14], [-2.6, -2]];
  for (const [rx, rz] of blooms) {
    const [x, z] = at(rx, rz);
    bloom(d, x, z);
  }

  // Rocas sueltas de basalto con su borde luminoso.
  for (let i = 0; i < 12; i += 1) {
    const [x, z] = polarOf(input, d.rng() * 360, corner + 1.5 + d.rng() * 5 * spread);
    const radius = 0.25 + d.rng() * 0.3;
    rock(d, x, -0.1, z, radius, d.rng() > 0.5 ? d.tones[1] : d.tones[2]);
    d.surf.push(flatten(new RingGeometry(radius * 1.25, radius * 1.45, 14), x, -0.05, z));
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
  const result: Landscape = { land: [], shallows: [], surf: [], lamps: [], glows: [], props: [], disposables: [] };
  const d: Draw = {
    land: result.land,
    shallows: result.shallows,
    surf: result.surf,
    lamps: result.lamps,
    glows: result.glows,
    tones: theme === 'lava' ? BASALT : SANDSTONE,
    thin: true,
    torches: theme !== 'lava' && theme !== 'graveyard',
    rng: input.rng,
  };
  if (theme === 'lava') lavaWorld(d, input, result.props, result.disposables);
  else if (theme === 'canyon') canyon(d, input);
  else if (theme === 'atoll') atoll(d, input);
  else if (theme === 'graveyard') graveyard(d, input, result.props, result.disposables);
  else archipelago(d, input);
  return result;
};
