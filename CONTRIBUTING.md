# Contributing

Thanks for helping! Bug reports, ideas, docs and code are all welcome.

## Quick start for development
```bash
git clone https://github.com/horapusa-lk/hora-pusa-cloud.git && cd hora-pusa-cloud
cp .env.example .env            # fill in PVE_HOST, PVE_TOKEN_*, SESSION_SECRET …
cd web && npm ci
npm run dev                     # http://localhost:3000  (needs a reachable Proxmox VE to be useful)
npx tsc --noEmit                # type check
npm run build                   # production build
```
No Proxmox at hand? Use the fake one in [`tools/demo-pve`](tools/demo-pve/README.md).
The project is a single Next.js 15 app (`web/`) plus two optional parts: `ilo-gateway/` (HP iLO 3 bridge) and `relay/` (public-port relay).
`docs/ARCHITECTURE.md` explains how the pieces fit.

## Pull requests
* Keep a change focused; describe *why* in the PR text and how you tested it (ideally against a throw-away Proxmox).
* `npx tsc --noEmit` and `npm run build` must pass (CI runs them).
* Match the surrounding style. UI text should be plain and friendly: many users are not sysadmins.
* **Never commit secrets** (`.env`, keys, tokens, `./data`). CI and `.gitignore` help, but double-check your diff.
* Anything that changes the VMs of other people (delete, stop, resize…) must go through the permission checks in `web/src/lib/authz.ts` and the ownership checks in `web/src/lib/owner.ts`.

## Reporting bugs
Open an issue with what you did, what you expected, what happened, your Proxmox version and the app version. Remove IPs, tokens and passwords from logs.
For security problems use the private route in `SECURITY.md`.
