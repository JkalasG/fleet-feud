// Dibujo del barco para el taller: cielo al atardecer, mar con profundidad y reflejo.
import type { ShipLook } from '../shared/ship.ts';
import { SHIP_COLORS } from './seaView.ts';

const shade = (hex: string, amount: number): string => {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number): number =>
    Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * (1 + amount))));
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
};

export const drawShip = (canvas: HTMLCanvasElement, look: ShipLook): void => {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width: w, height: h } = canvas;
  const color = SHIP_COLORS[look.color] ?? '#ffffff';
  const horizon = h * 0.62;

  // Cielo y mar
  const sky = context.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#0b3a4a');
  sky.addColorStop(1, '#f4a259');
  context.fillStyle = sky;
  context.fillRect(0, 0, w, horizon);
  context.fillStyle = 'rgba(255, 236, 179, 0.9)';
  context.beginPath();
  context.arc(w * 0.82, horizon - 10, 16, 0, Math.PI * 2);
  context.fill();
  const sea = context.createLinearGradient(0, horizon, 0, h);
  sea.addColorStop(0, '#1b8a8f');
  sea.addColorStop(1, '#06222c');
  context.fillStyle = sea;
  context.fillRect(0, horizon, w, h - horizon);

  // Olas
  context.strokeStyle = 'rgba(233, 247, 242, 0.25)';
  context.lineWidth = 2;
  for (let row = 0; row < 3; row += 1) {
    const y = horizon + 12 + row * 14;
    context.beginPath();
    for (let x = 0; x <= w; x += 20) context.quadraticCurveTo(x + 5, y - 4, x + 10, y);
    context.stroke();
  }

  const frigate = look.hull === 'frigate';
  const left = w * (frigate ? 0.14 : 0.22);
  const right = w * (frigate ? 0.86 : 0.78);
  const deck = horizon - 4;
  const keel = deck + h * 0.12;

  // Reflejo
  context.fillStyle = 'rgba(0, 0, 0, 0.22)';
  context.beginPath();
  context.ellipse(w / 2, keel + 6, (right - left) / 2, 5, 0, 0, Math.PI * 2);
  context.fill();

  // Casco con curva y franja de cubierta
  const hull = context.createLinearGradient(0, deck, 0, keel);
  hull.addColorStop(0, shade(color, 0.15));
  hull.addColorStop(1, shade(color, -0.45));
  context.fillStyle = hull;
  context.beginPath();
  context.moveTo(left - 6, deck - 6);
  context.lineTo(right + 10, deck - 12);
  context.quadraticCurveTo(right - 8, keel + 2, right - 30, keel);
  context.lineTo(left + 26, keel);
  context.quadraticCurveTo(left + 2, keel - 4, left - 6, deck - 6);
  context.closePath();
  context.fill();
  context.fillStyle = 'rgba(233, 247, 242, 0.85)';
  context.fillRect(left - 2, deck - 6, right - left + 10, 4);

  // Mástiles y velas
  const masts = frigate ? [0.38, 0.62] : [0.5];
  masts.forEach((position, index) => {
    const x = w * position;
    const top = h * (index === 0 && frigate ? 0.1 : 0.14);
    context.fillStyle = '#5a3d2b';
    context.fillRect(x - 2, top, 4, deck - top - 4);
    const sail = context.createLinearGradient(x, top, x + 50, top);
    sail.addColorStop(0, '#fffaf0');
    sail.addColorStop(1, '#e6d9bd');
    context.fillStyle = sail;
    context.beginPath();
    context.moveTo(x + 4, top + 6);
    context.quadraticCurveTo(x + 58, top + 40, x + 4, deck - 14);
    context.closePath();
    context.fill();
    if (look.sail === 'striped') {
      context.save();
      context.clip();
      context.fillStyle = color;
      for (let y = top + 14; y < deck - 14; y += 22) context.fillRect(x, y, 70, 9);
      context.restore();
    }
    // Banderín
    context.fillStyle = look.flag === 'skull' ? '#111111' : color;
    context.beginPath();
    context.moveTo(x + 2, top);
    context.lineTo(x + 28, top + 6);
    context.lineTo(x + 2, top + 12);
    context.closePath();
    context.fill();
    if (look.flag === 'skull') {
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(x + 9, top + 6, 2.5, 0, Math.PI * 2);
      context.fill();
    }
  });
};
