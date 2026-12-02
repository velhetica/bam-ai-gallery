/* T3 Soft fade. Native scroll drives two slow things on one fixed stage:
   1. each plate fades in over the one before it (smoothstep, long overlap, no overshoot);
   2. each plate zooms in by 3% over the whole span it is on screen (linear).
   Copy for each chapter fades out, then the next fades in; two chapters of copy are never visible together.
   Plates are dark where the copy sits and the zoom grows away from that side, so nothing behind the words moves.
   Reduced motion: no zoom, no scroll-linked drift, a plain 600ms linear fade between chapters.
   No WebGL is used, so there is nothing to fall back from; without script the page is plain text over the first plate. */
(function () {
  'use strict';
  var plates = [].slice.call(document.querySelectorAll('.plate'));
  var copies = [].slice.call(document.querySelectorAll('.copy'));
  var spacer = document.querySelector('.spacer');
  var N = copies.length;
  var ZOOM = 0.03;                 // 3% over each plate's whole span
  var SPAN = 1.6;                  // scroll length of one chapter, in viewport heights
  var OVERLAP = 0.22;              // plate crossfade runs +/- 0.22 chapter around each boundary
  var TAU = 0.3;                   // seconds; critically damped follow, cannot overshoot
  var q = new URLSearchParams(location.search);
  var rmq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var rm = rmq.matches;
  var smooth = !rm && !q.has('nosmooth');

  var chPlate = copies.map(function (c) { return +c.getAttribute('data-plate'); });
  var first = [], last = [];
  chPlate.forEach(function (p, i) { if (first[p] === undefined) first[p] = i; last[p] = i; });

  var S = 0, vh = 0, cur = 0, target = 0, running = false, prev = 0;

  function sm(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function cl(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }

  function measure() {
    vh = window.innerHeight;
    S = vh * SPAN;
    spacer.style.height = Math.round(N * S + vh) + 'px';
  }

  function paint(y) {
    var W = OVERLAP * S, k, i;
    if (rm) {
      var idx = Math.min(N - 1, Math.floor(y / S));
      for (k = 0; k < plates.length; k++) {
        plates[k].style.opacity = chPlate[idx] >= k ? 1 : 0;
        plates[k].style.visibility = 'visible';
        plates[k].style.transform = 'none';
      }
      for (i = 0; i < N; i++) { copies[i].style.opacity = i === idx ? 1 : 0; copies[i].classList.toggle('live', i === idx); }
      return;
    }
    for (k = 0; k < plates.length; k++) {
      var a = first[k] * S, b = (last[k] + 1) * S;
      var start = k === 0 ? 0 : a - W;
      var end = k === plates.length - 1 ? N * S : b + W;
      var op = k === 0 ? 1 : sm((y - (a - W)) / (2 * W));
      var vis = y >= start && y <= end;
      plates[k].style.opacity = op;
      plates[k].style.visibility = vis ? 'visible' : 'hidden';
      plates[k].style.transform = 'scale(' + (1 + ZOOM * cl((y - start) / (end - start))).toFixed(5) + ')';
    }
    for (i = 0; i < N; i++) {
      var u = (y - i * S) / S;
      var fin = i === 0 ? 1 : sm((u - 0.04) / 0.12);
      var fout = i === N - 1 ? 1 : 1 - sm((u - 0.84) / 0.12);
      var o = fin * fout;
      copies[i].style.opacity = o.toFixed(3);
      copies[i].classList.toggle('live', o > 0.005);
    }
  }

  function frame(t) {
    var dt = Math.min(0.1, Math.max(0.001, (t - prev) / 1000)); prev = t;
    if (smooth) {
      cur += (target - cur) * (1 - Math.exp(-dt / TAU));
      if (Math.abs(target - cur) < 0.25) cur = target;
    } else { cur = target; }
    paint(cur);
    if (cur !== target) requestAnimationFrame(frame); else running = false;
  }
  function kick() { target = window.scrollY || window.pageYOffset || 0; if (!running) { running = true; prev = performance.now(); requestAnimationFrame(frame); } }

  function init() { measure(); target = window.scrollY || 0; cur = target; paint(cur); }
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', function () { measure(); cur = target = window.scrollY || 0; paint(cur); });
  var onRm = function () { rm = rmq.matches; smooth = !rm && !q.has('nosmooth'); cur = target; paint(cur); };
  if (rmq.addEventListener) rmq.addEventListener('change', onRm); else if (rmq.addListener) rmq.addListener(onRm);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { cur = target = window.scrollY || 0; paint(cur); } });
  init();
  window.__t3 = { S: function () { return S; }, N: N, paint: function (y) { cur = target = y; paint(y); } };
}());
