(function () {
  var key = 'kc-demo-theme';
  var root = document.documentElement;
  try {
    var stored = localStorage.getItem(key);
    if (stored === 'dark') {
      root.classList.add('dark');
    } else if (stored === 'light') {
      root.classList.remove('dark');
    } else if (
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      root.classList.add('dark');
    }
  } catch (_err) {
    // Ignore storage errors in restricted contexts.
  }
})();
