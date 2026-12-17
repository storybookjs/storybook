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
    /^--(inspect([-_](brk|wait))?|debug([-_](brk|wait))?|watch|hot)(=|$)/.test(
      option.replace(/["']/g, '')
    )
      ? ''
      : option
  );
}

const PAUSING_EXEC_ARGV_FLAG =
  /^--(?:inspect(?:[-_](?:brk|port|wait))?|debug(?:[-_](?:brk|port|wait))?|watch|hot)(?:=|$)/;
const EVAL_FLAG = /^(?:-e|--eval|-p|--print)$/;
const EVAL_FLAG_EQ = /^--(?:eval|print)=/;

/** Strips pausing/debugger/eval flags from `process.execArgv` before passing them to `fork()`. */
export function sanitizeForkExecArgv(execArgv: readonly string[]): string[] {
  const sanitized: string[] = [];
  for (let i = 0; i < execArgv.length; i++) {
    const arg = execArgv[i];
    if (PAUSING_EXEC_ARGV_FLAG.test(arg) || EVAL_FLAG_EQ.test(arg)) {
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
