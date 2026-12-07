export function setup(ctx) {
  document.getElementById("spindle-ps-probe")?.remove();

  const btn = document.createElement("button");
  btn.id = "spindle-ps-probe";
  btn.textContent = "🔎 키목록 확인";
  btn.style.cssText = `
    position: fixed; top: 8px; right: 92px; z-index: 2147483647;
    background: #8b5cf6; color: #fff; border: none; border-radius: 999px;
    padding: 5px 10px; font-size: 11px; font-weight: 700; cursor: pointer;
  `;

  btn.addEventListener("click", async () => {
    const inspect = (obj) => {
      if (!obj) return null;
      const keys = Object.keys(obj);
      const proto = Object.getOwnPropertyNames(Object.getPrototypeOf(obj) || {});
      return [...new Set([...keys, ...proto])].filter((k) => k !== "constructor");
    };

    let stateList = null;
    let connList = null;
    let connOrg = null;
    try { stateList = await ctx.state.list(); } catch (e) { stateList = String(e); }
    try { connList = await ctx.connections.list(); } catch (e) { connList = String(e); }
    try { connOrg = await ctx.connections.organization?.(); } catch (e) { connOrg = String(e); }

    const out = JSON.stringify({
      stateList,
      connList,
      connOrg,
      settingsCoreMethods: inspect(ctx.settings?.core),
      hostMethods: inspect(ctx.host),
      clientMethods: inspect(ctx.client)
    }, null, 2);

    try {
      await navigator.clipboard.writeText(out);
      alert("복사 완료! 그대로 붙여넣어 주세요.");
    } catch (_) {
      prompt("전체 복사해서 붙여넣어 주세요:", out);
    }
  });

  document.documentElement.appendChild(btn);
}
