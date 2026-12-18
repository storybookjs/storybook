import { CommonModule } from '@angular/common';
import { Component, Directive, Injectable, InjectionToken, NgModule, Pipe } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import {
  BrowserAnimationsModule,
  NoopAnimationsModule,
  provideAnimations,
  provideNoopAnimations,
} from '@angular/platform-browser/animations';
import { describe, expect, it, vi } from 'vitest';

import type { NgModuleMetadata } from '../../types.ts';
import { WithOfficialModule } from '../__testfixtures__/test.module.ts';
import { PropertyExtractor } from './PropertyExtractor.ts';

const TEST_TOKEN = new InjectionToken('testToken');
const TestTokenProvider = { provide: TEST_TOKEN, useValue: 123 };
const TestService = Injectable()(class {});
const TestComponent1 = Component({ standalone: false })(class {});
const TestComponent2 = Component({ standalone: false })(class {});
const StandaloneTestComponent = Component({})(class {});
const StandaloneTestDirective = Directive({})(class {});
const StandaloneTestPipe = Pipe({ name: 'standalonePipe' })(class {});
const ExplicitStandaloneTestPipe = Pipe({ name: 'explicitPipe', standalone: true })(class {});
const NonStandaloneTestPipe = Pipe({ name: 'nonStandalonePipe', standalone: false })(class {});
const MixedTestComponent1 = Component({})(class extends StandaloneTestComponent {});
const MixedTestComponent2 = Component({ standalone: false })(class extends MixedTestComponent1 {});
const MixedTestComponent3 = Component({})(class extends MixedTestComponent2 {});
const TestModuleWithDeclarations = NgModule({ declarations: [TestComponent1] })(class {});
const TestModuleWithImportsAndProviders = NgModule({
  imports: [TestModuleWithDeclarations],
  providers: [TestTokenProvider],
})(class {});

const analyzeMetadata = async (metadata: NgModuleMetadata, component?: any) => {
  const propertyExtractor = new PropertyExtractor(metadata, component);
  await propertyExtractor.init();
  return propertyExtractor;
};
const extractImports = async (metadata: NgModuleMetadata, component?: any) => {
  const propertyExtractor = new PropertyExtractor(metadata, component);
  await propertyExtractor.init();
  return propertyExtractor.imports;
};
const extractDeclarations = async (metadata: NgModuleMetadata, component?: any) => {
  const propertyExtractor = new PropertyExtractor(metadata, component);
  await propertyExtractor.init();
  return propertyExtractor.declarations;
};
const extractProviders = async (metadata: NgModuleMetadata, component?: any) => {
  const propertyExtractor = new PropertyExtractor(metadata, component);
  await propertyExtractor.init();
  return propertyExtractor.providers;
};
const extractApplicationProviders = async (metadata: NgModuleMetadata, component?: any) => {
  const propertyExtractor = new PropertyExtractor(metadata, component);
  await propertyExtractor.init();
  return propertyExtractor.applicationProviders;
};

describe('PropertyExtractor', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  describe('analyzeMetadata', () => {
    it('should remove BrowserModule', async () => {
      const metadata = {
        imports: [BrowserModule],
      };
      const { imports, providers, applicationProviders } = await analyzeMetadata(metadata);
      expect(imports.flat(Number.MAX_VALUE)).toEqual([CommonModule]);
      expect(providers.flat(Number.MAX_VALUE)).toEqual([]);
      expect(applicationProviders.flat(Number.MAX_VALUE)).toEqual([]);
    });

    it('should remove BrowserAnimationsModule and use its providers instead', async () => {
      const metadata = {
        imports: [BrowserAnimationsModule],
      };
      const { imports, providers, applicationProviders } = await analyzeMetadata(metadata);
      expect(imports.flat(Number.MAX_VALUE)).toEqual([CommonModule]);
      expect(providers.flat(Number.MAX_VALUE)).toEqual([]);
      expect(applicationProviders.flat(Number.MAX_VALUE)).toEqual(provideAnimations());
    });

    it('should remove NoopAnimationsModule and use its providers instead', async () => {
      const metadata = {
        imports: [NoopAnimationsModule],
      };
      const { imports, providers, applicationProviders } = await analyzeMetadata(metadata);
      expect(imports.flat(Number.MAX_VALUE)).toEqual([CommonModule]);
      expect(providers.flat(Number.MAX_VALUE)).toEqual([]);
      expect(applicationProviders.flat(Number.MAX_VALUE)).toEqual(provideNoopAnimations());
    });

    it('should remove Browser/Animations modules recursively', async () => {
      const metadata = {
        imports: [BrowserAnimationsModule, BrowserModule],
      };
      const { imports, providers, applicationProviders } = await analyzeMetadata(metadata);
      expect(imports.flat(Number.MAX_VALUE)).toEqual([CommonModule]);
      expect(providers.flat(Number.MAX_VALUE)).toEqual([]);
      expect(applicationProviders.flat(Number.MAX_VALUE)).toEqual(provideAnimations());
    });

    it('should not destructure Angular official module', async () => {
      const metadata = {
        imports: [WithOfficialModule],
      };
      const { imports, providers, applicationProviders } = await analyzeMetadata(metadata);
      expect(imports.flat(Number.MAX_VALUE)).toEqual([CommonModule, WithOfficialModule]);
      expect(providers.flat(Number.MAX_VALUE)).toEqual([]);
      expect(applicationProviders.flat(Number.MAX_VALUE)).toEqual([]);
    });
  });

  describe('extractImports', () => {
    it('should return Angular official modules', async () => {
      const imports = await extractImports({ imports: [TestModuleWithImportsAndProviders] });
      expect(imports).toEqual([CommonModule, TestModuleWithImportsAndProviders]);
    });

    it('should return standalone components', async () => {
      const imports = await extractImports(
        {
          imports: [TestModuleWithImportsAndProviders],
        },
        StandaloneTestComponent
      );
      expect(imports).toEqual([
        CommonModule,
        TestModuleWithImportsAndProviders,
        StandaloneTestComponent,
      ]);
    });

    it('should return standalone directives', async () => {
      const imports = await extractImports(
        {
          imports: [TestModuleWithImportsAndProviders],
        },
        StandaloneTestDirective
      );
      expect(imports).toEqual([
        CommonModule,
        TestModuleWithImportsAndProviders,
        StandaloneTestDirective,
      ]);
    });
  });

  describe('standalone pipes', () => {
    it('should add standalone pipes to imports, not declarations', async () => {
      const extractor = await analyzeMetadata({}, StandaloneTestPipe);
      expect(extractor.imports).toEqual([CommonModule, StandaloneTestPipe]);
      expect(extractor.declarations).toEqual([]);
    });

    it('should add explicitly standalone pipes to imports, not declarations', async () => {
      const extractor = await analyzeMetadata({}, ExplicitStandaloneTestPipe);
      expect(extractor.imports).toEqual([CommonModule, ExplicitStandaloneTestPipe]);
      expect(extractor.declarations).toEqual([]);
    });

    it('should not duplicate a standalone pipe already present in moduleMetadata.imports', async () => {
      const extractor = await analyzeMetadata(
        { imports: [StandaloneTestPipe] },
        StandaloneTestPipe
      );
      expect(extractor.imports).toEqual([CommonModule, StandaloneTestPipe]);
      expect(extractor.declarations).toEqual([]);
    });

    it('should add non-standalone pipes to declarations', async () => {
      const extractor = await analyzeMetadata({}, NonStandaloneTestPipe);
      expect(extractor.imports).toEqual([CommonModule]);
      expect(extractor.declarations).toEqual([NonStandaloneTestPipe]);
    });
  });

  describe('extractDeclarations', () => {
    it('should return an array of declarations that contains `storyComponent`', async () => {
      const declarations = await extractDeclarations(
        { declarations: [TestComponent1] },
        TestComponent2
      );
      expect(declarations).toEqual([TestComponent1, TestComponent2]);
    });
  });

  describe('analyzeDecorators', () => {
    it('isStandalone should be false', () => {
      const { isStandalone } = PropertyExtractor.analyzeDecorators(TestComponent1);
      expect(isStandalone).toBe(false);
    });

    it('isStandalone should be true', () => {
      const { isStandalone } = PropertyExtractor.analyzeDecorators(StandaloneTestComponent);
      expect(isStandalone).toBe(true);
    });

    it('isStandalone should be true', () => {
      const { isStandalone } = PropertyExtractor.analyzeDecorators(MixedTestComponent1);
      expect(isStandalone).toBe(true);
    });

    it('isStandalone should be false', () => {
      const { isStandalone } = PropertyExtractor.analyzeDecorators(MixedTestComponent2);
      expect(isStandalone).toBe(false);
    });

    it('isStandalone should be true for standalone pipes', () => {
      expect(PropertyExtractor.analyzeDecorators(StandaloneTestPipe).isStandalone).toBe(true);
      expect(PropertyExtractor.analyzeDecorators(ExplicitStandaloneTestPipe).isStandalone).toBe(
        true
      );
    });

    it('isStandalone should be false for non-standalone pipes', () => {
      expect(PropertyExtractor.analyzeDecorators(NonStandaloneTestPipe).isStandalone).toBe(false);
    });

    it('isStandalone should be true', () => {
      const { isStandalone } = PropertyExtractor.analyzeDecorators(MixedTestComponent3);
      expect(isStandalone).toBe(true);
    });
  });

  describe('extractProviders', () => {
    it('should return an array of providers', async () => {
      const providers = await extractProviders({
        providers: [TestService],
      });
      expect(providers).toEqual([TestService]);
    });

    it('should return an array of singletons extracted', async () => {
      const singeltons = await extractApplicationProviders({
        imports: [BrowserAnimationsModule],
      });

      expect(singeltons).toEqual(provideAnimations());
    });
  });
});
