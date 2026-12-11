# Changelog

## 1.0.0 – first public release
* Web UI for Proxmox VE: dashboard, VMs and containers (power, console, snapshots, backups, clone, resize, multiple disks, networking with speed limits).
* Create wizard: cloud-init Linux (Ubuntu, Debian, Rocky, Alma, Fedora, CentOS Stream, Arch, Kali), unattended Windows (10, 11, Server) and LXC, with one-time "fast templates" so new machines are clones.
* Alerts (failed backups, stale backups, full storage, disk health, memory pressure and errors, iLO health), automatic snapshots, backup job editor and coverage view.
* Multiple admins with 18 permissions, per-admin quotas, passkeys, activity log with CSV export.
* Optional: HP iLO 3 hardware page, and a WireGuard relay that gives each VM a public SSH/RDP port.
