// WebHID transport layer for Durgod K100 Magnetic (VID: 0x0416, PID: 0x7372, MI_02)

class K100HidController {
  constructor() {
    this.device = null;
    this.onStatusChange = null;
    this.onLog = null;
    this.VID = 0x0416;
    this.PID = 0x7372;
    this.USAGE_PAGE = 0xff1b;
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

    // Request device matching Durgod K100 vendor interface (0xFF1B) or general VID/PID
    const devices = await navigator.hid.requestDevice({
      filters: [
        { vendorId: this.VID, productId: this.PID, usagePage: this.USAGE_PAGE },
        { vendorId: this.VID, productId: this.PID }
      ]
    });

    if (!devices || devices.length === 0) {
      throw new Error("No device selected.");
    }

    const target = this._pickInterface(devices) || devices[0];
    await this._openDevice(target);
  }

  _pickInterface(devices) {
    return (
      devices.find(
        (d) =>
          d.vendorId === this.VID &&
          d.productId === this.PID &&
          d.collections?.some((c) => c.usagePage === this.USAGE_PAGE)
      ) ||
      devices.find((d) => d.vendorId === this.VID && d.productId === this.PID)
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

    this.setStatus(true, `${this.device.productName || "Durgod K100"} (MI_02)`);
    this.log(`Connected to ${this.device.productName || "Durgod K100"} [0416:7372]`, "ok");
  }

  async disconnect() {
    if (this.device) {
      try { await this.device.close(); } catch (_) {}
      this.device = null;
    }
    this.setStatus(false, "Disconnected");
  }

  /**
   * Builds a 64-byte switch configuration packet:
   * Header: 01 21 00 00 00 18 0D
   * Bytes 7..28: Key bitmask (bitIndex = y * 8 + x)
   * Byte 29: Actuation Point (1..40 => 0.1..4.0 mm)
   * Byte 30: Reset Floor (0x13 = 19)
   * Byte 31: Rapid Trigger Press (1..20 => 0.1..2.0 mm)
   * Byte 32: Rapid Trigger Release (1..20 => 0.1..2.0 mm)
   */
  buildSwitchPacket(keys, settings) {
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
    const pkt = this.buildSwitchPacket(keys, settings);
    const hexPreview = Array.from(pkt.slice(0, 34))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(" ");

    if (!this.device || !this.device.opened) {
      this.log(`[DRY RUN] ${keys.length} key(s) -> ${hexPreview}`, "info");
      return hexPreview;
    }

    // Report ID 0x00 is passed as first argument to sendReport
    await this.device.sendReport(0x00, pkt);
    this.log(`Flashed ${keys.length} key(s) | AP=${settings.ap.toFixed(1)}mm RT=${settings.rtEnabled ? `${settings.rtPress.toFixed(1)}/${settings.rtRelease.toFixed(1)}mm` : "OFF"}`, "ok");
    return hexPreview;
  }

  async flashProfile(keyMap, keyConfigs) {
    // Group keys with identical switch settings to minimize USB packets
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
