/* The first trips on /trips/, written to the database once, the first time the page is opened.
   After that Paloma edits them on the site and this file is no longer read.
   Only what the public page shows: cities, countries and dates. No flight numbers or places stayed. */

const SP = { city: 'São Paulo', cc: 'BR', lat: -23.55, lon: -46.64 };
const LISBON = { city: 'Lisbon', cc: 'PT', lat: 38.73, lon: -9.15, via: true };
const BRUSSELS = { city: 'Brussels', cc: 'BE', lat: 50.85, lon: 4.35, via: true };
const LEUVEN = { city: 'Leuven', cc: 'BE', lat: 50.88, lon: 4.7 };
const LONDON = { city: 'London', cc: 'GB', lat: 51.51, lon: -0.13, via: true };
const DALLAS = { city: 'Dallas', cc: 'US', lat: 32.78, lon: -96.81, via: true };
const MIAMI = { city: 'Miami', cc: 'US', lat: 25.77, lon: -80.19, via: true, diverted: true };
const VANCOUVER = { city: 'Vancouver', cc: 'CA', lat: 49.25, lon: -123.12 };
const BRASILIA = { city: 'Brasília', cc: 'BR', lat: -15.78, lon: -47.93 };
const RIO = { city: 'Rio de Janeiro', cc: 'BR', lat: -22.91, lon: -43.18 };

export const SEED = [
  { title: 'Belgium', year: 2026, month: 4, start: '2026-04-14', end: '2026-04-24', stops: [SP, LISBON, BRUSSELS, LEUVEN, BRUSSELS, LONDON, SP], modes: ['flight', 'flight', 'train', 'train', 'flight', 'flight'], days: ['2026-04-14', '2026-04-15', '2026-04-15', '2026-04-23', '2026-04-23', '2026-04-23'] },
  { title: 'Canada', year: 2026, month: 8, start: '2026-08-17', end: '2026-08-27', stops: [SP, DALLAS, VANCOUVER, DALLAS, MIAMI, SP], modes: ['flight', 'flight', 'flight', 'flight', 'flight'], days: ['2026-08-17', '2026-08-18', '2026-08-26', '2026-08-26', '2026-08-27'] },
  { title: 'Brasília', year: 2026, month: 10, start: '2026-10-08', end: '2026-10-18', stops: [SP, BRASILIA, SP], modes: ['flight', 'flight'], days: ['2026-10-08', '2026-10-18'] },
  { title: 'Rio de Janeiro', year: 2026, month: 11, start: '2026-11-18', end: '2026-11-23', stops: [SP, RIO, SP], modes: ['bus', 'car'], days: ['2026-11-18', '2026-11-23'] },
];
