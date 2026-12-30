import { describe, expect, it } from 'vitest';
import { sight, whereToLook } from './overhead.ts';
import type { Plane } from './planes.ts';

const HOME = { lat: 45, lon: -93 };
const plane = (over: Partial<Plane>): Plane => ({ id: 'a', lat: 45, lon: -93, altitude: 35000, onGround: false, positionAt: 0, ...over });

describe('looking up', () => {
  it('finds a plane straight overhead', () => {
    expect(sight(HOME, plane({})).elevation).toBeCloseTo(90, 5);
  });
  it('gives the bearing and the angle up', () => {
    // A tenth of a degree north is six miles; 35,000 ft is a bit less.
    const s = sight(HOME, plane({ lat: 45.1 }));
    expect(s.bearing).toBeCloseTo(0, 5);
    expect(s.nm).toBeCloseTo(6, 1);
    expect(s.elevation).toBeGreaterThan(43);
    expect(s.elevation).toBeLessThan(45);
  });
  it('knows the ground curves: a jet far enough off has set', () => {
    expect(sight(HOME, plane({ lat: 48.6 })).elevation).toBeLessThan(0);
  });
  it('says when one passes closest', () => {
    // Twelve miles north and three east, flying south at a mile every ten seconds.
    const s = sight(HOME, plane({ lat: 45.2, lon: -93 + 3 / 60 / Math.cos(Math.PI / 4), track: 180, groundSpeed: 360 }));
    expect(s.closest!.nm).toBeCloseTo(3, 0);
    expect(s.closest!.seconds).toBeGreaterThan(115);
    expect(s.closest!.seconds).toBeLessThan(125);
    // One already past is only getting further away.
    expect(sight(HOME, plane({ lat: 45.2, track: 0, groundSpeed: 360 })).closest).toBeNull();
  });
  it('puts it in words', () => {
    expect(whereToLook(80, 'south')).toBe('almost straight up');
    expect(whereToLook(12, 'west')).toBe('low in the west');
  });
});
