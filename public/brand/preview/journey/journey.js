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
   FIX3 (1) scroll cue: during every room hold (builtY .. exitStartY) a 1px hairline (.cue, inset to the datum) rises from
   the stage's bottom edge by D = 4vh, linear in (damped) scroll. It is the new bottom edge of the room's plate: a ground
   floor (.floor, inside the plate) rises to the line, so a sliver of ground opens under it (no clip-path: clipping a zoomed
   plate changes how it is resampled and shimmers the whole plate), and a clone of its picture (.band), masked to the band below
   the room's lowest text plus D plus padding, translates up by the same amount. Pixels behind text never move. On desktop
   the band also stays out of the chapter index column, and the index sits just above the cue's travel. It stays at D while
   the room exits and its plate crossfades out. Not on the final wordmark screen.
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
  var ZTAKE = 0.08, ZLOGO = 0.04, FL = 0.55, CUE = 0.04, CUEPAD = 16, CUESOFT = 40;   // FIX3

  var chs = [].slice.call(document.querySelectorAll('.ch'));
  var countEl = document.querySelector('.count');
  var nameEl = document.querySelector('.mb-ch');
  var progEl = document.querySelector('.prog i');
  var idxLinks = [].slice.call(document.querySelectorAll('.idx a'));
  var idxEl = document.querySelector('.idx'), idxO = -1;
  var LAST = chs.length - 1;
  var mastEl = document.querySelector('.mast'), cueEl = document.querySelector('.cue');
  var LASTC = LAST; while (LASTC > 0 && chs[LASTC].hasAttribute('data-chrome')) LASTC--;   // the counter's denominator: chapters with chrome

  function sm(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function cl(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  var model = chs.map(function (sec, ci) {
    var n = +sec.getAttribute('data-beats');
    var els = [].slice.call(sec.querySelectorAll('[data-b]')).map(function (el) {
      var r = el.getAttribute('data-b').split('-');
      var a = +r[0], b = r.length > 1 ? +r[1] : a;
      var kind = el.classList.contains('plate') ? 'plate' : el.classList.contains('win-wrap') ? 'win' : el.classList.contains('pair') ? 'pop' : (el.classList.contains('t-why') || el.classList.contains('logo-mark')) ? 'fade' : 'text';
      return { el: el, a: a, b: b, d: +(el.getAttribute('data-d') || 0), kind: kind, fl: kind === 'fade' ? FL : F,
        stat: el.hasAttribute('data-static'), take: el.classList.contains('p-take'), logo: el.classList.contains('p-logo'), hold: ci === LAST && b === n - 1, o: -1, tf: null, vis: null,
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

  var vh = 0, B = 200, total = 0, cur = 0, target = 0, running = false, prev = 0, lastW = 0, curCh = -1;
  var D = 36, cues = [], cuePl = null, cueO = -1, cueTf = '', mastO = -1, progEnd = 0;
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
          var t0 = e.stat ? e.a : e.a + e.d, t1 = e.stat ? e.a : e.a + e.d + e.fl;
          first = Math.min(first, t0); built = Math.max(built, t1); endB = Math.max(endB, e.b);
          return { text: e.el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), fullY: Y(t1) };
        });
        out.push({ id: r.id, chapter: c.id, firstY: Y(first), builtY: Y(built),
          exitStartY: r.end ? null : Y(endB + 1 - F), exitEndY: r.end ? null : Y(endB + 1), plate: r.plateEl && getComputedStyle(r.plateEl).display !== 'none' ? r.plate : null, lines: lines,
          cue: !r.end });   // plate null: a credited-window room, or a plate not shown at this size; cue: the hold has the FIX3 scroll cue
      });
    });
    return out;
  }

  // FIX3 cue: every plate (not the wordmark plate) gets a .band holding a clone of its picture. The clone follows the
  // picture's inline phone offsets (fitWindows), so the band starts pixel-identical to the plate under it.
  function bands(on) {
    model.forEach(function (c) {
      c.els.forEach(function (e) {
        if (e.kind !== 'plate' || e.logo) return;
        var pic = e.el.querySelector(':scope > picture');
        if (!on) { if (e.band) { e.el.removeChild(e.band); e.el.removeChild(e.floor); e.band = e.floor = null; } return; }
        if (!e.band) {
          e.band = document.createElement('div'); e.band.className = 'band'; e.band.setAttribute('aria-hidden', 'true');
          e.band.appendChild(pic.cloneNode(true)); e.el.appendChild(e.band); e.btf = '';
          e.floor = document.createElement('div'); e.floor.className = 'floor'; e.el.appendChild(e.floor); e.ftf = '';
        }
        e.band.firstChild.style.cssText = pic.style.cssText;
      });
    });
  }
  function scaleAt(e, t) {   // the plate's zoom at chapter time t (same formulas as paint)
    if (e.take) return 1 + ZTAKE * cl((t - (e.a + 1)) / (e.zEnd - (e.a + 1)));
    return 1 + ZOOM * cl((t - (e.a - 1 + XA)) / (e.b + XB - (e.a - 1 + XA)));
  }
  // Per room: the hold's scroll range, and the band's top edge = lowest text (room lines, a window credit) + padding + D,
  // in the stage's pixels; on desktop the chapter index column is masked out of the band too.
  function cueLayout() {
    cues = [];
    if (!motion) return;
    D = Math.round(CUE * vh);
    root.style.setProperty('--cue', D + 'px');
    var idxOn = idxEl && getComputedStyle(idxEl).display !== 'none';
    var idxR = 0;
    if (idxOn) idxLinks.forEach(function (a) { idxR = Math.max(idxR, a.getBoundingClientRect().right); });
    var k = 0;
    model.forEach(function (c) {
      var st = c.sec.querySelector('.stage'), sr = st.getBoundingClientRect();
      c.rooms.forEach(function (r) {
        var R = api.rooms[k++];
        if (!R || !R.cue) return;
        var low = 0, els = r.lines.slice();
        if (r.win && !r.win.off) els.push({ el: r.win.el.querySelector('.credit') });
        els.forEach(function (e) {
          if (!e.el) return;
          var t = e.el.style.transform; e.el.style.transform = 'none';
          var rc = e.el.getBoundingClientRect(); low = Math.max(low, rc.bottom - sr.top);
          e.el.style.transform = t;
        });
        var cu = { id: R.id, c: c, builtY: R.builtY, exitStartY: R.exitStartY, exitEndY: R.exitEndY, pe: R.plate ? r.pe : null, top: low + CUEPAD + D, low: low };
        if (cu.pe) {   // mask in the plate's own (unscaled) coordinates, at its zoom at mid-hold
          var t = ((cu.builtY + cu.exitStartY) / 2 - c.s) / B, sc = scaleAt(cu.pe, t);
          var o = getComputedStyle(cu.pe.el).transformOrigin.split(' ').map(parseFloat);
          var yl = function (ys) { return o[1] + (ys - o[1]) / sc; }, xl = function (xs) { return o[0] + (xs - o[0]) / sc; };
          var y0 = Math.round(yl(cu.top)), m = 'linear-gradient(to bottom, transparent ' + y0 + 'px, #000 ' + (y0 + CUESOFT) + 'px)';
          var mask = m, comp = '';
          if (idxOn && !r.take) {
            var x0 = Math.round(xl(idxR + CUEPAD));
            mask = m + ', linear-gradient(to right, transparent ' + x0 + 'px, #000 ' + (x0 + 48) + 'px)'; comp = 'intersect';
          }
          cu.pe.band.style.webkitMaskImage = mask; cu.pe.band.style.maskImage = mask;
          cu.pe.band.style.webkitMaskComposite = comp ? 'source-in' : ''; cu.pe.band.style.maskComposite = comp;
          cu.o = o;
        }
        cues.push(cu); R.cueTop = cu.top; R.cueLow = Math.round(low);
      });
    });
    api.cue = { D: D };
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
    bands(motion);
    cueLayout();
    progEnd = total;
    for (var i = 0; i < model.length; i++) if (model[i].nochrome && motion) { progEnd = model[i].s; break; }
    cuePl = null; cueO = -1; cueTf = '';
  }

  // FIX3 cue, per frame: progress p of the current hold, line at the stage bottom minus p * D; the room's plate floor rises
  // to the line and its band by the same amount (in plate pixels: divided by the plate's current zoom).
  function cue(y) {
    var cu = null;
    for (var i = 0; i < cues.length; i++) if (y >= cues[i].builtY - 1 && y < cues[i].exitEndY + B) { cu = cues[i]; break; }
    var o = 0, s = 0;
    if (cu) {
      s = D * cl((y - cu.builtY) / (cu.exitStartY - cu.builtY));
      o = 0.55 * sm((y - cu.builtY) / (0.2 * B)) * (1 - sm((y - cu.exitStartY) / (cu.exitEndY - cu.exitStartY)));
    }
    o = Math.round(o * 1000) / 1000;
    if (o !== cueO) { cueEl.style.opacity = o; cueEl.style.visibility = o > 0.001 ? 'visible' : 'hidden'; cueO = o; }
    var tf = 'translateY(' + (-s).toFixed(2) + 'px)';
    if (tf !== cueTf) { cueEl.style.transform = tf; cueTf = tf; }
    var pe = cu && cu.pe;
    if (cuePl && cuePl !== pe) { cuePl.floor.style.transform = ''; cuePl.ftf = ''; cuePl.band.style.transform = ''; cuePl.btf = ''; cuePl = null; }
    if (!pe) return;
    cuePl = pe;
    var sc = scaleAt(pe, (y - cu.c.s) / B), oy = cu.o[1];
    var bot = vh - (oy + (vh - s - oy) / sc);   // plate-local height of the floor whose top lands exactly on the line
    var ftf = s > 0.01 ? 'translateY(' + (-bot).toFixed(2) + 'px)' : '';
    if (ftf !== pe.ftf) { pe.floor.style.transform = ftf; pe.ftf = ftf; }
    var btf = s > 0.01 ? 'translateY(' + (-s / sc).toFixed(2) + 'px)' : '';
    if (btf !== pe.btf) { pe.band.style.transform = btf; pe.btf = btf; }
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
          fin = e.stat ? 1 : e.take ? sm(t - (e.a + 1)) : sm((t - (e.a - 1 + XA)) / (XB - XA));   // takeover: a beat of ground, then one full beat of fade-in
          fout = e.hold ? 1 : 1 - sm((t - (e.b + XA)) / (XB - XA));
        } else {
          fin = e.stat ? 1 : sm((t - e.a - e.d) / e.fl);
          var eb = e.kind === 'win' && e.bx != null ? e.bx : e.b;
          fout = e.hold ? 1 : 1 - sm((t - (eb + 1 - F)) / F);
        }
        var o = e.off ? 0 : Math.min(fin, fout), tf;
        if (e.kind === 'plate') tf = 'scale(' + (e.logo ? 1 + ZLOGO * cl((t - (e.a - 1 + XA)) / (c.n - (e.a - 1 + XA))) : scaleAt(e, t)).toFixed(5) + ')';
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
    cue(y);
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
    if (cueEl) { cueEl.style.opacity = ''; cueEl.style.visibility = ''; cueEl.style.transform = ''; cueO = -1; cueTf = ''; }
    cuePl = null; cues = []; bands(false); root.style.removeProperty('--cue');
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
