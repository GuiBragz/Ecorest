(() => {
  'use strict';
  document.getElementById('year').textContent = new Date().getFullYear();
  const config = window.ECOREST_CONFIG || {};
  const url = typeof config.apkUrl === 'string' ? config.apkUrl.trim() : '';
  const version = typeof config.apkVersion === 'string' ? config.apkVersion.trim() : '';

  document.querySelectorAll('[data-apk-download]').forEach((button) => {
    const label = button.querySelector('[data-download-label]');
    if (!url) {
      button.removeAttribute('href');
      button.setAttribute('aria-disabled', 'true');
      button.setAttribute('aria-label', 'Download do APK disponível em breve');
      if (label) label.textContent = 'APK em breve';
      // An anchor with no href is not keyboard focusable unless explicitly enabled.
      button.tabIndex = -1;
      return;
    }
    button.href = url;
    button.setAttribute('download', 'EcoRest.apk');
    button.setAttribute('aria-disabled', 'false');
    button.removeAttribute('aria-label');
    button.removeAttribute('tabindex');
    if (label) label.textContent = version ? `Baixar EcoRest v${version}` : 'Baixar EcoRest (APK)';
  });
})();
