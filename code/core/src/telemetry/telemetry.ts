/// <reference types="node" />
import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isCI } from 'storybook/internal/common';

import { nanoid } from 'nanoid';

import { version } from '../../package.json';
import { importMetaResolve, resolvePackageDir } from '../shared/utils/module.ts';
import { getAnonymousProjectId } from './anonymous-id.ts';
import { detectAgent } from './detect-agent.ts';
import { set as saveToCache } from './event-cache.ts';
import { getSessionId } from './session-id.ts';
import type {
  EventCompletion,
  Options,
  SenderMessage,
  TelemetryData,
  TelemetryEvent,
} from './types.ts';

export const addToGlobalContext = (key: string, value: any) => {
  globalContext[key] = value;
};

const getOperatingSystem = (): 'Windows' | 'macOS' | 'Linux' | `Other: ${string}` | 'Unknown' => {
  try {
    const platform = os.platform();

    if (platform === 'win32') {
      return 'Windows';
    }
    if (platform === 'darwin') {
      return 'macOS';
    }
    if (platform === 'linux') {
      return 'Linux';
    }

    return `Other: ${platform}`;
  } catch (_err) {
    return 'Unknown';
  }
};

// context info sent with all events, provided
// by the app. currently:
// - cliVersion
const inCI = isCI();
const agentDetection = detectAgent();
const globalContext = {
  inCI,
  isTTY: process.stdout.isTTY,
  agent: agentDetection,
  platform: getOperatingSystem(),
  nodeVersion: process.versions.node,
  storybookVersion: getVersionNumber(),
} as Record<string, any>;

function getVersionNumber() {
  try {
    return JSON.parse(readFileSync(join(resolvePackageDir('storybook'), 'package.json'), 'utf8'))
      .version;
  } catch (e) {
    return version;
  }
}

export async function sendTelemetry(
  data: TelemetryData,
  options: Partial<Options> = {},
  completion?: EventCompletion
) {
  const { eventType, payload, metadata, ...rest } = data;

  const context =
    options.stripMetadata || completion
      ? globalContext
      : {
          ...globalContext,
          anonymousId: getAnonymousProjectId(),
        };

  try {
    const body: TelemetryEvent = {
      ...rest,
      eventType,
      eventId: nanoid(),
      sessionId: getSessionId(),
      metadata,
      payload,
      context,
    };
    // Not Promise.all: a cache that cannot be written must not end the wait for the hand-over.
    await Promise.allSettled([handOver({ event: body, completion }), saveToCache(eventType, body)]);
  } catch (err) {
    //
  }
}

// Resolves when the event is written. That is asynchronous on Windows, and elsewhere for an event
// larger than the pipe buffer, so an exit right after the call would lose the event.
async function handOver(message: SenderMessage) {
  // On globalThis, because this module can load more than once in one process. The name says
  // which message the child takes: a copy that sends another message must use another name.
  const sender: Sender = globalThis.SB_TELEMETRY_SENDER_V2?.connected
    ? globalThis.SB_TELEMETRY_SENDER_V2
    : (globalThis.SB_TELEMETRY_SENDER_V2 = startSender());
  clearTimeout(sender[RELEASE]);
  let limit: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve) => {
      // A child that does not read must not keep this process waiting, and the unfinished write
      // would keep this process from exiting. So that child is stopped.
      limit = setTimeout(() => {
        sender.kill();
        resolve();
      }, WRITE_LIMIT_MS);
      sender.send(message, () => resolve());
    });
  } catch {
    //
  } finally {
    clearTimeout(limit);
    releaseWhenIdle(sender);
  }
}

// A command exits soon after its last event and takes the sender along, but a dev server sends a
// few events as it starts and then next to none. So the sender is let go once no event followed
// for IDLE_RELEASE_MS; it posts what it was handed and exits, and the next event starts another.
// The release never cuts a write off, as long as WRITE_LIMIT_MS is the shorter: a write that
// started before the timer ends long before it fires, and a later one clears it. The timer is on
// the sender, so every copy of this module from this version on finds and clears it.
const WRITE_LIMIT_MS = 2000;
const IDLE_RELEASE_MS = 10_000;
const RELEASE = Symbol.for('storybook.telemetry.sender-release');
type Sender = ChildProcess & { [RELEASE]?: ReturnType<typeof setTimeout> };

function releaseWhenIdle(sender: Sender) {
  clearTimeout(sender[RELEASE]);
  sender[RELEASE] = setTimeout(() => {
    try {
      if (sender.connected) {
        sender.disconnect();
      }
    } catch {
      // A throw here would end this process. The sender then stays in use.
    }
  }, IDLE_RELEASE_MS);
  sender[RELEASE].unref?.();
}

// A detached child posts the events, so this process never waits for the endpoint. The child
// exits by itself once this process is gone and its requests are done.
function startSender() {
  const script = fileURLToPath(importMetaResolve('storybook/internal/telemetry/sender'));
  const child = spawn(process.execPath, [script], {
    env: {
      ...process.env,
      NODE_OPTIONS: withoutPausingOptions(process.env.NODE_OPTIONS),
      BUN_OPTIONS: withoutPausingOptions(process.env.BUN_OPTIONS),
    },
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    windowsHide: true,
  });
  // Without a listener, a spawn that fails later would crash this process. Node still calls such
  // a child connected, so it is forgotten here and the next event starts another.
  child.on('error', () => {
    if (globalThis.SB_TELEMETRY_SENDER_V2 === child) {
      globalThis.SB_TELEMETRY_SENDER_V2 = undefined;
    }
  });
  // Neither the child nor its channel may keep this process from exiting. Bun has no channel.unref.
  child.unref();
  child.channel?.unref?.();
  return child;
}

// Removes the options that make a process wait for a debugger or never exit, which the child
// would inherit. An option can be quoted, in whole ("--inspect-brk") or in part
// (--require "/a path/preload.js"). Options that only take effect with those, such as
// --inspect-port, stay: their value can be a separate word.
function withoutPausingOptions(options: string | undefined) {
  return options?.replace(/(?:"(?:\\.|[^"])*"|'[^']*'|[^\s"'])+/g, (option) =>
    /^--(inspect([-_](brk|wait))?|watch|hot)(=|$)/.test(option.replace(/["']/g, '')) ? '' : option
  );
}
