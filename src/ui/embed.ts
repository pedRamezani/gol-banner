/** What to paste into another page to show the banner there, in the shape of its picture. */
export function embedCode(
  url: string,
  title: string,
  picture: { readonly width: number; readonly height: number },
): string {
  // Where the colour schemes of a page and its frame differ, browsers paint the frame opaque.
  const style = [
    'width: 100%',
    `aspect-ratio: ${String(picture.width)} / ${String(picture.height)}`,
    'border: 0',
    'color-scheme: light',
  ].join('; ');
  return `<iframe src="${escape(url)}" title="${escape(title)}" style="${style}" allowfullscreen></iframe>`;
}

function escape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
