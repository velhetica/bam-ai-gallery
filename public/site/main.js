/* Direction A: small, vanilla enhancements. The page reads fully without this file. */
(function () {
  "use strict";

  var root = document.documentElement;

  /* 1. The hero wordmark docks into the masthead.
        Hero and header marks are the same size on the same datum, so
        there is no scaling: when native scroll carries the hero mark up
        to the header slot, the two simply swap (200ms opacity, in CSS). */
  var heroMark = document.querySelector(".hero-mark");
  var slot = document.querySelector(".mast-mark");
  var dist = 1;

  function measure() {
    if (!heroMark || !slot) return;
    var hr = heroMark.getBoundingClientRect();
    var sr = slot.getBoundingClientRect();
    dist = Math.max(1, hr.top + window.scrollY - sr.top);
    dock();
  }

  function dock() {
    root.classList.toggle("is-scrolled", window.scrollY > 0);
    if (!heroMark || !slot) return;
    root.classList.toggle("is-docked", window.scrollY >= dist);
  }

  var ticking = false;
  window.addEventListener("scroll", function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      dock();
      ticking = false;
    });
  }, { passive: true });
  window.addEventListener("resize", measure);
  window.addEventListener("load", measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  measure();

  /* 2. Opening Sources brings its list into view; the disclosure itself is native. */
  var sources = document.querySelector(".foot-sources");
  var list = sources && sources.querySelector(".source-list");
  if (sources && list && list.scrollIntoView) {
    var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    sources.addEventListener("toggle", function () {
      if (sources.open) list.scrollIntoView({ block: "end", behavior: still ? "auto" : "smooth" });
    });
  }
})();
