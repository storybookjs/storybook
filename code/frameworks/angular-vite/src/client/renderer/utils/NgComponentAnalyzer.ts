import type { Type } from '@angular/core';
import {
  Component,
  Directive,
  Input,
  Output,
  Pipe,
  ɵReflectionCapabilities as ReflectionCapabilities,
  ɵgetComponentDef as getComponentDef,
} from '@angular/core';

const reflectionCapabilities = new ReflectionCapabilities();

export type ComponentInputsOutputs = {
  inputs: {
    propName: string;
    templateName: string;
  }[];
  outputs: {
    propName: string;
    templateName: string;
  }[];
};

/** Returns component Inputs / Outputs by browsing these properties and decorator */
export const getComponentInputsOutputs = (component: any): ComponentInputsOutputs => {
  const componentMetadata = getComponentDecoratorMetadata(component);
  const componentPropsMetadata = getComponentPropsDecoratorMetadata(component);

  const initialValue: ComponentInputsOutputs = {
    inputs: [],
    outputs: [],
  };

  // Adds the I/O present in @Component metadata
  if (componentMetadata && componentMetadata.inputs) {
    initialValue.inputs.push(
      ...componentMetadata.inputs.map((i) => ({
        propName: typeof i === 'string' ? i : i.name,
        templateName: typeof i === 'string' ? i : (i.alias ?? i.name),
      }))
    );
  }
  if (componentMetadata && componentMetadata.outputs) {
    initialValue.outputs.push(
      ...componentMetadata.outputs.map((i) => ({ propName: i, templateName: i }))
    );
  }

  // Browses component properties to extract I/O
  // Filters properties that have the same name as the one present in the @Component property
  const decoratorDerived: ComponentInputsOutputs = !componentPropsMetadata
    ? initialValue
    : Object.entries(componentPropsMetadata).reduce((previousValue, [propertyName, values]) => {
        const value = values.find((v) => v instanceof Input || v instanceof Output);
        if (value instanceof Input) {
          const inputToAdd = {
            propName: propertyName,
            templateName: value.bindingPropertyName ?? value.alias ?? propertyName,
          };

          const previousInputsFiltered = previousValue.inputs.filter(
            (i) => i.templateName !== propertyName
          );
          return {
            ...previousValue,
            inputs: [...previousInputsFiltered, inputToAdd],
          };
        }
        if (value instanceof Output) {
          const outputToAdd = {
            propName: propertyName,
            templateName: value.bindingPropertyName ?? value.alias ?? propertyName,
          };

          const previousOutputsFiltered = previousValue.outputs.filter(
            (i) => i.templateName !== propertyName
          );
          return {
            ...previousValue,
            outputs: [...previousOutputsFiltered, outputToAdd],
          };
        }
        return previousValue;
      }, initialValue);

  return addCompiledInputsOutputs(component, decoratorDerived);
};

const hasEntry = (
  list: { propName: string; templateName: string }[],
  propName: string,
  templateName: string
) => list.some((e) => e.propName === propName || e.templateName === templateName);

// A deferred `hostDirectives` list is a function, and its configs keep the compiled
// `['inner', 'outer', ...]` pairs that a resolved definition has already turned into
// `{ inner: 'outer' }`.
const hostDirectiveConfigs = (def: any): any[] =>
  (def.hostDirectives ?? []).flatMap((entry: any) =>
    typeof entry === 'function' ? entry() : [entry]
  );

const hostBindingNames = (bindings: string[] | Record<string, string> | undefined): string[] =>
  Array.isArray(bindings)
    ? bindings.filter((_, index) => index % 2 === 1)
    : Object.values(bindings ?? {});

const addCompiledInputsOutputs = (
  component: any,
  base: ComponentInputsOutputs
): ComponentInputsOutputs => {
  const result: ComponentInputsOutputs = {
    inputs: [...base.inputs],
    outputs: [...base.outputs],
  };

  let def: any;
  try {
    def = getComponentDef(component);
  } catch {
    // `ɵgetComponentDef` may be unavailable for non-component classes.
    return result;
  }
  if (!def) {
    return result;
  }

  // `ɵcmp` keys the I/O maps by template (binding) name, not property name:
  //   def.inputs:  { [templateName]: propName | [propName, flags, transform] }
  //   def.outputs: { [templateName]: propName }
  for (const templateName of Object.keys(def.inputs ?? {})) {
    const rawPropName = def.inputs[templateName];
    const propName = Array.isArray(rawPropName)
      ? (rawPropName[0] ?? templateName)
      : (rawPropName ?? templateName);
    if (!hasEntry(result.inputs, propName, templateName)) {
      result.inputs.push({ propName, templateName });
    }
  }
  for (const templateName of Object.keys(def.outputs ?? {})) {
    const propName = def.outputs[templateName] ?? templateName;
    if (!hasEntry(result.outputs, propName, templateName)) {
      result.outputs.push({ propName, templateName });
    }
  }

  for (const config of hostDirectiveConfigs(def)) {
    for (const bucket of ['inputs', 'outputs'] as const) {
      for (const templateName of hostBindingNames(config[bucket])) {
        if (!result[bucket].some((entry) => entry.templateName === templateName)) {
          result[bucket].push({ propName: templateName, templateName });
        }
      }
    }
  }

  return result;
};

/**
 * What a template matches a component or directive by, and what it can set on it, as Angular
 * compiled them: its selectors, in Angular's `CssSelectorList` form, the template names of its
 * inputs, with those its host directives take, and the selectors a component projects its content
 * by. `undefined` for a class without such a definition, or with one of another shape.
 */
export const getCompiledSelectorsInputs = (
  type: unknown
): { selectors: unknown[][]; inputs: string[]; projects: string[] } | undefined => {
  try {
    // A directive's definition is `ɵdir`, where Angular's own `getDirectiveDef` reads it.
    const def = getComponentDef(type as Type<unknown>) ?? (type as any)?.ɵdir;
    const { selectors, inputs, ngContentSelectors = [] } = def ?? {};
    if (
      !Array.isArray(selectors) ||
      !selectors.every(Array.isArray) ||
      !(inputs instanceof Object)
    ) {
      return undefined;
    }
    const hosted = hostDirectiveConfigs(def).flatMap((config) => hostBindingNames(config.inputs));
    return { selectors, inputs: [...Object.keys(inputs), ...hosted], projects: ngContentSelectors };
  } catch {
    return undefined;
  }
};

export const isDeclarable = (component: any): boolean => {
  if (!component) {
    return false;
  }

  const decorators = reflectionCapabilities.annotations(component);

  return !!(decorators || []).find(
    (d) => d instanceof Directive || d instanceof Pipe || d instanceof Component
  );
};

export const isComponent = (component: any): component is Type<unknown> => {
  if (!component) {
    return false;
  }

  const decorators = reflectionCapabilities.annotations(component);

  return (decorators || []).some((d) => d instanceof Component);
};

export const isStandaloneComponent = (component: any): component is Type<unknown> => {
  if (!component) {
    return false;
  }

  const decorators = reflectionCapabilities.annotations(component);

  return (decorators || []).some(
    (d) => (d instanceof Component || d instanceof Directive || d instanceof Pipe) && d.standalone
  );
};

/** Returns all component decorator properties is used to get all `@Input` and `@Output` Decorator */
export const getComponentPropsDecoratorMetadata = (component: any) => {
  return reflectionCapabilities.propMetadata(component);
};

/** Returns component decorator `@Component` */
export const getComponentDecoratorMetadata = (component: any): Component | undefined => {
  const decorators = reflectionCapabilities.annotations(component);

  return decorators.reverse().find((d) => d instanceof Component);
};
