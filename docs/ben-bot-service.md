# Running the BEN service

BEN ([`lorserker/ben`](https://github.com/lorserker/ben)) is an open-source bridge engine that uses neural networks. Signed-in players can choose it for their custom bots in solo, and for bot seats at online tables, once this service runs and ContractPlay knows its address. Since 2026-12-31 it runs on the owner's Ubuntu machine: see [The current setup](#the-current-setup). The Docker instructions after that are for a rented server, and have not been tested. Background, results and BEN's HTTP contract are in the [plan](superpowers/plans/2026-11-27-ben-bot-engine.md).

BEN is under GPL-3.0. Run it unmodified, as a separate service. ContractPlay does not include or distribute it.

**Version in use: 0.9.0.10.**

## The current setup

An Intel N95 mini PC (4 cores, 7 GB of memory) with Ubuntu 26.10, reached over [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel). No Docker, and no router ports opened. Everything is in `~/ben-service`:

| Part | What it is |
|---|---|
| `ben/`, `dotnet/` | BEN 0.9.0.10, unmodified, and the .NET runtime its card play uses |
| `python/`, `venv/` | Its own Python 3.12, because Ubuntu 26.10 has only 3.14 |
| `openssl3/` | Ubuntu's `libssl3t64` package, unpacked. .NET 10 did not find Ubuntu 26.10's OpenSSL 4: BEN bid normally, then crashed on the first card. It gets no automatic updates, and only this machine's own BEN uses it |
| `caddy`, `Caddyfile`, `key.env` | The key check, and the key (readable only by the owner) |

Two user services, `ben` (port 8085) and `ben-gate` (port 8086), listen only on the machine itself, restart after a crash, and start at boot without anyone signing in (`loginctl enable-linger`). Funnel passes public HTTPS requests to `ben-gate`, and is remembered across restarts:

```sh
sudo tailscale funnel --bg 8086
```

**Tailscale signs a machine out after 180 days** unless you choose **Disable key expiry** for it on the [Machines](https://console.tailscale.com/admin/machines) page. The machine must also never sleep: `sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target`.

Everyday commands, run on the machine:

```sh
systemctl --user status ben ben-gate   # are they running?
systemctl --user restart ben           # takes about 40 seconds
journalctl --user -u ben -n 50         # what BEN last did
tailscale funnel status                # is the public address on?
```

Measured on 2026-12-31 by repeating 28 real requests from online hands:

| Requests at the same moment | Typical | Slowest |
|---|---|---|
| 1 | 1.0 s | 3.9 s |
| 2 | 1.9 s | 4.8 s |
| 3 | 2.7 s | 5.9 s |

The public address adds a few tenths of a second. These requests came from short auctions. **Long auctions are slower:** in a slam auction (1♦–1♠–3♦–3♠–4♦–4NT–5♠–6♦) the later bids took 3 to 5 seconds and the last one 8, every time. The machine's performance power setting made no difference. ContractPlay waits 12 seconds (`BEN_WAIT_MS`; 7 before 0.1.91), so one table has room to spare, but two tables bidding slams at the same moment could still pass the limit.

## A rented server

- 64-bit Intel or AMD: the full image is not published for ARM.
- 4 processors and 8 GB of memory. One BEN process peaked at 2.4 GB in the trial, so 4 GB should work but leaves little room.
- 20 GB of disk. No graphics card.
- A hostname that points to the server, for HTTPS.
- Only SSH and HTTPS (ports 22, 80 and 443) open to the internet. Port 80 is for the certificate.

## Start BEN

With Docker:

```sh
docker run -d --name ben --restart unless-stopped --memory 4g -p 127.0.0.1:8085:8085 \
  ghcr.io/lorserker/ben-play:0.9.0.10 \
  python3 gameapi.py --host 0.0.0.0 --allowed-hosts "localhost,127.0.0.1" --nolimit True --record False
```

- `127.0.0.1:8085:8085` keeps BEN off the internet: only the HTTPS proxy on the same server reaches it.
- `--nolimit True` turns off BEN's own limit for each address. Every request comes from ContractPlay's Worker, which has its own limit for each account.
- `--record False` keeps BEN from logging the hands it is asked about.

The download is about 2 GB. BEN takes up to a minute to start. Then `curl http://127.0.0.1:8085/` lists the systems it plays.

## HTTPS and the key

Make a long random key, for example with `openssl rand -hex 32`. Put a proxy in front that refuses any request without it. With [Caddy](https://caddyserver.com/docs/caddyfile), which gets the certificate itself:

```caddy
ben.example.com {
	@allowed header X-ContractPlay-Key "THE-KEY"
	handle @allowed {
		reverse_proxy 127.0.0.1:8085 {
			header_up Host localhost
		}
	}
	handle {
		respond 403
	}
}
```

BEN answers only the hosts it is told to allow, which is why the proxy sends `localhost`.

Check from another computer. The first must answer 403, the second a bid:

```sh
curl -i "https://ben.example.com/"
curl -H "X-ContractPlay-Key: THE-KEY" "https://ben.example.com/bid?hand=AK97543.K.T3.AK7&seat=S&dealer=E&vul=None&ctx=P&ourSystem=SAYC&theirSystem=SAYC"
```

## Connect ContractPlay

```sh
pnpm --filter @contractplay/server exec wrangler secret put BEN_API_KEY
pnpm --filter @contractplay/server exec wrangler secret put BEN_API_URL
```

`BEN_API_URL` is `https://ben.example.com`, without a slash at the end. Set it last: it is what makes the setting appear. Then sign in, choose **BEN (beta)** under **Custom bots play with**, and play a hand. At an online table, choose **BEN (beta)** for a bot seat.

If BEN is slow or down, the built-in bots play those turns, and after two failures in a row the page (or the online table) leaves BEN alone for a minute. Players see no error, so check the service itself now and then.

For local development, put both values in the git-ignored `apps/server/.dev.vars`.

## Update BEN

Read its release notes, start the new version, and repeat the checks above. Bid systems are asked for by name (`SAYC`, `BEN-21GF`, `BBA-21GF`), so check that `/` still lists them. Then change the version in this file, and `BEN_ENGINE_VERSION` in `packages/benchmark/src/profiles.ts` with a new BEN profile version, because ratings compare only while the engine stays the same. To see whether a new version is really stronger, repeat the match in the plan.

## Remove BEN

```sh
pnpm --filter @contractplay/server exec wrangler secret delete BEN_API_URL
```

The setting disappears, and the built-in bots play for anyone who had chosen BEN.
