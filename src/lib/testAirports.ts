import { readFileSync } from 'node:fs';
import { readAirports, readField, type AirportField } from './airports.ts';

/** The real airport data, read from disk: what the tests reason about planes with. */
const read = (file: string) => JSON.parse(readFileSync(new URL(`../../public/data/${file}`, import.meta.url), 'utf8'));

export const testAirports = readAirports(read('airports.json'));

export const testField = (code: string): AirportField => readField(read('runways.json').airports[code])!;
