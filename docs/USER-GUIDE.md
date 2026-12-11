# User guide

A tour of every page, followed by recipes for common jobs. New here? Do [GETTING-STARTED.md](GETTING-STARTED.md) first.
Words you do not know are explained in the [glossary](GLOSSARY.md).

> **What you can see depends on your permissions.** The *super admin* sees everything. Other admins only see the pages and buttons the super admin ticked for them,
> and only the machines they created themselves.

## The top bar (on every page)

| Button | What it does |
| --- | --- |
| 🔍 **Search** (or press **Ctrl+K** / **⌘K**) | Type a few letters of a VM name or a page name and jump straight to it. |
| 🔔 **Bell** | Problems found on your server right now (failed or missing backups, full storage, failing disk, memory trouble, hardware warnings). The number is how many. The **X** hides one alert until it fixes itself and comes back; **Hide all** hides them all; the refresh icon checks again now. Alerts disappear on their own when the cause is gone. |
| Your name | Change your password and add or remove **passkeys** (log in with fingerprint / face / PIN). |
| Sun/moon | Light or dark theme. |
| Red/orange **banner** at the very top | Appears if the app cannot reach Proxmox (or the iLO). It checks again by itself; **Retry** checks right now. |

## Dashboard
Live graphs of the server (CPU, memory, network, load), how many machines are running, storage use and the latest tasks. Good for a quick "is everything fine?" look.

## VMs & Containers
The list of all your machines with status, IP address, CPU, memory and uptime.

* **Start / Shutdown / Reboot** – *Shutdown* asks the operating system politely to switch off (like pressing the power button). **Force stop** (red) cuts the power at once, like pulling the plug – use it only when a machine is frozen.
* **Console** – opens the machine's screen and keyboard in a new browser tab.
* **Tick the boxes** at the left to select several machines, then use the bar that appears: **Start**, **Shut down** or **Snapshot** them all at once.
* **Filter** box and **Show templates** (templates are the hidden "master copies" the app builds; you normally never touch them).
* **Re-check IPs** looks up the IP addresses again (they are also refreshed every 5 minutes).
* A padlock 🔒 row is another admin's machine: you cannot see or change it.

Click a machine's **name** to open its page, which has five tabs:

### Summary
Status, uptime, CPU/memory graphs, its IP address, the **Public access** card (public SSH/RDP ports, only if you set up the [relay](RELAY.md)) and **Tags & notes**. Tags are labels such as `work` or `school` (add the tag `nobackup` to stop the "no recent backup" alert for a machine you do not back up). Notes are free text for yourself.
At the top you also have **Start, Shutdown, Reboot, Pause/Resume, Force stop, Console**. *Pause* freezes the machine in memory; *Resume* continues exactly where it stopped.

### Hardware
* **Resize** – change CPU cores and memory. For a running VM the change is saved and applied after the next reboot (a yellow note offers *Reboot now*). Containers change immediately. **Disks can only be made bigger, never smaller**: type the new total size in GB next to the disk and press *Resize*. After growing a disk you must also grow the partition **inside** the operating system (see the recipe below).
* **Disks** – shows every disk. **Add a disk**: choose size, storage and type, press *Add disk* (works even while the VM runs). **Detach** removes a disk from the machine but keeps its data as an "unused" disk; **Delete permanently** removes an unused disk for good. The system (boot) disk cannot be detached.
* **Network** – the machine's network cards, an optional **speed limit** (Mbit/s) and VLAN.
* **Configuration** – the raw settings and an **Edit** button (name, start at boot).

### Snapshots
A snapshot saves the machine's state so you can go back after a failed update. **Take a snapshot** (name + description), **Roll back** (everything since is lost!) or delete.
**Automatic snapshots**: tick *Switched on*, choose *every hour / 6 hours / day / week* and how many to *keep*; the app takes them for you and deletes only its own old `auto-…` snapshots. Snapshots use disk space and are not a replacement for backups.

### Backups
Back up this machine now, or restore a backup (as a **new** machine). Backups of all machines are managed on the **Backups** page.

### Danger zone
**Clone** (make a copy) and **Delete** (permanent!). Deleting also removes the machine's public ports.

## Create VM
Choose the kind of machine, pick a size, press **Create**.

1. **Windows / Linux / Containers / Other** – the big cards at the top. *Other* installs from any ISO you choose.
2. **Pick the system** – distro cards (Ubuntu, Debian, Kali, Rocky, Alma, Fedora, CentOS Stream, Arch, …) or Windows 10/11/Server.
3. **Size** – *Small/Medium/Large/X-Large* in **Simple** mode, or exact values in **Advanced** (cores, memory, disk, storage, network bridge, speed limit, VLAN, second network card, fixed IP, SSH keys…).
4. **Extra disks** – optional empty disks in addition to the system disk (up to 8). Containers mount them at `/mnt/disk0`, `/mnt/disk1`…; in a VM they appear empty – format them inside.
5. **Create.** You see each step. At the end the page shows the **login** (user name + password) – **copy it, you need it**.

**Fast mode (templates):** the first machine of each system builds a template (a few minutes for Linux, 15–40 minutes for Windows). After that, new machines are copies and ready in about a minute. The **Storage & ISOs** page lists the templates that exist and lets you build or rebuild them in advance; tick *Show templates* on the VM list to see the hidden master copies.

### Windows machines
* **Windows 10 / 11 / Server** come from Microsoft's free **evaluation** ISOs (90 days, no key). They are installed automatically; you get a user (`rdpadmin`) and a generated password, and can connect with Remote Desktop.
* **Your own Windows ISO** (for example a multi-edition ISO with Windows 11 Pro): put the ISO on a storage of the Proxmox server (Storage & ISOs → download from a URL, or upload it in Proxmox) and use **Other / ISO** to install by hand, or add a catalog entry in `web/src/lib/catalog.ts` (see the *Windows 11 Pro* entry for an example) to get the automatic install and fast clones. A Pro edition installed with the generic setup key is *not activated* until you enter your own key.
* New **SCSI/VirtIO** disks need the VirtIO drivers inside Windows; if a new disk does not appear, add it as **SATA**.

## Storage & ISOs
See what is on each storage (ISOs, backups, container templates, disks) and **download installer files straight onto the server** by pasting a URL (it downloads on the server, not through your computer). You can delete files you no longer need.

## Backups
* **Backup coverage** – a table of every machine with the date of its newest backup (green = recent, amber = older than 7 days, red = never).
* **Back up now** – pick a machine and a storage. **Schedule job** creates a recurring job (a *systemd calendar* text such as `daily`, `sun 02:00`, `mon..fri 23:30`).
* **Scheduled jobs** – ▶ run now, ✎ edit schedule, mode (*snapshot* keeps the VM running) and how many backups to **keep** (last / daily / weekly / monthly); old ones are deleted automatically. 🗑 deletes the job.
* **Backup archives** – the files. 🔓/🔒 **protects** a backup from being deleted or pruned. *Restore* creates a new machine from it.
> A snapshot is not a backup. Put backups on a **different disk** than your VMs if you can.

## Network
The server's network interfaces and bridges, each machine's network cards (with speed limits) and DNS.

## Host / Node
Information about the Proxmox server itself: CPU, memory, disks and their health, available updates, services, and (carefully!) **restart or shut down the whole server**.

## Tasks & Logs
Everything the server did recently (starts, backups, clones…). Click a task to read its log. Useful when something failed.

## Users & Permissions
Proxmox's *own* accounts, roles and access rules. Most people never need this page – use **Admins & access** below instead.

## Connections
Shows whether the app can reach Proxmox (and iLO, if used) and the IP addresses it has stored for your machines.

## Admins & access (super admin only)
Share the server without giving anyone the Proxmox password.
* **Create admin** – a name, a password and the **permissions** (tick boxes or use a preset: *Read-only*, *Operator*, *VM builder*, *Everything*). Changes apply immediately.
* An admin only sees machines **they created**. The super admin can change a machine's owner in the VM list.
* **Limits** (click the permissions of an admin): the most VMs, CPU cores, memory and disk that person may own in total. Empty box = no limit. Checked when creating, cloning, restoring and resizing. *Limits are enforced by this app only.*
* Reset passwords, disable or delete admins.
* **Activity log** – who did what and when; filter it and **Export CSV**.

## iLO 3 (optional)
Only for HP ProLiant servers with iLO 3 (set `ILO_HOST`). Power on/off the physical server, temperatures, fans, power supplies, event log.

---

# Recipes

### Give a friend their own space
1. **Admins & access → Create admin.** Choose the preset **VM builder** (they can create and run machines, but not delete other people's or manage storage).
2. Click the number under *Permissions* → set **Limits** (e.g. 2 VMs, 4 cores, 8 GB memory, 100 GB disk) → *Save limits*.
3. Send them the address, their user name and password. They will only see their own machines.

### Add a second disk to a running VM
VM page → **Hardware → Disks** → enter the size → **Add disk**. Then, inside the machine:
* Windows: right-click Start → *Disk Management* → the new disk shows as "Not initialized" → *Initialize*, then create a *New Simple Volume*.
* Linux: `lsblk` to find it (e.g. `sdb`), then `sudo mkfs.ext4 /dev/sdb && sudo mkdir /data && sudo mount /dev/sdb /data`.

### Make a disk bigger and use the new space
1. VM page → **Hardware → Resize** → type the new total size next to the disk → **Resize**.
2. Inside the machine:
   * Windows: *Disk Management* → right-click **C:** → *Extend Volume*. If *Extend* is greyed out, a **recovery partition** sits between C: and the new space; it must be removed or moved first (ask for help in an issue – it is a Windows limitation, not this app).
   * Linux: `sudo growpart /dev/sda 1 && sudo resize2fs /dev/sda1` (ext4) or `sudo xfs_growfs /` (XFS).

### Never lose a machine
1. **Backups → Back up now**, then **Schedule job** with `daily` and keep e.g. `last 3, weekly 4`.
2. Watch the **Backup coverage** table and the 🔔 bell – both warn you about machines without a recent backup.
3. Once in a while test a restore.

### Free up memory when the server is slow
The bell warns when memory is above 93 %. VMs together should not be given more memory than the server has. Shut down machines you are not using, or lower their memory in **Hardware → Resize**.
