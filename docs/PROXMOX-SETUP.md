# Preparing Proxmox VE

Hora Pusa Cloud needs two things on the Proxmox host: an **API token** and **SSH access with a key**.

## 1. API token
1. In the Proxmox web UI: **Datacenter → Permissions → API Tokens → Add**.
2. User: `root@pam` (simple) or a dedicated user with the **Administrator** role (recommended for shared servers).
3. Token ID: e.g. `hora-pusa`. **Untick "Privilege Separation"** so the token has the same rights as its user.
4. Copy the secret (it is shown once) into `.env`:
   ```
   PVE_TOKEN_ID=root@pam!hora-pusa
   PVE_TOKEN_SECRET=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
   ```
The app performs many kinds of actions (create/delete VMs, storage, backups, network reads), so a restricted role is only practical
if you test every feature you plan to use. Per-person limits are done inside the app (permissions page), not with Proxmox roles.

## 2. SSH key
The app uses SSH to download ISOs/cloud images with `aria2c` on the host, build Windows answer ISOs (`genisoimage`), write cloud-init snippets,
detect guest IP addresses (ARP scan), read disk and memory health, and place files in the storage directories.
```bash
ssh-keygen -t ed25519 -f ~/.ssh/hora_pusa -N ""
ssh-copy-id -i ~/.ssh/hora_pusa.pub root@<proxmox-host>
```
Set `PVE_SSH_KEY_FILE=~/.ssh/hora_pusa` (the private key is mounted read-only into the container) and `PVE_SSH_USER=root`.

## 3. Packages on the Proxmox host
```bash
apt update && apt install -y aria2 genisoimage smartmontools
```
(`smartmontools` is already present on most installs.)

## 4. Storage
* VM disks need a storage with content type **Disk image** (for example `local-lvm`).
* ISOs, cloud images and templates go to a directory storage such as `local` (content **ISO image**, **Import**, **Snippets**, **Container template**).
  The app enables "Snippets" on `local` by itself when it needs it.

## 5. Network
The app needs to reach `https://<PVE_HOST>:8006` and `ssh <PVE_HOST>:22` from wherever the container runs.
