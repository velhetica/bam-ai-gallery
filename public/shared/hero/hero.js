/* Bam AI shared hero. Vanilla, no libraries, no build step.
   - Scales the photo stage to cover the hero (never past cover), anchored so the phone is always whole
     (desktop: right-centre; mobile/portrait: bottom-centre).
   - Maps a 320 x 800 logical screen onto the photo's glass with a matrix3d homography.
   - Builds one of the screen interfaces from <section class="hero" data-ui="...">:
     statement | ledger | route run the Submitted / Authorized / Paid loop;
     booth reproduces the approved tradeshow app screen and runs its own build loop.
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

  /* 4. Booth: the approved tradeshow app screen (Figma 369:63), reproduced on a
     fixed 393 x 852 pt artboard and scaled uniformly into the glass. Coordinates
     below are reference positions in pt (measured from the 3x export).
     r4: a page building, not a mask revealing. Every word is on the page from
     frame one, greyed; the money block is absent (zero height: everything below
     it sits pulled up by D). Each Activity row lights, runs a thin in-progress
     bar, and lands its check. Then the status flips to Complete, the page
     pushes down to open the money block, and the figure counts up. */
  var BOOTH_K = (SW - 2 * BLEED) / 393; /* the glass inside the bled screen box */

  function booth() {
    var wrap = el("div", "screen-ui ph-booth");
    wrap.setAttribute("data-in", "");
    var board = el("div", "bo-board");
    board.style.transform = "translate3d(" + BLEED + "px," + BLEED + "px,0) scale(" + BOOTH_K.toFixed(5) + ")";
    wrap.appendChild(board);

    var texts = [];

    function text(parent, cls, words, x, b, right) {
      var p = el("p", "bo-t " + cls, words);
      var probe = el("span", "bo-probe");
      probe.setAttribute("aria-hidden", "true");
      p.appendChild(probe);
      if (right) p.style.right = x + "px"; else p.style.left = x + "px";
      p._b = b;
      p._probe = probe;
      texts.push(p);
      parent.appendChild(p);
      return p;
    }

    /* A word that starts greyed and lights in place (colour/opacity only). */
    function grey(n, extra) {
      n.classList.add("bo-g");
      if (extra) n.classList.add(extra);
      return n;
    }

    function rule(parent, y, x, w, cls) {
      var r = el("div", "bo-rule" + (cls ? " " + cls : ""));
      r.style.top = y + "px";
      if (x != null) { r.style.left = x + "px"; r.style.width = w + "px"; }
      parent.appendChild(r);
      return r;
    }

    function svgLayer(parent) {
      var s = svg("svg", { "class": "bo-svg", viewBox: "0 0 393 852", width: "393", height: "852", "aria-hidden": "true" });
      parent.appendChild(s);
      return s;
    }

    /* ---- Chrome: present throughout ---- */
    var chrome = el("div", "bo-layer bo-chrome");
    board.appendChild(chrome);
    text(chrome, "bo-time", "9:41", 41, 34);
    chrome.appendChild(el("div", "bo-island"));
    var cs = svgLayer(chrome);
    /* Signal: four bars, bottom-aligned. */
    [4, 6.3, 8.6, 11].forEach(function (h, i) {
      cs.appendChild(svg("rect", { "class": "bo-glyph", x: 286.5 + i * 4.6, y: 34.5 - h, width: 3, height: h, rx: 0.8 }));
    });
    /* Wi-Fi: three 90-degree sectors around one point. */
    function sector(cx, cy, r0, r1) {
      var a0 = -0.75 * Math.PI, a1 = -0.25 * Math.PI;
      function p(r, a) { return (cx + r * Math.cos(a)).toFixed(2) + " " + (cy + r * Math.sin(a)).toFixed(2); }
      var arc = "A" + r1 + " " + r1 + " 0 0 1 " + p(r1, a1);
      if (!r0) return "M" + cx + " " + cy + "L" + p(r1, a0) + arc + "Z";
      return "M" + p(r1, a0) + arc + "L" + p(r0, a1) + "A" + r0 + " " + r0 + " 0 0 0 " + p(r0, a0) + "Z";
    }
    [[0, 3.4], [5, 7.8], [9.4, 12]].forEach(function (r) {
      cs.appendChild(svg("path", { "class": "bo-glyph", d: sector(322.5, 35, r[0], r[1]) }));
    });
    /* Battery: outline, full charge, nub. */
    cs.appendChild(svg("rect", { "class": "bo-batt", x: 339.5, y: 23.3, width: 22.5, height: 11, rx: 3.4 }));
    cs.appendChild(svg("rect", { "class": "bo-glyph", x: 341.5, y: 25.3, width: 18.5, height: 7, rx: 1.8 }));
    cs.appendChild(svg("rect", { "class": "bo-glyph bo-nub", x: 363, y: 27.3, width: 1.6, height: 3.6, rx: 0.8 }));
    /* Nav: back chevron, ellipsis. */
    cs.appendChild(svg("path", { "class": "bo-stroke", d: "M25.8 67.9 L17 75.8 L25.8 83.7" }));
    [356.8, 362.6, 368.4].forEach(function (x) {
      cs.appendChild(svg("circle", { "class": "bo-glyph", cx: x, cy: 76.7, r: 1.95 }));
    });
    /* (The reference's "BAM AI" wordmark slot, y103-116, stays empty: one wordmark per frame.) */

    /* ---- Content ---- */
    var content = el("div", "bo-layer bo-content");
    board.appendChild(content);

    /* Working layout: the first hairline sits under "Claim details" with the
       gap it has under "Payment received" in the reference (ink bottom y312 to
       hairline y340.8). D is the money block's height. */
    var HAIR = 340.8;
    var D = HAIR - (155.5 + (HAIR - 312));
    wrap.style.setProperty("--bo-d", D.toFixed(2) + "px");

    /* "Claim details" never moves. */
    var details = grey(text(content, "bo-muted", "Claim details", 20.5, 155.5));

    /* Money block: at its reference place, opacity 0 until the push opens it.
       Each item sits in its own layer whose opacity follows the lower layer
       (see clearance), so nothing is ever drawn under a moving line. */
    var money = el("div", "bo-layer bo-money");
    content.appendChild(money);
    function slot(bottom) {
      var s = el("div", "bo-layer");
      s._bottom = bottom; /* ink bottom, pt */
      money.appendChild(s);
      return s;
    }
    var mPaid = slot(204);
    var dot = grey(el("span", "bo-dot"));
    mPaid.appendChild(dot);
    var paid = grey(text(mPaid, "", "Paid", 44.5, 203)); /* ink starts at x44.5 (see fitPaid) */
    var mAmt = slot(292);
    var amount = grey(text(mAmt, "bo-amount", "", 24, 281), "bo-slow");
    var fig = el("span", "bo-fig");
    amount.insertBefore(fig, amount._probe);
    var mRec = slot(313);
    var received = grey(text(mRec, "bo-muted", "Payment received", 21.5, 309));
    var slots = [mPaid, mAmt, mRec];

    /* Lower layer: everything below the money block. Working: translateY(-D). */
    var lower = el("div", "bo-layer bo-lower");
    content.appendChild(lower);
    rule(lower, HAIR, 19.5, 352.3);
    var statusKey = grey(text(lower, "bo-muted", "Claim status", 21.5, 373.3));
    var wip = grey(text(lower, "bo-wip", "In progress", 25.5, 373.3, true), "bo-fast");
    var complete = text(lower, "bo-swap", "Complete", 25.5, 373.3, true);
    var payKey = grey(text(lower, "bo-muted", "Payment", 21.5, 407.5)); /* lights with Claim status */
    var posted = grey(text(lower, "", "Posted", 25.5, 407.5, true), "bo-fast");
    rule(lower, 435, 19.5, 352.3);
    var activity = grey(text(lower, "bo-h", "Activity", 21.5, 476));

    var CARD = { y: 498, h: 280 };
    var card = el("div", "bo-card");
    lower.appendChild(card);
    var ROWS = [
      { t: "Eligibility verified", b: 533.5, cy: 528.6, end: 561.7 },
      { t: "Prior authorization approved", b: 601.5, cy: 596, end: 630.6 },
      { t: "Claim submitted", s: "Scrubbed and submitted.", b: 662.5, sb: 682, cy: 665.5, end: 702.4 },
      { t: "Appeal recovered", s: "Denial caught. Appeal filed.", b: 737, sb: 756, cy: 739.8, end: CARD.y + CARD.h }
    ];
    ROWS.slice(0, 3).forEach(function (r) { rule(card, r.end - CARD.y, null, null, "bo-inner"); });

    var ks = svgLayer(lower);
    var rows = ROWS.map(function (r) {
      var words = [grey(text(lower, "bo-row", r.t, 30, r.b), "bo-step")];
      if (r.s) words.push(grey(text(lower, "bo-muted bo-sub", r.s, 30, r.sb), "bo-step"));
      var cx = 349.5, cy = r.cy;
      var empty = svg("circle", { "class": "bo-slot", cx: cx, cy: cy, r: 9 });
      var ring = svg("circle", {
        "class": "bo-ring", cx: cx, cy: cy, r: 9, pathLength: 100,
        transform: "rotate(-90 " + cx + " " + cy + ")"
      });
      var tick = svg("path", {
        "class": "bo-tick", pathLength: 100,
        d: "M" + (cx - 4.6) + " " + (cy + 0.2) + " L" + (cx - 1.3) + " " + (cy + 3.6) + " L" + (cx + 4.9) + " " + (cy - 3.8)
      });
      ks.appendChild(empty);
      ks.appendChild(ring);
      ks.appendChild(tick);
      /* In-progress bar: 1px, square ends, ~44pt, centred on the check's centre,
         drawn over a faint static track of the same size. */
      var track = el("div", "bo-track");
      track.style.left = (cx - 22).toFixed(2) + "px";
      track.style.top = cy + "px";
      lower.appendChild(track);
      var bar = el("div", "bo-bar");
      bar.style.left = (cx - 22).toFixed(2) + "px";
      bar.style.top = cy + "px";
      lower.appendChild(bar);
      return { words: words, empty: empty, ring: ring, tick: tick, bar: bar, track: track };
    });

    /* Home indicator: outside the artboard, anchored to the glass bottom. */
    var home = el("div", "bo-home");
    home.style.width = (139 * BOOTH_K).toFixed(2) + "px";
    home.style.height = (5 * BOOTH_K).toFixed(2) + "px";
    home.style.marginLeft = (-139 * BOOTH_K / 2).toFixed(2) + "px";
    home.style.bottom = (17 * BOOTH_K + BLEED).toFixed(2) + "px";
    wrap.appendChild(home);

    /* ---- States ---- */
    /* The finished screen, as [node, class] pairs; the working state has none of them. */
    var FINISHED = [
      [details, "is-lit"], [statusKey, "is-lit"], [wip, "is-lit"], [wip, "is-gone"], [complete, "is-on"],
      [payKey, "is-lit"], [posted, "is-lit"], [activity, "is-lit"],
      [money, "is-on"], [lower, "is-on"],
      [dot, "is-lit"], [paid, "is-lit"], [amount, "is-lit"], [received, "is-lit"]
    ];
    rows.forEach(function (r) {
      r.words.forEach(function (w) { FINISHED.push([w, "is-lit"]); });
      FINISHED.push([r.empty, "is-off"], [r.bar, "is-run"], [r.bar, "is-done"], [r.track, "is-run"], [r.track, "is-done"], [r.ring, "is-on"], [r.tick, "is-on"]);
    });

    function add(n, c) { n.classList.add(c); }
    function lit(list) { list.forEach(function (n) { add(n, "is-lit"); }); }
    function setAll(on) {
      FINISHED.forEach(function (p) { p[0].classList.toggle(p[1], on); });
    }

    /* Clearance: a money item is visible only once the first hairline of the
       lower layer has passed below its ink, so text never overlaps text. */
    function lowerY() {
      var t = getComputedStyle(lower).transform;
      if (!t || t === "none") return 0;
      var m = t.match(/matrix(3d)?\(([^)]+)\)/);
      if (!m) return 0;
      var v = m[2].split(",");
      return parseFloat(m[1] ? v[13] : v[5]) || 0;
    }
    function clearance() {
      var y = HAIR + lowerY();
      slots.forEach(function (s) {
        var c = Math.max(0, Math.min(1, (y - s._bottom - 6) / 16));
        s.style.opacity = c === 1 ? "" : c.toFixed(3);
      });
    }
    var pumpRaf = 0;
    function pump(ms) {
      cancelAnimationFrame(pumpRaf);
      var end = performance.now() + ms;
      (function frame() {
        clearance();
        if (performance.now() < end) pumpRaf = requestAnimationFrame(frame);
      })();
    }

    /* ---- The figure: one plain text run, Canela's natural spacing ----
       The left edge is fixed at x24; the width changes with the value. */
    var shown = -1;

    function setAmount(n) {
      if (n === shown) return;
      shown = n;
      fig.textContent = "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }

    var countRaf = 0;
    function count(ms) {
      cancelAnimationFrame(countRaf);
      var t0 = performance.now();
      (function frame() {
        var p = Math.min(1, (performance.now() - t0) / ms);
        var e = 1 - Math.pow(1 - p, 3);
        setAmount(Math.round(14500 * e));
        if (p < 1) countRaf = requestAnimationFrame(frame);
      })();
    }

    /* ---- Fit: exact baselines, and the amount matched to the reference ---- */
    function fitAmount() {
      var ctx = document.createElement("canvas").getContext("2d");
      if (!ctx || !ctx.measureText) return;
      var fam = getComputedStyle(amount).fontFamily;
      /* Canvas would silently measure a fallback face before Canela loads. */
      if (document.fonts && document.fonts.check && !document.fonts.check("300 100px " + fam)) return;
      ctx.font = "300 100px " + fam;
      /* Digit cap height from the flat-topped figures only: no $ overshoot, no
         round-figure overshoot, no comma. Canvas cannot apply lining-nums, so if
         it returns short (old-style) figures, fall back to the cap height. */
      var h = ctx.measureText("14").actualBoundingBoxAscent;
      var cap = ctx.measureText("H").actualBoundingBoxAscent;
      var lining = !(cap && h < 0.85 * cap);
      if (!lining) h = cap;
      if (!h || !isFinite(h)) return;
      var size = 100 * 55 / h; /* digits 55pt tall (y226-281) */
      ctx.font = "300 " + size.toFixed(2) + "px " + fam;
      if ("fontKerning" in ctx) ctx.fontKerning = "normal";
      amount.style.fontSize = size.toFixed(2) + "px";

      /* Left edge: the $'s ink starts at x24 (pt == px on the artboard). */
      var mD = ctx.measureText("$");
      if (!isFinite(mD.actualBoundingBoxLeft)) return;
      amount.style.left = (24 + mD.actualBoundingBoxLeft).toFixed(2) + "px";

      /* Set solid: letter-spacing 0, unless the two 0s of "$14,500" would
         touch. Ink gap = second 0's ink left - first 0's ink right, with the
         second 0's origin taken from the kerned "00" advance. */
      var m0 = ctx.measureText("0"), m00 = ctx.measureText("00");
      var gap = (m00.width - m0.width) - m0.actualBoundingBoxLeft - m0.actualBoundingBoxRight;
      var ls = 0;
      if (isFinite(gap) && gap <= 0) {
        /* Smallest positive tracking that opens one rendered px, capped at 0.01em. */
        var r = board.getBoundingClientRect();
        var hair = r.width > 0 ? 393 / r.width : 0.5; /* one CSS px, in pt */
        ls = Math.min(0.01 * size, -gap + hair);
      }
      amount.style.letterSpacing = ls > 0 ? ls.toFixed(3) + "px" : "0";
    }

    /* "Paid": place the P's ink (not its side bearing) at x44.5. */
    function fitPaid() {
      var ctx = document.createElement("canvas").getContext("2d");
      if (!ctx || !ctx.measureText) return;
      var cs = getComputedStyle(paid);
      ctx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
      var l = ctx.measureText("P").actualBoundingBoxLeft;
      if (!isFinite(l)) return;
      paid.style.left = (44.5 + l).toFixed(2) + "px";
    }

    function fit() {
      fitAmount();
      fitPaid();
      texts.forEach(function (p) {
        var off = p._probe.offsetTop;
        if (off > 0) p.style.top = (p._b - off).toFixed(2) + "px";
      });
    }

    /* ---- Timeline (ms). One thing moves at a time. ---- */
    /* r5: every duration is half of r4 (one loop ~11s). */
    var LEAD = 350;                     /* after the screen wakes */
    var WAKE = 600;                     /* frame one holds as a static page; then headings, both status keys + "In progress" light (300) */
    var R0 = WAKE + 300 + 175;
    var STEP = 250 + 350 + 225;         /* text 250, bar 350, resolve 225 (ring 225; tick 125 from +100) */
    var ROW = STEP + 150;               /* pause 150: ~1.0s a row */
    var FLIP = R0 + 3 * ROW + STEP + 250;
    var PUSH = FLIP + 200 + 200;        /* flip 200, pause 200 */
    var COUNT = PUSH + 400;             /* push 400 */
    var LIGHT = COUNT + 750;            /* count 750 */
    var RECV = LIGHT + 300;
    var BUILT = RECV + 300;
    var HOLD = 3000, RESET = 700, REST = 400;

    var timers = [], running = false, played = false;

    function at(ms, fn) { timers.push(setTimeout(fn, ms)); }
    function clear() {
      timers.forEach(clearTimeout);
      timers = [];
      cancelAnimationFrame(countRaf);
      cancelAnimationFrame(pumpRaf);
    }

    function instant(fn) {
      wrap.classList.add("is-instant");
      fn();
      void wrap.offsetWidth;
      clearance();
      wrap.classList.remove("is-instant");
    }

    /* Working state, at once (before the screen wakes, and between loops). */
    function arm() {
      instant(function () {
        wrap.classList.add("is-armed");
        wrap.classList.remove("is-resetting");
        setAll(false);
        setAmount(0);
      });
    }

    /* Finished state, at once (paused, hidden, reduced motion). */
    function finish() {
      clear();
      running = false;
      played = true;
      instant(function () {
        wrap.classList.remove("is-resetting");
        setAll(true);
        setAmount(14500);
      });
    }

    /* Gentle reset: one 0.7s crossfade back to the working state; the lower
       layer returns by transform in the same beat. */
    function reset() {
      clear();
      running = true;
      turning(RESET + 200);
      wrap.classList.add("is-armed", "is-resetting");
      setAll(false);
      pump(RESET + 100);
      at(RESET + 50, function () {
        wrap.classList.remove("is-resetting");
        setAmount(0);
      });
      at(RESET + REST, cycle);
    }

    function cycle() {
      clear();
      running = true;
      played = true;
      arm();
      turning(BUILT + 200);
      at(WAKE, function () { lit([details, statusKey, payKey, wip, activity]); });
      rows.forEach(function (r, i) {
        var s = R0 + i * ROW;
        at(s, function () { lit(r.words); });
        at(s + 250, function () { add(r.empty, "is-off"); add(r.track, "is-run"); add(r.bar, "is-run"); });
        at(s + 600, function () { add(r.bar, "is-done"); add(r.track, "is-done"); add(r.ring, "is-on"); });
        at(s + 700, function () { add(r.tick, "is-on"); });
      });
      at(FLIP, function () {
        add(wip, "is-gone");
        add(complete, "is-on");
        lit([posted]);
      });
      at(PUSH, function () {
        add(money, "is-on");
        add(lower, "is-on");
        pump(450);
      });
      at(COUNT, function () { lit([amount]); count(750); });
      at(LIGHT, function () { lit([dot, paid]); });
      at(RECV, function () { lit([received]); });
      at(BUILT + HOLD, reset);
    }

    return {
      el: wrap,
      fit: fit,
      arm: arm,
      finish: finish,
      /* can: the loop may run now. Pausing lands the finished screen. */
      timeline: function (can) {
        if (!can) { if (running) finish(); return; }
        if (running) return;
        running = true;
        if (!played) at(LEAD, cycle);
        else at(HOLD, reset);
      }
    };
  }

  var builders = { statement: statement, ledger: ledger, route: route, booth: booth };
  var uiName = hero.getAttribute("data-ui");
  if (!builders[uiName]) uiName = "statement";
  var ui = uiName === "booth" ? booth() : frame(builders[uiName]);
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
    if (ui.timeline) { ui.timeline(canRun()); return; }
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
    if (ui.finish) { ui.finish(); return; }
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
  if (!ui.timeline) show(0, -1, true);
  else if (!still.matches) ui.arm(); /* chrome only until the screen wakes; finished screen otherwise */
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
