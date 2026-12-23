// The Feed window (intel.go): every report across the player's
// channels as it lands, newest first, the way the site's activity log
// shows them. A row opens its report.
(function () {
  "use strict";
  const I = window.Intel;
  const rows = document.getElementById("rows");
  const KEEP = 120, OLD = 1800;
  let after = 0, first = true;

  function rowEl(r) {
    const li = I.el("li", "row feed-row" + (r.tone === "loss" ? " loss" : r.tone === "kill" ? " calm" : ""));
    li.dataset.id = r.id;
    li.dataset.at = r.at;
    li.title = (r.by || "") + (r.chn ? ", " + r.chn : "") + " at " + I.eveTime(r.at);
    const where = I.el("span", "where");
    where.append(I.el("span", "sys", r.sysName), I.secEl(r.sec, r.tier));
    if (r.kindLabel) where.appendChild(I.el("span", "tag" + (r.tone === "loss" ? " hostile" : r.tone === "kill" ? " calm" : ""), r.kindLabel));
    li.append(where, I.el("span", "age", I.ago(r.at)), I.el("span", "said", r.text));
    li.addEventListener("click", () => I.openReport({ report: r.id, sys: r.sys }));
    return li;
  }
  // The ages move on between reports.
  function ages() {
    const now = Date.now() / 1000;
    rows.querySelectorAll(".row").forEach((li) => {
      li.querySelector(".age").textContent = I.ago(+li.dataset.at);
      li.classList.toggle("old", now - li.dataset.at > OLD);
    });
  }

  async function load() {
    try {
      const out = await I.api("/api/intel/feed?after=" + after);
      const list = out.reports || [];
      document.getElementById("problem").hidden = true;
      // Newest first from the site: put the oldest on top first.
      for (let i = list.length - 1; i >= 0; i--) {
        const r = list[i];
        after = Math.max(after, r.id);
        if (rows.querySelector('[data-id="' + r.id + '"]')) continue;
        const li = rowEl(r);
        if (!first) {
          li.classList.add("new");
          I.send({ type: "ping", sys: r.sys, id: "r" + r.id, at: r.at, fresh: true });
        }
        rows.insertBefore(li, rows.firstChild);
      }
      while (rows.children.length > KEEP) rows.lastChild.remove();
      ages();
      document.getElementById("empty").hidden = rows.children.length > 0;
      first = false;
    } catch (e) {
      const p = document.getElementById("problem");
      p.textContent = e.message;
      p.hidden = false;
    }
  }

  I.every(10000, load);
})();
