# Hora Pusa Cloud

**A friendly, self-hosted web console for your own Proxmox VE server.** Create a Windows or Linux VM in a few clicks,
share the server with other people (each with their own permissions and limits), and get told when something goes wrong.
It runs as two small Docker containers next to your Proxmox host and talks to it through the normal Proxmox API.

> Built for home labs, small teams and classrooms that want a simple "cloud" on a single server, without learning every Proxmox screen.
> Not affiliated with Proxmox Server Solutions GmbH.

![Hora Pusa Cloud dashboard](docs/images/dashboard.png)

## Screenshots

<sub>All screenshots show made-up demo data from the built-in [demo server](tools/demo-pve/README.md). Dark and light themes, and phones, are supported.</sub>

| | |
| --- | --- |
| **Create a machine** – pick an OS card and a size<br>![Create a machine](docs/images/create-vm.png) | **Your machines** – start, stop, console, bulk actions<br>![VM list](docs/images/vm-list.png) |
| **One machine** – graphs, tags, notes, public access<br>![VM summary](docs/images/vm-summary.png) | **Hardware** – resize, add disks, network cards<br>![Hardware](docs/images/vm-hardware-disks.png) |
| **Backups** – coverage, schedules, retention<br>![Backups](docs/images/backups.png) | **Snapshots** – manual and automatic<br>![Snapshots](docs/images/vm-snapshots.png) |
| **Share safely** – admins, permissions, limits, activity log<br>![Admins](docs/images/admins.png) | **Alerts** – problems found on your server<br>![Alerts](docs/images/alerts.png) |
| **Storage & ISOs** – download installers onto the server<br>![Storage](docs/images/storage.png) | **Ctrl+K search** – jump to any machine or page<br>![Search](docs/images/search.png) |

<table>
  <tr>
    <td><b>Light theme</b><br><img src="docs/images/dashboard-light.png" alt="Light theme dashboard" width="520"></td>
    <td><b>On your phone</b><br><img src="docs/images/mobile-vm-list.png" alt="Phone: machine list" width="200"> <img src="docs/images/mobile-dashboard.png" alt="Phone: dashboard" width="200"></td>
  </tr>
</table>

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
* [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md) · [Changelog](CHANGELOG.md)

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
