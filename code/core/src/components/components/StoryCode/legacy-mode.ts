import { StringStream } from '@codemirror/streamparser';

import { type CodeKind, kindClass } from './code-colours.ts';
import type { Piece } from './highlight.ts';

const INDENT = 2;

// The kind of each style a mode gives a token, as `StreamLanguage` reads those styles.
const KINDS = new Map<string, CodeKind>([
  ['keyword', 'keyword'],
  ['header', 'keyword'],
  ['atom', 'static'],
  ['number', 'static'],
  ['def', 'definition'],
  ['builtin', 'definition'],
  ['property', 'property'],
  ['attribute', 'property'],
  ['string', 'string'],
  ['string-2', 'string'],
  ['link', 'string'],
  ['tag', 'tag'],
  ['comment', 'comment'],
  ['quote', 'comment'],
]);

/** A mode of `@codemirror/legacy-modes`, as far as it is read here. */
export interface StreamMode<State> {
  startState?: (indentUnit: number) => State;
  token: (stream: StringStream, state: State) => string | null;
  blankLine?: (state: State, indentUnit: number) => void;
}

// The lines of `code` as the pieces `mode` tells apart. `StreamLanguage` reads a mode too, but
// brings the editor with it.
export function modeLines<State>(mode: StreamMode<State>, code: string): Piece[][] {
  const state = mode.startState?.(INDENT) ?? (true as State);
  return code.split('\n').map((line) => {
    if (line === '') {
      mode.blankLine?.(state, INDENT);
    }
    const stream = new StringStream(line, INDENT, INDENT);
    const pieces: Piece[] = [];
    while (!stream.eol()) {
      const style = mode.token(stream, state);
      // A mode that read nothing would be asked again forever.
      if (stream.pos === stream.start) {
        stream.next();
      }
      const kind = style
        ?.split(' ')
        .map((name) => KINDS.get(name))
        .find(Boolean);
      const piece = {
        text: line.slice(stream.start, stream.pos),
        kind: kind ? kindClass(kind) : '',
      };
      const last = pieces.at(-1);
      if (last?.kind === piece.kind) {
        last.text += piece.text;
      } else {
        pieces.push(piece);
      }
      stream.start = stream.pos;
    }
    return pieces;
  });
}
