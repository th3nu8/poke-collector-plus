# Poke Collector Plus

Scan, value, grade and collect Pokémon cards, and find them near you. One Node file, a SQLite database, no packages to install.

## Run it

Needs Node 22.13 or newer.

    sudo bash install.sh   # from this folder, or from dist/server in the repo

It listens on `127.0.0.1:3377`. In your Cloudflare tunnel, add a public hostname that points to `http://127.0.0.1:3377`. The camera and location only work over https, which the tunnel gives you. **Open it and create your account right away: the first account needs no invite.**

Settings are in `/opt/poke-collector-plus/.env`. After a change: `systemctl restart poke-collector-plus`. To update, unzip the new version and run `install.sh` again. Your data stays in `/var/lib/poke-collector-plus`; back up that folder.

## Where things come from

| What | Source | How often |
| --- | --- | --- |
| Prices | TCGCSV (TCGplayer market prices, near mint) | once a day |
| Card pictures | pokemontcg.io, Scrydex, TCGdex | once per card, then kept |
| Stores | OpenStreetMap through public Overpass servers, or Photon when those are full | once a week per area |
| Card shop stock | product lists the shops publish on Shopify or WooCommerce sites | every 30 minutes while someone looks |
| Best Buy and Kroger stock | their official APIs, with your free keys in `.env` | every 30 to 60 minutes while someone looks |
| Local listings | eBay Browse API, if you add keys | each search |

The public Overpass server is meant for light use. If many people join, set `OVERPASS_URL` to your own (several can be listed with commas).

If the Nearby tab fails, `journalctl -u poke-collector-plus -n 50 --no-pager` shows which service refused.
Scanning and grading run on the phone. Photos are private to the account that took them. Your location is sent to your own server only; the map server gets an area rounded to about 3 miles, and map pictures load from OpenStreetMap. The phone apps get everything, map pictures included, through your server.

Unofficial fan app, not connected to Nintendo, Creatures, GAME FREAK or The Pokémon Company.
