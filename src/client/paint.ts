// Utilidades para geometrías de color por vértice (low-poly): todas las piezas fusionables comparten
// los mismos atributos (posición, normal y color) y no llevan UV.
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

/** Geometría sin índice con un único color por vértice, lista para fusionar con otras. */
export const painted = (geometry: BufferGeometry, hex: number): BufferGeometry => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const color = new Color(hex);
  const values: number[] = [];
  const count = flat.getAttribute('position').count;
  for (let i = 0; i < count; i += 1) values.push(color.r, color.g, color.b);
  flat.setAttribute('color', new Float32BufferAttribute(values, 3));
  flat.deleteAttribute('uv');
  return flat;
};
