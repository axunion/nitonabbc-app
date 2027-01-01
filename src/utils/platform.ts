/** LINE's in-app browser, where members normally open the app. */
export function isLineBrowser(): boolean {
  return /\bLine\//.test(navigator.userAgent);
}

const desktopQuery = window.matchMedia("(min-width: 900px)");

export function isDesktop(): boolean {
  return desktopQuery.matches;
}
