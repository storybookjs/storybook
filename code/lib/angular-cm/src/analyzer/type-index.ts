import type * as tsModule from 'typescript';
import type {
  DocgenNodeRewriter,
  DocgenTypeChecker,
  DocgenTypeScript,
} from '@storybook/component-meta-typescript';

import type { EnumType, EnumTypeChild, TypeAlias } from '../types.ts';
import type { AngularFileMeta } from '../types.ts';
import { memberName } from './node-text.ts';

// The checker qualifies out-of-scope symbols as `import("@angular/core").Signal<...>`; the props
// table wants the bare name.
export const stripImportQualifiers = (text: string): string =>
  text.replace(/import\("[^"]*"\)\./g, '');

const collapseWhitespace = (text: string): string => text.replace(/\s+/g, ' ').trim();

const printedWithoutSubstitution = new WeakMap<tsModule.TypeNode, string>();

/**
 * Renders type text and records the named types that text mentions.
 *
 * The two halves are one object because they have to agree on the key: the extractor resolves a
 * member's `type` string against `miscellaneous` by name alone, so an entry filed under a name the
 * rendered text never uses can never be found.
 */
export class TypeIndex {
  private readonly typealiases = new Map<string, TypeAlias>();
  private readonly enumerations = new Map<string, EnumType>();
  private readonly aliasCycleGuard = new Set<string>();

  constructor(
    private readonly ts: DocgenTypeScript,
    private readonly checker: DocgenTypeChecker
  ) {}

  /**
   * Render a type node to the spelling the props table shows.
   *
   * Syntactic on purpose, to match the spellings the argTypes extractor depends on: string
   * literals double-quoted, unions joined with ` | `. What nothing downstream resolves by name, an
   * indexed type and a primitive union a declaration file names, is written as the checker has it.
   */
  render(typeNode: tsModule.TypeNode): string {
    const { ts } = this;
    if (ts.isLiteralTypeNode(typeNode)) {
      const { literal } = typeNode;
      if (ts.isStringLiteral(literal) || ts.isNoSubstitutionTemplateLiteral(literal)) {
        // JSON.stringify keeps embedded quotes/backslashes parseable for the enum fallback.
        return JSON.stringify(literal.text);
      }
      return literal.getText();
    }
    if (ts.isUnionTypeNode(typeNode)) {
      return typeNode.types.map((type) => this.render(type)).join(' | ');
    }
    if (ts.isIntersectionTypeNode(typeNode)) {
      return typeNode.types.map((type) => this.operand(type)).join(' & ');
    }
    if (ts.isArrayTypeNode(typeNode)) {
      return `${this.operand(typeNode.elementType)}[]`;
    }
    if (ts.isTupleTypeNode(typeNode)) {
      return `[${typeNode.elements.map((element) => this.render(element)).join(', ')}]`;
    }
    if (ts.isParenthesizedTypeNode(typeNode)) {
      return `(${this.render(typeNode.type)})`;
    }
    if (ts.isFunctionTypeNode(typeNode) || ts.isConstructorTypeNode(typeNode)) {
      // A real signature rather than a bare `function`; `isFunctionTypeString` still matches an
      // arrow signature, so the function control survives.
      const typeParameters = typeNode.typeParameters?.length
        ? `<${typeNode.typeParameters.map((parameter) => parameter.getText()).join(', ')}>`
        : '';
      const parameters = typeNode.parameters
        .map((parameter) => {
          const name = parameter.name.getText();
          const rest = parameter.dotDotDotToken ? '...' : '';
          const optional = parameter.questionToken ? '?' : '';
          const type = parameter.type ? this.render(parameter.type) : 'any';
          return `${rest}${name}${optional}: ${type}`;
        })
        .join(', ');
      const prefix = ts.isConstructorTypeNode(typeNode) ? 'new ' : '';
      return `${prefix}${typeParameters}(${parameters}) => ${this.render(typeNode.type)}`;
    }
    if (ts.isTypeOperatorNode(typeNode)) {
      const operator =
        typeNode.operator === ts.SyntaxKind.KeyOfKeyword
          ? 'keyof'
          : typeNode.operator === ts.SyntaxKind.ReadonlyKeyword
            ? 'readonly'
            : 'unique';
      return `${operator} ${this.operand(typeNode.type)}`;
    }
    if (ts.isIndexedAccessTypeNode(typeNode)) {
      // A type indexed out of another (cva's `ButtonVariants['variant']`) names nothing a reader of
      // the text can resolve, so it is written as the checker resolves it, if it can.
      const type = this.checker.getTypeAtLocation(typeNode);
      return type.flags & ts.TypeFlags.Any
        ? `${this.render(typeNode.objectType)}[${this.render(typeNode.indexType)}]`
        : this.renderCheckerType(type, typeNode);
    }
    if (ts.isTypeReferenceNode(typeNode)) {
      const name = typeNode.typeName.getText();
      const symbol = this.checker.getSymbolAtLocation(typeNode.typeName);
      if (symbol) {
        this.addFromSymbol(symbol, name);
      }
      const writtenOut = symbol && this.declaredPrimitives(this.aliased(symbol), typeNode);
      if (writtenOut) {
        return writtenOut;
      }
      const args = typeNode.typeArguments?.length
        ? `<${typeNode.typeArguments.map((arg) => this.render(arg)).join(', ')}>`
        : '';
      return `${name}${args}`;
    }
    return collapseWhitespace(typeNode.getText());
  }

  // A union written out where the source names it, within the brackets the source would need. Only
  // a union needs them: `Record<string, "a" | "b">[]` holds its `|` inside the type arguments.
  private operand(typeNode: tsModule.TypeNode): string {
    const text = this.render(typeNode);
    return !this.ts.isParenthesizedTypeNode(typeNode) &&
      text.includes(' | ') &&
      this.checker.getTypeAtLocation(typeNode).isUnion()
      ? `(${text})`
      : text;
  }

  /** Render a checker type without losing aliases or truncating its spelling. */
  renderCheckerType(type: tsModule.Type, node: tsModule.Node): string {
    this.addFromType(type);
    const writtenOut = type.aliasSymbol && this.declaredPrimitives(type.aliasSymbol, node);
    if (writtenOut) {
      return writtenOut;
    }
    return stripImportQualifiers(
      this.checker.typeToString(type, node, this.ts.TypeFormatFlags.NoTruncation)
    );
  }

  /** Preserve a union, but widen a lone literal before rendering a value-facing type. */
  renderValueType(type: tsModule.Type, node: tsModule.Node): string {
    const widened = type.isUnion() ? type : this.checker.getBaseTypeOfLiteralType(type);
    return this.renderCheckerType(widened, node);
  }

  /**
   * Render a type node after substituting class type parameters by symbol identity.
   *
   * A source-level transform type is not represented by the class property's checker type, so
   * inherited decorator transforms take this path instead. Symbol identity leaves method-local
   * binders with the same spelling untouched.
   */
  renderInstantiated(
    typeNode: tsModule.TypeNode,
    substitutions: ReadonlyMap<tsModule.Symbol, tsModule.TypeNode>
  ): string {
    if (substitutions.size === 0) {
      return this.render(typeNode);
    }

    this.addFromTypeNode(typeNode);
    for (const replacement of substitutions.values()) {
      this.addFromTypeNode(replacement);
    }

    if (!this.referencesAny(typeNode, substitutions)) {
      let printed = printedWithoutSubstitution.get(typeNode);
      if (printed === undefined) {
        printed = this.printInstantiated(typeNode, substitutions);
        printedWithoutSubstitution.set(typeNode, printed);
      }
      return printed;
    }
    return this.printInstantiated(typeNode, substitutions);
  }

  private referencesAny(
    node: tsModule.Node,
    substitutions: ReadonlyMap<tsModule.Symbol, tsModule.TypeNode>
  ): boolean {
    if (this.ts.isTypeReferenceNode(node) && this.ts.isIdentifier(node.typeName)) {
      const symbol = this.checker.getSymbolAtLocation(node.typeName);
      if (symbol && substitutions.has(symbol)) {
        return true;
      }
    }
    return !!this.ts.forEachChild(
      node,
      (child) => this.referencesAny(child, substitutions) || undefined
    );
  }

  private printInstantiated(
    typeNode: tsModule.TypeNode,
    substitutions: ReadonlyMap<tsModule.Symbol, tsModule.TypeNode>
  ): string {
    const resolving = new Set<tsModule.Symbol>();
    const visit: DocgenNodeRewriter = (node, visitChildren) => {
      if (this.ts.isTypeReferenceNode(node) && this.ts.isIdentifier(node.typeName)) {
        const symbol = this.checker.getSymbolAtLocation(node.typeName);
        const replacement = symbol && substitutions.get(symbol);
        if (symbol && replacement && !resolving.has(symbol)) {
          resolving.add(symbol);
          const resolved = visit(replacement, visitChildren);
          resolving.delete(symbol);
          return resolved;
        }
      }
      if (
        this.ts.isLiteralTypeNode(node) &&
        (this.ts.isStringLiteral(node.literal) ||
          this.ts.isNoSubstitutionTemplateLiteral(node.literal))
      ) {
        return this.ts.factory.createLiteralTypeNode(
          this.ts.factory.createStringLiteral(node.literal.text)
        );
      }
      return visitChildren(node);
    };
    return collapseWhitespace(this.ts.printNode(typeNode, visit));
  }

  /** Widen and render a declaration's inferred type, as the legacy pipeline did (`'v1'` to `string`). */
  infer(node: tsModule.NamedDeclaration): string | undefined {
    const { checker } = this;
    if (!node.name) {
      return undefined;
    }
    const symbol = checker.getSymbolAtLocation(node.name);
    if (!symbol) {
      return undefined;
    }
    const type = checker.getBaseTypeOfLiteralType(checker.getTypeOfSymbolAtLocation(symbol, node));
    return this.renderCheckerType(type, node);
  }

  // Checker-derived types have no TypeNode to walk, so the type's own symbol and each union
  // constituent's are fed in directly.
  addFromType(type: tsModule.Type): void {
    const feed = (candidate: tsModule.Type) => {
      const symbol = candidate.aliasSymbol ?? candidate.getSymbol();
      if (symbol) {
        this.addFromSymbol(symbol);
      }
    };
    feed(type);
    if (type.isUnion()) {
      for (const constituent of type.types) {
        feed(constituent);
      }
    }
  }

  private addFromTypeNode(typeNode: tsModule.TypeNode): void {
    const visit = (node: tsModule.Node): void => {
      if (this.ts.isTypeReferenceNode(node)) {
        const symbol = this.checker.getSymbolAtLocation(node.typeName);
        if (symbol) {
          this.addFromSymbol(symbol, node.typeName.getText());
        }
      }
      this.ts.forEachChild(node, visit);
    };
    visit(typeNode);
  }

  addDeclaration(declaration: tsModule.Declaration, referencedAs?: string): void {
    // Skipping declaration files keeps lib and `node_modules` helper aliases out of the tables.
    if (declaration.getSourceFile().isDeclarationFile) {
      return;
    }
    if (this.ts.isEnumDeclaration(declaration)) {
      this.addEnum(declaration, referencedAs ?? declaration.name.text);
    } else if (this.ts.isTypeAliasDeclaration(declaration)) {
      this.addTypeAlias(declaration, referencedAs ?? declaration.name.text);
    }
  }

  toMiscellaneous(): AngularFileMeta['miscellaneous'] {
    const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);
    return {
      typealiases: [...this.typealiases.values()].sort(byName),
      enumerations: [...this.enumerations.values()].sort(byName),
    };
  }

  /**
   * `referencedAs` is the spelling {@link render} produced, which an import rename makes differ from
   * the declaration's own name.
   */
  private addFromSymbol(symbol: tsModule.Symbol, referencedAs?: string): void {
    for (const declaration of this.aliased(symbol).declarations ?? []) {
      this.addDeclaration(declaration, referencedAs);
    }
  }

  private aliased(symbol: tsModule.Symbol): tsModule.Symbol {
    return symbol.flags & this.ts.SymbolFlags.Alias
      ? this.checker.getAliasedSymbol(symbol)
      : symbol;
  }

  /**
   * A union of primitives that only a declaration file names, as cdk's `BooleanInput`, written out:
   * {@link addDeclaration} files no alias of a declaration file, so its name resolves to nothing.
   */
  private declaredPrimitives(alias: tsModule.Symbol, node: tsModule.Node): string | undefined {
    const { ts } = this;
    const aliases = (alias.declarations ?? []).filter((declaration) =>
      ts.isTypeAliasDeclaration(declaration)
    );
    if (!aliases.length || !aliases.every((alias) => alias.getSourceFile().isDeclarationFile)) {
      return undefined;
    }
    return this.unionOf(
      this.checker.getDeclaredTypeOfSymbol(alias),
      node,
      ts.TypeFlags.String |
        ts.TypeFlags.Number |
        ts.TypeFlags.StringLiteral |
        ts.TypeFlags.NumberLiteral |
        ts.TypeFlags.BooleanLiteral |
        ts.TypeFlags.Undefined |
        ts.TypeFlags.Null
    );
  }

  // A union of members all of `flags`, and of no enum, as the checker writes it. InTypeAlias stops
  // the printer from answering with the name of the alias that names it.
  private unionOf(type: tsModule.Type, node: tsModule.Node, flags: number): string | undefined {
    const { checker, ts } = this;
    return type.isUnion() &&
      type.types.every(
        (member) => member.flags & flags && !(member.flags & ts.TypeFlags.EnumLiteral)
      )
      ? checker.typeToString(
          type,
          node,
          ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias
        )
      : undefined;
  }

  private addEnum(declaration: tsModule.EnumDeclaration, name: string): void {
    if (this.enumerations.has(name)) {
      return;
    }
    const childs = declaration.members.map((member): EnumTypeChild => {
      const value = this.enumMemberValue(member.initializer);
      return {
        name: memberName(this.ts, member.name),
        ...(value === undefined ? {} : { value }),
      };
    });
    this.enumerations.set(name, {
      name,
      childs,
      ctype: 'miscellaneous',
      subtype: 'enum',
      file: declaration.getSourceFile().fileName,
    });
  }

  private addTypeAlias(declaration: tsModule.TypeAliasDeclaration, name: string): void {
    if (this.typealiases.has(name) || this.aliasCycleGuard.has(name)) {
      return;
    }
    this.aliasCycleGuard.add(name);
    const rendered = this.render(declaration.type);
    const rawtype = this.enumResolvableAsWritten(declaration.type)
      ? rendered
      : (this.literalUnionFromChecker(declaration.type) ?? rendered);
    this.aliasCycleGuard.delete(name);
    this.typealiases.set(name, {
      name,
      ctype: 'miscellaneous',
      subtype: 'typealias',
      rawtype,
      file: declaration.getSourceFile().fileName,
    });
  }

  // What the extractor's enum path can resolve without help: it splits `rawtype` on `|` and
  // JSON-parses each member, recursing only into a whole-string alias name.
  private enumResolvableAsWritten(typeNode: tsModule.TypeNode): boolean {
    const { ts } = this;
    if (ts.isLiteralTypeNode(typeNode)) {
      return true;
    }
    if (ts.isTypeReferenceNode(typeNode)) {
      return !typeNode.typeArguments?.length;
    }
    if (ts.isUnionTypeNode(typeNode)) {
      return typeNode.types.every(
        (member) => ts.isLiteralTypeNode(member) || member.kind === ts.SyntaxKind.UndefinedKeyword
      );
    }
    return false;
  }

  private literalUnionFromChecker(typeNode: tsModule.TypeNode): string | undefined {
    const { ts } = this;
    return this.unionOf(
      this.checker.getTypeAtLocation(typeNode),
      typeNode,
      ts.TypeFlags.StringLiteral |
        ts.TypeFlags.NumberLiteral |
        ts.TypeFlags.BooleanLiteral |
        ts.TypeFlags.Undefined |
        ts.TypeFlags.Null
    );
  }

  // Numeric initializers stay numbers, so a `0` member is falsy and correctly disables the
  // extractor's enum path.
  private enumMemberValue(
    initializer: tsModule.Expression | undefined
  ): string | number | undefined {
    const { ts } = this;
    if (!initializer) {
      return undefined;
    }
    if (ts.isStringLiteral(initializer) || ts.isNoSubstitutionTemplateLiteral(initializer)) {
      return initializer.text;
    }
    if (ts.isNumericLiteral(initializer)) {
      return Number(initializer.text);
    }
    return undefined;
  }
}
