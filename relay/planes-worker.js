/**
 * liveplanes aircraft relay — a Cloudflare Worker.
 *
 * The community ADS-B feeds the map's planes come from (adsb.lol, adsb.fi)
 * publish openly with no key, but send no CORS headers, so a page on a
 * static host cannot read them. Nor does the US National Weather Service's
 * aviation weather. This relays four questions and adds the headers:
 *
 *   /planes/{lat}/{lon}/{radius}     which aircraft are within this many nautical miles?
 *   /find/{callsign|reg|hex}/{value} where in the world is this one?
 *   /emergencies                     who, anywhere, is squawking 7500, 7600 or 7700?
 *   /weather/{ICAO}                  what are the conditions and forecast at this airport?
 *
 * It is not an open proxy: it answers only those paths, asks only these
 * feeds, caps the radius, and rounds the centre so visitors looking at the
 * same place share a cached answer, however many tabs are open.
 *
 * Asked with `?stream=1`, /planes keeps the connection open and sends the
 * answer again every fifteen seconds, as Server-Sent Events. That is what
 * makes a free host's allowance last: hosts count requests, and a map left
 * open then costs one request for the whole visit instead of one every poll.
 *
 * Deploy (free tier is ample):
 *
 *   npx wrangler deploy relay/planes-worker.js --name liveplanes-relay \
 *     --compatibility-date 2026-01-01
 *
 * then build the site with
 *
 *   VITE_PLANES_URL=https://liveplanes-relay.<you>.workers.dev/planes/{lat}/{lon}/{radius}
 *
 * (on GitHub Pages: the repository variable PLANES_URL). To accept requests
 * only from your own site, set the variable ALLOWED_ORIGINS to a comma-
 * separated list of origins; by default any origin may ask.
 *
 * ALLOWED_ORIGINS is a browser control: browsers send an honest Origin header
 * and enforce the answer, so other sites cannot use this relay from their
 * pages. A script outside a browser can claim any origin it likes; what
 * keeps that cheap is the shared cache and the pacing, not the origin check.
 */

const LOL = 'https://api.adsb.lol/v2';
const FI = 'https://opendata.adsb.fi/api/v2';

/**
 * The feeds, and how each is asked. `nextAt` is when it may next be asked:
 * both turn away bursts, so requests to one are spaced out.
 */
const FEEDS = [
  {
    source: 'adsb.lol',
    area: (lat, lon, nm) => `${LOL}/point/${lat}/${lon}/${nm}`,
    find: { callsign: (v) => `${LOL}/callsign/${v}`, reg: (v) => `${LOL}/reg/${v}`, hex: (v) => `${LOL}/hex/${v}` },
    squawk: (code) => `${LOL}/sqk/${code}`,
    nextAt: 0,
  },
  {
    source: 'adsb.fi',
    area: (lat, lon, nm) => `${FI}/lat/${lat}/lon/${lon}/dist/${nm}`,
    find: { callsign: (v) => `${FI}/callsign/${v}`, reg: (v) => `${FI}/registration/${v}`, hex: (v) => `${FI}/hex/${v}` },
    squawk: (code) => `${FI}/sqk/${code}`,
    nextAt: 0,
  },
];

const USER_AGENT = 'liveplanes-relay (+https://github.com/mngvn/liveplanes)';

/** The least time between two requests to one feed. */
const SPACING_MS = 1100;

/** A feed with a longer queue than this counts as busy: the other is tried. */
const MAX_QUEUE_MS = 4000;

/** What the feeds themselves stop at. */
const MAX_RADIUS_NM = 250;

/** How long an answer is shared before the feed is asked again. */
const AREA_SECONDS = 5;
const FIND_SECONDS = 10;
const EMERGENCY_SECONDS = 60;
/** Airports report hourly, or when something changes. */
const WEATHER_SECONDS = 180;

/**
 * How old an answer may be and still be given when no feed will answer: its
 * planes' positions age with it, so the map knows how much to trust them.
 */
const HELD_SECONDS = 60;

/** 7500 unlawful interference, 7600 lost radio, 7700 general emergency. */
const EMERGENCY_CODES = ['7700', '7600', '7500'];

/**
 * The fields the map reads from each aircraft. A feed sends fifty-odd per
 * aircraft (signal strength, message counts, accuracy codes); passing on
 * only these makes each answer less than half the size, which is what a free
 * host's bandwidth allowance is measured in.
 */
const KEEP = [
  'hex', 'flight', 'r', 't', 'desc', 'ownOp', 'year', 'category', 'dbFlags', 'lat', 'lon', 'alt_baro', 'alt_geom',
  'gs', 'ias', 'tas', 'mach', 'track', 'true_heading', 'mag_heading', 'baro_rate', 'geom_rate', 'squawk',
  'emergency', 'nav_altitude_mcp', 'nav_altitude_fms', 'nav_qnh', 'wd', 'ws', 'oat', 'seen_pos', 'seen',
];

/** A feed's answer cut down to `{ now, ac }` with only the fields above. */
function trim(body) {
  const list = Array.isArray(body?.ac) ? body.ac : Array.isArray(body?.aircraft) ? body.aircraft : [];
  return {
    now: body?.now,
    ac: list.map((a) => {
      const kept = {};
      for (const key of KEEP) if (a && a[key] !== undefined) kept[key] = a[key];
      return kept;
    }),
  };
}

/**
 * Recent answers, held in memory and shared by every request this copy of
 * the relay serves, so a crowd of visitors costs the feed one request every
 * few seconds. (In memory rather than a platform cache so it works the same
 * on Cloudflare, Deno and Node.)
 */
const answers = new Map();
const MAX_ANSWERS = 60;

const AREA_PATH = /^\/planes\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)\/(\d{1,3})$/;
const WEATHER_PATH = /^\/weather\/([A-Z][A-Z0-9]{3})$/i;
const FIND_PATH = /^\/find\/(callsign|reg|hex)\/([A-Za-z0-9-]{2,10})$/;

/** The origin to allow, or null when this one is not welcome. */
function allowedOrigin(request, env) {
  const origin = request.headers.get('origin');
  const list = (env?.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) return '*';
  return origin && list.includes(origin) ? origin : null;
}

function corsHeaders(origin) {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, OPTIONS',
    'access-control-max-age': '86400',
    // The answer is data, never something for a browser to sniff into a page.
    'x-content-type-options': 'nosniff',
    ...(origin === '*' ? {} : { vary: 'Origin' }),
  };
}

function json(body, status, origin, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...corsHeaders(origin), ...extra },
  });
}

/**
 * A held answer with its clock moved on by however long it was held, so the
 * map reads its positions as exactly as old as they are. The feeds keep time
 * in milliseconds or in seconds, depending on the feed and the question.
 */
function aged({ at, body }) {
  const ms = Date.now() - at;
  if (typeof body.now !== 'number') return body;
  return { ...body, now: body.now + (body.now > 1e11 ? ms : ms / 1000) };
}

/** Questions in flight, so everyone asking the same one at once shares it. */
const asking = new Map();

/**
 * The answer to a question: `{ body }`, or `{ error }` when there is none.
 * A held answer still fresh is given again rather than asked for; a stale
 * one is better than nothing while the feeds are not answering.
 */
function shared(key, freshSeconds, ask) {
  const held = answers.get(key);
  if (held && Date.now() - held.at < freshSeconds * 1000) return Promise.resolve({ body: aged(held) });
  let pending = asking.get(key);
  if (!pending) {
    pending = ask()
      .then((body) => {
        answers.delete(key);
        answers.set(key, { at: Date.now(), body });
        if (answers.size > MAX_ANSWERS) answers.delete(answers.keys().next().value);
        return { body };
      })
      .catch((err) => {
        if (held && Date.now() - held.at < Math.max(HELD_SECONDS, freshSeconds) * 1000) return { body: aged(held) };
        return { error: err instanceof Error ? err.message : String(err) };
      })
      .finally(() => asking.delete(key));
    asking.set(key, pending);
  }
  return pending;
}

/** The feed that answered last, asked first next time. */
let preferred = 0;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** After being told "too many requests", how long to leave a feed alone. */
const COOL_OFF_MS = 2500;

/** Asks one feed, in its turn. */
async function askFeed(feed, url) {
  const queue = Math.max(0, feed.nextAt - Date.now());
  if (queue > MAX_QUEUE_MS) throw new Error(`${feed.source} is busy`);
  feed.nextAt = Date.now() + queue + SPACING_MS;
  if (queue > 0) await wait(queue);
  const upstream = await fetch(url(feed), {
    headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (upstream.status === 429) feed.nextAt = Math.max(feed.nextAt, Date.now() + COOL_OFF_MS);
  if (!upstream.ok) throw Object.assign(new Error(`${feed.source} answered ${upstream.status}`), { status: upstream.status });
  return { ...trim(await upstream.json()), source: feed.source };
}

/** Asks the feeds in turn until one answers; `url` picks the address from a feed. */
async function askFeeds(url) {
  // Every feed's answer, so a failure says which refused and how.
  let failures = [];
  // A second try only when the feeds are there but want a moment.
  for (let round = 0; round < 2; round++) {
    failures = [];
    const first = preferred;
    for (let i = 0; i < FEEDS.length; i++) {
      const index = (first + i) % FEEDS.length;
      try {
        const body = await askFeed(FEEDS[index], url);
        // A feed that is timing out costs eight seconds every time it is
        // asked first, so stay with the one that works.
        preferred = index;
        return body;
      } catch (err) {
        failures.push(err instanceof Error ? err : new Error(String(err)));
      }
    }
    if (!failures.every((failure) => failure.status === 429)) break;
  }
  throw new Error(`No aircraft feed answered: ${failures.map((failure) => failure.message).join('; ')}`);
}

/** The aircraft over an area, `[lat, lon, radius]`. */
function latest(area) {
  return shared(`area ${area.join('/')}`, AREA_SECONDS, async () => ({
    ...(await askFeeds((feed) => feed.area(...area))),
    // What was actually asked for, so the map can say how far it can see.
    radiusNm: area[2],
  }));
}

/** One aircraft, by flight, tail number or transponder address, wherever it is. */
function find(kind, value) {
  return shared(`find ${kind} ${value}`, FIND_SECONDS, () => askFeeds((feed) => feed.find[kind](value)));
}

/** Everyone, anywhere, squawking an emergency code. */
function emergencies() {
  return shared('emergencies', EMERGENCY_SECONDS, async () => {
    const parts = [];
    for (const code of EMERGENCY_CODES) parts.push(await askFeeds((feed) => feed.squawk(code)));
    return { now: parts[parts.length - 1].now, source: parts[0].source, ac: parts.flatMap((part) => part.ac) };
  });
}

/** What the airport panel reads from a weather report, of the thirty-odd fields sent. */
const KEEP_WEATHER = [
  'icaoId', 'obsTime', 'temp', 'dewp', 'wdir', 'wspd', 'wgst', 'visib', 'altim', 'wxString', 'clouds', 'vertVis', 'fltCat', 'rawOb', 'rawTaf',
];

/** The latest report (METAR) and forecast (TAF) at an airport; `report` is null where none is made. */
function weather(icao) {
  return shared(`weather ${icao}`, WEATHER_SECONDS, async () => {
    const upstream = await fetch(`https://aviationweather.gov/api/data/metar?ids=${icao}&format=json&taf=true`, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    // "No content": an airport that does not report the weather.
    if (upstream.status === 204) return { report: null };
    if (!upstream.ok) throw new Error(`aviationweather.gov answered ${upstream.status}`);
    const list = await upstream.json();
    const found = Array.isArray(list) ? list[0] : undefined;
    if (!found) return { report: null };
    return { report: Object.fromEntries(KEEP_WEATHER.map((key) => [key, found[key] ?? null])) };
  });
}

/** How often a stream sends the sky again: the rhythm the map used to poll at. */
const STREAM_SECONDS = 15;

/**
 * How long one stream runs before it says goodbye and the map opens another.
 * It bounds what a connection whose far end has silently gone can cost, and
 * gives a map that fell back to a second relay its turn to come home.
 */
const STREAM_MINUTES = 30;

/**
 * The same answer as a poll gets, sent again every `STREAM_SECONDS` for as
 * long as the page is listening.
 *
 * Every stream sends on the same beat of the clock, so however many are open
 * they share one request to the feed per beat rather than each making its
 * own. When the feeds are down it says so (`event: problem`) and keeps the
 * connection, since the next beat may well succeed.
 */
function stream(area, origin) {
  const encoder = new TextEncoder();
  const beat = STREAM_SECONDS * 1000;
  const until = Date.now() + STREAM_MINUTES * 60_000;
  let timer;
  let closed = false;
  const body = new ReadableStream({
    start(controller) {
      const write = (text) => controller.enqueue(encoder.encode(text));
      const send = async () => {
        const result = await latest(area);
        if (closed) return;
        try {
          if (result.body) write(`data: ${JSON.stringify(result.body)}\n\n`);
          else write(`event: problem\ndata: ${JSON.stringify({ error: result.error })}\n\n`);
          if (Date.now() >= until) {
            write('event: bye\ndata: {}\n\n');
            closed = true;
            controller.close();
            return;
          }
        } catch {
          // The page has gone and the stream with it.
          closed = true;
          return;
        }
        // On the next beat, or the one after when that is all but here.
        let pause = beat - (Date.now() % beat);
        if (pause < beat / 3) pause += beat;
        timer = setTimeout(send, pause);
      };
      // Tells the page how long to wait before reconnecting, should it drop.
      write('retry: 2000\n\n');
      send();
    },
    cancel() {
      closed = true;
      clearTimeout(timer);
    },
  });
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream',
      // Never held or rewritten on the way: each event is for now.
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
      ...corsHeaders(origin),
    },
  });
}

export default {
  async fetch(request, env) {
    const origin = allowedOrigin(request, env);
    if (origin === null) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (request.method !== 'GET') return json({ error: 'Only GET' }, 405, origin);

    const url = new URL(request.url);
    const answer = async (pending, seconds) => {
      const result = await pending;
      if (!result.body) return json({ error: result.error }, 502, origin);
      return json(result.body, 200, origin, { 'cache-control': `public, max-age=${seconds}` });
    };

    if (url.pathname === '/emergencies') return answer(emergencies(), 30);

    const airport = WEATHER_PATH.exec(url.pathname);
    if (airport) return answer(weather(airport[1].toUpperCase()), WEATHER_SECONDS);

    const lookup = FIND_PATH.exec(url.pathname);
    if (lookup) {
      const [, kind, value] = lookup;
      if (kind === 'hex' && !/^[0-9a-f]{6}$/i.test(value)) return json({ error: 'No such address' }, 400, origin);
      return answer(find(kind, kind === 'hex' ? value.toLowerCase() : value.toUpperCase()), FIND_SECONDS);
    }

    const match = AREA_PATH.exec(url.pathname);
    if (!match) {
      return json({ error: 'Ask for /planes/{lat}/{lon}/{radius}, /find/{callsign|reg|hex}/{value}, /emergencies or /weather/{ICAO}' }, 404, origin);
    }
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return json({ error: 'No such place' }, 400, origin);
    // Two decimals is about a kilometre: close enough to share a cache.
    const area = [lat.toFixed(2), lon.toFixed(2), Math.min(MAX_RADIUS_NM, Math.max(1, Number(match[3])))];
    if (url.searchParams.has('stream')) return stream(area, origin);
    return answer(latest(area), AREA_SECONDS);
  },
};
