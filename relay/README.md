# The aircraft relay

adsb.lol and adsb.fi do not let web pages read them directly, so a small server
fetches positions, and airport weather, and passes them on. It is one file with no dependencies, and
runs on any Node host, Deno Deploy, or a computer at home.

Running liveplanes on your own machine with `npm run dev` or `npm start` already
includes it. The rest of this page is for the published site.

## If livetrains already has relays

The relays set up for livetrains loaded their code from that repository, and the
code has moved here. **Repoint them before the change that removes planes from
livetrains is merged**, and after this repository's relay is on `main`:

- **Render:** open the service → Settings → Build & Deploy → Repository, and
  choose `mngvn/liveplanes`. Root directory `relay`, start command
  `node node-server.js`, as before.
- **Deno Deploy:** open the playground, replace its contents with
  [`deno.js`](deno.js) from here, and click Deploy.

Their addresses do not change. Copy the variable `PLANES_URL` from
[livetrains](https://github.com/mngvn/livetrains/settings/variables/actions) to
[liveplanes](https://github.com/mngvn/liveplanes/settings/variables/actions),
then run the **pages** workflow here. The livetrains one can be deleted.

A relay still on the old code works with liveplanes, but only reaches 100
nautical miles, and has no worldwide search, emergencies or airport weather.

## Set one up on Render, free

1. Sign up at <https://render.com> with GitHub.
2. **New → Web Service**, and connect `mngvn/liveplanes`.
3. Root Directory `relay`, Start Command `node node-server.js`, Instance Type
   Free. Leave the rest.
4. When it says **Live**, open its address with `/planes/44.95/-93.23/40` on the
   end. `"ac":[` means it works. `{"error": …}` names each feed and why it
   refused: `429` is too many requests, `403` is blocked.

Free Render services sleep after 15 quiet minutes and take about a minute to
wake, so the first visit after a while is slow.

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
requests, shares answers between visitors, and gives the last answer, marked
with its age, for up to a minute when both feeds refuse.

Cloudflare Workers can run `planes-worker.js`, but adsb.lol rate-limits
Cloudflare's shared servers and adsb.fi blocks them, so use another host.
