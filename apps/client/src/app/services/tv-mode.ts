export function isTvMode(): boolean {
  const userAgent = navigator.userAgent.toLowerCase();
  const tvUserAgent = /(smart-tv|smarttv|hbbtv|appletv|googletv|android tv|aftb|aftm|afts|aftt|dtv|netcast|viera|tizen|web0s|webos|bravia)/;
  const largeViewport = Math.max(window.innerWidth, window.innerHeight) >= 1280
    && Math.min(window.innerWidth, window.innerHeight) >= 720;

  return tvUserAgent.test(userAgent)
    || (userAgent.includes('android') && largeViewport && !navigator.maxTouchPoints);
}
