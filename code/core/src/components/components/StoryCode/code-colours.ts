type Pair = readonly [light: string, dark: string];

export const CODE_COLOUR: Pair = ['#24292e', '#ffffff'];
export const CODE_BACKGROUND: Pair = ['#ffffff', '#16181d'];

// Few kinds on purpose, the ones a reader tells apart; everything else has the colour of code.
export const KIND_COLOURS = {
  comment: ['#6a737d', '#757575'],
  keyword: ['#d73a49', '#77b7d7'],
  // An element of the platform: `<button>`.
  tag: ['#22863a', '#dfab5c'],
  // A name that is called or drawn: a function, a component.
  definition: ['#6f42c1', '#86d9ca'],
  // A name inside something: a prop, a key, a member.
  property: ['#005cc5', '#77b7d7'],
  static: ['#032f62', '#c64640'],
  string: ['#032f62', '#977cdc'],
} as const satisfies Record<string, Pair>;

export type CodeKind = keyof typeof KIND_COLOURS;

export const kindClass = (kind: CodeKind) => `sb-code-${kind}`;

// The `color-scheme` where the code stands picks one of the two.
export const lightDark = ([light, dark]: Pair) => `light-dark(${light}, ${dark})`;
