import { CommonModule } from '@angular/common';
import type { NgModule, Provider, importProvidersFrom } from '@angular/core';
import {
  Component,
  Directive,
  Injectable,
  InjectionToken,
  Input,
  Output,
  Pipe,
  ɵReflectionCapabilities as ReflectionCapabilities,
} from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { dedent } from 'ts-dedent';

import type { NgModuleMetadata } from '../../types.ts';
import { isComponentAlreadyDeclared } from './NgModulesAnalyzer.ts';

export const reflectionCapabilities = new ReflectionCapabilities();
export const REMOVED_MODULES = new InjectionToken('REMOVED_MODULES');
export const uniqueArray = (arr: any[]) => {
  return arr
    .flat(Number.MAX_VALUE)
    .filter(Boolean)
    .filter((value, index, self) => self.indexOf(value) === index);
};

export class PropertyExtractor implements NgModuleMetadata {
  declarations: any[] = [];
  imports: any[] = [];
  providers: Provider[] = [];
  applicationProviders: Array<Provider | ReturnType<typeof importProvidersFrom>> = [];

  constructor(
    private metadata: NgModuleMetadata | undefined,
    private component?: any
  ) {}

  // With the new way of mounting standalone components to the DOM via bootstrapApplication API,
  // we should now pass ModuleWithProviders to the providers array of the bootstrapApplication function.
  static warnImportsModuleWithProviders(propertyExtractor: PropertyExtractor) {
    const hasModuleWithProvidersImport = propertyExtractor.imports.some(
      (importedModule) => 'ngModule' in importedModule
    );

    if (hasModuleWithProvidersImport) {
      console.warn(
        dedent(
          `
          Storybook Warning: 
          moduleMetadata property 'imports' contains one or more ModuleWithProviders, likely the result of a 'Module.forRoot()'-style call.
          In Storybook 7.0 we use Angular's new 'bootstrapApplication' API to mount the component to the DOM, which accepts a list of providers to set up application-wide providers.
          Use the 'applicationConfig' decorator from '@storybook/angular' to pass your ModuleWithProviders to the 'providers' property in combination with the importProvidersFrom helper function from '@angular/core' to extract all the necessary providers.
          Visit https://angular.io/guide/standalone-components#configuring-dependency-injection for more information
          `
        )
      );
    }
  }

  public async init() {
    const analyzed = await this.analyzeMetadata(this.metadata);
    const { isDeclarable, isStandalone } = this.component
      ? PropertyExtractor.analyzeDecorators(this.component)
      : { isDeclarable: false, isStandalone: false };

    this.imports = uniqueArray([CommonModule, analyzed.imports, isStandalone && this.component]);
    this.providers = uniqueArray(analyzed.providers);
    this.applicationProviders = uniqueArray(analyzed.applicationProviders);
    this.declarations = uniqueArray(analyzed.declarations);

    if (
      isDeclarable &&
      !isStandalone &&
      !isComponentAlreadyDeclared(this.component, analyzed.declarations, this.imports)
    ) {
      this.declarations.push(this.component);
    }
  }

  /**
   * Analyze NgModule Metadata
   *
   * - Removes Restricted Imports
   * - Extracts providers from ModuleWithProviders
   * - Returns a new NgModuleMetadata object
   */
  private analyzeMetadata = async (metadata: NgModuleMetadata | undefined) => {
    const declarations = [...(metadata?.declarations || [])];
    const providers = [...(metadata?.providers || [])];
    const applicationProviders: Provider[] = [];
    const imports = await Promise.all(
      [...(metadata?.imports || [])].map(async (imported) => {
        const [isRestricted, restrictedProviders] =
          await PropertyExtractor.analyzeRestricted(imported);
        if (isRestricted) {
          applicationProviders.unshift(restrictedProviders || []);
          return null;
        }
        return imported;
      })
    ).then((results) => results.filter(Boolean));

    return { ...metadata, imports, providers, applicationProviders, declarations };
  };

  static analyzeRestricted = async (
    ngModule: NgModule
  ): Promise<[boolean] | [boolean, Provider]> => {
    if (ngModule === BrowserModule) {
      console.warn(
        dedent`
          Storybook Warning:
          You have imported the "BrowserModule", which is not necessary anymore. 
          In Storybook v7.0 we are using Angular's new bootstrapApplication API to mount an Angular application to the DOM.
          Note that the BrowserModule providers are automatically included when starting an application with bootstrapApplication()
          Please remove the "BrowserModule" from the list of imports in your moduleMetadata definition to remove this warning.
        `
      );
      return [true];
    }

    try {
      const animations = await import('@angular/platform-browser/animations');

      if (ngModule === animations.BrowserAnimationsModule) {
        console.warn(
          dedent`
            Storybook Warning:
            You have added the "BrowserAnimationsModule" to the list of "imports" in your moduleMetadata definition of your Story.
            In Storybook 7.0 we use Angular's new 'bootstrapApplication' API to mount the component to the DOM, which accepts a list of providers to set up application-wide providers.
            Use the 'applicationConfig' decorator from '@storybook/angular' and add the "provideAnimations" function to the list of "providers".
            If your Angular version does not support "provide-like" functions, use the helper function importProvidersFrom instead to set up animations. For this case, please add "importProvidersFrom(BrowserAnimationsModule)" to the list of providers of your applicationConfig definition.
            Please visit https://angular.io/guide/standalone-components#configuring-dependency-injection for more information.
          `
        );
        return [true, animations.provideAnimations()];
      }

      if (ngModule === animations.NoopAnimationsModule) {
        console.warn(
          dedent`
            Storybook Warning:
            You have added the "NoopAnimationsModule" to the list of "imports" in your moduleMetadata definition of your Story.
            In Storybook v7.0 we are using Angular's new bootstrapApplication API to mount an Angular application to the DOM, which accepts a list of providers to set up application-wide providers.
            Use the 'applicationConfig' decorator from '@storybook/angular' and add the "provideNoopAnimations" function to the list of "providers".
            If your Angular version does not support "provide-like" functions, use the helper function importProvidersFrom instead to set up noop animations and to extract all necessary providers from NoopAnimationsModule. For this case, please add "importProvidersFrom(NoopAnimationsModule)" to the list of providers of your applicationConfig definition.
            Please visit https://angular.io/guide/standalone-components#configuring-dependency-injection for more information.
          `
        );
        return [true, animations.provideNoopAnimations()];
      }
    } catch (e) {
      return [false];
    }

    return [false];
  };

  static analyzeDecorators = (component: any) => {
    const decorators = reflectionCapabilities.annotations(component);

    // Angular reflection returns decorators in parent-first order.
    const lowestDeclarable = [...decorators]
      .reverse()
      .find(
        (decorator) =>
          this.isDecoratorInstanceOf(decorator, 'Component') ||
          this.isDecoratorInstanceOf(decorator, 'Directive') ||
          this.isDecoratorInstanceOf(decorator, 'Pipe')
      );

    const isDeclarable = !!lowestDeclarable;
    // Angular 19 defaults an omitted standalone flag to true.
    const isStandalone = isDeclarable && (lowestDeclarable.standalone ?? true);
    return { isDeclarable, isStandalone };
  };

  static isDecoratorInstanceOf = (decorator: any, name: string) => {
    let factory;
    switch (name) {
      case 'Component':
        factory = Component;
        break;
      case 'Directive':
        factory = Directive;
        break;
      case 'Pipe':
        factory = Pipe;
        break;
      case 'Injectable':
        factory = Injectable;
        break;
      case 'Input':
        factory = Input;
        break;
      case 'Output':
        factory = Output;
        break;
      default:
        throw new Error(`Unknown decorator type: ${name}`);
    }
    return decorator instanceof factory || decorator.ngMetadataName === name;
  };
}
