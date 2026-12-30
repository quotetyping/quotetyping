import type { Sample } from '../engine/session';

export interface Card {
  speed: string;
  unit: string;
  alt: string;
  accuracy: number;
  accuracyLabel: string;
  details: string[];
  date: string;
  badge: string;
  samples: readonly Sample[];
}

export const WIDTH = 1200;
export const HEIGHT = 630;
const PAD = 72;
const HOST = new URL(import.meta.env.SITE ?? 'https://quotetyping.com').host;

export function fit(text: string, max: number, width: (s: string) => number): string {
  if (width(text) <= max) return text;
  const chars = Array.from(text);
  while (chars.length && width(`${chars.join('').trimEnd()}…`) > max) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

export function placeChips(
  texts: readonly string[],
  max: number,
  width: (s: string) => number,
  pad = 22,
  gap = 14,
): { text: string; x: number; w: number }[] {
  const chips: { text: string; x: number; w: number }[] = [];
  let x = 0;
  for (const full of texts) {
    const room = max - x - 2 * pad;
    const text = fit(full, room, width);
    // Not worth a chip: only a letter or two would be left.
    if (text !== full && room < 90) break;
    const w = width(text) + 2 * pad;
    chips.push({ text, x, w });
    x += w + gap;
  }
  return chips;
}

export function linePoints(
  samples: readonly Sample[],
  box: { x: number; y: number; w: number; h: number },
): [number, number][] {
  if (samples.length < 2) return [];
  const max = Math.max(1, ...samples.map(([, , net]) => net));
  return samples.map(([, , net], i) => [
    box.x + (i / (samples.length - 1)) * box.w,
    box.y + box.h - (net / max) * box.h,
  ]);
}

export function drawCard(canvas: HTMLCanvasElement, card: Card): void {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(`--${name}`).trim();
  const family = css.getPropertyValue('--font-mono').trim() || 'monospace';
  const font = (size: number, weight = 400) => (ctx.font = `${weight} ${size}px ${family}`);
  const width = (s: string) => ctx.measureText(s).width;
  const rect = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };
  const text = (s: string, x: number, y: number, fill: string, align: CanvasTextAlign = 'left') => {
    ctx.fillStyle = fill;
    ctx.textAlign = align;
    ctx.fillText(s, x, y);
  };
  const right = WIDTH - PAD;

  // A six-digit hex color, so that two digits of opacity can follow.
  const main = color('main');

  ctx.fillStyle = color('bg');
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  // Soft light from the corner behind the accuracy ring.
  const glow = ctx.createRadialGradient(WIDTH - 180, 180, 0, WIDTH - 180, 180, 720);
  glow.addColorStop(0, main);
  glow.addColorStop(1, `${main}00`);
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.globalAlpha = 1;

  // Speed over the run, edge to edge, with a dot on every second that had an error.
  const points = linePoints(card.samples, { x: 0, y: 376, w: WIDTH, h: 120 });
  const first = points[0];
  const last = points.at(-1);
  if (first && last) {
    ctx.beginPath();
    ctx.moveTo(...first);
    // Curves through the middles of the segments: smooth, never outside the points.
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i] as [number, number];
      const [nx, ny] = points[i + 1] as [number, number];
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    ctx.lineTo(...last);
    ctx.strokeStyle = main;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    const under = ctx.createLinearGradient(0, 376, 0, HEIGHT);
    under.addColorStop(0, main);
    under.addColorStop(1, `${main}00`);
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = under;
    ctx.fill();
    ctx.globalAlpha = 1;
    points.forEach(([x, y], i) => {
      if (!card.samples[i]?.[1]) return;
      ctx.beginPath();
      ctx.arc(Math.min(WIDTH - 12, Math.max(12, x)), y, 7, 0, 2 * Math.PI);
      ctx.fillStyle = color('err');
      ctx.fill();
      ctx.strokeStyle = color('bg');
      ctx.lineWidth = 3;
      ctx.stroke();
    });
  }

  // Logo (src/components/Logo.astro, 32 x 32 units), name, date.
  const k = 2;
  ctx.save();
  ctx.translate(PAD - 4, 48);
  ctx.scale(k, k);
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(14.5, 14.5, 9.5, 0, 2 * Math.PI);
  ctx.strokeStyle = color('main');
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(19.5, 19.5);
  ctx.lineTo(27, 27);
  ctx.strokeStyle = color('hi');
  ctx.stroke();
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  font(34, 600);
  text('QuoteTyping', PAD + 76, 92, color('hi'));
  font(22);
  text(HOST, PAD + 76, 124, color('sub'));
  font(24);
  text(card.date, right, 92, color('sub'), 'right');

  // Speed.
  font(190, 700);
  const speedWidth = width(card.speed);
  text(card.speed, PAD - 8, 318, main);
  const after = PAD + speedWidth + 16;
  font(48, 600);
  text(card.unit, after, 270, color('hi'));
  font(28);
  text(card.alt, after, 314, color('sub'));
  if (card.badge) {
    font(24, 600);
    const w = width(card.badge) + 36;
    rect(after, 172, w, 44, 22, color('ok'));
    text(card.badge, after + 18, 202, color('bg'));
  }

  // Accuracy ring.
  const radius = 84;
  const cx = right - radius - 8;
  const cy = 232;
  const ring = (share: number, stroke: string) => {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + share * 2 * Math.PI);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  ring(1, color('line'));
  if (card.accuracy > 0) ring(Math.min(1, card.accuracy / 100), color('ok'));
  font(44, 700);
  text(`${card.accuracy}%`, cx, cy + 8, color('hi'), 'center');
  // Long translations must stay inside the ring.
  let size = 20;
  font(size);
  while (size > 12 && width(card.accuracyLabel) > 2 * radius - 34) font(--size);
  text(card.accuracyLabel, cx, cy + 38, color('sub'), 'center');

  // What was typed.
  font(28, 600);
  placeChips(card.details, WIDTH - 2 * PAD, width).forEach((chip, i) => {
    rect(PAD + chip.x, HEIGHT - 100, chip.w, 56, 14, i ? color('key') : main);
    text(chip.text, PAD + chip.x + 22, HEIGHT - 62, i ? color('hi') : color('bg'));
  });
}

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'),
  );

export interface ShareTexts {
  alt: string;
  copied: string;
  failed: string;
}

export async function openShare(
  dialog: HTMLDialogElement,
  card: Card,
  texts: ShareTexts,
  fileName: string,
): Promise<void> {
  const $ = <T extends HTMLElement>(sel: string) => dialog.querySelector(sel) as T;
  const canvas = document.createElement('canvas');
  drawCard(canvas, card);
  const blob = await toBlob(canvas);
  const file = new File([blob], fileName, { type: 'image/png' });
  const url = URL.createObjectURL(blob);

  const img = $<HTMLImageElement>('img');
  img.src = url;
  img.alt = texts.alt;
  const status = $('[data-share="status"]');
  status.textContent = '';

  const link = $<HTMLAnchorElement>('[data-share="download"]');
  link.href = url;
  link.download = fileName;

  const copy = $<HTMLButtonElement>('[data-share="copy"]');
  copy.hidden = typeof ClipboardItem === 'undefined' || !('clipboard' in navigator);
  copy.onclick = () => {
    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(
      () => (status.textContent = texts.copied),
      () => (status.textContent = texts.failed),
    );
  };

  const send = $<HTMLButtonElement>('[data-share="send"]');
  const data = { files: [file] };
  send.hidden = !('canShare' in navigator) || !navigator.canShare(data);
  send.onclick = () => {
    navigator.share(data).catch((e: unknown) => {
      // Closing the system dialog is not an error.
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        status.textContent = texts.failed;
    });
  };

  $<HTMLButtonElement>('[data-share="close"]').onclick = () => dialog.close();
  // A click outside the card closes the dialog.
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  dialog.onclose = () => window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  if (!dialog.open) dialog.showModal();
}
