# K100 Utility

Open-source, zero-bloat WebHID configurator for **Durgod K100 Magnetic (HE)** keyboards (`VID: 0416`, `PID: 7372`), inspired by Wootility.

No background services, no `witmodSdk.dll`, no installation required — works directly in Chromium-based browsers (Chrome, Edge, Brave, Opera) over WebHID, or offline as a standalone local HTML file.

## Features

<img width="1885" height="908" alt="image" src="https://github.com/user-attachments/assets/1bc960df-13e5-4e79-a112-048be03839cb" />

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

## ⚠️ Development Status: Waiting Room for Durgod's Reply (Afterword)

While working on an update for **BetterDurgodK100** and reverse-engineering the keyboard's HID protocol, I accidentally soft-bricked my own **Durgod K100 Magnetic**. Development is temporarily on hold until the board is revived.

Below is a full technical breakdown of what happened—both as a heads-up so nobody repeats the same mistake, and to document the current state of the project.

### What Happened

* **Device:** Durgod K100 Magnetic (wired TKL, **Nuvoton M484** MCU, **Witmod** OEM platform, internal model name `K100HERGB`).
* **Normal USB ID:** `VID_0416&PID_7372`
* **Current USB ID (Bootloader):** `VID_0416&PID_3F01`

While probing and testing undocumented HID commands, the keyboard entered USB bootloader mode (**ISP / Bootloader**, `PID_3F01`). One of the test packets carrying command `0x0C` hit the ISP write handler as block zero (`0x0000`) and overwrote the start of the main firmware (**APROM** — the ARM Cortex-M4 vector table and image header).

The bootloader itself (**LDROM**) is completely alive: it responds over USB and reboots cleanly on the standard firmware-completion command, but on every boot it detects a corrupted APROM and stays forced in recovery mode (`PID_3F01`).

### Reverse-Engineering Findings

To try recovering the board myself, I analyzed the official **DURGOD Engine (`V_2.03.01` from Dec 12, 2023)** software and `witmodSdk.dll`:

1. **The flashing protocol is fully recovered.** From `CWitmodHid_FirmwareUpgrade`, I extracted the exact ISP packet structure: 64-byte HID packets (Report ID `0x01`, command `0x0C`), firmware sent in 48-byte chunks with bitwise-inverted bytes (`~byte`), and the final reboot-to-APROM packet `[0x01, 0x0C, 0x01, 0xFF, 0xFF, 0x32]`. Flashing an image back can even be done directly from a browser via WebHID.
2. **The official driver does not bundle firmware for the K100 Magnetic.** Inspecting `DURGOD.exe` imports in Ghidra and unpacking its Qt resources confirmed that the app is completely offline (`Qt5Network.dll` is linked solely for `QLocalServer` / `QLocalSocket` single-instance locking), and **`K100HERGB.bin`** was never embedded in this build—its resources only contain firmware for another model (`KC66RGB.bin`) plus a few `.ufw` files for wireless keyboards.
3. **No public dump is available.** So far, no original `K100HERGB.bin` image for the wired K100 Magnetic has been found on GitHub or community forums.

> [!WARNING]
> **Warning for anyone poking at the K100 Magnetic protocol:**
> * Do not blindly send commands `0x0C` or `0x0D` to `0416:7372` / `0416:3F01` unless you already have a backup `.bin` firmware file on hand.
> * Do not flash `KC66RGB.bin` from `DURGOD.exe` resources or dumps from other `0416:7372` / M484 boards (`MK2087HERGB`, `MS87HERGB`, etc.) onto the K100 Magnetic—different matrix routing and Hall-effect sensor pinouts can cost you USB access to `PID_3F01` or damage MCU pins.

### What's Next (The Waiting Room)

Requests have been submitted to **Durgod Support** and the retailer (**DNS**) asking for the original **`K100HERGB.bin`** firmware image or a standalone Firmware Recovery Tool targeting `PID_3F01`.

**As soon as I get my hands on the firmware, I will publish it right here in this repository** along with a working recovery script and guide for reviving boards stuck in `PID_3F01`, so any K100 Magnetic owner can easily unbrick their keyboard—and development of **BetterDurgodK100** will continue.

> [!NOTE]
> **Have the file? You can save the project!**
> If you have the original `K100HERGB.bin`, a standalone Firmware Updater from Durgod Support, a newer driver release (newer than `V_2.03.01`) that includes this file, or an APROM dump from a wired Durgod K100 Magnetic—please open an **Issue** or post in the repository discussions.

## License

MIT License


