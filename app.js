/**
 * app.js — SocialBox (WA & Insta Viral Trick Vault)
 * 100% client-side: Web Crypto AES-256-GCM + Steganography + Unicode Fonts + Neon DP Canvas + Offline QR
 */
(function () {
  "use strict";

  const THEME_KEY = "socialbox_theme_v1";
  const LANG_KEY = "socialbox_lang_v1";
  const toastEl = document.getElementById("toast");
  let toastTimer = null;

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2200);
  }

  async function copyText(str, label = "Copied to clipboard!") {
    const val = String(str ?? "");
    if (!val) { showToast("Nothing to copy yet!"); return false; }
    try {
      await navigator.clipboard.writeText(val);
      showToast(label);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = val;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      showToast(ok ? label : "Copy manually from box");
      return ok;
    }
  }

  // ===== i18n EN / HI Toggle =====
  let uiLang = "en";
  const I18N = {
    en: {
      hero_title: "🔐 WhatsApp & Insta Viral Trick Vault",
      hero_sub: "100% browser-side tools: Password-locked secret WhatsApp chats, invisible messages, stylish bio fonts, Neon DP frames, and secret QR notes.",
    },
    hi: {
      hero_title: "🔐 WhatsApp & Insta Viral Trick Vault (Hinglish)",
      hero_sub: "100% private browser tools: Password lock secret WhatsApp chats, invisible blank message, stylish Insta bio fonts, Neon DP frame aur offline QR notes.",
    },
  };
  function applyLang(lang) {
    uiLang = lang === "hi" ? "hi" : "en";
    try { localStorage.setItem(LANG_KEY, uiLang); } catch {}
    const btn = document.getElementById("btn-ui-lang");
    if (btn) btn.textContent = uiLang === "hi" ? "🌐 UI: HI" : "🌐 UI: EN";
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (I18N[uiLang][k]) el.textContent = I18N[uiLang][k];
    });
  }
  document.getElementById("btn-ui-lang")?.addEventListener("click", () => applyLang(uiLang === "en" ? "hi" : "en"));

  // ===== Theme & Tab Switcher =====
  function applyTheme(t) {
    const valid = ["cyber", "whatsapp", "insta", "hacker"].includes(t) ? t : "cyber";
    document.body.setAttribute("data-theme", valid);
    try { localStorage.setItem(THEME_KEY, valid); } catch {}
    document.querySelectorAll("#theme-bar .theme-chip").forEach((b) => b.classList.toggle("active", b.dataset.theme === valid));
  }
  document.getElementById("theme-bar")?.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-theme]");
    if (btn) applyTheme(btn.dataset.theme);
  });

  function switchTab(tab) {
    document.querySelectorAll("#main-tabs .tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".app-shell > section.panel[id^='panel-']").forEach((p) => {
      p.classList.toggle("hidden", p.id !== `panel-${tab}`);
    });
  }
  document.getElementById("main-tabs")?.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-tab]");
    if (btn) switchTab(btn.dataset.tab);
  });

  // ===== Base64Url & Zero-Width Steganography Helpers =====
  function toB64Url(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function fromB64Url(str) {
    const pad = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
    const bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // Zero-width binary encoding: 0 -> \u200B, 1 -> \u200C, framed by \uFEFF...\uFEFF
  const ZW0 = "\u200B";
  const ZW1 = "\u200C";
  const ZWS = "\uFEFF";
  function hideZeroWidth(coverText, payloadStr) {
    const bytes = new TextEncoder().encode(payloadStr);
    let bits = "";
    for (let i = 0; i < bytes.length; i++) bits += bytes[i].toString(2).padStart(8, "0");
    let hidden = ZWS;
    for (let i = 0; i < bits.length; i++) hidden += bits[i] === "1" ? ZW1 : ZW0;
    hidden += ZWS;
    const cover = String(coverText || "Hey bro").trim();
    return cover + hidden;
  }
  function extractZeroWidth(text) {
    const m = String(text || "").match(/\uFEFF([\u200B\u200C]+)\uFEFF/);
    if (!m) return null;
    const bits = m[1];
    if (bits.length % 8 !== 0) return null;
    const bytes = new Uint8Array(bits.length / 8);
    for (let i = 0; i < bytes.length; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i * 8 + j] === ZW1 ? 1 : 0);
      bytes[i] = b;
    }
    return new TextDecoder().decode(bytes);
  }

  // ===== 1. AES-256-GCM Secret Chat =====
  async function deriveAesKey(password, saltBytes, usages) {
    const baseKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(String(password)),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations: 100000, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      usages
    );
  }

  async function encryptSecret(plaintext, password) {
    if (!plaintext) throw new Error("Write a secret message first.");
    if (!password) throw new Error("Enter a password first.");
    const salt = crypto.getRandomValues(new Uint8Array(12));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveAesKey(password, salt, ["encrypt"]);
    const ctBuf = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(plaintext)
    );
    const ct = new Uint8Array(ctBuf);
    const packed = new Uint8Array(salt.length + iv.length + ct.length);
    packed.set(salt, 0);
    packed.set(iv, 12);
    packed.set(ct, 24);
    return `[🔐SBX:${toB64Url(packed)}]`;
  }

  async function decryptSecret(rawInput, password) {
    if (!rawInput) throw new Error("Paste locked message first.");
    if (!password) throw new Error("Enter password to unlock.");
    let candidate = extractZeroWidth(rawInput) || String(rawInput).trim();
    const tokMatch = candidate.match(/\[🔐SBX:([A-Za-z0-9_-]+)\]/);
    if (tokMatch) candidate = tokMatch[1];
    else throw new Error("Valid [🔐SBX:...] token or Stealth message not found.");
    const packed = fromB64Url(candidate);
    if (packed.length < 28) throw new Error("Corrupted secret token.");
    const salt = packed.slice(0, 12);
    const iv = packed.slice(12, 24);
    const ct = packed.slice(24);
    const key = await deriveAesKey(password, salt, ["decrypt"]);
    const ptBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
    return new TextDecoder().decode(ptBuf);
  }

  const aesModeSel = document.getElementById("aes-mode");
  const aesDecoyWrap = document.getElementById("aes-decoy-wrap");
  aesModeSel?.addEventListener("change", () => {
    aesDecoyWrap?.classList.toggle("hidden", aesModeSel.value !== "stealth");
  });

  document.getElementById("btn-aes-encrypt")?.addEventListener("click", async () => {
    try {
      const plain = document.getElementById("aes-plain").value;
      const pass = document.getElementById("aes-pass-enc").value;
      const token = await encryptSecret(plain, pass);
      const out = aesModeSel?.value === "stealth"
        ? hideZeroWidth(document.getElementById("aes-decoy")?.value, token)
        : token;
      document.getElementById("aes-cipher-out").value = out;
      showToast(aesModeSel?.value === "stealth" ? "Stealth hidden message created!" : "AES-256 locked message ready!");
    } catch (e) {
      showToast(e.message || "Encryption failed");
    }
  });

  document.getElementById("btn-aes-copy")?.addEventListener("click", () => {
    copyText(document.getElementById("aes-cipher-out")?.value, "Locked message copied!");
  });

  document.getElementById("btn-aes-wa")?.addEventListener("click", () => {
    const v = document.getElementById("aes-cipher-out")?.value;
    if (!v) { showToast("Lock a message first!"); return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(v)}`, "_blank", "noopener");
  });

  document.getElementById("btn-aes-link")?.addEventListener("click", () => {
    const v = document.getElementById("aes-cipher-out")?.value;
    const tokMatch = v?.match(/\[🔐SBX:([A-Za-z0-9_-]+)\]/) || (extractZeroWidth(v) || "").match(/\[🔐SBX:([A-Za-z0-9_-]+)\]/);
    if (!tokMatch) { showToast("Lock a message first!"); return; }
    const shareUrl = `${location.origin}${location.pathname}#lock=${encodeURIComponent(tokMatch[0])}`;
    copyText(shareUrl, "Unlock link copied!");
  });

  document.getElementById("btn-aes-decrypt")?.addEventListener("click", async () => {
    try {
      const raw = document.getElementById("aes-cipher-in").value;
      const pass = document.getElementById("aes-pass-dec").value;
      const dec = await decryptSecret(raw, pass);
      document.getElementById("aes-plain-out").value = dec;
      showToast("Unlocked!");
    } catch {
      document.getElementById("aes-plain-out").value = "";
      showToast("Wrong password or invalid coded message!");
    }
  });

  document.getElementById("btn-aes-paste-test")?.addEventListener("click", async () => {
    const demoToken = await encryptSecret("Bhai secret code: 7788 — aaj shaam milte hain!", "1234");
    document.getElementById("aes-cipher-in").value = demoToken;
    document.getElementById("aes-pass-dec").value = "1234";
    showToast("Sample loaded (Password: 1234). Click DECRYPT NOW!");
  });

  document.getElementById("btn-aes-clear")?.addEventListener("click", () => {
    document.getElementById("aes-cipher-in").value = "";
    document.getElementById("aes-pass-dec").value = "";
    document.getElementById("aes-plain-out").value = "";
  });

  // ===== 2. Invisible Blank Message & Text Repeater =====
  function makeBlankMessage() {
    const kind = document.getElementById("blank-type")?.value === "braille" ? "\u2800" : "\u3164";
    const count = Math.max(1, Math.min(500, Number(document.getElementById("blank-count")?.value || 40)));
    const multi = Boolean(document.getElementById("blank-multiline")?.checked);
    const out = multi ? Array.from({ length: count }, () => kind).join("\n") : kind.repeat(count);
    document.getElementById("blank-out").value = out;
    return out;
  }
  document.getElementById("btn-blank-gen")?.addEventListener("click", () => { makeBlankMessage(); showToast("Blank message generated!"); });
  document.getElementById("btn-blank-copy")?.addEventListener("click", () => copyText(document.getElementById("blank-out")?.value || makeBlankMessage(), "Invisible message copied!"));
  document.getElementById("btn-blank-wa")?.addEventListener("click", () => {
    const txt = document.getElementById("blank-out")?.value || makeBlankMessage();
    window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, "_blank", "noopener");
  });

  document.getElementById("btn-rep-run")?.addEventListener("click", () => {
    const t = document.getElementById("rep-text")?.value || "";
    const n = Math.max(1, Math.min(500, Number(document.getElementById("rep-count")?.value || 25)));
    const sepMode = document.getElementById("rep-sep")?.value || "newline";
    const sep = sepMode === "newline" ? "\n" : (sepMode === "space" ? " " : "");
    document.getElementById("rep-out").value = Array.from({ length: n }, () => t).join(sep);
    showToast(`Repeated ${n}x!`);
  });

  const FLIP_MAP = {
    a:"ɐ",b:"q",c:"ɔ",d:"p",e:"ǝ",f:"ɟ",g:"ƃ",h:"ɥ",i:"ᴉ",j:"ɾ",k:"ʞ",l:"l",m:"ɯ",n:"u",o:"o",p:"d",q:"b",r:"ɹ",s:"s",t:"ʇ",u:"n",v:"ʌ",w:"ʍ",x:"x",y:"ʎ",z:"z",
    A:"∀",B:"𐐒",C:"Ɔ",D:"ᗡ",E:"Ǝ",F:"Ⅎ",G:"פ",H:"H",I:"I",J:"ſ",K:"ʞ",L:"˥",M:"W",N:"N",O:"O",P:"Ԁ",Q:"Ò",R:"ᴚ",S:"S",T:"┴",U:"∩",V:"Λ",W:"M",X:"X",Y:"⅄",Z:"Z",
    "1":"Ɩ","2":"ᄅ","3":"Ɛ","4":"ㄣ","5":"ϛ","6":"9","7":"ㄥ","8":"8","9":"6","0":"0","?":"¿","!":"¡",".":"˙"
  };
  document.getElementById("btn-rep-flip")?.addEventListener("click", () => {
    const t = document.getElementById("rep-text")?.value || "";
    document.getElementById("rep-out").value = Array.from(t).reverse().map((ch) => FLIP_MAP[ch] || ch).join("");
    showToast("Upside-down flipped!");
  });

  const ZALGO_UP = ["\u030d","\u030e","\u0304","\u0305","\u033f","\u0311","\u0306","\u0310","\u0352","\u0357"];
  const ZALGO_DN = ["\u0316","\u0317","\u0318","\u0319","\u031c","\u031d","\u031e","\u031f","\u0320","\u0324"];
  document.getElementById("btn-rep-zalgo")?.addEventListener("click", () => {
    const t = document.getElementById("rep-text")?.value || "";
    const g = Array.from(t).map((ch, idx) => {
      if (ch === " ") return ch;
      return ch + ZALGO_UP[idx % ZALGO_UP.length] + ZALGO_DN[(idx * 3) % ZALGO_DN.length];
    }).join("");
    document.getElementById("rep-out").value = g;
    showToast("Glitch effect applied!");
  });
  document.getElementById("btn-rep-copy")?.addEventListener("click", () => copyText(document.getElementById("rep-out")?.value));
  document.getElementById("btn-rep-wa")?.addEventListener("click", () => {
    const txt = document.getElementById("rep-out")?.value;
    if (!txt) { showToast("Generate output first!"); return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, "_blank", "noopener");
  });

  // ===== 3. Stylish Bio Fonts (16+ Real Unicode Fonts) =====
  function mapAscii(text, upperStart, lowerStart, digitStart) {
    return Array.from(text).map((ch) => {
      const c = ch.codePointAt(0);
      if (upperStart && c >= 65 && c <= 90) return String.fromCodePoint(upperStart + (c - 65));
      if (lowerStart && c >= 97 && c <= 122) return String.fromCodePoint(lowerStart + (c - 97));
      if (digitStart && c >= 48 && c <= 57) return String.fromCodePoint(digitStart + (c - 48));
      return ch;
    }).join("");
  }
  const SMALL_CAPS = { a:"ᴀ",b:"ʙ",c:"ᴄ",d:"ᴅ",e:"ᴇ",f:"ғ",g:"ɢ",h:"ʜ",i:"ɪ",j:"ᴊ",k:"ᴋ",l:"ʟ",m:"ᴍ",n:"ɴ",o:"ᴏ",p:"ᴘ",q:"ǫ",r:"ʀ",s:"s",t:"ᴛ",u:"ᴜ",v:"ᴠ",w:"ᴡ",x:"x",y:"ʏ",z:"ᴢ" };
  const SUPER_MAP = { a:"ᵃ",b:"ᵇ",c:"ᶜ",d:"ᵈ",e:"ᵉ",f:"ᶠ",g:"ᵍ",h:"ʰ",i:"ⁱ",j:"ʲ",k:"ᵏ",l:"ˡ",m:"ᵐ",n:"ⁿ",o:"ᵒ",p:"ᵖ",q:"q",r:"ʳ",s:"ˢ",t:"ᵗ",u:"ᵘ",v:"ᵛ",w:"ʷ",x:"ˣ",y:"ʸ",z:"ᶻ",0:"⁰",1:"¹",2:"²",3:"³",4:"⁴",5:"⁵",6:"⁶",7:"⁷",8:"⁸",9:"⁹" };

  const FONT_STYLES = [
    ["Bold Serif", (t) => mapAscii(t, 0x1D400, 0x1D41A, 0x1D7CE)],
    ["Bold Italic", (t) => mapAscii(t, 0x1D468, 0x1D482, 0)],
    ["Sans Bold", (t) => mapAscii(t, 0x1D5D4, 0x1D5EE, 0x1D7EC)],
    ["Script Cursive", (t) => mapAscii(t, 0x1D4D0, 0x1D4EA, 0)],
    ["Gothic Fraktur", (t) => mapAscii(t, 0x1D56C, 0x1D586, 0)],
    ["Double-Struck", (t) => mapAscii(t, 0x1D538, 0x1D552, 0x1D7D8)],
    ["Monospace", (t) => mapAscii(t, 0x1D670, 0x1D68A, 0x1D7F6)],
    ["Circled Bubble", (t) => mapAscii(t, 0x24B6, 0x24D0, 0)],
    ["Dark Square", (t) => mapAscii(t.toUpperCase(), 0x1F170, 0, 0)],
    ["Boxed Letters", (t) => mapAscii(t.toUpperCase(), 0x1F130, 0, 0)],
    ["Small Caps", (t) => Array.from(t).map((c) => SMALL_CAPS[c.toLowerCase()] || c).join("")],
    ["Tiny Caps", (t) => Array.from(t.toLowerCase()).map((c) => SUPER_MAP[c] || c).join("")],
    ["Wide Aesthetic", (t) => Array.from(t).map((ch) => { const c = ch.charCodeAt(0); return c === 32 ? "\u3000" : (c >= 33 && c <= 126 ? String.fromCharCode(c + 0xFEE0) : ch); }).join("")],
    ["Cyber Crown Tag", (t) => `꧁༒☬ ${mapAscii(t, 0x1D5D4, 0x1D5EE, 0x1D7EC)} ☬༒꧂`],
    ["Starlight Bio", (t) => `★彡[ ${mapAscii(t, 0x1D468, 0x1D482, 0)} ]彡★`],
    ["Underline Glow", (t) => Array.from(t).map((c) => c === " " ? " " : c + "\u0332").join("")],
  ];

  function renderFonts() {
    const raw = document.getElementById("font-input")?.value || "SocialBox";
    const host = document.getElementById("font-results");
    if (!host) return;
    host.innerHTML = "";
    FONT_STYLES.forEach(([name, fn]) => {
      const styled = fn(raw);
      const row = document.createElement("div");
      row.className = "font-item";
      const lbl = document.createElement("span");
      lbl.className = "font-label";
      lbl.textContent = name;
      const prev = document.createElement("span");
      prev.className = "font-preview";
      prev.textContent = styled;
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn sm primary";
      copyBtn.textContent = "📋 COPY";
      copyBtn.addEventListener("click", () => copyText(styled, `${name} copied!`));
      row.append(lbl, prev, copyBtn);
      host.appendChild(row);
    });
  }
  document.getElementById("font-input")?.addEventListener("input", renderFonts);
  document.getElementById("btn-font-sample")?.addEventListener("click", () => {
    const samples = ["Official Cyber King", "Silent Assassin 99", "Attitude Boy // VIP", "Dreamer · 2026"];
    const inp = document.getElementById("font-input");
    if (inp) {
      inp.value = samples[Math.floor(Math.random() * samples.length)];
      renderFonts();
    }
  });

  // ===== 4. DP Frame & Neon Border Maker =====
  const dpCanvas = document.getElementById("dp-canvas");
  let dpImage = null;
  let activeFrame = "cyber";

  const FRAME_GRADIENTS = {
    cyber: ["#00f5d4", "#ff2e63"],
    whatsapp: ["#25d366", "#00f5d4"],
    insta: ["#f58529", "#dd2a7b", "#8134af"],
    gold: ["#fde047", "#f59e0b", "#b45309"],
    fire: ["#ff2e63", "#f97316", "#facc15"],
    matrix: ["#00ff66", "#059669"],
    double: ["#38bdf8", "#a855f7"],
    clean: ["#ffffff", "#cbd5e1"],
  };

  function makeSampleAvatarCanvas() {
    const off = document.createElement("canvas");
    off.width = 512;
    off.height = 512;
    const g = off.getContext("2d");
    const bg = g.createLinearGradient(0, 0, 512, 512);
    bg.addColorStop(0, "#0b1736");
    bg.addColorStop(1, "#1e0b2e");
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = "#00f5d4";
    g.beginPath(); g.arc(256, 200, 82, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(256, 440, 155, Math.PI, Math.PI * 2); g.fill();
    return off;
  }

  function drawDpToCanvas(targetCanvas, sizePx) {
    if (!targetCanvas) return;
    targetCanvas.width = sizePx;
    targetCanvas.height = sizePx;
    const ctx = targetCanvas.getContext("2d");
    const cx = sizePx / 2;
    const cy = sizePx / 2;
    const bw = (Number(document.getElementById("dp-width")?.value || 44) / 1024) * sizePx;
    const zoom = Number(document.getElementById("dp-zoom")?.value || 105) / 100;
    const shape = document.getElementById("dp-shape")?.value || "circle";
    const badge = String(document.getElementById("dp-badge")?.value || "").trim();

    ctx.clearRect(0, 0, sizePx, sizePx);
    ctx.fillStyle = "#060913";
    ctx.fillRect(0, 0, sizePx, sizePx);

    const imgSrc = dpImage || makeSampleAvatarCanvas();
    const innerR = sizePx / 2 - bw * 1.15;

    ctx.save();
    ctx.beginPath();
    if (shape === "circle") {
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    } else {
      const pad = bw * 1.1;
      const rad = sizePx * 0.14;
      const w = sizePx - pad * 2;
      ctx.roundRect(pad, pad, w, w, rad);
    }
    ctx.clip();

    const iw = imgSrc.width || 512;
    const ih = imgSrc.height || 512;
    const baseScale = Math.max(sizePx / iw, sizePx / ih) * zoom;
    const dw = iw * baseScale;
    const dh = ih * baseScale;
    ctx.drawImage(imgSrc, (sizePx - dw) / 2, (sizePx - dh) / 2, dw, dh);
    ctx.restore();

    const cols = FRAME_GRADIENTS[activeFrame] || FRAME_GRADIENTS.cyber;
    const grad = ctx.createLinearGradient(0, 0, sizePx, sizePx);
    cols.forEach((c, idx) => grad.addColorStop(cols.length === 1 ? 0 : idx / (cols.length - 1), c));

    ctx.save();
    ctx.strokeStyle = grad;
    ctx.lineWidth = bw;
    ctx.shadowColor = cols[0];
    ctx.shadowBlur = bw * 0.45;
    ctx.beginPath();
    if (shape === "circle") {
      ctx.arc(cx, cy, sizePx / 2 - bw * 0.65, 0, Math.PI * 2);
    } else {
      const pad = bw * 0.65;
      ctx.roundRect(pad, pad, sizePx - pad * 2, sizePx - pad * 2, sizePx * 0.16);
    }
    ctx.stroke();

    if (activeFrame === "double" && shape === "circle") {
      ctx.lineWidth = Math.max(2, bw * 0.2);
      ctx.strokeStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(cx, cy, sizePx / 2 - bw * 1.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    if (badge) {
      const fs = Math.round(sizePx * 0.055);
      ctx.save();
      ctx.font = `800 ${fs}px system-ui, sans-serif`;
      const tw = ctx.measureText(badge).width + fs * 1.4;
      const bh = fs * 1.6;
      const bx = (sizePx - tw) / 2;
      const by = sizePx - bh - bw * 0.35;
      ctx.fillStyle = "#060913";
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(3, bw * 0.12);
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, bh, bh / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badge, cx, by + bh / 2);
      ctx.restore();
    }
  }

  function refreshDpPreview() { drawDpToCanvas(dpCanvas, 512); }

  document.getElementById("btn-dp-upload")?.addEventListener("click", () => document.getElementById("dp-file")?.click());
  document.getElementById("dp-file")?.addEventListener("change", (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { dpImage = img; refreshDpPreview(); URL.revokeObjectURL(url); showToast("Photo loaded!"); };
    img.src = url;
  });
  document.getElementById("btn-dp-sample")?.addEventListener("click", () => { dpImage = null; refreshDpPreview(); showToast("Sample Cyber Avatar active!"); });
  document.getElementById("dp-frames")?.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-frame]");
    if (!b) return;
    activeFrame = b.dataset.frame;
    document.querySelectorAll("#dp-frames .frame-chip").forEach((x) => x.classList.toggle("active", x === b));
    refreshDpPreview();
  });
  ["dp-width", "dp-zoom", "dp-badge", "dp-shape"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", refreshDpPreview);
    document.getElementById(id)?.addEventListener("change", refreshDpPreview);
  });

  function downloadCanvasImage(sizePx, mime, ext) {
    const off = document.createElement("canvas");
    drawDpToCanvas(off, sizePx);
    const a = document.createElement("a");
    a.href = off.toDataURL(mime, 0.94);
    a.download = `socialbox-dp-${activeFrame}.${ext}`;
    a.click();
    showToast(`Downloaded ${sizePx}px ${ext.toUpperCase()}!`);
  }
  document.getElementById("btn-dp-png")?.addEventListener("click", () => downloadCanvasImage(1024, "image/png", "png"));
  document.getElementById("btn-dp-webp")?.addEventListener("click", () => downloadCanvasImage(512, "image/webp", "webp"));

  // ===== 5. QR Secret Notes (Offline Pure JS QR Engine) =====
  let lastQrPayload = "";
  const QR_THEMES = {
    classic: { fg: "#000000", bg: "#ffffff" },
    cyber: { fg: "#00f5d4", bg: "#050914" },
    wa: { fg: "#25d366", bg: "#04120a" },
    insta: { fg: "#ff2e63", bg: "#120612" },
  };

  async function renderQrNote() {
    const canvas = document.getElementById("qr-canvas");
    const meta = document.getElementById("qr-meta");
    if (!canvas || !window.SocialQR) return;
    const raw = String(document.getElementById("qr-text")?.value || "").trim();
    const pass = String(document.getElementById("qr-pass")?.value || "").trim();
    const style = QR_THEMES[document.getElementById("qr-style")?.value || "classic"] || QR_THEMES.classic;
    if (!raw) { showToast("Enter text for QR!"); return; }

    try {
      const payload = pass ? await encryptSecret(raw, pass) : raw;
      lastQrPayload = payload;
      const mat = window.SocialQR.createMatrix(payload);
      const quiet = 4;
      const scale = Math.max(4, Math.floor(320 / (mat.size + quiet * 2)));
      const total = (mat.size + quiet * 2) * scale;
      canvas.width = total;
      canvas.height = total;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = style.bg;
      ctx.fillRect(0, 0, total, total);
      ctx.fillStyle = style.fg;
      for (let r = 0; r < mat.size; r++) {
        for (let c = 0; c < mat.size; c++) {
          if (mat.modules[r][c] === 1) {
            ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
          }
        }
      }
      if (meta) meta.textContent = `${pass ? "🔐 Password-Locked" : "📡 Plain"} QR · v${mat.version} (${mat.size}×${mat.size})`;
    } catch (e) {
      showToast(e.message || "QR text too long (keep under ~350 chars)");
    }
  }

  document.getElementById("btn-qr-gen")?.addEventListener("click", renderQrNote);
  document.getElementById("qr-style")?.addEventListener("change", renderQrNote);
  document.getElementById("btn-qr-dl")?.addEventListener("click", () => {
    const c = document.getElementById("qr-canvas");
    if (!c) return;
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = "socialbox-secret-qr.png";
    a.click();
    showToast("QR PNG downloaded!");
  });
  document.getElementById("btn-qr-copy-txt")?.addEventListener("click", () => copyText(lastQrPayload, "QR payload copied!"));

  document.getElementById("btn-qr-scan")?.addEventListener("click", () => document.getElementById("qr-scan-file")?.click());
  document.getElementById("qr-scan-file")?.addEventListener("change", async (ev) => {
    const f = ev.target.files?.[0];
    const statusEl = document.getElementById("qr-scan-status");
    if (!f) return;
    if (!("BarcodeDetector" in window)) {
      if (statusEl) statusEl.textContent = "Browser BarcodeDetector not supported here — scan with phone camera & paste in Secret Chat tab.";
      showToast("Use phone camera or Chromium browser for QR image decode");
      return;
    }
    try {
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      const bmp = await createImageBitmap(f);
      const codes = await detector.detect(bmp);
      if (!codes.length) {
        if (statusEl) statusEl.textContent = "No QR code detected in image.";
        showToast("No QR found");
        return;
      }
      const val = codes[0].rawValue || "";
      if (statusEl) statusEl.textContent = `Decoded: ${val.slice(0, 60)}`;
      if (val.includes("[🔐SBX:")) {
        document.getElementById("aes-cipher-in").value = val;
        switchTab("aes");
        showToast("Encrypted QR loaded into Unlock tab!");
      } else {
        document.getElementById("qr-text").value = val;
        showToast("QR decoded!");
      }
    } catch {
      if (statusEl) statusEl.textContent = "Unable to decode QR image.";
    }
  });

  // ===== 6. WA Direct Chat & Insta Bio Line-Break Fixer =====
  function buildWaUrl() {
    const cc = String(document.getElementById("wa-cc")?.value || "91").replace(/\D+/g, "");
    const num = String(document.getElementById("wa-phone")?.value || "").replace(/\D+/g, "");
    if (!num || num.length < 6) return "";
    const msg = String(document.getElementById("wa-msg")?.value || "").trim();
    return msg ? `https://wa.me/${cc}${num}?text=${encodeURIComponent(msg)}` : `https://wa.me/${cc}${num}`;
  }
  document.getElementById("btn-wa-open")?.addEventListener("click", () => {
    const u = buildWaUrl();
    if (!u) { showToast("Enter valid phone number!"); return; }
    window.open(u, "_blank", "noopener");
  });
  document.getElementById("btn-wa-copy-link")?.addEventListener("click", () => {
    const u = buildWaUrl();
    if (!u) { showToast("Enter valid phone number!"); return; }
    copyText(u, "WhatsApp direct link copied!");
  });

  document.getElementById("btn-bio-format")?.addEventListener("click", () => {
    const raw = String(document.getElementById("bio-raw")?.value || "");
    const formatted = raw.split(/\r?\n/).map((line) => (line.trim() === "" ? "\u2800" : line)).join("\n");
    document.getElementById("bio-out").value = formatted;
    showToast("Insta Bio spacing preserved!");
  });
  document.getElementById("btn-bio-copy")?.addEventListener("click", () => copyText(document.getElementById("bio-out")?.value, "Formatted bio copied!"));

  // ===== VIP Settings Modal =====
  const modal = document.getElementById("settings-modal");
  function syncVipText() {
    const vip = window.SocialAdBridge?.isVipUnlocked();
    const st = document.getElementById("vip-status");
    if (st) st.textContent = vip ? "👑 VIP AD-FREE ACTIVE across SocialBox." : "Enter owner VIP code to disable Monetag ads across SocialBox.";
  }
  document.getElementById("btn-settings")?.addEventListener("click", () => { syncVipText(); modal?.classList.remove("hidden"); });
  document.getElementById("btn-close-settings")?.addEventListener("click", () => modal?.classList.add("hidden"));
  document.getElementById("vip-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const res = await window.SocialAdBridge?.tryUnlockVip(document.getElementById("vip-code")?.value || "");
    syncVipText();
    showToast(res?.message || "Invalid code");
  });
  document.getElementById("btn-vip-reset")?.addEventListener("click", () => {
    window.SocialAdBridge?.resetAds();
    syncVipText();
    showToast("Ads re-enabled!");
  });

  // ===== Boot & Hash Deep-Link Unlock =====
  try { applyTheme(localStorage.getItem(THEME_KEY) || "cyber"); } catch { applyTheme("cyber"); }
  try { applyLang(localStorage.getItem(LANG_KEY) || "en"); } catch { applyLang("en"); }
  renderFonts();
  refreshDpPreview();
  renderQrNote();
  window.SocialAdBridge?.init();

  if (location.hash.startsWith("#lock=")) {
    const tok = decodeURIComponent(location.hash.slice(6));
    if (tok) {
      document.getElementById("aes-cipher-in").value = tok;
      switchTab("aes");
      showToast("Secret message link loaded — enter password to unlock!");
    }
  }
})();
