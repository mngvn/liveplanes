import { PLANE_PATH, planeShape } from '../lib/planeInfo.ts';
import type { Plane } from '../lib/planes.ts';

/** The map's silhouettes, for lists and panels: an airliner, a light aircraft, a helicopter. */
const PATHS = {
  jet: PLANE_PATH,
  light: 'M20 7c.8 0 1.4.6 1.4 1.4V14H34v3.6l-12.6 1V29.4H26V32h-4.6v1h-2.8v-1H14v-2.6h4.6V18.6L6 17.6V14h12.6V8.4C18.6 7.6 19.2 7 20 7Z',
  heli: 'M7.3 6.7 8.7 5.3l7.6 7.6a4.2 6.2 0 0 1 7.4 0l7.6-7.6 1.4 1.4-8.3 8.3a4.2 6.2 0 0 1 0 6l8.3 8.3-1.4 1.4-8.4-8.4-2 1.5v8.8h2.7v1.8h-7.2v-1.8h2.7v-8.8l-2-1.5-8.4 8.4-1.4-1.4 8.3-8.3a4.2 6.2 0 0 1 0-6Z',
};

export function PlaneIcon({ plane, size, track }: { plane: Pick<Plane, 'category' | 'typeCode' | 'track'>; size: number; track?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <path d={PATHS[planeShape(plane)]} fill="currentColor" transform={`rotate(${track ?? plane.track ?? 0} 20 20)`} />
    </svg>
  );
}
