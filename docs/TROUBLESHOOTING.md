# Troubleshooting

First, always look at the logs – they usually say what is wrong:
```bash
docker compose logs --tail 100 web
```

## The app will not start
| Message / sign | Fix |
| --- | --- |
| `FATAL: SESSION_SECRET must be set…` | In `.env` set `SESSION_SECRET=` to a long random text: run `openssl rand -hex 32` and paste the result. Then `docker compose up -d`. |
| Container restarts again and again | `docker compose logs web` shows why. Often a typo in `.env` (no spaces around `=`, no quotes needed). |
| "port is already allocated" | Something else uses port 3000. Change `APP_PORT=3001` in `.env` and start again. |
| `permission denied` writing `/data` | The `data` folder must belong to the user in `PUID/PGID`. Run `id -u; id -g`, put those numbers in `.env`, then `sudo chown -R $(id -u):$(id -g) data`. |
| `no configuration file provided` | You are in the wrong folder. `cd` into the `hora-pusa-cloud` folder (the one with `docker-compose.yml`). |

## I cannot log in
* The first login is the username `admin` (or your `SUPER_USERNAME`) and the `APP_PASSWORD` from `.env`. If you changed the password in the app, `APP_PASSWORD` no longer applies.
* "Too many attempts": wait a minute.
* Lost the super-admin password: stop the app, delete `data/users.json` (this also removes other admins and passkeys!), start again and use `APP_PASSWORD`.
* Passkeys do nothing: they only work on the exact address you use in the browser. Behind a domain set `RP_ID` and `RP_ORIGIN` ([CONFIGURATION.md](CONFIGURATION.md)) and use HTTPS.
* You are logged out all the time behind HTTPS: set `COOKIE_SECURE=true`. If you use plain `http://`, keep it `false`, otherwise the browser drops the cookie.

## "Proxmox is not responding" (red/orange banner)
* The app cannot open `https://PVE_HOST:8006`. Check `PVE_HOST` in `.env` and that the computer running Docker can reach it: `curl -k https://<PVE_HOST>:8006`.
* A short blip on a slow or relayed network can show the banner briefly; it clears on its own.
* Wrong or expired API token: Proxmox answers *401*. Create a new token ([PROXMOX-SETUP.md](PROXMOX-SETUP.md)) and update `.env`, then `docker compose up -d`.

## Creating a machine fails
| Symptom | Likely cause and fix |
| --- | --- |
| "Permission denied (publickey)" / SSH errors | The key is not authorised on Proxmox. Redo `ssh-copy-id`, and check that `PVE_SSH_KEY_FILE` points to the **private** key (without `.pub`). |
| Download fails or is "not a valid disk image" | The vendor changed the URL, or the server has no internet. Open the Proxmox shell and try `curl -I <url>`. Make sure `aria2` is installed. |
| "No space left" | Check **Storage & ISOs** (or the bell). Delete old ISOs/backups. |
| Windows build never finishes (shows "Product key" or setup screen) | Open the VM's **Console** while it builds and look. A screen waiting for input means the answer file did not match that ISO; open an issue with a screenshot. |
| New Linux machine has no IP address | The guest agent installs on first boot and needs internet access from the VM. Wait a minute, press **Re-check IPs**, and check the VM's network bridge. |
| Template build for an OS fails | Show templates → delete the half-made `tpl-…` machine (check it is not running) and try again. |

## Console does not open
* The console uses a WebSocket on the same port. Behind a reverse proxy, enable WebSocket support (nginx: `proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";`).
* The machine must be **running**.
* You need the *console* permission.

## A disk problem inside the machine
* **New disk not visible in Windows** – SCSI/VirtIO needs the VirtIO driver. Add the disk as **SATA**, or install the virtio-win drivers.
* **Cannot extend C: after growing the disk** – a recovery partition is in the way, see the [user guide](USER-GUIDE.md#make-a-disk-bigger-and-use-the-new-space).
* **A VM will not shut down** – it may be frozen. Use **Force stop** (like pulling the plug), then start it again.

## The server is slow or machines freeze
Look at the 🔔 bell and the Dashboard. If memory is near 100 % and swap is full, the machines together are promised more RAM than the server has. Shut some down or lower their memory.

## Still stuck?
Open an issue on GitHub with: what you did, what you expected, what happened, your Proxmox version and the output of `docker compose logs --tail 100 web` – **with passwords, tokens and public IP addresses removed.**
