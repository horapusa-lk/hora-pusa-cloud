# Public access relay (optional)

If your Proxmox server is at home or behind NAT, this lets every VM get a public SSH (Linux) or RDP (Windows) port on a small VPS you rent.

```
 user -> VPS:PORT -> WireGuard (10.77.0.1 <-> 10.77.0.2) -> Proxmox host -> VM:22 / VM:3389
```

* **VPS** (any Debian/Ubuntu with a public IP): WireGuard `wg0` 10.77.0.1/24 (UDP 51820), nftables table `ip hpc` (the only thing the scripts touch),
  `/usr/local/sbin/hpc-fwd` (validates and applies rules), `hpc-nft.service` (reload at boot), a user `hpcfwd` whose SSH key may only run
  `sync | ports | status` through the forced command `hpc-fwd-ssh`. Open on the VPS firewall: TCP+UDP 1024-32767, UDP 51820, TCP 22.
* **Proxmox host**: `wg-quick@wg0` (10.77.0.2) and `/etc/wireguard/hpc-host.nft` (masquerade onto `vmbr0`). **Edit the address list** in that file:
  the tunnel must never reach your router, the Proxmox host or an iLO.
* **VPS config** `/etc/hpc/hpc.conf` (JSON, required by `hpc-fwd`):
  ```json
  { "allowed": "192.168.1.0/24", "deny": ["192.168.1.1", "192.168.1.10"] }
  ```
  `allowed` is the LAN your VMs live on; `deny` lists addresses that must stay unreachable (router, host, iLO).
* **App**: set `FWD_HOST`, `FWD_SSH_USER` and `FWD_SSH_KEY_B64` in `.env`. The app keeps the forward list in `./data/forwards.json` and pushes it to the relay
  after every change and every 30 seconds. SSH/RDP forwards are created with the VM and removed with it.
* Ports are random in 1024-32767 and only free ones are chosen.

Rollback: `systemctl disable --now wg-quick@wg0` on the host, `nft delete table ip hpc` on the VPS, remove the `FWD_*` lines from `.env`.
The scripts here are a starting point – review them before you rely on them for a public service.
