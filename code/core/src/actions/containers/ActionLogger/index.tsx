import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { STORY_CHANGED } from 'storybook/internal/core-events';

import { dequal as deepEqual } from 'dequal';
import { useParameter, useStorybookApi } from 'storybook/manager-api';

import { isNewHolderEvent } from '../../../shared/constants/preview-instance.ts';
import { ActionLogger as ActionLoggerComponent } from '../../components/ActionLogger/index.tsx';
import { CLEAR_ID, EVENT_ID, PARAM_KEY } from '../../constants.ts';
import type { ActionDisplay } from '../../models/index.ts';
import type { ActionsParameters } from '../../types.ts';

interface ActionLoggerProps {
  active: boolean;
}

const safeDeepEqual = (a: any, b: any): boolean => {
  try {
    return deepEqual(a, b);
  } catch (e) {
    return false;
  }
};

export default function ActionLogger({ active }: ActionLoggerProps) {
  const api = useStorybookApi();
  const [actions, setActions] = useState<ActionDisplay[]>([]);
  const parameter = useParameter<ActionsParameters['actions']>(PARAM_KEY);
  const expandLevel = parameter?.expandLevel ?? 1;

  const clearActions = useCallback(() => {
    api.emit(CLEAR_ID);
    setActions([]);
  }, [api]);

  const addAction = useCallback((action: ActionDisplay) => {
    setActions((prevActions) => {
      const limit = action.options.limit ?? 50;
      const previous = prevActions.length ? prevActions[prevActions.length - 1] : null;

      if (previous && safeDeepEqual(previous.data, action.data)) {
        const updated = [...prevActions];
        updated[updated.length - 1] = {
          ...previous,
          count: previous.count + 1,
        };
        return updated.slice(-limit);
      } else {
        const newAction = { ...action, count: 1 };
        return [...prevActions, newAction].slice(-limit);
      }
    });
  }, []);

  const handleStoryChange = useCallback(
    function onStoryChange(this: unknown) {
      // The log of an earlier holder of a reused frame is never this holder's.
      if (actions.length > 0 && (actions[0].options.clearOnStoryChange || isNewHolderEvent(this))) {
        clearActions();
      }
    },
    [actions, clearActions]
  );

  useEffect(() => {
    api.on(EVENT_ID, addAction);
    api.on(STORY_CHANGED, handleStoryChange);

    return () => {
      api.off(EVENT_ID, addAction);
      api.off(STORY_CHANGED, handleStoryChange);
    };
  }, [api, addAction, handleStoryChange]);

  const props = useMemo(
    () => ({
      actions,
      expandLevel,
      onClear: clearActions,
    }),
    [actions, expandLevel, clearActions]
  );

  return active ? <ActionLoggerComponent {...props} /> : null;
}
