# Architecture

```
 browser ──HTTPS──> reverse proxy / tunnel ──> web container (:3000)
                                                 ├─ gateway.cjs      public port; also bridges the noVNC console WebSocket at /console
                                                 └─ Next.js app      UI pages + /api routes (child process on 127.0.0.1:3001)
                                                       │
              Proxmox REST API (token) <───────────────┤
              SSH to the Proxmox host (key) <──────────┤   aria2c downloads, answer ISOs, cloud-init snippets, health probes
              iLO bridge container (optional) <────────┘   plain HTTP → legacy TLS to HP iLO 3
```

* **No database.** State is plain JSON files in `./data` (`web/src/lib/store.ts`, `users.ts`, `alerts.ts`, `snapsched.ts`, `quotas.ts`, `forwards.ts`). One container instance only.
* **Proxmox proxy.** The browser calls `/api/pve/<proxmox path>`; `web/src/app/api/pve/[...path]/route.ts` maps the call to a permission (`lib/authz.ts → pvePerms`),
  checks ownership (`lib/owner.ts → guardPve`) and quotas (`lib/quotas.ts`), writes non-GET calls to the activity log and forwards it with the API token.
* **Permissions.** 18 checkboxes (`lib/perms.ts`) are enforced on the server for every call. The super admin has everything and manages the other admins.
* **Ownership.** The creator of a VM is stored as a Proxmox tag `hpc-owner-<user>`; other admins see the VM only as a locked row. Tags starting with `hpc-` are system tags.
* **Background work.** `instrumentation.ts` starts watchers: guest IP detection (5 min), alerts (3 min, `lib/alerts.ts`), automatic snapshots (1 min, `lib/snapsched.ts`), iLO cache warmer, relay sync.
  Long operations (creating a VM, building a template) run as in-memory jobs (`lib/jobs.ts`) that the browser polls.
* **Fast templates.** `lib/fast.ts` builds a template per OS once (Linux: cloud image + guest agent; Windows: unattended install + sysprep) and then clones it
  (`lib/catalog.ts` is the OS list). Windows answer files are built in `lib/unattend.ts`.
* **Console.** noVNC is served from `web/public/novnc`; `gateway.cjs` opens the Proxmox VNC WebSocket after checking the user's cookie and permission.

## Adding an operating system
Add an entry in `web/src/lib/catalog.ts` (cloud image URL, default user, minimum disk; use `latest(...)` to get a fast template). Images shipped as
`.tar.xz` containing `disk.raw` (like Kali) are unpacked on the host by `lib/hostfs.ts` when the catalog `file` ends in `.raw`.
