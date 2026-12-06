# K100 Utility

Open-source, zero-bloat WebHID configurator for **Durgod K100 Magnetic (HE)** keyboards (`VID: 0416`, `PID: 7372`), inspired by Wootility.

No background services, no `witmodSdk.dll`, no installation required — works directly in Chromium-based browsers (Chrome, Edge, Brave, Opera) over WebHID, or offline as a standalone local HTML file.

## Features

- **Direct WebHID Protocol (`MI_02`, UsagePage `0xFF1B`)**: Communicates directly with the keyboard's magnetic switch controller via 64-byte HID reports.
- **Full 87-Key ANSI TKL Layout**: Complete reverse-engineered matrix mapping (`x: 0..5, y: 0..17`) with live per-key badges showing Actuation Point and Rapid Trigger state.
- **Wootility-Style Selection**:
  - Single click, `Ctrl/Cmd + Click` toggle, `Shift + Click` range select
  - **Drag-to-select lasso box** across keys
  - Quick group buttons (`WASD`, `FPS Core`, `All 87 Keys`, `Clear`)
- **Per-Key Actuation & Rapid Trigger**:
  - **Actuation Point (AP)**: `0.1 mm – 4.0 mm` (step `0.1 mm`)
  - **Rapid Trigger Press**: `0.1 mm – 2.0 mm`
  - **Rapid Trigger Release**: `0.1 mm – 2.0 mm`
  - Real-time animated stem travel preview
- **Profiles & JSON Portability**: Built-in presets (`CS2 / Valorant`, `Typing Default`, `Ultra Sensitive`), custom profile saving in `localStorage`, and 1-click JSON export/import.
- **Demo / Preview Mode**: Test and configure layouts even when the keyboard is unplugged, then flash the entire profile to hardware in one click once connected.

## Quick Start

1. **Important:** Close the official DURGOD software completely (including the system tray icon), otherwise Windows blocks exclusive access to `MI_02`.
2. Open `index.html` in Google Chrome or Microsoft Edge (or host via GitHub Pages).
3. Click **Connect K100** in the top-right corner and pick **Durgod K100 (`MI_02` / UsagePage `0xFF1B`)** in the browser popup.
4. Select keys on the board, adjust sliders, and click **Apply to Selected** (or **Flash Full Profile**).

## GitHub Pages Deployment

Since this app is pure HTML/CSS/JS with zero build steps:
1. Push this repository to GitHub.
2. Go to **Settings → Pages → Build and deployment → Source: Deploy from a branch (`main` / `/root`)**.
3. WebHID requires HTTPS — GitHub Pages automatically provides `https://<username>.github.io/<repo>/` out of the box.

## Reverse-Engineered USB HID Protocol (`0416:7372`)

- **Interface**: `MI_02`, `UsagePage: 0xFF1B`, Report Length: `64 bytes` (Report ID `0x00`)
- **Command Header**: `01 21 00 00 00 18 0D`
- **Key Bitmask (`bytes 7..28`)**:
  - Each key maps to matrix coordinates `(x, y)` where `bitIndex = y * 8 + x`
  - `packet[7 + (bitIndex >> 3)] |= (1 << (bitIndex & 7))`
- **Switch Parameters**:
  - `byte[29]`: Actuation Point in `0.1 mm` units (`1..40` → `0.1 mm – 4.0 mm`)
  - `byte[30]`: Lower deadzone / reset floor (`0x13` = `19`)
  - `byte[31]`: Rapid Trigger Press sensitivity in `0.1 mm` units (`1..20`)
  - `byte[32]`: Rapid Trigger Release sensitivity in `0.1 mm` units (`1..20`)

## License

MIT License
