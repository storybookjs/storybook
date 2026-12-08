import type { ComponentProps, FC, PropsWithChildren, ReactElement, ReactNode } from 'react';
import React, { Children, useContext, useMemo, useState } from 'react';

import type { ActionItem } from 'storybook/internal/components';
import { Bar, Button, StoryCode, Zoom } from 'storybook/internal/components';

import { styled } from 'storybook/theming/emotion';
import { dedent } from 'ts-dedent';

import type { SourceProps } from '.';
import { DocsContext } from '../blocks/DocsContext';
import { getStoryId } from '../blocks/Story';
import { getBlockBackgroundStyle } from './BlockBackgroundStyles';
import { SnippetWarning } from './SnippetWarning';
import { StorySkeleton } from './Story';
import { Toolbar } from './Toolbar';
import { ZoomContext } from './ZoomContext';

export type PreviewProps = PropsWithChildren<{
  isLoading?: true;
  layout?: Layout;
  inline?: boolean;
  isColumn?: boolean;
  columns?: number;
  withSource?: SourceProps;
  /**
   * Lets a reader type in the code of `withSource`; see `StoryCode`. `code` is the code typed for
   * the story, shown in place of the code of `withSource`, and absent while nothing is typed.
   */
  codeEditing?: Partial<
    Pick<
      ComponentProps<typeof StoryCode>,
      'code' | 'narrow' | 'ariaLabel' | 'onChange' | 'onReset' | 'error'
    >
  >;
  withToolbar?: boolean;
  className?: string;
  additionalActions?: ActionItem[];
  onReloadStory?: () => void;
}>;

export type Layout = 'padded' | 'fullscreen' | 'centered';

const ChildrenContainer = styled.div<PreviewProps & { layout: Layout }>(
  ({ isColumn, columns, layout }) => ({
    display: isColumn || !columns ? 'block' : 'flex',
    position: 'relative',
    flexWrap: 'wrap',
    overflow: 'auto',
    flexDirection: isColumn ? 'column' : 'row',

    '& .innerZoomElementWrapper > *': isColumn
      ? {
          width: layout !== 'fullscreen' ? 'calc(100% - 20px)' : '100%',
          display: 'block',
        }
      : {
          maxWidth: layout !== 'fullscreen' ? 'calc(100% - 20px)' : '100%',
          display: 'inline-block',
        },
  }),
  ({ layout = 'padded', inline }) =>
    layout === 'centered' || layout === 'padded'
      ? {
          padding: inline ? '32px 22px' : '0px',
          '& .innerZoomElementWrapper > *': {
            width: 'auto',
            border: '8px solid transparent!important',
          },
        }
      : {},
  ({ layout = 'padded', inline }) =>
    layout === 'centered' && inline
      ? {
          display: 'flex',
          justifyContent: 'center',
          justifyItems: 'center',
          alignContent: 'center',
          alignItems: 'center',
        }
      : {},
  ({ columns }) =>
    columns && columns > 1
      ? { '.innerZoomElementWrapper > *': { minWidth: `calc(100% / ${columns} - 20px)` } }
      : {}
);

// Room for Button's default focus ring: 2px outline + 2px outlineOffset (Button.tsx).
const FOCUS_RING_INSET = 4;

const ActionBar = styled(Bar)({
  marginTop: -40,
  marginBottom: 40,
  marginInline: -FOCUS_RING_INSET,
  width: 'auto',
  background: 'transparent',
});

const Code = styled(StoryCode)(({ theme }) => ({
  borderTop: `1px solid ${theme.appBorderColor}`,
}));

const PreviewContainer = styled.div<PreviewProps>(
  ({ theme }) => ({
    position: 'relative',
    overflow: 'hidden',
    margin: '25px 0 40px',
    ...getBlockBackgroundStyle(theme),
    'h3 + &': {
      marginTop: '16px',
    },
  }),
  ({ withToolbar }) => withToolbar && { paddingTop: 40 }
);

function getChildProps(children: ReactNode) {
  if (Children.count(children) === 1) {
    const elt = children as ReactElement;
    if (elt.props) {
      return elt.props;
    }
  }
  return null;
}

const PositionedToolbar = styled(Toolbar)({
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  height: 40,
});

/**
 * A preview component for showing one or more component `Story` items, with the code of the story
 * under it.
 */
export const Preview: FC<PreviewProps> = ({
  isLoading,
  isColumn,
  columns,
  children,
  withSource,
  codeEditing: { code: typedCode, ...codeEditing } = {},
  withToolbar = false,
  additionalActions,
  className,
  layout = 'padded',
  inline = false,
  onReloadStory,
  ...props
}) => {
  const [scale, setScale] = useState(1);
  const additionalActionItems = useMemo(
    () => (additionalActions ? [...additionalActions] : []),
    [additionalActions]
  );
  const previewClasses = [className].concat(['sbdocs', 'sbdocs-preview', 'sb-unstyled']);

  const context = useContext(DocsContext);

  const childProps = getChildProps(children);

  return (
    <>
      <PreviewContainer
        {...{ withSource, withToolbar }}
        {...props}
        className={previewClasses.join(' ')}
      >
        {withToolbar && (
          <PositionedToolbar
            isLoading={isLoading}
            border
            zoom={(z: number) => setScale(scale * z)}
            resetZoom={() => setScale(1)}
            storyId={!isLoading && childProps ? getStoryId(childProps, context) : undefined}
            onReloadStory={onReloadStory}
          />
        )}
        <ZoomContext.Provider value={{ scale }}>
          <ChildrenContainer
            isColumn={isColumn || !Array.isArray(children)}
            columns={columns}
            layout={layout}
            inline={inline}
            className="docs-story"
          >
            <Zoom.Element centered={layout === 'centered'} scale={inline ? scale : 1}>
              {Array.isArray(children) ? (
                children.map((child, i) => <div key={i}>{child}</div>)
              ) : (
                <div>{children}</div>
              )}
            </Zoom.Element>
          </ChildrenContainer>
        </ZoomContext.Provider>
        {withSource &&
          !withSource.error &&
          (withSource.code || withSource.isLoading || typedCode !== undefined) && (
            <Code
              code={
                typedCode ??
                (withSource.format === false
                  ? (withSource.code ?? '')
                  : dedent(withSource.code ?? ''))
              }
              language={withSource.language}
              tools={withSource.warning?.trim() && <SnippetWarning warning={withSource.warning} />}
              {...codeEditing}
            />
          )}
      </PreviewContainer>
      {additionalActionItems.length > 0 && (
        <ActionBar
          className="sbdocs sbdocs-preview-actions"
          innerStyle={{ paddingInline: FOCUS_RING_INSET }}
        >
          {additionalActionItems.map(
            ({ title, ariaLabel, className, onClick, disabled }, index: number) => (
              <Button
                key={index}
                ariaLabel={ariaLabel ?? false}
                className={className}
                onClick={onClick}
                disabled={!!disabled}
                variant="ghost"
              >
                {title}
              </Button>
            )
          )}
        </ActionBar>
      )}
    </>
  );
};

const StyledPreview = styled(Preview)(() => ({
  '.docs-story': {
    paddingTop: 32,
    paddingBottom: 40,
  },
}));

export const PreviewSkeleton = () => (
  <StyledPreview isLoading withToolbar>
    <StorySkeleton />
  </StyledPreview>
);
