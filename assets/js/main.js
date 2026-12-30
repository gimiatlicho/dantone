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
  var explorer = doc.getElementById('explorer');
  var viewer = doc.getElementById('pane-modell');
  var tabs = all('.plan-tab');
  var modelLink = doc.querySelector('.model-link');

  function updateViewerLanguage(lang) {
    var url = lang === 'de' ? '3d/' : '3d/?lang=' + lang;
    modelLink.setAttribute('href', url);
    doc.querySelector('.preview-model').setAttribute('href', url);
    doc.querySelector('.plan-tabs').setAttribute('aria-label', ({ de: 'Ansicht', en: 'View', it: 'Vista' })[lang]);
    var frame = viewer.querySelector('iframe');
    if (frame && frame.getAttribute('src') !== url) {
      frame.setAttribute('src', url);
    }
  }

  var langBtns = all('.lang-btn');

  function setLang(lang) {
    var root = doc.documentElement;
    root.setAttribute('lang', lang);
    doc.title = 'Kapellenhaus — 1314 m · ' + ({ de: 'Südtirol', en: 'South Tyrol', it: 'Alto Adige' })[lang];
    all('[data-alt-it]').forEach(function (el) { el.alt = el.getAttribute('data-alt-' + lang); });
    all('[data-aria-it]').forEach(function (el) {
      el.setAttribute('aria-label', el.getAttribute('data-aria-' + lang));
    });
    for (var i = 0; i < langBtns.length; i++) {
      var b = langBtns[i];
      b.setAttribute('aria-pressed', b.getAttribute('data-lang') === lang ? 'true' : 'false');
    }
    updateViewerLanguage(lang);
    try { window.localStorage.setItem('kapellenhaus-lang', lang); } catch (e) { /* private mode */ }
  }

  for (var li = 0; li < langBtns.length; li++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        setLang(btn.getAttribute('data-lang'));
        if (window.history.replaceState && /[?&]lang=/.test(location.search)) {
          var search = location.search.replace(/([?&])lang=[^&]*/, '$1lang=' + doc.documentElement.lang);
          window.history.replaceState(null, '', location.pathname + search + location.hash);
        }
      });
    })(langBtns[li]);
  }

  var savedLang = null;
  try { savedLang = window.localStorage.getItem('kapellenhaus-lang'); } catch (e) { /* private mode */ }
  var requestedLang = /[?&]lang=(de|en|it)(&|$)/.exec(location.search);
  if (requestedLang) setLang(requestedLang[1]);
  else if (savedLang === 'en' || savedLang === 'it') setLang(savedLang);

  /* ---------- floor plans and exterior viewer ---------- */

  function activateTab(tab, moveFocus, fromLink) {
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
    // Load the scene on demand. Removing the frame stops rendering when a plan is selected.
    var frame = viewer.querySelector('iframe');
    if (!viewer.hidden && !frame) {
      frame = doc.createElement('iframe');
      frame.title = 'Kapellenhaus in 3D';
      frame.src = modelLink.getAttribute('href');
      viewer.appendChild(frame);
    } else if (viewer.hidden && frame) {
      viewer.removeChild(frame);
    }
    if (!fromLink && typeof window.URL === 'function' && window.URLSearchParams && window.history.replaceState) {
      var url = new URL(location.href);
      url.searchParams.set('lang', doc.documentElement.lang);
      var plan = tab.getAttribute('data-plan');
      if (plan) url.searchParams.set('plan', plan);
      else url.searchParams.delete('plan');
      url.hash = 'grundrisse';
      window.history.replaceState(null, '', url.href);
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

  all('.preview', explorer).forEach(function (preview) {
    preview.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      var tab = doc.getElementById('tab-' + preview.getAttribute('data-view'));
      if (!tab) return;
      e.preventDefault();
      activateTab(tab, true);
      explorer.scrollIntoView({ block: 'start' });
    });
  });
  doc.querySelector('.plan-tabs').removeAttribute('hidden');
  var requestedPlan = /[?&]plan=([a-z]+)(&|$)/.exec(location.search);
  if (requestedPlan) {
    tabs.forEach(function (tab) {
      if (tab.getAttribute('data-plan') === requestedPlan[1]) activateTab(tab, false, true);
    });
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
