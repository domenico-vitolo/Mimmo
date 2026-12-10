/**
 * Redirect when running as an installed iPhone app, popup elsewhere (TDD §10.2):
 * popups are unreliable inside the iOS home-screen app.
 */
export function prefersRedirect(
  matchMedia: (query: string) => { matches: boolean } = (q) => window.matchMedia(q),
  nav: { standalone?: boolean } = navigator as Navigator & { standalone?: boolean },
): boolean {
  return matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
}
