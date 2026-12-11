# Getting started (for beginners)

This guide takes you from "I have a Proxmox server" to "I created my first virtual machine from a web page". It assumes **no** Docker or Linux experience.
Allow 20–30 minutes. If a word is new, look it up in the [glossary](GLOSSARY.md).

## 0. What you are building

```
  your browser  ──►  Hora Pusa Cloud (runs in Docker)  ──►  your Proxmox server
   (the web page)     keeps users, alerts, schedules          (runs the real virtual machines)
```

Hora Pusa Cloud does **not** replace Proxmox. It is a nicer, safer control panel on top of it. Proxmox keeps running your machines;
if you stop Hora Pusa Cloud, nothing happens to them.

## 1. What you need before you start

| You need | How to check |
| --- | --- |
| A **Proxmox VE** server that is installed and working (version 9 is tested) | You can open `https://<its-ip>:8006` in a browser and log in |
| Its **IP address** (for example `192.168.1.10`) | Shown on the Proxmox screen/console after boot, or in your router's device list |
| A **computer or VM that can run Docker** and is on the same network | See step 2. Linux is easiest. A Windows or Mac PC works with Docker Desktop. |
| 10 free minutes to create a key and a token | Steps 3 and 4 |

> **Tip:** it is fine to run Hora Pusa Cloud on a small Linux VM or on a separate mini-PC. Running it directly on the Proxmox host also works, but a separate machine is cleaner.

## 2. Install Docker

Docker is a program that runs ready-made software in small isolated boxes called *containers*.

* **Ubuntu / Debian / most Linux** – open a terminal and run:
  ```bash
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker $USER      # lets you use docker without sudo; log out and in again afterwards
  ```
* **Windows / Mac** – install [Docker Desktop](https://www.docker.com/products/docker-desktop/). On Windows use the WSL 2 option and run the commands below inside the Ubuntu (WSL) terminal.

Check it works:
```bash
docker --version
docker compose version
```
Both should print a version number.

## 3. Give the app permission to talk to Proxmox

You will create two things on Proxmox: an **API token** (a password-like key for the web API) and an **SSH key** (a key that lets the app run a few commands on the server).
Full details are in [PROXMOX-SETUP.md](PROXMOX-SETUP.md); here is the short version.

### 3a. API token
1. Open the Proxmox web page and log in.
2. In the left tree click **Datacenter**, then **Permissions → API Tokens → Add**.
3. **User:** `root@pam`. **Token ID:** `hora-pusa`. **Un-tick "Privilege Separation".** Click **Add**.
4. Proxmox now shows the **Secret**. **Copy it immediately** – it is shown only once. Write down:
   * Token ID: `root@pam!hora-pusa`
   * Secret: the long `xxxxxxxx-xxxx-…` text

### 3b. SSH key
On the computer where Docker runs:
```bash
ssh-keygen -t ed25519 -f ~/.ssh/hora_pusa -N ""
ssh-copy-id -i ~/.ssh/hora_pusa.pub root@192.168.1.10      # use your Proxmox IP; type the root password once
ssh -i ~/.ssh/hora_pusa root@192.168.1.10 echo works        # should print: works
```

### 3c. Two small programs on the Proxmox server
Open **Datacenter → your node → Shell** (or ssh in) and run:
```bash
apt update && apt install -y aria2 genisoimage smartmontools
```
`aria2` downloads installer files very fast, `genisoimage` builds the automatic-install disc for Windows, `smartmontools` reads disk health.

## 4. Download and configure Hora Pusa Cloud

```bash
git clone https://github.com/horapusa-lk/hora-pusa-cloud.git
cd hora-pusa-cloud
cp .env.example .env
mkdir -p data
openssl rand -hex 32
```
The last command prints a long random text. Copy it. Now open the settings file:
```bash
nano .env
```
Change these lines (use the arrow keys; save with **Ctrl+O, Enter**, quit with **Ctrl+X**):

| Line | Put here |
| --- | --- |
| `APP_PASSWORD=` | a long password you will use to log in the first time |
| `SESSION_SECRET=` | the long random text from `openssl rand -hex 32` |
| `PVE_HOST=` | your Proxmox IP, e.g. `192.168.1.10` |
| `PVE_TOKEN_ID=` | `root@pam!hora-pusa` |
| `PVE_TOKEN_SECRET=` | the secret you copied in step 3a |
| `PVE_SSH_KEY_FILE=` | `~/.ssh/hora_pusa` |
| `PUID=` / `PGID=` | the numbers printed by `id -u` and `id -g` (usually `1000`) |

Leave `ILO_HOST` empty unless you own an HP ProLiant server with iLO 3. Everything else can stay as it is.

## 5. Start it

```bash
docker compose up -d
docker compose logs -f web        # watch it start; press Ctrl+C to stop watching
```
When you see **"Ready"**, open **http://localhost:3000** (or `http://<ip-of-this-computer>:3000` from another device – for that, set `BIND_ADDR=0.0.0.0` in `.env` and run `docker compose up -d` again).

Log in with username `admin` (or your `SUPER_USERNAME`) and the `APP_PASSWORD` you chose. Then click your name at the top right → **change the password**, and optionally add a **passkey** (log in with fingerprint/face/PIN).

If something goes wrong, see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## 6. Create your first virtual machine

1. Click **Create VM** in the left menu.
2. Choose **Linux**, click the **Ubuntu** card, keep the suggested version.
3. Type a **name** (letters, digits and hyphens, e.g. `my-first-vm`). Keep **Simple** mode and a size such as *Small* or *Medium*.
4. Click **Create**. The first time for each operating system the app downloads it and builds a *template* – this takes a few minutes. You see the progress on screen.
5. When it finishes, the page shows the **login (user name and password)**. **Copy them now.**
6. Go to **VMs & Containers**, click the machine's name, and press **Console** to see its screen in your browser.

Next time you create the same operating system it takes about a minute, because the app simply copies the template.

Want Windows? Choose **Windows → Windows 11** (a 90-day evaluation from Microsoft) or use your own ISO – see the [user guide](USER-GUIDE.md#windows-machines).

## 7. Where to go next

* Learn every page: [USER-GUIDE.md](USER-GUIDE.md)
* Put it on the internet safely (HTTPS): [DEPLOYMENT.md](DEPLOYMENT.md)
* Let friends or students use your server without giving them Proxmox: **Admins & access** in the user guide
* Something not working: [TROUBLESHOOTING.md](TROUBLESHOOTING.md)
