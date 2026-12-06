export function setup(ctx) {
  if (typeof window.__spindlePresetSwitcherCleanup === "function") {
    try {
      window.__spindlePresetSwitcherCleanup();
    } catch (_) {}
  }

  const STORAGE_KEY = "spindle_preset_sets_v1";
  const AUTO_MODE_KEY = "spindle_preset_auto_v1";
  let lastAutoAppliedChar = "";
  let isApplying = false;

  function loadSets() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveSets(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function isAutoApplyEnabled() {
    try {
      return localStorage.getItem(AUTO_MODE_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function setAutoApplyEnabled(val) {
    try {
      localStorage.setItem(AUTO_MODE_KEY, val ? "1" : "0");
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
        z-index: 2147483647; background: rgba(24, 24, 32, 0.94); color: #f3f4f6;
        border: 1px solid rgba(167, 139, 250, 0.45); border-radius: 999px;
        padding: 8px 16px; font-size: 12.5px; font-weight: 600;
        box-shadow: 0 8px 24px rgba(0,0,0,0.45); pointer-events: none;
        transition: opacity 0.2s;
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

  // 화면에서 특정 텍스트를 가진 옵션/버튼/항목 찾아 클릭
  async function clickOptionByKeyword(keyword, scope = document) {
    if (!keyword || !keyword.trim()) return false;
    const kw = keyword.trim().toLowerCase();

    // 1) 네이티브 <select> 확인
    const selects = Array.from(scope.querySelectorAll("select"));
    for (const sel of selects) {
      const opt = Array.from(sel.options).find((o) => (o.text || "").toLowerCase().includes(kw));
      if (opt) {
        sel.value = opt.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
    }

    // 2) 커스텀 리스트/메뉴 아이템([role='option'], [role='menuitem'], button, li, div) 탐색
    const candidates = Array.from(
      scope.querySelectorAll("[role='option'], [role='menuitem'], li, button, div, span")
    ).filter((el) => {
      if (el.closest("#spindle-ps-overlay")) return false;
      if (el.children.length > 2) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const t = (el.textContent || "").trim().toLowerCase();
      return t && t.includes(kw) && t.length <= kw.length + 35;
    });

    if (candidates.length > 0) {
      candidates.sort((a, b) => (a.textContent || "").length - (b.textContent || "").length);
      candidates[0].click();
      return true;
    }
    return false;
  }

  // 라벨(예: "프리셋", "모델", "요약") 옆 드롭다운 트리거를 찾아 열고 옵션 선택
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

    // 라벨 매칭 실패 시 현재 열린 화면에서 직접 옵션 검색
    return await clickOptionByKeyword(targetValue, document);
  }

  // 우측 설정 서랍(Drawer) 열기
  async function ensureSettingsDrawerOpen() {
    const drawerVisible = Boolean(
      Array.from(document.querySelectorAll("div, nav, aside")).find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 180 && /프리셋|연결|추론|배경화면/.test(el.innerText || "");
      })
    );
    if (drawerVisible) return null;

    // 우측 상단 메뉴(햄버거/슬라이더) 버튼 클릭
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

  async function applyPresetSet(setItem) {
    if (!setItem || isApplying) return;
    isApplying = true;
    showToast(`⏳ [${setItem.name}] 세트 적용 중...`);

    try {
      const openedBtn = await ensureSettingsDrawerOpen();
      const results = [];

      // 1. 프리셋 전환
      if (setItem.preset) {
        await clickOptionByKeyword("프리셋", document);
        await sleep(180);
        const ok1 = await selectDropdownNearLabel(["프리셋", "preset"], setItem.preset);
        results.push(`프리셋:${ok1 ? "O" : "X"}`);
        await sleep(160);
      }

      // 2. 대화 모델 전환
      if (setItem.chatModel) {
        await clickOptionByKeyword("연결", document);
        await sleep(180);
        const ok2 = await selectDropdownNearLabel(["모델", "model", "대화 모델"], setItem.chatModel);
        results.push(`대화:${ok2 ? "O" : "X"}`);
        await sleep(160);
      }

      // 3. 요약 모델 전환 (Loom/요약 탭 또는 입력창)
      if (setItem.summaryModel) {
        await clickOptionByKeyword("요약", document);
        await sleep(180);
        const ok3 = await selectDropdownNearLabel(["요약 모델", "summary", "모델", "model"], setItem.summaryModel);
        results.push(`요약:${ok3 ? "O" : "X"}`);
        await sleep(160);
      }

      // 열었던 서랍 닫기
      if (openedBtn) {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      }

      showToast(`✅ [${setItem.name}] 적용 완료 (${results.join(" · ")})`);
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
      }
      #spindle-ps-btn:hover {
        background: rgba(167, 139, 250, 0.16);
      }
      #spindle-ps-overlay {
        position: fixed !important;
        inset: 0 !important;
        z-index: 2147483646 !important;
        background: rgba(10, 10, 14, 0.78) !important;
        backdrop-filter: blur(6px) !important;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        box-sizing: border-box;
      }
      #spindle-ps-modal {
        width: 100%;
        max-width: 370px;
        max-height: 84vh;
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
      .sps-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .sps-input {
        width: 100%;
        box-sizing: border-box;
        background: #25232e;
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 10px;
        padding: 8px 11px;
        color: #ffffff;
        font-size: 13px;
        outline: none;
      }
      .sps-input:focus {
        border-color: #8b5cf6;
      }
      .sps-card {
        background: #25232e;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 12px;
        padding: 11px 12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .sps-btn-primary {
        border: none;
        border-radius: 10px;
        background: #8b5cf6;
        color: #fff;
        font-weight: 700;
        font-size: 13px;
        padding: 9px 14px;
        cursor: pointer;
      }
      .sps-btn-apply {
        border: none;
        border-radius: 8px;
        background: rgba(139, 92, 246, 0.25);
        border: 1px solid #8b5cf6;
        color: #ddd6fe;
        font-weight: 700;
        font-size: 12px;
        padding: 5px 10px;
        cursor: pointer;
      }
      .sps-btn-del {
        border: none;
        border-radius: 8px;
        background: rgba(239, 68, 68, 0.16);
        color: #fca5a5;
        font-size: 11.5px;
        padding: 5px 8px;
        cursor: pointer;
      }
    `;
    document.head.appendChild(style);
  }

  function escapeHtml(str) {
    return (str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function ensureModal() {
    if (document.getElementById("spindle-ps-overlay")) return;
    const overlay = document.createElement("div");
    overlay.id = "spindle-ps-overlay";
    overlay.innerHTML = `
      <div id="spindle-ps-modal">
        <div class="sps-row">
          <span style="font-size:16px; font-weight:700;">⚡ 캐릭터별 세트 일괄 전환</span>
          <button type="button" id="sps-close-btn" style="background:transparent; border:none; color:#9ca3af; font-size:20px; cursor:pointer;">✕</button>
        </div>

        <div class="sps-row" style="background:#25232e; padding:9px 12px; border-radius:10px;">
          <span style="font-size:12.5px; color:#d1d5db;">채팅방 입장 시 캐릭터 이름 일치하면 자동 적용</span>
          <input type="checkbox" id="sps-auto-chk" style="width:17px; height:17px; accent-color:#8b5cf6; cursor:pointer;" />
        </div>

        <div style="display:flex; flex-direction:column; gap:7px; background:#201e29; padding:12px; border-radius:12px; border:1px solid rgba(255,255,255,0.06);">
          <div style="font-size:12px; font-weight:700; color:#c4b5fd;">새 세트 등록 (일부 글자만 입력해도 자동 매칭)</div>
          <input class="sps-input" id="sps-in-name" placeholder="세트 / 캐릭터 이름 (예: 권재혁)" />
          <input class="sps-input" id="sps-in-preset" placeholder="프리셋 이름 (예: 순애_고수위)" />
          <input class="sps-input" id="sps-in-chat" placeholder="대화 모델 (예: gemini-4-argon)" />
          <input class="sps-input" id="sps-in-sum" placeholder="요약 모델 (예: gemini-3.8-flash)" />
          <button type="button" class="sps-btn-primary" id="sps-save-btn">+ 세트 저장하기</button>
        </div>

        <div id="sps-list" style="display:flex; flex-direction:column; gap:8px;"></div>
      </div>
    `;
    document.documentElement.appendChild(overlay);

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) overlay.style.display = "none";
    });
    overlay.querySelector("#sps-close-btn").addEventListener("click", () => {
      overlay.style.display = "none";
    });

    const autoChk = overlay.querySelector("#sps-auto-chk");
    autoChk.checked = isAutoApplyEnabled();
    autoChk.addEventListener("change", () => {
      setAutoApplyEnabled(autoChk.checked);
      showToast(autoChk.checked ? "🔄 캐릭터 자동 전환 켜짐" : "⏸️ 수동 클릭 전환 모드");
    });

    overlay.querySelector("#sps-save-btn").addEventListener("click", () => {
      const name = overlay.querySelector("#sps-in-name").value.trim();
      const preset = overlay.querySelector("#sps-in-preset").value.trim();
      const chatModel = overlay.querySelector("#sps-in-chat").value.trim();
      const summaryModel = overlay.querySelector("#sps-in-sum").value.trim();

      if (!name) {
        showToast("세트(캐릭터) 이름을 입력해 주세요.");
        return;
      }
      const list = loadSets().filter((item) => item.name !== name);
      list.push({ name, preset, chatModel, summaryModel });
      saveSets(list);

      overlay.querySelector("#sps-in-preset").value = "";
      overlay.querySelector("#sps-in-chat").value = "";
      overlay.querySelector("#sps-in-sum").value = "";
      renderList();
      showToast(`💾 [${name}] 세트가 저장되었습니다.`);
    });
  }

  function renderList() {
    const box = document.getElementById("sps-list");
    if (!box) return;
    const list = loadSets();
    if (list.length === 0) {
      box.innerHTML = `<div style="text-align:center; font-size:12px; color:#9ca3af; padding:12px 0;">저장된 세트가 없습니다. 위에서 캐릭터별 세트를 추가해 주세요.</div>`;
      return;
    }

    box.innerHTML = "";
    list.forEach((item, idx) => {
      const card = document.createElement("div");
      card.className = "sps-card";
      card.innerHTML = `
        <div class="sps-row">
          <span style="font-weight:700; font-size:14px; color:#ffffff;">${escapeHtml(item.name)}</span>
          <div style="display:flex; gap:6px;">
            <button type="button" class="sps-btn-apply">한 번에 적용</button>
            <button type="button" class="sps-btn-del">삭제</button>
          </div>
        </div>
        <div style="font-size:11.5px; color:#9ca3af; line-height:1.45;">
          • 프리셋: <b style="color:#e5e7eb;">${escapeHtml(item.preset || "변경 안 함")}</b><br/>
          • 대화 모델: <b style="color:#e5e7eb;">${escapeHtml(item.chatModel || "변경 안 함")}</b><br/>
          • 요약 모델: <b style="color:#e5e7eb;">${escapeHtml(item.summaryModel || "변경 안 함")}</b>
        </div>
      `;

      card.querySelector(".sps-btn-apply").addEventListener("click", async () => {
        document.getElementById("spindle-ps-overlay").style.display = "none";
        await applyPresetSet(item);
      });

      card.querySelector(".sps-btn-del").addEventListener("click", () => {
        const next = loadSets();
        next.splice(idx, 1);
        saveSets(next);
        renderList();
      });

      box.appendChild(card);
    });
  }

  function openModal() {
    ensureModal();
    const nameInput = document.getElementById("sps-in-name");
    const currentChar = detectCharacterName();
    if (nameInput && currentChar && !nameInput.value) {
      nameInput.value = currentChar;
    }
    renderList();
    document.getElementById("spindle-ps-overlay").style.display = "flex";
  }

  function checkAutoSwitch() {
    if (!isAutoApplyEnabled() || isApplying) return;
    const currentChar = detectCharacterName();
    if (!currentChar || currentChar === lastAutoAppliedChar) return;

    const matched = loadSets().find(
      (s) => currentChar.includes(s.name) || s.name.includes(currentChar)
    );
    if (matched) {
      lastAutoAppliedChar = currentChar;
      void applyPresetSet(matched);
    }
  }

  function injectHeaderButton() {
    injectStyles();
    checkAutoSwitch();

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
    btn.title = "프리셋·모델 세트 전환";
    btn.style.color = window.getComputedStyle(firstSvg).color || "#9ca3af";
    btn.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
      </svg>
    `;
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openModal();
    });

    parent.insertBefore(btn, iconBox);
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
