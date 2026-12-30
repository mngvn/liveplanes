import type { Plane } from './planes.ts';

/**
 * What each kind of aircraft looks like from above, and which kind a given
 * one is.
 *
 * The map and the lists draw from the same paths. Each is nose up in a 40×40
 * box, exaggerated where it has to be: at the size of a map mark, what tells
 * a 747 from a 737 is the number of engines, and what tells a regional jet
 * from either is that its engines are on the tail.
 */
export type Silhouette =
  | 'jet' | 'wide' | 'quad' | 'rear' | 'prop' | 'fourprop' | 'twin' | 'light' | 'fighter' | 'glider' | 'balloon' | 'heli';

/** How far right of the centreline, how far down. */
type Offset = [right: number, down: number];

// Every piece is drawn clockwise, so that where two overlap they add up
// rather than cutting a hole.

/** A fuselage: round at the nose, tapering over the tail. */
const body = (width: number, nose: number, tail: number): string => {
  const w = width / 2;
  return `M20 ${nose}Q${20 + w} ${nose} ${20 + w} ${nose + width * 1.4}L${20 + w} ${tail - width * 2.4}L20.5 ${tail}L19.5 ${tail}L${20 - w} ${tail - width * 2.4}L${20 - w} ${nose + width * 1.4}Q${20 - w} ${nose} 20 ${nose}Z`;
};
const polygon = (points: Offset[]): string => `M${points.map(([x, y]) => `${+(20 + x).toFixed(2)} ${y}`).join('L')}Z`;
/** A wing or tailplane, given its right half: root, tip, tip, root. */
const both = (...right: Offset[]): string =>
  polygon(right) + polygon(right.map(([x, y]): Offset => [-x, y]).reverse());
const box = (right: number, top: number, width: number, height: number): string =>
  polygon([[right - width / 2, top], [right + width / 2, top], [right + width / 2, top + height], [right - width / 2, top + height]]);
/** One each side: engines, or a propeller's disc edge on. */
const pair = (right: number, top: number, width: number, height: number): string =>
  box(right, top, width, height) + box(-right, top, width, height);

const WIDE_WING = both([1.5, 12.5], [18, 24.5], [18, 26.2], [6.5, 22.2], [1.5, 22]) + both([1, 31], [7.5, 35.4], [7.5, 37.2], [1, 35.8]);

export const SILHOUETTES: Record<Silhouette, { path: string; /** Beside an airliner's 1. */ size: number }> = {
  jet: {
    path: body(3.4, 3.5, 36.5) + both([1, 13.5], [16, 23.2], [16, 25.4], [1, 21.6]) + both([0.8, 30.2], [6.6, 34], [6.6, 35.8], [0.8, 34.4]) + pair(5.6, 14, 2.4, 4.6),
    size: 1,
  },
  wide: { path: body(4.4, 2, 38.5) + WIDE_WING + pair(6.8, 13, 3.4, 5.8), size: 1.25 },
  quad: { path: body(4.8, 2, 38.5) + WIDE_WING + pair(6, 13, 2.6, 5) + pair(11.8, 17.2, 2.6, 5), size: 1.35 },
  rear: {
    path: body(2.9, 4, 36.5) + both([1, 16.8], [13.5, 23.8], [13.5, 25.6], [1, 23]) + both([0.4, 32.4], [5.8, 34.8], [5.8, 36.6], [0.4, 36]) + pair(3, 25.6, 2.4, 5.2),
    size: 0.88,
  },
  prop: {
    path: body(3.2, 5, 35.5) + both([1, 15.4], [16, 16.4], [16, 18.4], [1, 20]) + both([0.4, 31], [6, 31.8], [6, 33.8], [0.4, 34.2]) + pair(5.8, 12, 2.2, 8.4) + pair(5.8, 11.2, 6, 1.3),
    size: 0.92,
  },
  fourprop: {
    path: body(4, 3.5, 37) + both([1, 14.6], [17.5, 15.8], [17.5, 18], [1, 19.8]) + both([0.4, 32], [7, 33], [7, 35], [0.4, 35.6]) + pair(5.4, 11.6, 1.9, 7) + pair(11.4, 12, 1.9, 6.4) + pair(5.4, 10.8, 4.6, 1.3) + pair(11.4, 11.2, 4.6, 1.3),
    size: 1.12,
  },
  twin: {
    path: body(2.8, 7, 33) + both([1, 15], [14, 15.8], [14, 18], [1, 19.4]) + both([0.4, 29.2], [5, 29.8], [5, 31.8], [0.4, 32.2]) + pair(5, 12, 2, 6) + pair(5, 11.2, 5, 1.2),
    size: 0.8,
  },
  light: {
    path: body(2.8, 7, 33) + both([0.8, 13.6], [14.4, 14], [14.4, 17], [0.8, 17.6]) + both([0.4, 29], [5.6, 29.4], [5.6, 31.6], [0.4, 32]) + box(0, 6, 7.6, 1.2),
    size: 0.78,
  },
  fighter: {
    path: body(2.8, 2.5, 35) + both([0.8, 12.5], [11, 25.4], [11, 28], [0.8, 29]) + both([0.8, 29.4], [6.2, 33.6], [6.2, 35.8], [0.8, 34.8]),
    size: 0.85,
  },
  glider: {
    path: body(2, 9, 32) + both([0.5, 15.6], [18.6, 16.8], [18.6, 18], [0.5, 18.8]) + both([0.3, 29.8], [3.8, 30.2], [3.8, 31.6], [0.3, 32]),
    size: 0.85,
  },
  balloon: { path: 'M20 9A11 11 0 0 1 20 31A11 11 0 0 1 20 9Z', size: 0.7 },
  heli: {
    path: body(7, 9, 27) + box(0, 20, 1.8, 14) + box(0, 32.2, 6.6, 1.8) + polygon([[9.4, 6], [10.6, 7.2], [-9.4, 27.2], [-10.6, 26]]) + polygon([[-9.4, 6], [10.6, 26], [9.4, 27.2], [-10.6, 7.2]]),
    size: 0.88,
  },
};

/**
 * ICAO type designators by silhouette, the first match winning.
 *
 * Checked against what the feeds report rather than taken from the full ICAO
 * list: anything missing falls back to the size category it transmits.
 */
const TYPES: [Silhouette, RegExp][] = [
  ['heli', /^(EC\d\d|AS(32|3B|50|55|65)|H(47|60|64|46|53.?|500|160|269|135|145|175)|R(22|44|66)|B(06T?|47G|105|212|214|222|230|407|412|427|429|430|505)|A1[0-8]9|S(61|64|76|92)|MD(52|60)|EN(28|48)|BK17|UH1.?|CH47|V22|G2CA|GAZL|LYNX|PUMA|TIGR|KMAX|MI\d+|KA\d\d|ALO[23]|LAMA|EXPL|NH90)$/],
  ['fourprop', /^(C130|C30J|P3|A400|DHC7|DH87|IL18|AN12|L188|B17|B29|DC[46]|C121)$/],
  ['quad', /^(A38\d|A34\d|B74.|BLCF|B70\d|C17|C5M?|C141|K35.|R135|C135|E3..|E6|B52|IL[79]6|IL86|A124|A225|DC8\d|B46\d|RJ(70|85|1H))$/],
  ['wide', /^(A30.|A310|A3ST|A33\d|A337|A35.|B76.|B77.|B78.|MD11|DC10|L101)$/],
  ['fighter', /^(F(4|5|14|15|16|18.?|22|35)|EUFI|RFAL|SB39|MIR2|HAWK|T38|L39|L159|MG\d\d|SU(24|27|30|3[45]|57)|TOR|AJET|HUNT|M346|T45|HAR)$/],
  ['rear', /^(CRJ.|E135|E145|E45X|E35L|MD[89]\d|B712|B72\d|DC9\d?|F70|F100|GLF\d|GLEX|GL[567]T|GA[4-8]C|GALX|G150|G280|CL\d\d|LJ\d\d|C25.|C5\d\d|C5[56].|C68.|C6[58]0|C700|C750|E5[05]P|E5[45]\d|H25.|HA4T|BE40|PRM1|FA\d.|F2TH|F900|PC24|SF50|EA50|HDJT|ASTR|WW24|SBR1|T134|T154|YK4\d|LEG\d)$/],
  ['prop', /^(DH8.|DHC[46]|AT4\d|AT7\d|SF34|SB20|E110|E120|JS\d\d|D328|F27|F50|AN2[46]|AN32|B190|B350|BE(10|20|30|9[09LT])|SW\d|MU2|P180|PAY\d|AC(90|95|6T)|C(425|441|406|408|212|295|27J|160|2)|CN35|F406|E2|STAR|SH3\d|L410)$/],
  ['twin', /^(PA(23|27|30|31|34|39|44|60)|BE(18|5\d|60|65|76|80|95)|DA(42|62)|C(303|310|320|33[567]|340|40[24]|411|414|421)|P68|P06T|AC50|AEST|GA7|BN2.|DC3|C46)$/],
  ['glider', /^(GLID|GLIM|DG\d\d|AS2\d|AS3[13]|DISC|VENT|JANU|NIMB|ARCU|DUOD|LS\d+|U2|Q4|Q9)$/],
  ['balloon', /^(BALL|SHIP|ZEPP)$/],
  ['light', /^(C1\d\d|C2\d\d|C72R|C77R|C82.|P28.|P32.|PA\d\d|P46T|SR2\d|S22T|BE\d\d|M20.|M[567]00|DA[24]0|DV20|DR40|RV\d+|AA\d|AC11|CH\d+|PC(6|7|9|12|21)|TBM\d?|EPIC|T20\d|T210|T6|TEX2|COL\d|LNC\d|BL8|HUSK|SLG\d|SIRA|A5|EV97|DHC[23]|AT[58]T|AN2|G1\d\d)$/],
];

/** The size an aircraft transmits, for a type this app does not know. A6 is "high performance". */
const CATEGORIES: Record<string, Silhouette> = {
  A1: 'light', A2: 'rear', A4: 'jet', A5: 'wide', A6: 'fighter', A7: 'heli', B1: 'glider', B2: 'balloon', B4: 'light', B6: 'light',
};

export function planeSilhouette({ category, typeCode }: Pick<Plane, 'category' | 'typeCode'>): Silhouette {
  // The type is looked up by the feed and the category set by hand in the
  // cockpit's transponder, so the type is the one to believe.
  const type = typeCode?.toUpperCase();
  const known = type ? TYPES.find(([, pattern]) => pattern.test(type)) : undefined;
  return known?.[0] ?? CATEGORIES[category ?? ''] ?? 'jet';
}
