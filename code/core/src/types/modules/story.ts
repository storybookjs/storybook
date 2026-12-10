import type {
  ArgsStoryFn,
  BaseProjectAnnotations,
  BeforeAll,
  Canvas,
  CleanupCallback,
  ComponentAnnotations,
  ComponentId,
  ComponentTitle,
  DecoratorFunction,
  Globals,
  LegacyStoryFn,
  LoaderFunction,
  PartialStoryFn,
  Path,
  Renderer,
  StepRunner,
  StoryAnnotations,
  StoryContext,
  StoryContextForEnhancers,
  StoryId,
  StoryIdentifier,
  StoryName,
  StrictArgTypes,
} from './csf.ts';

// Store Types
export interface WebRenderer extends Renderer {
  canvasElement: HTMLElement;
}

export type ModuleExport = any;
export type ModuleExports = Record<string, ModuleExport>;
export type ModuleImportFn = (path: Path) => Promise<ModuleExports>;

type MaybePromise<T> = Promise<T> | T;
export type TeardownRenderToCanvas = () => MaybePromise<void>;
export type RenderToCanvas<TRenderer extends Renderer> = (
  context: RenderContext<TRenderer>,
  element: TRenderer['canvasElement']
) => MaybePromise<void | TeardownRenderToCanvas>;

/**
 * Turns the code typed for a story into the render that draws it. A renderer brings it as the
 * `renderFromCode` annotation; a story of a renderer without one cannot be edited.
 *
 * It throws, or rejects, with a `SyntaxError` when `code` does not compile, which names as
 * `codeLine` the line of `code` it fails on, counted from 1, where its compiler knows it; without
 * one the editor of the code reads which line. What drawing the render it returns throws, the
 * renderer hands to `onError`, from here or from the render context's `typedRender`, wherever it
 * catches it: the preview then draws the story by the render it had before, but where the renderer
 * says it still draws the story itself, by an edit before or as the story's file draws it
 * (`{ drawing: true }`).
 */
export type RenderFromCode<TRenderer extends Renderer> = (
  code: string,
  options: {
    /** The values the story's file hands out, by the names `code` can use. */
    scope: Record<string, unknown>;
    /**
     * The render of the story's file. A renderer whose story returns its markup with other things
     * keeps those things when `code` is only the markup.
     */
    render: ArgsStoryFn<TRenderer>;
    onError: (error: unknown, options?: { drawing?: boolean }) => void;
  }
) => MaybePromise<ArgsStoryFn<TRenderer>>;

/** The render `renderFromCode` made of code typed for a story, and what drawing it throws goes to. */
export type TypedRender<TRenderer extends Renderer = Renderer> = {
  render: ArgsStoryFn<TRenderer>;
  onError: (error: unknown, options?: { drawing?: boolean }) => void;
};

export interface ProjectAnnotations<
  TRenderer extends Renderer,
> extends BaseProjectAnnotations<TRenderer> {
  testingLibraryRender?: (...args: never[]) => { unmount: () => void };
  renderToCanvas?: RenderToCanvas<TRenderer>;
  renderFromCode?: RenderFromCode<TRenderer>;
}

type NamedExportsOrDefault<TExport> = TExport | { default: TExport };

export type NamedOrDefaultProjectAnnotations<TRenderer extends Renderer = Renderer> =
  NamedExportsOrDefault<ProjectAnnotations<TRenderer>>;

export type NormalizedProjectAnnotations<TRenderer extends Renderer = Renderer> = Omit<
  ProjectAnnotations<TRenderer>,
  'decorators' | 'loaders' | 'runStep' | 'beforeAll'
> & {
  argTypes?: StrictArgTypes;
  decorators?: DecoratorFunction<TRenderer>[];
  loaders?: LoaderFunction<TRenderer>[];
  runStep: StepRunner<TRenderer>;
  beforeAll: BeforeAll;
};

export type NormalizedComponentAnnotations<TRenderer extends Renderer = Renderer> = Omit<
  ComponentAnnotations<TRenderer>,
  'decorators' | 'loaders'
> & {
  // Useful to guarantee that id & title exists
  id: ComponentId;
  title: ComponentTitle;
  argTypes?: StrictArgTypes;
  decorators?: DecoratorFunction<TRenderer>[];
  loaders?: LoaderFunction<TRenderer>[];
};

export type NormalizedStoryAnnotations<TRenderer extends Renderer = Renderer> = Omit<
  StoryAnnotations<TRenderer>,
  'storyName' | 'story' | 'decorators' | 'loaders'
> & {
  moduleExport: ModuleExport;
  // You cannot actually set id on story annotations, but we normalize it to be there for convenience
  id: StoryId;
  argTypes?: StrictArgTypes;
  name: StoryName;
  userStoryFn?: ArgsStoryFn<TRenderer>;
  decorators?: DecoratorFunction<TRenderer>[];
  loaders?: LoaderFunction<TRenderer>[];
};

export type CSFFile<TRenderer extends Renderer = Renderer> = {
  meta: NormalizedComponentAnnotations<TRenderer>;
  stories: Record<StoryId, NormalizedStoryAnnotations<TRenderer>>;
  projectAnnotations?: NormalizedProjectAnnotations<TRenderer>;
  moduleExports: ModuleExports;
  /**
   * Returns the values the story file has at its top, what it imports and what it declares, by the
   * names its author wrote, as the same object on every call. Absent when the file's builder could
   * not hand them out.
   */
  moduleScope?: () => Record<string, unknown>;
};

export type PreparedStory<TRenderer extends Renderer = Renderer> =
  StoryContextForEnhancers<TRenderer> & {
    moduleExport: ModuleExport;
    originalStoryFn: ArgsStoryFn<TRenderer>;
    undecoratedStoryFn: LegacyStoryFn<TRenderer>;
    unboundStoryFn: LegacyStoryFn<TRenderer>;
    applyLoaders: (context: StoryContext<TRenderer>) => Promise<StoryContext<TRenderer>['loaded']>;
    applyBeforeEach: (context: StoryContext<TRenderer>) => Promise<CleanupCallback[]>;
    applyAfterEach: (context: StoryContext<TRenderer>) => Promise<void>;
    playFunction?: (context: StoryContext<TRenderer>) => Promise<void> | void;
    runStep: StepRunner<TRenderer>;
    mount: (context: StoryContext<TRenderer>) => () => Promise<Canvas>;
    testingLibraryRender?: (...args: never[]) => unknown;
    renderToCanvas?: ProjectAnnotations<TRenderer>['renderToCanvas'];
    usesMount: boolean;
    storyGlobals: Globals;
  };

export type PreparedMeta<TRenderer extends Renderer = Renderer> = Omit<
  StoryContextForEnhancers<TRenderer>,
  'name' | 'story'
> & {
  moduleExport: ModuleExport;
};

export type BoundStory<TRenderer extends Renderer = Renderer> = PreparedStory<TRenderer> & {
  storyFn: PartialStoryFn<TRenderer>;
};

/**
 * The story context before Storybook hides `argTypes` from render functions, decorators, loaders,
 * `beforeEach`, `play` and `afterEach`. Framework code such as `renderToCanvas` receives this one.
 */
export type StoryContextWithArgTypes<TRenderer extends Renderer = Renderer> =
  StoryContext<TRenderer> & { argTypes: StrictArgTypes };

// TODO Consolidate this with context for 9.0
export declare type RenderContext<TRenderer extends Renderer = Renderer> = StoryIdentifier & {
  showMain: () => void;
  showError: (error: { title: string; description: string }) => void;
  showException: (err: Error) => void;
  forceRemount: boolean;
  /** Present while code typed for the story draws it, by `storyContext.originalStoryFn`. */
  typedRender?: TypedRender<TRenderer>;
  storyContext: StoryContextWithArgTypes<TRenderer>;
  storyFn: PartialStoryFn<TRenderer>;
  unboundStoryFn: LegacyStoryFn<TRenderer>;
};
