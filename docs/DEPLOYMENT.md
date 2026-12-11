# Deployment

## HTTPS
The login cookie and your Proxmox control must not travel unencrypted. Pick one:
* **Reverse proxy** (Caddy, nginx, Traefik) in front of `127.0.0.1:3000`. Caddy example: `cloud.example.com { reverse_proxy 127.0.0.1:3000 }`.
* **Cloudflare Tunnel** or **Tailscale Funnel/Serve** pointing at `http://127.0.0.1:3000` – no open ports needed.
Then set `COOKIE_SECURE=true`, and for passkeys `RP_ID=cloud.example.com` and `RP_ORIGIN=https://cloud.example.com`.
The console WebSocket uses the same port (`/console`), so one route is enough; make sure your proxy allows WebSocket upgrades.

## Updating
```bash
docker compose pull && docker compose up -d      # prebuilt images
# or, from source:
git pull && docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```
Your data in `./data` is kept. Pin a version with `HPC_TAG=1.0.0` in `.env` if you do not want `latest`.

## Backups of the app itself
Copy `./data` (users, passkeys, schedules, quotas) regularly. VMs are backed up by Proxmox (use the Backups page).

## Running more than one instance
Not supported: the state is in local files and in-memory jobs.

## Hardening checklist
* `SESSION_SECRET` random, `APP_PASSWORD` strong, passkeys added, `COOKIE_SECURE=true`.
* `BIND_ADDR=127.0.0.1` and a proxy/tunnel with TLS (only use `0.0.0.0` on a trusted LAN).
* Dedicated Proxmox token; restrict who can reach port 8006 and SSH.
* Keep `.env` and `./data` readable only by the account that runs Docker.
