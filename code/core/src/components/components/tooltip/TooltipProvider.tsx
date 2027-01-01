import type { DOMAttributes, ReactElement, ReactNode } from 'react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { flushSync } from 'react-dom';

import { Focusable } from 'react-aria-components/Focusable';
import { TooltipTrigger, Tooltip as TooltipUpstream } from 'react-aria-components/Tooltip';

import { type PopperPlacement, convertToReactAriaPlacement } from '../shared/overlayHelpers.tsx';

export interface TooltipProviderProps {
  /** Tooltips trigger on hover and focus by default. To trigger on focus only, set this to `true`. */
  triggerOnFocusOnly?: boolean;

  /**
   * Whether the tooltip is prevented from opening. Turning this on closes an open tooltip.
   *
   * Prefer this over `visible={false}` for temporary suppression: a controlled `visible` also
   * stops react-aria from reporting state changes, and the tooltip can reopen unprompted when
   * control is released.
   */
  disabled?: boolean;

  /** Distance between the trigger and tooltip. Customize only if you have a good reason to. */
  offset?: number;

  /**
   * Placement of the tooltip. Start and End variants involve additional JS dimension calculations
   * and should be used sparingly. Left and Right get inverted in RTL.
   */
  placement?: PopperPlacement;

  /** Tooltip content */
  tooltip: ReactNode;

  /** Tooltip trigger, must be a single child that can receive focus and click/key events. */
  children: ReactElement<DOMAttributes<Element>, string>;

  /** Delay before showing the tooltip, defaults to 200ms. Always instant on focus. */
  delayShow?: number;

  /** Delay before hiding the tooltip, defaults to 400ms. */
  delayHide?: number;

  /** Uncontrolled state: whether the tooltip is visible by default. */
  defaultVisible?: boolean;

  /** Controlled state: whether the tooltip is visible. */
  visible?: boolean;

  /** Controlled state: fires when user interaction causes the tooltip to change visibility. */
  onVisibleChange?: (isVisible: boolean) => void;
}

const TooltipProvider = ({
  triggerOnFocusOnly = false,
  disabled = false,
  placement: placementProp = 'top',
  offset = 8,
  tooltip,
  children,
  defaultVisible,
  delayShow = 400,
  delayHide = 200,
  visible,
  onVisibleChange,
  ...props
}: TooltipProviderProps) => {
  const placement = convertToReactAriaPlacement(placementProp);
  const child = React.Children.only(children);

  const [isOpen, setIsOpen] = useState(defaultVisible ?? false);
  const [isPositioned, setIsPositioned] = useState(false);

  // React Aria positions the tooltip after it first mounts. If the trigger
  // was display:none until keyboard focus revealed it (e.g. the tree
  // context-menu button), that first paint can be at the top-left corner.
  // Keep it hidden for one frame so it only paints once positioned (#37132).
  useEffect(() => {
    if (isOpen === false) {
      setIsPositioned(false);
      return undefined;
    }
    const frame = requestAnimationFrame(() => setIsPositioned(true));
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);
  const onOpenChange = useCallback(
    (isOpen: boolean) => {
      setIsOpen(isOpen);
      onVisibleChange?.(isOpen);
    },
    [onVisibleChange]
  );

  // Hide the tooltip on any pointer press in the document. react-aria hides the tooltip only when
  // the pointer leaves the trigger or presses it. A press elsewhere can hide or replace the
  // trigger, and the tooltip then stays open next to a hidden trigger.
  const isTooltipShown = visible ?? isOpen;
  useEffect(() => {
    if (!isTooltipShown) {
      return;
    }
    const onPointerDown = () => onOpenChange(false);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [isTooltipShown, onOpenChange]);

  // react-aria consumes isDisabled in the trigger interactions only: it stops new opens, and it
  // leaves a tooltip that is already open on screen. Close that one here.
  useEffect(() => {
    if (disabled && isTooltipShown) {
      onOpenChange(false);
    }
  }, [disabled, isTooltipShown, onOpenChange]);

  // Hide the tooltip the moment its trigger loses its box, such as a row-action button that is
  // display: none unless its row is hovered. react-aria also observes the trigger and repositions
  // the open tooltip against the collapsed rect by writing the overlay's style directly in the
  // same ResizeObserver tick, which paints the tooltip at the viewport origin with its stale
  // content. The close must therefore commit synchronously in that same tick — an async state
  // update lands after the repaint and lets that frame show.
  const triggerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = triggerRef.current;
    if (!isTooltipShown || !el) {
      return;
    }
    const closeWhenBoxless = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        flushSync(() => onOpenChange(false));
      }
    };
    closeWhenBoxless();
    const resizeObserver = new ResizeObserver(closeWhenBoxless);
    resizeObserver.observe(el);
    return () => resizeObserver.disconnect();
  }, [isTooltipShown, onOpenChange]);

  const childRef =
    parseInt(React.version, 10) < 19
      ? (child as unknown as { ref?: React.Ref<HTMLElement> }).ref
      : (child.props as { ref?: React.Ref<HTMLElement> }).ref;
  const setTriggerRef = (node: HTMLElement | null) => {
    triggerRef.current = node;
    if (typeof childRef === 'function') {
      childRef(node);
    } else if (childRef && typeof childRef === 'object') {
      (childRef as React.MutableRefObject<HTMLElement | null>).current = node;
    }
  };

  return (
    <TooltipTrigger
      delay={delayShow}
      closeDelay={delayHide}
      isDisabled={disabled}
      isOpen={visible ?? isOpen}
      onOpenChange={onOpenChange}
      trigger={triggerOnFocusOnly ? 'focus' : undefined}
      {...props}
    >
      <Focusable>
        {
          React.cloneElement(child, {
            ref: setTriggerRef,
          } as unknown as Partial<DOMAttributes<Element>>) as React.ComponentProps<
            typeof Focusable
          >['children']
        }
      </Focusable>
      {/* Render the tooltip element only while shown. A closing react-aria tooltip stays mounted
          in an "exiting" state that only an animation's end can leave, and a close racing the
          first mount (before the overlay container exists) strands it there forever: a permanent
          unpositioned tooltip at the viewport origin. An unmounted child has no exit state. */}
      {isTooltipShown ? (
        <TooltipUpstream
          data-testid="tooltip"
          placement={placement}
          offset={offset}
          onOpenChange={onOpenChange}
          style={{ outline: 'none', visibility: isPositioned ? 'visible' : 'hidden' }}
          {...props}
        >
          {tooltip}
        </TooltipUpstream>
      ) : (
        <></>
      )}
    </TooltipTrigger>
  );
};

export { TooltipProvider };
