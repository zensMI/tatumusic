(function () {
  try {
    var theme = localStorage.getItem('tatumusic_theme');
    var dark =
      theme === 'dark' ||
      (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {}
})();
