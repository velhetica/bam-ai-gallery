/* Homepage sections: scroll entrance (fade up from black, slow drift), the
   industry tooltip, and the how-it-works claim line. The page reads fully without this file. */
(function () {
  "use strict";
  var root = document.documentElement;
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- 1. How it works: the gold line carries the claim, after the entrance ---------- */
  function trimRail() {
    document.querySelectorAll(".rail").forEach(function (rail) {
      var end = rail.querySelector(".rail-end"); if (!end) return;
      if (window.innerWidth <= 760) { rail.style.removeProperty("--end"); return; }
      var r = rail.getBoundingClientRect(), e = end.getBoundingClientRect();
      rail.style.setProperty("--end", Math.max(0, r.right - (e.left + 13)) + "px");
    });
  }
  trimRail();
  window.addEventListener("resize", trimRail);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(trimRail);

  var hiw = document.querySelector(".hiw-b");
  var rail = hiw && hiw.querySelector(".rail");
  var stops = hiw ? hiw.querySelectorAll(".stop") : [];
  if (hiw && rail && !still && root.classList.contains("rv")) {
    rail.style.setProperty("--p", 0);
    stops.forEach(function (e) { e.classList.remove("is-on"); });
    hiw.classList.remove("is-done");
  }
  function playRail() {
    var n = stops.length;
    for (var k = 0; k <= n; k++) (function (k) {
      setTimeout(function () {
        var mobile = window.innerWidth <= 760;
        var target = k < n ? stops[k] : hiw.querySelector(".rail-end");
        var r = rail.getBoundingClientRect(), t = target.getBoundingClientRect();
        var endPx = parseFloat(rail.style.getPropertyValue("--end")) || 0;
        var p = mobile ? (t.top + 4 - r.top) / Math.max(1, r.height - 10)
                       : (t.left + (k < n ? 0 : 4) - r.left) / Math.max(1, r.width - endPx);
        rail.style.setProperty("--p", Math.min(1, Math.max(0, p)).toFixed(4));
        if (k < n) setTimeout(function () { stops[k].classList.add("is-on"); }, 700);
        else setTimeout(function () { hiw.classList.add("is-done"); }, 700);
      }, k * 1300);
    })(k);
  }

  /* ---------- 2. Scroll entrance: each section fades up from black once ---------- */
  var secs = document.querySelectorAll(".rv-sec");
  if (root.classList.contains("rv")) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var s = e.target;
        io.unobserve(s);
        s.classList.add("is-in");
        // The section's own motion waits until the image and type have settled (one moving thing).
        if (s === hiw && !still) setTimeout(playRail, 2600);
        setTimeout(function () { s.classList.add("is-settled"); }, 7200);
      });
    }, { threshold: 0.3 });
    secs.forEach(function (s) { io.observe(s); });
  }

  /* ---------- 3. Industry tooltip: hover (mouse), tap or Enter/Space to pin, Escape to close ---------- */
  var btn = document.querySelector(".info");
  var tip = btn && document.getElementById(btn.getAttribute("aria-controls"));
  if (btn && tip) {
    var pinned = false, hideT = 0;
    var fine = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    var set = function (open) {
      clearTimeout(hideT);
      tip.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      // Below 1280px the panel opens in the flow: bring all of it into view.
      if (open && window.innerWidth < 1280 && tip.scrollIntoView) {
        var r = tip.getBoundingClientRect();
        if (r.bottom > window.innerHeight) tip.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
      }
    };
    btn.addEventListener("click", function () {
      pinned = !(pinned && tip.classList.contains("is-open"));
      set(pinned);
    });
    if (fine) {
      var enter = function () { if (!pinned) set(true); else clearTimeout(hideT); };
      var leave = function () { if (!pinned) hideT = setTimeout(function () { set(false); }, 250); };
      btn.addEventListener("mouseenter", enter); btn.addEventListener("mouseleave", leave);
      tip.addEventListener("mouseenter", function () { clearTimeout(hideT); });
      tip.addEventListener("mouseleave", leave);
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && tip.classList.contains("is-open")) {
        pinned = false; set(false); btn.focus();
      }
    });
    document.addEventListener("click", function (e) {
      if (pinned && !tip.contains(e.target) && !btn.contains(e.target)) { pinned = false; set(false); }
    });
  }
})();
