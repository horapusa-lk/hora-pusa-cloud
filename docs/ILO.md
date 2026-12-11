# HP iLO 3 (optional)

Leave `ILO_HOST` empty if you have no HP ProLiant server with iLO – the hardware page, banner and alerts are then hidden.

If you do: set `ILO_HOST`, `ILO_USER`, `ILO_PASSWORD` in `.env` and start the bridge with `docker compose --profile ilo up -d`.
iLO 3 firmware 1.94 only speaks TLS 1.0/1.1 with RC4/3DES, which modern OpenSSL and Node refuse. The `ilo-gateway` image (Ubuntu 16.04 + socat)
accepts plain HTTP on the private compose network and forwards it over legacy TLS; nothing else uses that old crypto and the port is not published.

Findings for firmware 1.94 (the app talks to the legacy RIBCL XML API at `POST /ribcl`):
* There is no Redfish. SSH offers only diffie-hellman-group1/14-sha1.
* *iLO 3 Standard* licence: virtual media and the integrated remote console need *Advanced* (the firmware answers `0x00B0` / `0x0043`).
* `GET_ALL_USERS_INFO` is not supported; use `GET_ALL_USERS`.
* iLO answers one request at a time (1.5–16 s each), so the app serialises calls, caches them and keeps the overview warm in the background.
