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

  var chs = [].slice.call(document.querySelectorAll('.ch'));
  var countEl = document.querySelector('.count');
  var nameEl = document.querySelector('.mb-ch');
  var progEl = document.querySelector('.prog i');
  var idxLinks = [].slice.call(document.querySelectorAll('.idx a'));
  var idxEl = document.querySelector('.idx'), idxO = -1;
  var LAST = chs.length - 1;

  function sm(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function cl(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  var model = chs.map(function (sec, ci) {
    var n = +sec.getAttribute('data-beats');
    var els = [].slice.call(sec.querySelectorAll('[data-b]')).map(function (el) {
      var r = el.getAttribute('data-b').split('-');
      var a = +r[0], b = r.length > 1 ? +r[1] : a;
      var kind = el.classList.contains('plate') ? 'plate' : el.classList.contains('win-wrap') ? 'win' : el.classList.contains('pair') ? 'pop' : el.classList.contains('t-why') ? 'fade' : 'text';
      return { el: el, a: a, b: b, d: +(el.getAttribute('data-d') || 0), kind: kind,
        stat: el.hasAttribute('data-static'), take: el.classList.contains('p-take'), hold: ci === LAST && b === n - 1, o: -1, tf: null, vis: null,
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
      return { el: rm, name: name, id: sec.id + '-' + name, end: rm.getAttribute('data-roomtype') === 'end', lines: lines, win: win, plate: pl ? pl.pfile : null, plateEl: pl ? pl.el : null };
    });
    return { sec: sec, id: sec.id, n: n, els: els, tracks: tracks, rooms: rooms, idx: +sec.getAttribute('data-idx'),
      labels: sec.getAttribute('data-labels').split(','), s: 0, on: null };
  });

  var vh = 0, B = 200, total = 0, cur = 0, target = 0, running = false, prev = 0, lastW = 0, curCh = -1;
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
        if (p.kind !== 'plate' || p.take) return;
        var pic = p.el.querySelector('picture'); if (!pic) return;
        pic.style.top = ''; pic.style.height = ''; pic.style.bottom = '';
        if (!motion || window.innerWidth >= 760) return;
        var lines = [];
        c.rooms.forEach(function (r) { r.lines.forEach(function (e) { if (e.a >= p.a && e.a <= p.b) lines.push(e); }); });
        if (!lines.length) return;
        var pt = p.el.style.transform; p.el.style.transform = 'none';
        var saved = lines.map(function (e) { var t = e.el.style.transform; e.el.style.transform = 'none'; return t; });
        var stack = Math.max.apply(null, lines.map(function (e) { return e.el.getBoundingClientRect().bottom; }));
        var pr = pic.getBoundingClientRect(), sr = p.el.getBoundingClientRect();
        if (stack + 24 > pr.top) {
          pic.style.top = Math.round(stack + 24 - sr.top) + 'px'; pic.style.height = Math.round(pr.height) + 'px'; pic.style.bottom = 'auto';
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
          var t0 = e.stat ? e.a : e.a + e.d, t1 = e.stat ? e.a : e.a + e.d + F;
          first = Math.min(first, t0); built = Math.max(built, t1); endB = Math.max(endB, e.b);
          return { text: e.el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), fullY: Y(t1) };
        });
        out.push({ id: r.id, chapter: c.id, firstY: Y(first), builtY: Y(built),
          exitStartY: r.end ? null : Y(endB + 1 - F), exitEndY: r.end ? null : Y(endB + 1), plate: r.plateEl && getComputedStyle(r.plateEl).display !== 'none' ? r.plate : null, lines: lines });   // null: a credited-window room, or a plate not shown at this size
      });
    });
    return out;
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
    fitWindows();
    api.rooms = roomsApi();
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
    var p = total > 0 ? cl(y / total) : 0;
    if (progEl) progEl.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    var ci = 0;
    for (var i = 0; i < model.length; i++) if (y >= model[i].s - 1) ci = i;
    if (ci !== curCh) {
      curCh = ci;
      if (countEl) countEl.textContent = pad(ci) + ' / ' + pad(LAST);
      idxLinks.forEach(function (a) {
        var on = +a.getAttribute('data-i') === model[ci].idx;
        a.classList.toggle('on', on);
        if (on && nameEl) nameEl.textContent = a.textContent;   // phone masthead: current chapter name (Close keeps "Voice")
      });
    }
  }

  function paint(y) {
    if (!motion) { chrome(y); return; }
    var tk = 0;   // strongest takeover plate opacity on screen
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
          fin = e.stat ? 1 : sm((t - (e.a - 1 + XA)) / (XB - XA));
          fout = e.hold ? 1 : 1 - sm((t - (e.b + XA)) / (XB - XA));
        } else {
          fin = e.stat ? 1 : sm((t - e.a - e.d) / F);
          var eb = e.kind === 'win' && e.bx != null ? e.bx : e.b;
          fout = e.hold ? 1 : 1 - sm((t - (eb + 1 - F)) / F);
        }
        var o = e.off ? 0 : Math.min(fin, fout), tf;
        if (e.kind === 'plate') tf = 'scale(' + (1 + ZOOM * cl((t - (e.a - 1 + XA)) / (e.b + XB - (e.a - 1 + XA)))).toFixed(5) + ')';
        else if (e.kind === 'win') tf = 'scale(' + (0.97 + 0.03 * fin).toFixed(4) + ')';
        else if (e.kind === 'pop') tf = 'scale(' + (0.98 + 0.02 * fin).toFixed(4) + ')';
        else if (e.kind === 'fade') tf = 'none';
        else tf = fin < 1 ? 'translateY(' + (RISE * (1 - fin)).toFixed(2) + 'px)' : 'none';
        setEl(e, o, tf);
        if (e.take && e.o > tk) tk = e.o;
      }
      for (var j = 0; j < c.tracks.length; j++) {
        var tr = c.tracks[j];
        var x = -cl((t - tr.a) / (tr.b - tr.a)) * (tr.n - 1) / tr.n * 100;
        var tfx = 'translateX(' + x.toFixed(4) + '%)';
        if (tfx !== tr.tf) { tr.el.style.transform = tfx; tr.tf = tfx; }
      }
    }
    if (idxEl) {
      var io = Math.round((1 - tk) * 1000) / 1000;
      if (io !== idxO) { idxEl.style.opacity = io; idxEl.style.visibility = io > 0.001 ? '' : 'hidden'; idxO = io; }
    }
    chrome(y);
  }

  function clearInline() {
    if (idxEl) { idxEl.style.opacity = ''; idxEl.style.visibility = ''; idxO = -1; }
    model.forEach(function (c) {
      c.on = null;
      c.els.forEach(function (e) { e.el.style.opacity = ''; e.el.style.visibility = ''; e.el.style.transform = ''; e.o = -1; e.tf = null; e.vis = null; });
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
