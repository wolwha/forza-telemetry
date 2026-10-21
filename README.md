# FH6 Electron Overlay — Sample UI

A compact, transparent desktop overlay styled for placement near a racing game's mini-map. It uses fixed sample telemetry only; no Forza Horizon 6 or UDP connection is included.

## Run it

1. Install [Node.js LTS](https://nodejs.org/) if it is not installed.
2. Open a terminal in this project folder and run `npm install`.
3. Start the overlay with `npm run dev`. Electron starts its own local Vite server on an available port and then opens the overlay, so it does not conflict with an existing local development server.

## Create a Windows installer (.exe)

Run `npm run package:win`. This creates a 64-bit NSIS installer in `outputs/release`. Run the installer and then launch **FH6 Telemetry Overlay** from the Start menu. Code signing is not configured for this sample, so Windows may show an unknown-publisher warning when the installer is shared with other PCs.

The overlay starts near its most recently saved position and size. Press **F10** to unlock edit mode, then drag the panel to move it or drag the striped lower-right handle to resize it; press **F10** again to lock it. The HUD scales proportionally as its window changes size, so the compact layout remains intact. While locked, the window ignores mouse input, allowing clicks to pass through to the game. Its position and size are saved automatically in Electron's per-user settings folder.

## Connect Forza Horizon 6 Data Out

The app listens on UDP port `20440` by default. In FH6, open **Settings → HUD and Gameplay → Data Out**, switch it on, set IP Address to `127.0.0.1`, and set the port to `20440`. If Windows asks, allow the app through the firewall on private networks.

When packets arrive, the header changes from `SAMPLE DATA` to `FH6 LIVE`. The HUD uses `AccelerationX` and `AccelerationZ` for lateral/longitudinal G. Stress is a derived score from absolute combined tyre slip; FH6 does not expose a literal tyre-load field, so the Load meter represents normalized suspension compression.

To choose another port, set `FH6_PORT` before launching. For example in PowerShell: `$env:FH6_PORT=20440; npm run dev`. Do not use ports 5200–5300, which FH6 reserves for its outgoing socket.

## Notes

- The four tyre cards are intentionally sample values: FL 62/28, FR 94/35, RL 47/18, RR 73/19 (stress/load).
- Use borderless/windowed game mode when testing an always-on-top overlay. Exclusive fullscreen behavior can vary by game and GPU settings.
- `npm run build` creates the Vite renderer build. For a distributable installer later, add a packager such as electron-builder.
