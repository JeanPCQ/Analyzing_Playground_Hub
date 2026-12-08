(function () {
  const script = document.currentScript;
  const ENDPOINT = script.dataset.endpoint;
  const TITLE = script.dataset.title || "Chat with us";
  const COLOR = script.dataset.color || "#2563eb";
  const GREETING = script.dataset.greeting || "Hi! How can I help you today?";
  const history = [];

  const css = `
  .cw-btn{position:fixed;bottom:20px;right:20px;width:56px;height:56px;border-radius:50%;
    background:${COLOR};color:#fff;border:none;font-size:26px;cursor:pointer;
    box-shadow:0 4px 14px rgba(0,0,0,.25);z-index:99999}
  .cw-panel{position:fixed;bottom:88px;right:20px;width:340px;max-width:calc(100vw - 40px);
    height:460px;max-height:calc(100vh - 120px);background:#fff;border-radius:12px;
    box-shadow:0 8px 30px rgba(0,0,0,.25);display:none;flex-direction:column;overflow:hidden;
    z-index:99999;font-family:system-ui,-apple-system,sans-serif;font-size:14px}
  .cw-panel.open{display:flex}
  .cw-head{background:${COLOR};color:#fff;padding:12px 14px;font-weight:600;
    display:flex;justify-content:space-between;align-items:center}
  .cw-head button{background:none;border:none;color:#fff;font-size:20px;cursor:pointer}
  .cw-msgs{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f7f7f8}
  .cw-msg{max-width:85%;padding:8px 12px;border-radius:12px;line-height:1.4;white-space:pre-wrap;word-wrap:break-word}
  .cw-user{align-self:flex-end;background:${COLOR};color:#fff}
  .cw-bot{align-self:flex-start;background:#fff;color:#111;border:1px solid #e5e5e5}
  .cw-form{display:flex;border-top:1px solid #e5e5e5}
  .cw-form input{flex:1;border:none;padding:12px;font-size:14px;outline:none}
  .cw-form button{border:none;background:${COLOR};color:#fff;padding:0 16px;cursor:pointer}
  .cw-form button:disabled{opacity:.5;cursor:default}
  .cw-note{font-size:11px;color:#888;text-align:center;padding:4px}`;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  const btn = document.createElement("button");
  btn.className = "cw-btn";
  btn.setAttribute("aria-label", "Open chat");
  btn.textContent = "💬";

  const panel = document.createElement("div");
  panel.className = "cw-panel";
  panel.innerHTML = `
    <div class="cw-head"><span></span><button aria-label="Close chat">×</button></div>
    <div class="cw-msgs"></div>
    <div class="cw-note">AI assistant · may make mistakes</div>
    <form class="cw-form"><input placeholder="Type a message..." maxlength="1000" />
      <button type="submit">Send</button></form>`;
  panel.querySelector(".cw-head span").textContent = TITLE;

  document.body.append(btn, panel);
  const msgs = panel.querySelector(".cw-msgs");
  const form = panel.querySelector("form");
  const input = form.querySelector("input");
  const send = form.querySelector("button");

  function add(text, who) {
    const el = document.createElement("div");
    el.className = "cw-msg " + (who === "user" ? "cw-user" : "cw-bot");
    el.textContent = text;
    msgs.appendChild(el);
    msgs.scrollTop = msgs.scrollHeight;
    return el;
  }

  add(GREETING, "bot");
  btn.onclick = () => { panel.classList.toggle("open"); if (panel.classList.contains("open")) input.focus(); };
  panel.querySelector(".cw-head button").onclick = () => panel.classList.remove("open");

  form.onsubmit = async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    add(text, "user");
    history.push({ role: "user", content: text });
    send.disabled = true;
    const typing = add("…", "bot");
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");
      typing.textContent = data.reply;
      history.push({ role: "assistant", content: data.reply });
    } catch (err) {
      typing.textContent = "Sorry, something went wrong. Please try again.";
      history.pop();
    } finally {
      send.disabled = false;
      input.focus();
    }
  };
})();