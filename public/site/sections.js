/* Homepage sections: pinned background crossfade, scroll entrance (type fades up from black),
   the (i) source notes, and the how-it-works chase. The page reads fully without this file. */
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
  var track = hiw && hiw.querySelector(".track");
  var engine = !!(hiw && rail && track && !still && root.classList.contains("rv"));
  if (engine) {
    stops.forEach(function (e) { e.classList.remove("is-on"); e._n = 0; });
    root.classList.add("claims");
  }

  /* The chase: gold pulses travel the one hairline. A pulse hits a dot: the square fills gold and beats,
     the glyph draws and the text lights. At the next dot the previous one goes back to hollow and grey.
     A new pulse starts once the last one has passed two dots, so two chase at once. Time only runs while
     the section is on screen. */
  var STEP = 1800, TRAVEL = 1300, SPAWN = 3 * STEP, PW = 56;
  var N = stops.length, pulses = [], started = 0, tNow = 0, timer = 0, last = 0, hiwVisible = false, hiwStart = 0;
  function headFor(k) {            // where the pulse head sits for waypoint k, along the line
    var mobile = window.innerWidth <= 760;
    var target = k < N ? stops[k] : railEnd;
    var r = rail.getBoundingClientRect(), t = target.getBoundingClientRect();
    var c = (k < N ? 0 : 4) + 4.5;
    return mobile ? (t.top + 4 + 4.5) - (r.top + 4) : (t.left + c) - r.left;
  }
  function light(k, on) {
    if (k < 0) return;
    if (k >= N) {
      railEnd.classList.toggle("is-hit", on);
      return;
    }
    var s = stops[k]; s._n = Math.max(0, (s._n || 0) + (on ? 1 : -1));
    s.classList.toggle("is-on", s._n > 0);
  }
  function arrive(p, k) {
    if (k > 0) light(k - 1, false);
    light(k, true);
    if (k >= N) setTimeout(function () { light(N, false); }, 1400);
  }
  function spawn() {
    var el = document.createElement("i");
    el.className = "pulse";
    el.style.setProperty("--t", -PW - 24 + "px");
    track.appendChild(el);
    pulses.push({ el: el, start: tNow, step: -1 });
    started++;
    void el.offsetWidth;
  }
  function advance(p, k) {
    p.el.style.setProperty("--t", (headFor(k) - PW).toFixed(1) + "px");
    setTimeout(function () { arrive(p, k); }, TRAVEL);
  }
  function tick() {
    var now = performance.now(); tNow += Math.min(250, now - last); last = now;
    if (tNow >= started * SPAWN) spawn();
    for (var i = pulses.length - 1; i >= 0; i--) {
      var p = pulses[i], k = Math.floor((tNow - p.start) / STEP);
      while (p.step < Math.min(k, N)) { p.step++; advance(p, p.step); }
      var done = p.start + N * STEP + TRAVEL + 500;
      if (tNow > done && !p.fading) { p.fading = true; p.el.style.opacity = 0; }
      if (tNow > done + 900) { p.el.remove(); pulses.splice(i, 1); }
    }
  }
  function runClaims(on) {
    clearInterval(timer);
    if (on) { last = performance.now(); timer = setInterval(tick, 100); }
  }
  function startClaims() { hiwStart = 1; runClaims(hiwVisible); }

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

  /* ---------- 4. Book a demo form: validate, compose a mailto, show a quiet thanks ---------- */
  var form = document.getElementById("demo-form");
  if (form) {
    var fields = [
      { id: "df-name", msg: "Please enter your name." },
      { id: "df-practice", msg: "Please enter your practice name." },
      { id: "df-email", msg: "Please enter a valid email address.", email: true }
    ];
    var showErr = function (f, bad) {
      var el = document.getElementById(f.id), err = document.getElementById(f.id + "-err");
      el.setAttribute("aria-invalid", bad ? "true" : "false");
      err.textContent = bad ? f.msg : "";
    };
    var isBad = function (f) {
      var v = document.getElementById(f.id).value.trim();
      return !v || (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v));
    };
    fields.forEach(function (f) {
      document.getElementById(f.id).addEventListener("input", function () {
        if (this.getAttribute("aria-invalid") === "true") showErr(f, isBad(f));
      });
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var firstBad = null;
      fields.forEach(function (f) { var bad = isBad(f); showErr(f, bad); if (bad && !firstBad) firstBad = f; });
      if (firstBad) { document.getElementById(firstBad.id).focus(); return; }
      var val = function (id) { return document.getElementById(id).value.trim(); };
      var spec = form.querySelector("input[name=Specialty]:checked");
      var practice = val("df-practice");
      var body = "Name: " + val("df-name") + "\r\nPractice: " + practice + "\r\nEmail: " + val("df-email") +
        "\r\nPhone: " + (val("df-phone") || "(not given)") + "\r\nSpecialty: " + (spec ? spec.value : "(not given)") + "\r\n";
      var href = "mailto:chris@bam.ai?subject=" + encodeURIComponent("Demo request: " + practice) + "&body=" + encodeURIComponent(body);
      form.classList.add("is-sent");
      form.querySelector(".df-thanks").hidden = false;
      window.location.href = href;
    });
  }
})();
