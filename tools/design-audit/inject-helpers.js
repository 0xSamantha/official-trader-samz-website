/* Design-audit instrumentation, part 1: measurement helpers. */
window.__AUDIT__ = (function () {
  'use strict';
  function lum(rgb) {
    var s = rgb.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
  }
  function parse(c) {
    var h = (c || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (h) {
      var v = h[1];
      if (v.length === 3) v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
      return { r: parseInt(v.slice(0, 2), 16), g: parseInt(v.slice(2, 4), 16),
               b: parseInt(v.slice(4, 6), 16), a: 1 };
    }
    var m = (c || '').match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    var p = m[1].split(',').map(function (x) { return parseFloat(x); });
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function hex(rgb) {
    return '#' + rgb.slice(0, 3).map(function (v) {
      var h = Math.round(v).toString(16); return h.length === 1 ? '0' + h : h;
    }).join('');
  }
  function contrast(fg, bg) {
    var a = lum([fg.r, fg.g, fg.b]), b = lum([bg.r, bg.g, bg.b]);
    var hi = Math.max(a, b), lo = Math.min(a, b);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  }
  function bgInfo(el) {
    var n = el;
    while (n && n.nodeType === 1) {
      var cs = getComputedStyle(n);
      var c = parse(cs.backgroundColor);
      if (c && c.a > 0.1) return { color: c };
      if (cs.backgroundImage && cs.backgroundImage !== 'none') {
        return { image: cs.backgroundImage.slice(0, 48), on: n.className || n.tagName };
      }
      n = n.parentElement;
    }
    var body = parse(getComputedStyle(document.body).backgroundColor);
    return body ? { color: body } : {};
  }
  function pair(el) {
    if (!el) return null;
    var cs = getComputedStyle(el), fg = parse(cs.color), info = bgInfo(el);
    var out = {
      fg: fg ? hex([fg.r, fg.g, fg.b]) : null, size: cs.fontSize,
      family: cs.fontFamily.split(',')[0].replace(/["']/g, ''), weight: cs.fontWeight
    };
    if (info.color) {
      out.bg = hex([info.color.r, info.color.g, info.color.b]);
      out.ratio = contrast(fg, info.color);
    } else {
      out.bg = 'background-image';
      out.ratio = null;
      out.note = info.image + ' on .' + String(info.on).split(' ')[0];
    }
    return out;
  }
  function rect(el) {
    var r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }
  function text(el) { return (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60); }

  function cssScan() {
    var out = { sheets: 0, blocked: [], mediaBreakpoints: [], definedVars: [], rootVars: [],
                rulesTotal: 0, hoverSelectors: [], iconHover: false, undefinedVars: [] };
    var used = {};
    for (var i = 0; i < document.styleSheets.length; i++) {
      var sheet = document.styleSheets[i], rules;
      try { rules = sheet.cssRules; } catch (e) { out.blocked.push(sheet.href || 'inline'); continue; }
      if (!rules) continue;
      out.sheets++;
      (function walk(list) {
        for (var j = 0; j < list.length; j++) {
          var rule = list[j];
          // NB: modern Chrome exposes cssRules on plain style rules too (nesting),
          // so selectorText must be tested before group rules.
          if (typeof rule.selectorText === 'string') {
            out.rulesTotal++;
            if (rule.selectorText.indexOf(':hover') !== -1) out.hoverSelectors.push(rule.selectorText);
            if (/\.icon:hover/.test(rule.selectorText)) out.iconHover = true;
            var decls = rule.style;
            for (var k = 0; k < decls.length; k++) {
              var name = decls[k];
              if (name.indexOf('--') === 0) out.definedVars.push(name);
              var val = decls.getPropertyValue(name) || '';
              var m = val.match(/var\(\s*--[a-z0-9-]+\s*\)/gi) || [];
              m.forEach(function (v) { used[v.replace(/var\(\s*|\)|\s/gi, '')] = rule.selectorText; });
            }
            if (rule.cssRules && rule.cssRules.length) walk(rule.cssRules);
            continue;
          }
          if (rule.media) { out.mediaBreakpoints.push(rule.conditionText || rule.media.mediaText); walk(rule.cssRules); continue; }
          if (rule.cssRules) walk(rule.cssRules);
        }
      })(rules);
    }
    out.mediaBreakpoints = out.mediaBreakpoints.filter(function (v, i, a) { return a.indexOf(v) === i; });
    out.definedVars = out.definedVars.filter(function (v, i, a) { return a.indexOf(v) === i; });
    var root = getComputedStyle(document.documentElement);
    out.rootVars = ['--windows-bg', '--window-bg', '--text-color', '--start-menu-width', '--window-header']
      .map(function (v) { return { name: v, value: root.getPropertyValue(v).trim(), usedIn: used[v] || null }; });
    Object.keys(used).forEach(function (v) {
      if (root.getPropertyValue(v).trim() === '') out.undefinedVars.push({ name: v, usedIn: used[v] });
    });
    return out;
  }
  /* Apply the state named in the URL hash by clicking the site's own control.
     Shared by both modes so screenshots show the same state as the report. */
  function openState(hash) {
    var m = (hash || '').match(/open=([\w-]+)/);
    if (!m) return null;
    var el = m[1] === 'start'
      ? document.querySelector('.start-button')
      : document.querySelector('[data-window="' + m[1] + '"]');
    if (el) el.click();
    return el;
  }

  /* Switch a role="tab" bar to the panel named in the hash, so tab content is
     measured instead of assumed. Clicks the site's own <a href="#panel">, which
     is what scripts.js listens on. Hash form: "tab=languages". */
  function selectTab(hash) {
    var m = (hash || '').match(/tab=([\w-]+)/);
    if (!m) return null;
    var want = m[1].toLowerCase();
    var tabs = document.querySelectorAll('[role="tab"] a[href]');
    for (var i = 0; i < tabs.length; i++) {
      var href = tabs[i].getAttribute('href') || '';
      if (href.slice(1).toLowerCase() !== want) continue;
      tabs[i].click();
      return href.slice(1);
    }
    return null;
  }

  /* Reproduce :hover for a visual probe. Desktop Chrome cannot be handed a
     pointer position over CSS :hover, so this copies the declarations of the
     site's own ":hover" rules that match the target onto the element as inline
     !important -- the pixels are the site's rule, but the element is not in a
     real hover state. Hash form: "#hover=<selector>", URL-encoded. */
  function syntheticHover(hash) {
    var m = (hash || '').match(/hover=([^&]+)/);
    if (!m) return null;
    var el;
    try { el = document.querySelector(decodeURIComponent(m[1])); } catch (e) { return null; }
    if (!el) return null;
    window.__AUDIT_HOVER_EL__ = el;  // let the report read the result back
    var applied = [];
    [].slice.call(document.styleSheets).forEach(function (sheet) {
      var rules;
      try { rules = sheet.cssRules; } catch (e) { return; }  // cross-origin
      if (!rules) return;
      (function walk(list) {
        [].slice.call(list).forEach(function (rule) {
          if (typeof rule.selectorText === 'string') {
            if (rule.selectorText.indexOf(':hover') === -1) return;
            var hit = false;
            try { hit = el.matches(rule.selectorText.replace(/:hover/g, '')); } catch (e) { hit = false; }
            if (!hit) return;
            for (var k = 0; k < rule.style.length; k++) {
              var name = rule.style[k];
              el.style.setProperty(name, rule.style.getPropertyValue(name), 'important');
            }
            applied.push(rule.selectorText);
            return;
          }
          if (rule.media) {
            if (window.matchMedia && window.matchMedia(rule.media.mediaText).matches) walk(rule.cssRules);
            return;
          }
          if (rule.cssRules) walk(rule.cssRules);
        });
      })(rules);
    });
    return applied.length ? applied : null;
  }

  /* Everything the hash asks for, in order. Called on load by both modes, so a
     screenshot shows the same state the report measures. */
  function applyHash() {
    var hash = location.hash || '';
    window.__AUDIT_STATE__ = { open: null, tab: null, hover: syntheticHover(hash) };
    var opened = openState(hash);
    window.__AUDIT_STATE__.open = opened ? (opened.getAttribute('data-window') || 'start') : null;
    window.__AUDIT_STATE__.tab = selectTab(hash);
    return window.__AUDIT_STATE__;
  }

  return { pair: pair, rect: rect, text: text, cssScan: cssScan, contrast: contrast,
           hex: hex, parse: parse, bgInfo: bgInfo, openState: openState,
           selectTab: selectTab, syntheticHover: syntheticHover, applyHash: applyHash };
})();

/* State first (click the site's own control), then measure. 120 ms lets the
   site's own open/close handlers settle before anything is captured. */
window.addEventListener('load', function () {
  setTimeout(function () { window.__AUDIT__.applyHash(); }, 120);
});
