export function setup(ctx) {
  document.getElementById("spindle-ps-probe")?.remove();

  const btn = document.createElement("button");
  btn.id = "spindle-ps-probe";
  btn.textContent = "🔎 설정키 확인";
  btn.style.cssText = `
    position: fixed; top: 8px; right: 92px; z-index: 2147483647;
    background: #8b5cf6; color: #fff; border: none; border-radius: 999px;
    padding: 5px 10px; font-size: 11px; font-weight: 700; cursor: pointer;
  `;

  btn.addEventListener("click", async () => {
    const lsDump = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k.startsWith("spindle_")) continue;
      const v = localStorage.getItem(k) || "";
      if (/preset|model|summary|loom|weaver|connection|provider|gemini|claude|openrouter/i.test(k + v)) {
        lsDump[k] = v.slice(0, 350);
      }
    }

    const ctxKeys = ctx ? Object.keys(ctx) : [];
    const result = JSON.stringify({ ctxKeys, lsKeys: Object.keys(lsDump), lsDump }, null, 2);

    try {
      await navigator.clipboard.writeText(result);
      alert("복사 완료! 채팅창에 그대로 붙여넣어 주세요.");
    } catch (_) {
      prompt("아래 텍스트를 전체 복사해서 붙여넣어 주세요:", result);
    }
  });

  document.documentElement.appendChild(btn);
}
