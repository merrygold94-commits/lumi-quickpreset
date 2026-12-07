export function setup(ctx) {
  if (typeof window.__spindlePresetSwitcherCleanup === "function") {
    try {
      window.__spindlePresetSwitcherCleanup();
    } catch (_) {}
  }

  const STORAGE_KEY = "spindle_impersonation_full_v3";
  const MODEL_MAP_KEY = "spindle_model_preset_map_v1";
  const ACTIVE_MODE_KEY = "spindle_impersonation_active_v3";
  const AUTO_CHARS_KEY = "spindle_impersonation_chars_v3";

  let isApplying = false;
  let lastAutoCharId = "";
  let lastObservedProfileId = "";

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

  function loadModelMap() {
    try {
      const saved = JSON.parse(localStorage.getItem(MODEL_MAP_KEY) || "{}");
      return saved && typeof saved === "object" ? saved : {};
    } catch (_) {
      return {};
    }
  }

  function saveModelMap(map) {
    try {
      localStorage.setItem(MODEL_MAP_KEY, JSON.stringify(map));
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

  function showToast(msg, duration = 3400) {
    let toast = document.getElementById("spindle-ps-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "spindle-ps-toast";
      toast.style.cssText = `
        position: fixed; bottom: 84px; left: 50%; transform: translateX(-50%);
        z-index: 2147483647; background: rgba(24, 24, 32, 0.96); color: #f3f4f6;
        border: 1px solid rgba(167, 139, 250, 0.5); border-radius: 999px;
        padding: 8px 16px; font-size: 12px; font-weight: 600;
        box-shadow: 0 8px 24px rgba(0,0,0,0.5); pointer-events: none;
        transition: opacity 0.2s; max-width: 92vw; text-align: center;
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

  function getReactProps(el) {
    if (!el) return null;
    const pk = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
    return pk ? el[pk] : null;
  }

  function findClickableWrapper(el) {
    if (!el) return null;
    let cur = el;
    while (cur && cur !== document.body) {
      const props = getReactProps(cur);
      const hasHandler =
        props &&
        (typeof props.onClick === "function" ||
          typeof props.onPointerDown === "function" ||
          typeof props.onMouseDown === "function" ||
          typeof props.onTouchStart === "function" ||
          typeof props.onTouchEnd === "function");
      if (
        hasHandler ||
        cur.tagName === "BUTTON" ||
        cur.getAttribute("role") === "combobox" ||
        cur.getAttribute("role") === "button" ||
        cur.getAttribute("role") === "option" ||
        cur.hasAttribute("aria-haspopup")
      ) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return el;
  }

  function triggerNativeTap(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    const cx = Math.max(1, rect.left + rect.width / 2);
    const cy = Math.max(1, rect.top + rect.height / 2);

    let cur = el;
    let invoked = false;
    while (cur && cur !== document.body) {
      const props = getReactProps(cur);
      if (props) {
        const fakeEvent = {
          preventDefault() {},
          stopPropagation() {},
          target: cur,
          currentTarget: cur,
          button: 0,
          buttons: 1,
          type: "click",
          nativeEvent: new MouseEvent("click", { bubbles: true, clientX: cx, clientY: cy })
        };
        if (typeof props.onTouchStart === "function") {
          try { props.onTouchStart({ ...fakeEvent, type: "touchstart" }); invoked = true; } catch (_) {}
        }
        if (typeof props.onPointerDown === "function") {
          try { props.onPointerDown({ ...fakeEvent, type: "pointerdown" }); invoked = true; } catch (_) {}
        }
        if (typeof props.onMouseDown === "function") {
          try { props.onMouseDown({ ...fakeEvent, type: "mousedown" }); invoked = true; } catch (_) {}
        }
        if (typeof props.onTouchEnd === "function") {
          try { props.onTouchEnd({ ...fakeEvent, type: "touchend" }); invoked = true; } catch (_) {}
        }
        if (typeof props.onClick === "function") {
          try { props.onClick(fakeEvent); invoked = true; } catch (_) {}
        }
        if (invoked) break;
      }
      cur = cur.parentElement;
    }

    try {
      if (typeof Touch === "function" && typeof TouchEvent === "function") {
        const touchObj = new Touch({
          identifier: Date.now(),
          target: el,
          clientX: cx,
          clientY: cy,
          pageX: cx + window.scrollX,
          pageY: cy + window.scrollY,
          radiusX: 4,
          radiusY: 4,
          rotationAngle: 0,
          force: 1
        });
        el.dispatchEvent(new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          view: window,
          touches: [touchObj],
          targetTouches: [touchObj],
          changedTouches: [touchObj]
        }));
        el.dispatchEvent(new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          view: window,
          touches: [],
          targetTouches: [],
          changedTouches: [touchObj]
        }));
      }
    } catch (_) {}

    try {
      const common = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy, button: 0 };
      el.dispatchEvent(new PointerEvent("pointerdown", { ...common, pointerId: 1, pointerType: "touch", isPrimary: true }));
      el.dispatchEvent(new MouseEvent("mousedown", { ...common, buttons: 1 }));
      el.dispatchEvent(new PointerEvent("pointerup", { ...common, pointerId: 1, pointerType: "touch", isPrimary: true }));
      el.dispatchEvent(new MouseEvent("mouseup", { ...common, buttons: 0 }));
      el.click();
    } catch (_) {}

    return invoked;
  }

  function getBottomTextarea() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const textareas = Array.from(document.querySelectorAll("textarea")).filter((el) => {
      if (el.closest("#spindle-ghost-panel, #spindle-ghost-cfg-modal, #spindle-lumitalk-overlay, #spindle-ps-overlay")) {
        return false;
      }
      if (el.offsetParent === null && window.getComputedStyle(el).position !== "fixed") return false;
      const r = el.getBoundingClientRect();
      return r.width > 120 && r.height > 0 && r.top > vh * 0.4 && r.bottom <= vh + 10 && r.left >= -5 && r.right <= vw + 5;
    });
    if (textareas.length === 0) return null;
    textareas.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    return textareas[textareas.length - 1];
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

  function isSettingsDrawerOpen() {
    return Boolean(
      Array.from(document.querySelectorAll("*")).find((el) => {
        if (el.closest("#spindle-ps-overlay")) return false;
        if (el.children.length > 0) return false;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        const t = (el.textContent || "").trim();
        return t === "Weaver" || t === "Council";
      })
    );
  }

  async function ensureSettingsModalOpen() {
    if (isSettingsDrawerOpen()) return false;

    const topButtons = Array.from(document.querySelectorAll("button, [role='button']")).filter((btn) => {
      if (btn.closest("#spindle-ps-btn, #spindle-lumitalk-btn, #spindle-ps-overlay")) return false;
      const r = btn.getBoundingClientRect();
      return r.width > 0 && r.top >= 0 && r.top <= 64 && r.left >= window.innerWidth * 0.84;
    });

    if (topButtons.length > 0) {
      triggerNativeTap(topButtons[topButtons.length - 1]);
      for (let i = 0; i < 12; i++) {
        await sleep(100);
        if (isSettingsDrawerOpen()) return true;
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
        triggerNativeTap(btn);
        await sleep(340);
        return true;
      }
    }
    return false;
  }

  async function pickProfileFromOpenedSheet(keywords, beforeNodes, triggerEl) {
    const kws = keywords.map(norm).filter(Boolean);
    if (kws.length === 0) return false;

    for (let attempt = 0; attempt < 12; attempt++) {
      const selects = Array.from(document.querySelectorAll("select")).filter(
        (s) => !s.closest("#spindle-ps-overlay")
      );
      for (const sel of selects) {
        const opt = Array.from(sel.options).find((o) =>
          kws.some((kw) => norm(o.text).includes(kw))
        );
        if (opt) {
          setReactSelectValue(sel, opt.value);
          await sleep(220);
          return true;
        }
      }

      const leafMatches = Array.from(document.querySelectorAll("*")).filter((el) => {
        if (el.closest("#spindle-ps-overlay")) return false;
        if (triggerEl && (el === triggerEl || triggerEl.contains(el))) return false;
        if (beforeNodes.has(el)) return false;
        if (el.children.length > 0) return false;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        const txt = norm(el.textContent || "");
        return kws.some((kw) => txt.includes(kw));
      });

      if (leafMatches.length > 0) {
        leafMatches.sort((a, b) => (a.textContent || "").length - (b.textContent || "").length);
        const clickTarget = findClickableWrapper(leafMatches[0]);
        triggerNativeTap(clickTarget);
        await sleep(320);
        return true;
      }

      await sleep(140);
    }
    return false;
  }

  // 1) Loom 프리셋 전환 (<select> 우선 + 커스텀 드롭다운 폴백 완전 복원)
  async function switchLoomPreset(presetName) {
    if (!presetName || !presetName.trim()) return null;
    const tabOk = await clickSettingsTopTab("프리셋");
    if (!tabOk) return false;

    const kw = norm(presetName);

    // 1순위: <select> 전체 스캔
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

    // 2순위: "(블록 N개)" 텍스트를 포함한 커스텀 드롭다운 버튼 클릭 후 팝업 선택
    const blockLeaf = Array.from(document.querySelectorAll("*")).find((el) => {
      if (el.closest("#spindle-ps-overlay")) return false;
      if (el.children.length > 1) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      return /\(블록\s*\d+개\)/.test(el.textContent || "");
    });

    if (!blockLeaf) return false;
    if (norm(blockLeaf.textContent || "").includes(kw)) return true;

    const trigger = findClickableWrapper(blockLeaf);
    if (!trigger) return false;

    const beforeNodes = new Set(document.querySelectorAll("*"));
    triggerNativeTap(trigger);
    await sleep(280);

    if (document.querySelectorAll("*").length === beforeNodes.size) {
      const innerSvg = trigger.querySelector("svg") || blockLeaf;
      triggerNativeTap(innerSvg);
      await sleep(240);
    }

    if (document.querySelectorAll("*").length === beforeNodes.size) {
      trigger.focus?.();
      for (const key of ["Enter", " ", "ArrowDown"]) {
        trigger.dispatchEvent(new KeyboardEvent("keydown", { key, code: key === " " ? "Space" : key, bubbles: true }));
        await sleep(140);
        if (document.querySelectorAll("*").length > beforeNodes.size) break;
      }
    }

    return await pickProfileFromOpenedSheet([presetName], beforeNodes, trigger);
  }

  // 2) 요약 전용 연결 프로필 전환
  async function switchSummaryProfile(profileName, profileModel) {
    if (!profileName || !profileName.trim()) return { ok: true, skipped: true };
    const tabOk = await clickSettingsTopTab("요약");
    if (!tabOk) return { ok: false, reason: "요약탭미발견" };

    const kw = norm(profileName);

    const hasConnLabel = () =>
      Array.from(document.querySelectorAll("*")).some(
        (el) => !el.closest("#spindle-ps-overlay") && el.children.length === 0 && (el.textContent || "").trim() === "연결 프로필"
      );

    if (!hasConnLabel()) {
      const dedicatedLeaf = Array.from(document.querySelectorAll("*")).find(
        (el) => !el.closest("#spindle-ps-overlay") && el.children.length === 0 && (el.textContent || "").trim() === "전용 연결"
      );
      if (dedicatedLeaf) {
        triggerNativeTap(findClickableWrapper(dedicatedLeaf));
        await sleep(350);
      }
    }

    const selects = Array.from(document.querySelectorAll("select")).filter(
      (s) => !s.closest("#spindle-ps-overlay")
    );
    for (const sel of selects) {
      const opt = Array.from(sel.options).find((o) => norm(o.text).includes(kw));
      if (opt) {
        setReactSelectValue(sel, opt.value);
        await sleep(250);
        return { ok: true };
      }
    }

    const lbl = Array.from(document.querySelectorAll("*")).find(
      (el) => !el.closest("#spindle-ps-overlay") && el.children.length === 0 && (el.textContent || "").trim() === "연결 프로필"
    );
    if (!lbl) return { ok: false, reason: "라벨미발견" };

    lbl.scrollIntoView?.({ block: "center", inline: "nearest" });
    await sleep(140);
    const lblRect = lbl.getBoundingClientRect();

    const underElements = Array.from(document.querySelectorAll("*")).filter((el) => {
      if (el.closest("#spindle-ps-overlay")) return false;
      if (el === lbl || el.contains(lbl)) return false;
      const r = el.getBoundingClientRect();
      return (
        r.width > 8 &&
        r.height > 8 &&
        r.top >= lblRect.bottom &&
        r.top <= lblRect.bottom + 85
      );
    });

    if (underElements.length === 0) return { ok: false, reason: "버튼미발견" };
    underElements.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);

    const trigger = findClickableWrapper(underElements[0]);
    if (!trigger) return { ok: false, reason: "래퍼미발견" };

    const curTxt = norm(trigger.innerText || trigger.textContent || "");
    if (curTxt.includes(kw)) {
      return { ok: true };
    }

    const beforeNodes = new Set(document.querySelectorAll("*"));
    triggerNativeTap(trigger);
    await sleep(280);

    if (document.querySelectorAll("*").length === beforeNodes.size) {
      const innerSvg = trigger.querySelector("svg:last-of-type") || underElements[0];
      if (innerSvg) {
        triggerNativeTap(innerSvg);
        await sleep(260);
      }
    }

    if (document.querySelectorAll("*").length === beforeNodes.size) {
      trigger.focus?.();
      for (const key of ["Enter", " ", "ArrowDown"]) {
        trigger.dispatchEvent(new KeyboardEvent("keydown", { key, code: key === " " ? "Space" : key, bubbles: true }));
        await sleep(150);
        if (document.querySelectorAll("*").length > beforeNodes.size) break;
      }
    }

    if (document.querySelectorAll("*").length === beforeNodes.size) {
      return { ok: false, reason: `메뉴안열림` };
    }

    const picked = await pickProfileFromOpenedSheet([profileName, profileModel], beforeNodes, trigger);
    return picked ? { ok: true } : { ok: false, reason: "항목미발견" };
  }

  // 프리셋 + 요약 모델만 적용하는 공통 헬퍼
  async function applyPresetAndSummary(label, presetName, summaryProfileId, profiles) {
    const status = [];
    const needModal = Boolean(presetName || summaryProfileId);
    if (!needModal) return status;

    const openedByUs = await ensureSettingsModalOpen();

    if (presetName) {
      const okPreset = await switchLoomPreset(presetName);
      status.push(`프리셋:${okPreset ? presetName : "실패"}`);
    }

    if (summaryProfileId) {
      const sumTarget = profiles.find((p) => p.id === summaryProfileId);
      if (sumTarget) {
        const res = await switchSummaryProfile(sumTarget.name, sumTarget.model);
        status.push(`요약:${res.ok ? sumTarget.name : `실패(${res.reason})`}`);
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
      if (closeBtn) triggerNativeTap(closeBtn);
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    }

    return status;
  }

  // 사칭 O/X 원클릭 스왑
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

      if (cfg.profileId) {
        const target = profiles.find((p) => p.id === cfg.profileId);
        if (target) {
          lastObservedProfileId = target.id;
          if (typeof ctx.connections?.setActiveAcknowledged === "function") {
            await ctx.connections.setActiveAcknowledged(target.id);
          } else {
            await ctx.connections.setActive(target.id);
          }
          status.push(`대화:${target.name}`);
        }
      }

      const subStatus = await applyPresetAndSummary(cfg.label, cfg.presetName, cfg.summaryProfileId, profiles);
      status.push(...subStatus);

      setActiveMode(modeKey);
      showToast(`✅ [${cfg.label}] ${status.join(" · ")}`, 3800);
    } catch (err) {
      showToast(`❌ 전환 실패: ${err?.message || err}`);
    } finally {
      isApplying = false;
    }
  }

  // 루미버스 기본 UI에서 대화 모델(연결 프로필)이 직접 변경되었을 때 감지하여 연동 프리셋+요약 적용
  async function checkExternalConnectionChange() {
    if (isApplying) return;
    try {
      const active = await ctx.connections?.getActive?.();
      const curId = active?.id || "";
      if (!curId) return;

      if (!lastObservedProfileId) {
        lastObservedProfileId = curId;
        return;
      }

      if (curId === lastObservedProfileId) return;
      lastObservedProfileId = curId;

      const map = loadModelMap();
      const rule = map[curId];
      if (!rule || (!rule.presetName && !rule.summaryProfileId)) return;

      isApplying = true;
      const profiles = (await ctx.connections?.list()) || [];
      const modelName = active?.name || "선택 모델";
      showToast(`🔗 [${modelName}] 연동 프리셋·요약 적용 중...`, 2200);

      const status = await applyPresetAndSummary(modelName, rule.presetName, rule.summaryProfileId, profiles);
      showToast(`✅ [${modelName}] ${status.join(" · ")}`, 3600);
    } catch (_) {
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
        position: relative;
        background: transparent;
        border: 1px solid transparent;
        border-radius: 8px;
        width: 32px;
        height: 32px;
        padding: 0;
        margin-right: 4px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        vertical-align: middle;
        cursor: pointer;
        flex-shrink: 0;
        touch-action: manipulation;
        transition: background 0.15s, border-color 0.15s, color 0.15s;
      }
      #spindle-ps-btn:hover {
        background: rgba(255, 255, 255, 0.08);
      }
      #spindle-ps-btn.mode-on {
        color: #c4b5fd !important;
        background: rgba(139, 92, 246, 0.16);
        border-color: rgba(139, 92, 246, 0.35);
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
    const isOn = getActiveMode() === "on";
    btn.className = isOn ? "mode-on" : "mode-off";
    if (!isOn && btn.dataset.defaultColor) {
      btn.style.color = btn.dataset.defaultColor;
    }

    if (isOn) {
      btn.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
          <circle cx="9" cy="7" r="4"/>
          <circle cx="19" cy="17" r="3.2"/>
        </svg>
      `;
    } else {
      btn.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
          <circle cx="9" cy="7" r="4"/>
          <line x1="17" y1="15" x2="21.5" y2="19.5"/>
          <line x1="21.5" y1="15" x2="17" y2="19.5"/>
        </svg>
      `;
    }
  }

  function ensureModal() {
    if (document.getElementById("spindle-ps-overlay")) return;
    const overlay = document.createElement("div");
    overlay.id = "spindle-ps-overlay";
    overlay.innerHTML = `
      <div id="spindle-ps-modal">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size:16px; font-weight:700;">사칭 O/X & 모델별 연동 설정</span>
          <button type="button" id="sps-close-btn" style="background:transparent; border:none; color:#9ca3af; font-size:20px; cursor:pointer;">✕</button>
        </div>

        <div style="font-size:12px; color:#9ca3af; line-height:1.45;">
          상단 아이콘 <b>짧게 터치</b> 시 사칭 O/X가 즉시 스왑되고, <b>길게 누르면</b> 이 설정창이 열립니다.
        </div>

        <div class="sps-box">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-weight:700; font-size:13.5px; color:#e5e7eb;">사칭 X (일반 모드)</span>
            <button type="button" class="sps-apply-btn" id="sps-run-off">적용</button>
          </div>
          <span class="sps-lbl">대화 모델 프로필</span>
          <select class="sps-select" id="sps-off-profile"></select>
          <span class="sps-lbl">Loom 프리셋 이름</span>
          <input class="sps-input" id="sps-off-preset" placeholder="예: 커스텀 프리셋" />
          <span class="sps-lbl">요약 전용 연결 프로필</span>
          <select class="sps-select" id="sps-off-sum"></select>
        </div>

        <div class="sps-box" style="border-color: rgba(139,92,246,0.35);">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-weight:700; font-size:13.5px; color:#c4b5fd;">사칭 O (유저사칭 모드)</span>
            <button type="button" class="sps-apply-btn" id="sps-run-on">적용</button>
          </div>
          <span class="sps-lbl">대화 모델 프로필</span>
          <select class="sps-select" id="sps-on-profile"></select>
          <span class="sps-lbl">Loom 프리셋 이름</span>
          <input class="sps-input" id="sps-on-preset" placeholder="예: 유저 사칭" />
          <span class="sps-lbl">요약 전용 연결 프로필</span>
          <select class="sps-select" id="sps-on-sum"></select>
        </div>

        <button type="button" class="sps-apply-btn" id="sps-save-all" style="width:100%; padding:10px; font-size:13px;">
          사칭 O/X 설정 저장하기
        </button>

        <!-- 연결 모델 직접 변경 시 프리셋+요약 자동 연동 설정 -->
        <div class="sps-box">
          <span style="font-size:13px; font-weight:700; color:#e5e7eb;">🔗 연결 모델별 프리셋 + 요약 자동 연동</span>
          <span style="font-size:11.5px; color:#9ca3af;">기본 메뉴에서 아래 대화 모델을 선택하면 프리셋·요약이 자동 전환됩니다.</span>
          <span class="sps-lbl">대상 대화 모델</span>
          <select class="sps-select" id="sps-map-target"></select>
          <span class="sps-lbl">연동할 Loom 프리셋 이름</span>
          <input class="sps-input" id="sps-map-preset" placeholder="예: 커스텀 프리셋" />
          <span class="sps-lbl">연동할 요약 전용 연결 프로필</span>
          <select class="sps-select" id="sps-map-sum"></select>
          <button type="button" class="sps-mini-btn" id="sps-save-map" style="margin-top:2px;">+ 이 모델 연동 규칙 저장</button>
          <div id="sps-map-list" style="display:flex; flex-direction:column; gap:5px; margin-top:4px;"></div>
        </div>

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

    const renderMapList = (profiles) => {
      const box = overlay.querySelector("#sps-map-list");
      const map = loadModelMap();
      const entries = Object.entries(map);
      if (entries.length === 0) {
        box.innerHTML = `<span style="font-size:11px; color:#6b7280;">등록된 모델별 연동 규칙 없음</span>`;
        return;
      }
      box.innerHTML = "";
      entries.forEach(([profId, rule]) => {
        const pName = profiles.find((p) => p.id === profId)?.name || profId.slice(0, 8);
        const sName = profiles.find((p) => p.id === rule.summaryProfileId)?.name || "-";
        const row = document.createElement("div");
        row.style.cssText = "display:flex; justify-content:space-between; align-items:center; background:#1a1822; padding:6px 9px; border-radius:8px; font-size:11.5px;";
        row.innerHTML = `
          <span><b>${pName}</b> → ${rule.presetName || "-"} / ${sName}</span>
          <b style="cursor:pointer; color:#9ca3af; padding:0 4px;">✕</b>
        `;
        row.querySelector("b:last-child").addEventListener("click", () => {
          const cur = loadModelMap();
          delete cur[profId];
          saveModelMap(cur);
          renderMapList(profiles);
        });
        box.appendChild(row);
      });
    };

    overlay.querySelector("#sps-save-map").addEventListener("click", async () => {
      const targetId = overlay.querySelector("#sps-map-target").value;
      const presetName = overlay.querySelector("#sps-map-preset").value.trim();
      const summaryProfileId = overlay.querySelector("#sps-map-sum").value;
      if (!targetId) {
        showToast("대상 대화 모델을 먼저 선택해 주세요.");
        return;
      }
      const map = loadModelMap();
      map[targetId] = { presetName, summaryProfileId };
      saveModelMap(map);
      const profiles = (await ctx.connections?.list()) || [];
      renderMapList(profiles);
      showToast("🔗 모델별 연동 규칙이 저장되었습니다.");
    });

    const renderChips = () => {
      const box = overlay.querySelector("#sps-char-chips");
      const chars = loadAutoChars();
      if (chars.length === 0) {
        box.innerHTML = `<span style="font-size:11.5px; color:#6b7280;">등록된 캐릭터 없음</span>`;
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
        showToast(`[${charName || "현재 캐릭터"}] 자동 전환 목록에 추가됨`);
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
      overlay.querySelector("#sps-map-target").innerHTML = buildOptions("", "-- 대상 대화 모델 선택 --");
      overlay.querySelector("#sps-map-sum").innerHTML = buildOptions("", "-- 연동할 요약 모델 선택 --");

      overlay.querySelector("#sps-off-preset").value = m.off.presetName || "";
      overlay.querySelector("#sps-on-preset").value = m.on.presetName || "";
      renderMapList(profiles);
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

  function injectIntoTopHeader() {
    injectStyles();
    void checkAutoCharacterSwitch();

    const existingBtn = document.getElementById("spindle-ps-btn");
    if (existingBtn) {
      const er = existingBtn.getBoundingClientRect();
      const parentTxt = (existingBtn.parentElement?.innerText || "").trim();
      const isInsideDrawerTabs = /배경화면|정규식|테마|확장/.test(parentTxt);
      const isInsideMessage = Boolean(existingBtn.closest("article, [data-message-id], [class*='message' i]"));
      if (!isInsideDrawerTabs && !isInsideMessage && er.width > 0 && er.top >= 0 && er.top <= 58) {
        return;
      }
      existingBtn.remove();
    }

    if (!getBottomTextarea()) return;

    const talkBtn = document.getElementById("spindle-lumitalk-btn");
    let anchorNode = null;
    let iconColor = "#9ca3af";

    if (talkBtn && talkBtn.parentElement) {
      anchorNode = talkBtn;
      iconColor = talkBtn.style.color || window.getComputedStyle(talkBtn).color || "#9ca3af";
    } else {
      const topSvgs = Array.from(document.querySelectorAll("svg")).filter((svg) => {
        if (svg.closest("#spindle-ps-btn, #spindle-ps-overlay, textarea")) return false;
        if (svg.closest("article, [data-message-id], [class*='message' i]")) return false;
        const btnParent = svg.closest("button, [role='button'], a");
        if (btnParent && (btnParent.innerText || "").trim().length > 0) return false;
        const r = svg.getBoundingClientRect();
        return r.width >= 12 && r.width <= 32 && r.height >= 12 && r.height <= 32 && r.top >= 2 && r.top <= 56 && r.left >= window.innerWidth * 0.42;
      });
      if (topSvgs.length < 2) return;

      topSvgs.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      const rightmostY = topSvgs[topSvgs.length - 1].getBoundingClientRect().top;
      const sameRowSvgs = topSvgs.filter((svg) => Math.abs(svg.getBoundingClientRect().top - rightmostY) <= 14);
      if (sameRowSvgs.length < 2) return;

      const firstSvg = sameRowSvgs[0];
      let iconBox = firstSvg;
      while (iconBox.parentElement) {
        const pr = iconBox.parentElement.getBoundingClientRect();
        if (pr.width > 0 && pr.width <= 56 && pr.height > 0 && pr.height <= 56) {
          iconBox = iconBox.parentElement;
        } else {
          break;
        }
      }
      anchorNode = iconBox;
      iconColor = window.getComputedStyle(firstSvg).color || "#9ca3af";
    }

    const parent = anchorNode?.parentElement;
    if (!parent || parent.getBoundingClientRect().height > 72) return;
    if (/배경화면|정규식|테마|확장/.test(parent.innerText || "")) return;

    const btn = document.createElement("button");
    btn.id = "spindle-ps-btn";
    btn.type = "button";
    btn.title = "짧게 터치: 사칭 O/X 즉시 전환 | 길게 누르기: 설정";
    btn.dataset.defaultColor = iconColor;
    btn.style.color = iconColor;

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

    parent.insertBefore(btn, anchorNode);
    updateTopButtonUI();
  }

  let timer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(injectIntoTopHeader, 160);
  });

  const pollInterval = setInterval(() => {
    void checkExternalConnectionChange();
  }, 900);

  injectIntoTopHeader();
  observer.observe(document.body, { childList: true, subtree: true });

  window.__spindlePresetSwitcherCleanup = () => {
    clearTimeout(timer);
    clearInterval(pollInterval);
    observer.disconnect();
    document.getElementById("spindle-ps-btn")?.remove();
    document.getElementById("spindle-ps-overlay")?.remove();
    document.getElementById("spindle-ps-style")?.remove();
    document.getElementById("spindle-ps-toast")?.remove();
  };
}
