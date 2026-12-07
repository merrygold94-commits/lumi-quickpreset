export function setup(ctx) {
  document.getElementById("spindle-ps-probe")?.remove();

  const btn = document.createElement("button");
  btn.id = "spindle-ps-probe";
  btn.textContent = "🔎 API 메서드 확인";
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

    let curSettings = null;
    let curConn = null;
    let curState = null;

    try {
      if (typeof ctx.settings?.getAll === "function") curSettings = await ctx.settings.getAll();
      else if (typeof ctx.settings?.get === "function") curSettings = await ctx.settings.get();
    } catch (e) { curSettings = String(e); }

    try {
      if (typeof ctx.connections?.getAll === "function") curConn = await ctx.connections.getAll();
      else if (typeof ctx.connections?.getActive === "function") curConn = await ctx.connections.getActive();
      else if (typeof ctx.connections?.list === "function") curConn = await ctx.connections.list();
    } catch (e) { curConn = String(e); }

    try {
      if (typeof ctx.state?.get === "function") curState = await ctx.state.get();
    } catch (e) { curState = String(e); }

    const out = JSON.stringify({
      settingsMethods: inspect(ctx.settings),
      connectionsMethods: inspect(ctx.connections),
      stateMethods: inspect(ctx.state),
      chatsMethods: inspect(ctx.chats),
      curSettings: JSON.stringify(curSettings)?.slice(0, 600),
      curConn: JSON.stringify(curConn)?.slice(0, 600),
      curState: JSON.stringify(curState)?.slice(0, 400)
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
