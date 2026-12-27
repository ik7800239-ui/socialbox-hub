/**
 * ad-bridge.js — Clean Monetag Real Ad Adapter for SocialBox (Zero Fake Ads, Zero 18+/Popunders)
 */
(function () {
  const cfg = window.SOCIALBOX_ADS || { mode: "monetag", familySafeOnly: true, allowPopunders: false, web: {} };
  const VIP_KEY = "socialbox_vip_unlocked_v1";
  const BLOCKED_ZONES = new Set(["12474053", "323260", "322500"]);
  let clickCount = 0;
  let lastClickMs = 0;
  let rotateIdx = 0;
  let boundClick = false;

  function isSafeConfig() {
    return cfg.familySafeOnly !== false && cfg.allowPopunders !== true;
  }

  function isSafeZone(z) {
    const s = String(z || "").trim();
    return Boolean(s) && /^\d+$/.test(s) && !BLOCKED_ZONES.has(s);
  }

  function isVipUnlocked() {
    try {
      return localStorage.getItem(VIP_KEY) === "1";
    } catch {
      return false;
    }
  }

  async function sha256Hex(str) {
    const clean = String(str || "").trim();
    if (window.crypto?.subtle) {
      try {
        const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(clean));
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
      } catch {}
    }
    return "";
  }

  function getCleanEntries() {
    const defaultInPage = String(cfg.web?.monetagScriptUrl || "https://nap5k.com/tag.min.js").trim();
    const vignetteUrl = String(cfg.web?.monetagVignetteScriptUrl || "https://n6wxm.com/vignette.min.js").trim();
    const candidates = [
      { zoneId: cfg.web?.monetagVignetteZoneId, src: vignetteUrl },
      { zoneId: cfg.web?.monetagInPageZoneId, src: defaultInPage },
      ...(Array.isArray(cfg.web?.monetagExtraZones)
        ? cfg.web.monetagExtraZones.map((z) => ({ zoneId: z, src: defaultInPage }))
        : []),
    ];
    const seen = new Set();
    const out = [];
    for (const item of candidates) {
      const z = String(item.zoneId || "").trim();
      const s = String(item.src || "").trim();
      if (!isSafeZone(z) || seen.has(z) || !s.startsWith("https://")) continue;
      seen.add(z);
      out.push({ zoneId: z, src: s });
    }
    return out;
  }

  function getCleanZones() {
    return getCleanEntries().map((e) => e.zoneId);
  }

  function syncHud() {
    const vip = isVipUnlocked();
    document.body.classList.toggle("vip-adfree", vip);
    const pill = document.getElementById("ad-hud-pill");
    if (pill) {
      const zones = getCleanZones();
      if (vip) {
        pill.textContent = "👑 VIP AD-FREE";
      } else if (zones.length) {
        pill.textContent = clickCount > 0 ? `MONETAG: ${zones[0]} (${clickCount})` : `MONETAG: ${zones.join("+")} LIVE`;
      } else {
        pill.textContent = "MONETAG: CLEAN READY";
      }
    }
    if (vip) {
      document.querySelectorAll("[data-dynamic-ad-script]").forEach((el) => el.remove());
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((r) => {
            if (r.active?.scriptURL?.endsWith("/sw.js")) r.unregister().catch(() => {});
          });
        }).catch(() => {});
      }
    }
  }

  function appendZone(zoneId, scriptUrl, isClick) {
    if (isVipUnlocked() || !isSafeConfig() || !isSafeZone(zoneId)) return false;
    const src = String(scriptUrl || "").trim();
    if (!src.startsWith("https://") || /popunder|onclick/i.test(src)) return false;
    const host = [document.body, document.documentElement].filter(Boolean).shift();
    if (!host) return false;
    if (isClick) {
      document.querySelectorAll("script[data-click-ad-zone]").forEach((el) => el.remove());
    }
    const s = document.createElement("script");
    s.dataset.zone = String(zoneId);
    s.src = src;
    s.async = true;
    s.dataset.dynamicAdScript = "1";
    if (isClick) s.dataset.clickAdZone = String(zoneId);
    host.appendChild(s);
    return true;
  }

  function injectTags() {
    if (isVipUnlocked() || !isSafeConfig()) return;
    if (cfg.mode === "monetag" && cfg.web?.monetagPushSw && isSafeZone(cfg.web?.monetagPushSwZoneId) && "serviceWorker" in navigator) {
      navigator.serviceWorker.register(cfg.web.monetagPushSw).catch(() => {});
    }
    if (document.querySelector("script[data-dynamic-ad-script='1']:not([data-click-ad-zone])")) return;
    for (const entry of getCleanEntries().slice(0, 3)) {
      appendZone(entry.zoneId, entry.src, false);
    }
  }

  function triggerButtonAd() {
    if (isVipUnlocked() || !isSafeConfig() || cfg.triggerOnButtonClick === false) return false;
    const now = Date.now();
    const cooldown = Number(cfg.buttonCooldownMs) >= 300 ? Number(cfg.buttonCooldownMs) : 1200;
    if (now - lastClickMs < cooldown) return false;
    const entries = getCleanEntries();
    if (!entries.length) return false;
    lastClickMs = now;
    const entry = entries[rotateIdx % entries.length];
    rotateIdx += 1;
    if (appendZone(entry.zoneId, entry.src, true)) {
      clickCount += 1;
      syncHud();
      return true;
    }
    return false;
  }

  function bindClickTrigger() {
    if (boundClick) return;
    boundClick = true;
    document.addEventListener("click", (ev) => {
      if (isVipUnlocked() || !isSafeConfig()) return;
      const t = ev.target;
      if (!(t instanceof Element)) return;
      if (t.closest("#settings-modal, #ad-hud-pill, [data-monetag], [class*='monetag'], [id*='monetag']")) return;
      if (!t.closest(".app-shell, .topbar")) return;
      if (!t.closest("button, .btn, .tab-btn, .theme-chip, .frame-chip")) return;
      triggerButtonAd();
    }, false);
  }

  async function tryUnlockVip(codeInput) {
    const hash = await sha256Hex(codeInput);
    const allowed = Array.isArray(cfg.vipCodeHashes) ? cfg.vipCodeHashes : [];
    if (hash && allowed.includes(hash)) {
      try { localStorage.setItem(VIP_KEY, "1"); } catch {}
      initAll();
      return { ok: true, message: "👑 VIP Unlocked! Ads disabled across SocialBox." };
    }
    return { ok: false, message: "Invalid VIP code." };
  }

  function resetAds() {
    try { localStorage.removeItem(VIP_KEY); } catch {}
    initAll();
  }

  function initAll() {
    syncHud();
    injectTags();
    bindClickTrigger();
  }

  window.SocialAdBridge = {
    isSafeConfig,
    isVipUnlocked,
    triggerButtonAd,
    tryUnlockVip,
    resetAds,
    init: initAll,
  };
})();
