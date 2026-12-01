/* Homepage sections: pinned background crossfade, scroll entrance (type fades up from black),
   the (i) source notes, and the how-it-works claims. The page reads fully without this file. */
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
  var railEnd = hiw && hiw.querySelector(".rail-end");
  var ids = hiw ? hiw.querySelectorAll(".cid") : [];
  var engine = !!(hiw && rail && !still && root.classList.contains("rv"));
  if (engine) {
    stops.forEach(function (e) { e.classList.remove("is-on"); });
    hiw.classList.remove("is-done");
    ids.forEach(function (e) { e.classList.remove("is-on"); });
    root.classList.add("claims");
  }

  /* Several claims move at once: a new claim starts when the lead claim is about halfway.
     Time only runs while the section is on screen. Step = one stop; the line takes 1.1s to get there. */
  var STEP = 1300, REACH = 1000, GAP = 4300, N = stops.length, claims = [], started = 0, nextId = 313, tNow = 0, timer = 0, last = 0;
  function posFor(k) {
    var mobile = window.innerWidth <= 760;
    var target = k < N ? stops[k] : railEnd;
    var r = rail.getBoundingClientRect(), t = target.getBoundingClientRect();
    var endPx = parseFloat(rail.style.getPropertyValue("--end")) || 0;
    var p;
    if (mobile) {
      var padB = parseFloat(getComputedStyle(rail).paddingBottom) || 0;
      p = (t.top + 4 - r.top) / Math.max(1, r.height - padB - 10);
    } else {
      p = (t.left + (k < N ? 4 : 4) - r.left) / Math.max(1, r.width - endPx);
    }
    return Math.min(1, Math.max(0, p));
  }
  function spawn() {
    var lane = started % 2, el = document.createElement("i");
    el.className = "cl cl-" + lane;
    el.style.setProperty("--p", 0);
    rail.appendChild(el);
    var id = ids[lane];
    if (id) { id.querySelector("b").textContent = "CLAIM 2027-0" + nextId; id.classList.add("is-on"); }
    claims.push({ el: el, id: id, start: tNow, step: -1 });
    started++; nextId++;
    void el.offsetWidth;
  }
  function advance(c, k) {
    c.el.style.setProperty("--p", posFor(k).toFixed(4));
    if (k < N) {
      setTimeout(function () { stops[k].classList.add("is-on"); }, REACH);
    } else {
      setTimeout(function () { hiw.classList.add("is-done"); }, REACH);
    }
  }
  function tick() {
    var now = performance.now(); tNow += Math.min(250, now - last); last = now;
    if (tNow >= started * GAP) spawn();
    for (var i = claims.length - 1; i >= 0; i--) {
      var c = claims[i], k = Math.floor((tNow - c.start) / STEP);
      while (c.step < Math.min(k, N)) { c.step++; advance(c, c.step); }
      if (tNow - c.start > (N + 1) * STEP + 600 && !c.fading) {
        c.fading = true; c.el.style.opacity = 0; if (c.id) c.id.classList.remove("is-on");
      }
      if (tNow - c.start > (N + 1) * STEP + 1700) { c.el.remove(); claims.splice(i, 1); }
    }
  }
  function runClaims(on) {
    clearInterval(timer);
    if (on) { last = performance.now(); timer = setInterval(tick, 100); }
  }
  var hiwStart = 0;
  function startClaims() { hiwStart = 1; runClaims(hiwVisible); }
  var hiwVisible = false;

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
        if (s === hiw && engine) setTimeout(startClaims, 2600);
        setTimeout(function () { s.classList.add("is-settled"); }, 7200);
      });
    }, { threshold: 0.3 });
    secs.forEach(function (s) { io.observe(s); });
  }
  if (engine) {
    new IntersectionObserver(function (es) {
      hiwVisible = es[0].isIntersecting;
      if (hiwStart) runClaims(hiwVisible);
    }, { threshold: 0.05 }).observe(hiw);
  }

  /* ---------- 2b. Pinned backgrounds: each section's image crossfades in as the section arrives ---------- */
  var layers = [].slice.call(document.querySelectorAll(".pin-layer")).map(function (el) {
    return { el: el, sec: document.getElementById(el.getAttribute("data-for")), o: -1 };
  });
  function ss(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function pin() {
    var vh = window.innerHeight || 800, arr = [];
    layers.forEach(function (l) { arr.push(l.sec ? ss(vh * 0.95, vh * 0.08, l.sec.getBoundingClientRect().top) : 0); });
    layers.forEach(function (l, i) {
      var o = arr[i] * (i + 1 < layers.length ? 1 - arr[i + 1] : 1);
      o = Math.round(o * 1000) / 1000;
      var top = l.sec ? l.sec.getBoundingClientRect().top : 0;
      var dim = Math.round(0.7 * (1 - ss(vh * 0.4, vh * 0.04, top)) * 100) / 100;
      if (o === l.o && dim === l.d) return;
      l.o = o; l.d = dim; l.el.style.opacity = o; l.el.style.setProperty("--dim", dim);
      l.el.classList.toggle("is-live", o > 0.002);
    });
  }
  var pt = false;
  function onScroll() { if (pt) return; pt = true; requestAnimationFrame(function () { pt = false; pin(); }); }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  pin();

  /* ---------- 3. Source notes behind each (i): hover (mouse), tap or Enter/Space to pin, Escape to close ---------- */
  var srcs = [].slice.call(document.querySelectorAll(".src"));
  if (srcs.length) {
    var fine = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    var openBtn = null, pinnedBtn = null, hideT = 0;
    var tipOf = function (b) { return document.getElementById(b.getAttribute("aria-controls")); };
    var set = function (b, open) {
      clearTimeout(hideT);
      if (open && openBtn && openBtn !== b) set(openBtn, false);
      tipOf(b).classList.toggle("is-open", open);
      b.setAttribute("aria-expanded", open ? "true" : "false");
      openBtn = open ? b : (openBtn === b ? null : openBtn);
      if (!open && pinnedBtn === b) pinnedBtn = null;
    };
    srcs.forEach(function (b) {
      b.addEventListener("click", function () {
        var isPinned = pinnedBtn === b && tipOf(b).classList.contains("is-open");
        if (isPinned) { set(b, false); return; }
        pinnedBtn = b; set(b, true);
      });
      if (fine) {
        b.addEventListener("mouseenter", function () { if (!pinnedBtn) set(b, true); });
        b.addEventListener("mouseleave", function () { if (pinnedBtn !== b) hideT = setTimeout(function () { set(b, false); }, 200); });
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && openBtn) { var b = openBtn; pinnedBtn = null; set(b, false); b.focus(); }
    });
    document.addEventListener("click", function (e) {
      if (!openBtn) return;
      if (e.target.closest(".src") || tipOf(openBtn).contains(e.target)) return;
      pinnedBtn = null; set(openBtn, false);
    });
  }
})();
