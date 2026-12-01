/* Bam AI shared hero. Vanilla, no libraries, no build step.
   - Scales the photo stage to cover the hero (never past cover), anchored so the phone is always whole
     (desktop: right-centre; mobile/portrait: bottom-centre).
   - Maps a 320 x 800 logical screen onto the photo's glass with a matrix3d homography.
   - Builds one of three screen interfaces from <section class="hero" data-ui="...">:
     statement | ledger | route, and runs the Submitted / Authorized / Paid loop.
   Copy on the screen is fixed and verbatim; nothing else is drawn on it. */
(function () {
  "use strict";

  var hero = document.querySelector(".hero");
  if (!hero) return;
  var stage = hero.querySelector(".stage");
  var screen = hero.querySelector(".screen");
  var photo = hero.querySelector(".hero-photo");
  var copy = hero.querySelector(".hero-copy");
  var title = hero.querySelector(".hero-title");
  if (!stage || !screen || !photo) return;

  var root = document.documentElement;
  var TALL = "(max-width: 759px), (max-aspect-ratio: 4/5)"; /* must match hero.css and the <source> */
  var tall = window.matchMedia(TALL);
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* Plates, in image pixels. Quads are the glass corners TL, TR, BR, BL.
     frame: the phone's outer bounds (glass plus metal), for spacing and the drift origin. */
  var ART = {
    desktop: {
      w: 2560, h: 1440, ax: 1, ay: 0.5,
      quad: [[1902, 478], [2220, 440], [2222, 1238], [1888, 1230]],
      frame: { l: 1872, t: 424, r: 2246, b: 1252 }
    },
    mobile: {
      w: 960, h: 2080, ax: 0.5, ay: 1,
      quad: [[422, 1118], [740, 1080], [742, 1878], [408, 1870]],
      frame: { l: 392, t: 1064, r: 766, b: 1892 }
    }
  };
  var SW = 320, SH = 800;  /* logical screen */
  var BLEED = 3;           /* image px past the glass edge, so no grey survives at the rim */

  var LABEL = "CLAIM 2027-0313";
  var STATES = ["Submitted", "Authorized", "Paid"];
  var NOTE = "Illustrative claim";

  var T = { wake: 1100, move: 700, hold: 2200, holdPaid: 3000, fadeOut: 650, fadeIn: 750 };
  var EASE = "cubic-bezier(.2,.7,.1,1)";

  /* ---------- Geometry ---------- */

  /* Square-to-quad projective transform (Heckbert). Returns a..h with
     x = (aU + bV + c) / (gU + hV + 1), y = (dU + eV + f) / (gU + hV + 1). */
  function squareToQuad(q) {
    var x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1];
    var x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    var dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    var g = 0, h = 0;
    if (dx3 !== 0 || dy3 !== 0) {
      var den = dx1 * dy2 - dx2 * dy1;
      g = (dx3 * dy2 - dx2 * dy3) / den;
      h = (dx1 * dy3 - dx3 * dy1) / den;
    }
    return {
      a: x1 - x0 + g * x1, b: x3 - x0 + h * x3, c: x0,
      d: y1 - y0 + g * y1, e: y3 - y0 + h * y3, f: y0,
      g: g, h: h
    };
  }

  /* CSS matrix3d (column-major) taking a w x h box at the origin onto the quad. */
  function quadMatrix(q, w, h) {
    var m = squareToQuad(q);
    var v = [
      m.a / w, m.d / w, 0, m.g / w,
      m.b / h, m.e / h, 0, m.h / h,
      0, 0, 1, 0,
      m.c, m.f, 0, 1
    ];
    return "matrix3d(" + v.map(function (n) { return +n.toFixed(10); }).join(",") + ")";
  }

  /* Push each corner out from the centroid by `px`, so the overlay overlaps the bezel. */
  function inflate(q, px) {
    var cx = 0, cy = 0;
    q.forEach(function (p) { cx += p[0] / 4; cy += p[1] / 4; });
    return q.map(function (p) {
      var dx = p[0] - cx, dy = p[1] - cy, len = Math.sqrt(dx * dx + dy * dy) || 1;
      return [p[0] + (dx / len) * px * Math.SQRT2, p[1] + (dy / len) * px * Math.SQRT2];
    });
  }

  /* ---------- Layout ---------- */

  var artKey = "";
  var last = { w: 0, h: 0, k: "" };

  function headroom() {
    var v = parseFloat(getComputedStyle(hero).getPropertyValue("--hero-head"));
    return isNaN(v) ? 64 : v;
  }

  function layout(force) {
    var key = tall.matches ? "mobile" : "desktop";
    var art = ART[key];

    if (key !== artKey) {
      artKey = key;
      hero.setAttribute("data-art", key);
      screen.style.transform = quadMatrix(inflate(art.quad, BLEED), SW, SH);
    }

    /* Base height comes from CSS (100svh, min 640px); it does not follow the
       mobile URL bar, so the photo never jumps while scrolling. */
    var kept = hero.style.height;
    hero.style.height = "";
    var W = hero.clientWidth;
    var H = hero.clientHeight;
    if (!force && W === last.w && H === last.h && key === last.k) {
      hero.style.height = kept;
      return;
    }
    last = { w: W, h: H, k: key };

    if (key === "desktop") {
      hero.style.removeProperty("--hero-fit");
      fitDesktop(W, H, art);
    } else {
      hero.style.removeProperty("--hero-free");
      fitTitle();
      H = tallHeight(W, H, art);
    }

    place(W, H, art);
    fitLabel(key);
  }

  /* Mobile: the headline has exactly two break points (non-breaking spaces glue
     "Doctors deserve", "certainty they’ll" and "get paid."), so it always sets as
     three lines. If the widest chunk overflows, the title scales down to fit. */
  function fitTitle() {
    hero.style.removeProperty("--hero-fit");
    if (!title || !title.clientWidth) return;
    var over = title.scrollWidth / title.clientWidth;
    if (over > 1) hero.style.setProperty("--hero-fit", (Math.floor(1000 / over) / 1000).toFixed(3));
  }

  /* Mobile: the ticket label is 12 rendered px at 0.04em tracking (hero.css).
     If it overflows its 24px insets, the insets tighten to 18px. The plate is never zoomed for it. */
  function fitLabel(key) {
    hero.classList.remove("is-label-tight");
    if (key !== "mobile") return;
    var lab = screen.querySelector(".scr-label");
    if (lab && lab.scrollWidth > lab.clientWidth) hero.classList.add("is-label-tight");
  }

  /* Cover scale, anchored; then nudged (within the cover limits) so the whole
     phone stays in frame and clear of the header, even on extreme aspect ratios. */
  function cover(W, H, art) {
    var s = Math.max(W / art.w, H / art.h);
    var f = art.frame;
    var tx = keep((W - art.w * s) * art.ax, f.l * s, f.r * s, W, art.w * s, 16, 16);
    var ty = keep((H - art.h * s) * art.ay, f.t * s, f.b * s, H, art.h * s, headroom() + 16, 16);
    return { s: s, tx: tx, ty: ty };
  }

  function keep(t, a, b, size, full, padStart, padEnd) {
    if (t + b > size - padEnd) t = size - padEnd - b;
    if (t + a < padStart) t = padStart - a;
    return Math.min(0, Math.max(size - full, t));
  }

  function place(W, H, art) {
    var c = cover(W, H, art);
    stage.style.transform =
      "translate3d(" + c.tx.toFixed(2) + "px," + c.ty.toFixed(2) + "px,0) scale(" + c.s.toFixed(6) + ")";
    /* One rendered pixel, expressed in logical screen units (the glass maps ~1:1 to image px). */
    screen.style.setProperty("--px", (1 / c.s).toFixed(4) + "px");

    /* Drift pivots on the phone, kept left of 80% so the right edge never opens up. */
    var f = art.frame;
    var ox = c.tx + ((f.l + f.r) / 2) * c.s;
    var oy = c.ty + ((f.t + f.b) / 2) * c.s;
    hero.style.setProperty("--hero-ox", Math.min(ox, W * 0.8).toFixed(1) + "px");
    hero.style.setProperty("--hero-oy", oy.toFixed(1) + "px");
  }

  /* Desktop: the headline lives in the dark left of the phone, never across it. */
  function fitDesktop(W, H, art) {
    var c = cover(W, H, art);
    var phoneLeft = c.tx + art.frame.l * c.s;
    var inset = copy ? parseFloat(getComputedStyle(copy).paddingLeft) || 0 : 0;
    var gap = Math.max(56, W * 0.05);
    var free = Math.max(240, phoneLeft - inset - gap);
    hero.style.setProperty("--hero-free", Math.round(free) + "px");

    if (!title) return;
    var lines = title.querySelectorAll(".hero-line");
    var widest = 0;
    for (var i = 0; i < lines.length; i++) widest = Math.max(widest, lines[i].scrollWidth);
    if (widest > free) hero.style.setProperty("--hero-fit", (free / widest).toFixed(4));
  }

  /* Mobile/portrait: copy in the dark top, phone below it. If a short viewport
     would put the copy on the phone, the hero grows just enough to clear it. */
  function tallHeight(W, H, art) {
    if (!copy) return H;
    var items = copy.children, bottom = 0;
    var top = hero.getBoundingClientRect().top;
    for (var i = 0; i < items.length; i++) {
      var r = items[i].getBoundingClientRect();
      if (r.height) bottom = Math.max(bottom, r.bottom - top);
    }
    var need = bottom + 32;
    var h = H;
    for (var n = 0; n < 6; n++) {
      var c = cover(W, h, art);
      var phoneTop = c.ty + art.frame.t * c.s;
      if (phoneTop >= need) break;
      h = Math.ceil(h + (need - phoneTop) + 1);
    }
    if (h > H) hero.style.height = h + "px";
    return h;
  }

  /* ---------- Screen interfaces ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function svg(tag, attrs) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  function frame(ui) {
    var wrap = el("div", "screen-ui");
    wrap.setAttribute("data-in", "");
    wrap.appendChild(el("p", "scr-label", LABEL));
    var body = ui(wrap);
    wrap.appendChild(el("p", "scr-foot", NOTE));
    return { el: wrap, go: body.go, fit: body.fit || function () {} };
  }

  /* Shrink a single-line word until it fits `max` logical px. */
  function fitWord(node, prop, base, max) {
    hero.style.setProperty(prop, base + "px");
    var w = node.scrollWidth;
    if (w > max) hero.style.setProperty(prop, Math.floor(base * max / w) + "px");
  }

  /* 1. Statement */
  function statement(wrap) {
    var box = el("div", "st-words");
    var words = STATES.map(function (s, i) {
      var w = el("p", "st-word" + (i === 2 ? " is-paid" : ""), s);
      box.appendChild(w);
      return w;
    });
    var bar = el("div", "st-progress");
    var segs = STATES.map(function () {
      var s = el("span", "st-seg");
      s.appendChild(el("i"));
      bar.appendChild(s);
      return s;
    });
    wrap.appendChild(box);
    wrap.appendChild(bar);

    return {
      go: function (i, prev) {
        words.forEach(function (w, j) {
          w.classList.toggle("is-current", j === i);
          w.classList.toggle("is-out", j === prev && j !== i);
        });
        segs.forEach(function (s, j) {
          s.classList.toggle("is-done", j < i);
          s.classList.toggle("is-current", j === i);
          s.classList.toggle("is-paid", j === 2 && i === 2);
        });
      },
      fit: function () {
        /* The widest word sets one size for all three, so the type never changes size. */
        var probe = words[1];
        probe.style.width = "max-content";
        fitWord(probe, "--st-size", 58, SW - 24);
        probe.style.width = "";
      }
    };
  }

  /* 2. Ledger */
  function ledger(wrap) {
    var list = el("ol", "lg-rows");
    var rows = STATES.map(function (s, i) {
      var r = el("li", "lg-row");
      r.appendChild(el("span", "lg-name", s));
      if (i === 2) r.appendChild(el("span", "lg-node"));
      list.appendChild(r);
      return r;
    });
    /* The walking cell is decoration: a hidden span beside the list, not a fourth item. */
    var box = el("div", "lg-box");
    var cell = el("span", "lg-cell");
    cell.setAttribute("aria-hidden", "true");
    box.appendChild(list);
    box.appendChild(cell);
    wrap.appendChild(box);

    return {
      go: function (i) {
        rows.forEach(function (r, j) {
          r.classList.toggle("is-current", j === i);
          r.classList.toggle("is-past", j < i);
          r.classList.toggle("is-paid", j === 2 && i === 2);
        });
        cell.style.setProperty("--lg-i", i);
        cell.classList.toggle("is-paid", i === 2);
      }
    };
  }

  /* 3. Route: one straight line that starts at the first node and runs down
     through the other two. Nodes share one x, so the state words share one
     left edge. No stub, no jog, no curves. */
  function route(wrap) {
    var X = 60;
    var N = [[X, 262], [X, 430], [X, 598]];
    var d = "M" + N.map(function (p) { return p[0] + " " + p[1]; }).join(" L");
    var at = [0], len = 0;
    for (var k = 1; k < N.length; k++) {
      len += N[k][1] - N[k - 1][1];
      at.push(len);
    }

    var s = svg("svg", { "class": "rt-svg", viewBox: "0 0 320 800", width: "320", height: "800", "aria-hidden": "true" });
    s.appendChild(svg("path", { "class": "rt-base", d: d }));
    var trace = svg("path", { "class": "rt-trace", d: d, "stroke-dasharray": len + " " + len, "stroke-dashoffset": len });
    trace.style.strokeDashoffset = len;
    s.appendChild(trace);
    var Z = 12;
    var nodes = N.map(function (p) {
      var r = svg("rect", { "class": "rt-node", x: p[0] - Z / 2, y: p[1] - Z / 2, width: Z, height: Z });
      s.appendChild(r);
      return r;
    });
    var pulse = svg("rect", { "class": "rt-pulse", x: N[2][0] - Z / 2, y: N[2][1] - Z / 2, width: Z, height: Z });
    s.appendChild(pulse);
    wrap.appendChild(s);

    var words = STATES.map(function (t, i) {
      var w = el("p", "rt-word" + (i === 2 ? " is-paid" : ""), t);
      w.style.top = N[i][1] + "px";
      wrap.appendChild(w);
      return w;
    });

    return {
      go: function (i, prev, instant) {
        trace.style.strokeDashoffset = len - at[i];
        nodes.forEach(function (n, j) {
          n.classList.toggle("is-reached", j <= i && j < 2);
          n.classList.toggle("is-paid", j === 2 && i === 2);
        });
        words.forEach(function (w, j) {
          w.classList.toggle("is-current", j === i);
          w.classList.toggle("is-out", j === prev && j !== i);
        });
        /* The one allowed route-end pulse: once, as Paid lands. */
        if (i === 2 && !instant && pulse.animate) {
          pulse.animate(
            [
              { opacity: 0.9, transform: "scale(1)" },
              { opacity: 0, transform: "scale(3.2)" }
            ],
            { duration: 1500, delay: 900, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" }
          );
        }
      },
      fit: function () {
        var probe = words[1];
        fitWord(probe, "--rt-size", 44, SW - 96 - 20);
      }
    };
  }

  var builders = { statement: statement, ledger: ledger, route: route };
  var uiName = hero.getAttribute("data-ui");
  if (!builders[uiName]) uiName = "statement";
  var ui = frame(builders[uiName]);
  screen.appendChild(ui.el);

  /* ---------- Loop ---------- */

  var idx = 0, timer = 0, inView = true, started = false, resetting = false, turnT = 0;

  /* One moving thing: the drift holds while the screen changes (hero.css .is-turning). */
  function turning(ms) {
    clearTimeout(turnT);
    hero.classList.add("is-turning");
    turnT = setTimeout(function () { hero.classList.remove("is-turning"); }, ms);
  }

  function show(i, prev, instant) {
    if (instant) ui.el.classList.add("is-instant");
    else turning(i === 2 ? 2400 : 1300); /* longest transition; Paid includes the route pulse */
    ui.go(i, prev, instant);
    if (instant) {
      void ui.el.offsetWidth; /* commit the jump before transitions return */
      ui.el.classList.remove("is-instant");
    }
  }

  function canRun() {
    return started && inView && !document.hidden && !still.matches;
  }

  function schedule() {
    clearTimeout(timer);
    if (!canRun() || resetting) return;
    timer = setTimeout(step, T.move + (idx === 2 ? T.holdPaid : T.hold));
  }

  function step() {
    if (!canRun()) return;
    if (idx < 2) {
      show(idx + 1, idx);
      idx += 1;
      schedule();
      return;
    }
    /* Quiet reset: the screen dims, returns to Submitted, and comes back up. */
    resetting = true;
    turning(T.fadeOut + T.fadeIn + 100);
    fade(ui.el, 1, 0, T.fadeOut, function () {
      show(0, -1, true);
      idx = 0;
      fade(ui.el, 0, 1, T.fadeIn, function () {
        resetting = false;
        schedule();
      });
    });
  }

  function fade(node, from, to, ms, done) {
    if (!node.animate) { node.style.opacity = to; done(); return; }
    var a = node.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" });
    a.onfinish = function () {
      node.style.opacity = to;
      a.cancel();
      done();
    };
  }

  function rest() {
    /* Reduced motion: no loop; the claim simply reads as paid. */
    clearTimeout(timer);
    show(2, -1, true);
    idx = 2;
  }

  /* ---------- Start ---------- */

  function fitScreen() {
    ui.fit();
  }

  /* The loop is timed from the screen waking (the hero-wake animation actually
     starting), not from load or resize, so every viewport runs in the same phase. */
  function wake() {
    if (started || still.matches) return;
    started = true;
    schedule();
  }

  ui.el.addEventListener("animationstart", function (e) {
    if (e.target === ui.el && e.animationName === "hero-wake") wake();
  });

  function begin() {
    if (hero.classList.contains("is-live")) return;
    hero.classList.add("is-live");
    if (still.matches) { rest(); return; }
    setTimeout(wake, T.wake + 400); /* fallback if animation events never fire */
  }

  hero.classList.add("is-mapped");
  show(0, -1, true);
  layout(true);
  fitScreen();

  var fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  var imgReady = photo.decode
    ? photo.decode().catch(function () {})
    : new Promise(function (r) { if (photo.complete) r(); else photo.addEventListener("load", r); });
  var cap = new Promise(function (r) { setTimeout(r, 1400); });

  Promise.race([Promise.all([fontsReady, imgReady]), cap]).then(function () {
    layout(true);
    fitScreen();
    requestAnimationFrame(begin);
  });
  fontsReady.then(function () { layout(true); fitScreen(); });

  var raf = 0;
  window.addEventListener("resize", function () {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function () { layout(false); });
  });
  if (tall.addEventListener) tall.addEventListener("change", function () { layout(true); });
  photo.addEventListener("load", function () { layout(true); });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (e) {
      inView = e[0].isIntersecting;
      schedule();
    }).observe(hero);
  }
  document.addEventListener("visibilitychange", schedule);
  if (still.addEventListener) {
    still.addEventListener("change", function () {
      if (still.matches) rest();
      else if (!started && hero.classList.contains("is-live")) wake();
      else schedule();
    });
  }
})();
