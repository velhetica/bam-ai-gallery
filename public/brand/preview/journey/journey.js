/* D2 Corridor. Native scroll, no scroll-jacking.
   Every chapter is a tall <section> holding one position:sticky stage. The chapter's scroll progress is cut into
   beats of clamp(180px, 26vh, 240px). Every element that moves carries data-b="a-b" (the beats it is on stage, inclusive)
   and optionally data-d (arrival delay, in beats). It fades in over the first 0.22 of beat a (rising at most 6px) and
   fades out over the last 0.22 of beat b, so in one seat the outgoing statement reaches opacity 0 exactly where the
   incoming one starts from 0. Plates crossfade (see FIX_IMAGERY below) and zoom 1.00 -> 1.03, linear, across their span,
   pivoting in the dark text side (desktop origin set in CSS; on phones 50% 0%). The Neko track translates linearly across data-track="from-to" beats.
   Consecutive chapters overlap by one viewport (negative margin), so a stage is stuck exactly while its beats play.
   Optional critically damped follow of scrollY (tau 0.28s, cannot overshoot); ?nosmooth=1 turns it off.
   The why-it-matters takeovers (.take, end of c02/c03/c04) use the same fades; their line (.t-why) fades without rising
   so it stays exactly centered, and the chapter index fades out while a takeover plate is on.
   Rooms (FIX_ACCUMULATE): lines are grouped in [data-room] wrappers. A line arrives on its own beat and then STAYS at
   opacity 1: every line of a room carries the room's last beat as its end, so the whole room (lines, its window, its own
   plate) leaves together in that beat's fade. Per room: n arrival beats + 4 hold beats + 1 exit beat. Lines stack in
   normal flow (no shared cell); a not-yet-arrived line is visibility:hidden, so it already holds its space.
   On a phone a window that a room's growing stack would reach leaves (fade out) just before that line arrives.
   window.__journey.rooms lists every room with its firstY, builtY, exitStartY, exitEndY, each line's fullY and its plate.
   Plates (FIX_IMAGERY): every plate room has its own plate (data-b = the room's first beat .. its exit beat). A room's
   lines and window leave at the end of its last hold beat, so its exit beat is text-free; inside it, from 0.1 to 0.8 of
   the beat, the outgoing plate fades out while the next room's plate fades in (a crossfade; to or from plain ground when
   the neighbour is a window room). The next room's first line only starts at the next beat. To crossfade across
   chapters, every stage after the first is stuck one beat early (margin -(vh + B), height + B), so the next chapter's
   first plate can fade in over the outgoing chapter's exit beat while both stages are stuck.
   FIX4 drawn lines (replaces the FIX3 hairline cue, its plate bands and floor): during every room hold (builtY ..
   exitStartY; not the final wordmark screen) 1px vertical rules (.rules i) draw UPWARD from the stage's bottom edge, linear
   in (damped) scroll, on grid columns chosen per room and size so that no rule is ever inside the x-range (+-12px) of any
   readable line of that room. While they draw, the whole plate figure translates up by T (one piece, linear, in step with the
   drawing) and holds there; the figure carries a constant oversize scale s = 1 + (T + 1) / vh about its top edge so no edge
   ever shows. The plate's zoom moved to an inner wrapper (.pz), so translate and zoom compose. Text never moves.
   Patterns per hold, cycling strike, pair, stagger over consecutive holds (the cycle runs across chapters, so each chapter
   starts on a shifted pattern and no two adjacent holds share one):
   strike: one rule to 65% of the viewport over 0..0.8 of the hold, holds; then the room cuts: text, window and rule out
   linear over the usual 0.22 beat, then the plate cut (outgoing out, next in) linear over 0.25 beat. No crossfade.
   pair: rule A to 55% over 0..0.4545 of the hold, rule B in the neighbouring column starts when A passes 25% (0.2045) and
   reaches 55% at 0.6545; then both are erased from the bottom up (A 0.68..0.92, B 0.72..0.96). The plate travels while they
   draw and stays still during the erase.
   stagger: three rules in three neighbouring columns start at 0, 0.2, 0.4 of the hold and draw (0.4 of the hold each) to 40,
   55, 70%; from 0.8 to 0.97 they slide together by one column (toward the next safe column) and fade out.
   FIX3 (2) takeovers: why-black (a beat on ground), why-in (the plate fades in over one full beat, smoothstep), why-fs
   (the line fades in as the plate settles, no rise), why-hold-1..7, why-exit (text-free crossfade). The takeover plate
   zooms 1.00 -> 1.08, linear, from the start of its fade-in to the end of the hold, pivot 50% 50%.
   FIX3 (3) c07: the official wordmark alone on fl02-e. Its plate crossfades in over the close's exit beat (and zooms 1.00
   -> 1.04 to the end of the page), the mark fades in after it, both stay. The masthead, progress line and index fade out
   with that plate and come back if the reader scrolls up. data-chrome="none" keeps the counter at "0x / 06".
   Reduced motion or no script: html.js is never set and the page is a plain document flow. */
(function () {
  'use strict';
  var root = document.documentElement;
  var q = new URLSearchParams(location.search);
  var rmq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var motion = !rmq.matches;
  var noSmooth = q.has('nosmooth') && q.get('nosmooth') !== '0';
  var smooth = motion && !noSmooth;
  var TAU = 0.28, F = 0.22, ZOOM = 0.03, RISE = 6, XA = 0.1, XB = 0.8;   // plate crossfade: XA..XB of the exit beat
  var ZTAKE = 0.08, ZLOGO = 0.04, FL = 0.55;   // FIX3
  var XCUT = 0.25, MARGIN = 12, AIR = 40;   // FIX4: strike cut length (beats); rule clearance from any readable line (px)
  var PATTERNS = ['strike', 'pair', 'stagger'];
  var TRAVEL = { strike: 0.07, pair: 0.06, stagger: 0.06 };   // plate travel per pattern, in viewport heights
  // Per-room travel limits (vh; d = desktop, m = phone) from the still-zone gate: these plates have texture behind their
  // text, so at 6 to 7vh the pixels behind fully opaque text change by more than 8/255 over 24px of scroll. They run at the
  // 3vh floor the brief allows; the gate reports what they still measure there.
  var TRAVEL_ROOM = {
    'c01-p1': { d: 0.03, m: 1 }, 'c01-p2': { d: 0.03, m: 1 }, 'c01-p3': { d: 0.03, m: 1 }, 'c01-synthesis': { d: 0.03, m: 1 },
    'c02-brands': { d: 0.03, m: 1 }, 'c02-intuitive': { d: 0.03, m: 1 }, 'c03-refs': { d: 0.03, m: 1 }, 'c04-palantir': { d: 0.03, m: 1 },
    'c05-voice': { d: 0.03, m: 1 }, 'c06-close': { d: 0.03, m: 1 }, 'c03-why': 0.03, 'c04-why': 0.03
  };

  var chs = [].slice.call(document.querySelectorAll('.ch'));
  var countEl = document.querySelector('.count');
  var nameEl = document.querySelector('.mb-ch');
  var progEl = document.querySelector('.prog i');
  var idxLinks = [].slice.call(document.querySelectorAll('.idx a'));
  var idxEl = document.querySelector('.idx'), idxO = -1;
  var LAST = chs.length - 1;
  var mastEl = document.querySelector('.mast');
  var ruleEls = [].slice.call(document.querySelectorAll('.rules i')).map(function (el) { return { el: el, o: -1, tf: '', vis: null }; });
  var mastIn = document.querySelector('.mast-inner');
  var LASTC = LAST; while (LASTC > 0 && chs[LASTC].hasAttribute('data-chrome')) LASTC--;   // the counter's denominator: chapters with chrome

  function sm(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function cl(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function wrapPz(fig) {   // FIX4: the plate's zoom layer; the figure itself carries the travel and oversize
    var pz = fig.querySelector(':scope > .pz');
    if (pz) return pz;
    pz = document.createElement('div'); pz.className = 'pz';
    while (fig.firstChild) pz.appendChild(fig.firstChild);
    fig.appendChild(pz); return pz;
  }

  var model = chs.map(function (sec, ci) {
    var n = +sec.getAttribute('data-beats');
    var els = [].slice.call(sec.querySelectorAll('[data-b]')).map(function (el) {
      var r = el.getAttribute('data-b').split('-');
      var a = +r[0], b = r.length > 1 ? +r[1] : a;
      var kind = el.classList.contains('plate') ? 'plate' : el.classList.contains('win-wrap') ? 'win' : el.classList.contains('pair') ? 'pop' : (el.classList.contains('t-why') || el.classList.contains('logo-mark')) ? 'fade' : 'text';
      return { el: el, a: a, b: b, d: +(el.getAttribute('data-d') || 0), kind: kind, fl: kind === 'fade' ? FL : F,
        stat: el.hasAttribute('data-static'), take: el.classList.contains('p-take'), logo: el.classList.contains('p-logo'), hold: ci === LAST && b === n - 1, o: -1, tf: null, vis: null,
        pz: kind === 'plate' ? wrapPz(el) : null, ztf: null, T: 0, sc: 1, oy: 0, hd: null,
        proom: el.getAttribute('data-plate-room'), pfile: kind === 'plate' ? (el.querySelector('img').getAttribute('src').split('/').pop().replace(/\.\w+$/, '')) : null };
    });
    var tracks = [].slice.call(sec.querySelectorAll('[data-track]')).map(function (el) {
      var r = el.getAttribute('data-track').split('-');
      return { el: el, a: +r[0], b: +r[1], n: el.children.length, tf: null };
    });
    var rooms = [].slice.call(sec.querySelectorAll('[data-room]')).map(function (rm) {
      var name = rm.getAttribute('data-room');
      var lines = els.filter(function (e) { return e.kind !== 'plate' && e.kind !== 'win' && rm.contains(e.el); });
      lines.forEach(function (e) { e.room = name; });
      var win = els.filter(function (e) { return e.kind === 'win' && e.el.getAttribute('data-win-room') === name; })[0] || null;
      var pl = els.filter(function (e) { return e.kind === 'plate' && e.proom === name; })[0];
      var type = rm.getAttribute('data-roomtype') || '';
      if (pl && pl.take) pl.zEnd = Math.max.apply(null, lines.map(function (e) { return e.b; })) + 1 - F;   // zoom ends with the hold
      return { el: rm, name: name, id: sec.id + '-' + name, end: type === 'end' || type === 'logo', take: type === 'take', lines: lines, win: win, plate: pl ? pl.pfile : null, plateEl: pl ? pl.el : null, pe: pl || null };
    });
    return { sec: sec, id: sec.id, n: n, els: els, tracks: tracks, rooms: rooms, idx: +sec.getAttribute('data-idx'), nochrome: sec.hasAttribute('data-chrome'),
      labels: sec.getAttribute('data-labels').split(','), s: 0, on: null };
  });

  // FIX4: one pattern per hold, in page order, cycling strike, pair, stagger across chapters (no two adjacent holds share one).
  // A plate's fade-in is a cut when the hold before it (whose exit beat it fades in over) is a strike.
  (function () {
    var k = 0, prev = null;
    model.forEach(function (c) {
      c.rooms.forEach(function (r) {
        if (r.end) { r.pattern = null; if (r.pe) r.pe.cutIn = prev === 'strike'; return; }
        r.pattern = PATTERNS[k++ % PATTERNS.length];
        if (r.pe) { r.pe.cutIn = prev === 'strike'; r.pe.cutOut = r.pattern === 'strike'; r.pe.room = r; }
        r.lines.forEach(function (e) { e.cut = r.pattern === 'strike'; });
        if (r.win) r.win.cut = r.pattern === 'strike';
        prev = r.pattern;
      });
    });
  }());

  var vh = 0, B = 200, total = 0, cur = 0, target = 0, running = false, prev = 0, lastW = 0, curCh = -1;
  var holds = [], mastO = -1, progEnd = 0, ruleHold = null;
  var api = window.__journey = { total: 0, chapters: [], beats: [], rooms: [], paint: function (y) { cur = target = y; paint(y); } };

  // Phone (window under the type): if the room's fully built stack would reach its window, the window first shrinks to a
  // shorter strip (same width, cover crop, bottom edge unchanged); if even a 96px strip does not fit, the window leaves
  // (its fade-out ends) as the first line that would reach it starts to arrive. Text never moves or fades to make room.
  var STRIP = 96, CLEAR = 20;
  function fitWindows() {
    model.forEach(function (c) {
      c.rooms.forEach(function (r) {
        var w = r.win; if (!w) return;
        var box = w.el.querySelector('.win');
        box.style.aspectRatio = '';
        w.bx = w.b; w.off = false;
        if (!motion || window.innerWidth >= 760) return;
        var saved = r.lines.map(function (e) { var t = e.el.style.transform; e.el.style.transform = 'none'; return t; });
        var wt = w.el.style.transform; w.el.style.transform = 'none';
        var bottoms = r.lines.map(function (e) { return e.el.getBoundingClientRect().bottom; });
        var stack = Math.max.apply(null, bottoms);
        var br = box.getBoundingClientRect();
        if (stack + CLEAR > br.top) {
          var avail = br.bottom - stack - CLEAR;
          if (avail >= STRIP) box.style.aspectRatio = (br.width / avail).toFixed(4);
          else {
            for (var i = 0; i < r.lines.length; i++) if (bottoms[i] + CLEAR > br.top) {
              if (r.lines[i].a - 1 < w.a) w.off = true; else w.bx = r.lines[i].a - 1;
              break;
            }
          }
        }
        r.lines.forEach(function (e, i) { e.el.style.transform = saved[i]; });
        w.el.style.transform = wt; w.tf = null;
      });
      // Phone: a chapter plate sits below the type band; if the built stack of any room it spans reaches the picture,
      // the picture moves down (same size, so its own dark top edge stays the seam and the bottom is cropped).
      c.els.forEach(function (p) {
        if (p.kind !== 'plate' || p.take || p.logo) return;
        var pic = p.el.querySelector('picture'); if (!pic) return;
        pic.style.top = ''; pic.style.height = ''; pic.style.bottom = '';
        if (!motion || window.innerWidth >= 760) return;
        var lines = [];
        c.rooms.forEach(function (r) { r.lines.forEach(function (e) { if (e.a >= p.a && e.a <= p.b) lines.push(e); }); });
        if (!lines.length) return;
        var pt = p.el.style.transform; p.el.style.transform = 'none'; p.pz.style.transform = 'none'; p.ztf = null;
        var saved = lines.map(function (e) { var t = e.el.style.transform; e.el.style.transform = 'none'; return t; });
        var stack = Math.max.apply(null, lines.map(function (e) { return e.el.getBoundingClientRect().bottom; }));
        var pr = pic.getBoundingClientRect(), sr = p.el.getBoundingClientRect();
        var rise = Math.max(0, p.T - (pr.top - sr.top) * (p.sc - 1));   // FIX4: the picture's top edge rises this much at full travel
        if (stack + 24 + rise > pr.top) {
          pic.style.top = Math.round(stack + 24 + rise - sr.top) + 'px'; pic.style.height = Math.round(pr.height) + 'px'; pic.style.bottom = 'auto';
        }
        lines.forEach(function (e, i) { e.el.style.transform = saved[i]; });
        p.el.style.transform = pt; p.tf = null;
      });
    });
  }

  function roomsApi() {
    var out = [];
    if (!motion) return out;
    model.forEach(function (c) {
      c.rooms.forEach(function (r) {
        var Y = function (t) { return Math.round(c.s + t * B); };
        var first = Infinity, built = -Infinity, endB = -Infinity;
        var lines = r.lines.map(function (e) {
          var t0 = e.stat ? e.a : e.a + e.d, t1 = e.stat ? e.a : e.a + e.d + e.fl;
          first = Math.min(first, t0); built = Math.max(built, t1); endB = Math.max(endB, e.b);
          return { text: e.el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), fullY: Y(t1) };
        });
        out.push({ id: r.id, chapter: c.id, firstY: Y(first), builtY: Y(built),
          exitStartY: r.end ? null : Y(endB + 1 - F), exitEndY: r.end ? null : Y(endB + 1), plate: r.plateEl && getComputedStyle(r.plateEl).display !== 'none' ? r.plate : null, lines: lines,
          pattern: r.pattern, travel: r.pe && !r.end ? r.pe.T : 0 });   // plate null: a credited-window room, or a plate not shown at this size
      });
    });
    return out;
  }

  function scaleAt(e, t) {   // the plate's zoom at chapter time t
    if (e.take) return 1 + ZTAKE * cl((t - (e.a + 1)) / (e.zEnd - (e.a + 1)));
    if (e.logo) return 1 + ZLOGO * cl((t - (e.a - 1 + XA)) / (e.cn - (e.a - 1 + XA)));
    return 1 + ZOOM * cl((t - (e.a - 1 + XA)) / (e.b + XB - (e.a - 1 + XA)));
  }

  // FIX4 travel: T px per plate (by its room's pattern, capped per room), oversize s about the figure's top edge.
  function travelLayout() {
    model.forEach(function (c) {
      c.els.forEach(function (e) { if (e.kind === 'plate') { e.T = 0; e.sc = 1; e.tf = null; } });
      c.rooms.forEach(function (r) {
        var e = r.pe; if (!e || r.end || !motion) return;
        var f = TRAVEL[r.pattern], lim = TRAVEL_ROOM[r.id];
        if (lim != null) f = Math.min(f, typeof lim === 'number' ? lim : (window.innerWidth < 760 ? lim.m : lim.d));
        e.T = Math.round(f * vh); e.sc = 1 + (e.T + 1) / vh;
      });
    });
  }

  // FIX4 columns. Candidates: the 12-column grid between the datums (13 lines), its half columns (24), and the margins in
  // quarters of the datum (right and left, from the datum outward). A candidate is safe when it is at least MARGIN px clear
  // of the x-range of every readable line of the room at its built state (and of its window and credit, and of the chapter
  // index while the index shows). Each pattern takes a run of neighbouring safe positions on one track (strike 1, pair 2,
  // stagger 3 plus one for its slide), preferring the 12-grid, then the 24-grid, then the margins, and among runs the one
  // with the most air around it.
  function ruleLayout() {
    holds = [];
    if (!motion) return;
    var W = window.innerWidth, d = parseFloat(getComputedStyle(mastIn).paddingLeft) || 24;
    var span = W - 2 * d, g12 = [], g24 = [], mR = [], mL = [];
    for (var k = 0; k <= 12; k++) g12.push(d + k * span / 12);
    for (k = 0; k <= 24; k++) g24.push(d + k * span / 24);
    for (k = 4; k >= 1; k--) { mR.push(W - d * k / 4); mL.push(d * k / 4); }
    var tracks = [['g12', g12], ['g24', g24], ['mR', mR], ['mL', mL]];
    var idxOn = idxEl && getComputedStyle(idxEl).display !== 'none', idxX = [];
    if (idxOn) idxLinks.forEach(function (a) { var q = a.getBoundingClientRect(); if (q.width) idxX.push([q.left, q.right]); });
    var n = 0;
    model.forEach(function (c) {
      c.rooms.forEach(function (r) {
        var R = api.rooms[n++];
        if (!R || r.end || R.exitStartY == null) return;
        var obs = [], els = r.lines.slice(), saved = [];
        els.forEach(function (e) { saved.push(e.el.style.transform); e.el.style.transform = 'none'; });
        els.forEach(function (e) {
          var w = document.createTreeWalker(e.el, NodeFilter.SHOW_TEXT), t;
          while ((t = w.nextNode())) {
            if (!t.textContent.trim()) continue;
            var rg = document.createRange(); rg.selectNodeContents(t);
            [].slice.call(rg.getClientRects()).forEach(function (q) { if (q.width > 0) obs.push([q.left, q.right]); });
          }
        });
        els.forEach(function (e, i) { e.el.style.transform = saved[i]; });
        if (r.win && !r.win.off && r.win.bx === r.win.b) {
          var wt = r.win.el.style.transform; r.win.el.style.transform = 'none';
          var wr = r.win.el.getBoundingClientRect(); obs.push([wr.left, wr.right]);
          r.win.el.style.transform = wt;
        }
        if (!r.take) obs = obs.concat(idxX);
        var safe = function (x) {
          if (x < 3 || x > W - 3) return false;
          for (var i = 0; i < obs.length; i++) if (x > obs[i][0] - MARGIN && x < obs[i][1] + MARGIN) return false;
          return true;
        };
        var air = function (x) { var m = Infinity; obs.forEach(function (o) { m = Math.min(m, x < o[0] ? o[0] - x : x > o[1] ? x - o[1] : 0); }); return Math.min(m, x, W - x); };
        var want = r.pattern === 'strike' ? 1 : r.pattern === 'pair' ? 2 : 4;
        var pick = null;
        var runs = function (tr, need) {   // best run of `need` neighbouring safe positions on a track, by its air
          var best = null, bestAir = -1;
          for (var s0 = 0; s0 + need <= tr.length; s0++) {
            var ok = true, a = Infinity;
            for (var j = 0; j < need; j++) { if (!safe(tr[s0 + j])) { ok = false; break; } a = Math.min(a, air(tr[s0 + j])); }
            if (ok && a > bestAir) { bestAir = a; best = tr.slice(s0, s0 + need); }
          }
          return best ? { xs: best, air: bestAir } : null;
        };
        for (var need = want; need >= 1 && !pick; need--) {
          var top = null;   // first track (in preference order) with AIR px of air; otherwise the run with the most air
          for (var ti = 0; ti < tracks.length; ti++) {
            var q = runs(tracks[ti][1], need); if (!q) continue;
            q.track = tracks[ti][0];
            if (q.air >= AIR) { top = q; break; }
            if (!top || q.air - (q.track === 'mL' ? 8 : 0) > top.air) top = q;   // the left margin only when clearly better
          }
          pick = top;
        }
        if (!pick) {   // nothing is clear: the single safest position (reported by the gate)
          var all = g12.concat(g24, mR, mL), bx = all[0];
          all.forEach(function (x) { if (air(x) > air(bx)) bx = x; });
          pick = { track: 'fallback', xs: [bx] };
        }
        var xs = pick.xs.map(function (x) { return Math.round(x); }), slide = 0;
        if (r.pattern === 'stagger') { if (xs.length === 4) { slide = xs[1] - xs[0]; xs = xs.slice(0, 3); } }
        var h = { id: R.id, r: r, c: c, pattern: r.pattern, builtY: R.builtY, exitStartY: R.exitStartY, exitEndY: R.exitEndY,
          xs: xs, slide: slide, track: pick.track, pe: R.plate ? r.pe : null };
        if (h.pe) h.pe.hd = h;
        holds.push(h);
        R.cols = xs; R.track = pick.track; R.slide = slide; R.travelVh = h.pe ? +(h.pe.T / vh).toFixed(3) : 0;
      });
    });
  }

  // FIX4 per pattern: the drawn segments at hold progress p (0 at builtY, 1 at exitStartY); each segment is
  // [x, bottom, top] in fractions of the viewport height measured from the bottom edge, plus its opacity. drawEnd: where the
  // plate's travel ends (it is in step with the drawing).
  var DRAW = { strike: 0.8, pair: 0.6545, stagger: 0.8 };
  function segs(h, p, xo) {
    var out = [], L = function (u) { return cl(u); };
    if (h.pattern === 'strike') {
      out.push([h.xs[0], 0, 0.65 * L(p / 0.8), 1 - xo]);
    } else if (h.pattern === 'pair') {
      var A = [0, 0.4545, 0.68, 0.92], Bq = [0.2045, 0.6545, 0.72, 0.96];
      [A, Bq].forEach(function (q, i) {
        if (i >= h.xs.length) return;
        var top = 0.55 * L((p - q[0]) / (q[1] - q[0])), bot = 0.55 * L((p - q[2]) / (q[3] - q[2]));
        out.push([h.xs[i], bot, top, bot >= 0.5499 ? 0 : 1]);
      });
    } else {
      var u = L((p - 0.8) / 0.17);
      h.xs.forEach(function (x, i) {
        out.push([x + h.slide * u, 0, [0.4, 0.55, 0.7][i] * L((p - 0.2 * i) / 0.4), (1 - u) * (1 - xo)]);
      });
    }
    return out;
  }
  function rules(y) {
    var h = null;
    for (var i = 0; i < holds.length; i++) if (y >= holds[i].builtY && y < holds[i].exitEndY) { h = holds[i]; break; }
    var sg = [];
    if (h) {
      var p = cl((y - h.builtY) / (h.exitStartY - h.builtY));
      var xo = cl((y - h.exitStartY) / (h.exitEndY - h.exitStartY));   // the room's text exit (linear for the strike cut)
      if (h.pattern !== 'strike') xo = sm(xo);
      sg = segs(h, p, xo);
    }
    ruleHold = h;
    for (var k = 0; k < ruleEls.length; k++) {
      var R = ruleEls[k], g = sg[k], o = 0, tf = R.tf;
      if (g && g[2] - g[1] > 0.0005 && g[3] > 0.001) {
        o = Math.round(g[3] * 1000) / 1000;
        tf = 'translate(' + g[0].toFixed(2) + 'px,' + ((1 - g[2]) * vh).toFixed(2) + 'px) scaleY(' + (g[2] - g[1]).toFixed(5) + ')';
      }
      var vis = o > 0;
      if (vis !== R.vis) { R.el.style.visibility = vis ? 'visible' : 'hidden'; R.vis = vis; }
      if (o !== R.o) { R.el.style.opacity = o; R.o = o; }
      if (tf !== R.tf) { R.el.style.transform = tf; R.tf = tf; }
    }
  }
  function travelAt(e, y) {   // the plate's upward travel (px) at scroll y: linear in step with its room's drawing
    var h = e.hd; if (!h || !e.T) return 0;
    return e.T * cl((y - h.builtY) / ((h.exitStartY - h.builtY) * DRAW[h.pattern]));
  }

  function measure() {
    vh = window.innerHeight;
    lastW = window.innerWidth;
    B = Math.round(Math.min(240, Math.max(180, 0.26 * vh)));
    var s = 0;
    if (motion) {
      root.style.setProperty('--vh', vh + 'px');
      model.forEach(function (c, i) {
        c.sec.style.height = (c.n * B + vh + (i ? B : 0)) + 'px';      // stuck one beat early: the plate crossfade from the previous chapter
        c.sec.style.marginTop = i ? (-vh - B) + 'px' : '0px';
        c.s = s; s += c.n * B;
      });
    } else {
      root.style.removeProperty('--vh');
      model.forEach(function (c) { c.sec.style.height = ''; c.sec.style.marginTop = ''; c.s = c.sec.offsetTop; });
    }
    total = Math.max(0, root.scrollHeight - vh);
    api.total = total;
    api.chapters = model.map(function (c, i) {
      return { id: c.id, start: c.s, end: motion ? c.s + c.n * B : (i < LAST ? model[i + 1].s : total) };
    });
    var beats = [];
    if (motion) {
      model.forEach(function (c) {
        for (var k = 0; k < c.n; k++) beats.push({ chapter: c.id, label: c.id + '-' + c.labels[k], y: Math.round(c.s + (k + 0.55) * B) });
      });
      if (beats.length) beats[0].y = Math.min(beats[0].y, 0);   // the cover is fully arrived at the top of the page
    } else {
      model.forEach(function (c) { beats.push({ chapter: c.id, label: c.id + '-' + c.labels[0], y: c.s }); });
    }
    var out = [];
    beats.forEach(function (bt, i) {
      out.push(bt);
      if (i < beats.length - 1) out.push({ chapter: bt.chapter, label: bt.label + '-mid', y: Math.round((bt.y + beats[i + 1].y) / 2) });
    });
    api.beats = out;
    travelLayout();
    fitWindows();
    api.rooms = roomsApi();
    ruleLayout();
    progEnd = total;
    for (var i = 0; i < model.length; i++) if (model[i].nochrome && motion) { progEnd = model[i].s; break; }
    model.forEach(function (c) { c.els.forEach(function (e) { if (e.kind === 'plate') { e.oy = parseFloat(getComputedStyle(e.el).transformOrigin.split(' ')[1]) || 0; e.cn = c.n; } }); });
  }

  function setEl(e, o, tf) {
    var vis = o > 0.001;
    if (vis !== e.vis) { e.el.style.visibility = vis ? 'visible' : 'hidden'; e.vis = vis; }
    if (!vis) o = 0;
    o = Math.round(o * 1000) / 1000;
    if (o !== e.o) { e.el.style.opacity = o; e.o = o; }
    if (tf !== e.tf) { e.el.style.transform = tf; e.tf = tf; }
  }

  function chrome(y) {
    var p = progEnd > 0 ? cl(y / progEnd) : 0;
    if (progEl) progEl.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    var ci = 0;
    for (var i = 0; i < model.length; i++) if (y >= model[i].s - 1) ci = i;
    if (ci !== curCh) {
      curCh = ci;
      if (countEl) countEl.textContent = pad(Math.min(ci, LASTC)) + ' / ' + pad(LASTC);
      idxLinks.forEach(function (a) {
        var on = +a.getAttribute('data-i') === model[ci].idx;
        a.classList.toggle('on', on);
        if (on && nameEl) nameEl.textContent = a.textContent;   // phone masthead: current chapter name (Close keeps "Voice")
      });
    }
  }

  function paint(y) {
    if (!motion) { chrome(y); return; }
    var tk = 0, lo = 0;   // strongest takeover plate opacity on screen; the final wordmark plate's opacity
    for (var ci = 0; ci < model.length; ci++) {
      var c = model[ci], t = (y - c.s) / B;
      var on = t > (ci ? -1.05 : -0.05) && (t < c.n + 0.05 || ci === LAST);
      if (!on && c.on === false) continue;
      c.on = on;
      for (var k = 0; k < c.els.length; k++) {
        var e = c.els[k];
        if (!on) { setEl(e, 0, e.tf); continue; }
        var fin, fout;
        if (e.kind === 'plate') {   // crossfade inside the text-free exit beats: in over the previous one, out over its own
          fin = e.stat ? 1 : e.take ? sm(t - (e.a + 1)) : e.cutIn ? cl((t - (e.a - 1)) / XCUT) : sm((t - (e.a - 1 + XA)) / (XB - XA));   // takeover: a beat of ground, then one full beat of fade-in; after a strike: the cut
          fout = e.hold ? 1 : e.cutOut ? 1 - cl((t - e.b) / XCUT) : 1 - sm((t - (e.b + XA)) / (XB - XA));   // FIX4 strike: a linear cut at the start of the exit beat
        } else {
          fin = e.stat ? 1 : sm((t - e.a - e.d) / e.fl);
          var eb = e.kind === 'win' && e.bx != null ? e.bx : e.b;
          fout = e.hold ? 1 : e.cut ? 1 - cl((t - (eb + 1 - F)) / F) : 1 - sm((t - (eb + 1 - F)) / F);   // FIX4 strike: linear
        }
        var o = e.off ? 0 : Math.min(fin, fout), tf;
        if (e.kind === 'plate') {   // FIX4: zoom on the inner layer; travel (and the oversize that hides every edge) on the figure
          var zt = 'scale(' + scaleAt(e, t).toFixed(5) + ')';
          if (zt !== e.ztf) { e.pz.style.transform = zt; e.ztf = zt; }
          tf = e.T ? 'translateY(' + (e.oy * (e.sc - 1) - travelAt(e, y)).toFixed(2) + 'px) scale(' + e.sc.toFixed(5) + ')' : 'none';
        }
        else if (e.kind === 'win') tf = 'scale(' + (0.97 + 0.03 * fin).toFixed(4) + ')';
        else if (e.kind === 'pop') tf = 'scale(' + (0.98 + 0.02 * fin).toFixed(4) + ')';
        else if (e.kind === 'fade') tf = 'none';
        else tf = fin < 1 ? 'translateY(' + (RISE * (1 - fin)).toFixed(2) + 'px)' : 'none';
        setEl(e, o, tf);
        if (e.take && e.o > tk) tk = e.o;
        if (e.logo && e.o > lo) lo = e.o;
      }
      for (var j = 0; j < c.tracks.length; j++) {
        var tr = c.tracks[j];
        var x = -cl((t - tr.a) / (tr.b - tr.a)) * (tr.n - 1) / tr.n * 100;
        var tfx = 'translateX(' + x.toFixed(4) + '%)';
        if (tfx !== tr.tf) { tr.el.style.transform = tfx; tr.tf = tfx; }
      }
    }
    rules(y);
    if (mastEl) {
      var mo = Math.round((1 - lo) * 1000) / 1000;
      if (mo !== mastO) { mastEl.style.opacity = mo; mastEl.style.visibility = mo > 0.001 ? '' : 'hidden'; mastO = mo; }
    }
    if (idxEl) {
      var io = Math.round((1 - Math.max(tk, lo)) * 1000) / 1000;
      if (io !== idxO) { idxEl.style.opacity = io; idxEl.style.visibility = io > 0.001 ? '' : 'hidden'; idxO = io; }
    }
    chrome(y);
  }

  function clearInline() {
    if (idxEl) { idxEl.style.opacity = ''; idxEl.style.visibility = ''; idxO = -1; }
    if (mastEl) { mastEl.style.opacity = ''; mastEl.style.visibility = ''; mastO = -1; }
    ruleEls.forEach(function (R) { R.el.style.opacity = ''; R.el.style.visibility = ''; R.el.style.transform = ''; R.o = -1; R.tf = ''; R.vis = null; });
    holds = []; ruleHold = null;
    model.forEach(function (c) {
      c.on = null;
      c.els.forEach(function (e) { e.el.style.opacity = ''; e.el.style.visibility = ''; e.el.style.transform = ''; e.o = -1; e.tf = null; e.vis = null; if (e.pz) { e.pz.style.transform = ''; e.ztf = null; } });
      c.tracks.forEach(function (tr) { tr.el.style.transform = ''; tr.tf = null; });
    });
  }

  function frame(t) {
    var dt = Math.min(0.1, Math.max(0.001, (t - prev) / 1000)); prev = t;
    if (smooth) {
      cur += (target - cur) * (1 - Math.exp(-dt / TAU));     // exponential approach: monotone, never overshoots
      if (Math.abs(target - cur) < 0.25) cur = target;
    } else { cur = target; }
    paint(cur);
    if (cur !== target && !document.hidden) requestAnimationFrame(frame); else { running = false; if (document.hidden) cur = target; }
  }
  function kick() {
    target = window.scrollY || window.pageYOffset || 0;
    if (document.hidden) return;
    if (!running) { running = true; prev = performance.now(); requestAnimationFrame(frame); }
  }
  function sync() { measure(); cur = target = window.scrollY || 0; paint(cur); }

  // Index links land where the chapter's first beat is fully arrived (native jump, no smooth scrolling).
  idxLinks.forEach(function (a) {
    a.addEventListener('click', function (ev) {
      if (!motion) return;
      var id = a.getAttribute('href').slice(1);
      for (var i = 0; i < model.length; i++) if (model[i].id === id) {
        ev.preventDefault();
        window.scrollTo(0, i === 0 ? 0 : Math.round(model[i].s + 0.55 * B));
        if (history.replaceState) history.replaceState(null, '', '#' + id);
        return;
      }
    });
  });

  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', function () {
    // phone toolbars change the height a little while scrolling; only re-lay out on a real resize
    if (window.innerWidth === lastW && Math.abs(window.innerHeight - vh) < 120) return;
    var ratio = total ? (window.scrollY || 0) / total : 0;
    measure();
    if (motion && total) window.scrollTo(0, Math.round(ratio * total));
    cur = target = window.scrollY || 0; paint(cur);
  });
  var onRm = function () {
    motion = !rmq.matches; smooth = motion && !noSmooth;
    root.classList.toggle('js', motion);
    clearInline(); curCh = -1; sync();
  };
  if (rmq.addEventListener) rmq.addEventListener('change', onRm); else if (rmq.addListener) rmq.addListener(onRm);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { cur = target = window.scrollY || 0; paint(cur); } });

  if (!motion) root.classList.remove('js');
  sync();
  // a #c03 style deep link: land on the chapter's first arrived beat once the layout exists
  if (motion && location.hash) {
    for (var h = 0; h < model.length; h++) if ('#' + model[h].id === location.hash) { window.scrollTo(0, h ? Math.round(model[h].s + 0.55 * B) : 0); sync(); }
  }
  // line wraps change once the fonts land: re-measure (window fit and room hooks depend on them)
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (!motion) sync(); else { measure(); paint(cur); } });
}());
