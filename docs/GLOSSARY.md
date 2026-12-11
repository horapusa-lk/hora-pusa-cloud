# Glossary

| Word | Plain-English meaning |
| --- | --- |
| **Proxmox VE** | Free software you install on a server to run many virtual computers on it. It has its own web page on port 8006. |
| **VM (virtual machine)** | A whole pretend computer (own disk, memory, operating system) running inside the real server. Windows and Linux both work. |
| **Container / LXC** | A lighter kind of Linux "mini computer" that shares the server's Linux kernel. Starts in seconds, uses less memory. Linux only. |
| **Node** | One Proxmox server. Most home setups have exactly one. |
| **Guest** | A VM or container (the thing that runs *on* the server). The server itself is the *host*. |
| **Template / clone** | A template is a ready-made, never-started copy of an OS. A clone is a new machine copied from it in seconds. This app builds templates for you. |
| **ISO** | A file that is a copy of an installer disc (for example a Windows ISO). |
| **Cloud image / cloud-init** | A pre-installed Linux disk plus a way to give it a name, user and password on first boot. This is why Linux VMs are ready in a minute. |
| **Snapshot** | A saved moment of a VM that you can go back to. Lives next to the VM; not a real backup. |
| **Backup** | A full copy of a VM stored as a file, which can be restored even if the VM or disk is lost. Keep backups on a different disk when you can. |
| **Storage** | A place where Proxmox keeps things: disks of VMs (e.g. `local-lvm`) or files such as ISOs and backups (e.g. `local`). |
| **Bridge (`vmbr0`)** | A virtual network switch that connects VMs to your real network through one of the server's network cables. |
| **VLAN** | A way to separate networks on the same cable. You can ignore it unless your network uses it. |
| **API token** | A key that lets a program (this app) use the Proxmox web API, without your password. |
| **SSH / SSH key** | A secure way to run commands on another computer. A key replaces typing a password. |
| **Guest agent** | A small helper program inside a VM that tells Proxmox its IP address and lets it shut down cleanly. Linux machines made by this app get it automatically. |
| **noVNC console** | The screen and keyboard of a VM shown in your browser, like plugging in a monitor. |
| **Passkey** | Logging in with your fingerprint, face or device PIN instead of a password. |
| **Docker / Docker Compose** | Docker runs software in isolated boxes (containers). Compose starts several of them from one file (`docker-compose.yml`). |
| **`.env` file** | A text file with your private settings (passwords, addresses). Never share it or put it on GitHub. |
| **Reverse proxy / tunnel** | A front door that adds HTTPS (the padlock) in front of the app, so passwords are not sent in clear text. |
| **iLO** | The remote-management chip in HP ProLiant servers. Optional here. |
| **Quota** | A limit on what one person may use (number of VMs, CPU cores, memory, disk). |
