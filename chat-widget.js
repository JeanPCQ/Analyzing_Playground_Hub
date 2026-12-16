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
  .cw-teaser{position:fixed;right:20px;bottom:88px;width:320px;max-width:calc(100vw - 40px);
    padding:14px 42px 14px 16px;border:1px solid #e5e5e5;border-radius:12px;background:#fff;
    box-shadow:0 4px 18px rgba(0,0,0,.16);z-index:99998;
    font-family:system-ui,-apple-system,sans-serif;color:#111;
    animation:cw-teaser-nudge 5s ease-in-out 1.2s infinite}
  @keyframes cw-teaser-nudge{0%,13%,100%{transform:translateX(0) rotate(0)}
    2.6%,7.8%{transform:translateX(-5px) rotate(-1deg)}
    5.2%,10.4%{transform:translateX(5px) rotate(1deg)}}
  @media(prefers-reduced-motion:reduce){.cw-teaser{animation:none}}
  .cw-teaser[hidden]{display:none}
  .cw-teaser:after{content:"";position:absolute;right:20px;bottom:-8px;width:14px;height:14px;
    background:#fff;border-right:1px solid #e5e5e5;border-bottom:1px solid #e5e5e5;
    transform:rotate(45deg)}
  .cw-teaser-open{display:block;width:100%;padding:0;border:0;background:none;color:inherit;
    font:inherit;text-align:left;cursor:pointer}
  .cw-teaser-message{display:block;font-size:14px;line-height:1.45}
  .cw-teaser-cta{display:block;margin-top:7px;color:${COLOR};font-size:13px;font-weight:700}
  .cw-teaser-close{position:absolute;top:7px;right:8px;width:28px;height:28px;border:0;
    border-radius:50%;background:transparent;color:#555;font-size:20px;line-height:1;cursor:pointer}
  .cw-teaser-close:hover{background:#f1f1f1}
  .cw-teaser button:focus-visible{outline:2px solid ${COLOR};outline-offset:2px}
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
  .cw-bot a{color:${COLOR};font-weight:600;text-decoration:underline}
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
  btn.setAttribute("aria-controls", "cw-chat-panel");
  btn.setAttribute("aria-expanded", "false");
  btn.textContent = "💬";

  const teaser = document.createElement("div");
  teaser.className = "cw-teaser";
  teaser.setAttribute("role", "region");
  teaser.setAttribute("aria-label", "Chat invitation");

  const teaserOpen = document.createElement("button");
  teaserOpen.className = "cw-teaser-open";
  teaserOpen.type = "button";
  teaserOpen.setAttribute("aria-label", "Recruiter or guest? Ask the AI assistant about Jean Pierre");

  const teaserMessage = document.createElement("span");
  teaserMessage.className = "cw-teaser-message";
  teaserMessage.textContent = "Is someone here? I'm an AI assistant—ask me about Jean Pierre's skills and projects!";

  const teaserCta = document.createElement("span");
  teaserCta.className = "cw-teaser-cta";
  teaserCta.textContent = "Start a conversation";
  teaserOpen.append(teaserMessage, teaserCta);

  const teaserClose = document.createElement("button");
  teaserClose.className = "cw-teaser-close";
  teaserClose.type = "button";
  teaserClose.setAttribute("aria-label", "Dismiss chat invitation");
  teaserClose.textContent = "×";
  teaser.append(teaserOpen, teaserClose);

  const panel = document.createElement("div");
  panel.className = "cw-panel";
  panel.id = "cw-chat-panel";
  panel.innerHTML = `
    <div class="cw-head"><span></span><button aria-label="Close chat">×</button></div>
    <div class="cw-msgs"></div>
    <div class="cw-note">AI assistant · may make mistakes</div>
    <form class="cw-form"><input placeholder="Type a message..." maxlength="1000" />
      <button type="submit">Send</button></form>`;
  panel.querySelector(".cw-head span").textContent = TITLE;

  document.body.append(teaser, btn, panel);
  const msgs = panel.querySelector(".cw-msgs");
  const form = panel.querySelector("form");
  const input = form.querySelector("input");
  const send = form.querySelector("button");

  function add(text, who) {
    const el = document.createElement("div");
    el.className = "cw-msg " + (who === "user" ? "cw-user" : "cw-bot");
    el.textContent = text; // textContent avoids HTML injection
    msgs.appendChild(el);
    msgs.scrollTop = msgs.scrollHeight;
    return el;
  }

  // Turns safe links in the bot's reply into clickable text.
  // Built with DOM nodes, not innerHTML, so replies can't inject HTML.
  function renderReply(el, text) {
    el.textContent = "";
    const re = /\[([^\]]+)\]\(((?:https?:\/\/|mailto:|tel:)[^\s)]+)\)|"([^"]+)"\s*\(((?:https?:\/\/|mailto:|tel:)[^\s)]+)\)|\(\s*((?:https?:\/\/|mailto:|tel:)[^\s)]+)\s*\)|((?:https?:\/\/|mailto:|tel:)[^\s)]+)/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
      const label = m[1] || m[3] || "View project";
      const url = (m[2] || m[4] || m[5] || m[6]).replace(/[.,;:!?]+$/, "");
      const a = document.createElement("a");
      a.href = url;
      a.textContent = label;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      el.appendChild(a);
      last = re.lastIndex;
    }
    if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
    msgs.scrollTop = msgs.scrollHeight;
  }

  function openChat() {
    panel.classList.add("open");
    teaser.hidden = true;
    btn.setAttribute("aria-expanded", "true");
    input.focus();
  }

  add(GREETING, "bot");
  btn.onclick = () => {
    if (panel.classList.contains("open")) {
      panel.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
    } else {
      openChat();
    }
  };
  teaserOpen.onclick = openChat;
  teaserClose.onclick = () => { teaser.hidden = true; };
  panel.querySelector(".cw-head button").onclick = () => {
    panel.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
  };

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
      renderReply(typing, data.reply);
      history.push({ role: "assistant", content: data.reply });
    } catch (err) {
      typing.textContent = (err && err.message && err.message !== "Failed to fetch" && err.message !== "Request failed")
        ? err.message
        : "Sorry, something went wrong. Please try again.";
      history.pop(); // drop the unanswered question
    } finally {
      send.disabled = false;
      input.focus();
    }
  };
})();