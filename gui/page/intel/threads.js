// The Threads window (intel.go): the recent threads across the
// player's channels, one row each, newest first. A row opens its
// report in the Report window and moves the map; the map marks every
// thread's system, and pings the ones with news this browser has not
// opened.
(function () {
  "use strict";
  const I = window.Intel;
  const rows = document.getElementById("rows");
  const SEEN_KEY = "axon.intel.seen";
  let threads = [], recent = 1800, openThread = 0, known = {};

  function seen() { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") || {}; } catch (_) { return {}; } }
  function markSeen(t) {
    const s = seen();
    s[t.id] = t.report;
    const keys = Object.keys(s);
    if (keys.length > 300) keys.sort((a, b) => a - b).slice(0, keys.length - 300).forEach((k) => delete s[k]);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch (_) { /* fine */ }
  }
  function fresh(t, s, now) { return now - t.at < recent && s[t.id] !== t.report; }

  // How many, of what: the figure and the word under the place.
  function what(t) {
    if (t.clear) return { mark: true, tone: "clear", word: "Clear" };
    if (t.n) return { n: t.n, tone: "hostile", word: t.n === 1 ? "hostile" : "hostiles" };
    if (t.count && t.noun) return { n: t.count, tone: "", word: t.noun + (t.count === 1 ? "" : "s") };
    return { n: "?", tone: "hostile", word: "hostiles, not counted" };
  }

  function rowEl(t) {
    const old = Date.now() / 1000 - t.at > recent, w = what(t);
    const li = I.el("li", "row" + (t.id === openThread ? " on" : "") + (old ? " old" : ""));
    li.dataset.id = t.id;
    li.title = t.kind + (t.by ? " by " + t.by : "") + " at " + I.eveTime(t.at) + (t.chn ? ", " + t.chn : "");
    const n = I.el("span", "count " + w.tone, w.mark ? "" : String(w.n));
    if (w.mark) n.appendChild(I.tick());
    const where = I.el("span", "where");
    where.append(I.el("span", "sys", t.sysName), I.secEl(t.sec, t.tier));
    const said = I.el("span", "said");
    said.appendChild(I.el("b", "", w.word));
    const more = t.systems - 1;
    const how = { "D-Scan": " on d-scan", Local: " in local", "Intel line": " in a chat line" }[t.kind] || ", " + t.kind.toLowerCase();
    said.append(how + (more > 0 ? ", and " + more + (more === 1 ? " more system" : " more systems") : ""));
    li.append(n, where, I.el("span", "age", I.ago(t.at)), said);
    li.addEventListener("click", () => open(t));
    return li;
  }

  function open(t) {
    openThread = t.id;
    rows.querySelectorAll(".row.on").forEach((r) => r.classList.remove("on"));
    const li = rows.querySelector('[data-id="' + t.id + '"]');
    if (li) li.classList.add("on");
    markSeen(t);
    I.openReport({ report: t.report, thread: t.id, sys: t.sys });
  }

  function render() {
    rows.textContent = "";
    threads.forEach((t) => {
      const li = rowEl(t);
      if (known[t.id] !== undefined && known[t.id] !== t.report) li.classList.add("new");
      rows.appendChild(li);
    });
    document.getElementById("empty").hidden = threads.length > 0;
    document.getElementById("count").textContent = threads.length ? String(threads.length) : "";
    document.getElementById("updated").textContent = "Updated " + I.eveTime(Date.now() / 1000) + " EVE";
  }

  function tellMap(first) {
    I.send({ type: "threads", rows: threads.map((t) => ({ id: t.id, report: t.report, sys: t.sys, at: t.at })), open: openThread });
    const s = seen(), now = Date.now() / 1000;
    threads.forEach((t) => {
      const changed = known[t.id] === undefined ? !first : known[t.id] !== t.report;
      if (fresh(t, s, now)) I.send({ type: "ping", sys: t.sys, id: t.id, at: t.at, recent, fresh: changed });
    });
  }

  let firstLoad = true;
  async function load() {
    try {
      const out = await I.api("/api/intel/threads");
      threads = out.threads || [];
      recent = out.recent || recent;
      document.getElementById("problem").hidden = true;
      render();
      tellMap(firstLoad);
      if (firstLoad && threads.length && !openThread) {
        // The map opens on the newest thread.
        I.send({ type: "focus", sys: threads[0].sys });
      }
      firstLoad = false;
      known = {};
      threads.forEach((t) => { known[t.id] = t.report; });
    } catch (e) {
      const p = document.getElementById("problem");
      p.textContent = e.message;
      p.hidden = false;
    }
  }

  // Another window opened a report: mark its thread here.
  I.on((m) => {
    if (m.type === "open" && m.thread) {
      openThread = m.thread;
      rows.querySelectorAll(".row").forEach((r) => r.classList.toggle("on", +r.dataset.id === openThread));
    }
    // The map, newly opened, asks for what to draw.
    if (m.type === "hello") tellMap(true);
  });

  I.every(10000, load);
})();
