// @vitest-environment happy-dom

import type { NgModule, Type } from '@angular/core';
import {
  Component,
  Directive,
  EventEmitter,
  Input,
  Output,
  computed,
  contentChildren,
  inject,
  isSignal,
  signal,
  viewChildren,
} from '@angular/core';
import { describe, expect, it } from 'vitest';

import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import type { ICollection } from '../types.ts';
import { getApplication } from './StorybookModule.ts';
import { storyPropsProvider } from './StorybookProvider.ts';
import { PropertyExtractor } from './utils/PropertyExtractor.ts';

describe('StorybookModule', () => {
  describe('getStorybookModuleMetadata', () => {
    describe('with simple component', () => {
      @Component({
        selector: 'foo',
        template: `
          <p id="input">{{ input }}</p>
          <p id="inputBindingPropertyName">{{ localPropertyName }}</p>
          <p id="setterCallNb">{{ setterCallNb }}</p>
          <p id="localProperty">{{ localProperty }}</p>
          <p id="localFunction">{{ localFunction() }}</p>
          <p id="output" (click)="output.emit('outputEmitted')"></p>
          <p id="outputBindingPropertyName" (click)="localOutput.emit('outputEmitted')"></p>
        `,
      })
      class FooComponent {
        @Input()
        public input?: string;

        @Input('inputBindingPropertyName')
        public localPropertyName?: string;

        @Input()
        public set setter(value: string) {
          this.setterCallNb += 1;
        }

        @Output()
        public output = new EventEmitter<string>();

        @Output('outputBindingPropertyName')
        public localOutput = new EventEmitter<string>();

        public localProperty?: string;

        public localFunction = () => '';

        public setterCallNb = 0;
      }

      it('should initialize inputs', async () => {
        const props = {
          input: 'input',
          inputBindingPropertyName: 'inputBindingPropertyName',
          localProperty: 'localProperty',
          localFunction: () => 'localFunction',
        };

        const analyzedMetadata = new PropertyExtractor({}, FooComponent);
        await analyzedMetadata.init();

        const application = getApplication({
          storyFnAngular: { props },
          component: FooComponent,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });

        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(new BehaviorSubject<ICollection | undefined>(props))],
        });
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('p#input').innerHTML).toEqual(props.input);
        expect(fixture.nativeElement.querySelector('p#inputBindingPropertyName').innerHTML).toEqual(
          props.inputBindingPropertyName
        );
        expect(fixture.nativeElement.querySelector('p#localProperty').innerHTML).toEqual(
          props.localProperty
        );
        expect(fixture.nativeElement.querySelector('p#localFunction').innerHTML).toEqual(
          props.localFunction()
        );
      });

      it('should initialize outputs', async () => {
        let expectedOutputValue: string | undefined;
        let expectedOutputBindingValue: string | undefined;
        const props = {
          output: (value: string) => {
            expectedOutputValue = value;
          },
          outputBindingPropertyName: (value: string) => {
            expectedOutputBindingValue = value;
          },
        };

        const analyzedMetadata = new PropertyExtractor({}, FooComponent);
        await analyzedMetadata.init();

        const application = getApplication({
          storyFnAngular: { props },
          component: FooComponent,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });

        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(new BehaviorSubject<ICollection | undefined>(props))],
        });
        fixture.detectChanges();

        fixture.nativeElement.querySelector('p#output').click();
        fixture.nativeElement.querySelector('p#outputBindingPropertyName').click();

        expect(expectedOutputValue).toEqual('outputEmitted');
        expect(expectedOutputBindingValue).toEqual('outputEmitted');
      });

      it('should change inputs if storyProps$ Subject emit', async () => {
        const initialProps = {
          input: 'input',
          inputBindingPropertyName: '',
        };
        const storyProps$ = new BehaviorSubject<ICollection | undefined>(initialProps);

        const analyzedMetadata = new PropertyExtractor({}, FooComponent);
        await analyzedMetadata.init();

        const application = getApplication({
          storyFnAngular: { props: initialProps },
          component: FooComponent,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });
        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(storyProps$)],
        });
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('p#input').innerHTML).toEqual(
          initialProps.input
        );
        expect(fixture.nativeElement.querySelector('p#inputBindingPropertyName').innerHTML).toEqual(
          ''
        );

        const newProps = {
          input: 'new input',
          inputBindingPropertyName: 'new inputBindingPropertyName',
          localProperty: 'new localProperty',
          localFunction: () => 'new localFunction',
        };
        storyProps$.next(newProps);
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('p#input').innerHTML).toEqual(newProps.input);
        expect(fixture.nativeElement.querySelector('p#inputBindingPropertyName').innerHTML).toEqual(
          newProps.inputBindingPropertyName
        );
        expect(fixture.nativeElement.querySelector('p#localProperty').innerHTML).toEqual(
          newProps.localProperty
        );
        expect(fixture.nativeElement.querySelector('p#localFunction').innerHTML).toEqual(
          newProps.localFunction()
        );
      });

      it('should override outputs if storyProps$ Subject emit', async () => {
        let expectedOutputValue;
        let expectedOutputBindingValue;
        const initialProps = {
          input: '',
          output: (value: string) => {
            expectedOutputValue = value;
          },
          outputBindingPropertyName: (value: string) => {
            expectedOutputBindingValue = value;
          },
        };
        const storyProps$ = new BehaviorSubject<ICollection | undefined>(initialProps);

        const analyzedMetadata = new PropertyExtractor({}, FooComponent);
        await analyzedMetadata.init();

        const application = getApplication({
          storyFnAngular: { props: initialProps },
          component: FooComponent,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });
        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(storyProps$)],
        });
        fixture.detectChanges();

        const newProps = {
          input: 'new input',
          output: () => {
            expectedOutputValue = 'should be called';
          },
          outputBindingPropertyName: () => {
            expectedOutputBindingValue = 'should be called';
          },
        };
        storyProps$.next(newProps);
        fixture.detectChanges();

        fixture.nativeElement.querySelector('p#output').click();
        fixture.nativeElement.querySelector('p#outputBindingPropertyName').click();

        expect(fixture.nativeElement.querySelector('p#input').innerHTML).toEqual(newProps.input);
        expect(expectedOutputValue).toEqual('should be called');
        expect(expectedOutputBindingValue).toEqual('should be called');
      });

      it('should change template inputs if storyProps$ Subject emit', async () => {
        const initialProps = {
          color: 'red',
          input: 'input',
        };
        const storyProps$ = new BehaviorSubject<ICollection | undefined>(initialProps);

        const analyzedMetadata = new PropertyExtractor({}, FooComponent);
        await analyzedMetadata.init();

        const application = getApplication({
          storyFnAngular: {
            props: initialProps,
            template: '<p [style.color]="color"><foo [input]="input"></foo></p>',
          },
          component: FooComponent,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });
        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(storyProps$)],
        });
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('p').style.color).toEqual('red');
        expect(fixture.nativeElement.querySelector('p#input').innerHTML).toEqual(
          initialProps.input
        );

        const newProps = {
          color: 'black',
          input: 'new input',
        };
        storyProps$.next(newProps);
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('p').style.color).toEqual('black');
        expect(fixture.nativeElement.querySelector('p#input').innerHTML).toEqual(newProps.input);
      });

      it('should call the Input() setter the right number of times', async () => {
        const initialProps = {
          setter: 'init',
        };
        const storyProps$ = new BehaviorSubject<ICollection | undefined>(initialProps);

        const analyzedMetadata = new PropertyExtractor({}, FooComponent);
        await analyzedMetadata.init();

        const application = getApplication({
          storyFnAngular: { props: initialProps },
          component: FooComponent,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });
        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(storyProps$)],
        });

        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('p#setterCallNb').innerHTML).toEqual('1');

        const newProps = {
          setter: 'new setter value',
        };
        storyProps$.next(newProps);
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('p#setterCallNb').innerHTML).toEqual('2');
      });
    });

    describe('with host directive inputs', () => {
      @Directive({ standalone: true })
      class HostDirective {
        @Input() value = 'unset';
        @Input('directiveAlias') aliasedValue = 'unset';
      }

      @Component({
        selector: 'host-inputs',
        template:
          '<p id="value">{{ directive.value }}</p><p id="alias">{{ directive.aliasedValue }}</p>',
        hostDirectives: [
          { directive: HostDirective, inputs: ['value', 'directiveAlias: publicValue'] },
        ],
      })
      class HostComponent {
        directive = inject(HostDirective);
      }

      @Component({
        selector: 'inherited-host-inputs',
        template:
          '<p id="value">{{ directive.value }}</p><p id="alias">{{ directive.aliasedValue }}</p>',
      })
      class ChildComponent extends HostComponent {}

      it.each([
        { component: HostComponent, label: 'direct' },
        { component: ChildComponent, label: 'inherited' },
      ])('initializes and updates $label host directive inputs', async ({ component }) => {
        const props = { value: 'initial', publicValue: 'initial alias' };
        const storyProps$ = new BehaviorSubject<ICollection | undefined>(props);
        const analyzedMetadata = new PropertyExtractor({}, component);
        await analyzedMetadata.init();
        const application = getApplication({
          storyFnAngular: { props },
          component,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });
        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(storyProps$)],
        });
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('#value').textContent).toEqual('initial');
        expect(fixture.nativeElement.querySelector('#alias').textContent).toEqual('initial alias');

        storyProps$.next({ value: 'updated', publicValue: 'updated alias' });
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('#value').textContent).toEqual('updated');
        expect(fixture.nativeElement.querySelector('#alias').textContent).toEqual('updated alias');
      });
    });

    describe('with host directive outputs', () => {
      @Directive({ standalone: true, host: { '(click)': "opened.emit('from directive')" } })
      class HostDirective {
        @Output() opened = new EventEmitter<string>();
      }

      @Component({
        selector: 'host-outputs',
        template: '<p id="trigger">trigger</p>',
        hostDirectives: [{ directive: HostDirective, outputs: ['opened: publicOpened'] }],
      })
      class HostComponent {}

      @Component({ selector: 'inherited-host-outputs', template: '<p id="trigger">trigger</p>' })
      class ChildComponent extends HostComponent {}

      it.each([
        { component: HostComponent, label: 'direct' },
        { component: ChildComponent, label: 'inherited' },
      ])('calls the story handler for $label host directive outputs', async ({ component }) => {
        const emitted: string[] = [];
        const props = { publicOpened: (value: string) => emitted.push(value) };
        const analyzedMetadata = new PropertyExtractor({}, component);
        await analyzedMetadata.init();
        const application = getApplication({
          storyFnAngular: { props },
          component,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });
        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(new BehaviorSubject<ICollection | undefined>(props))],
        });
        fixture.detectChanges();

        fixture.nativeElement.querySelector('#trigger').click();

        expect(emitted).toEqual(['from directive']);
      });
    });

    describe('with component without selector', () => {
      @Component({
        template: ` The content `,
      })
      class WithoutSelectorComponent {}

      it('should display the component', async () => {
        const props = {};

        const analyzedMetadata = new PropertyExtractor(
          { entryComponents: [WithoutSelectorComponent] },
          WithoutSelectorComponent
        );

        await analyzedMetadata.init();

        const application = getApplication({
          storyFnAngular: {
            props,
            moduleMetadata: { entryComponents: [WithoutSelectorComponent] },
          },
          component: WithoutSelectorComponent,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });

        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(new BehaviorSubject<ICollection | undefined>(props))],
        });
        fixture.detectChanges();

        expect(fixture.nativeElement.innerHTML).toContain('The content');
      });
    });

    it('should keep template with an empty value', async () => {
      @Component({
        selector: 'foo',
        template: ` Should not be displayed `,
      })
      class FooComponent {}

      const analyzedMetadata = new PropertyExtractor({}, FooComponent);
      await analyzedMetadata.init();

      const application = getApplication({
        storyFnAngular: { template: '' },
        component: FooComponent,
        targetSelector: 'my-selector',
        analyzedMetadata,
      });

      const { fixture } = await configureTestingModule({
        imports: [application],
        providers: [storyPropsProvider(new BehaviorSubject<ICollection | undefined>({}))],
      });
      fixture.detectChanges();

      expect(fixture.nativeElement.innerHTML).toEqual('');
    });

    describe('with signal-based queries and readonly properties', () => {
      it('preserves contentChildren() signal when story props share the same property name', async () => {
        @Component({
          selector: 'test-option',
          template: '<span class="option"><ng-content></ng-content></span>',
        })
        class OptionComponent {}

        @Component({
          selector: 'test-select',
          template: '<p id="count">{{ options().length }}</p><ng-content></ng-content>',
        })
        class SelectComponent {
          options = contentChildren(OptionComponent);
        }

        const props = {
          options: ['First', 'Second'],
        };
        const storyProps$ = new BehaviorSubject<ICollection | undefined>(props);
        const analyzedMetadata = new PropertyExtractor(
          { imports: [OptionComponent] },
          SelectComponent
        );
        await analyzedMetadata.init();

        const application = getApplication({
          storyFnAngular: {
            props,
            template: `
              <test-select>
                @for (option of options; track option) {
                  <test-option>{{ option }}</test-option>
                }
              </test-select>
            `,
            moduleMetadata: { imports: [OptionComponent] },
          },
          component: SelectComponent,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });

        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(storyProps$)],
        });
        fixture.detectChanges();

        const selectInstance = fixture.debugElement.children[0]
          .componentInstance as SelectComponent;
        expect(isSignal(selectInstance.options)).toBe(true);
        expect(Array.isArray(selectInstance.options())).toBe(true);
        expect(fixture.nativeElement.querySelector('#count').textContent).toBe('0');
        expect(fixture.nativeElement.querySelectorAll('.option').length).toBe(2);

        storyProps$.next({ options: ['First', 'Second', 'Third'] });
        fixture.detectChanges();

        expect(isSignal(selectInstance.options)).toBe(true);
        expect(Array.isArray(selectInstance.options())).toBe(true);
        expect(fixture.nativeElement.querySelectorAll('.option').length).toBe(3);
      });

      it('preserves viewChildren, computed, writable signal, and getter-only properties against matching props', async () => {
        @Component({
          selector: 'test-item',
          template: '<span>item</span>',
        })
        class ItemComponent {}

        @Component({
          selector: 'test-host',
          imports: [ItemComponent],
          template: `
            <test-item></test-item>
            <p id="view-count">{{ items().length }}</p>
            <p id="computed">{{ doubled() }}</p>
            <p id="writable">{{ count() }}</p>
            <p id="getter">{{ label }}</p>
          `,
        })
        class HostComponent {
          items = viewChildren(ItemComponent);
          count = signal(3);
          doubled = computed(() => this.count() * 2);

          get label() {
            return `count:${this.count()}`;
          }
        }

        const props: ICollection = {
          items: ['not-a-signal'],
          doubled: 999,
          count: 100,
          label: 'overwritten',
        };
        const storyProps$ = new BehaviorSubject<ICollection | undefined>(props);
        const analyzedMetadata = new PropertyExtractor({}, HostComponent);
        await analyzedMetadata.init();

        const application = getApplication({
          storyFnAngular: { props },
          component: HostComponent,
          targetSelector: 'my-selector',
          analyzedMetadata,
        });

        const { fixture } = await configureTestingModule({
          imports: [application],
          providers: [storyPropsProvider(storyProps$)],
        });
        fixture.detectChanges();

        const hostInstance = fixture.debugElement.children[0].componentInstance as HostComponent;
        expect(isSignal(hostInstance.items)).toBe(true);
        expect(Array.isArray(hostInstance.items())).toBe(true);
        expect(isSignal(hostInstance.doubled)).toBe(true);
        expect(isSignal(hostInstance.count)).toBe(true);
        expect(fixture.nativeElement.querySelector('#view-count').textContent).toBe('0');
        expect(fixture.nativeElement.querySelector('#computed').textContent).toBe('6');
        expect(fixture.nativeElement.querySelector('#writable').textContent).toBe('3');
        expect(fixture.nativeElement.querySelector('#getter').textContent).toBe('count:3');

        storyProps$.next({ count: signal(5) });
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('#writable').textContent).toBe('5');
        expect(fixture.nativeElement.querySelector('#getter').textContent).toBe('count:5');
      });
    });
  });

  async function configureTestingModule(ngModule: NgModule & { imports: [Type<unknown>] }) {
    await TestBed.configureTestingModule(ngModule).compileComponents();

    const fixture = TestBed.createComponent(ngModule.imports[0]);

    return {
      fixture,
    };
  }
});
