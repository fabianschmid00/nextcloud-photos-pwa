// Fotos PWA helper.
// 1) Test hook: localStorage.fpTest = "<top>,<bottom>" simulates iPhone safe areas in a normal browser.
// 2) In the real home-screen app it reports layout measurements once per start (debugging).
(function () {
  var r = document.documentElement;
  try {
    var t = localStorage.getItem('fpTest');
    if (t) {
      var p = t.split(',');
      r.classList.add('fp-test');
      r.style.setProperty('--fp-sat', (parseInt(p[0], 10) || 0) + 'px');
      r.style.setProperty('--fp-sab', (parseInt(p[1], 10) || 0) + 'px');
      if (p[2]) r.style.setProperty('--fp-gap', (parseInt(p[2], 10) || 0) + 'px');
    }
  } catch (e) {}
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  var inner0 = innerHeight, resizes = [];
  addEventListener('resize', function () { resizes.push([Math.round(performance.now()), innerHeight]); });
  if (!/iPhone|iPad/.test(navigator.userAgent)) return;
  function send(m) {
    var fd = new FormData(); fd.append('m', JSON.stringify(m));
    var url = (window.OC && OC.generateUrl) ? OC.generateUrl('/apps/fotopwa/metrics') : '/index.php/apps/fotopwa/metrics';
    var tok = (window.OC && OC.requestToken) || document.head.getAttribute('data-requesttoken') || '';
    try { fetch(url, { method: 'POST', body: fd, headers: { requesttoken: tok }, credentials: 'same-origin' }); } catch (e) {}
  }
  var sent = 0;
  setTimeout(function report() {
    try {
      var probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;top:0;left:0;width:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);visibility:hidden';
      document.body.appendChild(probe);
      var cs = getComputedStyle(probe);
      var rect = function (s) { var e = document.querySelector(s); if (!e) return null; var b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), Math.round(b.height)]; };
      var m = {
        standalone: !!standalone, navStandalone: !!navigator.standalone, mq: window.matchMedia ? matchMedia('(display-mode: standalone)').matches : null, path: location.pathname,
        ua: navigator.userAgent.slice(0, 120), inner: [innerWidth, innerHeight], screen: [screen.width, screen.height],
        vv: window.visualViewport ? [Math.round(visualViewport.width), Math.round(visualViewport.height)] : null,
        docH: r.clientHeight, inner0: inner0, resizes: resizes.slice(0, 10), sat: cs.paddingTop, sab: cs.paddingBottom,
        html: rect('html'), body: rect('body'), content: rect('#content'), nav: rect('#mobile-nav'),
        navInner: rect('#mobile-nav > *'), header: rect('#header'),
        viewports: Array.prototype.map.call(document.querySelectorAll('meta[name=viewport]'), function (x) { return x.content; })
      };
      send(m);
    } catch (e) { send({ error: String(e) }); }
    if (++sent < 2) setTimeout(report, 6000);
  }, 2500);
})();
