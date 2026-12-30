import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readPlanes } from '../src/lib/planes.ts';

// The relay is standalone plain JavaScript, so it can be deployed as one file
// to Cloudflare, Deno or Node; it is tested from here because this is where
// the tests run. It holds recent answers in memory, so each test loads a
// fresh copy.
let relay: { fetch: (request: Request, env?: Record<string, string>, ctx?: unknown) => Promise<Response> };
beforeEach(async () => {
  vi.resetModules();
  relay = (await import('./planes-worker.js')).default;
});

const ask = (path: string, init: RequestInit & { origin?: string } = {}, env: Record<string, string> = {}) =>
  relay.fetch(
    new Request(`https://relay.example${path}`, {
      ...init,
      headers: { ...(init.origin ? { origin: init.origin } : {}) },
    }),
    env,
    { waitUntil: () => undefined },
  ) as Promise<Response>;

const FEED = {
  ac: [{ hex: 'a095aa', flight: 'EDV5350 ', lat: 44.87, lon: -93.17, alt_baro: 1050, seen_pos: 0.2, rssi: -21, messages: 128093, nic: 8 }],
  now: 1791140619001,
};

describe('the aircraft relay worker', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('relays the feed with CORS headers and names its source', async () => {
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(FEED), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const response = await ask('/planes/44.9512/-93.2261/37', { origin: 'https://mngvn.github.io' });
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    const body = await response.json();
    expect(body.source).toBe('adsb.fi');
    expect(readPlanes(body).planes[0].callsign).toBe('EDV5350');
    // …and the source survives reading, so the map can credit it.
    expect(readPlanes(body).source).toBe('adsb.fi');
    // The centre is rounded so one city's visitors share an answer.
    expect(String(fetch.mock.calls[0][0])).toBe('https://opendata.adsb.fi/api/v2/lat/44.95/lon/-93.23/dist/37');
  });

  it('falls back to the second feed when the first is down', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes('adsb.fi') ? new Response('', { status: 503 }) : new Response(JSON.stringify(FEED), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetch);
    const body = await (await ask('/planes/44.95/-93.2/37')).json();
    expect(body.source).toBe('adsb.lol');
  });

  it('caps the radius', async () => {
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(FEED), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    await ask('/planes/44.95/-93.2/900');
    expect(String(fetch.mock.calls[0][0])).toMatch(/\/250$/);
  });

  it('relays an airport’s weather, and says when it has none', async () => {
    const report = { icaoId: 'KMSP', wdir: 130, wspd: 8, rawOb: 'METAR KMSP', receiptTime: 'x', qcField: 4 };
    const fetch = vi.fn(async (url: string) =>
      url.includes('KMSP') ? new Response(JSON.stringify([report]), { status: 200 }) : new Response(null, { status: 204 }),
    );
    vi.stubGlobal('fetch', fetch);
    const body = await (await ask('/weather/kmsp')).json();
    expect(body.report).toMatchObject({ icaoId: 'KMSP', wdir: 130, wgst: null });
    expect(body.report.qcField).toBeUndefined();
    expect(await (await ask('/weather/KZZZ')).json()).toEqual({ report: null });
    expect((await ask('/weather/KMSP,EGLL')).status).toBe(404);
    await ask('/weather/KMSP');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('answers nothing else', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect((await ask('/https://example.com/anything')).status).toBe(404);
    expect((await ask('/planes/44.95/-93.2/37', { method: 'POST' })).status).toBe(405);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers a preflight', async () => {
    const response = await ask('/planes/44.95/-93.2/37', { method: 'OPTIONS', origin: 'https://mngvn.github.io' });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-methods')).toContain('GET');
  });

  it('can be limited to named sites', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(FEED), { status: 200 })));
    const env = { ALLOWED_ORIGINS: 'https://mngvn.github.io' };
    const ours = await ask('/planes/44.95/-93.2/37', { origin: 'https://mngvn.github.io' }, env);
    expect(ours.headers.get('access-control-allow-origin')).toBe('https://mngvn.github.io');
    expect((await ask('/planes/44.95/-93.2/37', { origin: 'https://elsewhere.example' }, env)).status).toBe(403);
  });

  it('says so when every feed is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    const response = await ask('/planes/44.95/-93.2/37');
    expect(response.status).toBe(502);
    expect((await response.json()).error).toMatch(/No aircraft feed answered/);
  });
});

describe('what the relay passes on', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('keeps only the fields the map reads', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(FEED), { status: 200 })));
    const body = await (await ask('/planes/44.95/-93.2/37')).json();
    expect(body.ac[0]).toEqual({ hex: 'a095aa', flight: 'EDV5350 ', lat: 44.87, lon: -93.17, alt_baro: 1050, seen_pos: 0.2 });
  });

  it('answers a crowd from one fetch, with the clock moved on by how long it was held', async () => {
    vi.useFakeTimers({ now: 1_791_140_619_000, toFake: ['Date'] });
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(FEED), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    await ask('/planes/44.95/-93.2/37');
    vi.setSystemTime(1_791_140_622_000);
    const second = await (await ask('/planes/44.95/-93.2/37')).json();
    expect(fetch).toHaveBeenCalledTimes(1);
    // The feed keeps time in milliseconds: three seconds on.
    expect(second.now).toBe(FEED.now + 3000);
    // Past the five seconds, it asks again.
    vi.setSystemTime(1_791_140_625_500);
    await ask('/planes/44.95/-93.2/37');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe('finding one aircraft', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['/find/callsign/dal1554', 'https://opendata.adsb.fi/api/v2/callsign/DAL1554'],
    ['/find/reg/G-XLEB', 'https://opendata.adsb.fi/api/v2/registration/G-XLEB'],
    ['/find/hex/A095AA', 'https://opendata.adsb.fi/api/v2/hex/a095aa'],
  ])('%s', async (path, asked) => {
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(FEED), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const response = await ask(path);
    expect(response.status).toBe(200);
    expect(fetch.mock.calls[0][0]).toBe(asked);
    expect(readPlanes(await response.json()).planes).toHaveLength(1);
  });

  it('refuses anything that is not a name', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect((await ask('/find/callsign/..%2F..%2Fsecret')).status).toBe(404);
    expect((await ask('/find/type/B738')).status).toBe(404);
    expect((await ask('/find/hex/zzzzzz')).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('emergencies', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gathers the three codes, once a minute however many ask', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000 });
    const fetch = vi.fn(async (url: string) =>
      new Response(JSON.stringify({ ...FEED, ac: url.endsWith('7500') ? [] : FEED.ac }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetch);
    const both = Promise.all([ask('/emergencies'), ask('/emergencies')]);
    await vi.advanceTimersByTimeAsync(5_000);
    const [first] = await both;
    expect((await first.json()).ac).toHaveLength(2);
    expect(fetch.mock.calls.map((c) => c[0].slice(-4)).sort()).toEqual(['7500', '7600', '7700']);
    await ask('/emergencies');
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

describe('going easy on the feeds', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('spaces out requests to one feed', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000 });
    const times: number[] = [];
    vi.stubGlobal('fetch', vi.fn(async () => {
      times.push(Date.now());
      return new Response(JSON.stringify(FEED), { status: 200 });
    }));
    const all = Promise.all([ask('/planes/44.95/-93.2/37'), ask('/planes/41.88/-87.63/37'), ask('/planes/51.5/-0.1/37')]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await all).every((r) => r.status === 200)).toBe(true);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(1000);
    expect(times[2] - times[1]).toBeGreaterThanOrEqual(1000);
  });

  it('waits a moment and tries again when both say too many requests', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000 });
    const fetch = vi.fn(async () =>
      fetch.mock.calls.length <= 2 ? new Response('', { status: 429 }) : new Response(JSON.stringify(FEED), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetch);
    const pending = ask('/find/callsign/EDV5350');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3_000);
    expect((await pending).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('gives the last answer, honestly aged, while the feeds are down', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000, toFake: ['Date'] });
    let up = true;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(up ? JSON.stringify(FEED) : '', { status: up ? 200 : 503 })));
    await ask('/planes/44.95/-93.2/37');
    up = false;
    vi.setSystemTime(1_791_140_640_000);
    const held = await ask('/planes/44.95/-93.2/37');
    expect(held.status).toBe(200);
    expect((await held.json()).now).toBe(FEED.now + 30_000);
    vi.setSystemTime(1_791_140_675_000);
    expect((await ask('/planes/44.95/-93.2/37')).status).toBe(502);
  });
});

describe('the relay as a stream', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Reads what a stream has sent so far, as events. */
  async function events(reader: ReadableStreamDefaultReader<Uint8Array>, count: number) {
    const decoder = new TextDecoder();
    const found: { event: string; data: any }[] = [];
    let text = '';
    while (found.length < count) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      const blocks = text.split('\n\n');
      text = blocks.pop() ?? '';
      for (const block of blocks) {
        const data = /^data: (.*)$/m.exec(block);
        if (data) found.push({ event: /^event: (.*)$/m.exec(block)?.[1] ?? 'message', data: JSON.parse(data[1]) });
      }
    }
    return found;
  }

  it('sends the sky at once, then again every fifteen seconds, for one request', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000 });
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(FEED), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const response = await ask('/planes/44.95/-93.2/37?stream=1', { origin: 'https://mngvn.github.io' });
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    const reader = response.body!.getReader();
    const [first] = await events(reader, 1);
    expect(readPlanes(first.data).planes[0].callsign).toBe('EDV5350');
    expect(first.data.source).toBe('adsb.fi');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await events(reader, 3)).toHaveLength(3);
    expect(fetch).toHaveBeenCalledTimes(4);
    // The page going away stops the relay asking the feed.
    await reader.cancel();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('serves every listener from one request to the feed each beat', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000 });
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(FEED), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const readers = [];
    for (let i = 0; i < 5; i++) {
      readers.push((await ask('/planes/44.95/-93.2/37?stream=1')).body!.getReader());
      // People arrive when they arrive, not on the beat.
      await vi.advanceTimersByTimeAsync(700);
    }
    await vi.advanceTimersByTimeAsync(60_000);
    for (const reader of readers) expect((await events(reader, 4)).length).toBe(4);
    // One at the start, shared while fresh, then one a beat: not five a beat.
    expect(fetch.mock.calls.length).toBeLessThanOrEqual(6);
    await Promise.all(readers.map((reader) => reader.cancel()));
  });

  it('says when the feeds are down, and carries on', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000 });
    let up = false;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(up ? JSON.stringify(FEED) : '', { status: up ? 200 : 503 })));
    const reader = (await ask('/planes/44.95/-93.2/37?stream=1')).body!.getReader();
    const [problem] = await events(reader, 1);
    expect(problem.event).toBe('problem');
    expect(problem.data.error).toMatch(/No aircraft feed answered/);
    up = true;
    await vi.advanceTimersByTimeAsync(15_000);
    const [next] = await events(reader, 1);
    expect(next.event).toBe('message');
    await reader.cancel();
  });

  it('ends a stream after half an hour, so the page opens a fresh one', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000 });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(FEED), { status: 200 })));
    const reader = (await ask('/planes/44.95/-93.2/37?stream=1')).body!.getReader();
    await vi.advanceTimersByTimeAsync(31 * 60_000);
    const all = await events(reader, 1000);
    expect(all[all.length - 1].event).toBe('bye');
    expect(all.length).toBeGreaterThan(100);
  });

  it('keeps to the feed that works rather than waiting on the one that does not', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes('adsb.fi') ? new Response('', { status: 503 }) : new Response(JSON.stringify(FEED), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetch);
    await ask('/planes/44.95/-93.2/37');
    await ask('/planes/41.88/-87.63/37');
    expect(fetch.mock.calls.map((c) => (String(c[0]).includes('adsb.lol') ? 'lol' : 'fi'))).toEqual(['fi', 'lol', 'lol']);
  });

  it('is under the same origin rule as a poll', async () => {
    const env = { ALLOWED_ORIGINS: 'https://mngvn.github.io' };
    expect((await ask('/planes/44.95/-93.2/37?stream=1', { origin: 'https://elsewhere.example' }, env)).status).toBe(403);
  });
});

describe('allowances', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const KEYS = { FLYITALYADSB_KEY: 'secret-1', ADSB_LOL_KEY: 'secret-2' };
  type Init = { headers: Record<string, string> };

  it('asks the feed it has a key for first, in kilometres, and sends each key only to its own feed', async () => {
    const fetch = vi.fn(async (url: string, _init: Init) => (url.includes('adsb.lol') ? Response.json(FEED) : new Response('', { status: 500 })));
    vi.stubGlobal('fetch', fetch);
    expect((await (await ask('/planes/44.95/-93.2/100', {}, KEYS)).json()).source).toBe('adsb.lol');
    expect(fetch.mock.calls.map(([url, init]) => [url, init.headers['x-api-key']])).toEqual([
      ['https://api.flyitalyadsb.com/v2/lat/44.95/lon/-93.20/dist/185', 'secret-1'],
      ['https://opendata.adsb.fi/api/v2/lat/44.95/lon/-93.20/dist/100', undefined],
      ['https://api.adsb.lol/v2/point/44.95/-93.20/100', 'secret-2'],
    ]);
  });

  it('takes "not found" from it to mean nobody by that name', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    const response = await ask('/find/callsign/DAL1', {}, KEYS);
    expect(response.status).toBe(200);
    expect((await response.json()).ac).toEqual([]);
  });

  it('says which key was refused, without repeating it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })));
    const { error } = await (await ask('/planes/44.95/-93.2/37', {}, KEYS)).json();
    expect(error).toContain('flyitalyadsb answered 401 (check FLYITALYADSB_KEY)');
    expect(error).not.toContain('secret');
  });

  it('leaves alone a feed that is out for the day, and still tries the other', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000 });
    const out = { status: 429, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '25434' } };
    const fetch = vi.fn(async (url: string) => (url.includes('adsb.lol') ? new Response('', out) : new Response('', { status: 503 })));
    vi.stubGlobal('fetch', fetch);
    const asked = () => fetch.mock.calls.filter(([url]) => url.includes('adsb.lol')).length;
    await ask('/planes/44.95/-93.2/37');
    expect(asked()).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    const { error } = await (await ask('/planes/44.95/-93.2/37')).json();
    expect(error).toMatch(/adsb\.lol is out of requests, trying again in 14 min/);
    expect(asked()).toBe(1);
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    await ask('/planes/44.95/-93.2/37');
    expect(asked()).toBe(2);
  });

  it('goes back to the better feed after a while on another', async () => {
    vi.useFakeTimers({ now: 1_791_140_610_000 });
    let up = false;
    const fetch = vi.fn(async (url: string) => (url.includes('flyitaly') && !up ? new Response('', { status: 500 }) : Response.json(FEED)));
    vi.stubGlobal('fetch', fetch);
    const source = async () => (await (await ask('/planes/44.95/-93.2/37', {}, KEYS)).json()).source;
    expect(await source()).toBe('adsb.fi');
    up = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await source()).toBe('adsb.fi');
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(await source()).toBe('flyitalyadsb');
  });
});
