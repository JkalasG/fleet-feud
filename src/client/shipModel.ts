// Modelo 3D del barco (velero con cañones). Tres geometrías para tres capas con instancing:
//  - hull: casco y banderín, en blanco con sombreado; se tiñe con el color del barco.
//  - fittings: cubierta, cabina, mástil, cañones...; colores fijos (se oscurecen si el barco está hundido).
//  - sails: velas; se tiñen de crema (o se ocultan si el barco está hundido).
// El barco mira hacia +z; mide ~1 casilla de largo y ~1,4 de alto.
import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { painted } from './paint.ts';

export type ShipGeometries = { hull: BufferGeometry; fittings: BufferGeometry; sails: BufferGeometry };

type Station = { z: number; beam: number; deck: number; keel: number };
type Point = { x: number; y: number; shade: number };

// De popa (z negativo) a proa (z positivo): semimanga, altura de cubierta y de quilla.
const STATIONS: Station[] = [
  { z: -0.46, beam: 0.19, deck: 0.31, keel: 0.14 },
  { z: -0.34, beam: 0.235, deck: 0.3, keel: 0.1 },
  { z: -0.12, beam: 0.26, deck: 0.28, keel: 0.08 },
  { z: 0.12, beam: 0.235, deck: 0.285, keel: 0.09 },
  { z: 0.32, beam: 0.15, deck: 0.31, keel: 0.14 },
  { z: 0.46, beam: 0.07, deck: 0.35, keel: 0.23 },
  { z: 0.56, beam: 0, deck: 0.4, keel: 0.34 },
];
const RAIL = 0.05;
const DECK_Y = 0.285;

const shellSection = (station: Station): Point[] => {
  const chine = station.keel + (station.deck - station.keel) * 0.5;
  const top = station.deck + RAIL;
  const inner = station.beam * 0.86;
  return [
    { x: -inner, y: station.deck, shade: 0.8 },
    { x: -inner, y: top, shade: 1 },
    { x: -station.beam, y: top, shade: 1 },
    { x: -station.beam * 0.92, y: chine, shade: 0.85 },
    { x: 0, y: station.keel, shade: 0.5 },
    { x: station.beam * 0.92, y: chine, shade: 0.85 },
    { x: station.beam, y: top, shade: 1 },
    { x: inner, y: top, shade: 1 },
    { x: inner, y: station.deck, shade: 0.8 },
  ];
};

/** Une secciones consecutivas con triángulos planos (aspecto low-poly). */
const loft = (sections: Point[][]): BufferGeometry => {
  const positions: number[] = [];
  const colors: number[] = [];
  const push = (point: Point, z: number): void => {
    positions.push(point.x, point.y, z);
    colors.push(point.shade, point.shade, point.shade);
  };
  for (let i = 0; i < sections.length - 1; i += 1) {
    const near = sections[i];
    const far = sections[i + 1];
    const zNear = STATIONS[i]?.z;
    const zFar = STATIONS[i + 1]?.z;
    if (!near || !far || zNear === undefined || zFar === undefined) continue;
    for (let j = 0; j < near.length - 1; j += 1) {
      const a = near[j];
      const b = near[j + 1];
      const c = far[j + 1];
      const d = far[j];
      if (!a || !b || !c || !d) continue;
      push(a, zNear);
      push(b, zNear);
      push(c, zFar);
      push(a, zNear);
      push(c, zFar);
      push(d, zFar);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
};

/** Espejo de popa: abanico con el contorno exterior del casco. */
const transom = (): BufferGeometry => {
  const first = STATIONS[0];
  const section = first ? shellSection(first) : [];
  const outline = [2, 3, 4, 5, 6].map((index) => section[index]).filter((point): point is Point => Boolean(point));
  const z = first?.z ?? 0;
  const positions: number[] = [];
  const colors: number[] = [];
  const first0 = outline[0];
  for (let i = 1; i < outline.length - 1; i += 1) {
    const b = outline[i];
    const c = outline[i + 1];
    if (!first0 || !b || !c) continue;
    for (const point of [first0, b, c]) {
      positions.push(point.x, point.y, z);
      colors.push(0.82, 0.82, 0.82);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
};

const triangles = (vertices: [number, number, number][], color: number): BufferGeometry => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices.flat(), 3));
  geometry.computeVertexNormals();
  return painted(geometry, color);
};

export const mainSail = (): BufferGeometry => {
  const rows = 6;
  const columns = 4;
  const vertex = (row: number, column: number): [number, number, number] => {
    const u = row / rows;
    const v = column / columns;
    const chord = 0.5 * (1 - u * 0.72);
    return [0.11 * Math.sin(Math.PI * v) * (1 - 0.35 * u), 0.43 + u * 0.92, 0.1 - v * chord];
  };
  const vertices: [number, number, number][] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const a = vertex(row, column);
      const b = vertex(row, column + 1);
      const c = vertex(row + 1, column + 1);
      const d = vertex(row + 1, column);
      vertices.push(a, b, c, a, c, d);
    }
  }
  return triangles(vertices, 0xffffff);
};

const jib = (): BufferGeometry => {
  const top: [number, number, number] = [0, 1.28, 0.16];
  const tip: [number, number, number] = [0, 0.48, 0.84];
  const foot: [number, number, number] = [0, 0.44, 0.22];
  const belly: [number, number, number] = [0.08, 0.7, 0.4];
  return triangles([top, tip, belly, tip, foot, belly, foot, top, belly], 0xffffff);
};

/** `pennant: false` deja el casco sin banderín (el taller dibuja su propia bandera). */
export const buildShipGeometries = ({ pennant: withPennant = true }: { pennant?: boolean } = {}): ShipGeometries => {
  const shell = loft(STATIONS.map(shellSection));
  const pennant = triangles(
    [
      [0, 1.44, 0.12],
      [0, 1.31, 0.12],
      [0, 1.38, -0.22],
    ],
    0xffffff
  );
  // El casco conserva su sombreado propio (oscuro abajo); solo el banderín es liso.
  const hull = mergeGeometries(withPennant ? [shell, transom(), pennant] : [shell, transom()]);

  const deck = loft(
    STATIONS.map((station) => [
      { x: -station.beam * 0.86, y: station.deck + 0.002, shade: 1 },
      { x: station.beam * 0.86, y: station.deck + 0.002, shade: 1 },
    ])
  );
  const parts: BufferGeometry[] = [painted(deck, 0xc99b62)];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): void => {
    const geometry = new BoxGeometry(w, h, d);
    geometry.translate(x, y, z);
    parts.push(painted(geometry, hex));
  };
  // Cabina de popa con tejadillo y ventanas.
  box(0.3, 0.17, 0.24, 0, DECK_Y + 0.085, -0.27, 0xf4efe2);
  box(0.35, 0.03, 0.29, 0, DECK_Y + 0.185, -0.27, 0x6b4426);
  box(0.312, 0.05, 0.05, 0, DECK_Y + 0.105, -0.34, 0x1b3a52);
  box(0.312, 0.05, 0.05, 0, DECK_Y + 0.105, -0.2, 0x1b3a52);
  box(0.2, 0.05, 0.252, 0, DECK_Y + 0.105, -0.27, 0x1b3a52);
  // Mástil, nido de cuervo, botavara y bauprés.
  const cylinder = (
    top: number,
    bottom: number,
    length: number,
    x: number,
    y: number,
    z: number,
    pitch: number,
    roll: number,
    hex: number
  ): void => {
    const geometry = new CylinderGeometry(top, bottom, length, 6);
    geometry.rotateX(pitch);
    geometry.rotateZ(roll);
    geometry.translate(x, y, z);
    parts.push(painted(geometry, hex));
  };
  cylinder(0.018, 0.028, 1.16, 0, DECK_Y + 0.58, 0.12, 0, 0, 0x6b4a2e);
  cylinder(0.07, 0.05, 0.05, 0, 1.2, 0.12, 0, 0, 0x5a3d24);
  cylinder(0.012, 0.012, 0.52, 0, 0.42, -0.14, Math.PI / 2, 0, 0x6b4a2e);
  cylinder(0.014, 0.02, 0.4, 0, 0.41, 0.69, Math.PI / 2 - 0.22, 0, 0x6b4a2e);
  const knob = new SphereGeometry(0.035, 6, 4);
  knob.translate(0, 1.45, 0.12);
  parts.push(painted(knob, 0xf2c14e));
  // Cañones a cada banda.
  for (const side of [-1, 1]) {
    for (const z of [-0.02, 0.2]) {
      cylinder(0.022, 0.032, 0.17, side * 0.2, DECK_Y + 0.04, z, 0, Math.PI / 2, 0x2b2e35);
    }
  }
  const fittings = mergeGeometries(parts);

  const sails = mergeGeometries([mainSail(), jib()]);

  return {
    hull: hull ?? new BoxGeometry(0.4, 0.2, 1),
    fittings: fittings ?? new BoxGeometry(0.1, 0.1, 0.1),
    sails: sails ?? new BoxGeometry(0.02, 0.5, 0.4),
  };
};
