# Docker Hub texts

Paste these into the Docker Hub repository pages (Repository → General).

## `horapusa/hora-pusa-cloud`

**Short description (max 100 characters):**
```
Self-hosted web console for Proxmox VE: create VMs, share your server, get alerts.
```

**Overview (Markdown):**
````markdown
# Hora Pusa Cloud

A friendly, self-hosted web console for your own **Proxmox VE** server. Create Windows or Linux VMs in a few clicks, share the server with other people (permissions and limits per person), and get alerts when something goes wrong.

**Source, docs and screenshots:** https://github.com/horapusa-lk/hora-pusa-cloud

## Quick start
```bash
git clone https://github.com/horapusa-lk/hora-pusa-cloud.git && cd hora-pusa-cloud
cp .env.example .env && mkdir -p data      # fill in .env (see docs/GETTING-STARTED.md)
docker compose up -d                       # pulls this image
```
Then open http://localhost:3000.

## Tags
`latest` – newest release · `1.0.0` – a specific release

## Required settings
`SESSION_SECRET` (32+ random characters; the container refuses to start without it), `APP_PASSWORD`, `PVE_HOST`, `PVE_TOKEN_ID`, `PVE_TOKEN_SECRET`, and an SSH key mounted at `/run/secrets/pve_ssh_key`.
Full list: https://github.com/horapusa-lk/hora-pusa-cloud/blob/main/docs/CONFIGURATION.md

License: MIT
````

## `horapusa/hora-pusa-cloud-ilo-gateway`

**Short description:**
```
Optional bridge that lets Hora Pusa Cloud talk to old HP iLO 3 (legacy TLS 1.0 / RC4).
```
**Overview:** one paragraph, linking to https://github.com/horapusa-lk/hora-pusa-cloud/blob/main/docs/ILO.md. Only needed for HP ProLiant servers with iLO 3.
