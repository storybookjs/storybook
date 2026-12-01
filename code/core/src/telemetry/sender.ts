import { postEvent } from './post-event.ts';
import type { EventCompletion, SenderMessage, TelemetryEvent } from './types.ts';

// One event at a time, in the order they came: completing one moves this process into the
// command's directory.
let previous = Promise.resolve();

process.on('message', ({ event, completion }: SenderMessage) => {
  previous = previous.then(async () => {
    if (completion) {
      await complete(event, completion).catch(() => {});
    }
    postEvent(event).catch(() => {});
  });
});

// The lookups resolve against the command's working directory, so this process is there only while
// it does them.
async function complete(event: TelemetryEvent, completion: EventCompletion) {
  // Throws when this process's directory is gone, as when it is the project and was deleted
  const home = process.cwd();
  try {
    process.chdir(completion.cwd);
    // Loaded only for an event to complete, and in the command's directory, which the modules read
    // as they load.
    const { completeEvent } = await import('./complete-event.ts');
    await completeEvent(event, completion);
  } finally {
    process.chdir(home);
  }
}
