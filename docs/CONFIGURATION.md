# Configuration reference

Everything is set with environment variables, normally in `.env` (see `.env.example`).

| Variable | Required | Meaning |
| --- | --- | --- |
| `SESSION_SECRET` | **yes** | Random string, 32+ characters, signs the login cookie. `openssl rand -hex 32`. The app exits at start-up if it is missing or too short. |
| `APP_PASSWORD` | yes (first login) | Password of the super admin until you change it in the UI. |
| `SUPER_USERNAME` | no (`admin`) | Name of the super admin. |
| `COOKIE_SECURE` | no (`false`) | Set `true` when served over HTTPS. |
| `RP_ID`, `RP_ORIGIN` | for passkeys behind a domain | Host name and full origin the browser uses, e.g. `cloud.example.com` / `https://cloud.example.com`. |
| `APP_PORT`, `BIND_ADDR` | no | Published port and address (default `127.0.0.1:3000`). |
| `PVE_HOST`, `PVE_PORT` | yes | Proxmox address and API port (8006). |
| `PVE_TOKEN_ID`, `PVE_TOKEN_SECRET` | yes | API token, see [PROXMOX-SETUP](PROXMOX-SETUP.md). |
| `PVE_NODE` | no | Node name; defaults to the first node. |
| `PVE_SSH_USER`, `PVE_SSH_KEY_FILE`, `PVE_SSH_PORT`, `PVE_SSH_HOST` | yes (user, key) | SSH to the Proxmox host. `PVE_SSH_HOST` defaults to `PVE_HOST`. |
| `PUID`, `PGID` | no (1000) | User id the container runs as; must be able to read the key and write `./data`. |
| `ILO_HOST`, `ILO_USER`, `ILO_PASSWORD`, `ILO_PORT` | no | HP iLO 3. Leave `ILO_HOST` empty to hide all iLO features. Start the bridge with `--profile ilo`. |
| `FWD_HOST`, `FWD_SSH_USER`, `FWD_SSH_KEY_B64`, `FWD_SSH_PORT`, `FWD_SSH_HOST`, `FWD_TS_HOST` | no | Public-port relay, see [RELAY](RELAY.md). Leave empty to disable. |
| `ALERT_STALE_BACKUP_DAYS` | no (`7`) | A VM with no backup newer than this raises an alert. |
| `DATA_DIR` | no (`/data`) | Where the app keeps its state (set by compose). |

## Data folder (`./data`)
`users.json` (admins, password hashes, passkeys), `audit.log`, `state.json` (detected IPs), `alerts.json`, `snapsched.json`, `quotas.json`, `forwards.json`.
It contains password hashes: keep it private and include it in your backups.
