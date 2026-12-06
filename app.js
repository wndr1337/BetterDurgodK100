(() => {
  const UNIT = 52;
  const GAP = 5;
  const STORAGE_KEY = "k100_utility_custom_profile_v1";

  const hid = new K100HidController();
  const selectedIds = new Set(["W", "A", "S", "D"]);
  let lastClickedId = "W";

  // Per-key configuration map: id -> { ap, rtEnabled, rtPress, rtRelease }
  const keyConfigs = {};

  const PRESETS = {
    cs2: (id) => {
      const core = new Set(["W", "A", "S", "D", "LShift", "LCtrl", "Space"]);
      if (core.has(id)) {
        return { ap: 0.2, rtEnabled: true, rtPress: 0.1, rtRelease: 0.1 };
      }
      return { ap: 1.8, rtEnabled: false, rtPress: 0.5, rtRelease: 0.5 };
    },
    typing: () => ({ ap: 2.0, rtEnabled: false, rtPress: 0.5, rtRelease: 0.5 }),
    hairtrigger: () => ({ ap: 0.1, rtEnabled: true, rtPress: 0.1, rtRelease: 0.1 })
  };

  function applyPresetToMemory(presetName) {
    if (presetName === "custom") {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          for (const k of K100_KEYMAP) {
            keyConfigs[k.id] = parsed[k.id] || PRESETS.typing(k.id);
          }
          return;
        } catch (_) {}
      }
      presetName = "cs2";
    }
    const fn = PRESETS[presetName] || PRESETS.cs2;
    for (const k of K100_KEYMAP) {
      keyConfigs[k.id] = { ...fn(k.id) };
    }
  }

  function saveCustomToStorage() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keyConfigs));
  }

  // DOM Elements
  const chassis = document.getElementById("keyboardChassis");
  const selCountEl = document.getElementById("selCount");
  const sliderAp = document.getElementById("sliderAp");
  const sliderRtPress = document.getElementById("sliderRtPress");
  const sliderRtRelease = document.getElementById("sliderRtRelease");
  const chkRt = document.getElementById("chkRt");
  const rtControls = document.getElementById("rtControls");
  const chkInstantApply = document.getElementById("chkInstantApply");

  const valAp = document.getElementById("valAp");
  const valRtPress = document.getElementById("valRtPress");
  const valRtRelease = document.getElementById("valRtRelease");

  const vizStem = document.getElementById("vizStem");
  const vizApLine = document.getElementById("vizApLine");
  const vizRtBand = document.getElementById("vizRtBand");
  const vizApText = document.getElementById("vizApText");
  const vizRtPressText = document.getElementById("vizRtPressText");
  const vizRtRelText = document.getElementById("vizRtRelText");

  const keyElements = new Map();

  function renderKeyboard() {
    chassis.innerHTML = "";
    keyElements.clear();

    for (const k of K100_KEYMAP) {
      const el = document.createElement("div");
      el.className = "keycap";
      el.dataset.id = k.id;
      el.style.left = `${10 + k.col * UNIT}px`;
      el.style.top = `${10 + k.row * UNIT}px`;
      el.style.width = `${k.w * UNIT - GAP}px`;
      el.style.height = `${UNIT - GAP}px`;

      el.innerHTML = `
        <div class="key-top">
          <span class="key-label">${k.label}</span>
          <span class="key-rt-dot"></span>
        </div>
        <div class="key-bottom">
          <span class="key-ap">2.0</span>
          <span class="key-rt"></span>
        </div>
      `;

      el.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();

        if (e.ctrlKey || e.metaKey) {
          if (selectedIds.has(k.id)) selectedIds.delete(k.id);
          else selectedIds.add(k.id);
        } else if (e.shiftKey && lastClickedId) {
          const idx1 = K100_KEYMAP.findIndex((item) => item.id === lastClickedId);
          const idx2 = K100_KEYMAP.findIndex((item) => item.id === k.id);
          const [start, end] = idx1 < idx2 ? [idx1, idx2] : [idx2, idx1];
          for (let i = start; i <= end; i++) selectedIds.add(K100_KEYMAP[i].id);
        } else {
          selectedIds.clear();
          selectedIds.add(k.id);
        }
        lastClickedId = k.id;
        syncSlidersFromSelection();
        refreshKeyCaps();
      });

      chassis.appendChild(el);
      keyElements.set(k.id, el);
    }
  }

  function refreshKeyCaps() {
    selCountEl.textContent = selectedIds.size;
    for (const k of K100_KEYMAP) {
      const el = keyElements.get(k.id);
      const cfg = keyConfigs[k.id];
      if (!el || !cfg) continue;

      el.classList.toggle("selected", selectedIds.has(k.id));
      el.classList.toggle("rt-active", cfg.rtEnabled);
      el.querySelector(".key-ap").textContent = cfg.ap.toFixed(1);
      el.querySelector(".key-rt").textContent = cfg.rtEnabled ? `${cfg.rtPress.toFixed(1)}` : "";
    }
  }

  function syncSlidersFromSelection() {
    const firstId = selectedIds.values().next().value || "W";
    const cfg = keyConfigs[firstId] || { ap: 2.0, rtEnabled: false, rtPress: 0.5, rtRelease: 0.5 };

    sliderAp.value = cfg.ap.toFixed(1);
    chkRt.checked = cfg.rtEnabled;
    sliderRtPress.value = cfg.rtPress.toFixed(1);
    sliderRtRelease.value = cfg.rtRelease.toFixed(1);

    updateVisualizer();
  }

  function updateVisualizer() {
    const ap = parseFloat(sliderAp.value);
    const rtOn = chkRt.checked;
    const rtP = parseFloat(sliderRtPress.value);
    const rtR = parseFloat(sliderRtRelease.value);

    valAp.textContent = ap.toFixed(1);
    valRtPress.textContent = rtP.toFixed(1);
    valRtRelease.textContent = rtR.toFixed(1);

    rtControls.classList.toggle("disabled-area", !rtOn);

    const pct = (ap / 4.0) * 100;
    vizStem.style.height = `${Math.max(8, pct)}%`;
    vizApLine.style.top = `${pct}%`;

    vizApText.textContent = `${ap.toFixed(1)} mm`;
    vizRtPressText.textContent = rtOn ? `${rtP.toFixed(1)} mm` : "OFF";
    vizRtRelText.textContent = rtOn ? `${rtR.toFixed(1)} mm` : "OFF";

    if (rtOn) {
      vizRtBand.style.display = "block";
      const bandTop = Math.max(0, pct - (rtR / 4.0) * 50);
      const bandHeight = Math.min(100 - bandTop, ((rtP + rtR) / 4.0) * 50 + 4);
      vizRtBand.style.top = `${bandTop}%`;
      vizRtBand.style.height = `${Math.max(8, bandHeight)}%`;
    } else {
      vizRtBand.style.display = "none";
    }
  }

  async function commitSliderChanges(sendToHardware = true) {
    if (selectedIds.size === 0) return;

    const newCfg = {
      ap: parseFloat(sliderAp.value),
      rtEnabled: chkRt.checked,
      rtPress: parseFloat(sliderRtPress.value),
      rtRelease: parseFloat(sliderRtRelease.value)
    };

    const targetKeys = [];
    for (const id of selectedIds) {
      keyConfigs[id] = { ...newCfg };
      const keyObj = K100_KEYMAP.find((k) => k.id === id);
      if (keyObj) targetKeys.push(keyObj);
    }

    saveCustomToStorage();
    refreshKeyCaps();

    if (sendToHardware) {
      await hid.sendSwitchConfig(targetKeys, newCfg);
    }
  }

  // Lasso drag selection
  const lassoBox = document.getElementById("lassoBox");
  const boardWrapper = document.getElementById("boardWrapper");
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;

  boardWrapper.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    if (!e.ctrlKey && !e.metaKey) selectedIds.clear();

    lassoBox.style.left = `${dragStartX}px`;
    lassoBox.style.top = `${dragStartY}px`;
    lassoBox.style.width = "0px";
    lassoBox.style.height = "0px";
    lassoBox.style.display = "block";
  });

  window.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    const x1 = Math.min(dragStartX, e.clientX);
    const y1 = Math.min(dragStartY, e.clientY);
    const x2 = Math.max(dragStartX, e.clientX);
    const y2 = Math.max(dragStartY, e.clientY);

    lassoBox.style.left = `${x1}px`;
    lassoBox.style.top = `${y1}px`;
    lassoBox.style.width = `${x2 - x1}px`;
    lassoBox.style.height = `${y2 - y1}px`;

    for (const [id, el] of keyElements.entries()) {
      const rect = el.getBoundingClientRect();
      const overlaps = !(rect.right < x1 || rect.left > x2 || rect.bottom < y1 || rect.top > y2);
      if (overlaps) selectedIds.add(id);
    }
    refreshKeyCaps();
  });

  window.addEventListener("mouseup", () => {
    if (!isDragging) return;
    isDragging = false;
    lassoBox.style.display = "none";
    if (selectedIds.size > 0) syncSlidersFromSelection();
  });

  // Slider & Toggle bindings
  [sliderAp, sliderRtPress, sliderRtRelease].forEach((sl) => {
    sl.addEventListener("input", updateVisualizer);
    sl.addEventListener("change", () => {
      if (chkInstantApply.checked) commitSliderChanges(true);
    });
  });

  chkRt.addEventListener("change", () => {
    updateVisualizer();
    if (chkInstantApply.checked) commitSliderChanges(true);
  });

  document.getElementById("quickAp02").addEventListener("click", () => {
    sliderAp.value = "0.2";
    updateVisualizer();
    commitSliderChanges(true);
  });
  document.getElementById("quickAp10").addEventListener("click", () => {
    sliderAp.value = "1.0";
    updateVisualizer();
    commitSliderChanges(true);
  });
  document.getElementById("quickAp20").addEventListener("click", () => {
    sliderAp.value = "2.0";
    updateVisualizer();
    commitSliderChanges(true);
  });

  // Group Selection Buttons
  document.getElementById("selWasd").addEventListener("click", () => {
    selectedIds.clear();
    ["W", "A", "S", "D"].forEach((id) => selectedIds.add(id));
    syncSlidersFromSelection();
    refreshKeyCaps();
  });

  document.getElementById("selFps").addEventListener("click", () => {
    selectedIds.clear();
    ["W", "A", "S", "D", "LShift", "LCtrl", "Space", "C", "R", "F", "1", "2", "3", "4"].forEach((id) =>
      selectedIds.add(id)
    );
    syncSlidersFromSelection();
    refreshKeyCaps();
  });

  document.getElementById("selAll").addEventListener("click", () => {
    selectedIds.clear();
    K100_KEYMAP.forEach((k) => selectedIds.add(k.id));
    syncSlidersFromSelection();
    refreshKeyCaps();
  });

  document.getElementById("selNone").addEventListener("click", () => {
    selectedIds.clear();
    refreshKeyCaps();
  });

  // Apply & Flash buttons
  document.getElementById("btnApplySelected").addEventListener("click", () => commitSliderChanges(true));

  document.getElementById("btnFlashAll").addEventListener("click", async () => {
    saveCustomToStorage();
    await hid.flashProfile(K100_KEYMAP, keyConfigs);
  });

  // Preset switching
  document.querySelectorAll(".profile-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      document.querySelectorAll(".profile-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      applyPresetToMemory(btn.dataset.preset);
      syncSlidersFromSelection();
      refreshKeyCaps();
      await hid.flashProfile(K100_KEYMAP, keyConfigs);
    });
  });

  // Export / Import JSON
  document.getElementById("btnExport").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ device: "Durgod K100 HE", keys: keyConfigs }, null, 2)], {
      type: "application/json"
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "k100-profile.json";
    a.click();
  });

  const fileImport = document.getElementById("fileImport");
  document.getElementById("btnImport").addEventListener("click", () => fileImport.click());
  fileImport.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const src = data.keys || data;
      for (const k of K100_KEYMAP) {
        if (src[k.id]) keyConfigs[k.id] = { ...src[k.id] };
      }
      saveCustomToStorage();
      syncSlidersFromSelection();
      refreshKeyCaps();
      hid.log(`Imported profile from ${file.name}`, "ok");
    } catch (err) {
      hid.log(`Invalid JSON profile: ${err.message}`, "warn");
    }
  });

  // HID Status & Connect
  const statusPill = document.getElementById("statusPill");
  const statusText = document.getElementById("statusText");
  const btnConnect = document.getElementById("btnConnect");
  const logText = document.getElementById("logText");

  hid.onStatusChange = (connected, label) => {
    statusPill.classList.toggle("connected", connected);
    statusText.textContent = label;
    btnConnect.textContent = connected ? "Reconnect" : "Connect K100";
  };

  hid.onLog = (msg, type) => {
    logText.textContent = msg;
    logText.className = type === "ok" ? "log-ok" : type === "warn" ? "log-warn" : "";
  };

  btnConnect.addEventListener("click", async () => {
    try {
      await hid.connect();
    } catch (e) {
      hid.log(e.message, "warn");
    }
  });

  // Init
  applyPresetToMemory("cs2");
  renderKeyboard();
  syncSlidersFromSelection();
  refreshKeyCaps();
  hid.autoReconnect();
})();
