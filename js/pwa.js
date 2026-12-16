// Memories page helper: test hook localStorage.fpTest = "<top>,<bottom>" simulates iPhone safe areas in a desktop browser.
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
})();
