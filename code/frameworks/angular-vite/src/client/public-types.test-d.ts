/// <reference path="./__testfixtures__/binding-names/angular-args.generated.d.ts" />
import { describe, expectTypeOf, it } from 'vitest';

import { EventEmitter, Input, Output, input, model, numberAttribute, output } from '@angular/core';

import {
  type BaseComponent,
  ButtonComponent,
  InheritsComponent,
  PlainComponent,
  ReAliasesComponent,
  SelectComponent,
  TwoWayComponent,
  UnAliasesComponent,
} from './__testfixtures__/binding-names/button.component.ts';
import CardComponent from './__testfixtures__/binding-names/default-export.component.ts';
import { __definePreview } from './preview.ts';
import type { Meta, StoryObj, TransformComponentType } from './public-types.ts';

/**
 * Type-inference coverage for Angular `model()` signal outputs, asserted on the
 * composed `TransformComponentType<C>` alongside the existing
 * input()/output()/EventEmitter/@Input/@Output channels to guard regressions.
 */
class C {
  color = model<string>();
  reqd = model.required<boolean>();
  plain = input<string>();
  withT = input(0, { transform: numberAttribute });
  evt = output<string>();
  ee = new EventEmitter<number>();
  @Input() decIn!: string;
  @Output() decOut = new EventEmitter<void>();
}

type Transformed = TransformComponentType<C>;

describe('TransformComponentType — model() signal outputs', () => {
  it('maps a model() field to its value type and synthesizes ${prop}Change', () => {
    expectTypeOf<Transformed['color']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<Transformed['colorChange']>().toEqualTypeOf<(e: string | undefined) => void>();
  });

  it('covers model.required() identically to model()', () => {
    expectTypeOf<Transformed['reqd']>().toEqualTypeOf<boolean>();
    expectTypeOf<Transformed['reqdChange']>().toEqualTypeOf<(e: boolean) => void>();
  });

  it('does not regress input() signal inputs', () => {
    expectTypeOf<Transformed['plain']>().toEqualTypeOf<string | undefined>();
  });

  it('does not regress transform input() signal inputs', () => {
    // `numberAttribute` types the signal as `InputSignalWithTransform<number,
    // unknown>`, so `TransformInputSignalType` surfaces the accepted input type
    // `unknown`. Unchanged by model() support; pins the no-regression baseline.
    expectTypeOf<Transformed['withT']>().toEqualTypeOf<unknown>();
  });

  it('does not regress output() signal outputs', () => {
    expectTypeOf<Transformed['evt']>().toEqualTypeOf<(e: string) => void>();
  });

  it('does not regress EventEmitter outputs', () => {
    expectTypeOf<Transformed['ee']>().toEqualTypeOf<(e: number) => void>();
  });

  it('does not regress @Input decorator inputs', () => {
    expectTypeOf<Transformed['decIn']>().toEqualTypeOf<string>();
  });

  it('does not regress @Output decorator outputs', () => {
    expectTypeOf<Transformed['decOut']>().toEqualTypeOf<(e: void) => void>();
  });
});

type ArgsOf<T> = NonNullable<StoryObj<T>['args']>;

const csf3 = <T>(_story: StoryObj<T>) => {};

const preview = __definePreview({ addons: [] });

describe('aliased bindings, named by the generated declarations', () => {
  describe('StoryObj', () => {
    it('keys every aliased binding by its alias, and nothing by the field or the marker', () => {
      expectTypeOf<ArgsOf<ButtonComponent>>().toEqualTypeOf<
        Partial<{
          label: string;
          'background-color': string;
          'button-size': 'small' | 'large';
          'max-width': string | number;
          val: number;
          valChange: (e: number) => void;
          press: (e: number) => void;
          'aria-label': string;
          'tab-index': number;
          closed: (e: void) => void;
        }>
      >();
    });

    it('accepts the alias of a signal input, a required one, and one with a transform', () => {
      csf3<ButtonComponent>({
        args: { 'background-color': '#ff0', 'button-size': 'small', 'max-width': '120' },
      });
    });

    it('accepts the alias of a model and its `${alias}Change` output', () => {
      csf3<ButtonComponent>({
        args: { val: 2, valChange: (value) => expectTypeOf(value).toEqualTypeOf<number>() },
      });
    });

    it('accepts the alias of a signal output and of a decorator output', () => {
      csf3<ButtonComponent>({
        args: {
          press: (value) => expectTypeOf(value).toEqualTypeOf<number>(),
          closed: () => {},
        },
      });
    });

    it('accepts the alias of a decorator input, with and without a transform', () => {
      csf3<ButtonComponent>({ args: { 'aria-label': 'Save', 'tab-index': 1 } });
    });

    it('rejects the field name of every aliased binding', () => {
      // @ts-expect-error `background-color` is the binding
      csf3<ButtonComponent>({ args: { backgroundColor: '#ff0' } });
      // @ts-expect-error `button-size` is the binding
      csf3<ButtonComponent>({ args: { size: 'small' } });
      // @ts-expect-error `max-width` is the binding
      csf3<ButtonComponent>({ args: { width: 120 } });
      // @ts-expect-error `val` is the binding
      csf3<ButtonComponent>({ args: { value: 2 } });
      // @ts-expect-error `valChange` is the binding
      csf3<ButtonComponent>({ args: { valueChange: () => {} } });
      // @ts-expect-error `press` is the binding
      csf3<ButtonComponent>({ args: { pressed: () => {} } });
      // @ts-expect-error `aria-label` is the binding
      csf3<ButtonComponent>({ args: { ariaLabel: 'Save' } });
      // @ts-expect-error `tab-index` is the binding
      csf3<ButtonComponent>({ args: { tabIndex: 1 } });
      // @ts-expect-error `closed` is the binding
      csf3<ButtonComponent>({ args: { close: () => {} } });
    });

    it('keeps the type of the binding under its alias', () => {
      // @ts-expect-error a string input
      csf3<ButtonComponent>({ args: { 'background-color': 1 } });
    });

    it('gives the alias the name of a plain member that has it', () => {
      // @ts-expect-error `press` is the output aliased so, not the string member
      csf3<ButtonComponent>({ args: { press: 'a plain member' } });
    });

    it('keeps an output that is not aliased next to the aliased input it pairs with', () => {
      expectTypeOf<ArgsOf<TwoWayComponent>>().toEqualTypeOf<
        Partial<{ val: number; valueChange: (e: number) => void }>
      >();
    });

    it('gives a subclass its own names, whatever its base declares', () => {
      expectTypeOf<ArgsOf<BaseComponent>>().toEqualTypeOf<Partial<{ label: string }>>();
      expectTypeOf<ArgsOf<InheritsComponent>>().toEqualTypeOf<Partial<{ label: string }>>();
      expectTypeOf<ArgsOf<ReAliasesComponent>>().toEqualTypeOf<Partial<{ caption: string }>>();
      expectTypeOf<ArgsOf<UnAliasesComponent>>().toEqualTypeOf<Partial<{ text: string }>>();
    });

    it('names the bindings of a generic class for every type argument', () => {
      type Option = { id: string; title: string };

      expectTypeOf<ArgsOf<SelectComponent<Option>>>().toEqualTypeOf<
        Partial<{
          'select-options': Option[];
          selected: string | undefined;
          selectedChange: (e: string | undefined) => void;
        }>
      >();
      // @ts-expect-error `select-options` is the binding
      csf3<SelectComponent<Option>>({ args: { options: [] } });
    });

    it('names the bindings of a default export', () => {
      expectTypeOf<ArgsOf<CardComponent>>().toEqualTypeOf<Partial<{ kind: string }>>();
      // @ts-expect-error `kind` is the binding
      csf3<CardComponent>({ args: { tone: 'warm' } });
    });
  });

  describe('preview.meta().story()', () => {
    const meta = preview.meta({ component: ButtonComponent });

    it('accepts every aliased binding under its alias, typed as the binding', () => {
      meta.story({
        args: {
          label: 'Button',
          'background-color': '#ff0',
          'button-size': 'small',
          'max-width': '120',
          val: 2,
          valChange: (value) => expectTypeOf(value).toEqualTypeOf<number>(),
          press: (value) => expectTypeOf(value).toEqualTypeOf<number>(),
          'aria-label': 'Save',
          'tab-index': 1,
          closed: () => {},
        },
      });
    });

    it('accepts aliases in the args of the meta', () => {
      preview.meta({ component: ButtonComponent, args: { 'background-color': '#ff0', val: 2 } });
    });

    it('rejects the field name of every aliased binding', () => {
      // @ts-expect-error `background-color` is the binding
      meta.story({ args: { backgroundColor: '#ff0' } });
      // @ts-expect-error `button-size` is the binding
      meta.story({ args: { size: 'small' } });
      // @ts-expect-error `max-width` is the binding
      meta.story({ args: { width: 120 } });
      // @ts-expect-error `val` is the binding
      meta.story({ args: { value: 2 } });
      // @ts-expect-error `valChange` is the binding
      meta.story({ args: { valueChange: () => {} } });
      // @ts-expect-error `press` is the binding
      meta.story({ args: { pressed: () => {} } });
      // @ts-expect-error `aria-label` is the binding
      meta.story({ args: { ariaLabel: 'Save' } });
      // @ts-expect-error `tab-index` is the binding
      meta.story({ args: { tabIndex: 1 } });
      // @ts-expect-error `closed` is the binding
      meta.story({ args: { close: () => {} } });
      // @ts-expect-error `background-color` is the binding
      preview.meta({ component: ButtonComponent, args: { backgroundColor: '#ff0' } });
    });

    it('keeps the type of the binding under its alias', () => {
      // @ts-expect-error a string input
      meta.story({ args: { 'background-color': 1 } });
    });

    it('gives the alias the name of a plain member that has it', () => {
      // @ts-expect-error `press` is the output aliased so, not the string member
      meta.story({ args: { press: 'a plain member' } });
    });

    it('keeps an output that is not aliased next to the aliased input it pairs with', () => {
      const twoWay = preview.meta({ component: TwoWayComponent });

      twoWay.story({
        args: { val: 1, valueChange: (value) => expectTypeOf(value).toEqualTypeOf<number>() },
      });
      // @ts-expect-error `val` is the binding
      twoWay.story({ args: { value: 1 } });
    });

    it('gives a subclass its own names, whatever its base declares', () => {
      preview.meta({ component: InheritsComponent }).story({ args: { label: 'Save' } });
      preview.meta({ component: ReAliasesComponent }).story({ args: { caption: 'Save' } });
      preview.meta({ component: UnAliasesComponent }).story({ args: { text: 'Save' } });
      // @ts-expect-error `caption` is the binding of the subclass
      preview.meta({ component: ReAliasesComponent }).story({ args: { label: 'Save' } });
      // @ts-expect-error `text` is the binding of the subclass
      preview.meta({ component: UnAliasesComponent }).story({ args: { label: 'Save' } });
    });

    it('names the bindings of a generic class', () => {
      const select = preview.meta({ component: SelectComponent });

      select.story({ args: { 'select-options': [{ id: 'a' }] } });
      // @ts-expect-error `select-options` is the binding
      select.story({ args: { options: [{ id: 'a' }] } });
    });

    it('names the bindings of a default export', () => {
      const card = preview.meta({ component: CardComponent });

      card.story({ args: { kind: 'warm' } });
      // @ts-expect-error `kind` is the binding
      card.story({ args: { tone: 'warm' } });
    });

    it('leaves a class without declarations as it was', () => {
      const plain = preview.meta({ component: PlainComponent });

      plain.story({ args: { label: 'Save', disabled: true } });
      // @ts-expect-error not a member
      plain.story({ args: { unknown: true } });
    });
  });

  describe('types the declarations do not reach', () => {
    it('leaves a class without declarations as it was', () => {
      expectTypeOf<ArgsOf<PlainComponent>>().toEqualTypeOf<
        Partial<{ label: string; disabled: boolean }>
      >();
    });

    it('leaves an index signature and a union as they were', () => {
      type Loose = { [name: string]: unknown };

      expectTypeOf<TransformComponentType<Loose>>().toEqualTypeOf<Loose>();
      expectTypeOf<TransformComponentType<PlainComponent | { other: number }>>().toEqualTypeOf<
        { label: string; disabled: boolean } | { other: number }
      >();
    });

    it('still accepts any arg for `any` and for the default args', () => {
      const args = { anything: 1, backgroundColor: '#ff0' };

      csf3<any>({ args });
      expectTypeOf({ args }).toExtend<StoryObj>();
      expectTypeOf({ args }).toExtend<Meta>();
    });

    it('names each member of a union by its own declarations', () => {
      expectTypeOf<TransformComponentType<BaseComponent | PlainComponent>>().toEqualTypeOf<
        { label: string } | { label: string; disabled: boolean }
      >();
    });
  });
});
