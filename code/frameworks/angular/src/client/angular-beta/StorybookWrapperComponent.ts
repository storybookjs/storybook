import type { AfterViewInit, ElementRef, OnDestroy, Type } from '@angular/core';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Inject,
  NgModule,
  ViewChild,
  ViewContainerRef,
  isSignal,
  isWritableSignal,
} from '@angular/core';
import type { Subject, Subscription } from 'rxjs';
import { map, skip } from 'rxjs/operators';

import type { ICollection, NgModuleMetadata } from '../types.ts';
import { STORY_PROPS } from './StorybookProvider.ts';
import type { ComponentInputsOutputs } from './utils/NgComponentAnalyzer.ts';
import { getComponentInputsOutputs } from './utils/NgComponentAnalyzer.ts';
import { PropertyExtractor } from './utils/PropertyExtractor.ts';

const getPropertyDescriptor = (target: object, key: string): PropertyDescriptor | undefined => {
  let current: object | null = target;
  while (current !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, key);
    if (descriptor) {
      return descriptor;
    }
    current = Object.getPrototypeOf(current);
  }
  return undefined;
};

/**
 * Avoids overwriting readonly descriptors, getter-only properties, and Angular signals (such as
 * `contentChildren()`, `viewChildren()`, or `computed()`) when story `props` happen to share the
 * same name for wrapper template rendering.
 */
const canAssignProp = (target: object, key: string, value: unknown): boolean => {
  const descriptor = getPropertyDescriptor(target, key);
  if (descriptor) {
    if (descriptor.get && !descriptor.set) {
      return false;
    }
    if ('writable' in descriptor && !descriptor.writable) {
      return false;
    }
  }

  const currentValue = (target as Record<string, unknown>)[key];
  if (isSignal(currentValue) && (!isWritableSignal(currentValue) || !isSignal(value))) {
    return false;
  }

  return true;
};

const getNonInputsOutputsProps = (
  ngComponentInputsOutputs: ComponentInputsOutputs,
  props: ICollection = {}
) => {
  const inputs = ngComponentInputsOutputs.inputs
    .filter((i) => i.templateName in props)
    .map((i) => i.templateName);
  const outputs = ngComponentInputsOutputs.outputs
    .filter((o) => o.templateName in props)
    .map((o) => o.templateName);
  return Object.keys(props).filter((k) => ![...inputs, ...outputs].includes(k));
};

const getAssignableOtherProps = (
  ngComponentInputsOutputs: ComponentInputsOutputs,
  target: object,
  props: ICollection = {}
): ICollection =>
  getNonInputsOutputsProps(ngComponentInputsOutputs, props).reduce<ICollection>((acc, key) => {
    if (canAssignProp(target, key, props[key])) {
      acc[key] = props[key];
    }
    return acc;
  }, {});

/** Wraps the story template into a component */
export const createStorybookWrapperComponent = ({
  selector,
  template,
  storyComponent,
  styles,
  moduleMetadata,
  initialProps = {},
  analyzedMetadata,
}: {
  selector: string;
  template: string | undefined;
  storyComponent: Type<unknown> | undefined;
  styles: string[] | undefined;
  moduleMetadata: NgModuleMetadata;
  initialProps?: ICollection;
  analyzedMetadata: PropertyExtractor;
}): Type<any> => {
  // In ivy, a '' selector is not allowed, therefore we need to just set it to anything if
  // storyComponent was not provided.
  const viewChildSelector = storyComponent ?? '__storybook-noop';

  const { imports, declarations, providers } = analyzedMetadata;

  @NgModule({
    declarations,
    imports,
    exports: [...declarations, ...imports],
  })
  class StorybookComponentModule {}

  PropertyExtractor.warnImportsModuleWithProviders(analyzedMetadata);

  @Component({
    selector,
    template,
    standalone: true,
    imports: [StorybookComponentModule],
    providers,
    styles,
    schemas: moduleMetadata.schemas,
    // Angular 22 defaults to OnPush, which hides the story from ticks. `Eager` is not in 21.0.
    changeDetection: ChangeDetectionStrategy.Default,
  })
  class StorybookWrapperComponent implements AfterViewInit, OnDestroy {
    private storyComponentPropsSubscription: Subscription | undefined;

    private storyWrapperPropsSubscription: Subscription | undefined;

    @ViewChild(viewChildSelector, { static: true }) storyComponentElementRef:
      | ElementRef
      | undefined;

    @ViewChild(viewChildSelector, { read: ViewContainerRef, static: true })
    storyComponentViewContainerRef: ViewContainerRef | undefined;

    // Used in case of a component without selector
    storyComponent = storyComponent ?? '';

    constructor(
      @Inject(STORY_PROPS) private storyProps$: Subject<ICollection | undefined>,
      @Inject(ChangeDetectorRef) private changeDetectorRef: ChangeDetectorRef
    ) {}

    ngOnInit(): void {
      // Subscribes to the observable storyProps$ to keep these properties up to date
      this.storyWrapperPropsSubscription = this.storyProps$.subscribe((storyProps = {}) => {
        // All props are added as component properties
        Object.assign(this, storyProps);

        this.changeDetectorRef.detectChanges();
        this.changeDetectorRef.markForCheck();
      });
    }

    ngAfterViewInit(): void {
      // Bind properties to component, if the story have component
      const { storyComponentElementRef, storyComponentViewContainerRef } = this;
      if (storyComponentElementRef && storyComponentViewContainerRef) {
        const ngComponentInputsOutputs = getComponentInputsOutputs(storyComponent);

        // Initializes properties that are not Inputs | Outputs
        // Allows story props to override local component properties
        Object.assign(
          storyComponentElementRef,
          getAssignableOtherProps(ngComponentInputsOutputs, storyComponentElementRef, initialProps)
        );
        // `markForCheck` the component in case this uses changeDetection: OnPush
        // And then forces the `detectChanges`
        storyComponentViewContainerRef.injector.get(ChangeDetectorRef).markForCheck();
        this.changeDetectorRef.detectChanges();

        // Once target component has been initialized, the storyProps$ observable keeps target component properties than are not Input|Output up to date
        this.storyComponentPropsSubscription = this.storyProps$
          .pipe(
            skip(1),
            map((props = {}) =>
              getAssignableOtherProps(ngComponentInputsOutputs, storyComponentElementRef, props)
            )
          )
          .subscribe((props) => {
            // Replace inputs with new ones from props
            Object.assign(storyComponentElementRef, props);

            // `markForCheck` the component in case this uses changeDetection: OnPush
            // And then forces the `detectChanges`
            storyComponentViewContainerRef.injector.get(ChangeDetectorRef).markForCheck();
            this.changeDetectorRef.detectChanges();
          });
      }
    }

    ngOnDestroy(): void {
      if (this.storyComponentPropsSubscription != null) {
        this.storyComponentPropsSubscription.unsubscribe();
      }
      if (this.storyWrapperPropsSubscription != null) {
        this.storyWrapperPropsSubscription.unsubscribe();
      }
    }
  }
  return StorybookWrapperComponent;
};
