import type * as maplibregl from 'maplibre-gl';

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

/** Marker artwork is drawn at this nominal CSS size; `icon-size` scales it. */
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

interface Box {
  width: number;
  height: number;
}

type Draw = (ctx: CanvasRenderingContext2D, box: Box) => void;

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
function makeSdf(draw: Draw, box: Box = { width: ICON_SIZE, height: ICON_SIZE }): SdfImage {
  const w = Math.round(box.width * PIXEL_RATIO);
  const h = Math.round(box.height * PIXEL_RATIO);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas is unavailable');

  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  ctx.fillStyle = '#fff';
  draw(ctx, box);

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

/** An airliner or business jet: swept wings, tailplane. */
const drawJet: Draw = (ctx, { width: size }) => {
  const u = size / 40;
  ctx.beginPath();
  ctx.roundRect(18.5 * u, 4.5 * u, 3 * u, 30 * u, 1.5 * u);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(20 * u, 14.5 * u);
  ctx.lineTo(35 * u, 23 * u);
  ctx.lineTo(35 * u, 25.6 * u);
  ctx.lineTo(20 * u, 21.6 * u);
  ctx.lineTo(5 * u, 25.6 * u);
  ctx.lineTo(5 * u, 23 * u);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(20 * u, 29 * u);
  ctx.lineTo(26.5 * u, 33.2 * u);
  ctx.lineTo(26.5 * u, 35.2 * u);
  ctx.lineTo(20 * u, 33.6 * u);
  ctx.lineTo(13.5 * u, 35.2 * u);
  ctx.lineTo(13.5 * u, 33.2 * u);
  ctx.closePath();
  ctx.fill();
};

/** A light aircraft or glider: straight wings, the silhouette of a Cessna. */
const drawLightPlane: Draw = (ctx, { width: size }) => {
  const u = size / 40;
  ctx.beginPath();
  ctx.roundRect(18.6 * u, 7 * u, 2.8 * u, 26 * u, 1.4 * u);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(6 * u, 14 * u, 28 * u, 3.6 * u, 1.2 * u);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(14 * u, 29.4 * u, 12 * u, 2.6 * u, 1 * u);
  ctx.fill();
};

/** A helicopter: cabin, tail boom, and the rotor as a crossed pair of blades. */
const drawHelicopter: Draw = (ctx, { width: size }) => {
  const u = size / 40;
  ctx.beginPath();
  ctx.ellipse(20 * u, 18 * u, 4.2 * u, 6.2 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(19.1 * u, 22 * u, 1.8 * u, 12 * u);
  ctx.fillRect(16.4 * u, 32.6 * u, 7.2 * u, 1.8 * u);
  ctx.lineWidth = 1.8 * u;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(8 * u, 6 * u);
  ctx.lineTo(32 * u, 30 * u);
  ctx.moveTo(32 * u, 6 * u);
  ctx.lineTo(8 * u, 30 * u);
  ctx.stroke();
};

/** Named by `PlaneShape`, so a feature's own shape picks its image. */
export function addSkyIcons(map: maplibregl.Map): void {
  const draw = { jet: drawJet, light: drawLightPlane, heli: drawHelicopter };
  for (const [name, shape] of Object.entries(draw)) {
    if (!map.hasImage(name)) map.addImage(name, makeSdf(shape), { sdf: true, pixelRatio: PIXEL_RATIO });
  }
}
