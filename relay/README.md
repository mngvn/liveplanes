# The aircraft relay

adsb.lol and adsb.fi do not let web pages read them directly, so a small server
fetches positions, and airport weather, and passes them on. It is one file with
no dependencies, and runs on any Node host or a computer at home. It also runs on
Deno Deploy ([`deno.js`](deno.js)), which is reported to be closing in 2027.

Running liveplanes on your own machine with `npm run dev` or `npm start` already
includes it. The rest of this page is for the published site.

## Set one up on Render, free

1. Sign up at <https://render.com> with GitHub.
2. **New → Web Service**, and connect `mngvn/liveplanes`.
3. Root Directory `relay`, Start Command `node node-server.js`, Instance Type
   Free. Leave the rest.
4. When it says **Live**, open its address with `/planes/44.95/-93.23/40` on the
   end. `"ac":[` means it works. `{"error": …}` names each feed and why it
   refused: `429` is too many requests, `403` is blocked.

If it says `429`, that is expected: see the next part.

Free Render services sleep after 15 quiet minutes and take about a minute to
wake, so the first visit after a while is slow.

## Give it a key

adsb.fi and adsb.lol work without a key but limit each address that asks:
adsb.lol to 500 requests a day. Free hosts share their addresses between many
customers, so that is often used up by someone else, and the relay answers
`429`. A key gives it an allowance of its own.

1. Get a free key from [FlyItalyADSB](https://flyitalyadsb.com/data/api/). It
   covers the whole world, and its free plan was 30 requests a minute and
   300,000 a month in December 2026.
2. On Render, open the service → **Environment**, add `FLYITALYADSB_KEY` with the
   key as its value, and save. It redeploys by itself.

Keep the key there. It must not go in `PLANES_URL` or this repository, both of
which end up public.

## Point the site at it

1. Open <https://github.com/mngvn/liveplanes/settings/variables/actions> and set
   `PLANES_URL` to the relay's address with `/planes/{lat}/{lon}/{radius}` on
   the end, braces and all:

   ```
   https://<your-relay>.onrender.com/planes/{lat}/{lon}/{radius}
   ```

   Two relays, separated by a space, work too. The first is preferred, and the
   next is used when it fails.
2. Run the **pages** workflow from the Actions tab.

To try a relay without rebuilding, run this in the browser's console on the site
and reload:

```js
localStorage.setItem('liveplanes.planesUrl', 'https://<your-relay>/planes/{lat}/{lon}/{radius}')
```

## Settings

| Variable | |
| --- | --- |
| `ALLOWED_ORIGINS` | Sites allowed to use the relay, e.g. `https://mngvn.github.io`. Anyone, when unset. |
| `FLYITALYADSB_KEY` | Uses FlyItalyADSB first, with this key |
| `ADSB_LOL_KEY` | Raises adsb.lol's daily limit |
| `PORT` | For `node-server.js`. 8787 when unset. |

To run it on a computer at home, `node relay/node-server.js`, and give it a
public address with something like
[Tailscale Funnel](https://tailscale.com/kb/1223/funnel).

## What it answers

| Path | |
| --- | --- |
| `/planes/{lat}/{lon}/{radius}` | Aircraft within `radius` nautical miles, up to 250 |
| `…?stream=1` | The same, sent again every 15 seconds down one connection |
| `/find/callsign/{callsign}`, `/find/reg/{tail number}`, `/find/hex/{address}` | One aircraft, anywhere |
| `/emergencies` | Everyone squawking 7500, 7600 or 7700 |
| `/weather/{ICAO}` | The latest METAR and TAF at an airport |

The feeds turn away anyone who asks too often, so the relay spaces out its
requests, leaves a feed that is out of requests alone for as long as it asks, shares answers between visitors, and gives the last answer, marked
with its age, for up to a minute when both feeds refuse.

Cloudflare Workers can run `planes-worker.js`, but adsb.lol rate-limits
Cloudflare's shared servers and adsb.fi blocks them, so use another host.

A home computer has an address of its own, so there the feeds usually work
without a key.
