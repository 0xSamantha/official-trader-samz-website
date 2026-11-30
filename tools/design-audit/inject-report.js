/* Design-audit instrumentation, part 2: collects the report. */
(function () {
  'use strict';
  var A = window.__AUDIT__;

  function report() {
    var r = { state: location.hash || '(none)' };
    r.env = {
      vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio,
      docScrollW: document.documentElement.scrollWidth,
      docScrollH: document.documentElement.scrollHeight,
      pageScrollsX: document.documentElement.scrollWidth > innerWidth,
      pageScrollsY: document.documentElement.scrollHeight > innerHeight
    };
    // what the hash actually managed to apply (a silent no-op is a harness bug)
    r.stateApplied = window.__AUDIT_STATE__ || null;
    // the row the hash put into its :hover declarations, with its real colours
    r.hoverRow = window.__AUDIT_HOVER_EL__ ? (function () {
      var el = window.__AUDIT_HOVER_EL__;
      var p = A.pair(el);
      p.rect = A.rect(el);
      p.inline = el.getAttribute('style');
      return p;
    })() : null;

    // base layer: which body font/colour actually wins (the CDN sheet loads last)
    r.base = (function () {
      var cs = getComputedStyle(document.body);
      return {
        bodyFont: cs.fontFamily,
        bodyColor: cs.color,
        bodySize: cs.fontSize,
        bodyLineHeight: cs.lineHeight,
        iconLabel: A.pair(document.querySelector('.desktop .icon span')),
        windowText: A.pair(document.querySelector('.window-content p, .window-content div'))
      };
    })();

    // ---- real inked text height (font-metric probe, not the line box) -------
    r.inkMetrics = (function () {
      try {
        var c = document.createElement('canvas').getContext('2d');
        if (!c) return null;
        function m(spec, txt) {
          c.font = spec;
          var t = c.measureText(txt);
          return { spec: spec, sample: txt,
                   ascent: Math.round(t.actualBoundingBoxAscent * 10) / 10,
                   descent: Math.round(t.actualBoundingBoxDescent * 10) / 10 };
        }
        return [m('11px VT323', 'Name:'), m('12px VT323', 'Name:'),
                m('14px VT323', 'About Me'), m('14px Arial', 'About Me'),
                m('12px Arial', 'About Me'), m('11px Arial', 'About Me')];
      } catch (e) {
        return null;
      }
    })();

    var d = document.querySelector('.desktop');
    if (d) {
      var ds = getComputedStyle(d);
      r.desktop = {
        rect: A.rect(d), overflowY: ds.overflowY, gap: ds.gap, padding: ds.padding,
        clientH: d.clientHeight, scrollH: d.scrollHeight,
        innerScroll: d.scrollHeight > d.clientHeight + 1
      };
    }

    var icons = [].slice.call(document.querySelectorAll('.desktop .icon'));
    var xs = icons.map(function (i) { return Math.round(i.getBoundingClientRect().x); });
    var counts = {};
    xs.forEach(function (x) { counts[x] = (counts[x] || 0) + 1; });
    r.icons = {
      count: icons.length,
      columns: Object.keys(counts).length,
      rowsPerColumn: Object.keys(counts).map(function (k) { return counts[k]; }),
      labelStyle: icons[0] ? A.pair(icons[0].querySelector('span')) : null,
      sample: icons.map(function (i) {
        var img = i.querySelector('img'), sp = i.querySelector('span');
        return {
          label: A.text(i), rect: A.rect(i),
          imgRendered: img ? A.rect(img).w : null,
          imgNatural: img && img.naturalWidth ? img.naturalWidth : null,
          upscale: img && img.naturalWidth ? +(A.rect(img).w / img.naturalWidth).toFixed(2) : null,
          src: img ? img.getAttribute('src') : null
        };
      })
    };

    var scale = {};
    [].slice.call(document.querySelectorAll('body *')).forEach(function (el) {
      var hasText = [].slice.call(el.childNodes).some(function (n) { return n.nodeType === 3 && n.textContent.trim(); });
      if (!hasText) return;
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || !el.getClientRects().length) return;
      var key = cs.fontFamily.split(',')[0].replace(/["']/g, '') + ' ' + cs.fontSize + ' ' + cs.fontWeight;
      if (!scale[key]) scale[key] = { spec: key, count: 0, example: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '') };
      scale[key].count++;
    });
    r.typeScale = Object.keys(scale).map(function (k) { return scale[k]; })
      .sort(function (a, b) { return parseFloat(b.spec.split(' ')[1]) - parseFloat(a.spec.split(' ')[1]); });

    r.contrast = {
      iconLabel: icons[0] ? A.pair(icons[0].querySelector('span')) : null,
      taskbarClock: A.pair(document.querySelector('.taskbar-clock')),
      startButton: A.pair(document.querySelector('.start-button')),
      startMenuItem: A.pair(document.querySelector('.start-menu a')),
      windowBody: A.pair(document.querySelector('.window .window-content p')),
      cardHeading: A.pair(document.querySelector('.project-card h3')),
      cardBody: A.pair(document.querySelector('.project-card p')),
      cardReq: A.pair(document.querySelector('.project-card .requirements')),
      cardLink: A.pair(document.querySelector('.project-card a')),
      formLabel: A.pair(document.querySelector('.form-group label')),
      titleBar: A.pair(document.querySelector('.title-bar-text'))
    };

    // links that fall back to the UA palette (blue / purple-on-visited)
    r.uaLinkColors = (function () {
      var out = [];
      [].slice.call(document.querySelectorAll('a[href]')).forEach(function (a) {
        var c = getComputedStyle(a).color;
        if (c !== 'rgb(0, 0, 255)' && c !== 'rgb(128, 0, 128)') return;
        out.push({ color: c, cls: a.className || null, href: a.getAttribute('href'),
                   text: A.text(a).slice(0, 24) });
      });
      return { count: out.length,
               blue: out.filter(function (x) { return x.color === 'rgb(0, 0, 255)'; }).length,
               purple: out.filter(function (x) { return x.color === 'rgb(128, 0, 128)'; }).length,
               sample: out.slice(0, 8) };
    })();

    // exact declaration text of the hover rules that reference --window-header
    r.hoverDecl = (function () {
      var out = [];
      for (var i = 0; i < document.styleSheets.length; i++) {
        var rules;
        try { rules = document.styleSheets[i].cssRules; } catch (e) { continue; }
        if (!rules) continue;
        (function walk(list) {
          for (var j = 0; j < list.length; j++) {
            var rr = list[j];
            if (typeof rr.selectorText === 'string') {
              if (rr.style && /window-header/.test(rr.style.cssText)) {
                out.push({ selector: rr.selectorText, css: rr.style.cssText });
              }
              if (rr.cssRules && rr.cssRules.length) walk(rr.cssRules);
              continue;
            }
            if (rr.cssRules) walk(rr.cssRules);
          }
        })(rules);
      }
      return out;
    })();

    // prove the browser behaviour of var() on an undefined custom property
    r.varProbe = (function () {
      var st = document.createElement('style');
      st.textContent = '.audit-probe{background-color:var(--probe-never-defined);color:rgb(1,2,3)}';
      document.head.appendChild(st);
      var d = document.createElement('div');
      d.className = 'audit-probe';
      document.body.appendChild(d);
      var bg = getComputedStyle(d).backgroundColor, fg = getComputedStyle(d).color;
      var tok = getComputedStyle(document.documentElement).getPropertyValue('--probe-never-defined');
      d.remove(); st.remove();
      return { computedBackground: bg, computedColor: fg, tokenValue: tok };
    })();

    r.chain = (function () {
      var el = document.querySelector('.title-bar-text'), out = [];
      while (el && el.nodeType === 1 && out.length < 6) {
        var cs = getComputedStyle(el);
        out.push({ el: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '') + (el.id ? '#' + el.id : ''),
                   bg: cs.backgroundColor, color: cs.color, display: cs.display });
        el = el.parentElement;
      }
      return out;
    })();

    r.css = A.cssScan();

    r.openWindows = [].slice.call(document.querySelectorAll('body > .window, body > section.window')).map(function (w) {
      var cs = getComputedStyle(w);
      if (cs.display === 'none') return null;
      var b = A.rect(w), c = w.querySelector('.window-content');
      return {
        id: w.id, rect: b,
        fitsViewportX: b.x >= -1 && b.x + b.w <= innerWidth + 1,
        fitsViewportY: b.y >= -1 && b.y + b.h <= innerHeight + 1,
        content: c ? { client: c.clientHeight, scroll: c.scrollHeight, clipped: c.scrollHeight > c.clientHeight + 1 } : null
      };
    }).filter(Boolean);

    if (innerWidth <= 768) {
      r.smallTargets = [].slice.call(document.querySelectorAll('a, button, [role="tab"], input, textarea')).filter(function (el) {
        var b = el.getBoundingClientRect();
        if (!b.width || !b.height) return false;
        return b.width < 44 || b.height < 44;
      }).map(function (el) {
        var b = A.rect(el);
        return {
          el: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className ? '.' + String(el.className).split(' ')[0] : ''),
          text: A.text(el), w: b.w, h: b.h
        };
      }).slice(0, 40);
    }

    // start menu (only meaningful when open)
    var sm = document.querySelector('.start-menu');
    if (sm && getComputedStyle(sm).display !== 'none') {
      var smItems = [].slice.call(sm.querySelectorAll('a'));
      r.startMenu = {
        rect: A.rect(sm),
        width: getComputedStyle(sm).width,
        itemCount: smItems.length,
        itemHeights: smItems.map(function (a) { return A.rect(a).h; }),
        fontPx: smItems[0] ? getComputedStyle(smItems[0]).fontSize : null,
        iconPx: smItems[0] && smItems[0].querySelector('img, .blank-icon')
          ? A.rect(smItems[0].querySelector('img, .blank-icon')).w : null,
        fitsViewport: A.rect(sm).y >= 0 && A.rect(sm).h + 40 <= innerHeight + 1,
        scrolls: sm.scrollHeight > sm.clientHeight + 1
      };
    }

    // desktop label clipping
    r.labelClipping = [].slice.call(document.querySelectorAll('.desktop .icon')).map(function (i) {
      var sp = i.querySelector('span');
      if (!sp) return null;
      return { label: A.text(i), overflows: sp.scrollHeight > sp.clientHeight + 1 || sp.scrollWidth > sp.clientWidth + 1,
               lines: Math.round(sp.getBoundingClientRect().height / (parseFloat(getComputedStyle(sp).lineHeight) || 1)) };
    }).filter(function (x) { return x && x.overflows; });

    var dock = document.querySelector('.dock'), tb = document.querySelector('.taskbar');
    r.taskbar = {
      rect: tb ? A.rect(tb) : null,
      dockOverflows: dock ? dock.scrollWidth > dock.clientWidth + 1 : null,
      dockScrollW: dock ? dock.scrollWidth : null,
      dockClientW: dock ? dock.clientWidth : null,
      startButton: document.querySelector('.start-button') ? A.rect(document.querySelector('.start-button')) : null,
      clock: document.querySelector('.taskbar-clock') ? A.rect(document.querySelector('.taskbar-clock')) : null
    };

    r.fonts = {
      vt323Loaded: document.fonts ? document.fonts.check('14px VT323') : null,
      pixelLoaded: document.fonts ? document.fonts.check('11px "Pixelated MS Sans Serif"') : null,
      pixelBoldLoaded: document.fonts ? document.fonts.check('700 11px "Pixelated MS Sans Serif"') : null,
      status: document.fonts ? document.fonts.status : null,
      count: document.fonts ? document.fonts.size : null
    };

    // Does the pixel face actually render, or is Arial standing in for it?
    // measureText falls back silently, so compare widths against Arial.
    r.fontProbe = (function () {
      try {
        var c = document.createElement('canvas').getContext('2d');
        if (!c) return null;
        function w(spec) { c.font = spec; return Math.round(c.measureText('Shut Down Windows').width * 100) / 100; }
        var faces = [];
        if (document.fonts && document.fonts.forEach) {
          document.fonts.forEach(function (f) {
            faces.push({ family: f.family, weight: f.weight, status: f.status });
          });
        }
        var pixel = w('11px "Pixelated MS Sans Serif"'), arial = w('11px Arial');
        return {
          sample: 'Shut Down Windows',
          pixelWidth: pixel, arialWidth: arial,
          pixelDiffersFromArial: pixel !== arial,
          vt323Width: w('14px VT323'),
          faces: faces
        };
      } catch (e) {
        return null;
      }
    })();

    // ---- interaction affordances -------------------------------------------
    // Does a :hover rule really reach this element?  Strip :hover from each
    // selector of a comma list and match the remainder against the live node,
    // so a rule for a class nothing carries (".folder-icon:hover") is not
    // mistaken for feedback on ".icon".
    function hoverRulesFor(el) {
      var hits = [];
      if (!el) return hits;
      for (var i = 0; i < document.styleSheets.length; i++) {
        var rules;
        try { rules = document.styleSheets[i].cssRules; } catch (e) { continue; }
        if (!rules) continue;
        (function walk(list) {
          for (var j = 0; j < list.length; j++) {
            var rr = list[j];
            if (typeof rr.selectorText === 'string' && rr.style && /:hover/.test(rr.selectorText)) {
              rr.selectorText.split(',').forEach(function (sel) {
                var base = sel.replace(/:hover/g, '').trim(), m = false;
                if (!base) return;
                try { m = el.matches(base); } catch (e) { m = false; }
                if (m) hits.push({ selector: sel.trim(), css: rr.style.cssText });
              });
            }
            if (rr.cssRules) walk(rr.cssRules);
          }
        })(rules);
      }
      return hits;
    }

    r.affordance = (function () {
      var icon = document.querySelector('.desktop .icon');
      var hoverHits = hoverRulesFor(icon);
      var out = {
        iconHasHoverRule: hoverHits.length > 0,
        iconHoverRules: hoverHits,
        iconTransition: icon ? getComputedStyle(icon).transition : null,
        iconCursor: icon ? getComputedStyle(icon).cursor : null,
        iconFocusOutline: icon ? getComputedStyle(icon).outlineStyle : null,
        focusRule: null,
        focusRingColor: null,
        focusRingContrast: null
      };
      // the site declares exactly one focus style; read it back out of the CSSOM
      for (var i = 0; i < document.styleSheets.length && !out.focusRule; i++) {
        var rules;
        try { rules = document.styleSheets[i].cssRules; } catch (e) { continue; }
        if (!rules) continue;
        (function walk(list) {
          for (var j = 0; j < list.length; j++) {
            var rr = list[j];
            if (typeof rr.selectorText === 'string') {
              if (/focus-visible/.test(rr.selectorText) && rr.style && rr.style.outline) {
                out.focusRule = { selector: rr.selectorText, css: rr.style.cssText };
                var m = rr.style.outline.match(/(#[0-9a-f]{3,6}|rgba?\([^)]+\))/i);
                var fg = m ? A.parse(m[1]) : null;
                var bg = A.parse(getComputedStyle(document.body).backgroundColor);
                if (fg && bg) {
                  out.focusRingColor = A.hex([fg.r, fg.g, fg.b]);
                  out.focusRingContrast = A.contrast(fg, bg);
                }
              }
              if (rr.cssRules && rr.cssRules.length) walk(rr.cssRules);
              continue;
            }
            if (rr.cssRules) walk(rr.cssRules);
          }
        })(rules);
      }
      return out;
    })();

    // ---- real inked text height (VT323 x-height is tiny) --------------------
    r.inkedText = (function () {
      var sp = document.querySelector('.desktop .icon span');
      if (!sp) return null;
      var range = document.createRange();
      range.selectNodeContents(sp);
      var box = range.getBoundingClientRect(), cs = getComputedStyle(sp);
      return {
        fontSize: cs.fontSize, lineHeight: cs.lineHeight,
        boxHeight: Math.round(box.height * 10) / 10,
        ratioOfFontSize: Math.round(box.height / parseFloat(cs.fontSize) * 100) / 100
      };
    })();

    // ---- title-bar controls: real hit area, per open window ----------------
    r.windowControls = (function () {
      var out = [];
      [].slice.call(document.querySelectorAll('.window')).forEach(function (w) {
        if (getComputedStyle(w).display === 'none' || !w.getClientRects().length) return;
        [].slice.call(w.querySelectorAll('.title-bar-controls button')).forEach(function (b) {
          var q = A.rect(b);
          if (!q.w || !q.h) return;
          out.push({ window: w.id || null, cls: b.className,
                     label: b.getAttribute('aria-label'), w: q.w, h: q.h });
        });
      });
      return out.slice(0, 12);
    })();

    // ---- contact form fields ----------------------------------------------
    r.formFields = (function () {
      var w = document.getElementById('contactWindow');
      if (!w) return null;
      var vis = getComputedStyle(w).display !== 'none';
      if (!vis) return { open: false };
      return {
        open: true,
        labels: [].slice.call(w.querySelectorAll('label')).map(function (l) {
          var cs = getComputedStyle(l);
          return { text: A.text(l).slice(0, 18), size: cs.fontSize, family: cs.fontFamily.split(',')[0] };
        }),
        fields: [].slice.call(w.querySelectorAll('input, textarea, select, button')).map(function (f) {
          var q = A.rect(f), cs = getComputedStyle(f);
          return { tag: f.tagName.toLowerCase(), type: f.type || '', w: q.w, h: q.h,
                   ariaLabel: f.getAttribute('aria-label'),
                   describedBy: !!f.getAttribute('aria-describedby'),
                   size: cs.fontSize };
        })
      };
    })();

    // ---- colour census ----------------------------------------------------
    r.colors = (function () {
      var seenFg = {}, seenBg = {};
      [].slice.call(document.querySelectorAll('body *')).slice(0, 900).forEach(function (el) {
        var cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        if (el.textContent && el.children.length === 0) seenFg[cs.color] = (seenFg[cs.color] || 0) + 1;
        var b = cs.backgroundColor;
        if (b && b !== 'rgba(0, 0, 0, 0)') seenBg[b] = (seenBg[b] || 0) + 1;
      });
      function top(o, n) {
        return Object.keys(o).sort(function (a, b) { return o[b] - o[a]; }).slice(0, n)
          .map(function (k) { return { v: k, n: o[k] }; });
      }
      return { fg: top(seenFg, 12), bg: top(seenBg, 12),
               fgCount: Object.keys(seenFg).length, bgCount: Object.keys(seenBg).length };
    })();

    // ---- heading + alt structure ------------------------------------------
    r.semantics = (function () {
      var hs = [].slice.call(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).map(function (h) {
        return { tag: h.tagName, text: A.text(h).slice(0, 40), hidden: !h.offsetParent };
      });
      var imgs = [].slice.call(document.querySelectorAll('img'));
      return {
        headings: hs.slice(0, 14), headingCount: hs.length,
        h1s: hs.filter(function (h) { return h.tag === 'H1'; }).length,
        imgTotal: imgs.length,
        imgEmptyAlt: imgs.filter(function (i) { return i.getAttribute('alt') === ''; }).length,
        imgNoAlt: imgs.filter(function (i) { return !i.hasAttribute('alt'); }).length,
        imgAltDupOfText: imgs.filter(function (i) {
          var lb = i.parentElement && i.parentElement.querySelector('span');
          return lb && i.alt && i.alt.trim().toLowerCase() === A.text(lb).trim().toLowerCase();
        }).length
      };
    })();

    var out = document.createElement('pre');
    out.id = '__AUDIT__';
    out.textContent = JSON.stringify(r, null, 1);
    document.body.appendChild(out);
    document.title = '__AUDIT_DONE__';
  }

  /* The state named in the hash (open window, synthetic hover) is applied by
     inject-helpers.js on load for both modes; here we only wait for it to
     settle, then measure. Clicking again would toggle the window shut. */
  function act() {
    if (!location.hash) return report();
    setTimeout(report, 700);
  }

  window.addEventListener('load', function () { setTimeout(act, 800); });
})();
