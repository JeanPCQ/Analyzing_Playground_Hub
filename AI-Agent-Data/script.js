(function () {
  "use strict";

  // The address of the Cloudflare Worker that runs both agents.
  const ENDPOINT = "https://purchasing-agent.jeanpcq.workers.dev/";

  const AGENTS = {
    purchasing: {
      name: "Purchasing",
      color: "#5cc4ff",
      flow: -1, // points of light travel in: goods arrive
      about: "Purchase orders, vendors, what has arrived and what is still on the way.",
      hello: "Hi, I look after purchase orders. What do you want to know?",
      thinking: "Checking the purchase orders",
      placeholder: "When is the next delivery coming in?",
      samples: ["How many open POs do we have?", "Which vendor has the most money still open?", "What is coming in January?", "Which PO lines were cancelled?"],
    },
    sales: {
      name: "Sales",
      color: "#ffb454",
      flow: 1, // points of light travel out: goods ship
      about: "Sales orders, customers, what has shipped and what is still owed.",
      hello: "Hi, I look after sales orders. What do you want to know?",
      thinking: "Checking the sales orders",
      placeholder: "What does Bluefern still need?",
      samples: ["How many open sales orders do we have?", "Which customer has the most money still open?", "What do we need to deliver in January?", "What was delivered but not invoiced?"],
    },
  };

  const $ = (id) => document.getElementById(id);
  const make = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (className) el.className = className;
    return el;
  };

  const lobby = $("lobby"), desk = $("desk"), avatar = $("avatar"), bubble = $("bubble");
  const form = $("form"), input = $("question"), send = $("send"), samples = $("samples");
  const result = $("result"), earlier = $("earlier");
  let current = null;
  let busy = null;
  let deskOrb = null;
  const sessions = {};

  buildLobby();
  window.addEventListener("hashchange", route);
  $("back").addEventListener("click", () => { location.hash = ""; });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (question && !busy) { input.value = ""; ask(question); }
  });
  route();

  function buildLobby() {
    for (const [id, agent] of Object.entries(AGENTS)) {
      const button = make("button", null, "agent");
      button.type = "button";
      button.dataset.id = id;
      button.style.setProperty("--agent", agent.color);
      const holder = make("span", null, "orb");
      button.append(holder, make("strong", agent.name), make("span", agent.about, "about-agent"));
      $("agents").append(button);

      const orb = createOrb(holder, agent);
      const light = (on) => () => orb.set(on ? 1 : 0);
      button.addEventListener("pointerenter", light(true));
      button.addEventListener("pointerleave", light(false));
      button.addEventListener("focus", light(true));
      button.addEventListener("blur", light(false));
      button.addEventListener("click", () => {
        lobby.querySelectorAll(".orb").forEach((el) => { el.style.viewTransitionName = el === holder ? "agent" : ""; });
        location.hash = id;
      });
    }
  }

  function route() {
    const id = location.hash.slice(1);
    const show = () => (Object.hasOwn(AGENTS, id) ? openDesk(id) : openLobby());
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const transition = document.startViewTransition(show);
      transition.ready.catch(() => {});
    } else {
      show();
    }
  }

  function openLobby() {
    const last = current;
    current = null;
    desk.hidden = true;
    lobby.hidden = false;
    document.title = "AI Data Agents";
    if (last) {
      const button = lobby.querySelector(`[data-id="${last}"]`);
      button.querySelector(".orb").style.viewTransitionName = "agent";
      button.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }

  function openDesk(id) {
    current = id;
    const agent = AGENTS[id];
    sessions[id] ||= { history: [], answers: [], shown: -1 };
    lobby.querySelectorAll(".orb").forEach((el) => { el.style.viewTransitionName = ""; });
    lobby.hidden = true;
    desk.hidden = false;
    desk.style.setProperty("--agent", agent.color);
    document.title = agent.name + " agent";
    deskOrb?.stop();
    avatar.replaceChildren();
    deskOrb = createOrb(avatar, agent);
    $("agent-name").textContent = agent.name;
    input.placeholder = agent.placeholder;
    samples.replaceChildren(...agent.samples.map((question) => {
      const button = make("button", question);
      button.type = "button";
      button.addEventListener("click", () => { if (!busy) ask(question); });
      return button;
    }));
    render();
    input.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  async function ask(question) {
    const id = current;
    const session = sessions[id];
    busy = id;
    session.history.push({ role: "user", content: question });
    render();
    let answer;
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent: id, messages: session.history.slice(-6) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The agent could not answer. Try again.");
      session.history.push({ role: "assistant", content: data.reply });
      answer = { question, ...data };
    } catch (error) {
      session.history.pop();
      const offline = error instanceof TypeError || error instanceof SyntaxError;
      answer = { question, reply: offline ? "The database can't be reached right now. Check your connection and ask again." : error.message };
    }
    session.answers.push(answer);
    session.shown = session.answers.length - 1;
    busy = null;
    if (current) render();
  }

  function render() {
    const agent = AGENTS[current];
    const session = sessions[current];
    const waiting = busy === current;
    const answer = session.answers[session.shown];

    deskOrb.set(waiting ? 2 : 0.6);
    bubble.textContent = waiting ? agent.thinking + "…" : answer ? tidyMoney(answer.reply) : agent.hello;
    const asked = waiting ? session.history[session.history.length - 1].content : answer?.question;
    $("asked").hidden = !asked;
    $("asked").textContent = asked ? "You asked: " + asked : "";
    send.disabled = Boolean(busy);
    samples.querySelectorAll("button").forEach((button) => { button.disabled = Boolean(busy); });

    result.hidden = waiting || !answer?.table?.rows.length;
    if (!result.hidden) result.replaceChildren(...drawResult(answer));

    const others = session.answers.map((item, index) => ({ item, index })).filter(({ index }) => waiting || index !== session.shown).reverse();
    earlier.hidden = !others.length;
    earlier.querySelector("ul").replaceChildren(...others.map(({ item, index }) => {
      const row = make("li");
      const button = make("button", item.question);
      button.type = "button";
      button.disabled = waiting;
      button.addEventListener("click", () => { session.shown = index; render(); window.scrollTo(0, 0); });
      row.append(button);
      return row;
    }));
  }

  function drawResult({ question, table, filter, sql }) {
    const scroll = make("div", null, "scroll");
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", "Rows for: " + question);
    const grid = make("table");
    const head = make("tr");
    const numeric = table.columns.map((name, i) => name !== "line_number" && table.rows.some((row) => typeof row[i] === "number"));
    table.columns.forEach((name, i) => {
      const cell = make("th", heading(name), numeric[i] ? "num" : "");
      cell.scope = "col";
      head.append(cell);
    });
    const thead = make("thead"), tbody = make("tbody");
    thead.append(head);
    for (const row of table.rows) {
      const line = make("tr");
      row.forEach((value, i) => line.append(make("td", format(value, table.columns[i]), numeric[i] ? "num" : "")));
      tbody.append(line);
    }
    grid.append(thead, tbody);
    scroll.append(grid);

    const about = make("div", null, "about");
    const count = table.rows.length;
    about.append(
      make("span", count < table.total ? `Showing the first ${count} of ${table.total} rows` : `${count} ${count === 1 ? "row" : "rows"}`),
      make("span", "Filter: " + filter)
    );
    const query = make("details");
    query.append(make("summary", "Show the query"), make("pre", sql));
    return [scroll, about, query];
  }

  function heading(name) {
    const fixed = { po_number: "PO", so_number: "Sales order", line_number: "Line", vendor_name: "Vendor", customer_name: "Customer", item_id: "Item", uom: "Unit", count_orders: "Orders", count_lines: "Lines", order_qty: "Ordered", received_qty: "Received", delivered_qty: "Delivered", invoiced_qty: "Invoiced", remaining_qty: "Still open", not_invoiced_qty: "Not invoiced", is_late: "Late", line_state: "State", schedule_date: "Expected", demand_date: "Needed by" };
    if (fixed[name]) return fixed[name];
    const measure = name.match(/^(sum|avg|min|max)_(.+)$/);
    if (measure) {
      const word = { sum: "Total", avg: "Average", min: "Lowest", max: "Highest" }[measure[1]];
      const dates = { min: "First", max: "Last" }[measure[1]];
      const inner = heading(measure[2]);
      return `${/_date$/.test(name) && dates ? dates : word} ${inner[0].toLowerCase()}${inner.slice(1)}`;
    }
    const text = name.replace(/_/g, " ");
    return text[0].toUpperCase() + text.slice(1);
  }

  function format(value, column) {
    if (value == null) return "";
    if (typeof value === "number") {
      return /value|price/.test(column)
        ? value.toLocaleString("en-US", { style: "currency", currency: "USD" })
        : value.toLocaleString("en-US");
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return new Date(value + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    }
    return value;
  }

  function tidyMoney(text) {
    return text.replace(/\$(\d{4,})(\.\d+)?/g, (match, whole, cents) =>
      "$" + Number(whole).toLocaleString("en-US") + (cents ? cents.padEnd(3, "0") : ""));
  }

  // Draws one agent: a turning sphere of points with light flowing in or out of it.
  // set(0) is resting, set(1) is lit up, set(2) is working on an answer.
  function createOrb(holder, agent) {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    holder.append(canvas);
    const ctx = canvas.getContext("2d");
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const rgb = agent.color.match(/[\da-f]{2}/gi).map((part) => parseInt(part, 16)).join(",");

    const COUNT = 760;
    const points = Array.from({ length: COUNT }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / COUNT;
      const ring = Math.sqrt(1 - y * y);
      const angle = i * 2.399963; // the golden angle spaces the points evenly
      return { x: Math.cos(angle) * ring, y, z: Math.sin(angle) * ring, seed: (i * 0.618034) % 1 };
    });
    const streams = Array.from({ length: 130 }, (_, i) => ({
      angle: (i * 2.399963) % (Math.PI * 2),
      offset: (i * 0.754877) % 1,
      speed: 0.7 + ((i * 0.569840) % 1) * 0.6,
    }));

    let level = 0, target = 0, turn = 0, travel = 0, before = 0, frame = 0, stopped = false;
    let lookX = 0, lookY = 0, aimX = 0, aimY = 0;

    const follow = (event) => {
      const area = canvas.getBoundingClientRect();
      if (!area.width) return;
      const x = event.clientX - (area.left + area.width / 2), y = event.clientY - (area.top + area.height / 2);
      const distance = Math.hypot(x, y) || 1, reach = Math.min(distance / 400, 1);
      aimX = (x / distance) * reach;
      aimY = (y / distance) * reach;
    };
    window.addEventListener("pointermove", follow, { passive: true });

    function draw(now) {
      if (stopped) return;
      frame = 0;
      const width = canvas.clientWidth;
      if (width) {
        const ratio = Math.min(devicePixelRatio || 1, 2);
        if (canvas.width !== Math.round(width * ratio)) canvas.width = canvas.height = Math.round(width * ratio);
        const seconds = Math.min((now - before) / 1000, 0.05);
        const ease = still.matches ? 1 : 1 - Math.exp(-seconds * 6);
        level += (target - level) * ease;
        if (!still.matches) {
          turn += seconds * (0.16 + level * 0.5);
          travel += seconds * (0.1 + level * 0.28);
          lookX += (aimX - lookX) * ease;
          lookY += (aimY - lookY) * ease;
        }
        paint(canvas.width, now / 1000);
      }
      before = now;
      if (!still.matches) frame = requestAnimationFrame(draw);
    }

    function paint(size, time) {
      const middle = size / 2, radius = size * 0.29, lit = Math.min(level, 1), dot = size / 340;
      ctx.clearRect(0, 0, size, size);
      ctx.globalCompositeOperation = "lighter";

      glow(middle, middle, size * 0.5, 0.2 + lit * 0.3);

      for (const { angle, offset, speed } of streams) {
        const step = (offset + travel * speed) % 1;
        const away = agent.flow > 0 ? step : 1 - step;
        const distance = radius * (1.02 + away * 0.66);
        const bend = angle + turn * 0.5 + away * 0.9;
        ctx.fillStyle = `rgba(${rgb},${(1 - away) * Math.min(step * 6, 1) * (0.5 + lit * 0.5)})`;
        spot(middle + Math.cos(bend) * distance, middle + Math.sin(bend) * distance, dot * (0.7 + (1 - away) * 0.8));
      }

      const cos = Math.cos(turn), sin = Math.sin(turn);
      for (const point of points) {
        const x = point.x * cos - point.z * sin, z = point.x * sin + point.z * cos;
        const front = (z + 1) / 2;
        const swell = 1 + Math.sin(time * 1.6 + point.y * 5 + point.seed * 2) * 0.018 * (1 + level);
        ctx.fillStyle = `rgba(${rgb},${(0.16 + front * front * 0.7) * (0.8 + lit * 0.4)})`;
        spot(middle + x * radius * swell, middle + point.y * radius * swell, dot * (0.5 + front * 1 + lit * 0.3));
      }

      // The bright core leans toward the pointer, so the agent seems to look at you.
      const beat = level > 1 ? 1 + Math.sin(time * 9) * 0.16 * (level - 1) : 1;
      const coreX = middle + lookX * radius * 0.42, coreY = middle + lookY * radius * 0.42;
      glow(coreX, coreY, radius * (0.62 + lit * 0.2) * beat, 0.5 + lit * 0.5);
      const core = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, radius * 0.24 * beat);
      core.addColorStop(0, `rgba(255,255,255,${0.75 + lit * 0.25})`);
      core.addColorStop(0.45, `rgba(255,255,255,${0.4 + lit * 0.4})`);
      core.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, size, size);
    }

    function spot(x, y, r) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    function glow(x, y, reach, strength) {
      const light = ctx.createRadialGradient(x, y, 0, x, y, reach);
      light.addColorStop(0, `rgba(${rgb},${strength})`);
      light.addColorStop(0.5, `rgba(${rgb},${strength * 0.32})`);
      light.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    const wake = () => { if (!frame && !stopped) frame = requestAnimationFrame(draw); };
    new ResizeObserver(wake).observe(canvas);
    wake();
    return {
      set(value) { target = value; wake(); },
      stop() { stopped = true; cancelAnimationFrame(frame); window.removeEventListener("pointermove", follow); },
    };
  }
})();