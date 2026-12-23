// The Map window (intel.go): the site's own map (site/map.js), running
// in one of Axon's windows. This file is what stands around it. It puts
// the map's markup into the window, answers the map's requests from
// Axon's server, gives it the threads, and joins it to the other
// windows: a thread opened anywhere moves the map there, a new report
// pings its system, and picking a system with intel opens its report.
(function () {
  "use strict";
  const I = window.Intel;
  const win = document.getElementById("win"), status = document.getElementById("status");

  // The address holds the view (site/map.js keeps it there), so the key
  // comes out of it before anything is copied, and the window opens
  // again where it was left.
  const VIEW_KEY = "axon.intel.view";
  let view = "";
  try { view = localStorage.getItem(VIEW_KEY) || ""; } catch (_) { /* a fresh view */ }
  history.replaceState(null, "", location.pathname + view);
  function keepView() { try { localStorage.setItem(VIEW_KEY, location.search); } catch (_) { /* this visit only */ } }
  document.addEventListener("visibilitychange", keepView);
  window.addEventListener("pagehide", keepView);

  // --- What the map asks the site for ---
  const MAP_FILES = { "/map/layers.json": "/api/intel/layers", "/map/jump.json": "/api/intel/jump", "/map/system.json": "/api/intel/system" };
  const plain = window.fetch.bind(window);
  window.fetch = function (address, opts) {
    const u = new URL(address, location.href);
    if (u.origin === location.origin && u.pathname.startsWith("/map/")) {
      const from = MAP_FILES[u.pathname];
      // The rest is the reader's own data, for a signed-in page.
      if (!from) return Promise.resolve(new Response("null", { status: 404 }));
      return plain(from + u.search, { headers: I.keyed() });
    }
    if (u.origin === location.origin && u.pathname.startsWith("/api/")) {
      opts = Object.assign({}, opts, { headers: I.keyed((opts || {}).headers) });
    }
    return plain(address, opts);
  };

  // --- The site's page around the map, as far as the map needs it ---
  const waiting = [];
  window.EveSynapseContent = {
    onReady: (fn) => waiting.push(fn),
    iskCompact: (v) => {
      const unit = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]].find((u) => Math.abs(v) >= u[0]);
      return unit ? (v / unit[0]).toFixed(2) + "\u00a0" + unit[1] : String(Math.round(v));
    },
  };

  // --- The threads on the map ---
  const SEEN_KEY = "axon.intel.seen";
  function seen() { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") || {}; } catch (_) { return {}; } }
  let threads = [], recent = 1800, known = null;
  function tell(name, detail) { win.dispatchEvent(new CustomEvent("evesynapse:map-" + name, { detail })); }
  // A thread as the map's reports are.
  function asReport(t, channels) {
    let ch = channels.findIndex((c) => c.name === t.chn);
    if (ch < 0) { ch = channels.length; channels.push({ id: ch, name: t.chn || "Intel" }); }
    return {
      id: t.report, ch, sys: t.sys, at: t.at, n: t.n || 0, clear: !!t.clear,
      said: !t.clear && !t.n && t.count ? t.count + " " + t.noun + (t.count === 1 ? "" : "s") : "",
      text: t.by ? "by " + t.by : "", href: "#report-" + t.id,
    };
  }
  async function loadThreads() {
    let out;
    try { out = await I.api("/api/intel/threads"); } catch (_) { return; /* the Intel window says why */ }
    recent = out.recent || recent;
    threads = out.threads || [];
    const channels = [], s = seen(), now = Date.now() / 1000;
    const reports = threads.map((t) => asReport(t, channels));
    tell("intel", { channels, reports });
    tell("marks", { systems: threads.map((t) => t.sys) });
    threads.forEach((t) => {
      if (now - t.at < recent && s[t.id] !== t.report) tell("ping", { system: t.sys, id: t.id, at: t.at, recent, fresh: !!known && known[t.id] !== t.report });
    });
    // First open: on the news, else where the window was left.
    if (!known && threads.length && (!view || now - threads[0].at < recent)) tell("focus", { system: threads[0].sys, card: false });
    known = {};
    threads.forEach((t) => { known[t.id] = t.report; });
  }
  function openThread(t) {
    if (!t) return;
    tell("viewed", { id: t.id });
    I.openReport({ report: t.report, thread: t.id, sys: t.sys });
  }
  I.on((m) => {
    if (m.type === "open" && m.sys) {
      tell("focus", { system: m.sys, card: false });
      if (m.thread) tell("viewed", { id: m.thread });
    } else if (m.type === "ping" && m.sys) {
      tell("ping", { system: m.sys, id: m.id, at: m.at || Date.now() / 1000, recent, fresh: !!m.fresh });
    }
  });

  // --- The window ---
  // Links are pages of the site: they open in the site panel, or in the
  // browser where there is none.
  win.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]"), href = a && a.getAttribute("href");
    if (!href) return;
    e.preventDefault();
    if (href.startsWith("#report-")) openThread(threads.find((t) => t.id === +href.slice(8)));
    else if (href.startsWith("/")) I.api("/api/intel/action", { do: "page", path: href }).catch(() => {});
  });
  // Escape shuts what is open over the map, then the window.
  window.addEventListener("keydown", (e) => {
    if (e.key === "F") { e.stopPropagation(); return; } // the window is the full screen
    if (e.key !== "Escape") return;
    const shut = (q) => { const el = win.querySelector(q); return !el || el.hidden; };
    const over = !shut(".map-menu") || !shut(".map-card") || !shut(".map-keys") || !shut(".map-view-menu") || e.target.matches(".map-find-input");
    if (!over) { e.stopPropagation(); I.hide(); }
  }, true);
  win.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); });

  function build(html) {
    const map = new DOMParser().parseFromString(html, "text/html").querySelector("[data-map]");
    const head = win.querySelector(".win-head"), close = head.querySelector("[data-close]");
    // Where you are, the view menu and the zoom go in the title strip.
    [".map-crumbs", ".map-tools", ".map-zoom"].forEach((q) => head.insertBefore(map.querySelector(q), close));
    // Live kills come over a stream only the site's own pages have.
    map.querySelector('[data-map-layer="feed"]').remove();
    const more = I.el("button", "btn small btn-neutral map-card-toggle", "More");
    more.type = "button";
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", () => {
      const open = win.classList.toggle("card-open");
      more.setAttribute("aria-expanded", String(open));
      more.textContent = open ? "Less" : "More";
    });
    map.querySelector(".map-card-route").appendChild(more);
    ["data-src", "data-layers"].forEach((a) => win.setAttribute(a, map.getAttribute(a)));
    win.setAttribute("data-map", "");
    win.classList.add("map");
    win.append(...map.children);
    status.remove();
  }

  win.addEventListener("evesynapse:map-ready", () => I.every(10000, loadThreads));
  win.addEventListener("evesynapse:map-select", (e) => openThread(threads.find((t) => t.sys === e.detail.system)));
  Promise.all([
    plain("/site/map.html").then((r) => r.text()),
    I.api("/api/intel/site").catch(() => ({})),
  ]).then(([html, site]) => {
    build(html);
    win.setAttribute("data-map-home", site.map || "https://evesynapse.app/map/");
    waiting.forEach((fn) => fn(document));
  }).catch((e) => { status.textContent = "The map could not be loaded: " + e.message; });
})();
