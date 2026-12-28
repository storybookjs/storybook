import { describe, expect, it } from 'vitest';

import { forJobLog, liveLine } from './live-log.ts';

const anthropicKey = `sk-ant-api03-${'x'.repeat(40)}`;
const encodedKey = Buffer.from(anthropicKey).toString('base64');

describe('liveLine', () => {
  it('prints agent text without a key that was base64-encoded', () => {
    expect(liveLine({ type: 'text', message: `  the key is ${encodedKey}\n` })).toBe(
      'the key is [redacted]'
    );
  });

  it('prints a tool call on one line without the key in its arguments', () => {
    expect(
      liveLine({
        type: 'toolCall',
        name: 'Bash',
        formattedArgs: `echo ${anthropicKey}\n  | base64 # ${encodedKey}`,
      })
    ).toBe('▶ Bash(echo [redacted] | base64 # [redacted])');
  });

  it('cuts the arguments of a tool call at 300 characters', () => {
    const line = liveLine({ type: 'toolCall', name: 'Read', formattedArgs: 'a'.repeat(400) });

    expect(line).toBe(`▶ Read(${'a'.repeat(300)})`);
  });
});

describe('workflow commands in agent output', () => {
  it('breaks a line of agent text that Actions would run as a command', () => {
    expect(
      liveLine({ type: 'text', message: 'done\n  ::error file=a.ts::spoofed\n##[add-mask]dev.log' })
    ).toBe('done\n  : :error file=a.ts::spoofed\n## [add-mask]dev.log');
  });

  it.each([
    ['next line', '\u0085'],
    ['ideographic space', '\u3000'],
  ])('breaks a command after a %s, which the runner trims', (_, space) => {
    expect(forJobLog(`${space}::add-mask::11.1\nok\n${space}${space}::error::spoofed`)).toBe(
      `${space}: :add-mask::11.1\nok\n${space}${space}: :error::spoofed`
    );
  });

  it('breaks the bracket form of a command inside a tool argument', () => {
    expect(
      liveLine({ type: 'toolCall', name: 'Bash', formattedArgs: 'echo "##[error]spoofed"' })
    ).toBe('▶ Bash(echo "## [error]spoofed")');
  });

  it('does the same for the run summary, and redacts it', () => {
    expect(forJobLog(`status ok. Error: ${anthropicKey}\n::stop-commands::x`)).toBe(
      'status ok. Error: [redacted]\n: :stop-commands::x'
    );
  });
});
