import React, {
  type FC,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import {
  Button,
  Form,
  StatelessTab,
  StatelessTabList,
  StatelessTabPanel,
  StatelessTabsView,
} from 'storybook/internal/components';
import { Route } from 'storybook/internal/router';
import type { Globals } from 'storybook/internal/types';

import { addons, types, useStorybookState } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import {
  type FramePlacement,
  PreviewFrameSurface,
  useFrameSurface,
} from '../core/src/manager/components/story/PreviewFrameSurface.tsx';
import { FrameToolbar } from '../core/src/manager/components/story/FrameToolbar.tsx';
import { PreviewInstanceScope } from '../core/src/manager/components/story/PreviewInstanceScope.tsx';
import { Story, type StoryHandle } from '../core/src/manager/components/story/Story.tsx';
import type { StoryInstanceState } from '../core/src/manager/components/story/storyInstance.ts';

const ADDON_ID = 'storybook/internal/preview-instances-demo';
const PAGE_URL = '/preview-instances/';
const STORY_ID = 'button-component--base';
const POOL_STORY_ID = 'example-button--primary';
const SWITCH_STORY_IDS = [POOL_STORY_ID, 'example-button--secondary', 'example-button--large'];
const OTHER_STORY_ID = 'example-button--small';
const MISSING_STORY_ID = 'example-button--missing';
const LIST_STORY_IDS = [
  'example-button--primary',
  'example-button--secondary',
  'example-button--large',
  'example-button--small',
];
const REF_ID = 'demo';
const PLAY_STORY_ID = 'core-component-test-basics--type';
const STEPS_STORY_ID = 'core-component-test-basics--type-and-clear';
const FRAME_PANEL_IDS = [
  'addon-controls',
  'storybook/interactions/panel',
  'storybook/actions/panel',
];
const THEME_GLOBAL = 'sb_theme';
const THEMES = ['light', 'dark', 'side-by-side'];
const LEAVE_GLOBALS = 'leave';
const NO_GLOBALS = 'none';
const LIST_LENGTH = 12;
const LIST_MAX_FRAMES = 4;
const LIST_MAX_PARKED = 2;

const Page = styled.div(({ theme }) => ({
  height: '100%',
  overflow: 'auto',
  padding: 20,
  color: theme.color.defaultText,
  fontSize: theme.typography.size.s2,
}));

const Columns = styled.div({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: 20,
});

const Column = styled.section(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: 10,
  border: `1px solid ${theme.appBorderColor}`,
  borderRadius: theme.appBorderRadius,
}));

const Readout = styled.pre(({ theme }) => ({
  margin: 0,
  padding: 10,
  minHeight: 80,
  overflow: 'auto',
  background: theme.background.app,
  fontFamily: theme.typography.fonts.mono,
  fontSize: theme.typography.size.s1,
  whiteSpace: 'pre-wrap',
}));

const describeArgs = (args: StoryInstanceState['args']) =>
  JSON.stringify(args, (_key, value) => (typeof value === 'function' ? '[function]' : value), 2);

const LiveInstance: FC<{ name: string; initialLabel: string }> = ({ name, initialLabel }) => {
  const [label, setLabel] = useState(initialLabel);
  const [state, setState] = useState<StoryInstanceState>({ status: 'booting' });
  const inputId = `preview-instances-demo-${name}`;

  return (
    <Column data-testid={`instance-${name}`}>
      <h2>Live instance {name}</h2>
      <Story id={STORY_ID} args={{ children: label }} height={200} onStateChange={setState} />
      <label htmlFor={inputId}>children</label>
      <Form.Input
        id={inputId}
        value={label}
        onChange={(event) => setLabel(event.currentTarget.value)}
      />
      <Readout data-testid={`readout-${name}`}>
        status: {state.status}
        {'\n'}phase: {state.phase ?? '-'}
        {state.error ? `\nerror: ${state.error}` : ''}
        {'\n'}args: {describeArgs(state.args) ?? '-'}
      </Readout>
    </Column>
  );
};

const Section = styled.section({ marginTop: 30 });

const Toolbar = styled.div({ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' });

const Stats = styled.output(({ theme }) => ({
  position: 'sticky',
  top: 0,
  zIndex: 1,
  display: 'block',
  padding: '6px 10px',
  background: theme.background.app,
  fontFamily: theme.typography.fonts.mono,
  fontSize: theme.typography.size.s1,
}));

const ScrollBox = styled.div(({ theme }) => ({
  height: 300,
  overflow: 'auto',
  border: `1px solid ${theme.appBorderColor}`,
  borderRadius: theme.appBorderRadius,
}));

const Row = styled.div(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: '220px minmax(0, 1fr)',
  gap: 10,
  alignItems: 'center',
  padding: 10,
  borderBottom: `1px solid ${theme.appBorderColor}`,
}));

const PoolStats: FC<{ name: string }> = ({ name }) => {
  const surface = useFrameSurface();
  const subscribe = useCallback(
    (listener: () => void) => surface?.pool.subscribe(listener) ?? (() => {}),
    [surface]
  );
  const stats = useSyncExternalStore(subscribe, () => surface?.pool.getStats());

  return (
    <Stats data-testid={`pool-stats-${name}`} data-stats={JSON.stringify(stats)}>
      frames: {stats?.total} · leased: {stats?.leased} · warm (parked): {stats?.parked} · booting:{' '}
      {stats?.booting} · waiting for a frame: {stats?.queued}
    </Stats>
  );
};

interface SlotInfo {
  frameId?: string;
  reused?: string;
  state?: string;
}

/** A pooled live story with a readout of the frame it holds. */
const PooledInstance: FC<{
  name: string;
  id: string;
  args?: Record<string, unknown>;
  refId?: string;
  height?: number;
  children?: ReactNode;
}> = ({ name, id, args, refId, height = 120, children }) => {
  const [state, setState] = useState<StoryInstanceState>({ status: 'booting' });
  const [slot, setSlot] = useState<SlotInfo>({});
  const holderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) {
      return undefined;
    }
    const read = () => {
      const { frameId, frameReused, frameState } =
        holder.querySelector<HTMLElement>('[data-preview-frame-slot]')?.dataset ?? {};
      setSlot((current) =>
        current.frameId === frameId &&
        current.reused === frameReused &&
        current.state === frameState
          ? current
          : { frameId, reused: frameReused, state: frameState }
      );
    };
    const observer = new MutationObserver(read);
    observer.observe(holder, { attributes: true, subtree: true });
    read();
    return () => observer.disconnect();
  }, []);

  return (
    <Column data-testid={`pooled-${name}`}>
      <div ref={holderRef}>
        <Story id={id} args={args} refId={refId} height={height} onStateChange={setState} />
      </div>
      {children}
      <Readout data-testid={`readout-${name}`}>
        story: {id}
        {'\n'}frame: {slot.frameId ?? '-'} ({slot.state ?? '-'}){'\n'}took a warm frame:{' '}
        {slot.reused ?? '-'}
        {'\n'}status: {state.status}
        {'\n'}phase: {state.phase ?? '-'}
        {state.error ? `\nerror: ${state.error}` : ''}
        {'\n'}args: {describeArgs(state.args) ?? '-'}
      </Readout>
    </Column>
  );
};

const SwitchBench: FC = () => {
  const [id, setId] = useState(SWITCH_STORY_IDS[0]);
  const [label, setLabel] = useState('Switch me');

  return (
    <PooledInstance name="switch" id={id} args={{ label }}>
      <label htmlFor="pool-switch-story">story</label>
      <Form.Select
        id="pool-switch-story"
        value={id}
        onChange={(event) => setId(event.currentTarget.value)}
      >
        {SWITCH_STORY_IDS.map((storyId) => (
          <option key={storyId} value={storyId}>
            {storyId}
          </option>
        ))}
      </Form.Select>
      <label htmlFor="pool-switch-label">label</label>
      <Form.Input
        id="pool-switch-label"
        value={label}
        onChange={(event) => setLabel(event.currentTarget.value)}
      />
    </PooledInstance>
  );
};

const Toggle: FC<{ name: string; isMounted: boolean; onToggle: () => void }> = ({
  name,
  isMounted,
  onToggle,
}) => (
  <Button ariaLabel={false} variant="outline" data-testid={`toggle-${name}`} onClick={onToggle}>
    {isMounted ? `Unmount ${name}` : `Mount ${name}`}
  </Button>
);

const SwapBench: FC = () => {
  const [mounted, setMounted] = useState({ first: true, other: false, same: false });
  const [label, setLabel] = useState('First holder');
  const toggle = (name: keyof typeof mounted) =>
    setMounted((current) => ({ ...current, [name]: !current[name] }));

  return (
    <>
      <Toolbar>
        <Toggle name="first" isMounted={mounted.first} onToggle={() => toggle('first')} />
        <Toggle name="other" isMounted={mounted.other} onToggle={() => toggle('other')} />
        <Toggle name="same" isMounted={mounted.same} onToggle={() => toggle('same')} />
      </Toolbar>
      <Columns>
        {mounted.first && (
          <PooledInstance name="first" id={POOL_STORY_ID} args={{ label }}>
            <label htmlFor="pool-first-label">label</label>
            <Form.Input
              id="pool-first-label"
              value={label}
              onChange={(event) => setLabel(event.currentTarget.value)}
            />
          </PooledInstance>
        )}
        {mounted.other && <PooledInstance name="other" id={OTHER_STORY_ID} />}
        {mounted.same && <PooledInstance name="same" id={POOL_STORY_ID} />}
      </Columns>
    </>
  );
};

/** Shown when this Storybook composes one under the id `demo` (STORYBOOK_DEMO_REF_URL). */
const RefBench: FC = () => {
  const { refs } = useStorybookState();
  const [mounted, setMounted] = useState({ ref: false, 'ref-other': false });
  const [label, setLabel] = useState('From the host');
  const toggle = (name: keyof typeof mounted) =>
    setMounted((current) => ({ ...current, [name]: !current[name] }));

  if (!refs?.[REF_ID]) {
    return null;
  }
  return (
    <Section data-testid="pool-ref-bench">
      <h2>Stories of a composed Storybook</h2>
      <p>
        The frames come from the same pool and load from <code>{refs[REF_ID].url}</code>. A frame
        that is given back stays warm for the next story of that Storybook.
      </p>
      <PreviewFrameSurface>
        <PoolStats name="ref" />
        <Toolbar>
          <Toggle name="ref" isMounted={mounted.ref} onToggle={() => toggle('ref')} />
          <Toggle
            name="ref-other"
            isMounted={mounted['ref-other']}
            onToggle={() => toggle('ref-other')}
          />
        </Toolbar>
        <Columns>
          {mounted.ref && (
            <PooledInstance name="ref" id={POOL_STORY_ID} refId={REF_ID} args={{ label }}>
              <label htmlFor="pool-ref-label">label</label>
              <Form.Input
                id="pool-ref-label"
                value={label}
                onChange={(event) => setLabel(event.currentTarget.value)}
              />
            </PooledInstance>
          )}
          {mounted['ref-other'] && (
            <PooledInstance name="ref-other" id={OTHER_STORY_ID} refId={REF_ID} />
          )}
        </Columns>
      </PreviewFrameSurface>
    </Section>
  );
};

const ClipBox = styled.div(({ theme }) => ({
  position: 'relative',
  height: 120,
  overflow: 'hidden',
  border: `2px solid ${theme.color.secondary}`,
  borderRadius: 16,
}));

const Badge = styled.span(({ theme }) => ({
  position: 'absolute',
  top: 8,
  left: 8,
  padding: '2px 8px',
  borderRadius: 10,
  background: theme.color.secondary,
  color: theme.color.lightest,
}));

/** A story taller than the box that holds it, under a positioned badge without a z-index. */
const ClippedStory: FC<{ name: string; placement?: FramePlacement }> = ({ name, placement }) => {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <Column data-testid={`clip-${name}`}>
      <h3>{placement ?? 'what this browser supports'}</h3>
      <Toolbar>
        <Button
          ariaLabel={false}
          variant="outline"
          data-testid={`clip-toggle-${name}`}
          onClick={() => setIsOpen((value) => !value)}
        >
          {isOpen ? 'Collapse the box' : 'Open the box'}
        </Button>
      </Toolbar>
      <PreviewFrameSurface placement={placement}>
        <PoolStats name={`clip-${name}`} />
        <ClipBox data-testid={`clip-box-${name}`} style={isOpen ? undefined : { height: 0 }}>
          <Story id={POOL_STORY_ID} args={{ label: `Clipped ${name}` }} height={240} />
          <Badge data-testid={`clip-badge-${name}`}>badge</Badge>
        </ClipBox>
      </PreviewFrameSurface>
      <p>This line is right below the box.</p>
    </Column>
  );
};

const ClipBench: FC = () => (
  <Section data-testid="clip-bench">
    <h2>Clipped and stacked like any content</h2>
    <p>
      Each story is 240 pixels tall in a box of 120 with rounded corners, under a badge. On the left
      the frame is a child of the story&apos;s element. On the right it sits in a layer over the
      surface, as in a browser that reloads an iframe when it moves: it is cut to the box, without
      the rounded corners, and it covers the badge.
    </p>
    <Columns>
      <ClippedStory name="auto" />
      <ClippedStory name="layer" placement="layer" />
    </Columns>
  </Section>
);

const parseObject = (text: string): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return undefined;
  }
};

const ProbeReadout: FC<{ name: string; state: StoryInstanceState }> = ({ name, state }) => (
  <Readout data-testid={`readout-${name}`} data-state={JSON.stringify(state)}>
    status: {state.status}
    {'\n'}phase: {state.phase ?? '-'}
    {state.error ? `\nerror: ${state.error}` : ''}
    {'\n'}args: {describeArgs(state.args) ?? '-'}
    {'\n'}globals: {JSON.stringify(state.globals) ?? '-'}
  </Readout>
);

const ErrorBench: FC = () => {
  const [isMounted, setIsMounted] = useState(false);

  return (
    <Section data-testid="error-bench">
      <h2>A story that does not exist</h2>
      <p>The readout of a pooled story says what went wrong.</p>
      <PreviewFrameSurface>
        <Toolbar>
          <Toggle
            name="missing"
            isMounted={isMounted}
            onToggle={() => setIsMounted((value) => !value)}
          />
        </Toolbar>
        <Columns>{isMounted && <PooledInstance name="missing" id={MISSING_STORY_ID} />}</Columns>
      </PreviewFrameSurface>
    </Section>
  );
};

/** One story of a composed Storybook, inline and pooled, with args and globals typed as JSON. */
const RefProbe: FC<{ refId: string }> = ({ refId }) => {
  const [mounted, setMounted] = useState({ inline: false, pooled: false });
  const [storyId, setStoryId] = useState('');
  const [argsText, setArgsText] = useState('{}');
  const [globalsText, setGlobalsText] = useState('');
  const [inlineState, setInlineState] = useState<StoryInstanceState>({ status: 'booting' });
  const [pooledState, setPooledState] = useState<StoryInstanceState>({ status: 'booting' });
  const [args, setArgs] = useState<Record<string, unknown>>({});
  const [globals, setGlobals] = useState<Globals>();

  useEffect(() => {
    const parsed = parseObject(argsText);
    if (parsed) {
      setArgs(parsed);
    }
  }, [argsText]);
  useEffect(() => {
    setGlobals(globalsText.trim() ? parseObject(globalsText) : undefined);
  }, [globalsText]);

  const toggle = (name: keyof typeof mounted) =>
    setMounted((current) => ({ ...current, [name]: !current[name] }));

  return (
    <Section data-testid={`ref-probe-${refId}`}>
      <h3>{refId}</h3>
      <Toolbar>
        <label htmlFor={`ref-probe-story-${refId}`}>story id</label>
        <Form.Input
          id={`ref-probe-story-${refId}`}
          value={storyId}
          onChange={(event) => setStoryId(event.currentTarget.value)}
        />
        <label htmlFor={`ref-probe-args-${refId}`}>args</label>
        <Form.Input
          id={`ref-probe-args-${refId}`}
          value={argsText}
          onChange={(event) => setArgsText(event.currentTarget.value)}
        />
        <label htmlFor={`ref-probe-globals-${refId}`}>globals</label>
        <Form.Input
          id={`ref-probe-globals-${refId}`}
          value={globalsText}
          onChange={(event) => setGlobalsText(event.currentTarget.value)}
        />
        <Toggle
          name={`inline-${refId}`}
          isMounted={mounted.inline}
          onToggle={() => toggle('inline')}
        />
        <Toggle
          name={`pooled-${refId}`}
          isMounted={mounted.pooled}
          onToggle={() => toggle('pooled')}
        />
      </Toolbar>
      <Columns>
        {mounted.inline && storyId && (
          <Column data-testid={`ref-inline-${refId}`}>
            <Story
              id={storyId}
              refId={refId}
              args={args}
              globals={globals}
              height={160}
              onStateChange={setInlineState}
            />
            <ProbeReadout name={`ref-inline-${refId}`} state={inlineState} />
          </Column>
        )}
        <PreviewFrameSurface style={{ flex: 1, minWidth: 0 }}>
          <PoolStats name={`ref-probe-${refId}`} />
          {mounted.pooled && storyId && (
            <Column data-testid={`ref-pooled-${refId}`}>
              <Story
                id={storyId}
                refId={refId}
                args={args}
                globals={globals}
                height={160}
                onStateChange={setPooledState}
              />
              <ProbeReadout name={`ref-pooled-${refId}`} state={pooledState} />
            </Column>
          )}
        </PreviewFrameSurface>
      </Columns>
    </Section>
  );
};

const RefProbes: FC = () => {
  const { refs } = useStorybookState();
  const ids = Object.keys(refs ?? {});

  if (!ids.length) {
    return null;
  }
  return (
    <Section data-testid="ref-probes">
      <h2>Any composed Storybook</h2>
      <p>
        Type the id of one of its stories, then mount it inline or from a pool. Unmount the pooled
        one, type another id and mount it again: it takes the warm frame, or a new one if the
        preview of that Storybook left a step of the takeover unanswered.
      </p>
      {ids.map((id) => (
        <RefProbe key={id} refId={id} />
      ))}
    </Section>
  );
};

const ListBench: FC = () => (
  <ScrollBox data-testid="pool-list">
    <PreviewFrameSurface maxFrames={LIST_MAX_FRAMES} maxParked={LIST_MAX_PARKED}>
      <PoolStats name="list" />
      {Array.from({ length: LIST_LENGTH }, (_, index) => {
        const id = LIST_STORY_IDS[index % LIST_STORY_IDS.length];
        return (
          <Row key={index} data-testid={`pool-row-${index + 1}`}>
            <span>
              Row {index + 1}
              <br />
              <code>{id}</code>
            </span>
            <Story id={id} args={{ label: `Row ${index + 1}` }} height={180} />
          </Row>
        );
      })}
    </PreviewFrameSurface>
  </ScrollBox>
);

/** An inline live story with a readout of what its own preview reports. */
const IsolatedInstance: FC<{ name: string; id: string; globals?: Globals }> = ({
  name,
  id,
  globals,
}) => {
  const [state, setState] = useState<StoryInstanceState>({ status: 'booting' });

  return (
    <Column data-testid={`isolated-${name}`}>
      <Story id={id} globals={globals} height={160} onStateChange={setState} />
      <Readout data-testid={`readout-${name}`}>
        story: {id}
        {'\n'}status: {state.status}
        {'\n'}phase: {state.phase ?? '-'}
        {'\n'}
        {THEME_GLOBAL}: {String(state.globals?.[THEME_GLOBAL] ?? '-')}
      </Readout>
    </Column>
  );
};

const IsolationBench: FC = () => {
  const [isMounted, setIsMounted] = useState(false);
  const [choice, setChoice] = useState(LEAVE_GLOBALS);
  const globals =
    choice === LEAVE_GLOBALS ? undefined : choice === NO_GLOBALS ? {} : { [THEME_GLOBAL]: choice };

  return (
    <Section data-testid="isolation-bench">
      <h2>Frames that keep to themselves</h2>
      <p>
        Two live previews of <code>{PLAY_STORY_ID}</code>, a story with a play function that types
        into a field. A page has one focused element, so they take turns: each plays to the end and
        ends with the whole text, whatever the debugger of the main preview is doing. The third
        preview has globals of its own; changing them reloads nothing and leaves the toolbar and the
        address alone. Press a manager shortcut while the focus is inside one of the frames.
      </p>
      <Toolbar>
        <Toggle
          name="isolation"
          isMounted={isMounted}
          onToggle={() => setIsMounted((value) => !value)}
        />
        <label htmlFor="isolation-theme">{THEME_GLOBAL} of the third preview</label>
        <Form.Select
          id="isolation-theme"
          value={choice}
          onChange={(event) => setChoice(event.currentTarget.value)}
        >
          <option value={LEAVE_GLOBALS}>(not set)</option>
          <option value={NO_GLOBALS}>(no globals of its own)</option>
          {THEMES.map((theme) => (
            <option key={theme} value={theme}>
              {theme}
            </option>
          ))}
        </Form.Select>
      </Toolbar>
      {isMounted && (
        <Columns>
          <IsolatedInstance name="play-A" id={PLAY_STORY_ID} />
          <IsolatedInstance name="play-B" id={PLAY_STORY_ID} />
          <IsolatedInstance name="globals" id={POOL_STORY_ID} globals={globals} />
        </Columns>
      )}
    </Section>
  );
};

const UNSAFE_LABEL = 'Promoted <b>& kept</b>';

/** A story with a control, and a button for each way to call the handle. */
const PromotedInstance: FC<{
  name: string;
  id: string;
  args?: Record<string, unknown>;
  globals?: Globals;
  height?: number;
}> = ({ name, id, args, globals, height = 160 }) => {
  const [state, setState] = useState<StoryInstanceState>({ status: 'booting' });
  const handle = useRef<StoryHandle>(null);

  return (
    <Column data-testid={`promote-${name}`}>
      <Story
        ref={handle}
        id={id}
        args={args}
        globals={globals}
        height={height}
        onStateChange={setState}
        experimental_openInCanvas
      />
      <Button
        ariaLabel={false}
        variant="outline"
        data-testid={`promote-${name}-keep-globals`}
        onClick={() => handle.current?.experimental_openInCanvas({ globals: false })}
      >
        Open in canvas, keep the toolbar&apos;s globals
      </Button>
      <ProbeReadout name={`promote-${name}`} state={state} />
    </Column>
  );
};

const PromotionBench: FC = () => {
  const [isMounted, setIsMounted] = useState(false);
  const [label, setLabel] = useState('Promoted');
  const [theme, setTheme] = useState(NO_GLOBALS);
  const globals = theme === NO_GLOBALS ? undefined : { [THEME_GLOBAL]: theme };

  return (
    <Section data-testid="promotion-bench">
      <h2>Open in canvas</h2>
      <p>
        The control of a story opens it in the canvas with the args and globals it has here. A story
        that holds a pooled frame gives the canvas that frame, document and all.
      </p>
      <Toolbar>
        <Toggle name="promotion" isMounted={isMounted} onToggle={() => setIsMounted(!isMounted)} />
        <label htmlFor="promotion-label">label</label>
        <Form.Input
          id="promotion-label"
          data-testid="promotion-label"
          value={label}
          onChange={(event) => setLabel(event.currentTarget.value)}
        />
        <label htmlFor="promotion-theme">theme</label>
        <Form.Select
          id="promotion-theme"
          data-testid="promotion-theme"
          value={theme}
          onChange={(event) => setTheme(event.currentTarget.value)}
        >
          {[NO_GLOBALS, ...THEMES].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Form.Select>
      </Toolbar>
      {isMounted && (
        <Columns>
          <PromotedInstance
            name="inline"
            id={STORY_ID}
            args={{ children: label }}
            globals={globals}
          />
          <PreviewFrameSurface>
            <PromotedInstance name="pooled" id={POOL_STORY_ID} args={{ label }} globals={globals} />
            <PromotedInstance name="unsafe" id={OTHER_STORY_ID} args={{ label: UNSAFE_LABEL }} />
            <PromotedInstance name="play" id={PLAY_STORY_ID} height={220} />
          </PreviewFrameSurface>
        </Columns>
      )}
    </Section>
  );
};

const PanelBox = styled.div(({ theme }) => ({
  height: 280,
  border: `1px solid ${theme.appBorderColor}`,
  borderRadius: theme.appBorderRadius,
  overflow: 'hidden',
}));

const PanelBody = styled.div({ position: 'relative', height: '100%', overflow: 'auto' });

/**
 * The panels the manager registered, rendered once more for the frame of the enclosing scope. A
 * panel mounts when its tab is first opened, so it shows what its frame did before.
 */
const FramePanels: FC<{ name: string }> = ({ name }) => {
  const registered = addons.getElements(types.PANEL);
  const panels = FRAME_PANEL_IDS.map((id) => registered[id]).filter(Boolean);
  const [opened, setOpened] = useState(() => new Set([FRAME_PANEL_IDS[0]]));

  return (
    <PanelBox data-testid={`frame-panels-${name}`}>
      <StatelessTabsView
        id={`frame-panels-${name}`}
        defaultSelected={FRAME_PANEL_IDS[0]}
        onSelectionChange={(id) => setOpened((ids) => (ids.has(id) ? ids : new Set(ids).add(id)))}
      >
        <StatelessTabList aria-label={`Panels of frame ${name}`}>
          {panels.map(({ id, title: Title }) => (
            <StatelessTab key={id} name={id as string}>
              {typeof Title === 'function' ? <Title /> : Title}
            </StatelessTab>
          ))}
        </StatelessTabList>
        {panels.map(({ id, render: Render }) => (
          <StatelessTabPanel key={id} name={id as string} hasScrollbar={false}>
            <PanelBody>{opened.has(id as string) && <Render active />}</PanelBody>
          </StatelessTabPanel>
        ))}
      </StatelessTabsView>
    </PanelBox>
  );
};

const FrameWithPanels: FC<{ name: string; id: string }> = ({ name, id }) => (
  <Column data-testid={`frame-${name}`}>
    <h3>
      Frame {name}: <code>{id}</code>
    </h3>
    <PreviewInstanceScope>
      <div data-testid={`frame-toolbar-${name}`}>
        <FrameToolbar aria-label={`Tools of frame ${name}`} />
      </div>
      <div data-testid={`frame-story-${name}`}>
        <Story id={id} height={160} experimental_openInCanvas />
      </div>
      <FramePanels name={name} />
    </PreviewInstanceScope>
  </Column>
);

const PanelsBench: FC = () => (
  <Section data-testid="panels-bench">
    <h2>Frames with their own panels</h2>
    <p>
      Each frame has the toolbar and the Controls, Interactions and Actions panels of the canvas,
      bound to that frame only. Edit a control, step through a play function, pick a theme or click
      the button: the other frames, the canvas and the address stay as they are.
    </p>
    <PreviewFrameSurface>
      <Columns>
        <FrameWithPanels name="A" id={STEPS_STORY_ID} />
        <FrameWithPanels name="B" id={STEPS_STORY_ID} />
        <FrameWithPanels name="C" id={POOL_STORY_ID} />
      </Columns>
    </PreviewFrameSurface>
  </Section>
);

const PreviewInstancesDemo: FC = () => (
  <Page>
    <h1>Preview instances</h1>

    <PanelsBench />

    <Section>
      <h2>An iframe each</h2>
      <p>
        Three previews of <code>{STORY_ID}</code>, each in an iframe of its own. The two live ones
        have their own args; the static one is frozen and muted.
      </p>
      <Columns>
        <LiveInstance name="A" initialLabel="Instance A" />
        <LiveInstance name="B" initialLabel="Instance B" />
        <Column data-testid="instance-static">
          <h2>Static instance</h2>
          <Story id={STORY_ID} mode="static" args={{ children: 'Static' }} height={200} />
        </Column>
      </Columns>
    </Section>

    <Section data-testid="pool-bench">
      <h2>Frame pool</h2>
      <p>
        These stories take their iframe from a pool. Change the story of the first one: the frame
        and its document stay. Unmount a story and mount another: it takes the warm frame, with its
        own args.
      </p>
      <PreviewFrameSurface>
        <PoolStats name="bench" />
        <Columns>
          <SwitchBench />
        </Columns>
        <SwapBench />
      </PreviewFrameSurface>
    </Section>

    <Section>
      <h2>More stories than frames</h2>
      <p>
        {LIST_LENGTH} stories share at most {LIST_MAX_FRAMES} frames, {LIST_MAX_PARKED} of them kept
        warm. Scroll: a story that leaves gives its frame to one that arrives, and a story on screen
        gets a frame before one that is only near.
      </p>
      <ListBench />
    </Section>

    <ClipBench />

    <ErrorBench />

    <RefBench />

    <IsolationBench />

    <RefProbes />

    <PromotionBench />
  </Page>
);

if (globalThis.CONFIG_TYPE === 'DEVELOPMENT') {
  addons.register(ADDON_ID, () => {
    addons.add(ADDON_ID, {
      type: types.experimental_PAGE,
      url: PAGE_URL,
      title: 'Preview instances',
      render: () => (
        <Route path={PAGE_URL} startsWith>
          <PreviewInstancesDemo />
        </Route>
      ),
    });
  });
}
