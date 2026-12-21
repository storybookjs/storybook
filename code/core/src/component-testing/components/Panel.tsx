import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { FORCE_REMOUNT } from 'storybook/internal/core-events';
import type { StatusValue } from 'storybook/internal/types';

import {
  addons,
  experimental_useStatusStore,
  useParameter,
  useStorybookApi,
  useStorybookState,
} from 'storybook/manager-api';

import {
  STATUS_TYPE_ID_COMPONENT_TEST,
  STORYBOOK_ADDON_TEST_CHANNEL,
} from '../../../../addons/vitest/src/constants.ts';
import { EVENTS } from '../../instrumenter/EVENTS.ts';
import { type Call, CallStates } from '../../instrumenter/types.ts';
import { InteractionsPanel } from './InteractionsPanel.tsx';
import { getInteractions, usePanelState } from './panelStore.ts';
import { type InteractionsSession, getInteractionsSession } from './renderLifecycle.ts';

const storyStatusMap: Record<CallStates, StatusValue> = {
  [CallStates.DONE]: 'status-value:success',
  [CallStates.ERROR]: 'status-value:error',
  [CallStates.ACTIVE]: 'status-value:pending',
  [CallStates.WAITING]: 'status-value:pending',
};

type PanelProps = { refId?: string; storyId: string; storyUrl: string };

export const Panel = (props: PanelProps) => {
  const session = getInteractionsSession(useStorybookApi());
  return <SessionPanel key={session.id} session={session} {...props} />;
};

const SessionPanel = memo<PanelProps & { session: InteractionsSession }>(
  function SessionPanelMemoized({ session, refId, storyId, storyUrl }) {
    const { statusValue, testRunId } = experimental_useStatusStore((state) => {
      const storyStatus = refId ? undefined : state[storyId]?.[STATUS_TYPE_ID_COMPONENT_TEST];
      return {
        statusValue: storyStatus?.value,
        testRunId: storyStatus?.data?.testRunId,
      };
    });

    const state = useStorybookState();
    const api = useStorybookApi();
    const data = api.getData(state.storyId, state.refId);
    const importPath = data?.importPath as string | undefined;
    const canOpenInEditor = globalThis.CONFIG_TYPE === 'DEVELOPMENT' && !state.refId;

    const [scrollTarget, setScrollTarget] = useState<HTMLElement | undefined>(undefined);
    const [collapsed, setCollapsed] = useState<Set<Call['id']>>(new Set());
    const [hasResultMismatch, setResultMismatch] = useState(false);

    const { status, controlStates, log, pausedAt, caughtException, unhandledErrors } =
      usePanelState(session.store);
    const interactions = useMemo(
      () => getInteractions({ log, calls: session.calls, collapsed, setCollapsed }),
      [log, session, collapsed]
    );

    const endRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
      const target = endRef.current;
      if (!target || !globalThis.IntersectionObserver) {
        return;
      }
      const observer = new globalThis.IntersectionObserver(
        ([entry]) => setScrollTarget(entry.isIntersecting ? undefined : target),
        { root: target.closest('[role="tabpanel"]') }
      );
      observer.observe(target);
      return () => observer.disconnect();
    }, []);

    const controls = useMemo(
      () => ({
        start: () => api.emit(EVENTS.START, { storyId }),
        back: () => api.emit(EVENTS.BACK, { storyId }),
        goto: (callId: string) => api.emit(EVENTS.GOTO, { storyId, callId }),
        next: () => api.emit(EVENTS.NEXT, { storyId }),
        end: () => api.emit(EVENTS.END, { storyId }),
        rerun: () => {
          api.emit(FORCE_REMOUNT, { storyId });
        },
      }),
      [api, storyId]
    );

    const storyFilePath = useParameter('fileName', '');
    const [fileName] = storyFilePath.toString().split('/').slice(-1);
    const scrollToTarget = useCallback(
      () => scrollTarget?.scrollIntoView({ behavior: 'smooth', block: 'end' }),
      [scrollTarget]
    );
    // Stable props keep the memoized panel from re-rendering its whole list on every commit.
    const { detached, start, back, goto, next, end } = controlStates;
    const panelControlStates = useMemo(
      () => ({ detached: !!refId || detached, start, back, goto, next, end }),
      [refId, detached, start, back, goto, next, end]
    );

    const hasException =
      !!caughtException ||
      !!unhandledErrors ||
      interactions.some((v) => v.status === CallStates.ERROR);

    const browserTestStatus = useMemo<CallStates | undefined>(() => {
      if (status !== 'playing' && (interactions.length > 0 || hasException)) {
        return hasException ? CallStates.ERROR : CallStates.DONE;
      }
      return status === 'playing' ? CallStates.ACTIVE : undefined;
    }, [status, interactions, hasException]);

    useEffect(() => {
      const isMismatch =
        browserTestStatus &&
        statusValue &&
        statusValue !== 'status-value:pending' &&
        statusValue !== storyStatusMap[browserTestStatus];

      if (isMismatch) {
        const timeout = setTimeout(
          () =>
            setResultMismatch((currentValue) => {
              if (!currentValue) {
                // The server takes this report: the channel of the panel can be that of one frame.
                addons.getChannel().emit(STORYBOOK_ADDON_TEST_CHANNEL, {
                  type: 'test-discrepancy',
                  payload: {
                    browserStatus: browserTestStatus === CallStates.DONE ? 'PASS' : 'FAIL',
                    cliStatus: browserTestStatus === CallStates.DONE ? 'FAIL' : 'PASS',
                    storyId,
                    testRunId,
                  },
                });
              }
              return true;
            }),
          2000
        );
        return () => clearTimeout(timeout);
      } else {
        setResultMismatch(false);
      }
    }, [browserTestStatus, statusValue, storyId, testRunId]);

    return (
      <InteractionsPanel
        storyUrl={storyUrl}
        status={status}
        hasResultMismatch={hasResultMismatch}
        browserTestStatus={browserTestStatus}
        calls={session.calls}
        controls={controls}
        controlStates={panelControlStates}
        interactions={interactions}
        fileName={fileName}
        hasException={hasException}
        caughtException={caughtException}
        unhandledErrors={unhandledErrors}
        pausedAt={pausedAt}
        endRef={endRef}
        onScrollToEnd={scrollTarget ? scrollToTarget : undefined}
        importPath={importPath}
        canOpenInEditor={canOpenInEditor}
        api={api}
      />
    );
  }
);
