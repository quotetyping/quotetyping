export const icon = (back: string, ring: string, tail: string): string =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
  `<rect width="32" height="32" rx="7" fill="${back}"/>` +
  '<g fill="none" stroke-width="4.2" stroke-linecap="round" transform="translate(1.25 1.25) scale(.92)">' +
  `<circle cx="14.5" cy="14.5" r="9.5" stroke="${ring}"/>` +
  `<path d="M19.5 19.5 27 27" stroke="${tail}"/></g></svg>`;

export function paintTab(): void {
  const style = getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue(`--${name}`).trim();
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (link)
    link.href = `data:image/svg+xml,${encodeURIComponent(icon(color('side'), color('main'), color('hi')))}`;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color('bg'));
}
