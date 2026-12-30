import type * as maplibregl from 'maplibre-gl';
import { SILHOUETTES } from '../lib/silhouettes.ts';

/**
 * Aircraft artwork, generated at runtime.
 *
 * These are registered as **SDF** images, which is what lets one drawing
 * serve every altitude colour: MapLibre recolours an SDF icon per feature
 * from `icon-color`. SDF icons are also the only ones that can take a halo,
 * which is what keeps a mark legible over a river or a runway.
 *
 * Each is seen from above with the nose up, so `icon-rotate` turns it to its
 * track.
 */

/** The silhouettes' own box, in CSS pixels; `icon-size` scales it. */
const ICON_SIZE = 40;
/** Supersampled so the distance field has sub-pixel accuracy. */
const PIXEL_RATIO = 2;
/**
 * How far the distance field spreads, in buffer pixels.
 *
 * This is the width of the gradient MapLibre antialiases across, and also the
 * headroom a halo can occupy — too small and halos clip, too large and the
 * shape's edge goes soft.
 */
const SPREAD = 7;
/**
 * Where the shape's edge sits in the encoded alpha.
 *
 * Matches the convention MapLibre's SDF shader expects (the same one TinySDF
 * emits for glyphs): the outline lands at alpha ≈ 191, not 128.
 */
const CUTOFF = 0.25;

interface SdfImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * Renders a shape into a signed distance field.
 *
 * Distances are stamped outward from the shape's boundary rather than measured
 * for every pixel against every boundary pixel: only the band within `SPREAD`
 * of the edge has a value that is not simply "fully inside" or "fully
 * outside", so that is the only band worth computing.
 */
function makeSdf(path: string): SdfImage {
  const w = ICON_SIZE * PIXEL_RATIO;
  const h = w;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas is unavailable');

  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  ctx.fillStyle = '#fff';
  ctx.fill(new Path2D(path));

  const pixels = ctx.getImageData(0, 0, w, h).data;
  const inside = new Uint8Array(w * h);
  for (let i = 0; i < inside.length; i++) inside[i] = pixels[i * 4 + 3] > 127 ? 1 : 0;

  // Unsigned distance to the boundary, seeded at Infinity.
  const distance = new Float32Array(w * h).fill(Number.POSITIVE_INFINITY);
  const reach = Math.ceil(SPREAD * PIXEL_RATIO) + 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const index = y * w + x;
      if (!inside[index]) continue;
      // A boundary pixel is one inside the shape touching the outside.
      const edge =
        x === 0 ||
        y === 0 ||
        x === w - 1 ||
        y === h - 1 ||
        !inside[index - 1] ||
        !inside[index + 1] ||
        !inside[index - w] ||
        !inside[index + w];
      if (!edge) continue;

      for (let dy = -reach; dy <= reach; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -reach; dx <= reach; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const d = Math.sqrt(dx * dx + dy * dy);
          const target = ny * w + nx;
          if (d < distance[target]) distance[target] = d;
        }
      }
    }
  }

  const data = new Uint8ClampedArray(w * h * 4);
  const radius = SPREAD * PIXEL_RATIO;
  for (let i = 0; i < inside.length; i++) {
    // Negative inside, positive outside — the sign is what makes it *signed*.
    const signed = (inside[i] ? -1 : 1) * (Number.isFinite(distance[i]) ? distance[i] : radius + 1);
    const alpha = 255 - 255 * (signed / radius + CUTOFF);
    const o = i * 4;
    data[o] = 255;
    data[o + 1] = 255;
    data[o + 2] = 255;
    data[o + 3] = Math.max(0, Math.min(255, alpha));
  }

  return { width: w, height: h, data };
}

/** Named by `Silhouette`, so a feature's own shape picks its image. */
export function addSkyIcons(map: maplibregl.Map): void {
  for (const [name, { path }] of Object.entries(SILHOUETTES)) {
    if (!map.hasImage(name)) map.addImage(name, makeSdf(path), { sdf: true, pixelRatio: PIXEL_RATIO });
  }
}
