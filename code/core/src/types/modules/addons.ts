import type { FC, PropsWithChildren, ReactElement, ReactNode } from 'react';

import type { RenderData as RouterData } from '../../router/types.ts';
import type { ThemeVars } from '../../theming/types.ts';
import type {
  API_Layout,
  API_LayoutCustomisations,
  API_PanelPositions,
  API_SidebarOptions,
  API_UI,
} from './api.ts';
import type { API_HashEntry, API_StoryEntry } from './api-stories.ts';
import type {
  Args,
  ArgsStoryFn as ArgsStoryFnForFramework,
  DecoratorFunction as DecoratorFunctionForFramework,
  InputType,
  LegacyStoryFn as LegacyStoryFnForFramework,
  LoaderFunction as LoaderFunctionForFramework,
  Parameters,
  PartialStoryFn as PartialStoryFnForFramework,
  Renderer,
  StoryContext as StoryContextForFramework,
  StoryFn as StoryFnForFramework,
  StoryId,
  StoryName,
} from './csf.ts';
import type { IndexEntry } from './indexer.ts';

export type Addon_Types = Exclude<
  Addon_TypesEnum,
  Addon_TypesEnum.experimental_PAGE | Addon_TypesEnum.experimental_TEST_PROVIDER
>;

export interface Addon_ArgType<TArg = unknown> extends InputType {
  defaultValue?: TArg & never;
}

export type Addons_ArgTypes<TArgs = Args> = {
  [key in keyof Partial<TArgs>]: Addon_ArgType<TArgs[key]>;
} & {
  // for custom defined args
  [key in string]: Addon_ArgType<unknown>;
};

export type Addon_Comparator<T> = ((a: T, b: T) => boolean) | ((a: T, b: T) => number);
export type Addon_StorySortMethod = 'configure' | 'alphabetical';
export type Addon_StorySortOrder = (string | Addon_StorySortOrder)[];
export interface Addon_StorySortObjectParameter {
  method?: Addon_StorySortMethod;
  order?: Addon_StorySortOrder;
  locales?: string;
  includeNames?: boolean;
}

// The `any` here is the story store's `StoreItem` record. Ideally we should probably only
// pass a defined subset of that full data, but we pass it all so far :shrug:
export type IndexEntryLegacy = [StoryId, any, Parameters, Parameters];
export type Addon_StorySortComparator = Addon_Comparator<IndexEntryLegacy>;
export type Addon_StorySortParameter = Addon_StorySortComparator | Addon_StorySortObjectParameter;
export type Addon_StorySortComparatorV7 = Addon_Comparator<IndexEntry>;
export type Addon_StorySortParameterV7 =
  | Addon_StorySortComparatorV7
  | Addon_StorySortObjectParameter
  | Addon_StorySortOrder;

// TODO: remove all these types, they belong in the renderer and csf-package

export interface Addon_OptionsParameter extends Object {
  theme?: {
    base: string;
    brandTitle?: string;
  };
  [key: string]: any;
}

export interface Addon_OptionsParameterV7 extends Object {
  theme?: {
    base: string;
    brandTitle?: string;
  };
  [key: string]: any;
}

export type Addon_StoryContext<TRenderer extends Renderer = Renderer> =
  StoryContextForFramework<TRenderer>;
export type Addon_StoryContextUpdate = Partial<Addon_StoryContext>;

interface Addon_ReturnTypeFramework<ReturnType> extends Renderer {
  component: any;
  storyResult: ReturnType;
  canvasElement: any;
}
export type Addon_PartialStoryFn<ReturnType = unknown> = PartialStoryFnForFramework<
  Addon_ReturnTypeFramework<ReturnType>
>;
export type Addon_LegacyStoryFn<ReturnType = unknown> = LegacyStoryFnForFramework<
  Addon_ReturnTypeFramework<ReturnType>
>;
export type Addon_ArgsStoryFn<ReturnType = unknown> = ArgsStoryFnForFramework<
  Addon_ReturnTypeFramework<ReturnType>
>;
export type Addon_StoryFn<ReturnType = unknown> = StoryFnForFramework<
  Addon_ReturnTypeFramework<ReturnType>
>;

export type Addon_DecoratorFunction<StoryFnReturnType = unknown> = DecoratorFunctionForFramework<
  Addon_ReturnTypeFramework<StoryFnReturnType>
>;
export type Addon_LoaderFunction = LoaderFunctionForFramework<Addon_ReturnTypeFramework<unknown>>;

export interface Addon_WrapperSettings {
  options: object;
  parameters: {
    [key: string]: any;
  };
}

export type Addon_StoryWrapper = (
  storyFn: Addon_LegacyStoryFn,
  context: Addon_StoryContext,
  settings: Addon_WrapperSettings
) => any;

export type Addon_MakeDecoratorResult = (...args: any) => any;

export interface Addon_AddStoryArgs<StoryFnReturnType = unknown> {
  id: StoryId;
  name: StoryName;
  storyFn: Addon_StoryFn<StoryFnReturnType>;
  parameters: Parameters;
}

export type Addon_ClientApiAddon<StoryFnReturnType = unknown> = Addon_Type & {
  apply: (a: Addon_StoryApi<StoryFnReturnType>, b: any[]) => any;
};

export interface Addon_ClientApiAddons<StoryFnReturnType> {
  [key: string]: Addon_ClientApiAddon<StoryFnReturnType>;
}

export type Addon_ClientApiReturnFn<StoryFnReturnType = unknown> = (
  ...args: any[]
) => Addon_StoryApi<StoryFnReturnType>;

export interface Addon_StoryApi<StoryFnReturnType = unknown> {
  add: (
    storyName: StoryName,
    storyFn: Addon_StoryFn<StoryFnReturnType>,
    parameters?: Parameters
  ) => Addon_StoryApi<StoryFnReturnType>;
  addDecorator: (
    decorator: Addon_DecoratorFunction<StoryFnReturnType>
  ) => Addon_StoryApi<StoryFnReturnType>;
  addLoader: (decorator: Addon_LoaderFunction) => Addon_StoryApi<StoryFnReturnType>;
  addParameters: (parameters: Parameters) => Addon_StoryApi<StoryFnReturnType>;
  [k: string]: string | Addon_ClientApiReturnFn<StoryFnReturnType>;
}

export interface Addon_ClientStoryApi<StoryFnReturnType = unknown> {}

export type Addon_LoadFn = () => any;
export type Addon_RequireContext = any; // FIXME
export type Addon_Loadable = Addon_RequireContext | [Addon_RequireContext] | Addon_LoadFn;

// CSF types, to be re-org'ed in 6.1

export type Addon_BaseDecorators<StoryFnReturnType> = Array<
  (story: () => StoryFnReturnType, context: Addon_StoryContext) => StoryFnReturnType
>;

export interface Addon_BaseAnnotations<
  TArgs,
  StoryFnReturnType,
  TRenderer extends Renderer = Renderer,
> {
  /**
   * Dynamic data that are provided (and possibly updated by) Storybook and its addons.
   *
   * @see [Args](https://storybook.js.org/docs/writing-stories/args)
   */
  args?: Partial<TArgs>;

  /**
   * ArgTypes encode basic metadata for args, such as `name` and `description`. These get
   * automatically filled in by Storybook Docs.
   *
   * @see [Arg types](https://storybook.js.org/docs/api/arg-types)
   */
  argTypes?: Addons_ArgTypes<TArgs>;

  /**
   * Custom metadata for a story.
   *
   * @see [Parameters](https://storybook.js.org/docs/writing-stories/parameters)
   */
  parameters?: Parameters;

  /**
   * Wrapper components or Storybook decorators that wrap a story.
   *
   * Decorators defined in Meta will be applied to every story variation.
   *
   * @see [Decorators](https://storybook.js.org/docs/writing-stories/decorators)
   */
  decorators?: Addon_BaseDecorators<StoryFnReturnType>;

  /**
   * Define a custom render function for the story(ies). If not passed, a default render function by
   * the framework will be used.
   */
  render?: (args: TArgs, context: Addon_StoryContext<TRenderer>) => StoryFnReturnType;

  /** Function that is executed after the story is rendered. */
  play?: (context: Addon_StoryContext<TRenderer>) => Promise<void> | void;
}

export interface Addon_Annotations<TArgs, StoryFnReturnType> extends Addon_BaseAnnotations<
  TArgs,
  StoryFnReturnType
> {
  /**
   * Used to only include certain named exports as stories. Useful when you want to have non-story
   * exports such as mock data or ignore a few stories.
   *
   * @example
   *
   * ```ts
   * includeStories: ['SimpleStory', 'ComplexStory'];
   * includeStories: /.*Story$/;
   * ```
   *
   * @see [Non-story exports](https://storybook.js.org/docs/writing-stories/csf#non-story-exports)
   */
  includeStories?: string[] | RegExp;

  /**
   * Used to exclude certain named exports. Useful when you want to have non-story exports such as
   * mock data or ignore a few stories.
   *
   * @example
   *
   * ```ts
   * excludeStories: ['simpleData', 'complexData'];
   * excludeStories: /.*Data$/;
   * ```
   *
   * @see [Non-story exports](https://storybook.js.org/docs/writing-stories/csf#non-story-exports)
   */
  excludeStories?: string[] | RegExp;
}

export interface Addon_BaseMeta<ComponentType> {
  /**
   * Title of the story which will be presented in the navigation. **Should be unique.**
   *
   * Stories can be organized in a nested structure using "/" as a separator.
   *
   * Since CSF 3.0 this property is optional.
   *
   * @example
   *
   * ```ts
   * export default { title: 'Design System/Atoms/Button' };
   * ```
   *
   * @see [Story Hierarchy](https://storybook.js.org/docs/writing-stories/naming-components-and-hierarchy)
   */
  title?: string;

  /**
   * Manually set the id of a story, which in particular is useful if you want to rename stories
   * without breaking permalinks.
   *
   * Storybook will prioritize the id over the title for ID generation, if provided, and will
   * prioritize the story.storyName over the export key for display.
   *
   * @see [Sidebar and URLs](https://storybook.js.org/docs/configure/user-interface/sidebar-and-urls#permalink-to-stories)
   */
  id?: string;

  /**
   * The primary component for your story.
   *
   * Used by addons for automatic prop table generation and display of other component metadata.
   */
  component?: ComponentType;

  /**
   * Auxiliary sub-components that are part of the stories.
   *
   * Used by addons for automatic prop table generation and display of other component metadata.
   *
   * @example
   *
   * ```ts
   * import { Button, ButtonGroup } from './components';
   *
   * export default {
   *   subcomponents: { Button, ButtonGroup },
   * };
   * ```
   *
   * By defining them each component will have its tab in the args table.
   */
  subcomponents?: Record<string, ComponentType>;
}

export type Addon_BaseStoryObject<TArgs, StoryFnReturnType> = {
  /** Override the display name in the UI */
  storyName?: string;
};

export type Addon_BaseStoryFn<TArgs, StoryFnReturnType> = {
  (args: TArgs, context: Addon_StoryContext): StoryFnReturnType;
} & Addon_BaseStoryObject<TArgs, StoryFnReturnType>;

export type BaseStory<TArgs, StoryFnReturnType> =
  | Addon_BaseStoryFn<TArgs, StoryFnReturnType>
  | Addon_BaseStoryObject<TArgs, StoryFnReturnType>;

export interface Addon_RenderOptions {
  active: boolean;
}

export type Addon_Type =
  | Addon_BaseType
  | Addon_PageType
  | Addon_WrapperType
  | Addon_TestProviderType
  | Addon_OverlayType
  | Addon_PanelViewType;
export interface Addon_PanelSummaryProps {
  /** Shows the full panel. */
  openPanel: () => void;
}
export interface Addon_BaseType {
  /**
   * The title of the addon. This can be a simple string, but it can also be a
   * React.FunctionComponent or a React.ReactElement.
   */
  title: FC | ReactNode | (() => string);
  /**
   * The name of the addon as plain text, for places that cannot render `title`, such as search.
   *
   * @unstable
   */
  experimental_name?: string;
  /**
   * A short version of the panel, for views that show several panels at once. It is mounted next to
   * the full panel, so share state between the two in a store.
   *
   * @unstable
   */
  experimental_summary?: FC<Addon_PanelSummaryProps>;
  /**
   * The type of the addon.
   *
   * @example
   *
   * ```ts
   * Addon_TypesEnum.PANEL;
   * ```
   */
  type: Exclude<
    Addon_Types,
    | Addon_TypesEnum.PREVIEW
    | Addon_TypesEnum.experimental_PAGE
    | Addon_TypesEnum.experimental_TEST_PROVIDER
    | Addon_TypesEnum.experimental_OVERLAY
    | Addon_TypesEnum.experimental_PANEL_VIEW
  >;
  /**
   * The unique id of the addon.
   *
   * @example 'my-org-name/my-addon-name';
   *
   * @warn This will become non-optional in 8.0
   *
   * This needs to be globally unique, so we recommend prefixing it with your org name or npm package name.
   *
   * Do not prefix with `storybook`, this is reserved for core storybook feature and core addons.
   */
  id?: string;
  /** This will determine the value of `active` prop of your render function. */
  match?: (matchOptions: RouterData) => boolean;
  /**
   * The actual contents of your addon.
   *
   * This is called as a function, so if you want to use hooks, your function needs to return a
   * JSX.Element within which components are rendered
   */
  render: (props: Partial<Addon_RenderOptions>) => ReturnType<FC<Partial<Addon_RenderOptions>>>;
  // TODO: for Storybook 9 I'd like to change this to be:
  // render: FC<Partial<Addon_RenderOptions>>;
  // This would bring it in line with how every other addon is set up.
  // We'd need to change how the render function is called in the manager:
  // https://github.com/storybookjs/storybook/blob/4e6fc0dde0842841d99cb3cf5148ca293a950301/code/ui/manager/src/components/preview/Preview.tsx#L105
  /** @unstable */
  paramKey?: string;
  /** @unstable */
  disabled?: boolean | ((parameters: API_StoryEntry['parameters']) => boolean);
}

export interface Addon_PageType {
  type: Addon_TypesEnum.experimental_PAGE;
  /** The unique id of the page. */
  id: string;
  /** The URL to navigate to when Storybook needs to navigate to this page. */
  url: string;
  /** The title is used in mobile mode to represent the page in the navigation. */
  title: FC | string | ReactElement | ReactNode;
  /**
   * The main content of the addon, a function component without any props. Storybook will render
   * your component always.
   *
   * If you want to render your component only when the URL matches, use the `Route` component.
   *
   * @example
   *
   * ```jsx
   * import { Route } from 'storybook/internal/router';
   *
   * Render: () => {
   *   return (
   *     <Route path="/my-addon">
   *       {' '}
   *       <MyAddonContent />{' '}
   *     </Route>
   *   );
   * };
   * ```
   */
  render: FC;
}

export interface Addon_WrapperType {
  type: Addon_TypesEnum.PREVIEW;
  /** The unique id of the page. */
  id: string;
  /**
   * A React.FunctionComponent that wraps the story.
   *
   * This component must accept a children prop, and render it.
   */
  render: FC<
    PropsWithChildren<{
      index: number;
      children: ReactNode;
      id: string;
      storyId: StoryId;
    }>
  >;
}

export interface Addon_TestProviderType {
  type: Addon_TypesEnum.experimental_TEST_PROVIDER;
  /** The unique id of the test provider. */
  id: string;
  render: () => ReactNode;
  sidebarContextMenu?: (options: { context: API_HashEntry }) => ReactNode;
  /** Called when the user clears all statuses. The provider should clear its own status stores. */
  clear?: () => void;
}

export interface Addon_OverlayType {
  type: Addon_TypesEnum.experimental_OVERLAY;
  /** The unique id of the overlay. */
  id: string;
  /**
   * A component that stays mounted on every route, outside the layout of the Storybook UI. Render
   * nothing until the overlay opens.
   */
  render: FC;
}

export interface Addon_PanelViewProps {
  /** The panels available for the current story, in registration order. */
  panels: Addon_Collection<Addon_BaseType>;
  /** The last id that was selected, which may be missing or no longer in `panels`. */
  selectedPanel: string | undefined;
  onSelectPanel: (id: string) => void;
  panelPosition: API_PanelPositions;
  /** The buttons that move and hide the addon panel. */
  tools: ReactNode;
}

export interface Addon_PanelViewType {
  type: Addon_TypesEnum.experimental_PANEL_VIEW;
  /** The unique id of the panel view. */
  id: string;
  /**
   * A component that replaces the tabs of the addon panel and lays out the panels itself. Render
   * each panel once at most. The first registered view is used, and the tabs return if it throws.
   */
  render: FC<Addon_PanelViewProps>;
}

type Addon_TypeBaseNames = Exclude<
  Addon_TypesEnum,
  | Addon_TypesEnum.PREVIEW
  | Addon_TypesEnum.experimental_PAGE
  | Addon_TypesEnum.experimental_TEST_PROVIDER
  | Addon_TypesEnum.experimental_OVERLAY
  | Addon_TypesEnum.experimental_PANEL_VIEW
>;

export interface Addon_TypesMapping extends Record<Addon_TypeBaseNames, Addon_BaseType> {
  [Addon_TypesEnum.PREVIEW]: Addon_WrapperType;
  [Addon_TypesEnum.experimental_PAGE]: Addon_PageType;
  [Addon_TypesEnum.experimental_TEST_PROVIDER]: Addon_TestProviderType;
  [Addon_TypesEnum.experimental_OVERLAY]: Addon_OverlayType;
  [Addon_TypesEnum.experimental_PANEL_VIEW]: Addon_PanelViewType;
}

export type Addon_Loader<API> = (api: API) => void;

export interface Addon_Loaders<API> {
  [key: string]: Addon_Loader<API>;
}
export interface Addon_Collection<T = Addon_Type> {
  [key: string]: T;
}
export interface Addon_Elements {
  [key: string]: Addon_Collection;
}
export interface Addon_ToolbarConfig {
  hidden?: boolean;
}
export interface Addon_Config {
  theme?: ThemeVars;
  layout?: Partial<API_Layout>;
  layoutCustomisations?: Partial<API_LayoutCustomisations>;
  toolbar?: {
    [id: string]: Addon_ToolbarConfig;
  };
  sidebar?: API_SidebarOptions;
  ui?: Partial<API_UI>;
  [key: string]: any;
}

export enum Addon_TypesEnum {
  /** This adds panels to the addons side panel. */
  PANEL = 'panel',
  /** This adds items in the toolbar above the canvas - on the left side. */
  TOOL = 'tool',
  /** This adds items in the toolbar above the canvas - on the right side. */
  TOOLEXTRA = 'toolextra',
  /**
   * This adds wrapper components around the canvas/iframe component storybook renders.
   *
   * @unstable this API is not stable yet, and is likely to change in 8.0.
   */
  PREVIEW = 'preview',
  /**
   * This adds pages that render instead of the canvas.
   *
   * @unstable
   */
  experimental_PAGE = 'page',
  /** This adds items to the Testing Module in the sidebar. */
  experimental_TEST_PROVIDER = 'test-provider',
  /**
   * This adds a component on top of the whole Storybook UI, such as a dialog.
   *
   * @unstable
   */
  experimental_OVERLAY = 'overlay',
  /**
   * This replaces the tabs of the addon panel with another way to show the panels.
   *
   * @unstable
   */
  experimental_PANEL_VIEW = 'panel-view',
}
