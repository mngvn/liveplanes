# liveplanes

A live aircraft tracker. The map follows wherever you look, anywhere in the
world, and shows every aircraft the community ADS-B networks can hear.

## What it does

- **Map.** Aircraft move continuously and are coloured by altitude, with
  different shapes for jets, light aircraft and helicopters. Tap a colour in
  the key to hide or show that altitude. Zoom in for parked and taxiing
  aircraft and runway numbers.
- **Flights.** Everything in view, with search (flight number, tail number,
  type or airline), filters for airlines, cargo, private, helicopters and
  military, and sorting. A flight that is not in view can be searched for
  worldwide.
- **The map.** Each aircraft is drawn as what it is: widebody, four-engine jet,
  regional or business jet, turboprop, light aircraft, helicopter, fighter,
  glider. Airports are lit up, with their runways and grounds outlined.
- **An aircraft.** Where it is going and how long it has left, its altitude,
  speeds, climb, wind, autopilot altitude and altimeter setting, a chart of its
  altitude since you started watching, and the airframe's type, age, operator
  and photo. Follow it, watch it, or share a link to it.
- **Airports.** Search 9,300 airports for who is arriving, who has just left,
  who is on the ground, which runways are in use, and the weather: METAR and TAF
  in plain words, with flight category. US airports also list runways, the wind
  on them, ILS and radio frequencies.
- **Overhead.** A chart of the sky above you: which way to look, how high, and
  when each aircraft passes closest.
- **Watch.** Starred aircraft, found wherever they are, and anyone in the world
  squawking 7500, 7600 or 7700.

Units can be aviation (ft, kt, nm), US or metric. The theme can be dark, light
or by the sun.

It is for interest, **not for navigation**. Coverage depends on volunteers'
receivers, so there are gaps, above all over oceans and near the ground.

## Run it

Needs Node 20 or newer.

```sh
npm install
npm run dev      # http://localhost:5173, with live aircraft
npm run demo     # the same with a simulated sky, no network needed for aircraft
```

To run it for real on one machine, `npm run build` and then `npm start` serves
the app and its relay together on <http://localhost:8787>.

| Command | |
| --- | --- |
| `npm test` | Unit tests |
| `npm run typecheck` | Types |
| `npm run airports` | Rebuild `public/data` from newer airport data |

## Publish it

`.github/workflows/pages.yml` checks every push and publishes `main` to GitHub
Pages. It needs two things set up once:

1. **Settings → Pages → Source: GitHub Actions.**
2. **An aircraft relay.** The feeds cannot be read by a web page directly, so a
   small server has to fetch them. [relay/README.md](relay/README.md) sets one
   up for free; its address goes in the repository variable `PLANES_URL`.

Without a relay the site still opens, says what is missing, and offers the
simulated sky.

## How it fits together

```
adsb.lol / adsb.fi  →  relay/  →  src/lib/planeTracker  →  map, lists, panels
aviationweather.gov →  relay/  →  airport weather
adsbdb.com (routes, airframes, photos)  →  browser
public/data (airports, runways)         →  browser
```

- `relay/` asks one feed and falls back to the others, spaces out its requests
  so none turns it away, and shares each answer between everyone looking at
  the same area.
- `src/lib/` is the working part, with no React in it beyond a few hooks. The
  tracker moves each aircraft along its last known track between updates.
- `src/components/` is the interface. The map is drawn from the tracker
  directly, not through React, so hundreds of aircraft can move at once.

Things worth knowing:

- **Routes are looked up by flight number** and are sometimes out of date. One
  that does not pass near the aircraft is left out rather than shown wrong.
- **Arrivals, departures and runways in use are worked out** from what aircraft
  are doing. There is no timetable behind them.
- The feeds answer for at most 250 nautical miles around a point. Zoomed out
  beyond that, a dotted ring shows how far they reach.
- The map opens on Minneapolis–St Paul the first time, and where you left it
  after that. The first place is `HOME_VIEW` in `src/components/SkyMap.tsx`.

## Data

| | |
| --- | --- |
| Aircraft positions | [adsb.lol](https://adsb.lol) (ODbL), [adsb.fi](https://adsb.fi) (personal, non-commercial use), [FlyItalyADSB](https://flyitalyadsb.com) (with a key) |
| Routes, airframes, photos | [adsbdb](https://www.adsbdb.com), [airport-data.com](https://airport-data.com) |
| Airports | [OurAirports](https://ourairports.com) (public domain) |
| Airport weather | [aviationweather.gov](https://aviationweather.gov), US National Weather Service |
| US runways and frequencies | FAA NASR |
| Map | [OpenFreeMap](https://openfreemap.org), © OpenMapTiles, © OpenStreetMap contributors; satellite imagery from Esri |
