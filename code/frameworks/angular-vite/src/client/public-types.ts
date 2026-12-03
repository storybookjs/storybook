/* eslint-disable @typescript-eslint/ban-ts-comment */
import type {
  AnnotatedStoryFn,
  Args,
  ComponentAnnotations,
  DecoratorFunction,
  LoaderFunction,
  StoryAnnotations,
  StoryContext as GenericStoryContext,
  StrictArgs,
  ProjectAnnotations,
} from 'storybook/internal/types';
import type * as AngularCore from '@angular/core';
import type { BINDING_NAMES_KEY } from '../binding-names/key.ts';
import type { AngularRenderer } from './types.ts';

export type { Args, ArgTypes, Parameters, StrictArgs } from 'storybook/internal/types';
export type { Parameters as AngularParameters } from './types.ts';
export type { AngularRenderer };

/**
 * Metadata to configure the stories for a component.
 *
 * @see [Meta](https://storybook.js.org/docs/writing-stories/csf#meta)
 */
export type Meta<TArgs = Args> = ComponentAnnotations<
  AngularRenderer,
  TransformComponentType<TArgs>
>;

/**
 * Story function that represents a CSFv2 component example.
 *
 * @see [Stories](https://storybook.js.org/docs/writing-stories/csf#stories)
 */
export type StoryFn<TArgs = Args> = AnnotatedStoryFn<
  AngularRenderer,
  TransformComponentType<TArgs>
>;

/**
 * Story object that represents a CSFv3 component example.
 *
 * @see [Stories](https://storybook.js.org/docs/writing-stories/csf#stories)
 */
export type StoryObj<TArgs = Args> = StoryAnnotations<
  AngularRenderer,
  TransformComponentType<TArgs>
>;

export type Decorator<TArgs = StrictArgs> = DecoratorFunction<AngularRenderer, TArgs>;
export type Loader<TArgs = StrictArgs> = LoaderFunction<AngularRenderer, TArgs>;
export type StoryContext<TArgs = StrictArgs> = GenericStoryContext<AngularRenderer, TArgs>;
export type Preview = ProjectAnnotations<AngularRenderer>;

/**
 * The names a component's aliased inputs and outputs bind under, keyed by the class field that
 * declares them.
 *
 * Storybook generates one per component into the config directory. Do not write it by hand.
 */
export interface AngularBindingNames<_TNames extends Record<string, string>> {
  // No member reads `_TNames`: one that did would make a subclass that declares other names
  // incompatible with its base.
}

type BindingNamesKey = typeof BINDING_NAMES_KEY;

type IsAny<T> = 0 extends 1 & T ? true : false;

type NoBindingNames = Record<never, never>;

// Names declared against another copy of this module infer as the constraint, which names nothing.
type BindingNamesOf<T> = T extends {
  readonly [K in BindingNamesKey]?: AngularBindingNames<infer TNames>;
}
  ? string extends keyof TNames
    ? NoBindingNames
    : TNames
  : NoBindingNames;

type RenameBindings<T, TNames> = {
  [
    K in keyof T as K extends BindingNamesKey
      ? never
      : K extends keyof TNames
        ? TNames[K] & string
        : K extends TNames[keyof TNames]
          ? never
          : K
  ]: T[K];
};

type WithBindingNames<T> =
  IsAny<T> extends true
    ? T
    : T extends unknown
      ? BindingNamesKey extends keyof T
        ? RenameBindings<T, BindingNamesOf<T>>
        : T
      : never;

/**
 * Transforms InputSignal, ModelSignal, OutputEmitterRef and EventEmitter member
 * types into the values/handlers Storybook args expect, under the names the
 * bindings have in a template.
 *
 * Do NOT reorder: `TransformModelSignalType` must stay inside the other transforms. It
 * synthesizes the `${K}Change` output key before they run, and because
 * `ModelSignal<T> extends InputSignal<T>` the model value field is then
 * idempotently re-collapsed by `TransformInputSignalType` to the same type.
 */
export type TransformComponentType<T> = TransformInputSignalType<
  TransformOutputSignalType<TransformEventType<TransformModelSignalType<WithBindingNames<T>>>>
>;

// @ts-ignore Angular < 17.2 doesn't export InputSignal
type AngularInputSignal<T> = AngularCore.InputSignal<T>;
// @ts-ignore Angular < 17.2 doesn't export InputSignalWithTransform
type AngularInputSignalWithTransform<T, U> = AngularCore.InputSignalWithTransform<T, U>;
// @ts-ignore Angular < 17.3 doesn't export AngularOutputEmitterRef
type AngularOutputEmitterRef<T> = AngularCore.OutputEmitterRef<T>;
// @ts-ignore Angular < 17.2 doesn't export ModelSignal
type AngularModelSignal<T> = AngularCore.ModelSignal<T>;

type AngularHasInputSignal = typeof AngularCore extends { input: infer U } ? true : false;
type AngularHasOutputSignal = typeof AngularCore extends { output: infer U } ? true : false;
type AngularHasModelSignal = typeof AngularCore extends { model: infer U } ? true : false;

type InputSignal<T> = AngularHasInputSignal extends true ? AngularInputSignal<T> : never;
type InputSignalWithTransform<T, U> = AngularHasInputSignal extends true
  ? AngularInputSignalWithTransform<T, U>
  : never;
type OutputEmitterRef<T> = AngularHasOutputSignal extends true ? AngularOutputEmitterRef<T> : never;
type ModelSignal<T> = AngularHasModelSignal extends true ? AngularModelSignal<T> : never;

type TransformInputSignalType<T> = {
  [K in keyof T]: T[K] extends InputSignal<infer E>
    ? E
    : T[K] extends InputSignalWithTransform<any, infer U>
      ? U
      : T[K];
};

type TransformOutputSignalType<T> = {
  [K in keyof T]: T[K] extends OutputEmitterRef<infer E> ? (e: E) => void : T[K];
};

type TransformModelSignalType<T> = {
  [K in keyof T]: T[K] extends ModelSignal<infer E> ? E : T[K];
} & {
  [
    K in keyof T as T[K] extends ModelSignal<infer _E> ? `${K & string}Change` : never
  ]: T[K] extends ModelSignal<infer E> ? (e: E) => void : never;
};

type TransformEventType<T> = {
  [K in keyof T]: T[K] extends AngularCore.EventEmitter<infer E> ? (e: E) => void : T[K];
};
