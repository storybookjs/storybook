import type { Meta, StoryObj } from '@storybook/vue3-vite';
import {
  ArrowUpRightIcon,
  BrainIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleIcon,
  FilePenIcon,
  FilePlusIcon,
  FileTextIcon,
  FolderSearchIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  GlobeIcon,
  LoaderCircleIcon,
  SearchIcon,
  TerminalIcon,
} from '@lucide/vue';
import { createReusableTemplate, promiseTimeout, tryOnScopeDispose, useToggle } from '@vueuse/core';
import { computed, ref } from 'vue';
import { Badge } from '@/components/ui/badge';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import { CodeBlock, CodeBlockContent, CodeBlockLine } from '@/components/ui/code-block';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Message, MessageContent } from '@/components/ui/message';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace';

/**
 * The building block for reasoning, tool calls, sources and more.
 *
 * `Trace` is a list of lines. Each line has an icon, a title, and an optional description and status. A line can expand to show more detail, link to a page, or open a dialog or sheet.
 *
 * Every line has the same shape, so reasoning, tool calls, sources and plans built from `Trace` look and behave the same.
 *
 * Use `Trace` for the steps an agent takes, like calling a tool, running a subagent or editing a file. Use [Message](/docs/components/message) for its reply, and [Marker](/docs/components/marker) for notes and dividers between turns.
 */
const meta = {
  title: 'Components/Trace',
  component: Trace,
} satisfies Meta<typeof Trace>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => {
    const [DefineThinkingLine, ThinkingLine] = createReusableTemplate<{ running: boolean }>();

    return {
      components: {
        DefineThinkingLine,
        ThinkingLine,
        ArrowUpRightIcon,
        CircleAlertIcon,
        CircleCheckIcon,
        GlobeIcon,
        LoaderCircleIcon,
        Bubble,
        BubbleContent,
        Button,
        CodeBlock,
        CodeBlockContent,
        Message,
        MessageContent,
        Trace,
        TraceCollapsible,
        TraceCollapsibleContent,
        TraceCollapsibleTrigger,
        TraceIcon,
        TraceLine,
        TraceTitle,
      },
      setup() {
        interface TextPart {
          type: 'text';
          text: string;
        }

        interface ReasoningPart {
          type: 'reasoning';
          text: string;
          state: 'streaming' | 'done';
        }

        interface ToolPart {
          type: 'tool-runCommand';
          toolCallId: string;
          input: { command: string };
          state: 'input-available' | 'output-available' | 'output-error';
          output?: { stdout: string };
          errorText?: string;
        }

        interface SourcePart {
          type: 'source-url';
          url: string;
          title?: string;
        }

        type Part = TextPart | ReasoningPart | ToolPart | SourcePart;

        interface ChatMessage {
          id: string;
          role: 'user' | 'assistant';
          parts: Part[];
        }

        const question = 'Why does pnpm install fail in CI?';
        const reasoning =
          'CI installs with a frozen lockfile, so the install stops when package.json and pnpm-lock.yaml disagree. I should check what the last commit changed, then reproduce the install.';
        const tools = [
          { command: 'pnpm --version', delayMs: 700, stdout: '10.18.0' },
          {
            command: 'git diff --stat HEAD~1 -- package.json pnpm-lock.yaml',
            delayMs: 900,
            stdout: ' package.json | 2 +-\n 1 file changed, 1 insertion(+), 1 deletion(-)',
          },
          {
            command: 'pnpm install --frozen-lockfile',
            delayMs: 1200,
            error:
              'ERR_PNPM_OUTDATED_LOCKFILE  Cannot install with "frozen-lockfile" because pnpm-lock.yaml is not up to date with package.json',
          },
        ];
        const sources = [
          {
            url: 'https://pnpm.io/cli/install#--frozen-lockfile',
            title: 'pnpm install | pnpm.io',
          },
          {
            url: 'https://pnpm.io/continuous-integration',
            title: 'Continuous Integration | pnpm.io',
          },
        ];
        const answer =
          'The last commit bumped a version in package.json without updating pnpm-lock.yaml, so the frozen install fails. Run pnpm install locally and commit the lockfile.';

        // The finished conversation, shown before the first replay.
        const transcript: ChatMessage[] = [
          { id: 'user-0', role: 'user', parts: [{ type: 'text', text: question }] },
          {
            id: 'assistant-0',
            role: 'assistant',
            parts: [
              { type: 'reasoning', text: reasoning, state: 'done' },
              ...tools.map(
                (tool, index): ToolPart => ({
                  type: 'tool-runCommand',
                  toolCallId: `call-0-${index}`,
                  input: { command: tool.command },
                  ...(tool.error
                    ? { state: 'output-error' as const, errorText: tool.error }
                    : { state: 'output-available' as const, output: { stdout: tool.stdout! } }),
                })
              ),
              ...sources.map((source): SourcePart => ({ type: 'source-url', ...source })),
              { type: 'text', text: answer },
            ],
          },
        ];

        const messages = ref<ChatMessage[]>(transcript);
        const status = ref<'ready' | 'streaming'>('ready');
        const open = ref<Record<string, boolean | undefined>>({});

        const busy = computed(() => status.value === 'streaming');

        // Simulated streaming. Swap for `new Chat()` from `@ai-sdk/vue` in your app.
        let runId = 0;

        // Invalidate the running script on unmount so pending steps bail out.
        tryOnScopeDispose(() => {
          runId++;
        });

        async function stream(
          part: TextPart | ReasoningPart,
          text: string,
          delayMs: number,
          id: number
        ) {
          for (const chunk of text.split(/(?<= )/)) {
            await promiseTimeout(delayMs);
            if (id !== runId) return false;
            part.text += chunk;
          }
          return true;
        }

        async function replay() {
          const id = ++runId;
          open.value = {};
          messages.value = [
            { id: `user-${id}`, role: 'user', parts: [{ type: 'text', text: question }] },
            { id: `assistant-${id}`, role: 'assistant', parts: [] },
          ];
          const message = messages.value.at(-1)!;
          status.value = 'streaming';

          message.parts.push({ type: 'reasoning', text: '', state: 'streaming' });
          const thinking = message.parts.at(-1) as ReasoningPart;
          if (!(await stream(thinking, reasoning, 40, id))) return;
          thinking.state = 'done';

          for (const [index, tool] of tools.entries()) {
            message.parts.push({
              type: 'tool-runCommand',
              toolCallId: `call-${id}-${index}`,
              input: { command: tool.command },
              state: 'input-available',
            });
            const part = message.parts.at(-1) as ToolPart;
            await promiseTimeout(tool.delayMs);
            if (id !== runId) return;
            if (tool.error) {
              part.state = 'output-error';
              part.errorText = tool.error;
            } else {
              part.state = 'output-available';
              part.output = { stdout: tool.stdout! };
            }
          }

          for (const source of sources) message.parts.push({ type: 'source-url', ...source });

          await promiseTimeout(1000);
          if (id !== runId) return;

          message.parts.push({ type: 'text', text: '' });
          if (!(await stream(message.parts.at(-1) as TextPart, answer, 20, id))) return;

          status.value = 'ready';
        }

        function getMessageText(message: ChatMessage) {
          return message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
        }

        function getRows(message: ChatMessage) {
          return message.parts.filter(
            (part): part is ReasoningPart | ToolPart =>
              part.type === 'reasoning' || part.type === 'tool-runCommand'
          );
        }

        function getSources(message: ChatMessage) {
          return message.parts.filter((part): part is SourcePart => part.type === 'source-url');
        }

        function getHostname(url: string) {
          return new URL(url).hostname;
        }

        function isStreaming(message: ChatMessage) {
          return busy.value && message === messages.value.at(-1);
        }

        return {
          messages,
          open,
          busy,
          replay,
          getMessageText,
          getRows,
          getSources,
          getHostname,
          isStreaming,
        };
      },
      template: `
      <DefineThinkingLine v-slot="{ running }">
        <TraceLine :status="running ? 'running' : undefined">
          <TraceIcon>
            <LoaderCircleIcon v-if="running" class="animate-spin" />
            <CircleCheckIcon v-else />
          </TraceIcon>
          <TraceTitle>
            {{ running ? 'Thinking' : 'Thought for 5s' }}
          </TraceTitle>
        </TraceLine>
      </DefineThinkingLine>
      <div class="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
        <template v-for="message in messages" :key="message.id">
          <Message v-if="message.role === 'user'" align="end">
            <MessageContent>
              <Bubble align="end" variant="muted">
                <BubbleContent>{{ getMessageText(message) }}</BubbleContent>
              </Bubble>
            </MessageContent>
          </Message>
          <Message v-else>
            <MessageContent class="gap-4">
              <Trace v-if="getRows(message).length + getSources(message).length > 0">
                <template
                  v-for="(part, index) in getRows(message)"
                  :key="part.type === 'tool-runCommand' ? part.toolCallId : index"
                >
                  <!-- Thinking row -->
                  <template v-if="part.type === 'reasoning'">
                    <ThinkingLine
                      v-if="part.text.length === 0"
                      :running="isStreaming(message) && part.state === 'streaming'"
                    />
                    <TraceCollapsible
                      v-else
                      :open="open[\`\${message.id}-\${index}\`] ?? (isStreaming(message) && part.state === 'streaming')"
                      @update:open="open[\`\${message.id}-\${index}\`] = $event"
                    >
                      <TraceCollapsibleTrigger>
                        <ThinkingLine :running="isStreaming(message) && part.state === 'streaming'" />
                      </TraceCollapsibleTrigger>
                      <TraceCollapsibleContent class="whitespace-pre-wrap">
                        {{ part.text }}
                      </TraceCollapsibleContent>
                    </TraceCollapsible>
                  </template>

                  <!-- Tool row -->
                  <template v-else-if="part.type === 'tool-runCommand'">
                    <TraceCollapsible
                      v-if="part.state === 'output-available' || part.state === 'output-error'"
                      :default-open="index === 2"
                    >
                      <TraceCollapsibleTrigger>
                        <TraceLine :status="part.state === 'output-error' ? 'error' : undefined">
                          <TraceIcon>
                            <CircleAlertIcon v-if="part.state === 'output-error'" />
                            <CircleCheckIcon v-else />
                          </TraceIcon>
                          <TraceTitle>
                            {{ part.state === 'output-error' ? 'Failed to run' : 'Ran' }} {{ part.input.command }}
                          </TraceTitle>
                        </TraceLine>
                      </TraceCollapsibleTrigger>
                      <TraceCollapsibleContent>
                        <CodeBlock v-if="part.state === 'output-error'" size="sm" variant="destructive">
                          <CodeBlockContent wrap class="max-h-64">
                            {{ part.errorText }}
                          </CodeBlockContent>
                        </CodeBlock>
                        <CodeBlock v-else size="sm">
                          <CodeBlockContent wrap class="max-h-64">
                            {{ part.output?.stdout }}
                          </CodeBlockContent>
                        </CodeBlock>
                      </TraceCollapsibleContent>
                    </TraceCollapsible>
                    <TraceLine v-else :status="isStreaming(message) ? 'running' : 'error'">
                      <TraceIcon>
                        <LoaderCircleIcon v-if="isStreaming(message)" class="animate-spin" />
                        <CircleAlertIcon v-else />
                      </TraceIcon>
                      <TraceTitle>
                        {{ isStreaming(message) ? 'Running' : 'Failed to run' }} {{ part.input.command }}
                      </TraceTitle>
                    </TraceLine>
                  </template>
                </template>

                <!-- Sources row -->
                <TraceCollapsible v-if="getSources(message).length > 0">
                  <TraceCollapsibleTrigger>
                    <TraceLine :status="isStreaming(message) && getMessageText(message).length === 0 ? 'running' : undefined">
                      <TraceIcon>
                        <LoaderCircleIcon v-if="isStreaming(message) && getMessageText(message).length === 0" class="animate-spin" />
                        <GlobeIcon v-else />
                      </TraceIcon>
                      <TraceTitle>
                        {{ isStreaming(message) && getMessageText(message).length === 0 ? 'Using' : 'Used' }} {{ getSources(message).length }} sources
                      </TraceTitle>
                    </TraceLine>
                  </TraceCollapsibleTrigger>
                  <TraceCollapsibleContent>
                    <Trace>
                      <a
                        v-for="source in getSources(message)"
                        :key="source.url"
                        :href="source.url"
                        target="_blank"
                        rel="noreferrer"
                      >
                        <TraceLine>
                          <TraceIcon>
                            <GlobeIcon />
                          </TraceIcon>
                          <TraceTitle>
                            {{ source.title ?? getHostname(source.url) }}
                            <span class="sr-only"> (opens in a new tab)</span>
                          </TraceTitle>
                          <TraceIcon>
                            <ArrowUpRightIcon />
                          </TraceIcon>
                        </TraceLine>
                      </a>
                    </Trace>
                  </TraceCollapsibleContent>
                </TraceCollapsible>
              </Trace>
              <p v-if="getMessageText(message)">
                {{ getMessageText(message) }}
              </p>
            </MessageContent>
          </Message>
        </template>
        <Button
          v-if="!busy"
          variant="outline"
          size="sm"
          class="mt-auto self-start"
          @click="replay"
        >
          Replay
        </Button>
      </div>`,
    };
  },
};

/**
 * Use a `TraceLine` on its own for a step with no detail to show. It reads as plain text.
 */
export const TraceLineExample: Story = {
  name: 'Trace Line',
  render: () => ({
    components: { GitBranchIcon, Trace, TraceIcon, TraceLine, TraceTitle },
    template: `
      <Trace class="max-w-sm">
        <TraceLine>
          <TraceIcon>
            <GitBranchIcon />
          </TraceIcon>
          <TraceTitle>Created branch fix/frozen-lockfile</TraceTitle>
        </TraceLine>
      </Trace>`,
  }),
};

/**
 * Set `status` on `TraceLine` when a step is running, has failed or hasn't started yet.
 *
 * | Status      | Use for                                                                       |
 * | ----------- | ----------------------------------------------------------------------------- |
 * | none        | Work that is done: "Ran pnpm install".                                        |
 * | `"error"`   | Work that failed. Say so in the title: "Failed to run pnpm lint".             |
 * | `"running"` | Work in progress. Write the title in the present tense: "Running pnpm build". |
 * | `"pending"` | Work that has not started, such as a plan step: "Run pnpm test".              |
 */
export const Status: Story = {
  render: () => ({
    components: {
      CircleAlertIcon,
      CircleCheckIcon,
      CircleIcon,
      LoaderCircleIcon,
      Trace,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    template: `
      <Trace class="max-w-sm">
        <TraceLine>
          <TraceIcon>
            <CircleCheckIcon />
          </TraceIcon>
          <TraceTitle>Ran pnpm install</TraceTitle>
        </TraceLine>
        <TraceLine status="error">
          <TraceIcon>
            <CircleAlertIcon />
          </TraceIcon>
          <TraceTitle>Failed to run pnpm lint</TraceTitle>
        </TraceLine>
        <TraceLine status="running">
          <TraceIcon>
            <LoaderCircleIcon class="animate-spin" />
          </TraceIcon>
          <TraceTitle>Running pnpm build</TraceTitle>
        </TraceLine>
        <TraceLine status="pending">
          <TraceIcon>
            <CircleIcon />
          </TraceIcon>
          <TraceTitle>Run pnpm test</TraceTitle>
        </TraceLine>
      </Trace>`,
  }),
};

/**
 * Put secondary text such as a diff stat, a duration or a count in a `TraceDescription` after the `TraceTitle`. It does not truncate.
 */
export const Description: Story = {
  render: () => ({
    components: {
      FilePenIcon,
      SearchIcon,
      TerminalIcon,
      Trace,
      TraceDescription,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    template: `
      <Trace class="max-w-sm">
        <TraceLine>
          <TraceIcon>
            <FilePenIcon />
          </TraceIcon>
          <TraceTitle>
            Edited components/settings/NotificationPreferencesForm.vue
          </TraceTitle>
          <TraceDescription class="font-mono">
            +48 −12
          </TraceDescription>
        </TraceLine>
        <TraceLine>
          <TraceIcon>
            <TerminalIcon />
          </TraceIcon>
          <TraceTitle>Ran pnpm test</TraceTitle>
          <TraceDescription>14s</TraceDescription>
        </TraceLine>
        <TraceLine>
          <TraceIcon>
            <SearchIcon />
          </TraceIcon>
          <TraceTitle>Searched for useChat</TraceTitle>
          <TraceDescription>8 results</TraceDescription>
        </TraceLine>
      </Trace>`,
  }),
};

/**
 * Wrap the line in a `TraceCollapsible` to show more detail when it expands. Put the `TraceLine` inside `TraceCollapsibleTrigger` and the detail in `TraceCollapsibleContent`.
 */
export const Collapsible: Story = {
  render: () => ({
    components: {
      TerminalIcon,
      CodeBlock,
      CodeBlockContent,
      TraceCollapsible,
      TraceCollapsibleContent,
      TraceCollapsibleTrigger,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    template: `
      <div class="w-full max-w-sm">
        <TraceCollapsible>
          <TraceCollapsibleTrigger>
            <TraceLine>
              <TraceIcon>
                <TerminalIcon />
              </TraceIcon>
              <TraceTitle>Ran node --version</TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <CodeBlock size="sm">
              <CodeBlockContent wrap class="max-h-64">
                {{ '$ node --version\\nv24.18.0' }}
              </CodeBlockContent>
            </CodeBlock>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </div>`,
  }),
};

/**
 * Rows start closed. Use `default-open` on `TraceCollapsible` to start open, or `v-model:open` to control a row.
 *
 * To open a row while it streams and let the reader's click win, pass `open ?? running`.
 *
 * ```vue showLineNumbers
 * <script setup lang="ts">
 * import { ref } from 'vue'
 *
 * const props = defineProps<{ text: string, running: boolean }>()
 *
 * const open = ref<boolean>()
 * </script>
 *
 * <template>
 *   <TraceCollapsible
 *     :open="open ?? props.running"
 *     @update:open="open = $event"
 *   >
 *     <TraceCollapsibleTrigger>
 *       <TraceLine :status="props.running ? 'running' : undefined">
 *         …
 *       </TraceLine>
 *     </TraceCollapsibleTrigger>
 *     <TraceCollapsibleContent>{{ props.text }}</TraceCollapsibleContent>
 *   </TraceCollapsible>
 * </template>
 * ```
 */
export const OpenState: Story = {
  render: () => ({
    components: {
      TerminalIcon,
      Button,
      CodeBlock,
      CodeBlockContent,
      TraceCollapsible,
      TraceCollapsibleContent,
      TraceCollapsibleTrigger,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    setup() {
      const [open, toggleOpen] = useToggle(false);

      return { open, toggleOpen };
    },
    template: `
      <div class="flex w-full max-w-sm flex-col items-start gap-4">
        <TraceCollapsible default-open>
          <TraceCollapsibleTrigger>
            <TraceLine>
              <TraceIcon>
                <TerminalIcon />
              </TraceIcon>
              <TraceTitle>Ran node --version</TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <CodeBlock size="sm">
              <CodeBlockContent wrap class="max-h-64">
                {{ '$ node --version\\nv24.18.0' }}
              </CodeBlockContent>
            </CodeBlock>
          </TraceCollapsibleContent>
        </TraceCollapsible>
        <TraceCollapsible v-model:open="open">
          <TraceCollapsibleTrigger>
            <TraceLine>
              <TraceIcon>
                <TerminalIcon />
              </TraceIcon>
              <TraceTitle>Ran pnpm --version</TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <CodeBlock size="sm">
              <CodeBlockContent wrap class="max-h-64">
                {{ '$ pnpm --version\\n10.33.4' }}
              </CodeBlockContent>
            </CodeBlock>
          </TraceCollapsibleContent>
        </TraceCollapsible>
        <Button variant="outline" size="sm" @click="toggleOpen()">
          {{ open ? 'Hide' : 'Show' }} the pnpm output
        </Button>
      </div>`,
  }),
};

/**
 * Wrap the `TraceLine` in an anchor. For a new tab, use an arrow-up-right icon and sr-only "(opens in a new tab)".
 *
 * ```vue showLineNumbers
 * <template>
 *   <a href="https://docs.astro.build" target="_blank" rel="noreferrer">
 *     <TraceLine>
 *       <TraceTitle>
 *         Install Astro
 *         <span class="sr-only"> (opens in a new tab)</span>
 *       </TraceTitle>
 *       <TraceIcon>
 *         <ArrowUpRightIcon />
 *       </TraceIcon>
 *     </TraceLine>
 *   </a>
 * </template>
 * ```
 */
export const Link: Story = {
  render: () => ({
    components: {
      ArrowUpRightIcon,
      ChevronRightIcon,
      FileTextIcon,
      GlobeIcon,
      Trace,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    template: `
      <Trace class="max-w-sm">
        <a href="#link">
          <TraceLine>
            <TraceIcon>
              <FileTextIcon />
            </TraceIcon>
            <TraceTitle>Read apps/v4/lib/docs.ts</TraceTitle>
            <TraceIcon>
              <ChevronRightIcon />
            </TraceIcon>
          </TraceLine>
        </a>
        <a
          href="https://docs.astro.build/en/install-and-setup/"
          target="_blank"
          rel="noreferrer"
        >
          <TraceLine>
            <TraceIcon>
              <GlobeIcon />
            </TraceIcon>
            <TraceTitle>
              Install Astro | docs.astro.build
              <span class="sr-only"> (opens in a new tab)</span>
            </TraceTitle>
            <TraceIcon>
              <ArrowUpRightIcon />
            </TraceIcon>
          </TraceLine>
        </a>
      </Trace>`,
  }),
};

/**
 * Wrap the `TraceLine` in the dialog's trigger. The dialog owns its open state, Escape and focus return.
 *
 * ```vue showLineNumbers
 * <template>
 *   <Dialog>
 *     <DialogTrigger as-child>
 *       <button type="button">
 *         <TraceLine>
 *           <TraceTitle>Searched the web for cache keys</TraceTitle>
 *           <TraceIcon>
 *             <ChevronRightIcon />
 *           </TraceIcon>
 *         </TraceLine>
 *       </button>
 *     </DialogTrigger>
 *     <DialogContent>…</DialogContent>
 *   </Dialog>
 * </template>
 * ```
 */
export const DialogExample: Story = {
  name: 'Dialog',
  render: () => ({
    components: {
      ArrowUpRightIcon,
      ChevronRightIcon,
      GlobeIcon,
      Dialog,
      DialogContent,
      DialogDescription,
      DialogHeader,
      DialogTitle,
      DialogTrigger,
      Trace,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    template: `
      <Trace class="max-w-sm">
        <Dialog>
          <DialogTrigger as-child>
            <button type="button">
              <TraceLine>
                <TraceIcon>
                  <GlobeIcon />
                </TraceIcon>
                <TraceTitle>Searched the web for cache keys</TraceTitle>
                <TraceIcon>
                  <ChevronRightIcon />
                </TraceIcon>
              </TraceLine>
            </button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Searched the web for cache keys</DialogTitle>
              <DialogDescription>
                Three results were used in the response.
              </DialogDescription>
            </DialogHeader>
            <Trace>
              <a
                href="https://nextjs.org/docs/app/guides/caching"
                target="_blank"
                rel="noreferrer"
              >
                <TraceLine>
                  <TraceIcon>
                    <GlobeIcon />
                  </TraceIcon>
                  <TraceTitle>
                    Caching build outputs
                    <span class="sr-only"> (opens in a new tab)</span>
                  </TraceTitle>
                  <TraceIcon>
                    <ArrowUpRightIcon />
                  </TraceIcon>
                </TraceLine>
              </a>
              <a
                href="https://nextjs.org/docs/app/api-reference/components/image"
                target="_blank"
                rel="noreferrer"
              >
                <TraceLine>
                  <TraceIcon>
                    <GlobeIcon />
                  </TraceIcon>
                  <TraceTitle>
                    Image optimization reference
                    <span class="sr-only"> (opens in a new tab)</span>
                  </TraceTitle>
                  <TraceIcon>
                    <ArrowUpRightIcon />
                  </TraceIcon>
                </TraceLine>
              </a>
              <a
                href="https://vercel.com/docs/deploy-hooks"
                target="_blank"
                rel="noreferrer"
              >
                <TraceLine>
                  <TraceIcon>
                    <GlobeIcon />
                  </TraceIcon>
                  <TraceTitle>
                    Deploy hooks and cache keys
                    <span class="sr-only"> (opens in a new tab)</span>
                  </TraceTitle>
                  <TraceIcon>
                    <ArrowUpRightIcon />
                  </TraceIcon>
                </TraceLine>
              </a>
            </Trace>
          </DialogContent>
        </Dialog>
      </Trace>`,
  }),
};

/**
 * The same shape as the dialog. Drawer and Popover work the same way.
 */
export const SheetExample: Story = {
  name: 'Sheet',
  render: () => ({
    components: {
      ChevronRightIcon,
      FolderSearchIcon,
      Sheet,
      SheetContent,
      SheetDescription,
      SheetHeader,
      SheetTitle,
      SheetTrigger,
      Trace,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    template: `
      <Trace class="max-w-sm">
        <Sheet>
          <SheetTrigger as-child>
            <button type="button">
              <TraceLine>
                <TraceIcon>
                  <FolderSearchIcon />
                </TraceIcon>
                <TraceTitle>Explored 4 files</TraceTitle>
                <TraceIcon>
                  <ChevronRightIcon />
                </TraceIcon>
              </TraceLine>
            </button>
          </SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Explored 4 files</SheetTitle>
              <SheetDescription>
                Files read while preparing the response.
              </SheetDescription>
            </SheetHeader>
            <ul class="flex flex-col gap-2 px-6 font-mono text-xs">
              <li>apps/v4/lib/docs.ts</li>
              <li>apps/v4/lib/components.ts</li>
              <li>apps/v4/nuxt.config.ts</li>
              <li>apps/v4/package.json</li>
            </ul>
          </SheetContent>
        </Sheet>
      </Trace>`,
  }),
};

/**
 * Put rows that sit next to each other in a `Trace`. It also styles any trigger or link that wraps a `TraceLine`.
 */
export const Group: Story = {
  render: () => ({
    components: { FileTextIcon, SearchIcon, TerminalIcon, Trace, TraceIcon, TraceLine, TraceTitle },
    template: `
      <Trace class="max-w-sm">
        <TraceLine>
          <TraceIcon>
            <SearchIcon />
          </TraceIcon>
          <TraceTitle>Searched for minimumReleaseAge</TraceTitle>
        </TraceLine>
        <TraceLine>
          <TraceIcon>
            <FileTextIcon />
          </TraceIcon>
          <TraceTitle>Read pnpm-workspace.yaml</TraceTitle>
        </TraceLine>
        <TraceLine>
          <TraceIcon>
            <TerminalIcon />
          </TraceIcon>
          <TraceTitle>Ran pnpm install</TraceTitle>
        </TraceLine>
      </Trace>`,
  }),
};

/**
 * A collapsible row whose detail is a `Trace` of link rows.
 *
 * See [Sources](/docs/ai-elements/sources) for more examples.
 */
export const Sources: Story = {
  render: () => ({
    components: {
      ArrowUpRightIcon,
      GlobeIcon,
      Trace,
      TraceCollapsible,
      TraceCollapsibleContent,
      TraceCollapsibleTrigger,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    template: `
      <div class="w-full max-w-sm">
        <TraceCollapsible default-open>
          <TraceCollapsibleTrigger>
            <TraceLine>
              <TraceIcon>
                <GlobeIcon />
              </TraceIcon>
              <TraceTitle>Used 3 sources</TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <Trace>
              <a
                href="https://docs.astro.build/en/install-and-setup/"
                target="_blank"
                rel="noreferrer"
              >
                <TraceLine>
                  <TraceIcon>
                    <GlobeIcon />
                  </TraceIcon>
                  <TraceTitle>
                    Install Astro | docs.astro.build
                    <span class="sr-only"> (opens in a new tab)</span>
                  </TraceTitle>
                  <TraceIcon>
                    <ArrowUpRightIcon />
                  </TraceIcon>
                </TraceLine>
              </a>
              <a
                href="https://www.npmjs.com/package/create-astro"
                target="_blank"
                rel="noreferrer"
              >
                <TraceLine>
                  <TraceIcon>
                    <GlobeIcon />
                  </TraceIcon>
                  <TraceTitle>
                    create-astro | npmjs.com
                    <span class="sr-only"> (opens in a new tab)</span>
                  </TraceTitle>
                  <TraceIcon>
                    <ArrowUpRightIcon />
                  </TraceIcon>
                </TraceLine>
              </a>
              <a
                href="https://pnpm.io/settings#minimumreleaseage"
                target="_blank"
                rel="noreferrer"
              >
                <TraceLine>
                  <TraceIcon>
                    <GlobeIcon />
                  </TraceIcon>
                  <TraceTitle>
                    Settings: minimumReleaseAge | pnpm.io
                    <span class="sr-only"> (opens in a new tab)</span>
                  </TraceTitle>
                  <TraceIcon>
                    <ArrowUpRightIcon />
                  </TraceIcon>
                </TraceLine>
              </a>
            </Trace>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </div>`,
  }),
};

/**
 * A chain of thought is a collapsible row with step rows inside. Set the parent's status and title from its children.
 *
 * See [Chain of Thought](/docs/ai-elements/chain-of-thought) and [Task](/docs/ai-elements/task) for more examples.
 */
export const ChainOfThought: Story = {
  name: 'Chain of Thought',
  render: () => ({
    components: {
      ChevronRightIcon,
      FileTextIcon,
      SearchIcon,
      Badge,
      CodeBlock,
      CodeBlockContent,
      Trace,
      TraceCollapsible,
      TraceCollapsibleContent,
      TraceCollapsibleTrigger,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    template: `
      <div class="w-full max-w-sm">
        <TraceCollapsible default-open :unmount-on-hide="false">
          <TraceCollapsibleTrigger>
            <TraceLine status="running">
              <TraceTitle>Looking into the slow deploy</TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <Trace>
              <TraceCollapsible>
                <TraceCollapsibleTrigger>
                  <TraceLine>
                    <TraceIcon>
                      <SearchIcon />
                    </TraceIcon>
                    <TraceTitle>Searched for the checkout build log</TraceTitle>
                  </TraceLine>
                </TraceCollapsibleTrigger>
                <TraceCollapsibleContent class="flex flex-wrap gap-1.5">
                  <Badge variant="secondary">
                    vercel.com
                  </Badge>
                  <Badge variant="secondary">
                    github.com
                  </Badge>
                </TraceCollapsibleContent>
              </TraceCollapsible>
              <a href="#steps">
                <TraceLine>
                  <TraceIcon>
                    <FileTextIcon />
                  </TraceIcon>
                  <TraceTitle>Read the last twelve deploys</TraceTitle>
                  <TraceIcon>
                    <ChevronRightIcon />
                  </TraceIcon>
                </TraceLine>
              </a>
              <TraceCollapsible>
                <TraceCollapsibleTrigger>
                  <TraceLine status="running">
                    <TraceIcon>
                      <SearchIcon />
                    </TraceIcon>
                    <TraceTitle>Searching for the cache key</TraceTitle>
                  </TraceLine>
                </TraceCollapsibleTrigger>
                <TraceCollapsibleContent>
                  <CodeBlock size="sm">
                    <CodeBlockContent wrap class="max-h-64">
                      cache key image optimization
                    </CodeBlockContent>
                  </CodeBlock>
                </TraceCollapsibleContent>
              </TraceCollapsible>
            </Trace>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </div>`,
  }),
};

/**
 * A commit is a collapsible row with a line for each changed file. Say what changed in the title, Added, Edited or Deleted, and put the line counts in the description. Each file opens its diff in a [Sheet](#sheet).
 */
export const Commit: Story = {
  render: () => ({
    components: {
      ChevronRightIcon,
      FilePenIcon,
      FilePlusIcon,
      GitCommitHorizontalIcon,
      CodeBlock,
      CodeBlockContent,
      CodeBlockLine,
      Sheet,
      SheetContent,
      SheetDescription,
      SheetHeader,
      SheetTitle,
      SheetTrigger,
      Trace,
      TraceCollapsible,
      TraceCollapsibleContent,
      TraceCollapsibleTrigger,
      TraceDescription,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    setup() {
      const files = [
        {
          path: 'pages/login.vue',
          added: false,
          additions: 2,
          deletions: 2,
          diff: `@@ -1,6 +1,6 @@
 <script setup lang="ts">
 const route = useRoute()
 const next = route.query.next as string | undefined
-const redirectTo =
-  next && next.startsWith('/') ? next : '/'
+const redirectTo = safeRedirect(next)
+
 <\/script>`,
        },
        {
          path: 'utils/redirect.ts',
          added: true,
          additions: 7,
          deletions: 0,
          diff: `@@ -0,0 +1,7 @@
+export function safeRedirect(next: string | undefined) {
+  if (!next || !next.startsWith('/') || next.startsWith('//')) {
+    return '/'
+  }
+
+  return next
+}`,
        },
      ];

      function diffLines(diff: string) {
        return diff.split('\n').map((line) => {
          if (line.startsWith('@@')) return { hunk: true, variant: 'default' as const, text: line };

          return {
            hunk: false,
            variant: line.startsWith('+')
              ? ('added' as const)
              : line.startsWith('-')
                ? ('removed' as const)
                : ('default' as const),
            text: line.slice(1),
          };
        });
      }

      return { files, diffLines };
    },
    template: `
      <Trace class="max-w-sm">
        <TraceCollapsible default-open>
          <TraceCollapsibleTrigger>
            <TraceLine>
              <TraceIcon>
                <GitCommitHorizontalIcon />
              </TraceIcon>
              <TraceTitle>Committed a1b2c3: Fix the login redirect</TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <Trace>
              <Sheet v-for="file in files" :key="file.path">
                <SheetTrigger as-child>
                  <button type="button">
                    <TraceLine>
                      <TraceIcon>
                        <FilePlusIcon v-if="file.added" />
                        <FilePenIcon v-else />
                      </TraceIcon>
                      <TraceTitle>
                        {{ file.added ? 'Added' : 'Edited' }} {{ file.path }}
                      </TraceTitle>
                      <TraceDescription class="font-mono">
                        +{{ file.additions }} −{{ file.deletions }}
                      </TraceDescription>
                      <TraceIcon>
                        <ChevronRightIcon />
                      </TraceIcon>
                    </TraceLine>
                  </button>
                </SheetTrigger>
                <SheetContent>
                  <SheetHeader>
                    <SheetTitle class="font-mono">
                      {{ file.path }}
                    </SheetTitle>
                    <SheetDescription>
                      {{ file.additions }} additions, {{ file.deletions }} deletions
                    </SheetDescription>
                  </SheetHeader>
                  <CodeBlock class="mx-6 mb-6 w-auto">
                    <CodeBlockContent>
                      <CodeBlockLine
                        v-for="(line, index) in diffLines(file.diff)"
                        :key="index"
                        :variant="line.variant"
                        :class="line.hunk ? 'text-muted-foreground' : undefined"
                      >
                        {{ line.text }}
                      </CodeBlockLine>
                    </CodeBlockContent>
                  </CodeBlock>
                </SheetContent>
              </Sheet>
            </Trace>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>`,
  }),
};

/**
 * Three levels: the turn, a summary, and the rows. Text between steps sits between two `Trace` lists.
 */
export const WholeTurn: Story = {
  render: () => ({
    components: {
      BrainIcon,
      ChevronRightIcon,
      FileTextIcon,
      TerminalIcon,
      CodeBlock,
      CodeBlockContent,
      Trace,
      TraceCollapsible,
      TraceCollapsibleContent,
      TraceCollapsibleTrigger,
      TraceDescription,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    template: `
      <div class="w-full max-w-sm">
        <TraceCollapsible default-open :unmount-on-hide="false">
          <TraceCollapsibleTrigger>
            <TraceLine status="error">
              <TraceTitle>Worked for 2m 4s, 1 command failed</TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent class="flex flex-col gap-2">
            <Trace>
              <TraceCollapsible>
                <TraceCollapsibleTrigger>
                  <TraceLine>
                    <TraceIcon>
                      <BrainIcon />
                    </TraceIcon>
                    <TraceTitle>Thought</TraceTitle>
                    <TraceDescription>12s</TraceDescription>
                  </TraceLine>
                </TraceCollapsibleTrigger>
                <TraceCollapsibleContent class="whitespace-pre-wrap">
                  I should check which package managers are installed before I
                  scaffold anything.
                </TraceCollapsibleContent>
              </TraceCollapsible>
              <TraceCollapsible default-open :unmount-on-hide="false">
                <TraceCollapsibleTrigger>
                  <TraceLine status="error">
                    <TraceIcon>
                      <TerminalIcon />
                    </TraceIcon>
                    <TraceTitle>Ran 2 commands, 1 failed</TraceTitle>
                  </TraceLine>
                </TraceCollapsibleTrigger>
                <TraceCollapsibleContent>
                  <Trace>
                    <TraceLine>
                      <TraceIcon>
                        <TerminalIcon />
                      </TraceIcon>
                      <TraceTitle>Ran node --version</TraceTitle>
                    </TraceLine>
                    <TraceCollapsible>
                      <TraceCollapsibleTrigger>
                        <TraceLine status="error">
                          <TraceIcon>
                            <TerminalIcon />
                          </TraceIcon>
                          <TraceTitle>Failed to run pnpm --version</TraceTitle>
                        </TraceLine>
                      </TraceCollapsibleTrigger>
                      <TraceCollapsibleContent>
                        <CodeBlock size="sm" variant="destructive">
                          <CodeBlockContent wrap class="max-h-64">
                            command not found: pnpm
                          </CodeBlockContent>
                        </CodeBlock>
                      </TraceCollapsibleContent>
                    </TraceCollapsible>
                  </Trace>
                </TraceCollapsibleContent>
              </TraceCollapsible>
            </Trace>
            <p>Node is installed and pnpm is not. Reading the docs config.</p>
            <Trace>
              <a href="#turn">
                <TraceLine>
                  <TraceIcon>
                    <FileTextIcon />
                  </TraceIcon>
                  <TraceTitle>Read apps/v4/lib/docs.ts</TraceTitle>
                  <TraceIcon>
                    <ChevronRightIcon />
                  </TraceIcon>
                </TraceLine>
              </a>
            </Trace>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </div>`,
  }),
};

/**
 * Render a `reasoning` part from the AI SDK. The row is a `TraceLine` until the first text arrives. See [Open State](#open-state).
 *
 * See [Reasoning](/docs/ai-elements/reasoning) for more examples.
 */
export const Reasoning: Story = {
  render: () => {
    const [DefineThinkingLine, ThinkingLine] = createReusableTemplate<{ running: boolean }>();

    return {
      components: {
        DefineThinkingLine,
        ThinkingLine,
        BrainIcon,
        Bubble,
        BubbleContent,
        Button,
        Message,
        MessageContent,
        Trace,
        TraceCollapsible,
        TraceCollapsibleContent,
        TraceCollapsibleTrigger,
        TraceIcon,
        TraceLine,
        TraceTitle,
      },
      setup() {
        interface Part {
          type: 'reasoning' | 'text';
          text: string;
          state: 'streaming' | 'done';
        }

        interface ChatMessage {
          id: string;
          role: 'user' | 'assistant';
          parts: Part[];
        }

        const question = 'Why is the checkout deploy so slow?';
        const reasoning =
          'The build log shows install and compile finish in under a minute. Image optimization takes almost four, and it reruns on every deploy because the cache key includes the commit hash.';
        const answer =
          'Image optimization is the bottleneck. Key its cache on the lockfile and the image directory instead of the commit hash.';

        const messages = ref<ChatMessage[]>([]);
        const status = ref<'ready' | 'streaming'>('ready');
        const open = ref<Record<string, boolean | undefined>>({});

        const busy = computed(() => status.value === 'streaming');
        const nextMessage = computed(() => (messages.value.length === 0 ? question : undefined));

        // Simulated streaming. Swap for `new Chat()` from `@ai-sdk/vue` in your app.
        let runId = 0;

        // Invalidate the running script on unmount so pending steps bail out.
        tryOnScopeDispose(() => {
          runId++;
        });

        async function stream(part: Part, text: string, delayMs: number, id: number) {
          for (const chunk of text.split(/(?<= )/)) {
            await promiseTimeout(delayMs);
            if (id !== runId) return false;
            part.text += chunk;
          }
          part.state = 'done';
          return true;
        }

        async function sendMessage(text: string) {
          const id = ++runId;
          messages.value.push({
            id: `user-${id}`,
            role: 'user',
            parts: [{ type: 'text', text, state: 'done' }],
          });
          messages.value.push({ id: `assistant-${id}`, role: 'assistant', parts: [] });
          const message = messages.value.at(-1)!;
          status.value = 'streaming';

          message.parts.push({ type: 'reasoning', text: '', state: 'streaming' });
          if (!(await stream(message.parts.at(-1)!, reasoning, 60, id))) return;
          await promiseTimeout(400);
          if (id !== runId) return;
          message.parts.push({ type: 'text', text: '', state: 'streaming' });
          if (!(await stream(message.parts.at(-1)!, answer, 20, id))) return;

          status.value = 'ready';
        }

        function reset() {
          runId++;
          messages.value = [];
          open.value = {};
          status.value = 'ready';
        }

        function getMessageText(message: ChatMessage) {
          return message.parts
            .filter((part) => part.type === 'text')
            .map((part) => part.text)
            .join('');
        }

        function groupParts(parts: Part[]) {
          const runs: { trace: boolean; parts: Part[] }[] = [];

          for (const part of parts) {
            const trace = part.type === 'reasoning';

            if (!trace && part.type !== 'text') continue;

            const last = runs.at(-1);

            if (last?.trace === trace) last.parts.push(part);
            else runs.push({ trace, parts: [part] });
          }

          return runs;
        }

        function isLive(message: ChatMessage) {
          return status.value === 'streaming' && message === messages.value.at(-1);
        }

        return {
          messages,
          open,
          busy,
          nextMessage,
          sendMessage,
          reset,
          getMessageText,
          groupParts,
          isLive,
        };
      },
      template: `
      <DefineThinkingLine v-slot="{ running }">
        <TraceLine :status="running ? 'running' : undefined">
          <TraceIcon>
            <BrainIcon />
          </TraceIcon>
          <TraceTitle>
            {{ running ? 'Thinking' : 'Thought' }}
          </TraceTitle>
        </TraceLine>
      </DefineThinkingLine>
      <div class="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
        <template v-for="message in messages" :key="message.id">
          <Message v-if="message.role === 'user'" align="end">
            <MessageContent>
              <Bubble align="end" variant="muted">
                <BubbleContent>{{ getMessageText(message) }}</BubbleContent>
              </Bubble>
            </MessageContent>
          </Message>
          <Message v-else>
            <MessageContent class="gap-4">
              <template v-for="(run, runIndex) in groupParts(message.parts)" :key="runIndex">
                <Trace v-if="run.trace">
                  <template v-for="(part, index) in run.parts" :key="index">
                    <template v-if="part.type === 'reasoning'">
                      <ThinkingLine
                        v-if="part.text.length === 0"
                        :running="isLive(message) && part.state === 'streaming'"
                      />
                      <TraceCollapsible
                        v-else
                        :open="open[\`\${message.id}-\${runIndex}-\${index}\`] ?? (isLive(message) && part.state === 'streaming')"
                        @update:open="open[\`\${message.id}-\${runIndex}-\${index}\`] = $event"
                      >
                        <TraceCollapsibleTrigger>
                          <ThinkingLine :running="isLive(message) && part.state === 'streaming'" />
                        </TraceCollapsibleTrigger>
                        <TraceCollapsibleContent class="whitespace-pre-wrap">
                          {{ part.text }}
                        </TraceCollapsibleContent>
                      </TraceCollapsible>
                    </template>
                  </template>
                </Trace>
                <template v-else>
                  <p v-for="(part, index) in run.parts" :key="\`\${runIndex}-\${index}\`">
                    {{ part.text }}
                  </p>
                </template>
              </template>
            </MessageContent>
          </Message>
        </template>
        <Button
          v-if="!busy"
          variant="outline"
          size="sm"
          class="mt-auto self-start"
          @click="nextMessage ? sendMessage(nextMessage) : reset()"
        >
          {{ nextMessage ? 'Send message' : 'Reset' }}
        </Button>
      </div>`,
    };
  },
};

/**
 * Render tool parts from the AI SDK. Map the tool part as in [Tool](/docs/ai-elements/tool#states).
 *
 * See [Tool](/docs/ai-elements/tool) for more examples.
 */
export const Tool: Story = {
  render: () => ({
    components: {
      TerminalIcon,
      Bubble,
      BubbleContent,
      Button,
      CodeBlock,
      CodeBlockContent,
      Message,
      MessageContent,
      Trace,
      TraceCollapsible,
      TraceCollapsibleContent,
      TraceCollapsibleTrigger,
      TraceIcon,
      TraceLine,
      TraceTitle,
    },
    setup() {
      interface TextPart {
        type: 'text';
        text: string;
      }

      interface ToolPart {
        type: 'dynamic-tool';
        toolCallId: string;
        input: { command: string };
        state: 'input-available' | 'output-available' | 'output-error' | 'output-denied';
        output?: { stdout: string };
        errorText?: string;
      }

      type Part = TextPart | ToolPart;

      interface ChatMessage {
        id: string;
        role: 'user' | 'assistant';
        parts: Part[];
      }

      const question = 'Which package managers are installed?';
      const tools = [
        { command: 'node --version', stdout: 'v24.18.0' },
        { command: 'npm --version', stdout: '11.6.2' },
        { command: 'pnpm --version', error: 'command not found: pnpm' },
      ];
      const answer = 'Node 24 and npm 11 are installed. pnpm is not.';

      const messages = ref<ChatMessage[]>([]);
      const status = ref<'ready' | 'streaming'>('ready');

      const busy = computed(() => status.value === 'streaming');
      const nextMessage = computed(() => (messages.value.length === 0 ? question : undefined));

      // Simulated streaming. Swap for `new Chat()` from `@ai-sdk/vue` in your app.
      let runId = 0;

      // Invalidate the running script on unmount so pending steps bail out.
      tryOnScopeDispose(() => {
        runId++;
      });

      async function sendMessage(text: string) {
        const id = ++runId;
        messages.value.push({
          id: `user-${id}`,
          role: 'user',
          parts: [{ type: 'text', text }],
        });
        messages.value.push({ id: `assistant-${id}`, role: 'assistant', parts: [] });
        const message = messages.value.at(-1)!;
        status.value = 'streaming';

        for (const [index, tool] of tools.entries()) {
          message.parts.push({
            type: 'dynamic-tool',
            toolCallId: `call-${id}-${index}`,
            input: { command: tool.command },
            state: 'input-available',
          });
          const part = message.parts.at(-1) as ToolPart;
          await promiseTimeout(900);
          if (id !== runId) return;
          if (tool.error) {
            part.state = 'output-error';
            part.errorText = tool.error;
          } else {
            part.state = 'output-available';
            part.output = { stdout: tool.stdout! };
          }
        }

        message.parts.push({ type: 'text', text: '' });
        const part = message.parts.at(-1) as TextPart;
        for (const chunk of answer.split(/(?<= )/)) {
          await promiseTimeout(20);
          if (id !== runId) return;
          part.text += chunk;
        }

        status.value = 'ready';
      }

      function reset() {
        runId++;
        messages.value = [];
        status.value = 'ready';
      }

      function getMessageText(message: ChatMessage) {
        return message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
      }

      function groupParts(parts: Part[]) {
        const runs: { trace: boolean; parts: Part[] }[] = [];

        for (const part of parts) {
          const trace = part.type === 'dynamic-tool';

          if (!trace && part.type !== 'text') continue;

          const last = runs.at(-1);

          if (last?.trace === trace) last.parts.push(part);
          else runs.push({ trace, parts: [part] });
        }

        return runs;
      }

      function isLive(message: ChatMessage) {
        return status.value === 'streaming' && message === messages.value.at(-1);
      }

      return {
        messages,
        busy,
        nextMessage,
        sendMessage,
        reset,
        getMessageText,
        groupParts,
        isLive,
      };
    },
    template: `
      <div class="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
        <template v-for="message in messages" :key="message.id">
          <Message v-if="message.role === 'user'" align="end">
            <MessageContent>
              <Bubble align="end" variant="muted">
                <BubbleContent>{{ getMessageText(message) }}</BubbleContent>
              </Bubble>
            </MessageContent>
          </Message>
          <Message v-else>
            <MessageContent class="gap-4">
              <template v-for="(run, runIndex) in groupParts(message.parts)" :key="runIndex">
                <Trace v-if="run.trace">
                  <template v-for="(part, index) in run.parts" :key="part.type === 'dynamic-tool' ? part.toolCallId : index">
                    <template v-if="part.type === 'dynamic-tool'">
                      <TraceCollapsible
                        v-if="part.state === 'output-available' || part.state === 'output-error'"
                      >
                        <TraceCollapsibleTrigger>
                          <TraceLine :status="part.state === 'output-error' ? 'error' : undefined">
                            <TraceIcon>
                              <TerminalIcon />
                            </TraceIcon>
                            <TraceTitle>
                              {{ part.state === 'output-error' ? 'Failed to run' : 'Ran' }} {{ part.input.command }}
                            </TraceTitle>
                          </TraceLine>
                        </TraceCollapsibleTrigger>
                        <TraceCollapsibleContent>
                          <CodeBlock size="sm">
                            <CodeBlockContent wrap class="max-h-64">
                              {{ part.state === 'output-error' ? part.errorText : part.output?.stdout }}
                            </CodeBlockContent>
                          </CodeBlock>
                        </TraceCollapsibleContent>
                      </TraceCollapsible>
                      <TraceLine v-else-if="part.state === 'output-denied'">
                        <TraceIcon>
                          <TerminalIcon />
                        </TraceIcon>
                        <TraceTitle>Denied {{ part.input.command }}</TraceTitle>
                      </TraceLine>
                      <TraceLine v-else :status="isLive(message) ? 'running' : 'error'">
                        <TraceIcon>
                          <TerminalIcon />
                        </TraceIcon>
                        <TraceTitle>
                          {{ isLive(message) ? 'Running' : 'Failed to run' }} {{ part.input.command }}
                        </TraceTitle>
                      </TraceLine>
                    </template>
                  </template>
                </Trace>
                <template v-else>
                  <template v-for="(part, index) in run.parts" :key="\`\${runIndex}-\${index}\`">
                    <p v-if="part.type === 'text'">
                      {{ part.text }}
                    </p>
                  </template>
                </template>
              </template>
            </MessageContent>
          </Message>
        </template>
        <Button
          v-if="!busy"
          variant="outline"
          size="sm"
          class="mt-auto self-start"
          @click="nextMessage ? sendMessage(nextMessage) : reset()"
        >
          {{ nextMessage ? 'Send message' : 'Reset' }}
        </Button>
      </div>`,
  }),
};
