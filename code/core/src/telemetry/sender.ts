import { parse } from 'pathe';

import type { EventCompletion, SenderMessage } from './complete-event.ts';
import { postEvent } from './post-event.ts';
import { reportMetadataError } from './report-metadata-error.ts';
import type { TelemetryEvent } from './types.ts';

// Windows cannot delete the directory a process is in, and this process outlives the command.
// Elsewhere it stays where it is, so a relative path in the environment still resolves, such as
// the one in NODE_EXTRA_CA_CERTS.
if (process.platform === 'win32') {
  process.chdir(parse(process.execPath).root);
}

// One event at a time, in the order they came: completing one moves this process into the
// command's directory.
let previous = Promise.resolve();

process.on('message', ({ event, completion }: SenderMessage) => {
  previous = previous.then(async () => {
    if (completion) {
      await complete(event, completion);
    }
    postEvent(event).catch(() => {});
  });
});

// The lookups resolve against the command's working directory, so this process is there only while
// it does them.
async function complete(event: TelemetryEvent, completion: EventCompletion) {
  const home = currentDirectory();
  try {
    process.chdir(completion.cwd);
    // Loaded only for an event to complete, and in the command's directory, which the modules read
    // as they load.
    const { completeEvent } = await import('./complete-event.ts');
    await completeEvent(event, completion);
  } catch (error) {
    // As the command reported metadata it could not collect, for example from a deleted project
    reportMetadataError(event.payload, error, completion.enableCrashReports);
  } finally {
    // A directory that is gone keeps this process where it is, which the next event moves anyway
    try {
      process.chdir(home);
    } catch {}
  }
}

// When this process's own directory is gone, it moves to the root of the drive, as the error report
// above needs a working directory
function currentDirectory() {
  try {
    return process.cwd();
  } catch {
    const root = parse(process.execPath).root;
    process.chdir(root);
    return root;
  }
}
