// Renders the customer-facing design image: satellite tiles with the traced
// zones and equipment drawn on top. We draw it ourselves (instead of
// screenshotting the live map) so the output is the same size and framing
// every time, regardless of what the phone screen was showing.

import type { LatLng } from './core/geo';
import type { Area, Pin, QuoteDetail } from './core/model';
import { HEAD_COLORS, HEAD_LABELS, pinKindInfo, ZONES_ONLY_PIN_KINDS } from './core/model';
import { fitView, polygonCentroid, TILE_SIZE, toImage } from './core/mercator';
import { HEAD_TYPES } from './core/settings';
import { IMAGERY_ATTRIBUTION, IMAGERY_MAX_NATIVE_ZOOM, tileUrl } from './imagery';

export const DISCLAIMER = 'Conceptual layout; final placement determined on site.';

export function pinsForDetail(pins: readonly Pin[], detail: QuoteDetail): Pin[] {
  return detail === 'full' ? [...pins] : pins.filter((p) => ZONES_ONLY_PIN_KINDS.includes(p.kind));
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // required so the canvas can be exported
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Load a tile; if the keyed URL fails, try the keyless fallback URL. */
function loadTile(src: string, fallbackSrc: string | null): Promise<HTMLImageElement | null> {
  return loadImage(src).then((img) => (img || !fallbackSrc ? img : loadImage(fallbackSrc)));
}

function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export interface Design {
  areas: readonly Area[];
  pins: readonly Pin[];
  /** Used to frame the image when there is nothing drawn yet. */
  center: LatLng;
}

export async function renderDesignImage(
  p: Design,
  detail: QuoteDetail,
  width = 1200,
  height = 800,
  imageryKey = '',
): Promise<HTMLCanvasElement> {
  const pins = pinsForDetail(p.pins, detail);
  const points: LatLng[] = [...p.areas.flatMap((a) => a.ring), ...pins.map((x) => x.position)];
  const view = fitView(points.length ? points : [p.center], width, height, 21);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3a3a3a';
  ctx.fillRect(0, 0, width, height);

  // --- satellite tiles (upscaled past the imagery's native zoom) ---
  // Tiles come in whole zoom levels; fetch the next level up and scale down,
  // or upscale past the imagery's native maximum.
  const tz = Math.min(Math.ceil(view.zoom), IMAGERY_MAX_NATIVE_ZOOM);
  const scale = 2 ** (view.zoom - tz);
  const tilePx = TILE_SIZE * scale; // on-image size of one tile
  const x0 = Math.floor(view.origin.x / tilePx);
  const x1 = Math.floor((view.origin.x + width) / tilePx);
  const y0 = Math.floor(view.origin.y / tilePx);
  const y1 = Math.floor((view.origin.y + height) / tilePx);
  const jobs: Promise<void>[] = [];
  for (let tx = x0; tx <= x1; tx++) {
    for (let ty = y0; ty <= y1; ty++) {
      jobs.push(
        loadTile(tileUrl(tz, tx, ty, imageryKey), imageryKey ? tileUrl(tz, tx, ty) : null).then((img) => {
          if (img) ctx.drawImage(img, tx * tilePx - view.origin.x, ty * tilePx - view.origin.y, tilePx, tilePx);
        }),
      );
    }
  }
  await Promise.all(jobs);

  // --- zones ---
  ctx.lineJoin = 'round';
  const labels: { x: number; y: number; text: string; color: string }[] = [];
  for (const a of p.areas) {
    const pts = a.ring.map((ll) => toImage(ll, view));
    const color = HEAD_COLORS[a.headType];
    ctx.beginPath();
    pts.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
    ctx.closePath();
    ctx.fillStyle = hexToRgba(color, 0.38);
    ctx.fill();
    ctx.setLineDash(a.surface === 'bed' ? [12, 8] : []);
    ctx.lineWidth = 4;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.setLineDash([]);
    const c = polygonCentroid(pts);
    labels.push({ ...c, color, text: a.zone ? `Zone ${a.zone}` : HEAD_LABELS[a.headType] });
  }

  // Labels after all fills so no polygon covers another's label.
  ctx.font = 'bold 22px -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const l of labels) {
    const w = ctx.measureText(l.text).width + 18;
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    roundRect(ctx, l.x - w / 2, l.y - 16, w, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(l.text, l.x, l.y + 1);
  }

  // --- equipment pins ---
  ctx.font = 'bold 17px -apple-system, "Segoe UI", Roboto, sans-serif';
  for (const pin of pins) {
    const pt = toImage(pin.position, view);
    const info = pinKindInfo(pin.kind);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2);
    ctx.fillStyle = info.color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillText(info.letter, pt.x, pt.y + 1);
  }

  // --- legend (top-left) ---
  const heads = HEAD_TYPES.filter((t) => p.areas.some((a) => a.headType === t));
  const kinds = [...new Set(pins.map((x) => x.kind))];
  const rows: { swatch: (x: number, y: number) => void; text: string }[] = [
    ...heads.map((t) => ({
      text: `${HEAD_LABELS[t]} zone`,
      swatch: (x: number, y: number) => {
        ctx.fillStyle = hexToRgba(HEAD_COLORS[t], 0.6);
        ctx.fillRect(x, y - 9, 18, 18);
        ctx.strokeStyle = HEAD_COLORS[t];
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y - 9, 18, 18);
      },
    })),
    ...kinds.map((k) => {
      const info = pinKindInfo(k);
      return {
        text: info.label,
        swatch: (x: number, y: number) => {
          ctx.beginPath();
          ctx.arc(x + 9, y, 10, 0, Math.PI * 2);
          ctx.fillStyle = info.color;
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 12px -apple-system, "Segoe UI", Roboto, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(info.letter, x + 9, y + 1);
        },
      };
    }),
  ];
  if (rows.length) {
    ctx.font = '17px -apple-system, "Segoe UI", Roboto, sans-serif';
    const lw = Math.max(...rows.map((r) => ctx.measureText(r.text).width)) + 60;
    const lh = rows.length * 28 + 16;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    roundRect(ctx, 14, 14, lw, lh, 10);
    ctx.fill();
    rows.forEach((r, i) => {
      const y = 14 + 22 + i * 28;
      r.swatch(28, y);
      ctx.font = '17px -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1c1c1c';
      ctx.fillText(r.text, 56, y + 1);
    });
  }

  // --- footer: disclaimer + required imagery attribution ---
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, height - 34, width, 34);
  ctx.fillStyle = '#fff';
  ctx.font = '15px -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(DISCLAIMER, 14, height - 16);
  ctx.textAlign = 'right';
  ctx.fillText(IMAGERY_ATTRIBUTION, width - 14, height - 16);

  return canvas;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
