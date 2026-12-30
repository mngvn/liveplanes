import type { Plane } from '../lib/planes.ts';
import { planeSilhouette, SILHOUETTES } from '../lib/silhouettes.ts';

/** The map's silhouettes, for lists and panels. */
export function PlaneIcon({ plane, size, track }: { plane: Pick<Plane, 'category' | 'typeCode' | 'track'>; size: number; track?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <path d={SILHOUETTES[planeSilhouette(plane)].path} fill="currentColor" transform={`rotate(${track ?? plane.track ?? 0} 20 20)`} />
    </svg>
  );
}
