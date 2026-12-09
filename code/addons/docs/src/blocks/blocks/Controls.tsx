import type { FC } from 'react';
import React, { useContext } from 'react';

import { useId } from 'react-aria/useId';

import { pagePreview, useElementControls, useStoryCode } from 'storybook/internal/components';
import type { Args, Globals, Renderer, StrictArgTypes } from 'storybook/internal/csf';
import { mergeServiceArgTypes } from 'storybook/internal/docs-tools';
import type { DocsContextProps, ModuleExports, PreparedStory } from 'storybook/internal/types';

import type { PropDescriptor } from 'storybook/preview-api';
import { filterArgTypes, getService } from 'storybook/preview-api';

import type { SortType } from '../components';
import { ArgsTable as PureArgsTable, TabbedArgsTable } from '../components';
import { extractSubcomponentArgTypes, useDocgenServiceRows } from './argTypesShared';
import { DocsContext } from './DocsContext';
import { useServiceStorySource } from './use-service-story-docs';
import { useArgs } from './useArgs';
import { useGlobals } from './useGlobals';
import { usePrimaryStory } from './usePrimaryStory';
import { getComponentName } from './utils';
import { withMdxComponentOverride } from './with-mdx-component-override';

type ControlsParameters = {
  include?: PropDescriptor;
  exclude?: PropDescriptor;
  sort?: SortType;
};

type ControlsProps = ControlsParameters & {
  of?: Renderer['component'] | ModuleExports;
};

type ControlsStoryProps = ControlsProps & {
  story: PreparedStory;
  context: DocsContextProps;
};

type ControlsInteractiveState = {
  controlsId: string;
  args: Args;
  globals: Globals;
  updateArgs: ReturnType<typeof useArgs>[1];
  resetArgs: ReturnType<typeof useArgs>[2];
  storyCode: ReturnType<typeof useStoryCode>;
};

type ControlsTablesProps = ControlsInteractiveState & {
  mainName?: string;
  mainRows: StrictArgTypes;
  subcomponentRows: Record<string, StrictArgTypes>;
  include?: PropDescriptor;
  exclude?: PropDescriptor;
  sort?: SortType;
  storyId: string;
  docsLang?: string;
  off?: boolean;
};

function getControlsFilterProps(story: PreparedStory, props: ControlsProps): ControlsParameters {
  const controlsParameters = story.parameters.docs?.controls || ({} as ControlsParameters);

  return {
    include: props.include ?? controlsParameters.include,
    exclude: props.exclude ?? controlsParameters.exclude,
    sort: props.sort ?? controlsParameters.sort,
  };
}

// `codeTyped`: whether code can be typed for the story: where the docgen server prints its code live.
function useControlsInteractiveState(
  story: PreparedStory,
  context: DocsContextProps,
  codeTyped: boolean
): ControlsInteractiveState {
  // Disambiguate multiple <Controls /> blocks rendered for the same story on a single page.
  // React Aria's useId gives a stable id per component instance, with a polyfill for
  // React versions that lack the built-in useId.
  const controlsId = useId();
  const [args, updateArgs, resetArgs] = useArgs(story, context);
  const [globals] = useGlobals(story, context);
  const storyCode = useStoryCode(story.id, pagePreview, context.channel, codeTyped);

  return {
    controlsId,
    args,
    globals,
    updateArgs,
    resetArgs: storyCode.resetWith(resetArgs),
    storyCode,
  };
}

const ControlsTables: FC<ControlsTablesProps> = ({
  mainName = 'Story',
  mainRows,
  subcomponentRows,
  include,
  exclude,
  sort,
  storyId,
  controlsId,
  args,
  globals,
  updateArgs,
  resetArgs,
  storyCode,
  docsLang,
  off,
}) => {
  const codeEdited = storyCode.edited;
  const filteredMainRows = filterArgTypes(mainRows, include, exclude);
  // Where the story's code can be typed in, its controls are part of its card.
  const card = Boolean(storyCode.said && !storyCode.said.readOnly);

  if (Object.keys(subcomponentRows).length === 0) {
    // A row the table hides is no control either.
    const shown = Object.values(filteredMainRows).filter((row) => !row?.table?.disable);
    if (!(shown.length > 0 || Object.keys(args).length > 0)) {
      return null;
    }

    return (
      <PureArgsTable
        storyId={storyId}
        controlsId={controlsId}
        rows={filteredMainRows as any}
        sort={sort}
        args={args}
        globals={globals}
        updateArgs={updateArgs}
        resetArgs={resetArgs}
        codeEdited={codeEdited}
        off={off}
        card={card}
        docsLang={docsLang}
      />
    );
  }

  const tabs = {
    [mainName]: { rows: filteredMainRows, sort },
    ...Object.fromEntries(
      Object.entries(subcomponentRows).map(([key, rows]) => [
        key,
        {
          rows: filterArgTypes(rows, include, exclude),
          sort,
        },
      ])
    ),
  };

  return (
    <TabbedArgsTable
      tabs={tabs as any}
      sort={sort}
      args={args}
      globals={globals}
      updateArgs={updateArgs}
      resetArgs={resetArgs}
      codeEdited={codeEdited}
      off={off}
      storyId={storyId}
      controlsId={controlsId}
      docsLang={docsLang}
    />
  );
};

const LegacyControls: FC<ControlsStoryProps> = ({ story, context, ...props }) => {
  const { parameters, argTypes, component, subcomponents } = story;
  const filterProps = getControlsFilterProps(story, props);
  const interactiveState = useControlsInteractiveState(story, context, false);

  if (!argTypes) {
    return null;
  }

  return (
    <ControlsTables
      mainName={getComponentName(component) || 'Story'}
      mainRows={argTypes}
      subcomponentRows={extractSubcomponentArgTypes(subcomponents, parameters)}
      {...filterProps}
      storyId={story.id}
      {...interactiveState}
      docsLang={parameters?.docs?.lang}
    />
  );
};

const DocgenServiceControls: FC<ControlsStoryProps> = ({ story, context, ...props }) => {
  const { parameters, argTypes } = story;
  const filterProps = getControlsFilterProps(story, props);
  // Code is typed only where the story's code is live.
  const service = useServiceStorySource(story, context);
  const { live } = service;
  const interactiveState = useControlsInteractiveState(story, context, live);
  const { rows: serviceRows, isInitialLoading } = useDocgenServiceRows({
    componentId: story.id.split('--')[0],
    storyId: story.id,
    parameters,
    initialArgs: story.initialArgs,
    customArgTypes: argTypes,
  });
  const { storyCode, ...tableState } = interactiveState;
  const controls = useElementControls(story.id, storyCode, {
    component: serviceRows
      ? {
          name: serviceRows.serviceCodeName,
          argTypes: serviceRows.mainRows,
        }
      : undefined,
    parameters,
    components: getService('core/story-components', { internal: true }),
    inferRows: mergeServiceArgTypes,
    code: live ? service.markup : undefined,
  });

  // The controls of an element are drawn once they are read, so no other rows come first. A story
  // without args has them from its code, which the service says.
  if (
    isInitialLoading ||
    (service.loading && !parameters?.__isArgsStory) ||
    ('loading' in controls && controls.loading)
  ) {
    return <PureArgsTable isLoading />;
  }

  if (!serviceRows) {
    return null;
  }

  if ('name' in controls) {
    return (
      <PureArgsTable
        storyId={story.id}
        {...tableState}
        rows={
          // The block's `include` and `exclude` name props of the story's own component.
          controls.own
            ? (filterArgTypes(
                controls.rows as StrictArgTypes,
                filterProps.include,
                filterProps.exclude
              ) as any)
            : controls.rows
        }
        args={controls.args}
        updateArgs={controls.updateArgs}
        codeEdited={storyCode.edited}
        element={controls.name}
        card
        docsLang={parameters?.docs?.lang}
      />
    );
  }

  return (
    <ControlsTables
      mainName={serviceRows.serviceComponentName}
      mainRows={serviceRows.mainRows}
      subcomponentRows={serviceRows.subcomponentRows}
      {...filterProps}
      storyId={story.id}
      {...interactiveState}
      off={controls.off}
      docsLang={parameters?.docs?.lang}
    />
  );
};

const ControlsImpl: FC<ControlsProps> = (props) => {
  const { of } = props;
  const context = useContext(DocsContext);
  const primaryStory = usePrimaryStory();

  const story = of ? context.resolveOf(of, ['story']).story : primaryStory;

  if (!story) {
    return null;
  }

  const storyProps = { ...props, story, context };

  return globalThis.FEATURES?.docgenServer ? (
    <DocgenServiceControls {...storyProps} />
  ) : (
    <LegacyControls {...storyProps} />
  );
};

export const Controls = withMdxComponentOverride('Controls', ControlsImpl);
