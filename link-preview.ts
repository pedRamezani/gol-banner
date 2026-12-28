import type { Plugin } from 'vite';

/**
 * Adds the picture for shared links. Chat apps only take full addresses, so without the
 * address of the site there is no picture. There is no `og:url` either: some apps link to
 * it instead of the shared link, which would lose the settings after the #.
 */
export function linkPreview(site: string | undefined): Plugin {
  const meta = (attrs: Record<string, string>) => ({ tag: 'meta', attrs }) as const;
  return {
    name: 'link-preview',
    transformIndexHtml: () => {
      if (!site) return [];
      const image = new URL('preview.png', site.replace(/\/*$/, '/')).href;
      return [
        meta({ property: 'og:image', content: image }),
        meta({ property: 'og:image:width', content: '1200' }),
        meta({ property: 'og:image:height', content: '630' }),
        meta({
          property: 'og:image:alt',
          content:
            'The words “Hello Life” on a tape of spaceships, with the machine that prints them.',
        }),
        meta({ name: 'twitter:card', content: 'summary_large_image' }),
      ];
    },
  };
}
