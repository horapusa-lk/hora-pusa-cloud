# Demo server (fake Proxmox)

`server.cjs` is a tiny **fake Proxmox VE API** with made-up machines, storage, backups and tasks. It lets you try Hora Pusa Cloud without a Proxmox server,
develop the UI, and take screenshots (the pictures in the main README were made with it). Actions such as start, stop or create are accepted but do nothing.

> It has no security and no real data. Use it only on your own computer.

## Try it (Linux, needs Node.js 18+ and Docker)
```bash
node tools/demo-pve/server.cjs &          # fake Proxmox on https://127.0.0.1:18006  (change with DEMO_PORT=…)

docker run --rm --network host \
  -e PORT=3077 \
  -e SESSION_SECRET=$(openssl rand -hex 32) \
  -e APP_PASSWORD=demo-password-123 \
  -e PVE_HOST=127.0.0.1 -e PVE_PORT=18006 \
  -e PVE_TOKEN_ID='demo@pam!demo' -e PVE_TOKEN_SECRET=demo \
  -e DATA_DIR=/tmp/demo-data -e NODE_TLS_REJECT_UNAUTHORIZED=0 \
  horapusa/hora-pusa-cloud:latest
```
Open <http://localhost:3077> and sign in as `admin` / `demo-password-123`.

Features that need SSH to the Proxmox host (downloads, IP detection, memory-error alerts) show an error or stay empty, because there is no host behind the fake API.
