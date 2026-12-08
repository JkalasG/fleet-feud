// Ilustración de la portada: dos barcos frente a frente con el emoji de su bando en la vela. El cielo, el sol o
// la luna, las nubes y las olas salen de la pregunta, así cada post tiene su propia imagen sin archivos externos.

const SVG_NS = 'http://www.w3.org/2000/svg';

export type PosterInput = { question: string; emojiA: string; emojiB: string };

type Sky = { top: string; bottom: string; orb: string; sea: string; wave: string; night: boolean };

const SKIES: readonly [Sky, ...Sky[]] = [
  { top: '#2b5c9e', bottom: '#ffb36b', orb: '#ffe08a', sea: '#0f4c63', wave: '#2bb3a3', night: false },
  { top: '#1b1440', bottom: '#6b3fa0', orb: '#f4f1ff', sea: '#17224d', wave: '#5a6fd0', night: true },
  { top: '#3aa7e0', bottom: '#c9f0ff', orb: '#fff3a8', sea: '#0b6a8a', wave: '#4fe0cc', night: false },
  { top: '#5b1f4a', bottom: '#ff7a59', orb: '#ffd23f', sea: '#3a1c3f', wave: '#ff9a76', night: false },
  { top: '#04121f', bottom: '#12586a', orb: '#dff6ff', sea: '#082a38', wave: '#2bb3a3', night: true },
  { top: '#7a2016', bottom: '#f2a03d', orb: '#fff0c2', sea: '#4a1a12', wave: '#ff6b35', night: false },
  { top: '#0f5e4f', bottom: '#bdf2c9', orb: '#fffbe0', sea: '#0a4a44', wave: '#7ee8b0', night: false },
  { top: '#33415c', bottom: '#a9bcd0', orb: '#f1f5f9', sea: '#25344d', wave: '#8fb4d4', night: false },
];

/** Números repetibles a partir de un texto (FNV-1a y un generador congruencial). */
const seeded = (text: string): (() => number) => {
  let state = 2166136261;
  for (const char of text) state = Math.imul(state ^ (char.codePointAt(0) ?? 0), 16777619) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const shape = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>,
  ...children: (Node | string)[]
): SVGElementTagNameMap[K] => {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  node.append(...children);
  return node;
};

const waves = (y: number, offset: number, color: string, opacity: number): SVGPathElement => {
  let path = `M ${-60 + offset} ${y}`;
  for (let i = 0; i < 12; i += 1) path += ' q 15 -9 30 0 t 30 0';
  return shape('path', { d: `${path} V 200 H -60 Z`, fill: color, opacity });
};

/** Barco centrado en x=0, con la proa hacia la derecha. */
const ship = (emoji: string, flag: string, x: number, facing: 1 | -1): SVGGElement =>
  shape(
    'g',
    { transform: `translate(${x} 0)` },
    shape(
      'g',
      { transform: `scale(${facing} 1)` },
      shape('rect', { x: -2.5, y: 24, width: 5, height: 118, rx: 2, fill: '#4a2f1d' }),
      shape('path', { d: 'M 2 24 L 30 31 L 2 39 Z', fill: flag }),
      shape('path', { d: 'M -46 44 Q 0 36 46 44 Q 58 78 46 112 Q 0 122 -46 112 Q -34 78 -46 44 Z', fill: '#f7f1e3' }),
      shape('path', { d: 'M -46 112 Q 0 122 46 112', fill: 'none', stroke: flag, 'stroke-width': 6 }),
      shape('path', { d: 'M -64 132 H 76 L 52 164 H -48 Z', fill: '#7a4a28' }),
      shape('path', { d: 'M -62 139 H 71', stroke: flag, 'stroke-width': 6 })
    ),
    // El emoji va fuera del grupo reflejado para que no salga al revés.
    shape('text', { x: 0, y: 80, 'font-size': 46, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: '#06171f' }, emoji)
  );

export const posterArt = ({ question, emojiA, emojiB }: PosterInput): SVGSVGElement => {
  const random = seeded(question);
  const skyIndex = Math.floor(random() * SKIES.length);
  const sky = SKIES[skyIndex] ?? SKIES[0];
  const gradient = `poster-sky-${skyIndex}`;

  const decor: SVGElement[] = [];
  if (sky.night) {
    for (let i = 0; i < 28; i += 1) {
      decor.push(shape('circle', { cx: random() * 420, cy: random() * 110, r: 0.6 + random() * 1.4, fill: '#ffffff', opacity: 0.4 + random() * 0.6 }));
    }
  } else {
    for (let i = 0; i < 3; i += 1) {
      const cx = 30 + i * 140 + random() * 70;
      const cy = 18 + random() * 38;
      const cloud = shape('g', { fill: '#ffffff', opacity: 0.55 });
      cloud.append(
        shape('ellipse', { cx, cy, rx: 30, ry: 10 }),
        shape('ellipse', { cx: cx - 10, cy: cy - 7, rx: 14, ry: 10 }),
        shape('ellipse', { cx: cx + 9, cy: cy - 6, rx: 12, ry: 9 })
      );
      decor.push(cloud);
    }
  }

  return shape(
    'svg',
    { viewBox: '0 0 420 190', class: 'poster', 'aria-hidden': 'true', focusable: 'false' },
    shape(
      'defs',
      {},
      shape(
        'linearGradient',
        { id: gradient, x1: 0, y1: 0, x2: 0, y2: 1 },
        shape('stop', { offset: '0%', 'stop-color': sky.top }),
        shape('stop', { offset: '80%', 'stop-color': sky.bottom })
      )
    ),
    shape('rect', { x: 0, y: 0, width: 420, height: 190, fill: `url(#${gradient})` }),
    shape('circle', { cx: 160 + random() * 100, cy: 30 + random() * 26, r: 17 + random() * 9, fill: sky.orb }),
    ...decor,
    waves(146, random() * 60, sky.wave, 0.55),
    ship(emojiA, '#ff6b57', 92, 1),
    ship(emojiB, '#5cc8ff', 328, -1),
    waves(161, random() * 60, sky.sea, 1),
    waves(176, random() * 60, sky.wave, 0.35),
    shape('circle', { cx: 210, cy: 102, r: 25, fill: '#ffd23f', stroke: '#06171f', 'stroke-width': 3 }),
    shape('text', { x: 210, y: 103, 'font-size': 22, 'font-weight': 900, 'font-style': 'italic', 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: '#06171f' }, 'VS')
  );
};
