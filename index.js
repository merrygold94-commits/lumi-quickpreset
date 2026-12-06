export function setup(ctx) {
  if (typeof window.__spindlePresetSwitcherCleanup === "function") {
    try {
      window.__spindlePresetSwitcherCleanup();
    } catch (_) {}
  }

  const STORAGE_KEY = "spindle_impersonation_modes_v1";
  const ACTIVE_MODE_KEY = "spindle_impersonation_active_v1";
  const AUTO_CHARS_KEY = "spindle_impersonation_chars_v1";

  let isApplying = false;
  let lastAutoChar = "";

  const DEFAULT_MODES = {
    off: {
      label: "사칭 X (일반)",
      preset: "",
      chatModel: "",
      summaryModel: ""
    },
    on: {
      label: "사칭 O (유저사칭)",
      preset: "",
      chatModel: "",
      summaryModel: ""
    }
  };

  function loadModes() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && saved.off && saved.on) return saved;
    } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_MODES));
  }

  function saveModes(modes) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(modes));
    } catch (_) {}
  }

  function getActiveMode() {
    try {
      const v = localStorage.getItem(ACTIVE_MODE_KEY);
      return v === "on" ? "on" : "off";
    } catch (_) {
      return "off";
    }
  }

  function setActiveMode(mode) {
    try {
      localStorage.setItem(ACTIVE_MODE_KEY, mode);
    } catch (_) {}
    updateTopButtonUI();
  }

  function loadImpersonationChars() {
    try {
      const raw = JSON.parse(localStorage.getItem(AUTO_CHARS_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveImpersonationChars(list) {
    try {
      localStorage.setItem(AUTO_CHARS_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function detectCharacterName() {
    try {
      const blacklisted = /^(자료|메뉴|설정|채팅|목록|검색|프로필|추론|프리셋|연결|탐색기|배경화면|정규식|분기|테마|확장|횟수|weaver|loom|lumiverse|openrouter|gemini|claude|gpt|gemma)$/i;
      const isInvalid = (str) => {
        if (!str || str.length < 2 || str.length > 20) return true;
        if (blacklisted.test(str)) return true;
        if (/^[\d\s.,:/"'=\-+#@!?()[\]{}]+$/.test(str)) return true;
        return false;
      };

      const topTexts = Array.from(document.querySelectorAll("header *, nav *, div, span, h1, h2, h3, p")).filter((el) => {
        if (el.children.length > 0) return false;
        if (el.closest("article, [data-message-id], [class*='message' i], #spindle-ps-overlay, textarea")) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= 2 && r.top <= 56 && r.left >= 32 && r.left <= window.innerWidth * 0.65;
      });

      for (const el of topTexts) {
        const txt = (el.textContent || "").trim();
        if (isInvalid(txt)) continue;
        const parentTxt = (el.parentElement?.parentElement?.innerText || "").trim();
        if (parentTxt.includes("·") || /gemini|claude|gpt|argon|flash|carbon|gemma/i.test(parentTxt)) {
          return txt;
        }
      }
      if (document.title) {
        const t = document.title.split(/[-|·]/)[0].trim();
        if (!isInvalid(t)) return t;
      }
      for (const el of topTexts) {
        const txt = (el.textContent || "").trim();
        if (!isInvalid(txt) && /[가-힣a-zA-Z]/.test(txt)) return txt;
      }
    } catch (_) {}
    return "";
  }

  function showToast(msg) {
    let toast = document.getElementById("spindle-ps-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "spindle-ps-toast";
      toast.style.cssText = `
        position: fixed; bottom: 84px; left: 50%; transform: translateX(-50%);
        z-index: 2147483647; background: rgba(24, 24, 32, 0.95); color: #f3f4f6;
        border: 1px solid rgba(167, 139, 250, 0.45); border-radius: 999px;
        padding: 8px 16px; font-size: 12.5px; font-weight: 600;
        box-shadow: 0 8px 24px rgba(0,0,0,0.45); pointer-events: none;
        transition: opacity 0.2s; white-space: nowrap;
      `;
      document.documentElement.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.opacity = "1";
    clearTimeout(toast._t);
    toast._t = setTimeout(() => {
      toast.style.opacity = "0";
    }, 2400);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function clickOptionByKeyword(keyword, scope = document) {
    if (!keyword || !keyword.trim()) return false;
    const kw = keyword.trim().toLowerCase();

    const selects = Array.from(scope.querySelectorAll("select"));
    for (const sel of selects) {
      const opt = Array.from(sel.options).find((o) => (o.text || "").toLowerCase().includes(kw));
      if (opt) {
        sel.value = opt.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
    }

    const candidates = Array.from(
      scope.querySelectorAll("[role='option'], [role='menuitem'], li, button, div, span")
    ).filter((el) => {
      if (el.closest("#spindle-ps-overlay")) return false;
      if (el.children.length > 2) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const t = (el.textContent || "").trim().toLowerCase();
      return t && t.includes(kw) && t.length <= kw.length + 40;
    });

    if (candidates.length > 0) {
      candidates.sort((a, b) => (a.textContent || "").length - (b.textContent || "").length);
      candidates[0].click();
      return true;
    }
    return false;
  }

  // 라벨 옆 드롭다운의 현재 선택된 텍스트 읽기
  function readDropdownValueNearLabel(labelKeywords) {
    const allEls = Array.from(document.querySelectorAll("label, span, p, div, h3, h4")).filter((el) => {
      if (el.closest("#spindle-ps-overlay")) return false;
      if (el.children.length > 1) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const txt = (el.textContent || "").trim().toLowerCase();
      return labelKeywords.some((k) => txt === k || txt.startsWith(k));
    });

    for (const lbl of allEls) {
      let box = lbl.parentElement;
      for (let i = 0; i < 4 && box; i++) {
        const trigger = box.querySelector("select, button[role='combobox'], [aria-haspopup='listbox'], button");
        if (trigger && !trigger.closest("#spindle-ps-overlay")) {
          if (trigger.tagName === "SELECT") {
            const opt = trigger.options[trigger.selectedIndex];
            if (opt && opt.text) return opt.text.trim();
          } else {
            const val = (trigger.innerText || trigger.textContent || "").trim();
            if (val && val.length > 1 && val.length < 60) return val;
          }
        }
        box = box.parentElement;
      }
    }
    return "";
  }

  async function selectDropdownNearLabel(labelKeywords, targetValue) {
    if (!targetValue || !targetValue.trim()) return true;

    const allEls = Array.from(document.querySelectorAll("label, span, p, div, h3, h4")).filter((el) => {
      if (el.closest("#spindle-ps-overlay")) return false;
      if (el.children.length > 1) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const txt = (el.textContent || "").trim().toLowerCase();
      return labelKeywords.some((k) => txt === k || txt.startsWith(k));
    });

    for (const lbl of allEls) {
      let box = lbl.parentElement;
      for (let i = 0; i < 4 && box; i++) {
        const trigger = box.querySelector("select, button[role='combobox'], [aria-haspopup='listbox'], button");
        if (trigger && !trigger.closest("#spindle-ps-overlay")) {
          if (trigger.tagName === "SELECT") {
            const ok = await clickOptionByKeyword(targetValue, box);
            if (ok) return true;
          } else {
            trigger.click();
            await sleep(220);
            const ok = await clickOptionByKeyword(targetValue, document);
            if (ok) return true;
          }
        }
        box = box.parentElement;
      }
    }

    return await clickOptionByKeyword(targetValue, document);
  }

  async function ensureSettingsDrawerOpen() {
    const drawerVisible = Boolean(
      Array.from(document.querySelectorAll("div, nav, aside")).find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 180 && /프리셋|연결|추론|배경화면/.test(el.innerText || "");
      })
    );
    if (drawerVisible) return null;

    const topBtns = Array.from(document.querySelectorAll("button, [role='button']")).filter((btn) => {
      if (btn.closest("#spindle-ps-btn, #spindle-ps-overlay")) return false;
      const r = btn.getBoundingClientRect();
      return r.width > 0 && r.top >= 2 && r.top <= 56 && r.left >= window.innerWidth * 0.82;
    });
    if (topBtns.length > 0) {
      const opener = topBtns[topBtns.length - 1];
      opener.click();
      await sleep(280);
      return opener;
    }
    return null;
  }

  // 현재 루미버스에 적용된 프리셋/대화모델/요약모델을 자동으로 읽어오기
  async function captureCurrentSettings() {
    showToast("🔍 현재 프리셋·모델 상태 읽는 중...");
    const openedBtn = await ensureSettingsDrawerOpen();
    let preset = "";
    let chatModel = "";
    let summaryModel = "";

    try {
      await clickOptionByKeyword("프리셋", document);
      await sleep(180);
      preset = readDropdownValueNearLabel(["프리셋", "preset"]);

      await clickOptionByKeyword("연결", document);
      await sleep(180);
      chatModel = readDropdownValueNearLabel(["모델", "model", "대화 모델"]);

      await clickOptionByKeyword("요약", document);
      await sleep(180);
      summaryModel = readDropdownValueNearLabel(["요약 모델", "summary", "모델", "model"]);
    } catch (_) {}

    if (openedBtn) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    }
    return { preset, chatModel, summaryModel };
  }

  async function applyMode(modeKey, silent = false) {
    const modes = loadModes();
    const cfg = modes[modeKey];
    if (!cfg || isApplying) return;

    if (!cfg.preset && !cfg.chatModel && !cfg.summaryModel) {
      showToast(`⚠️ [${cfg.label}] 설정이 비어있습니다. 먼저 세팅을 저장해 주세요.`);
      openModal();
      return;
    }

    isApplying = true;
    if (!silent) showToast(`🔄 [${cfg.label}] 모드로 전환 중...`);

    try {
      const openedBtn = await ensureSettingsDrawerOpen();
      const results = [];

      if (cfg.preset) {
        await clickOptionByKeyword("프리셋", document);
        await sleep(180);
        const ok1 = await selectDropdownNearLabel(["프리셋", "preset"], cfg.preset);
        results.push(`프리셋:${ok1 ? "O" : "X"}`);
        await sleep(150);
      }

      if (cfg.chatModel) {
        await clickOptionByKeyword("연결", document);
        await sleep(180);
        const ok2 = await selectDropdownNearLabel(["모델", "model", "대화 모델"], cfg.chatModel);
        results.push(`대화:${ok2 ? "O" : "X"}`);
        await sleep(150);
      }

      if (cfg.summaryModel) {
        await clickOptionByKeyword("요약", document);
        await sleep(180);
        const ok3 = await selectDropdownNearLabel(["요약 모델", "summary", "모델", "model"], cfg.summaryModel);
        results.push(`요약:${ok3 ? "O" : "X"}`);
        await sleep(150);
      }

      if (openedBtn) {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      }

      setActiveMode(modeKey);
      showToast(`✅ [${cfg.label}] 전환 완료 (${results.join(" · ")})`);
    } catch (_) {
      showToast("⚠️ 전환 중 일부 항목을 찾지 못했습니다.");
    } finally {
      isApplying = false;
    }
  }

  function injectStyles() {
    if (document.getElementById("spindle-ps-style")) return;
    const style = document.createElement("style");
    style.id = "spindle-ps-style";
    style.textContent = `
      #spindle-ps-btn {
        border-radius: 999px;
        height: 28px;
        padding: 0 9px;
        margin-right: 4px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        flex-shrink: 0;
        transition: all 0.15s ease;
        touch-action: manipulation;
      }
      #spindle-ps-btn.mode-off {
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #d1d5db;
      }
      #spindle-ps-btn.mode-on {
        background: rgba(139, 92, 246, 0.25);
        border: 1px solid #8b5cf6;
        color: #ddd6fe;
      }
      #spindle-ps-overlay {
        position: fixed !important;
        inset: 0 !important;
        z-index: 2147483646 !important;
        background: rgba(10, 10, 14, 0.8) !important;
        backdrop-filter: blur(6px) !important;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        box-sizing: border-box;
      }
      #spindle-ps-modal {
        width: 100%;
        max-width: 380px;
        max-height: 86vh;
        background: #1b1a22;
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 18px;
        padding: 18px;
        color: #f3f4f6;
        display: flex;
        flex-direction: column;
        gap: 12px;
        overflow-y: auto;
        font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif;
        box-shadow: 0 20px 50px rgba(0,0,0,0.7);
      }
      .sps-box {
        background: #24222e;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 13px;
        padding: 12px;
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .sps-input {
        width: 100%;
        box-sizing: border-box;
        background: #1a1822;
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 9px;
        padding: 7px 10px;
        color: #ffffff;
        font-size: 12.5px;
        outline: none;
      }
      .sps-input:focus { border-color: #8b5cf6; }
      .sps-mini-btn {
        border: 1px solid rgba(255,255,255,0.15);
        background: rgba(255,255,255,0.06);
        color: #e5e7eb;
        border-radius: 8px;
        padding: 5px 9px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .sps-apply-btn {
        border: none;
        background: #8b5cf6;
        color: #ffffff;
        border-radius: 8px;
        padding: 6px 11px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .sps-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        background: rgba(139, 92, 246, 0.2);
        border: 1px solid rgba(139, 92, 246, 0.45);
        color: #ddd6fe;
        border-radius: 999px;
        padding: 3px 9px;
        font-size: 11.5px;
      }
    `;
    document.head.appendChild(style);
  }

  function updateTopButtonUI() {
    const btn = document.getElementById("spindle-ps-btn");
    if (!btn) return;
    const mode = getActiveMode();
    btn.className = mode === "on" ? "mode-on" : "mode-off";
    btn.innerHTML = mode === "on" ? `🎭 사칭O` : `👤 사칭X`;
  }

  function ensureModal() {
    if (document.getElementById("spindle-ps-overlay")) return;
    const overlay = document.createElement("div");
    overlay.id = "spindle-ps-overlay";
    overlay.innerHTML = `
      <div id="spindle-ps-modal">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size:16px; font-weight:700;">🎭 사칭 O / X 원클릭 스왑</span>
          <button type="button" id="sps-close-btn" style="background:transparent; border:none; color:#9ca3af; font-size:20px; cursor:pointer;">✕</button>
        </div>

        <div style="font-size:12px; color:#9ca3af; line-height:1.45;">
          상단 <b>[👤 사칭X / 🎭 사칭O]</b> 버튼을 <b>짧게 누르면 즉시 스왑</b>되고, <b>길게 누르면(또는 톱니바퀴)</b> 이 설정창이 열립니다.
        </div>

        <!-- 슬롯 1: 사칭 X -->
        <div class="sps-box">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-weight:700; font-size:13.5px; color:#e5e7eb;">👤 사칭 X (일반 모드)</span>
            <div style="display:flex; gap:5px;">
              <button type="button" class="sps-mini-btn" id="sps-cap-off">현재 세팅 불러오기</button>
              <button type="button" class="sps-apply-btn" id="sps-run-off">적용</button>
            </div>
          </div>
          <input class="sps-input" id="sps-off-preset" placeholder="프리셋 (일부 글자만 적어도 됨)" />
          <input class="sps-input" id="sps-off-chat" placeholder="대화 모델 (예: gemini-4-argon)" />
          <input class="sps-input" id="sps-off-sum" placeholder="요약 모델 (예: gemini-3.8-flash)" />
        </div>

        <!-- 슬롯 2: 사칭 O -->
        <div class="sps-box" style="border-color: rgba(139,92,246,0.35);">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-weight:700; font-size:13.5px; color:#c4b5fd;">🎭 사칭 O (유저사칭 모드)</span>
            <div style="display:flex; gap:5px;">
              <button type="button" class="sps-mini-btn" id="sps-cap-on">현재 세팅 불러오기</button>
              <button type="button" class="sps-apply-btn" id="sps-run-on">적용</button>
            </div>
          </div>
          <input class="sps-input" id="sps-on-preset" placeholder="프리셋 (일부 글자만 적어도 됨)" />
          <input class="sps-input" id="sps-on-chat" placeholder="대화 모델 (예: gemini-4-carbon)" />
          <input class="sps-input" id="sps-on-sum" placeholder="요약 모델 (예: gemini-3.8-flash)" />
        </div>

        <button type="button" class="sps-apply-btn" id="sps-save-all" style="width:100%; padding:10px; font-size:13px;">
          💾 두 모드 설정 저장하기
        </button>

        <!-- 선택 기능: 유저사칭 캐릭터 태그 등록 시 자동 스왑 -->
        <div class="sps-box">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:12.5px; font-weight:700; color:#d1d5db;">유저사칭 캐릭터 (방 입장 시 자동 전환)</span>
            <button type="button" class="sps-mini-btn" id="sps-add-cur-char">+ 현재 방 캐릭터 추가</button>
          </div>
          <div id="sps-char-chips" style="display:flex; flex-wrap:wrap; gap:6px; margin-top:2px;"></div>
        </div>
      </div>
    `;
    document.documentElement.appendChild(overlay);

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) overlay.style.display = "none";
    });
    overlay.querySelector("#sps-close-btn").addEventListener("click", () => {
      overlay.style.display = "none";
    });

    const syncInputsFromStorage = () => {
      const m = loadModes();
      overlay.querySelector("#sps-off-preset").value = m.off.preset || "";
      overlay.querySelector("#sps-off-chat").value = m.off.chatModel || "";
      overlay.querySelector("#sps-off-sum").value = m.off.summaryModel || "";
      overlay.querySelector("#sps-on-preset").value = m.on.preset || "";
      overlay.querySelector("#sps-on-chat").value = m.on.chatModel || "";
      overlay.querySelector("#sps-on-sum").value = m.on.summaryModel || "";
    };

    const readInputsToStorage = () => {
      const m = loadModes();
      m.off.preset = overlay.querySelector("#sps-off-preset").value.trim();
      m.off.chatModel = overlay.querySelector("#sps-off-chat").value.trim();
      m.off.summaryModel = overlay.querySelector("#sps-off-sum").value.trim();
      m.on.preset = overlay.querySelector("#sps-on-preset").value.trim();
      m.on.chatModel = overlay.querySelector("#sps-on-chat").value.trim();
      m.on.summaryModel = overlay.querySelector("#sps-on-sum").value.trim();
      saveModes(m);
    };

    overlay.querySelector("#sps-cap-off").addEventListener("click", async () => {
      const cur = await captureCurrentSettings();
      if (cur.preset) overlay.querySelector("#sps-off-preset").value = cur.preset;
      if (cur.chatModel) overlay.querySelector("#sps-off-chat").value = cur.chatModel;
      if (cur.summaryModel) overlay.querySelector("#sps-off-sum").value = cur.summaryModel;
      readInputsToStorage();
      showToast("📥 현재 세팅을 [사칭 X]에 불러왔습니다.");
    });

    overlay.querySelector("#sps-cap-on").addEventListener("click", async () => {
      const cur = await captureCurrentSettings();
      if (cur.preset) overlay.querySelector("#sps-on-preset").value = cur.preset;
      if (cur.chatModel) overlay.querySelector("#sps-on-chat").value = cur.chatModel;
      if (cur.summaryModel) overlay.querySelector("#sps-on-sum").value = cur.summaryModel;
      readInputsToStorage();
      showToast("📥 현재 세팅을 [사칭 O]에 불러왔습니다.");
    });

    overlay.querySelector("#sps-save-all").addEventListener("click", () => {
      readInputsToStorage();
      showToast("💾 저장되었습니다!");
    });

    overlay.querySelector("#sps-run-off").addEventListener("click", async () => {
      readInputsToStorage();
      overlay.style.display = "none";
      await applyMode("off");
    });

    overlay.querySelector("#sps-run-on").addEventListener("click", async () => {
      readInputsToStorage();
      overlay.style.display = "none";
      await applyMode("on");
    });

    const renderChips = () => {
      const box = overlay.querySelector("#sps-char-chips");
      const chars = loadImpersonationChars();
      if (chars.length === 0) {
        box.innerHTML = `<span style="font-size:11.5px; color:#6b7280;">등록된 캐릭터 없음 (없어도 상단 버튼으로 수동 스왑 가능)</span>`;
        return;
      }
      box.innerHTML = "";
      chars.forEach((c) => {
        const chip = document.createElement("span");
        chip.className = "sps-chip";
        chip.innerHTML = `${c} <b style="cursor:pointer; margin-left:3px;">✕</b>`;
        chip.querySelector("b").addEventListener("click", () => {
          saveImpersonationChars(loadImpersonationChars().filter((x) => x !== c));
          renderChips();
        });
        box.appendChild(chip);
      });
    };

    overlay.querySelector("#sps-add-cur-char").addEventListener("click", () => {
      const cur = detectCharacterName();
      if (!cur) {
        showToast("현재 캐릭터 이름을 감지하지 못했습니다.");
        return;
      }
      const list = loadImpersonationChars();
      if (!list.includes(cur)) {
        list.push(cur);
        saveImpersonationChars(list);
        renderChips();
        showToast(`🎭 [${cur}] 유저사칭 캐릭터에 추가됨`);
      }
    });

    overlay._refresh = () => {
      syncInputsFromStorage();
      renderChips();
    };
  }

  function openModal() {
    ensureModal();
    const overlay = document.getElementById("spindle-ps-overlay");
    overlay._refresh?.();
    overlay.style.display = "flex";
  }

  function checkAutoCharacterMode() {
    if (isApplying) return;
    const chars = loadImpersonationChars();
    if (chars.length === 0) return;

    const cur = detectCharacterName();
    if (!cur || cur === lastAutoChar) return;
    lastAutoChar = cur;

    const isImpersonationChar = chars.some((c) => cur.includes(c) || c.includes(cur));
    const targetMode = isImpersonationChar ? "on" : "off";
    if (getActiveMode() !== targetMode) {
      void applyMode(targetMode);
    }
  }

  function injectHeaderButton() {
    injectStyles();
    checkAutoCharacterMode();

    if (document.getElementById("spindle-ps-btn")) return;

    const topSvgs = Array.from(document.querySelectorAll("svg")).filter((svg) => {
      if (svg.closest("#spindle-ps-btn, #spindle-lumitalk-btn, textarea")) return false;
      if (svg.closest("article, [data-message-id], [class*='message' i]")) return false;
      const r = svg.getBoundingClientRect();
      return r.width >= 12 && r.width <= 32 && r.height >= 12 && r.height <= 32 && r.top >= 2 && r.top <= 56 && r.left >= window.innerWidth * 0.42;
    });
    if (topSvgs.length < 2) return;

    topSvgs.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const firstSvg = topSvgs[0];
    let iconBox = firstSvg;
    while (iconBox.parentElement) {
      const pr = iconBox.parentElement.getBoundingClientRect();
      if (pr.width > 0 && pr.width <= 56 && pr.height > 0 && pr.height <= 56) {
        iconBox = iconBox.parentElement;
      } else {
        break;
      }
    }

    const parent = iconBox.parentElement;
    if (!parent || parent.getBoundingClientRect().height > 72) return;

    const btn = document.createElement("button");
    btn.id = "spindle-ps-btn";
    btn.type = "button";
    btn.title = "짧게 클릭: 사칭 O/X 즉시 스왑 | 길게 누르기: 설정";

    let pressTimer = null;
    let longPressed = false;

    btn.addEventListener("pointerdown", () => {
      longPressed = false;
      pressTimer = setTimeout(() => {
        longPressed = true;
        openModal();
      }, 450);
    });

    btn.addEventListener("pointerup", () => {
      clearTimeout(pressTimer);
    });
    btn.addEventListener("pointercancel", () => {
      clearTimeout(pressTimer);
    });

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (longPressed) return;
      const modes = loadModes();
      if (!modes.off.preset && !modes.off.chatModel && !modes.on.preset && !modes.on.chatModel) {
        openModal();
        return;
      }
      const next = getActiveMode() === "on" ? "off" : "on";
      void applyMode(next);
    });

    parent.insertBefore(btn, iconBox);
    updateTopButtonUI();
  }

  let timer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(injectHeaderButton, 180);
  });

  injectHeaderButton();
  observer.observe(document.body, { childList: true, subtree: true });

  window.__spindlePresetSwitcherCleanup = () => {
    clearTimeout(timer);
    observer.disconnect();
    document.getElementById("spindle-ps-btn")?.remove();
    document.getElementById("spindle-ps-overlay")?.remove();
    document.getElementById("spindle-ps-style")?.remove();
    document.getElementById("spindle-ps-toast")?.remove();
  };
}
