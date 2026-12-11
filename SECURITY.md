# Security policy

## Reporting a vulnerability
Please **do not open a public issue** for security problems. Use GitHub's private reporting instead:
**Security → Report a vulnerability** on this repository. Include what you found, how to reproduce it and the version.
You will get an answer within a few days; fixes are released as soon as possible and credited unless you prefer otherwise.

## What this app can do (so you can judge the risk)
Hora Pusa Cloud holds a Proxmox API token and an SSH key to your Proxmox host. Anyone who can log in as the super admin
can control every VM on that host and run commands there. Treat it like the Proxmox web interface itself:
* put it behind HTTPS (reverse proxy, Cloudflare Tunnel, Tailscale…) and set `COOKIE_SECURE=true`;
* use a long random `SESSION_SECRET` (the app refuses to start without one) and a strong `APP_PASSWORD`; add passkeys;
* never expose the port to the open internet without a proxy that adds TLS and, ideally, another layer of access control;
* use a dedicated Proxmox user/token for the app, and keep `.env` and `./data` private (they hold secrets and user hashes).

## Known limits
* TLS to Proxmox is not verified by default (self-signed certificate) and SSH host keys are not pinned – fine on a trusted LAN.
* Per-admin quotas are enforced by this app only; someone with direct Proxmox access is not held back.
* The iLO bridge speaks legacy TLS 1.0/RC4 to old HP iLO 3 firmware. It is isolated in its own container on the private compose network.
