// WebHID transport layer for Durgod K100 Magnetic (VID: 0x0416, PID: 0x7372, MI_02)

class K100HidController {
  constructor() {
    this.device = null;
    this.onStatusChange = null;
    this.onLog = null;
    this.VID = 0x0416;
    this.PID = 0x7372;
    this.USAGE_PAGE = 0xff1b;
    this.reportId = 0x01;
    this.expectedPayloadLen = 63; // 64 bytes total on wire including 1-byte Report ID (0x01)
  }

  log(msg, type = "info") {
    console.log(`[K100 HID] ${msg}`);
    if (this.onLog) this.onLog(msg, type);
  }

  setStatus(connected, label) {
    if (this.onStatusChange) this.onStatusChange(connected, label);
  }

  isSupported() {
    return typeof navigator !== "undefined" && "hid" in navigator;
  }

  async autoReconnect() {
    if (!this.isSupported()) return false;
    try {
      const devices = await navigator.hid.getDevices();
      const target = this._pickInterface(devices);
      if (target) {
        await this._openDevice(target);
        return true;
      }
    } catch (e) {
      this.log(`Auto-reconnect skipped: ${e.message}`, "warn");
    }
    return false;
  }

  async connect() {
    if (!this.isSupported()) {
      throw new Error("WebHID is not supported in this browser. Use Chrome, Edge, or Brave.");
    }

    const devices = await navigator.hid.requestDevice({
      filters: [
        { vendorId: this.VID, productId: this.PID, usagePage: this.USAGE_PAGE }
      ]
    });

    if (!devices || devices.length === 0) {
      throw new Error("No device selected.");
    }

    const target = this._pickInterface(devices) || devices[0];
    await this._openDevice(target);
  }

  _pickInterface(devices) {
    return devices.find(
      (d) =>
        d.vendorId === this.VID &&
        d.productId === this.PID &&
        d.collections?.some((c) => c.usagePage === this.USAGE_PAGE)
    );
  }

  async _openDevice(device) {
    if (this.device && this.device.opened && this.device !== device) {
      try { await this.device.close(); } catch (_) {}
    }
    this.device = device;
    if (!this.device.opened) {
      await this.device.open();
    }

    navigator.hid.addEventListener("disconnect", (e) => {
      if (e.device === this.device) {
        this.device = null;
        this.setStatus(false, "Disconnected");
        this.log("Keyboard disconnected.", "warn");
      }
    });

    const col =
      this.device.collections?.find((c) => c.usagePage === this.USAGE_PAGE) ||
      this.device.collections?.[0];
    const up = col ? `0x${col.usagePage.toString(16)}` : "unknown";

    if (col?.outputReports?.length > 0) {
      const rep = col.outputReports[0];
      this.reportId = rep.reportId ?? 0x01;
      // Calculate exact payload length in bytes from descriptor items
      const totalBits = (rep.items || []).reduce(
        (sum, item) => sum + (item.reportSize || 0) * (item.reportCount || 0),
        0
      );
      if (totalBits > 0) {
        this.expectedPayloadLen = Math.ceil(totalBits / 8);
      }
    }

    this.setStatus(true, `${this.device.productName || "Durgod K100"} (${up})`);
    this.log(
      `Connected [0416:7372] UsagePage=${up} | reportId=0x${this.reportId.toString(16)} payload=${this.expectedPayloadLen}B`,
      "ok"
    );
  }

  async disconnect() {
    if (this.device) {
      try { await this.device.close(); } catch (_) {}
      this.device = null;
    }
    this.setStatus(false, "Disconnected");
  }

  /**
   * Builds full 64-byte frame where byte[0] is Report ID (0x01):
   * [0..6]: 01 21 00 00 00 18 0D
   * [7..28]: Key bitmask (bitIndex = y * 8 + x)
   * [29]: Actuation Point (1..40 => 0.1..4.0 mm)
   * [30]: Reset Floor (0x13 = 19)
   * [31]: Rapid Trigger Press (1..20 => 0.1..2.0 mm)
   * [32]: Rapid Trigger Release (1..20 => 0.1..2.0 mm)
   */
  buildFullFrame(keys, settings) {
    const pkt = new Uint8Array(64);
    pkt.set([0x01, 0x21, 0x00, 0x00, 0x00, 0x18, 0x0d], 0);

    for (const k of keys) {
      this._setMatrixBit(pkt, k.x, k.y);
      if (Array.isArray(k.extraCells)) {
        for (const [ex, ey] of k.extraCells) {
          this._setMatrixBit(pkt, ex, ey);
        }
      }
    }

    const apByte = Math.max(1, Math.min(40, Math.round(settings.ap * 10)));
    const rtPressByte = settings.rtEnabled
      ? Math.max(1, Math.min(20, Math.round(settings.rtPress * 10)))
      : 0x00;
    const rtReleaseByte = settings.rtEnabled
      ? Math.max(1, Math.min(20, Math.round(settings.rtRelease * 10)))
      : 0x00;

    pkt[29] = apByte;
    pkt[30] = 0x13;
    pkt[31] = rtPressByte;
    pkt[32] = rtReleaseByte;

    return pkt;
  }

  _setMatrixBit(pkt, x, y) {
    const bitIdx = y * 8 + x;
    const byteOffset = 7 + (bitIdx >> 3);
    if (byteOffset >= 7 && byteOffset <= 28) {
      pkt[byteOffset] |= 1 << (bitIdx & 7);
    }
  }

  async sendSwitchConfig(keys, settings) {
    if (!keys || keys.length === 0) return null;
    const fullFrame = this.buildFullFrame(keys, settings);
    const hexPreview = Array.from(fullFrame.slice(0, 34))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(" ");

    if (!this.device || !this.device.opened) {
      this.log(`[DRY RUN] ${keys.length} key(s) -> ${hexPreview}`, "info");
      return hexPreview;
    }

    // WebHID sendReport prepends reportId (0x01) automatically, so pass bytes [1..63] (63 bytes)
    const payload =
      this.reportId === fullFrame[0]
        ? fullFrame.slice(1, 1 + this.expectedPayloadLen)
        : fullFrame.slice(0, this.expectedPayloadLen);

    await this.device.sendReport(this.reportId, payload);

    this.log(
      `Flashed ${keys.length} key(s) | AP=${settings.ap.toFixed(1)}mm RT=${
        settings.rtEnabled
          ? `${settings.rtPress.toFixed(1)}/${settings.rtRelease.toFixed(1)}mm`
          : "OFF"
      }`,
      "ok"
    );
    return hexPreview;
  }

  async flashProfile(keyMap, keyConfigs) {
    const buckets = new Map();
    for (const k of keyMap) {
      const cfg = keyConfigs[k.id];
      const sig = `${cfg.ap.toFixed(1)}|${cfg.rtEnabled ? 1 : 0}|${cfg.rtPress.toFixed(1)}|${cfg.rtRelease.toFixed(1)}`;
      if (!buckets.has(sig)) {
        buckets.set(sig, { cfg, keys: [] });
      }
      buckets.get(sig).keys.push(k);
    }

    for (const { cfg, keys } of buckets.values()) {
      await this.sendSwitchConfig(keys, cfg);
      await new Promise((r) => setTimeout(r, 15));
    }
  }
}
