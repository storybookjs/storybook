const PAUSING_OPTION =
  /^--(?:inspect(?:[-_](?:brk|wait))?|debug(?:[-_](?:brk|wait))?|watch|hot)(?:=|$)/;

/**
 * Removes Node/Bun CLI options that make a spawned child process pause for a debugger or stay alive
 * in watch mode (e.g. `--inspect-brk`, `--watch`, `--hot`).
 *
 * Options can be quoted in whole (`"--inspect-brk"`) or in part (`--require "/a path/preload.js"`).
 * Options that only take effect alongside those, such as `--inspect-port`, stay because their value
 * can be a separate token.
 */
export function withoutPausingOptions(options: string | undefined): string | undefined {
  return options?.replace(/(?:"(?:\\.|[^"])*"|'[^']*'|[^\s"'])+/g, (option) =>
    PAUSING_OPTION.test(option.replace(/["']/g, '')) ? '' : option
  );
}

const EVAL_FLAG = /^(?:-e|--eval|-p|--print)$/;
const EVAL_FLAG_EQ = /^--(?:eval|print)=/;

/** Strips pausing/debugger/eval flags from `process.execArgv` before passing them to `fork()`. */
export function sanitizeForkExecArgv(execArgv: readonly string[]): string[] {
  const sanitized: string[] = [];
  for (let i = 0; i < execArgv.length; i++) {
    const arg = execArgv[i];
    if (PAUSING_OPTION.test(arg) || EVAL_FLAG_EQ.test(arg)) {
      continue;
    }
    if (EVAL_FLAG.test(arg)) {
      i += 1;
      continue;
    }
    sanitized.push(arg);
  }
  return sanitized;
}
