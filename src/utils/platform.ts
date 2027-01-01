export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** LINE's in-app browser, which cannot add pages to the home screen. */
export function isLineBrowser(): boolean {
  return /\bLine\//.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches;
}

const desktopQuery = window.matchMedia("(min-width: 900px)");

export function isDesktop(): boolean {
  return desktopQuery.matches;
}
