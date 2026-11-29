import type { DOMAttributes, ReactElement, ReactNode } from 'react';
import React, { cloneElement, useCallback, useContext, useMemo, useState } from 'react';

import { Pressable } from 'react-aria-components/Pressable';
import { DialogTrigger } from 'react-aria-components/Dialog';
import { PopoverContext, Popover as PopoverUpstream } from 'react-aria-components/Popover';

import { type PopperPlacement, convertToReactAriaPlacement } from '../shared/overlayHelpers.tsx';
import { Popover } from './Popover.tsx';

export interface PopoverProviderProps {
  /** A concise accessible name for the popover dialog, announced by screen readers. */
  ariaLabel: string;

  /** Whether to display the Popover in a prestyled container. True by default. */
  hasChrome?: boolean;

  /**
   * Whether to display a close button in the top right corner of the popover overlay. Can overlap
   * with overlay content, make sure to test your use case. False by default.
   */
  hasCloseButton?: boolean;

  /** Optional custom label for the close button, if there is one. */
  closeLabel?: string;

  /** Optional custom padding for the popover overlay. */
  padding?: number | string;

  /**
   * Whether the content scrolls once the popover is as tall as the space left in the viewport, or
   * wider than the viewport. True by default.
   *
   * ScrollArea clips Popover content, so turn this off for content that draws outside the
   * popover box, like the Color control handle.
   */
  scrollable?: boolean;

  /** Distance between the trigger and Popover. Customize only if you have a good reason to. */
  offset?: number;

  /**
   * Placement of the Popover. Start and End variants involve additional JS dimension calculations
   * and should be used sparingly. Left and Right get inverted in RTL.
   */
  placement?: PopperPlacement;

  /**
   * Popover content. Pass a function to receive a onHide callback to collect to your close button,
   * or if you want to wait for the popover to be opened to call your content component.
   */
  popover: ReactNode | ((props: { onHide: () => void }) => ReactNode);

  /** Popover trigger, must be a single child with click/press events. Must forward refs. */
  children: ReactElement<DOMAttributes<Element>, string>;

  /** Uncontrolled state: whether the Popover is initially visible. */
  defaultVisible?: boolean;

  /** Controlled state: whether the Popover is visible. */
  visible?: boolean;

  /** Controlled state: fires when user interaction causes the Popover to change visibility. */
  onVisibleChange?: (isVisible: boolean) => void;
}

function PopoverLabelScope({
  hasAriaLabel,
  children,
}: {
  hasAriaLabel: boolean;
  children: ReactNode;
}) {
  const ctx = useContext(PopoverContext);
  const value = useMemo(() => {
    // DialogTrigger injects aria-labelledby pointing at the trigger; omit it when ariaLabel
    // is given so WAI-ARIA name computation uses aria-label rather than the trigger text.
    if (
      !hasAriaLabel ||
      !ctx ||
      typeof ctx !== 'object' ||
      'slots' in ctx ||
      !('aria-labelledby' in ctx)
    ) {
      return ctx;
    }
    const next = { ...ctx };
    delete (next as { 'aria-labelledby'?: string })['aria-labelledby'];
    return next;
  }, [ctx, hasAriaLabel]);

  return <PopoverContext.Provider value={value}>{children}</PopoverContext.Provider>;
}

export const PopoverProvider = ({
  ariaLabel,
  placement: placementProp = 'bottom-start',
  hasChrome = true,
  hasCloseButton = false,
  closeLabel,
  offset = 8,
  padding,
  scrollable = true,
  popover,
  children,
  defaultVisible,
  visible,
  onVisibleChange,
  ...props
}: PopoverProviderProps) => {
  // Map Popper.js placement to react-aria placement best we can.
  const placement = convertToReactAriaPlacement(placementProp);

  const [isOpen, setIsOpen] = useState(defaultVisible ?? false);
  const onOpenChange = useCallback(
    (isOpen: boolean) => {
      setIsOpen(isOpen);
      onVisibleChange?.(isOpen);
    },
    [onVisibleChange]
  );
  const onHide = useCallback(() => onOpenChange(false), [onOpenChange]);

  return (
    <DialogTrigger
      defaultOpen={defaultVisible}
      isOpen={visible ?? isOpen}
      onOpenChange={onOpenChange}
      {...props}
    >
      <Pressable>
        {
          /* React-aria does not inject aria-haspopup='dialog' to support legacy screen readers, so we do it ourselves. */
          cloneElement(
            children,
            // @ts-expect-error aria-haspopup is a valid ARIA attribute but cloneElement types are too strict
            { 'aria-haspopup': 'dialog' }
          )
        }
      </Pressable>
      <PopoverLabelScope hasAriaLabel={Boolean(ariaLabel)}>
        <PopoverUpstream
          aria-label={ariaLabel}
          placement={placement}
          offset={offset}
          style={{ outline: 'none' }}
        >
          <Popover
            hasChrome={hasChrome}
            hideLabel={closeLabel}
            onHide={hasCloseButton ? onHide : undefined}
            padding={padding}
            scrollable={scrollable}
          >
            {typeof popover === 'function' ? popover({ onHide }) : popover}
          </Popover>
        </PopoverUpstream>
      </PopoverLabelScope>
    </DialogTrigger>
  );
};
