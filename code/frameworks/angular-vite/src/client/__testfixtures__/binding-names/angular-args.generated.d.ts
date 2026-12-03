import type { AngularBindingNames } from '../../public-types.ts';

declare module './button.component' {
  interface BaseComponent {
    readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{
      text: 'label';
    }>;
  }
  interface ButtonComponent {
    readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{
      ariaLabel: 'aria-label';
      backgroundColor: 'background-color';
      close: 'closed';
      pressed: 'press';
      size: 'button-size';
      tabIndex: 'tab-index';
      value: 'val';
      width: 'max-width';
    }>;
  }
  interface InheritsComponent {
    readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{
      text: 'label';
    }>;
  }
  interface ReAliasesComponent {
    readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{
      text: 'caption';
    }>;
  }
  interface SelectComponent<TOption, TValue> {
    readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{
      options: 'select-options';
    }>;
  }
  interface TwoWayComponent {
    readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{
      value: 'val';
    }>;
  }
  interface UnAliasesComponent {
    readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{}>;
  }
}

declare module './default-export.component' {
  export default interface CardComponent {
    readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{
      tone: 'kind';
    }>;
  }
}
