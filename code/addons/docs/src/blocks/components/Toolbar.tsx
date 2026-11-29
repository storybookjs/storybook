import type { FC, SyntheticEvent } from 'react';
import React from 'react';

import { Button, Toolbar as SharedToolbar } from 'storybook/internal/components';

import { announce } from '@react-aria/live-announcer';
import { ShareAltIcon, SyncIcon, ZoomIcon, ZoomOutIcon, ZoomResetIcon } from '@storybook/icons';

import { styled } from 'storybook/theming/emotion';

import { getStoryHref } from '../getStoryHref';

interface ZoomProps {
  zoom: (val: number) => void;
  resetZoom: () => void;
  scale: number;
}

interface EjectProps {
  storyId?: string;
}

interface ReloadProps {
  onReloadStory?: () => void;
}

interface BarProps {
  border?: boolean;
}

interface LoadingProps {
  isLoading?: boolean;
}

export type ToolbarProps = BarProps & ZoomProps & EjectProps & LoadingProps & ReloadProps;

export const TRAILING_INSET = 10;

const AbsoluteBar = styled(SharedToolbar)({
  position: 'absolute',
  left: 0,
  right: 0,
  top: 0,
  transition: 'transform .2s linear',
  display: 'flex',
  alignItems: 'center',
});

const Wrapper = styled.div({
  display: 'flex',
  alignItems: 'center',
  gap: 4,
});

const IconPlaceholder = styled.div(({ theme }) => ({
  width: 14,
  height: 14,
  borderRadius: 2,
  margin: '0 7px',
  backgroundColor: theme.appBorderColor,
  animation: `${theme.animation.glow} 1.5s ease-in-out infinite`,
}));

const announceZoomLevel = (nextScale: number) => {
  // Docs zoom uses an inverted scale factor (visual zoom = 1 / scale).
  announce(`Zoom: ${Math.round((1 / nextScale) * 100)}%`, 'polite');
};

export const Toolbar: FC<ToolbarProps> = ({
  isLoading,
  storyId,
  zoom,
  resetZoom,
  scale,
  onReloadStory,
  ...rest
}) => (
  <AbsoluteBar
    // The toolbar is absolutely positioned inside the preview container's 1px border, so it lands
    // on the shared edge one pixel short of the inset the other two icons use.
    innerStyle={{
      gap: 4,
      paddingInline: 7,
      paddingInlineEnd: TRAILING_INSET - 1,
      justifyContent: 'space-between',
    }}
    lang="en"
    {...rest}
  >
    <Wrapper key="left">
      {isLoading ? (
        [1, 2, 3].map((key) => <IconPlaceholder key={key} />)
      ) : (
        <>
          {onReloadStory && (
            <Button
              padding="small"
              variant="ghost"
              key="reload"
              onClick={onReloadStory}
              ariaLabel="Reload story"
            >
              <SyncIcon />
            </Button>
          )}
          <Button
            padding="small"
            variant="ghost"
            key="zoomin"
            onClick={(e: SyntheticEvent) => {
              e.preventDefault();
              const nextScale = scale * 0.8;
              zoom(0.8);
              announceZoomLevel(nextScale);
            }}
            ariaLabel="Zoom in"
          >
            <ZoomIcon />
          </Button>
          <Button
            padding="small"
            variant="ghost"
            key="zoomout"
            onClick={(e: SyntheticEvent) => {
              e.preventDefault();
              const nextScale = scale * 1.25;
              zoom(1.25);
              announceZoomLevel(nextScale);
            }}
            ariaLabel="Zoom out"
          >
            <ZoomOutIcon />
          </Button>
          <Button
            padding="small"
            variant="ghost"
            key="zoomreset"
            onClick={(e: SyntheticEvent) => {
              e.preventDefault();
              resetZoom();
              announceZoomLevel(1);
            }}
            ariaLabel="Reset zoom"
          >
            <ZoomResetIcon />
          </Button>
        </>
      )}
    </Wrapper>

    {isLoading ? (
      <Wrapper key="right">
        <IconPlaceholder />
      </Wrapper>
    ) : (
      storyId && (
        <Wrapper key="right">
          <Button
            asChild
            padding="small"
            variant="ghost"
            key="opener"
            ariaLabel="Open canvas in new tab"
          >
            <a href={getStoryHref(storyId)} target="_blank" rel="noopener noreferrer">
              <ShareAltIcon />
            </a>
          </Button>
        </Wrapper>
      )
    )}
  </AbsoluteBar>
);
