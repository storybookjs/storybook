/**
 * Where `markup` leaves a tag or the quote of an attribute open, as markup typed key by key does for
 * a moment, or -1. A browser draws what follows such a place into the tag: a tag is open when
 * another starts before it ends. A quote typed halfway can close at a later quote, so where the open
 * tag has a quote a tag starts in, that is where it was opened. A comment, and the text of a script,
 * a style, a textarea or a title, are no markup.
 */
export function openMarkupAt(markup: string): number {
  let tag = -1;
  let quote = -1;
  let first = -1;
  const opened = (at: number) => (first === -1 ? at : first);
  for (let at = 0; at < markup.length; at++) {
    const char = markup[at];
    const starts = char === '<' && /[a-z/]/i.test(markup[at + 1] ?? '');
    if (quote !== -1) {
      first = starts && first === -1 ? quote : first;
      quote = char === markup[quote] ? -1 : quote;
    } else if (tag === -1) {
      if (markup.startsWith('<!--', at)) {
        const end = markup.indexOf('-->', at + 4);
        if (end === -1) {
          return at;
        }
        at = end + 2;
      } else if (starts) {
        tag = at;
      }
    } else if (starts) {
      return opened(tag);
    } else if (char === '"' || char === "'") {
      quote = at;
    } else if (char === '>') {
      const raw = /^<(script|style|textarea|title)(?=[\s/>])/i.exec(markup.slice(tag))?.[1];
      tag = -1;
      first = -1;
      if (raw) {
        const end = markup.toLowerCase().indexOf(`</${raw.toLowerCase()}`, at);
        at = end === -1 ? markup.length : end - 1;
      }
    }
  }
  return quote !== -1 ? opened(quote) : tag === -1 ? -1 : opened(tag);
}

/**
 * Why markup that leaves a tag or a quote open does not compile, which a renderer's `renderFromCode`
 * throws, on the line of `code` the place `offset` is in where that is known.
 */
export function stillOpen(code: string, offset: number | undefined) {
  return Object.assign(new SyntaxError('A tag or the quote of an attribute is still open.'), {
    ...(offset !== undefined && { codeLine: code.slice(0, offset).split('\n').length }),
  });
}
