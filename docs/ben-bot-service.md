# Running the BEN service

BEN ([`lorserker/ben`](https://github.com/lorserker/ben)) is an open-source bridge engine that uses neural networks. Signed-in players can choose it for their custom bots in solo, and for bot seats at online tables, once this service runs and ContractPlay knows its address. **It is not hosted yet.** The commands below have not been run on a rented server. On 2026-12-29 BEN ran without Docker on a PC, with ContractPlay on the same machine, and the Caddy configuration was tested there without a certificate: it refused requests without the right key. The Docker command has not been tested. Background, results and BEN's HTTP contract are in the [plan](superpowers/plans/2026-11-27-ben-bot-engine.md).

BEN is under GPL-3.0. Run it unmodified, as a separate service. ContractPlay does not include or distribute it.

**Version in use: 0.9.0.10.**

## Server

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

Read its release notes, start the new version, and repeat the checks above. Bid systems are asked for by name (`SAYC`, `BEN-21GF`, `BBA-21GF`), so check that `/` still lists them. Then change the version in this file. To see whether a new version is really stronger, repeat the match in the plan.

## Remove BEN

```sh
pnpm --filter @contractplay/server exec wrangler secret delete BEN_API_URL
```

The setting disappears, and the built-in bots play for anyone who had chosen BEN.
