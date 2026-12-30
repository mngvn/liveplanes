import { describe, expect, it } from 'vitest';
import { planeSilhouette, SILHOUETTES } from './silhouettes.ts';

describe('planeSilhouette', () => {
  it.each([
    ['jet', 'B738 A321 A20N B38M BCS3 E75L E190 B752'],
    ['wide', 'B77W B789 A359 A339 B763 MD11 A306'],
    ['quad', 'A388 B744 B748 A343 C17 K35R C5M'],
    ['rear', 'CRJ9 CRJ2 E145 E55P GLF5 GLEX GA7C C25B C56X C68A C700 CL35 LJ45 H25B B712 MD88 FA7X F2TH SF50'],
    ['prop', 'DH8D AT76 BE20 BE9L B350 SF34 C408 P180 SW4'],
    ['fourprop', 'C130 C30J P3 A400'],
    ['twin', 'PA44 BE58 BE95 DA42 DA62 C310 C402 P06T'],
    ['light', 'C172 C152 C72R C208 P28A SR22 S22T BE35 BE36 M20P DA40 PC12 P46T TBM7 T206 RV8 CH60 COL4 PA32 G115'],
    ['heli', 'B407 B06 EC35 EC45 R44 A139 A169 H60 H500 H53S S76 AS50 AS32 MD52 CH47'],
    ['fighter', 'F16 F18S F35 F15 T38 EUFI'],
    ['glider', 'GLID DG80 AS21'],
    ['balloon', 'BALL'],
  ])('knows a %s by its type', (silhouette, types) => {
    for (const typeCode of types.split(' ')) expect([typeCode, planeSilhouette({ typeCode })]).toEqual([typeCode, silhouette]);
  });
  it('believes the type over a transponder set up wrong', () => {
    expect(planeSilhouette({ typeCode: 'BE35', category: 'A6' })).toBe('light');
    expect(planeSilhouette({ typeCode: 'B407', category: 'A1' })).toBe('heli');
  });
  it('goes by size when it does not know the type', () => {
    expect(planeSilhouette({ typeCode: 'ZZZZ', category: 'A5' })).toBe('wide');
    expect(planeSilhouette({ category: 'A7' })).toBe('heli');
    expect(planeSilhouette({ category: 'A3' })).toBe('jet');
    expect(planeSilhouette({})).toBe('jet');
  });
  it('has a drawing for each that stays inside its box', () => {
    for (const { path } of Object.values(SILHOUETTES)) {
      expect(path).not.toMatch(/NaN|undefined/);
      for (const n of path.match(/\d+(\.\d+)?/g) ?? []) expect(Number(n)).toBeLessThanOrEqual(39);
    }
  });
});
