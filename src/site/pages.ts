interface SitePage {
  readonly name: string;
  readonly href: string;
}

/** All pages, in the order of the top bar. From the root, because the page for lost addresses can be anywhere. */
export const SITE_PAGES: readonly SitePage[] = [
  { name: 'Home', href: '/' },
  { name: 'Gallery', href: '/gallery.html' },
  { name: 'App', href: '/app.html' },
  { name: 'Tutorial', href: '/tutorial.html' },
  { name: 'Docs', href: '/docs.html' },
  { name: 'Changelog', href: '/changelog.html' },
];
