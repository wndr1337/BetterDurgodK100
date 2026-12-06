// WebHID transport layer for Durgod K100 Magnetic (VID: 0x0416, PID: 0x7372, MI_02)

class K100HidController {
  constructor() {
    this.device = null;
    this.onStatusChange = null;
    this.onLog = null;
    this.VID = 0x0416;
    this.PID = 0x7372;
    this.USAGE_PAGE = 0xff1b;
    this.transportMode = "output"; // "output" | "feature"
    this.reportId = 0x00;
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

    console.log("[K100 HID] Collections:", this.device.collections);

    // Detect whether the firmware exposes Output or Feature reports and grab the exact reportId
    if (col?.outputReports?.length > 0) {
      this.transportMode = "output";
      this.reportId = col.outputReports[0].reportId ?? 0x00;
    } else if (col?.featureReports?.length > 0) {
      this.transportMode = "feature";
      this.reportId = col.featureReports[0].reportId ?? 0x00;
    } else {
      this.transportMode = "output";
      this.reportId = 0x00;
    }

    this.setStatus(true, `${this.device.productName || "Durgod K100"} (${up})`);
    this.log(
      `Connected [0416:7372] UsagePage=${up} | mode=${this.transportMode} id=0x${this.reportId.toString(16)}`,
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

    try {
      if (this.transportMode === "feature") {
        await this.device.sendFeatureReport(this.reportId, pkt);
      } else {
        await this.device.sendReport(this.reportId, pkt);
      }
    } catch (err) {
      // Fallback: if Output report is rejected by Chromium HID layer, retry as Feature report
      this.log(`Primary send (${this.transportMode}) failed (${err.message}), trying Feature report...`, "warn");
      this.transportMode = "feature";
      await this.device.sendFeatureReport(this.reportId, pkt);
    }

    this.log(
      `Flashed ${keys.length} key(s) [${this.transportMode}] | AP=${settings.ap.toFixed(1)}mm RT=${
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
