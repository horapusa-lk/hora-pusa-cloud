# Hora Pusa Cloud

[![CI](https://github.com/horapusa-lk/hora-pusa-cloud/actions/workflows/ci.yml/badge.svg)](https://github.com/horapusa-lk/hora-pusa-cloud/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/horapusa-lk/hora-pusa-cloud)](https://github.com/horapusa-lk/hora-pusa-cloud/releases)
[![Docker pulls](https://img.shields.io/docker/pulls/horapusa/hora-pusa-cloud)](https://hub.docker.com/r/horapusa/hora-pusa-cloud)

**A friendly, self-hosted web console for your own Proxmox VE server.** Create a Windows or Linux VM in a few clicks,
share the server with other people (each with their own permissions and limits), and get told when something goes wrong.
It runs as two small Docker containers next to your Proxmox host and talks to it through the normal Proxmox API.

> Built for home labs, small teams and classrooms that want a simple "cloud" on a single server, without learning every Proxmox screen.
> Not affiliated with Proxmox Server Solutions GmbH.

![Hora Pusa Cloud dashboard](docs/images/dashboard.png)

## Screenshots

<sub>All screenshots show made-up demo data from the built-in [demo server](tools/demo-pve/README.md). Click any picture to see it full size.</sub>

### Create a machine in a few clicks
Pick an operating system card and a size. Linux, Windows and containers are supported; extra disks are optional.

<img src="docs/images/create-vm.png" alt="Create a machine: choose an operating system and a size" width="100%">

### Run and watch your machines
Start, stop, open a console, or select several machines for bulk actions.

<img src="docs/images/vm-list.png" alt="List of virtual machines and containers" width="100%">

### Change hardware while it runs
Resize CPU and memory, grow or add disks, edit network cards and speed limits.

<img src="docs/images/vm-hardware-disks.png" alt="Hardware tab: resize, disks and network interfaces" width="100%">

### Never lose a machine
See which machines have a recent backup, edit schedules and retention, run a job now, protect a backup.

<img src="docs/images/backups.png" alt="Backups: coverage, scheduled jobs and archives" width="100%">

### Share your server safely
Create admins, tick exactly what each may do, set limits, and read the activity log.

<img src="docs/images/admins.png" alt="Admins and access with permissions and activity log" width="100%">

### Know when something is wrong
The bell lists problems found on your server, such as machines without a recent backup.

<img src="docs/images/alerts.png" alt="Alerts dropdown on the dashboard" width="100%">

### And more
<table>
  <tr>
    <td width="33%" valign="top"><a href="docs/images/vm-summary.png"><img src="docs/images/thumbs/vm-summary.png" alt="Machine summary" width="100%"></a><br><sub><b>One machine</b> – graphs, notes</sub></td>
    <td width="33%" valign="top"><a href="docs/images/vm-snapshots.png"><img src="docs/images/thumbs/vm-snapshots.png" alt="Snapshots" width="100%"></a><br><sub><b>Snapshots</b> – auto and manual</sub></td>
    <td width="33%" valign="top"><a href="docs/images/storage.png"><img src="docs/images/thumbs/storage.png" alt="Storage and ISOs" width="100%"></a><br><sub><b>Storage &amp; ISOs</b> – installers</sub></td>
  </tr>
  <tr>
    <td width="33%" valign="top"><a href="docs/images/search.png"><img src="docs/images/thumbs/search.png" alt="Ctrl+K search" width="100%"></a><br><sub><b>Ctrl+K</b> – search anything</sub></td>
    <td width="33%" valign="top"><a href="docs/images/dashboard-light.png"><img src="docs/images/thumbs/dashboard-light.png" alt="Light theme dashboard" width="100%"></a><br><sub><b>Light theme</b> – dashboard</sub></td>
    <td width="33%" valign="top"><a href="docs/images/vm-list-light.png"><img src="docs/images/thumbs/vm-list-light.png" alt="Light theme machine list" width="100%"></a><br><sub><b>Light theme</b> – machines</sub></td>
  </tr>
</table>

### On your phone
<p align="center">
  <a href="docs/images/mobile-vm-list.png"><img src="docs/images/mobile-vm-list.png" alt="Phone: machine list" width="260"></a>
  &nbsp;&nbsp;&nbsp;
  <a href="docs/images/mobile-dashboard.png"><img src="docs/images/mobile-dashboard.png" alt="Phone: dashboard" width="260"></a>
</p>

## What you get

| | |
| --- | --- |
| **Create machines fast** | Pick an OS card and a size. Cloud-init Linux (Ubuntu, Debian, Rocky, Alma, Fedora, CentOS Stream, Arch, Kali), unattended Windows (10, 11, Server) and LXC containers. The first time builds a template; after that each new machine is a clone that is ready in about a minute. Your own Windows ISO works too. |
| **Run them** | Start, shut down, reboot, pause, force stop; in-browser console (noVNC); snapshots, backups and restore; clone; resize CPU/RAM; grow disks; **multiple disks** per VM; network speed limits and VLANs; IP discovery; tags and notes; bulk actions; Ctrl+K search. |
| **Share it safely** | Multiple admins with 18 individual permissions; each admin only sees the machines they created; **per-admin quotas** (VMs, cores, memory, disk); passkey (WebAuthn) login; activity log with CSV export. |
| **Know when it breaks** | A notification bell checks every few minutes: failed or missing backups, full storage, failing disks, memory pressure and memory errors, hardware health. Nothing leaves your server. |
| **Protect your data** | Backup coverage table, job editor with retention, run-now, protect-from-pruning, and **automatic snapshots** that keep only the newest N. |
| **Optional extras** | HP iLO 3 hardware page (power, sensors, event log) and a WireGuard relay that gives every VM a public SSH/RDP port when your server has no public IP. |

## New to Proxmox or Docker?

Start with the **[beginner's guide](docs/GETTING-STARTED.md)** – it explains every step, from installing Docker to creating your first VM.
Stuck on a word? See the [glossary](docs/GLOSSARY.md). Looking for a button? See the [user guide](docs/USER-GUIDE.md).

**In one sentence:** [Proxmox VE](https://www.proxmox.com/en/proxmox-virtual-environment/overview) is free software that turns one computer into many virtual computers ("VMs");
Hora Pusa Cloud is a simpler web page for creating and managing them, and for letting other people use your server safely.

## Quick start (5 minutes, for people who know Docker)

You need a Proxmox VE server (developed and tested on 9.x; 8.x is untested), and a machine with Docker and Docker Compose that can reach it (the Proxmox host itself works).

1. **Prepare Proxmox** – create an API token and an SSH key for the app: [docs/PROXMOX-SETUP.md](docs/PROXMOX-SETUP.md).
2. **Configure**
   ```bash
   git clone https://github.com/horapusa-lk/hora-pusa-cloud.git
   cd hora-pusa-cloud
   cp .env.example .env
   mkdir -p data
   openssl rand -hex 32        # paste the result as SESSION_SECRET in .env
   nano .env                   # PVE_HOST, PVE_TOKEN_ID, PVE_TOKEN_SECRET, APP_PASSWORD, PVE_SSH_KEY_FILE …
   ```
3. **Run**
   ```bash
   docker compose up -d        # pulls the images from Docker Hub
   ```
   Open **http://localhost:3000** and sign in as `admin` (or your `SUPER_USERNAME`) with `APP_PASSWORD`. Change the password in the UI.

To build the images yourself instead: `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.

For anything beyond your own computer, read [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): put it behind HTTPS and set `COOKIE_SECURE=true`.

## Documentation

* **[Getting started – step by step for beginners](docs/GETTING-STARTED.md)**
* [User guide – every page and common tasks](docs/USER-GUIDE.md) · [Glossary](docs/GLOSSARY.md) · [Troubleshooting](docs/TROUBLESHOOTING.md)
* [Proxmox setup](docs/PROXMOX-SETUP.md) – API token, privileges, SSH key
* [Configuration](docs/CONFIGURATION.md) – every environment variable
* [Deployment](docs/DEPLOYMENT.md) – HTTPS, reverse proxy / tunnel, updates, backups of the app's data
* [Architecture](docs/ARCHITECTURE.md) – how it works, where the data lives, how permissions are enforced
* [Public access relay](docs/RELAY.md) – optional public SSH/RDP ports through a small VPS
* [HP iLO 3](docs/ILO.md) – optional hardware page and its legacy-TLS bridge
* [Contributing](CONTRIBUTING.md) · [Support](SUPPORT.md) · [Security policy](SECURITY.md) · [Changelog](CHANGELOG.md)

## Security in one paragraph

The app holds a Proxmox API token and an SSH key to your host, so its login protects everything. Use a long random `SESSION_SECRET`
(the app will not start without one), a strong `APP_PASSWORD`, passkeys, and HTTPS. Do not expose the port directly to the internet.
Read [SECURITY.md](SECURITY.md) before you go beyond a trusted LAN.

## Project layout

```
web/           Next.js 15 + Tailwind app (UI + API routes) and the console WebSocket gateway
ilo-gateway/   tiny Docker image that lets modern TLS talk to old HP iLO 3 firmware (optional)
relay/         scripts for the optional public-port relay VPS
docs/          documentation
```

## License

[MIT](LICENSE). Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
