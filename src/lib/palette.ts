/**
 * The colours of liveplanes.
 *
 * One idea runs through all of it: colour means something. Aircraft are the
 * yellow of the classic flight trackers, deeper or paler with altitude; a
 * signal green means "live"; red means an emergency. Everything else is a
 * grey with a slight blue cast, so that the colours that do appear carry the
 * whole message.
 *
 * Dark is the primary theme: near-black with a touch of blue lets a sky full
 * of small bright marks sit forward. The light theme keeps the same rules on
 * a paper ground.
 *
 * The stylesheet's custom properties mirror these values; the map's own
 * layers, which cannot read CSS, take them from here.
 */
export interface Palette {
  /** The ground everything sits on. */
  bg: string;
  text: string;
  muted: string;
  faint: string;
  /** An aircraft in trouble. */
  danger: string;

  // --- The basemap ---------------------------------------------------------
  land: string;
  landcover: string;
  water: string;
  waterLabel: string;
  building: string;
  roadMajor: string;
  roadMid: string;
  roadMinor: string;
  rail: string;
  placeLabel: string;
  neighbourhoodLabel: string;
  streetLabel: string;
  /** Halo around map text: the ground colour, so labels knock out what is under them. */
  halo: string;
  /** Runways and taxiways, a step clearer than the roads. */
  runway: string;
  taxiway: string;

  // --- Overlays drawn by the app -------------------------------------------
  /**
   * Aircraft by altitude band, low to high (see ALTITUDE_BANDS). One hue
   * stepped evenly in lightness, away from the ground colour as they climb;
   * checked for contrast and for colour-blind readers against each ground.
   */
  bands: readonly [string, string, string, string];
  /** Aircraft on the ground. */
  parked: string;
  /** The outline that lifts a mark off whatever is under it. */
  casing: string;
  airport: string;
  airportLabel: string;
  /** Where someone is standing. */
  observer: string;
}

export const PALETTES: Record<'dark' | 'light', Palette> = {
  dark: {
    bg: '#0B0E14',
    text: '#EDF0F5',
    muted: '#8E97A8',
    faint: '#5E6677',
    danger: '#F0443A',

    land: '#0B0E14',
    landcover: '#0D1118',
    water: '#0A1523',
    waterLabel: '#3B5068',
    building: '#10141B',
    roadMajor: '#252C3A',
    roadMid: '#1C222E',
    roadMinor: '#161B25',
    rail: '#242A37',
    placeLabel: '#9AA3B4',
    neighbourhoodLabel: '#596274',
    streetLabel: '#4F5869',
    halo: '#0B0E14',
    runway: '#3A4457',
    taxiway: '#222937',

    bands: ['#C98A00', '#E6AE00', '#FFD60A', '#FFF0A0'],
    parked: '#7D8799',
    casing: '#0B0E14',
    airport: '#6FB1FF',
    airportLabel: '#BBDCFF',
    observer: '#3FE0A0',
  },
  light: {
    bg: '#E9ECF0',
    text: '#0B0E14',
    muted: '#4E5768',
    faint: '#7A8395',
    danger: '#C8102E',

    land: '#E9ECF0',
    landcover: '#E2E6EB',
    water: '#C7D2DF',
    waterLabel: '#6F8099',
    building: '#DDE1E7',
    roadMajor: '#FFFFFF',
    roadMid: '#FAFBFC',
    roadMinor: '#F4F6F8',
    rail: '#C9CED7',
    placeLabel: '#3F4757',
    neighbourhoodLabel: '#7A8395',
    streetLabel: '#7F8899',
    halo: '#E9ECF0',
    runway: '#A9B2C0',
    taxiway: '#CDD3DC',

    bands: ['#B07F00', '#8F6500', '#6E4C00', '#4A3200'],
    parked: '#7A8395',
    casing: '#FFFFFF',
    airport: '#1F62C4',
    airportLabel: '#17498F',
    observer: '#0B8F5E',
  },
};
