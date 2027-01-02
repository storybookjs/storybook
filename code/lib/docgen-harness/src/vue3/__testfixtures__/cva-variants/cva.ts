// class-variance-authority's types (0.7), with a small implementation for the fixture to render.
type ClassValue = string | null | undefined;
type ClassProp =
  | { class: ClassValue; className?: never }
  | { class?: never; className: ClassValue }
  | { class?: never; className?: never };
type OmitUndefined<T> = T extends undefined ? never : T;
type StringToBoolean<T> = T extends 'true' | 'false' ? boolean : T;
export type VariantProps<Component extends (...args: any) => any> = Omit<
  OmitUndefined<Parameters<Component>[0]>,
  'class' | 'className'
>;
type ConfigSchema = Record<string, Record<string, ClassValue>>;
type ConfigVariants<T extends ConfigSchema> = {
  [Variant in keyof T]?: StringToBoolean<keyof T[Variant]> | null | undefined;
};
type Config<T> = T extends ConfigSchema
  ? { variants?: T; defaultVariants?: ConfigVariants<T> }
  : never;
type Props<T> = T extends ConfigSchema ? ConfigVariants<T> & ClassProp : ClassProp;

export const cva =
  <T>(base?: ClassValue, config?: Config<T>) =>
  (props?: Props<T>): string => {
    const variants = (config?.variants ?? {}) as Record<string, Record<string, ClassValue>>;
    const defaults = (config?.defaultVariants ?? {}) as Record<string, unknown>;
    const chosen = (props ?? {}) as Record<string, unknown>;
    return [
      base,
      ...Object.keys(variants).map((name) =>
        // `null` turns a variant off, where `undefined` falls back to its default.
        chosen[name] === null ? null : variants[name][String(chosen[name] ?? defaults[name])]
      ),
    ]
      .filter(Boolean)
      .join(' ');
  };
