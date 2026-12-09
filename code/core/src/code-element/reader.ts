import type { SyntaxNode, Tree } from '@lezer/common';

import type {
  AttributeReading,
  CodeDialect,
  CodeElement,
  CodeLanguage,
  CodeValue,
} from './types.ts';
import { componentOf } from './component.ts';
import { childrenOf, decodeEntities, readExpression } from './values.ts';

type Range = { from: number; to: number };

// What an attribute holds after its `=`: text, one expression, or code that is neither.
type Held = { text: string } | { expression: string } | { code: string };

// What the reader asks of a grammar: the tree of code, and what its nodes are called.
export interface Syntax {
  parse(code: string): Tree;
  // The tags that open an element, and what one holds: the `<` it starts with, its name, its
  // attributes, and the `>` or `/>` it ends with.
  tags: string[];
  start: string[];
  names: string[];
  attribute: string;
  end: string;
  selfClosingEnd: string;
  closeTag: string;
  // Which of two attributes that give the same prop counts.
  lastWins: boolean;
  // What code stands between, in a tag and between tags.
  brackets: readonly [open: string, close: string];
  held(value: SyntaxNode, code: string): Held;
  // Where the content of an element holds code, or nothing where it holds more than text and code.
  codeIn(content: SyntaxNode[], code: string): Range[] | undefined;
  // Whether the code is a function with parameters, in a grammar that has functions.
  takesArgs?(tree: Tree): boolean;
}

// Text as it reads between tags: its lines without the room around them.
const inline = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');

// What an attribute gives: the value its code writes out, and else its code.
function given({ holds, alone }: AttributeReading, held: Held | undefined): CodeValue {
  if (!held) {
    // A name alone says yes, unless it binds code or the dialect says what else it stands for.
    if (alone !== undefined) {
      return readExpression(alone);
    }
    return holds ? { code: '' } : { value: true };
  }
  if ('expression' in held) {
    return holds === 'code' ? { code: held.expression.trim() } : readExpression(held.expression);
  }
  const text = 'text' in held && holds !== 'code' ? decodeEntities(held.text) : undefined;
  if (text === undefined) {
    return { code: 'text' in held ? held.text : held.code };
  }
  return holds === 'expression' ? readExpression(text) : { value: text };
}

// A JSX escape with nothing but comments in it, as `{/* a note */}`, compiles to nothing, where the
// parser reads an empty expression in it as an error. The parser ends the escape before its `}`.
const emptyEscape = (code: string, node: SyntaxNode | null) => {
  const text = node?.name === 'JSXEscape' ? code.slice(node.from, node.to) : '';
  return (
    /^\{(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*)*\}?$/.test(text) &&
    (text.endsWith('}') || code[node!.to] === '}')
  );
};

export function createLanguage(syntax: Syntax, dialect: CodeDialect): CodeLanguage {
  const [open, close] = syntax.brackets;
  const between = dialect.content ?? 'children';
  const namesOf = (tag: string) => dialect.names?.(tag) ?? [tag];
  const { draws } = dialect;

  const isTag = (node: SyntaxNode) => syntax.tags.includes(node.name);

  const nameOf = (tag: SyntaxNode, code: string) => {
    const name = tag.firstChild?.nextSibling;
    return name && syntax.names.includes(name.name) ? code.slice(name.from, name.to) : undefined;
  };

  function tagAt(code: string, at: number) {
    const tree = syntax.parse(code);
    const tags = ([-1, 1] as const).flatMap((side) => {
      for (let node: SyntaxNode | null = tree.resolveInner(at, side); node; node = node.parent) {
        // An element is its tags and what is between them.
        const tag = isTag(node) ? node : node.firstChild;
        if (tag && isTag(tag) && nameOf(tag, code) !== undefined) {
          return [tag];
        }
      }
      return [];
    });
    // Of the element on either side of the place, the one inside the other.
    return tags.sort((a, b) => b.from - a.from)[0];
  }

  // The attributes of a tag by the prop each gives. Of two that give the same prop, one counts.
  function attributesOf(tag: SyntaxNode, code: string) {
    const attributes = new Map<string, { node: SyntaxNode; given: CodeValue }>();
    for (const node of childrenOf(tag)) {
      const [name, , value] = node.name === syntax.attribute ? childrenOf(node) : [];
      if (!name || value?.type.isError) {
        continue;
      }
      const reading = dialect.attribute(code.slice(name.from, name.to));
      if (reading && (syntax.lastWins || !attributes.has(reading.prop))) {
        const held = value && syntax.held(value, code);
        attributes.set(reading.prop, { node, given: given(reading, held) });
      }
    }
    return attributes;
  }

  function contentOf(tag: SyntaxNode, code: string) {
    const nodes: SyntaxNode[] = [];
    let node = tag.nextSibling;
    for (; node && node.name !== syntax.closeTag; node = node.nextSibling) {
      nodes.push(node);
    }
    // A tag that closes itself has no content, and neither has one whose closing tag is not there.
    if (!node) {
      return undefined;
    }
    const text = code.slice(tag.to, node.from);
    const trimmed = text.trim();
    const pieces = syntax.codeIn(nodes, code);
    const string = pieces?.length === 0 ? decodeEntities(inline(text)) : undefined;
    const value: CodeValue | undefined =
      string !== undefined
        ? string === ''
          ? undefined
          : { value: string }
        : pieces?.length === 1 && pieces[0].to - pieces[0].from === trimmed.length
          ? readExpression(trimmed.slice(open.length, -close.length))
          : { code: trimmed };
    return { from: tag.to, to: node.from, text, given: value };
  }

  function elementOf(tag: SyntaxNode, code: string): CodeElement {
    const content = contentOf(tag, code);
    return {
      name: nameOf(tag, code)!,
      at: tag.from,
      props: Object.fromEntries([
        ...Array.from(attributesOf(tag, code), ([prop, attribute]) => [prop, attribute.given]),
        ...(content?.given ? [[between, content.given]] : []),
      ]),
    };
  }

  // What the dialect prints, or nothing for a value its language has no code for.
  function printed(print: () => string) {
    try {
      return print();
    } catch (error) {
      // By name: a renderer may bundle its own copy of the error class.
      if (error instanceof Error && error.name === 'UnprintableArgError') {
        return undefined;
      }
      throw error;
    }
  }

  function attributeChange(tag: SyntaxNode, code: string, prop: string, value: unknown) {
    // No tag writes a name with room, a quote, a bracket, a `/` or an `=` in it.
    if (/[\s"'`<>{}/=]/.test(prop)) {
      return undefined;
    }
    const insert = value === undefined ? '' : printed(() => dialect.printAttribute(prop, value));
    const attribute = attributesOf(tag, code).get(prop)?.node;
    if (insert === undefined) {
      return undefined;
    }
    const isComment = (node: SyntaxNode) => node.name.endsWith('Comment');
    if (attribute) {
      const before = attribute.prevSibling!;
      return insert === ''
        ? // Out, with the room before it, which after a comment is what ends the comment.
          { from: isComment(before) ? attribute.from : before.to, to: attribute.to, insert }
        : { from: attribute.from, to: attribute.to, insert };
    }
    if (insert === '') {
      return undefined;
    }
    let last = tag.lastChild!.prevSibling!;
    while (isComment(last)) {
      last = last.prevSibling!;
    }
    // After what the tag has last, set off as that is: on a line of its own where the tag has an
    // attribute a line.
    const room = syntax.names.includes(last.name)
      ? ' '
      : code.slice(last.prevSibling!.to, last.from);
    return { from: last.to, to: last.to, insert: `${room.includes('\n') ? room : ' '}${insert}` };
  }

  function contentChange(tag: SyntaxNode, code: string, value: unknown) {
    const insert = value === undefined ? '' : printed(() => dialect.printChildren(value));
    if (insert === undefined) {
      return undefined;
    }
    const content = contentOf(tag, code);
    if (content) {
      // Elements and code between the tags are not a value to write over.
      if (content.given && 'code' in content.given) {
        return undefined;
      }
      // The room around the content stays: it is how the code is laid out.
      const { text } = content;
      const from = content.from + text.length - text.trimStart().length;
      const to = content.to - (text.length - text.trimEnd().length);
      return { from, to: Math.max(from, to), insert };
    }
    // A tag that closes itself gets a closing tag, once there is something to close around.
    const end = tag.lastChild!;
    if (end.name !== syntax.selfClosingEnd || insert === '') {
      return undefined;
    }
    return {
      from: end.prevSibling!.to,
      to: end.to,
      insert: `>${insert}</${nameOf(tag, code)}>`,
    };
  }

  return {
    elementAt(code, at) {
      const tag = tagAt(code, at);
      return tag && elementOf(tag, code);
    },
    firstElement(code, name) {
      const cursor = syntax.parse(code).cursor();
      do {
        const tag = syntax.tags.includes(cursor.name) ? nameOf(cursor.node, code) : undefined;
        if (tag === undefined) {
          continue;
        }
        // Where a tag alone says which component it draws, nothing else of the element is read.
        if (name === undefined || (!draws && namesOf(tag).includes(name))) {
          return elementOf(cursor.node, code);
        }
        const element = draws && elementOf(cursor.node, code);
        if (element && draws(element, name)) {
          return element;
        }
      } while (cursor.next());
      return undefined;
    },
    tagNames(code) {
      const names = new Set<string>();
      const cursor = syntax.parse(code).cursor();
      do {
        const name = isTag(cursor.node) ? nameOf(cursor.node, code) : undefined;
        if (name !== undefined) {
          names.add(name);
        }
      } while (cursor.next());
      return [...names];
    },
    withProp(code, at, prop, value) {
      const tag = tagAt(code, at);
      // A tag that is still being typed has no `>` yet, and nothing is written into it.
      const end = tag?.lastChild?.name;
      if (!tag || (end !== syntax.end && end !== syntax.selfClosingEnd)) {
        return undefined;
      }
      const change =
        prop === between
          ? contentChange(tag, code, value)
          : attributeChange(tag, code, prop, value);
      const written = change && code.slice(0, change.from) + change.insert + code.slice(change.to);
      if (written === undefined || written === code) {
        return undefined;
      }
      // A prop that is taken out is out wherever the tag has it.
      return value === undefined ? (this.withProp(written, at, prop, value) ?? written) : written;
    },
    takesArgs: (code) => Boolean(syntax.takesArgs?.(syntax.parse(code))),
    reads(code) {
      let whole = true;
      syntax.parse(code).iterate({
        enter: (node) => {
          whole &&= !node.type.isError || emptyEscape(code, node.node.parent);
          return whole;
        },
      });
      return whole;
    },
    flags: dialect.attribute('flag')?.alone === undefined,
    placeAt(code, at) {
      const node = syntax.parse(code).resolveInner(at, -1);
      if (syntax.start.includes(node.name) && code.slice(node.from, at) === '<') {
        return { writes: 'tag', from: at };
      }
      let tag: SyntaxNode | null = node;
      while (tag && !isTag(tag)) {
        tag = tag.parent;
      }
      const name = tag?.firstChild?.nextSibling;
      if (!tag || !name || !syntax.names.includes(name.name) || at < name.from) {
        return undefined;
      }
      if (at <= name.to) {
        return { writes: 'tag', from: name.from };
      }
      const element = elementOf(tag, code);
      // In the room between the attributes, which a name that may still get a value runs into.
      const alone = node.name === syntax.attribute && !node.firstChild?.nextSibling;
      if (isTag(node) || alone) {
        return { writes: 'prop', from: at, element, prop: '' };
      }
      const [attribute, , value] =
        node.parent?.name === syntax.attribute ? childrenOf(node.parent) : [];
      const written = attribute && code.slice(attribute.from, attribute.to);
      const reading = written === undefined ? undefined : dialect.attribute(written);
      if (node.from === attribute?.from) {
        return reading?.prop === written
          ? { writes: 'prop', from: node.from, element, prop: written }
          : undefined;
      }
      const quote = code[node.from];
      const closed = node.to - node.from > 1 && code[node.to - 1] === quote;
      // Text between quotes, and not after the closing one.
      return node.from === value?.from &&
        reading &&
        !reading.holds &&
        `'"`.includes(quote) &&
        'text' in syntax.held(node, code) &&
        !(at === node.to && closed)
        ? { writes: 'text', from: node.from + 1, element, prop: reading.prop }
        : undefined;
    },
    openProp: (prop, holds) =>
      (holds !== 'text' && dialect.openAttribute?.(prop, holds)) || [`${prop}="`, '"'],
    content: between,
    component: (element, names) => componentOf(element, names, dialect),
    head: (element, name) => (name !== undefined && dialect.head?.(element, name)) || element.name,
    gives: (prop, argType) => dialect.gives?.(prop, argType) ?? true,
    textNumbers: Boolean(dialect.textNumbers),
  };
}
