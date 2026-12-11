# Third-party notices

Hora Pusa Cloud itself is MIT licensed (see `LICENSE`). It bundles or depends on:

| Component | Where | License |
| --- | --- | --- |
| [noVNC](https://github.com/novnc/noVNC) (browser VNC console) | `web/public/novnc/` (license text: `web/public/novnc/LICENSE.txt`) | MPL-2.0 for the core library; see that file for the other parts |
| [pako](https://github.com/nodeca/pako) (inside noVNC) | `web/public/novnc/vendor/pako/` | MIT / Zlib (`LICENSE` in that folder) |
| Brand marks of Linux distributions in `web/src/lib/icons.ts` | the create wizard | from [simple-icons](https://simpleicons.org) (CC0); the marks remain trademarks of their owners and are used only to identify the operating system |
| npm dependencies (Next.js, React, Tailwind CSS, ws, jose, ssh2, SimpleWebAuthn, lucide-react, …) | `web/package.json` | each under its own permissive license (MIT / ISC / Apache-2.0) |

"Proxmox" and "Proxmox VE" are trademarks of Proxmox Server Solutions GmbH, "HP", "ProLiant" and "iLO" of Hewlett Packard Enterprise,
"Windows" of Microsoft, and "Kali Linux" of OffSec. This project is not affiliated with or endorsed by any of them.
