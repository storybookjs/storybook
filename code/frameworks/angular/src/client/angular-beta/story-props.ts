import type { ICollection } from '../types.ts';

type ArgCopy = {
  value: object;
  source: object;
  prototype: object | null;
  extensible: boolean;
  descriptors: PropertyDescriptorMap;
  parents: Set<ArgCopy>;
};

export type StoryArgCopies = WeakMap<object, ArgCopy>;

function isArgContainer(value: unknown): value is object {
  if (value === null || typeof value !== 'object') {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null || prototype === Array.prototype;
}

function sameSource(before: ArgCopy, after: ArgCopy): boolean {
  if (before.prototype !== after.prototype || before.extensible !== after.extensible) {
    return false;
  }

  const beforeKeys = Reflect.ownKeys(before.descriptors);
  const afterKeys = Reflect.ownKeys(after.descriptors);
  return (
    beforeKeys.length === afterKeys.length &&
    afterKeys.every((key, index) => {
      if (key !== beforeKeys[index]) {
        return false;
      }
      const a: PropertyDescriptor = Reflect.get(before.descriptors, key);
      const b: PropertyDescriptor = Reflect.get(after.descriptors, key);
      return (
        Object.is(a.value, b.value) &&
        a.get === b.get &&
        a.set === b.set &&
        a.writable === b.writable &&
        a.enumerable === b.enumerable &&
        a.configurable === b.configurable
      );
    })
  );
}

export function isolateStoryProps(
  props: ICollection | undefined,
  storyArgs: ICollection | undefined,
  previousCopies?: StoryArgCopies
) {
  const copies: StoryArgCopies = new WeakMap();
  if (!props || !storyArgs) {
    return { props, copies };
  }

  const changed = new Set<ArgCopy>();
  const capture = (source: object): ArgCopy => {
    const existing = copies.get(source);
    if (existing) {
      return existing;
    }

    const before = previousCopies?.get(source);
    const entry: ArgCopy = {
      value: before?.value ?? source,
      source,
      prototype: Object.getPrototypeOf(source),
      extensible: Object.isExtensible(source),
      descriptors: Object.getOwnPropertyDescriptors(source),
      parents: new Set(),
    };
    copies.set(source, entry);
    if (!before || !sameSource(before, entry)) {
      changed.add(entry);
    }

    for (const key of Reflect.ownKeys(entry.descriptors)) {
      const descriptor: PropertyDescriptor = Reflect.get(entry.descriptors, key);
      if (isArgContainer(descriptor.value)) {
        capture(descriptor.value).parents.add(entry);
      }
    }
    return entry;
  };

  const directArgs = new Set(Object.values(storyArgs));
  const inputCopies = new Map<string, ArgCopy>();
  for (const [name, value] of Object.entries(props)) {
    const isStoryArg = Object.hasOwn(storyArgs, name)
      ? storyArgs[name] === value
      : directArgs.has(value);
    if (isStoryArg && isArgContainer(value)) {
      inputCopies.set(name, capture(value));
    }
  }
  if (!inputCopies.size) {
    return { props, copies };
  }

  // Rebuild ancestors of changed values so aliases still point to the same rendered object.
  for (const entry of changed) {
    entry.value = Array.isArray(entry.source) ? [] : Object.create(entry.prototype);
    for (const parent of entry.parents) {
      changed.add(parent);
    }
  }
  for (const entry of changed) {
    const descriptors = Object.fromEntries(
      Reflect.ownKeys(entry.descriptors).map((key) => {
        const descriptor: PropertyDescriptor = Reflect.get(entry.descriptors, key);
        const child = copies.get(descriptor.value);
        return [key, child ? { ...descriptor, value: child.value } : descriptor];
      })
    );
    Object.defineProperties(entry.value, descriptors);
    if (!entry.extensible) {
      Object.preventExtensions(entry.value);
    }
  }

  const isolatedProps = { ...props };
  for (const [name, entry] of inputCopies) {
    isolatedProps[name] = entry.value;
  }
  return { props: isolatedProps, copies };
}
