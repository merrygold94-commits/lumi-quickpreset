export function setup(ctx) {
  if (typeof window.__spindlePresetSwitcherCleanup === "function") {
    try {
      window.__spindlePresetSwitcherCleanup();
    } catch (_) {}
  }

  const STORAGE_KEY = "spindle_impersonation_full_v3";
  const ACTIVE_MODE_KEY = "spindle_impersonation_active_v3";
  const AUTO_CHARS_KEY = "spindle_impersonation_chars_v3";

  let isApplying = false;
  let lastAutoCharId = "";

  const DEFAULT_MODES = {
    off: {
      label: "사칭 X (일반)",
      profileId: "",
      presetName: "",
      summaryProfileId: ""
    },
    on: {
      label: "사칭 O (유저사칭)",
      profileId: "",
      presetName: "",
      summaryProfileId: ""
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
      return localStorage.getItem(ACTIVE_MODE_KEY) === "on" ? "on" : "off";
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

  function loadAutoChars() {
    try {
      const raw = JSON.parse(localStorage.getItem(AUTO_CHARS_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveAutoChars(list) {
    try {
      localStorage.setItem(AUTO_CHARS_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function showToast(msg, duration = 3200) {
    let toast = document.getElementById("spindle-ps-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "spindle-ps-toast";
      toast.style.cssText = `
        position: fixed; bottom: 84px; left: 50%; transform: translateX(-50%);
        z-index: 2147483647; background: rgba(24, 24, 32, 0.96); color: #f3f4f6;
        border: 1px solid rgba(167, 139, 250, 0.5); border-radius: 999px;
        padding: 8px 16px; font-size: 12.5px; font-weight: 600;
        box-shadow: 0 8px 24px rgba(0,0,0,0.5); pointer-events: none;
        transition: opacity 0.2s; white-space: nowrap;
      `;
      document.documentElement.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.opacity = "1";
    clearTimeout(toast._t);
    toast._t = setTimeout(() => {
      toast.style.opacity = "0";
    }, duration);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || "").replace(/\s+/g, "").toLowerCase();

  function setReactSelectValue(sel, value) {
    if (!sel) return false;
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value")?.set;
    if (nativeSetter) {
      nativeSetter.call(sel, value);
    } else {
      sel.value = value;
    }
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function triggerReactClick(el) {
    if (!el) return false;
    let cur = el;
    let invoked = false;

    while (cur && cur !== document.body) {
      const propKey = Object.keys(cur).find((k) => k.startsWith("__reactProps$"));
      if (propKey && cur[propKey]) {
        const props = cur[propKey];
        const fakeEvent = {
          preventDefault() {},
          stopPropagation() {},
          target: cur,
          currentTarget: cur,
          button: 0,
          buttons: 1,
          type: "click",
          nativeEvent: new MouseEvent("click", { bubbles: true })
        };
        if (typeof props.onPointerDown === "function") {
          try { props.onPointerDown({ ...fakeEvent, type: "pointerdown" }); invoked = true; } catch (_) {}
        }
        if (typeof props.onMouseDown === "function") {
          try { props.onMouseDown({ ...fakeEvent, type: "mousedown" }); invoked = true; } catch (_) {}
        }
        if (typeof props.onClick === "function") {
          try { props.onClick(fakeEvent); invoked = true; } catch (_) {}
        }
        if (invoked) break;
      }
      cur = cur.parentElement;
    }

    try {
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
      el.click();
    } catch (_) {}

    return invoked;
  }

  async function getActiveCharacterInfo() {
    try {
      const active = await ctx.state?.get("chat.active");
      const charId = active?.characterId || active?.character_id || "";
      let charName = active?.characterName || active?.name || "";
      if (!charName && charId && typeof ctx.characters?.get === "function") {
        const ch = await ctx.characters.get(charId);
        charName = ch?.name || "";
      }
      return { charId, charName };
    } catch (_) {
      return { charId: "", charName: "" };
    }
  }

  async function ensureSettingsModalOpen() {
    const isAlreadyOpen = () =>
      Boolean(
        Array.from(document.querySelectorAll("*")).find((el) => {
          if (el.closest("#spindle-ps-overlay")) return false;
          if (el.children.length > 0) return false;
          const t = (el.textContent || "").trim();
          return t === "Weaver" || t === "Council";
        })
      );

    if (isAlreadyOpen()) return false;

    const topButtons = Array.from(document.querySelectorAll("button, [role='button']")).filter((btn) => {
      if (btn.closest("#spindle-ps-btn, #spindle-ps-overlay")) return false;
      const r = btn.getBoundingClientRect();
      return r.width > 0 && r.top >= 0 && r.top <= 64 && r.left >= window.innerWidth * 0.84;
    });

    if (topButtons.length > 0) {
      triggerReactClick(topButtons[topButtons.length - 1]);
      for (let i = 0; i < 12; i++) {
        await sleep(100);
        if (isAlreadyOpen()) return true;
      }
    }
    return false;
  }

  async function clickSettingsTopTab(tabLabel) {
    const allLeaves = Array.from(document.querySelectorAll("*")).filter((el) => {
      if (el.closest("#spindle-ps-overlay")) return false;
      if (el.children.length > 0) return false;
      return (el.textContent || "").trim() === tabLabel;
    });

    for (const leaf of allLeaves) {
      const btn = leaf.closest("button, [role='tab'], [role='button']") || leaf;
      const r = btn.getBoundingClientRect();
      if (r.top >= 0 && r.top <= 135) {
        let p = btn.parentElement;
        while (p && p !== document.body) {
          if (p.scrollWidth > p.clientWidth) {
            p.scrollLeft = Math.max(0, btn.offsetLeft - 40);
            break;
          }
          p = p.parentElement;
        }
        await sleep(80);
        triggerReactClick(btn);
        await sleep(340);
        return true;
      }
    }
    return false;
  }

  async function pickFromOpenedMenu(keyword, beforeNodes, triggerEl) {
    const kw = norm(keyword);
    if (!kw) return false;

    for (let attempt = 0; attempt < 9; attempt++) {
      // 1) 네이티브 <select> 확인
      const selects = Array.from(document.querySelectorAll("select")).filter(
        (s) => !s.closest("#spindle-ps-overlay")
      );
      for (const sel of selects) {
        const opt = Array.from(sel.options).find((o) => norm(o.text).includes(kw));
        if (opt) {
          setReactSelectValue(sel, opt.value);
          await sleep(220);
          return true;
        }
      }

      // 2) 새로 렌더링된 팝업 아이템 확인
      const allElems = Array.from(document.querySelectorAll("*")).filter((el) => {
        if (el.closest("#spindle-ps-overlay")) return false;
        if (triggerEl && (el === triggerEl || triggerEl.contains(el))) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 30 || r.height < 14) return false;
        const txt = norm(el.innerText || el.textContent || "");
        return txt.includes(kw) && txt.length <= kw.length + 45;
      });

      const newlyRendered = allElems.filter((el) => !beforeNodes.has(el));
      const candidates = newlyRendered.length > 0 ? newlyRendered : allElems;

      if (candidates.length > 0) {
        candidates.sort((a, b) => (a.textContent || "").length - (b.textContent || "").length);
        const leaf = candidates[0];
        let clickTarget = leaf;
        let cur = leaf;
        while (cur && cur !== document.body) {
          const pk = Object.keys(cur).find((k) => k.startsWith("__reactProps$"));
          if (pk && typeof cur[pk]?.onClick === "function") {
            clickTarget = cur;
            break;
          }
          cur = cur.parentElement;
        }
        triggerReactClick(clickTarget);
        await sleep(300);
        return true;
      }

      await sleep(130);
    }
    return false;
  }

  // 1) Loom 프리셋 전환 (좌표 제한 없이 전체 DOM에서 <select> 및 "(블록 N개)" 트리거 스캔)
  async function switchLoomPreset(presetName) {
    if (!presetName || !presetName.trim()) return null;
    const tabOk = await clickSettingsTopTab("프리셋");
    if (!tabOk) return false;

    const kw = norm(presetName);

    // 1단계: 페이지 내 모든 <select>에서 옵션 검색
    const selects = Array.from(document.querySelectorAll("select")).filter(
      (s) => !s.closest("#spindle-ps-overlay")
    );
    for (const sel of selects) {
      const opt = Array.from(sel.options).find((o) => norm(o.text).includes(kw));
      if (opt) {
        setReactSelectValue(sel, opt.value);
        await sleep(250);
        return true;
      }
    }

    // 2단계: "(블록 N개)" 텍스트를 포함한 요소를 좌표 제한 없이 전체 탐색
    const blockLeaf = Array.from(document.querySelectorAll("*")).find((el) => {
      if (el.closest("#spindle-ps-overlay")) return false;
      if (el.children.length > 1) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      return /\(블록\s*\d+개\)/.test(el.textContent || "");
    });

    if (!blockLeaf) return false;

    // 이미 해당 프리셋이 선택된 상태면 성공 처리
    if (norm(blockLeaf.textContent || "").includes(kw)) {
      return true;
    }

    // 위로 올라가며 React 핸들러 또는 button/combobox 역할을 가진 실제 드롭다운 박스 찾기
    let trigger = blockLeaf;
    let cur = blockLeaf;
    while (cur && cur !== document.body) {
      const pk = Object.keys(cur).find((k) => k.startsWith("__reactProps$"));
      const hasHandler = pk && (
        typeof cur[pk]?.onClick === "function" ||
        typeof cur[pk]?.onPointerDown === "function" ||
        typeof cur[pk]?.onMouseDown === "function"
      );
      if (
        hasHandler ||
        cur.tagName === "BUTTON" ||
        cur.getAttribute("role") === "combobox" ||
        cur.hasAttribute("aria-haspopup")
      ) {
        trigger = cur;
        break;
      }
      cur = cur.parentElement;
    }

    const beforeNodes = new Set(document.querySelectorAll("*"));
    triggerReactClick(trigger);
    await sleep(300);

    // 키보드 화살표/Enter 방식 폴백도 함께 시도
    if (document.querySelectorAll("*").length === beforeNodes.size) {
      trigger.focus?.();
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
      await sleep(250);
    }

    return await pickFromOpenedMenu(presetName, beforeNodes, trigger);
  }

  // 2) 요약 전용 연결 모델 전환
  async function switchSummaryProfile(profileName) {
    if (!profileName || !profileName.trim()) return null;
    const tabOk = await clickSettingsTopTab("요약");
    if (!tabOk) return false;

    const findConnProfileLabel = () =>
      Array.from(document.querySelectorAll("*")).find((el) => {
        if (el.closest("#spindle-ps-overlay")) return false;
        if (el.children.length > 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (el.textContent || "").trim() === "연결 프로필";
      });

    let lbl = findConnProfileLabel();
    if (!lbl) {
      const dedicatedLeaf = Array.from(document.querySelectorAll("*")).find((el) => {
        if (el.closest("#spindle-ps-overlay")) return false;
        if (el.children.length > 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (el.textContent || "").trim() === "전용 연결";
      });
      if (dedicatedLeaf) {
        triggerReactClick(dedicatedLeaf.closest("button, [role='button']") || dedicatedLeaf);
        await sleep(300);
        lbl = findConnProfileLabel();
      }
    }

    if (!lbl) return false;
    lbl.scrollIntoView?.({ block: "center", inline: "nearest" });
    await sleep(120);

    const lblRect = lbl.getBoundingClientRect();
    const triggerCandidates = Array.from(
      document.querySelectorAll("button, [role='combobox'], [role='button'], [aria-haspopup], select, div")
    ).filter((el) => {
      if (el.closest("#spindle-ps-overlay")) return false;
      if (el === lbl || el.contains(lbl)) return false;
      const r = el.getBoundingClientRect();
      return (
        r.width >= 160 &&
        r.height >= 34 &&
        r.height <= 95 &&
        r.top >= lblRect.bottom - 2 &&
        r.top <= lblRect.bottom + 90
      );
    });

    if (triggerCandidates.length === 0) return false;
    triggerCandidates.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    const trigger = triggerCandidates[0];

    if (trigger.tagName === "SELECT") {
      const opt = Array.from(trigger.options).find((o) => norm(o.text).includes(norm(profileName)));
      if (opt) {
        setReactSelectValue(trigger, opt.value);
        await sleep(220);
        return true;
      }
    }

    if (norm(trigger.innerText || trigger.textContent).includes(norm(profileName))) {
      return true;
    }

    const beforeNodes = new Set(document.querySelectorAll("*"));
    triggerReactClick(trigger);
    await sleep(280);
    return await pickFromOpenedMenu(profileName, beforeNodes, trigger);
  }

  async function applyMode(modeKey) {
    const modes = loadModes();
    const cfg = modes[modeKey];
    if (!cfg || isApplying) return;

    if (!cfg.profileId && !cfg.presetName && !cfg.summaryProfileId) {
      showToast(`⚠️ [${cfg.label}] 설정이 비어있습니다. 먼저 지정해 주세요.`);
      await openModal();
      return;
    }

    isApplying = true;
    showToast(`⏳ [${cfg.label}] 전환 중...`, 2200);

    try {
      const profiles = (await ctx.connections?.list()) || [];
      const status = [];

      // 1. 대화 모델 전환 (공식 Spindle API)
      if (cfg.profileId) {
        const target = profiles.find((p) => p.id === cfg.profileId);
        if (target) {
          if (typeof ctx.connections?.setActiveAcknowledged === "function") {
            await ctx.connections.setActiveAcknowledged(target.id);
          } else {
            await ctx.connections.setActive(target.id);
          }
          status.push(`대화:${target.name}`);
        }
      }

      // 2. 프리셋 또는 요약 모델 전환
      const needModal = Boolean(cfg.presetName || cfg.summaryProfileId);
      let openedByUs = false;

      if (needModal) {
        openedByUs = await ensureSettingsModalOpen();

        if (cfg.presetName) {
          const okPreset = await switchLoomPreset(cfg.presetName);
          status.push(`프리셋:${okPreset ? cfg.presetName : "실패"}`);
        }

        if (cfg.summaryProfileId) {
          const sumTarget = profiles.find((p) => p.id === cfg.summaryProfileId);
          if (sumTarget) {
            const okSum = await switchSummaryProfile(sumTarget.name);
            status.push(`요약:${okSum ? sumTarget.name : "실패"}`);
          }
        }

        if (openedByUs) {
          const closeBtn = Array.from(document.querySelectorAll("button")).find((btn) => {
            if (btn.closest("#spindle-ps-overlay")) return false;
            const r = btn.getBoundingClientRect();
            const txt = (btn.textContent || "").trim();
            return (
              r.width > 0 &&
              r.top >= 80 &&
              r.top <= 170 &&
              r.left >= window.innerWidth * 0.8 &&
              (txt === "✕" || txt === "×" || btn.querySelector("svg"))
            );
          });
          if (closeBtn) triggerReactClick(closeBtn);
          else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
        }
      }

      setActiveMode(modeKey);
      showToast(`✅ [${cfg.label}] ${status.join(" · ")}`, 3600);
    } catch (err) {
      showToast(`❌ 전환 실패: ${err?.message || err}`);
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
        border: 1px solid rgba(255, 255, 255, 0.15);
        color: #d1d5db;
      }
      #spindle-ps-btn.mode-on {
        background: rgba(139, 92, 246, 0.28);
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
      .sps-lbl {
        font-size: 11px;
        color: #9ca3af;
        margin-bottom: -3px;
      }
      .sps-select, .sps-input {
        width: 100%;
        box-sizing: border-box;
        background: #1a1822;
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 9px;
        padding: 8px 10px;
        color: #ffffff;
        font-size: 12.5px;
        outline: none;
      }
      .sps-select:focus, .sps-input:focus { border-color: #8b5cf6; }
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
          <span style="font-size:16px; font-weight:700;">🎭 사칭 O / X 일괄 스왑</span>
          <button type="button" id="sps-close-btn" style="background:transparent; border:none; color:#9ca3af; font-size:20px; cursor:pointer;">✕</button>
        </div>

        <div style="font-size:12px; color:#9ca3af; line-height:1.45;">
          상단 <b>[👤 사칭X / 🎭 사칭O]</b> 버튼을 <b>짧게 터치하면 즉시 전환</b>되고, <b>길게 누르면</b> 이 설정창이 열립니다.
        </div>

        <div class="sps-box">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-weight:700; font-size:13.5px; color:#e5e7eb;">👤 사칭 X (일반 모드)</span>
            <button type="button" class="sps-apply-btn" id="sps-run-off">적용</button>
          </div>
          <span class="sps-lbl">대화 모델 프로필</span>
          <select class="sps-select" id="sps-off-profile"></select>
          <span class="sps-lbl">Loom 프리셋 이름 (일부 글자만 적어도 일치)</span>
          <input class="sps-input" id="sps-off-preset" placeholder="예: 커스텀 프리셋" />
          <span class="sps-lbl">요약 전용 연결 프로필</span>
          <select class="sps-select" id="sps-off-sum"></select>
        </div>

        <div class="sps-box" style="border-color: rgba(139,92,246,0.35);">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-weight:700; font-size:13.5px; color:#c4b5fd;">🎭 사칭 O (유저사칭 모드)</span>
            <button type="button" class="sps-apply-btn" id="sps-run-on">적용</button>
          </div>
          <span class="sps-lbl">대화 모델 프로필</span>
          <select class="sps-select" id="sps-on-profile"></select>
          <span class="sps-lbl">Loom 프리셋 이름 (일부 글자만 적어도 일치)</span>
          <input class="sps-input" id="sps-on-preset" placeholder="예: 유저 사칭" />
          <span class="sps-lbl">요약 전용 연결 프로필</span>
          <select class="sps-select" id="sps-on-sum"></select>
        </div>

        <button type="button" class="sps-apply-btn" id="sps-save-all" style="width:100%; padding:10px; font-size:13px;">
          💾 설정 저장하기
        </button>

        <div class="sps-box">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:12.5px; font-weight:700; color:#d1d5db;">유저사칭 캐릭터 (입장 시 자동 사칭O)</span>
            <button type="button" class="sps-mini-btn" id="sps-add-cur-char">+ 현재 캐릭터 추가</button>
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

    const readInputsToStorage = () => {
      const m = loadModes();
      m.off.profileId = overlay.querySelector("#sps-off-profile").value;
      m.off.presetName = overlay.querySelector("#sps-off-preset").value.trim();
      m.off.summaryProfileId = overlay.querySelector("#sps-off-sum").value;
      m.on.profileId = overlay.querySelector("#sps-on-profile").value;
      m.on.presetName = overlay.querySelector("#sps-on-preset").value.trim();
      m.on.summaryProfileId = overlay.querySelector("#sps-on-sum").value;
      saveModes(m);
    };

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
      const chars = loadAutoChars();
      if (chars.length === 0) {
        box.innerHTML = `<span style="font-size:11.5px; color:#6b7280;">등록된 캐릭터 없음 (상단 버튼 터치로 수동 스왑 가능)</span>`;
        return;
      }
      box.innerHTML = "";
      chars.forEach((item) => {
        const chip = document.createElement("span");
        chip.className = "sps-chip";
        chip.innerHTML = `${item.name || item.id} <b style="cursor:pointer; margin-left:3px;">✕</b>`;
        chip.querySelector("b").addEventListener("click", () => {
          saveAutoChars(loadAutoChars().filter((x) => x.id !== item.id));
          renderChips();
        });
        box.appendChild(chip);
      });
    };

    overlay.querySelector("#sps-add-cur-char").addEventListener("click", async () => {
      const { charId, charName } = await getActiveCharacterInfo();
      if (!charId) {
        showToast("현재 채팅방 캐릭터 정보를 찾지 못했습니다.");
        return;
      }
      const list = loadAutoChars();
      if (!list.some((x) => x.id === charId)) {
        list.push({ id: charId, name: charName || charId.slice(0, 8) });
        saveAutoChars(list);
        renderChips();
        showToast(`🎭 [${charName || "현재 캐릭터"}] 자동 전환 목록에 추가됨`);
      }
    });

    overlay._refresh = async () => {
      const profiles = (await ctx.connections?.list()) || [];
      const m = loadModes();

      const buildOptions = (selectedId, emptyLabel) => {
        let html = `<option value="">${emptyLabel}</option>`;
        profiles.forEach((p) => {
          const sel = p.id === selectedId ? "selected" : "";
          html += `<option value="${p.id}" ${sel}>${p.name} (${p.model})</option>`;
        });
        return html;
      };

      overlay.querySelector("#sps-off-profile").innerHTML = buildOptions(m.off.profileId, "-- 대화 모델 선택 --");
      overlay.querySelector("#sps-off-sum").innerHTML = buildOptions(m.off.summaryProfileId, "-- 요약 전용 연결 선택 --");
      overlay.querySelector("#sps-on-profile").innerHTML = buildOptions(m.on.profileId, "-- 대화 모델 선택 --");
      overlay.querySelector("#sps-on-sum").innerHTML = buildOptions(m.on.summaryProfileId, "-- 요약 전용 연결 선택 --");

      overlay.querySelector("#sps-off-preset").value = m.off.presetName || "";
      overlay.querySelector("#sps-on-preset").value = m.on.presetName || "";
      renderChips();
    };
  }

  async function openModal() {
    ensureModal();
    const overlay = document.getElementById("spindle-ps-overlay");
    await overlay._refresh?.();
    overlay.style.display = "flex";
  }

  async function checkAutoCharacterSwitch() {
    if (isApplying) return;
    const list = loadAutoChars();
    if (list.length === 0) return;

    const { charId } = await getActiveCharacterInfo();
    if (!charId || charId === lastAutoCharId) return;
    lastAutoCharId = charId;

    const targetMode = list.some((x) => x.id === charId) ? "on" : "off";
    if (getActiveMode() !== targetMode) {
      await applyMode(targetMode);
    }
  }

  function injectHeaderButton() {
    injectStyles();
    void checkAutoCharacterSwitch();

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
    btn.title = "짧게 터치: 사칭 O/X 즉시 전환 | 길게 누르기: 설정";

    let pressTimer = null;
    let longPressed = false;

    btn.addEventListener("pointerdown", () => {
      longPressed = false;
      pressTimer = setTimeout(() => {
        longPressed = true;
        void openModal();
      }, 450);
    });
    btn.addEventListener("pointerup", () => clearTimeout(pressTimer));
    btn.addEventListener("pointercancel", () => clearTimeout(pressTimer));

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (longPressed) return;
      const modes = loadModes();
      if (!modes.off.profileId && !modes.on.profileId && !modes.off.presetName && !modes.on.presetName) {
        void openModal();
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
