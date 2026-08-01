/* Kapellenhaus — progressive enhancement only; the page works without JS.
   Written in ES5 so it also runs in older browsers. */
(function () {
  'use strict';

  var doc = document;
  if (!doc.querySelectorAll || !doc.addEventListener) return;

  function all(sel, root) {
    return Array.prototype.slice.call((root || doc).querySelectorAll(sel));
  }

  /* ---------- language toggle (DE default) ---------- */
  var langBtns = all('.lang-btn');

  function setLang(lang) {
    var root = doc.documentElement;
    var cls = root.className.replace(/(^|\s)lang-en(\s|$)/g, ' ').replace(/^\s+|\s+$/g, '');
    root.className = lang === 'en' ? (cls ? cls + ' lang-en' : 'lang-en') : cls;
    root.setAttribute('lang', lang);
    for (var i = 0; i < langBtns.length; i++) {
      var b = langBtns[i];
      b.setAttribute('aria-pressed', b.getAttribute('data-lang') === lang ? 'true' : 'false');
    }
    try { window.localStorage.setItem('kapellenhaus-lang', lang); } catch (e) { /* private mode */ }
  }

  for (var li = 0; li < langBtns.length; li++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        setLang(btn.getAttribute('data-lang'));
      });
    })(langBtns[li]);
  }

  var savedLang = null;
  try { savedLang = window.localStorage.getItem('kapellenhaus-lang'); } catch (e) { /* private mode */ }
  if (savedLang === 'en') setLang('en');

  /* ---------- floor-plan tabs ---------- */
  var tabs = all('.plan-tab');

  function activateTab(tab, moveFocus) {
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      var selected = t === tab;
      t.setAttribute('aria-selected', selected ? 'true' : 'false');
      t.tabIndex = selected ? 0 : -1;
      var pane = doc.getElementById(t.getAttribute('aria-controls'));
      if (pane) {
        if (selected) pane.removeAttribute('hidden');
        else pane.setAttribute('hidden', 'hidden');
      }
    }
    if (moveFocus) tab.focus();
  }

  for (var ti = 0; ti < tabs.length; ti++) {
    (function (tab, idx) {
      tab.addEventListener('click', function () { activateTab(tab, false); });
      tab.addEventListener('keydown', function (e) {
        var key = e.key !== undefined ? e.key : e.keyCode;
        var next = null;
        if (key === 'ArrowDown' || key === 'ArrowRight' || key === 40 || key === 39) {
          next = tabs[(idx + 1) % tabs.length];
        } else if (key === 'ArrowUp' || key === 'ArrowLeft' || key === 38 || key === 37) {
          next = tabs[(idx - 1 + tabs.length) % tabs.length];
        } else if (key === 'Home' || key === 36) {
          next = tabs[0];
        } else if (key === 'End' || key === 35) {
          next = tabs[tabs.length - 1];
        }
        if (next) {
          e.preventDefault();
          activateTab(next, true);
        }
      });
    })(tabs[ti], ti);
  }

  /* ---------- photo strip arrows ---------- */
  var strip = doc.getElementById('strip');

  /* Direct assignment on purpose: smooth scrollTo() is cancelled by the
     mandatory scroll-snap in some Chromium versions. The snap CSS still
     lands the strip exactly on a frame. */
  function scrollStripTo(left) {
    if (strip) strip.scrollLeft = left;
  }

  function nudge(dir) {
    if (!strip || !strip.children.length) return;
    var items = strip.children;
    var base = items[0].offsetLeft;
    var cur = strip.scrollLeft;
    var target = null;
    var i, off;
    if (dir > 0) {
      for (i = 0; i < items.length; i++) {
        off = items[i].offsetLeft - base;
        if (off > cur + 4) { target = off; break; }
      }
      if (target === null) target = strip.scrollWidth;
    } else {
      for (i = items.length - 1; i >= 0; i--) {
        off = items[i].offsetLeft - base;
        if (off < cur - 4) { target = off; break; }
      }
      if (target === null) target = 0;
    }
    scrollStripTo(target);
  }

  var stripBtns = all('.strip-btn');
  for (var si = 0; si < stripBtns.length; si++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        nudge(parseInt(btn.getAttribute('data-dir'), 10) || 1);
      });
    })(stripBtns[si]);
  }
})();
