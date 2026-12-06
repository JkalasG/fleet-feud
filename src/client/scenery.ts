// Alrededores del tablero: océano abierto, islas con palmeras, faro, montañas lejanas, muelle con
// coordenadas, boyas, nubes y gaviotas. Lo estático va en muy pocas geometrías fusionadas; solo se
// mueven nubes, gaviotas, boyas y el brillo del agua (y solo con calidad completa).
import {
  AdditiveBlending,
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
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Texture,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cellLabel } from '../shared/sea.ts';
import { buildLandscape, themeLook, type Glow, type ThemeLook } from './landscapes.ts';
import { painted } from './paint.ts';
import type { SceneTheme } from './seaView.ts';

export type Scenery = {
  group: Group;
  /** Color de la bruma lejana del mapa (la escena lo usa para la niebla y el fondo). */
  haze: number;
  /** Colores del agua del tablero y de la cuadrícula en este mapa. */
  board: ThemeLook['board'];
  /** Luces de este mapa. */
  light: ThemeLook['light'];
  /** Mueve nubes, gaviotas, boyas y el brillo del mar. `now` en milisegundos. */
  update: (now: number) => void;
  dispose: () => void;
};

type Parts = BufferGeometry[];

const WOOD_DARK = 0x7b4a2a;
const WOOD_POST = 0x5f3920;
const WOOD_TOP = 0xd7ad74;
const STONE_LOW = 0x62564f;
const STONE_A = 0x9b8c80;
const STONE_B = 0x8a7b70;
const STONE_TOP = 0xb4a597;
const STONE_CORNER = 0x75675f;
const BOULDER_DARK = 0x4f4249;
const BOULDER_LIGHT = 0x76646a;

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

/** Funciones del oleaje del océano (se insertan en el sombreador del material). */
const OCEAN_HEAD = `
varying vec2 vWorld;
uniform float uTime;
uniform float uGlint;
uniform vec2 uCenter;
float oceanHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float oceanNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(oceanHash(i), oceanHash(i + vec2(1.0, 0.0)), f.x),
    mix(oceanHash(i + vec2(0.0, 1.0)), oceanHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
`;

/** Colorea el océano: manchas de luz grandes que derivan y destellos pequeños que titilan (se apagan con la distancia). */
const OCEAN_SURFACE = `
{
  float swell = oceanNoise(vWorld * 0.16 + vec2(uTime * 0.02, uTime * 0.012)) * 0.6
              + oceanNoise(vWorld * 0.41 - vec2(uTime * 0.03, uTime * 0.018)) * 0.4;
  diffuseColor.rgb *= 0.86 + swell * 0.3;
  vec2 spot = vWorld * 1.7;
  vec2 cell = floor(spot);
  float chance = oceanHash(cell);
  vec2 jitter = vec2(oceanHash(cell + 3.7), oceanHash(cell + 9.1)) - 0.5;
  float away = length(fract(spot) - 0.5 - jitter * 0.6);
  float twinkle = pow(0.5 + 0.5 * sin(uTime * (0.8 + chance * 1.4) + chance * 40.0), 3.0);
  float near = 1.0 - smoothstep(26.0, 60.0, distance(vWorld, uCenter));
  float glint = smoothstep(0.17, 0.0, away) * step(0.78, chance) * twinkle * near;
  diffuseColor.rgb += vec3(0.45, 0.85, 1.0) * glint * uGlint * 1.3;
}
`;

const makeCanvas = (width: number, height: number): CanvasRenderingContext2D | null => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
};

export const createScenery = (size: number, theme: SceneTheme): Scenery => {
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
  const updaters: ((now: number) => void)[] = [];

  const add = (geometry: BufferGeometry, material: Material, y = 0): Mesh => {
    const mesh = new Mesh(track(geometry), material);
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  };

  const solid = track(new MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true }));
  const glowing = track(new MeshBasicMaterial({ color: 0xffffff, vertexColors: true }));
  const translucent = (color: number, opacity: number, map: Texture | null = null): MeshBasicMaterial =>
    track(
      new MeshBasicMaterial({
        color,
        map,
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

  // Brillos: halos de luz que se suman al fondo (fuego, lava, flores). Comparten una textura y un material por color.
  const glowCanvas = makeCanvas(128, 128);
  if (glowCanvas) {
    const radial = glowCanvas.createRadialGradient(64, 64, 0, 64, 64, 64);
    radial.addColorStop(0, 'rgba(255,255,255,1)');
    radial.addColorStop(0.3, 'rgba(255,255,255,0.45)');
    radial.addColorStop(1, 'rgba(255,255,255,0)');
    glowCanvas.fillStyle = radial;
    glowCanvas.fillRect(0, 0, 128, 128);
  }
  const glowTexture = track(new CanvasTexture(glowCanvas?.canvas ?? document.createElement('canvas')));
  glowTexture.colorSpace = SRGBColorSpace;
  const spriteGlows = new Map<string, SpriteMaterial>();
  const flatGlows = new Map<string, MeshBasicMaterial>();
  const addGlow = (glow: Glow): Object3D => {
    const key = `${glow.color}:${glow.opacity}`;
    if (glow.ground) {
      // Disco plano sobre el agua (pozas de lava, bases de antorchas): no se corta contra la superficie.
      let flat = flatGlows.get(key);
      if (!flat) {
        flat = track(
          new MeshBasicMaterial({
            map: glowTexture,
            color: glow.color,
            transparent: true,
            opacity: glow.opacity,
            depthWrite: false,
            blending: AdditiveBlending,
          })
        );
        flatGlows.set(key, flat);
      }
      const disc = new Mesh(track(flatten(new PlaneGeometry(glow.size, glow.size), 0, 0, 0)), flat);
      // Un poco por encima de la poza o la base que ilumina: a la misma altura se peleaban por pintarse y salían manchas.
      disc.position.set(glow.x, glow.y + 0.03, glow.z);
      group.add(disc);
      return disc;
    }
    let material = spriteGlows.get(key);
    if (!material) {
      material = track(
        new SpriteMaterial({
          map: glowTexture,
          color: glow.color,
          transparent: true,
          opacity: glow.opacity,
          depthWrite: false,
          blending: AdditiveBlending,
        })
      );
      spriteGlows.set(key, material);
    }
    const sprite = new Sprite(material);
    // Se sube lo justo para que su mitad inferior no quede bajo el agua (el agua la recortaría con una línea recta).
    sprite.position.set(glow.x, Math.max(glow.y, glow.size / 2 + 0.02), glow.z);
    sprite.scale.set(glow.size, glow.size, 1);
    group.add(sprite);
    return sprite;
  };

  // ---- Océano: degradado radial (turquesa junto al tablero, azul profundo lejos) y brillo que se desplaza ----
  const oceanSize = 260 + size * 8;
  const look = themeLook(theme, half, oceanSize / 2);
  const gradient = makeCanvas(512, 512);
  if (gradient) {
    const radial = gradient.createRadialGradient(256, 256, 0, 256, 256, 256);
    const stops = look.stops;
    for (const [distance, color] of stops) radial.addColorStop(Math.min(1, distance / (oceanSize / 2)), color);
    gradient.fillStyle = radial;
    gradient.fillRect(0, 0, 512, 512);
  }
  const oceanTexture = track(new CanvasTexture(gradient?.canvas ?? document.createElement('canvas')));
  oceanTexture.colorSpace = SRGBColorSpace;
  const oceanPlane = new PlaneGeometry(oceanSize, oceanSize);
  flatten(oceanPlane, centerX, 0, centerZ);

  // El oleaje y los destellos se calculan en el propio material del océano, por píxel y sin texturas repetidas: manchas
  // suaves de luz que derivan despacio y puntos que titilan. Antes eran rayas en un patrón que se repetía y se movía en
  // diagonal, y se veía como papel pintado.
  const oceanTime = { value: 0 };
  const oceanMaterial = track(new MeshBasicMaterial({ map: oceanTexture, dithering: true }));
  oceanMaterial.onBeforeCompile = (shader) => {
    shader.uniforms['uTime'] = oceanTime;
    shader.uniforms['uGlint'] = { value: look.sparkle };
    shader.uniforms['uCenter'] = { value: new Vector2(centerX, centerZ) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${OCEAN_HEAD}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${OCEAN_SURFACE}`);
  };
  add(oceanPlane, oceanMaterial, -0.1);

  // ---- Halo de espuma blanca alrededor del muelle (el marco de piedra no lo lleva: el agua queda uniforme) ----
  const stone = look.frame === 'stone';
  const frame = stone ? 1 : 0.5;
  const pad = frame + 1.2;
  if (!stone) {
    const [haloRed, haloGreen, haloBlue] = look.halo;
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
          image.data[at] = haloRed;
          image.data[at + 1] = haloGreen;
          image.data[at + 2] = haloBlue;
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
  }

  // ---- Marco del tablero: muelle de madera con faroles, o bloques de piedra con antorchas ----
  const frameParts: Parts = [];
  const lamps: Parts = [];
  const box = (w: number, h: number, depth: number, x: number, y: number, z: number, hex: number): void => {
    const geometry = new BoxGeometry(w, h, depth);
    geometry.translate(x, y, z);
    frameParts.push(painted(geometry, hex));
  };
  const corner = frame * 0.5;
  const corners: [number, number][] = [
    [-corner, -corner],
    [size + corner, -corner],
    [-corner, size + corner],
    [size + corner, size + corner],
  ];
  if (stone) {
    // Sin marco continuo: bloques de piedra solo en las esquinas (las dos primeras y las dos últimas casillas de cada
    // lado, con su letra o número grabado), un pedestal con brasero en cada esquina y rocas amontonadas por fuera.
    // El resto de coordenadas flota sobre el agua. Cada bloque va en tres capas, algo girado y desnivelado.
    // Cada bloque tiene un borde de luz turquesa donde toca el agua.
    const foamParts: Parts = [];
    const stack = (alongX: boolean, x: number, z: number): void => {
      foamParts.push(flatten(new PlaneGeometry(alongX ? 1.12 : frame + 0.12, alongX ? frame + 0.12 : 1.12), x, 0.012, z));
      const yaw = (rng() - 0.5) * 0.1;
      const shift = (rng() - 0.5) * 0.06;
      // Algunos bloques quedan algo más bajos; ninguno pasa de 0,42 de alto, donde se apoya la letra grabada.
      const middle = 0.26 - rng() * 0.05;
      const layer = (length: number, height: number, thickness: number, y: number, hex: number): void => {
        const geometry = alongX ? new BoxGeometry(length, height, thickness) : new BoxGeometry(thickness, height, length);
        geometry.rotateY(yaw);
        geometry.translate(x + (alongX ? 0 : shift), y, z + (alongX ? shift : 0));
        frameParts.push(painted(geometry, hex));
      };
      layer(0.98, 0.22, frame * 0.98, 0, STONE_LOW);
      layer(0.9, middle, frame * 0.9, 0.11 + middle / 2, rng() > 0.5 ? STONE_A : STONE_B);
      layer(0.8, 0.05, frame * 0.78, 0.11 + middle + 0.025, STONE_TOP);
    };
    const edgeCells = [...new Set([0, 1, size - 2, size - 1])].filter((i) => i >= 0 && i < size);
    for (const i of edgeCells) {
      stack(true, i + 0.5, -frame / 2);
      stack(true, i + 0.5, size + frame / 2);
      stack(false, -frame / 2, i + 0.5);
      stack(false, size + frame / 2, i + 0.5);
    }
    // En cada esquina, un pedestal más alto con un brasero de troncos cruzados.
    for (const [cx, cz] of corners) {
      foamParts.push(flatten(new PlaneGeometry(frame + 0.14, frame + 0.14), cx, 0.012, cz));
      box(frame * 0.98, 0.3, frame * 0.98, cx, 0.04, cz, STONE_LOW);
      box(frame * 0.88, 0.3, frame * 0.88, cx, 0.34, cz, STONE_CORNER);
      box(frame * 0.76, 0.05, frame * 0.76, cx, 0.515, cz, STONE_TOP);
      for (const yaw of [Math.PI / 4, -Math.PI / 4]) {
        const log = new BoxGeometry(0.58, 0.1, 0.12);
        log.rotateY(yaw);
        log.translate(cx, 0.6, cz);
        frameParts.push(painted(log, 0x4a2f1f));
      }
    }
    const foamMerged = mergeGeometries(foamParts);
    if (foamMerged) add(foamMerged, translucent(0x7ff6ff, 0.6));
    // Rocas amontonadas junto a cada esquina, por fuera del tablero.
    const rubble = (x: number, z: number, radius: number): void => {
      const rock = new DodecahedronGeometry(radius, 0);
      rock.scale(1 + rng() * 0.3, 0.62 + rng() * 0.2, 1 + rng() * 0.3);
      rock.rotateY(rng() * 6);
      rock.translate(x, radius * 0.3, z);
      frameParts.push(painted(rock, rng() > 0.5 ? BOULDER_DARK : BOULDER_LIGHT));
    };
    for (const [cx, cz] of corners) {
      const outX = cx < 0 ? -1 : 1;
      const outZ = cz < 0 ? -1 : 1;
      // Las esquinas del sur quedan delante de la cámara: allí las rocas van a los lados (hacia fuera del tablero) y
      // no delante, porque de cerca se veían enormes y tapaban las letras.
      const front = cz > 0;
      const reach = front ? 0.12 : 1;
      rubble(cx + outX * (0.95 + rng() * 0.3), cz + outZ * (0.15 + rng() * 0.3) * reach, 0.52 + rng() * 0.18);
      rubble(
        cx + outX * (front ? 1.7 + rng() * 0.4 : 0.1 + rng() * 0.4),
        cz + outZ * (front ? 0.3 + rng() * 0.4 : 1.05 + rng() * 0.35),
        0.42 + rng() * 0.14
      );
      rubble(cx + outX * (1.5 + rng() * 0.5), cz + outZ * (1.2 + rng() * 0.5) * reach, 0.3 + rng() * 0.12);
      for (let i = 0; i < 4; i += 1) {
        rubble(cx + outX * (0.4 + rng() * 1.7), cz + outZ * (0.4 + rng() * 1.7) * reach, 0.08 + rng() * 0.1);
      }
    }
  } else {
    for (const side of [-1, 1]) {
      const z = side < 0 ? -frame / 2 : size + frame / 2;
      box(size + frame * 2, 0.22, frame, centerX, 0, z, WOOD_DARK);
      box(size + frame * 2, 0.03, frame * 0.84, centerX, 0.125, z, WOOD_TOP);
      const x = side < 0 ? -frame / 2 : size + frame / 2;
      box(frame, 0.22, size, x, 0, centerZ, WOOD_DARK);
      box(frame * 0.84, 0.03, size, x, 0.125, centerZ, WOOD_TOP);
    }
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
  }
  const frameMerged = mergeGeometries(frameParts);
  if (frameMerged) add(frameMerged, solid);

  // Las llamas de los braseros parpadean (cada una es una malla aparte para poder animarla).
  if (stone) {
    const outerGeometry = track(new ConeGeometry(0.17, 0.52, 7));
    outerGeometry.translate(0, 0.26, 0);
    const innerGeometry = track(new ConeGeometry(0.09, 0.33, 6));
    innerGeometry.translate(0, 0.165, 0);
    const outerMaterial = track(new MeshBasicMaterial({ color: 0xff7a1a }));
    const innerMaterial = track(new MeshBasicMaterial({ color: 0xffd54a }));
    corners.forEach(([cx, cz], index) => {
      const outer = new Mesh(outerGeometry, outerMaterial);
      const inner = new Mesh(innerGeometry, innerMaterial);
      outer.position.set(cx, 0.6, cz);
      inner.position.set(cx, 0.6, cz);
      group.add(outer, inner);
      const halo = addGlow({ x: cx, y: 1.1, z: cz, size: 2.2, color: 0xff8a2a, opacity: 0.85, ground: false });
      addGlow({ x: cx, y: 0.03, z: cz, size: 4, color: 0xff8a2a, opacity: 0.45, ground: true });
      updaters.push((now) => {
        const flicker = 1 + Math.sin(now / 95 + index * 1.9) * 0.16 + Math.sin(now / 53 + index) * 0.08;
        const narrow = 1 - (flicker - 1) * 0.4;
        outer.scale.set(narrow, flicker, narrow);
        inner.scale.set(narrow, flicker * 1.1, narrow);
        const pulse = 2.2 * (0.94 + (flicker - 1) * 0.6);
        halo.scale.set(pulse, pulse, 1);
      });
    });

    // El borde del tablero es solo la última línea de la cuadrícula, un poco más clara; el agua oscura de
    // alrededor y las coordenadas flotando fuera hacen el resto (no hay muro).
    const line = 0.07;
    const edgeLine: Parts = [];
    edgeLine.push(flatten(new PlaneGeometry(size, line), centerX, 0, line / 2));
    edgeLine.push(flatten(new PlaneGeometry(size, line), centerX, 0, size - line / 2));
    edgeLine.push(flatten(new PlaneGeometry(line, size), line / 2, 0, centerZ));
    edgeLine.push(flatten(new PlaneGeometry(line, size), size - line / 2, 0, centerZ));
    const edgeLineMerged = mergeGeometries(edgeLine);
    if (edgeLineMerged) add(edgeLineMerged, translucent(0xa8fff2, 0.8), 0.045);
  }

  // Letras (columnas) y números (filas): en el muelle de madera van pintadas; en el mapa de piedra van grabadas en
  // los bloques de las esquinas y el resto flota en cian sobre el agua. Cada estilo tiene su atlas de texto.
  const labels: string[] = [];
  for (let i = 0; i < size; i += 1) labels.push(cellLabel({ x: i, y: 0 }).replace(/\d+/u, ''));
  for (let i = 0; i < size; i += 1) labels.push(String(i + 1));
  const columns = 8;
  const rows = Math.ceil(labels.length / columns);
  const cell = 96;
  const makeAtlas = (fill: string, shadow: string, blur: number, offsetY: number, passes: number): Texture => {
    const atlas = makeCanvas(columns * cell, rows * cell);
    if (atlas) {
      atlas.font = `bold ${Math.round(cell * 0.62)}px Georgia, 'Times New Roman', serif`;
      atlas.textAlign = 'center';
      atlas.textBaseline = 'middle';
      atlas.fillStyle = fill;
      atlas.shadowColor = shadow;
      atlas.shadowBlur = blur;
      atlas.shadowOffsetY = offsetY;
      for (let pass = 0; pass < passes; pass += 1) {
        labels.forEach((text, index) => {
          atlas.fillText(text, (index % columns) * cell + cell / 2, Math.floor(index / columns) * cell + cell * 0.53);
        });
      }
    }
    const texture = track(new CanvasTexture(atlas?.canvas ?? document.createElement('canvas')));
    texture.colorSpace = SRGBColorSpace;
    return texture;
  };
  // Con piedra, las letras de los bloques van grabadas (una sombra las separa de la piedra) y las demás brillan.
  const blockTexture = stone
    ? makeAtlas('#d2fff8', 'rgba(6, 28, 38, 0.8)', 4, 3, 1)
    : makeAtlas('#3b2412', 'rgba(0, 0, 0, 0)', 0, 0, 1);
  const floatTexture = stone ? makeAtlas('#b8fff6', 'rgba(70, 235, 255, 0.95)', 12, 0, 2) : null;
  const onBlocks = new Set(stone ? [0, 1, size - 2, size - 1] : Array.from({ length: size }, (_, i) => i));
  const blockQuads: Parts = [];
  const floatQuads: Parts = [];
  const label = (index: number, x: number, z: number, onBlock: boolean): void => {
    const quad = new PlaneGeometry(onBlock ? (stone ? 0.62 : 0.34) : 0.58, onBlock ? (stone ? 0.62 : 0.34) : 0.58);
    const uv = quad.getAttribute('uv');
    const column = index % columns;
    const row = Math.floor(index / columns);
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, (column + uv.getX(i)) / columns, 1 - (row + 1) / rows + uv.getY(i) / rows);
    }
    flatten(quad, x, onBlock ? (stone ? 0.43 : 0.145) : 0.05, z);
    (onBlock ? blockQuads : floatQuads).push(quad);
  };
  for (let i = 0; i < size; i += 1) {
    const onBlock = onBlocks.has(i);
    label(i, i + 0.5, -frame / 2, onBlock);
    label(i, i + 0.5, size + frame / 2, onBlock);
    label(size + i, -frame / 2, i + 0.5, onBlock);
    label(size + i, size + frame / 2, i + 0.5, onBlock);
  }
  const mergeAll = (parts: Parts): BufferGeometry | null => (parts.length > 0 ? mergeGeometries(parts) : null);
  const blockMerged = mergeAll(blockQuads);
  if (blockMerged) {
    add(blockMerged, track(new MeshBasicMaterial({ map: blockTexture, transparent: true, depthWrite: false })));
  }
  const floatMerged = mergeAll(floatQuads);
  if (floatMerged && floatTexture) {
    add(
      floatMerged,
      track(new MeshBasicMaterial({ map: floatTexture, transparent: true, depthWrite: false, blending: AdditiveBlending }))
    );
  }

  // ---- Paisaje del mapa elegido: volcanes y ruinas, islas, acantilados, atolón o cementerio de barcos ----
  const landscape = buildLandscape(theme, { size, half, centerX, centerZ, spread, rng });
  for (const item of landscape.disposables) track(item);
  for (const prop of landscape.props) {
    group.add(prop.object);
    if (prop.update) updaters.push(prop.update);
  }
  const landMerged = mergeAll(landscape.land);
  if (landMerged) add(landMerged, solid);
  const lampMerged = mergeAll([...lamps, ...landscape.lamps]);
  if (lampMerged) add(lampMerged, glowing);
  // Las orillas con resplandor suave usan un degradado (opaco hacia la orilla, transparente hacia fuera).
  let shoreTexture: Texture | null = null;
  if (look.softShore) {
    const fade = makeCanvas(128, 128);
    if (fade) {
      const radial = fade.createRadialGradient(64, 64, 0, 64, 64, 64);
      radial.addColorStop(0, 'rgba(255,255,255,0.15)');
      radial.addColorStop(0.55, 'rgba(255,255,255,0.8)');
      radial.addColorStop(0.68, 'rgba(255,255,255,0.7)');
      radial.addColorStop(1, 'rgba(255,255,255,0)');
      fade.fillStyle = radial;
      fade.fillRect(0, 0, 128, 128);
      shoreTexture = track(new CanvasTexture(fade.canvas));
      shoreTexture.colorSpace = SRGBColorSpace;
    }
  }
  const shallowsMerged = mergeAll(landscape.shallows);
  if (shallowsMerged) add(shallowsMerged, translucent(look.shallows[0], look.shallows[1], shoreTexture), 0);
  const surfMerged = mergeAll(landscape.surf);
  if (surfMerged) add(surfMerged, translucent(look.surf[0], look.surf[1]), 0);
  for (const glow of landscape.glows) addGlow(glow);

  // ---- Boyas: con cuerda alrededor del muelle, o dos sueltas junto al marco de piedra ----
  const buoyPoints: [number, number][] = [];
  if (stone) {
    buoyPoints.push([-(frame + 1.6), size * 0.46], [size + frame + 1.4, size * 0.5]);
  } else {
    const buoyGap = frame + 1.6;
    const ringLength = size + buoyGap * 2;
    const perSide = Math.max(3, Math.ceil(ringLength / 2.2));
    const step = ringLength / perSide;
    // En orden de perímetro (norte, este, sur, oeste) para que la cuerda siga el borde.
    for (let i = 0; i < perSide; i += 1) buoyPoints.push([-buoyGap + i * step, -buoyGap]);
    for (let i = 0; i < perSide; i += 1) buoyPoints.push([size + buoyGap, -buoyGap + i * step]);
    for (let i = 0; i < perSide; i += 1) buoyPoints.push([size + buoyGap - i * step, size + buoyGap]);
    for (let i = 0; i < perSide; i += 1) buoyPoints.push([-buoyGap, size + buoyGap - i * step]);
  }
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
  if (!stone) {
    const ropeGeometry = new BufferGeometry();
    const ropePositions: number[] = [];
    for (const [x, z] of buoyPoints) ropePositions.push(x, 0.02, z);
    ropeGeometry.setAttribute('position', new Float32BufferAttribute(ropePositions, 3));
    const rope = new LineLoop(
      track(ropeGeometry),
      track(new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }))
    );
    group.add(rope);
  }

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
  for (let i = 0; i < (look.sky ? 5 : 0); i += 1) {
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
  for (let i = 0; i < (look.sky ? 3 : 0); i += 1) {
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
    for (const run of updaters) run(now);
    const delta = lastTime === 0 ? 16 : Math.min(100, now - lastTime);
    lastTime = now;
    oceanTime.value = now / 1000;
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

  return { group, haze: look.haze, board: look.board, light: look.light, update, dispose };
};
