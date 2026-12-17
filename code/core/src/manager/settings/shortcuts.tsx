import type { ComponentProps, FC } from 'react';
import React, { Component } from 'react';

import { Button, Form, Tooltip, TooltipProvider } from 'storybook/internal/components';

import { CheckIcon } from '@storybook/icons';

import {
  type API_KeyCollection,
  eventToShortcut,
  shortcutMatchesShortcut,
  shortcutToHumanString,
} from 'storybook/manager-api';
import { keyframes, styled } from 'storybook/theming/emotion';

import SettingsFooter from './SettingsFooter.tsx';

const Header = styled.header(({ theme }) => ({
  marginBottom: 20,
  fontSize: theme.typography.size.m3,
  fontWeight: theme.typography.weight.bold,
  alignItems: 'center',
  display: 'flex',
}));

// Grid
export const HeaderItem = styled.div(({ theme }) => ({
  fontWeight: theme.typography.weight.bold,
}));

export const GridHeaderRow = styled.div({
  alignSelf: 'flex-end',
  display: 'grid',
  margin: '10px 0',
  gridTemplateColumns: '1fr 1fr 12px',
  '& > *:last-of-type': {
    gridColumn: '2 / 2',
    justifySelf: 'flex-end',
    gridRow: '1',
  },
});

export const Row = styled.div(({ theme }) => ({
  padding: '6px 0',
  borderTop: `1px solid ${theme.appBorderColor}`,
  display: 'grid',
  gridTemplateColumns: '1fr 1fr 0px',
}));

export const GridWrapper = styled.div({
  display: 'grid',
  gridTemplateColumns: '1fr',
  gridAutoRows: 'minmax(auto, auto)',
  marginBottom: 20,
});

// Form
export const Description = styled.div({
  alignSelf: 'center',
});

export type ValidationStates = 'valid' | 'error' | 'warn';

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore-error (this only errors during compilation for production)
export const TextInput: FC<
  ComponentProps<typeof Form.Input> & { valid: ValidationStates | undefined }
> = styled(Form.Input)<{ valid: ValidationStates }>(
  ({ valid, theme }) =>
    valid === 'error'
      ? {
          animation: `${theme.animation.jiggle} 700ms ease-out`,
        }
      : {},
  {
    display: 'flex',
    width: 80,
    flexDirection: 'column',
    justifySelf: 'flex-end',
    paddingLeft: 4,
    paddingRight: 4,
    textAlign: 'center',
  }
);

export const Fade = keyframes`
0%,100% { opacity: 0; }
  50% { opacity: 1; }
`;

const SuccessIcon = styled(CheckIcon)<{ valid: string }>(
  ({ valid, theme }) =>
    valid === 'valid'
      ? {
          color: theme.color.positive,
          animation: `${Fade} 2s ease forwards`,
        }
      : {
          opacity: 0,
        },
  {
    alignSelf: 'center',
    display: 'flex',
    marginLeft: 10,
    height: 14,
    width: 14,
  }
);

const Container = styled.div(({ theme }) => ({
  fontSize: theme.typography.size.s2,
  padding: `3rem 20px`,
  maxWidth: 600,
  margin: '0 auto',
}));

const shortcutLabels = {
  fullScreen: 'Go full screen',
  togglePanel: 'Toggle addons',
  panelPosition: 'Toggle addons orientation',
  toggleNav: 'Toggle sidebar',
  toolbar: 'Toggle toolbar',
  search: 'Focus search',
  focusNav: 'Focus sidebar',
  focusIframe: 'Focus preview area',
  focusPanel: 'Focus addons',
  prevComponent: 'Previous component or page',
  nextComponent: 'Next component or page',
  prevStory: 'Previous story',
  nextStory: 'Next story',
  shortcutsPage: 'Go to shortcuts page',
  aboutPage: 'Go to about page',
  collapseAll: 'Collapse all items on sidebar',
  expandAll: 'Expand all items on sidebar',
  remount: 'Reload story',
  openInEditor: 'Open story in editor',
  openInIsolation: 'Open story in isolation',
  copyStoryLink: 'Copy story link to clipboard',
  goToPreviousLandmark: 'Go to previous landmark',
  goToNextLandmark: 'Go to next landmark',
  contextMenu: 'Open actions menu in sidebar',
  // TODO: bring this back once we want to add shortcuts for this
  // copyStoryName: 'Copy story name to clipboard',
};

export type Feature = keyof typeof shortcutLabels;

type ConfiguredShortcut = { shortcut: API_KeyCollection; error: boolean; hardcoded?: boolean };

// Shortcuts that cannot be changed by the user (imposed by third-party libraries).
const hardcodedShortcuts = ['goToPreviousLandmark', 'goToNextLandmark'];
function toShortcutState(
  shortcutKeys: ShortcutsScreenProps['shortcutKeys']
): Record<Feature, ConfiguredShortcut> {
  const state: Record<string, ConfiguredShortcut> = {};
  for (const key of Object.keys(shortcutKeys)) {
    state[key] = {
      shortcut: shortcutKeys[key as Feature],
      error: false,
      hardcoded: hardcodedShortcuts.includes(key),
    };
  }

  return state;
}

export interface ShortcutsScreenState {
  activeFeature: Feature;
  successField: Feature;
  shortcutKeys: Record<Feature, any>;
  addonsShortcutLabels?: Record<string, string>;
}

export interface ShortcutsScreenProps {
  shortcutKeys: Record<Feature, any>;
  addonsShortcutLabels?: Record<string, string>;
  setShortcut: Function;
  restoreDefaultShortcut: Function;
  restoreAllDefaultShortcuts: Function;
}

class ShortcutsScreen extends Component<ShortcutsScreenProps, ShortcutsScreenState> {
  constructor(props: ShortcutsScreenProps) {
    super(props);
    this.state = {
      // @ts-expect-error (non strict)
      activeFeature: undefined,
      // @ts-expect-error (non strict)
      successField: undefined,
      // The initial shortcutKeys that come from props are the defaults/what was saved
      // As the user interacts with the page, the state stores the temporary, unsaved shortcuts
      // This object also includes the error attached to each shortcut
      shortcutKeys: toShortcutState(props.shortcutKeys),
      addonsShortcutLabels: props.addonsShortcutLabels,
    };
  }

  onKeyDown = (e: KeyboardEvent) => {
    const { activeFeature, shortcutKeys } = this.state;

    if (e.key === 'Backspace') {
      return this.restoreDefault();
    }

    const shortcut = eventToShortcut(e);

    // Keypress is not a potential shortcut
    if (!shortcut) {
      return false;
    }

    // Normalize special characters produced by Option/Alt on macOS (e.g. ['Ø','O'] -> 'O')
    const normalizedShortcut = shortcut.map((key) =>
      Array.isArray(key) ? key.at(-1) : key
    ) as string[];

    // Escape is reserved. Overlays across the manager close on Escape, and a saved binding
    // would swallow the key at the document level before an overlay receives it.
    const isReservedKey = normalizedShortcut.length === 1 && normalizedShortcut[0] === 'escape';

    // Check we don't match any other shortcuts
    const error =
      isReservedKey ||
      !!Object.entries(shortcutKeys).find(
        ([feature, { shortcut: existingShortcut }]) =>
          feature !== activeFeature &&
          existingShortcut &&
          shortcutMatchesShortcut(normalizedShortcut, existingShortcut)
      );

    return this.setState({
      shortcutKeys: { ...shortcutKeys, [activeFeature]: { shortcut: normalizedShortcut, error } },
    });
  };

  onFocus = (focusedInput: Feature) => () => {
    const { shortcutKeys } = this.state;

    this.setState({
      activeFeature: focusedInput,
      shortcutKeys: {
        ...shortcutKeys,
        [focusedInput]: { shortcut: null, error: false },
      },
    });
  };

  onBlur = async () => {
    const { shortcutKeys, activeFeature } = this.state;

    if (shortcutKeys[activeFeature]) {
      const { shortcut, error } = shortcutKeys[activeFeature];
      if (!shortcut || error) {
        return this.restoreDefault();
      }
      return this.saveShortcut();
    }
    return false;
  };

  saveShortcut = async () => {
    const { activeFeature, shortcutKeys } = this.state;

    const { setShortcut } = this.props;
    await setShortcut(activeFeature, shortcutKeys[activeFeature].shortcut);
    this.setState({ successField: activeFeature });
  };

  restoreDefaults = async () => {
    const { restoreAllDefaultShortcuts } = this.props;

    const defaultShortcuts = await restoreAllDefaultShortcuts();
    return this.setState({ shortcutKeys: toShortcutState(defaultShortcuts) });
  };

  restoreDefault = async () => {
    const { activeFeature, shortcutKeys } = this.state;

    const { restoreDefaultShortcut } = this.props;

    const defaultShortcut = await restoreDefaultShortcut(activeFeature);
    return this.setState({
      shortcutKeys: {
        ...shortcutKeys,
        ...toShortcutState({ [activeFeature]: defaultShortcut } as Record<Feature, any>),
      },
    });
  };

  displaySuccessMessage = (activeElement: Feature) => {
    const { successField, shortcutKeys } = this.state;
    return activeElement === successField && shortcutKeys[activeElement].error === false
      ? 'valid'
      : undefined;
  };

  displayError = (activeElement: Feature): ValidationStates | undefined => {
    const { activeFeature, shortcutKeys } = this.state;
    return activeElement === activeFeature && shortcutKeys[activeElement].error === true
      ? 'error'
      : undefined;
  };

  renderKeyInput = () => {
    const { shortcutKeys, addonsShortcutLabels } = this.state;
    // Filter out keyboard shortcuts from localStorage that no longer exist in code
    const availableShortcuts = (Object.entries(shortcutKeys) as [Feature, any][]).filter(
      ([feature]: [Feature, any]) =>
        shortcutLabels[feature] !== undefined ||
        (addonsShortcutLabels && addonsShortcutLabels[feature])
    );

    const arr = availableShortcuts.map(
      ([feature, { shortcut, hardcoded }]: [Feature, ConfiguredShortcut]) => (
        <Row key={feature}>
          {/* @ts-expect-error (non strict) */}
          <Description>{shortcutLabels[feature] || addonsShortcutLabels[feature]}</Description>

          {hardcoded ? (
            <>
              <TooltipProvider
                tooltip={<Tooltip hasChrome>This shortcut cannot be changed.</Tooltip>}
                placement="right"
              >
                <TextInput
                  aria-disabled
                  readOnly
                  valid={undefined}
                  value={shortcut ? shortcutToHumanString(shortcut) : ''}
                />
              </TooltipProvider>
            </>
          ) : (
            <TextInput
              spellCheck="false"
              valid={this.displayError(feature)}
              className="modalInput"
              onBlur={this.onBlur}
              onFocus={this.onFocus(feature)}
              // @ts-expect-error (Converted from ts-ignore)
              onKeyDown={this.onKeyDown}
              value={shortcut ? shortcutToHumanString(shortcut) : ''}
              placeholder={shortcut?.length === 0 ? 'None' : 'Type keys'}
              readOnly
            />
          )}

          {/* @ts-expect-error (non strict) */}
          <SuccessIcon valid={this.displaySuccessMessage(feature)} />
        </Row>
      )
    );

    return arr;
  };

  renderKeyForm = () => (
    <GridWrapper>
      <GridHeaderRow>
        <HeaderItem>Commands</HeaderItem>
        <HeaderItem>Shortcut</HeaderItem>
      </GridHeaderRow>
      {this.renderKeyInput()}
    </GridWrapper>
  );

  render() {
    const layout = this.renderKeyForm();
    return (
      <Container>
        <Header>Keyboard shortcuts</Header>

        {layout}
        <Button
          ariaLabel={false}
          variant="outline"
          size="small"
          id="restoreDefaultsHotkeys"
          onClick={this.restoreDefaults}
        >
          Restore defaults
        </Button>
        <SettingsFooter />
      </Container>
    );
  }
}

export { ShortcutsScreen };
