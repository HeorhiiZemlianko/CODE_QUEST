/* ======================================================================
   navigation.js – Client-side SPA navigation for C++ Code Quest
   No hash-routing 404s, View Transitions progressive enhancement, WCAG focus
   Exports: CppQuest.Navigation
   ====================================================================== */
(function (global) {
  'use strict';
  const CppQuest = (global.CppQuest = global.CppQuest || {});

  const VALID_VIEWS = ['home', 'map', 'practice', 'mistakes', 'achievements', 'reference', 'play'];
  let currentView = 'home';
  let activeTransition = null;
  const onEnterCallbacks = {};

  function getViewEl(viewId) {
    return document.getElementById(`view-${viewId}`);
  }

  function closeMobileNav() {
    const nav = document.getElementById('primary-nav');
    const toggle = document.getElementById('nav-toggle');
    if (nav) nav.classList.remove('is-open');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
  }

  function updateNavLinks(viewId) {
    const activeTarget = viewId === 'play' ? null : viewId;
    document.querySelectorAll('.nav-link[data-nav]').forEach(link => {
      const target = link.getAttribute('data-nav');
      if (target === activeTarget) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });
  }

  function applyViewChange(viewId) {
    VALID_VIEWS.forEach(id => {
      const el = getViewEl(id);
      if (el) el.hidden = (id !== viewId);
    });
    currentView = viewId;
    updateNavLinks(viewId);

    // Run registered refresh callback for the view
    if (typeof onEnterCallbacks[viewId] === 'function') {
      onEnterCallbacks[viewId]();
    }
  }

  function focusViewHeading(viewId) {
    const section = getViewEl(viewId);
    if (!section) return;
    const heading = section.querySelector('h1[tabindex="-1"]') || section.querySelector('h1');
    if (heading) {
      heading.focus({ preventScroll: true });
    }
  }

  function goTo(viewId, opts) {
    const options = opts || {};
    if (!VALID_VIEWS.includes(viewId)) viewId = 'home';

    closeMobileNav();

    const prefersReducedMotion =
      global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (
      typeof document.startViewTransition === 'function' &&
      !prefersReducedMotion &&
      viewId !== currentView
    ) {
      if (activeTransition && typeof activeTransition.skipTransition === 'function') {
        try { activeTransition.skipTransition(); } catch (e) {}
      }
      const transition = document.startViewTransition(() => {
        applyViewChange(viewId);
      });
      activeTransition = transition;
      if (transition.ready && typeof transition.ready.catch === 'function') {
        transition.ready.catch(() => {});
      }
      if (transition.updateCallbackDone && typeof transition.updateCallbackDone.catch === 'function') {
        transition.updateCallbackDone.catch(() => {});
      }
      transition.finished.then(() => {
        if (activeTransition === transition) activeTransition = null;
        if (!options.skipScroll) window.scrollTo({ top: 0, behavior: 'auto' });
        if (!options.skipFocus) focusViewHeading(viewId);
      }).catch(() => {
        if (activeTransition === transition) activeTransition = null;
      });
    } else {
      applyViewChange(viewId);
      if (!options.skipScroll) window.scrollTo({ top: 0, behavior: 'auto' });
      if (!options.skipFocus) focusViewHeading(viewId);
    }
  }

  function onEnter(viewId, callback) {
    onEnterCallbacks[viewId] = callback;
  }

  function getCurrentView() {
    return currentView;
  }

  function init() {
    const toggle = document.getElementById('nav-toggle');
    const nav = document.getElementById('primary-nav');

    if (toggle && nav) {
      toggle.addEventListener('click', () => {
        const isOpen = nav.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
    }

    // Intercept clicks on any [data-nav] or [data-go] element
    document.addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-nav], [data-go]');
      if (!trigger) return;

      const targetView = trigger.getAttribute('data-nav') || trigger.getAttribute('data-go');
      if (!targetView || !VALID_VIEWS.includes(targetView)) return;

      if (trigger.tagName === 'A') {
        event.preventDefault();
      }
      goTo(targetView);
    });

    // Close mobile menu when pressing Escape or clicking outside header
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        closeMobileNav();
      }
    });
    document.addEventListener('click', (event) => {
      if (nav && nav.classList.contains('is-open')) {
        const header = document.getElementById('site-header');
        if (header && !header.contains(event.target)) {
          closeMobileNav();
        }
      }
    });
  }

  CppQuest.Navigation = {
    init,
    goTo,
    onEnter,
    getCurrentView,
    closeMobileNav,
  };
})(window);
