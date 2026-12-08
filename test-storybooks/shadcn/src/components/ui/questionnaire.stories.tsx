import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSkip,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire"
import { type QuestionnaireItemStatus } from "@shadcn/react/questionnaire"
import * as React from "react"
import { toast } from "sonner"
import { z } from "zod"

import preview from "#.storybook/preview"

const meta = preview.meta({
  title: "Components/Questionnaire",
  component: Questionnaire,
})

/** One question at a time. The items given to Questionnaire let it render progress, actions and shortcuts on the server. */
export const Demo = meta.story(() => (
  <Questionnaire
    className="mx-auto max-w-md"
    defaultItem="direction"
    items={[
      {
        name: "direction",
        required: true,
        choices: [
          { value: "tool-calls" },
          { value: "approvals" },
          { value: "handoffs" },
        ],
      },
      {
        name: "signals",
        choices: [
          { value: "progress" },
          { value: "decisions" },
          { value: "risks" },
          { value: "next-step" },
        ],
      },
      {
        name: "timing",
        required: true,
        choices: [
          { value: "now" },
          { value: "next-cycle" },
          { value: "backlog" },
        ],
      },
    ]}
    shortcuts="letters"
    onSubmit={(event) => {
      event.preventDefault()
      const answers = new FormData(event.currentTarget)
      toast("Agent plan saved", {
        description: `Direction: ${answers.get("direction") ?? "None"} · Progress signals: ${answers.getAll("signals").join(", ") || "None"} · Timing: ${answers.get("timing") ?? "None"}`,
      })
    }}
  >
    <QuestionnaireProgress />
    <QuestionnaireItem name="direction" required>
      <QuestionnaireTitle>What should the agent build next?</QuestionnaireTitle>
      <QuestionnaireDescription>
        Choose a direction or describe another task.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="tool-calls">
          <span className="font-medium">Tool call timeline</span>
          <span className="text-muted-foreground">
            Show what the agent ran and what came back.
          </span>
        </QuestionnaireChoice>
        <QuestionnaireChoice value="approvals">
          <span className="font-medium">Approval checkpoints</span>
          <span className="text-muted-foreground">
            Ask before sensitive or destructive actions.
          </span>
        </QuestionnaireChoice>
        <QuestionnaireChoice value="handoffs">
          <span className="font-medium">Sub-agent handoffs</span>
          <span className="text-muted-foreground">
            Make delegated work and results easier to follow.
          </span>
        </QuestionnaireChoice>
        <QuestionnaireInput
          aria-label="Another agent feature"
          placeholder="Describe another feature…"
        />
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>
    <QuestionnaireItem name="signals" multiple>
      <QuestionnaireTitle>
        What should every progress update include?
      </QuestionnaireTitle>
      <QuestionnaireDescription>
        Select all that apply, or skip this question.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="progress">
          <span className="font-medium">Progress</span>
        </QuestionnaireChoice>
        <QuestionnaireChoice value="decisions">
          <span className="font-medium">Decisions</span>
        </QuestionnaireChoice>
        <QuestionnaireChoice value="risks">
          <span className="font-medium">Risks</span>
        </QuestionnaireChoice>
        <QuestionnaireChoice value="next-step">
          <span className="font-medium">Next step</span>
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>
    <QuestionnaireItem name="timing" required>
      <QuestionnaireTitle>When should work begin?</QuestionnaireTitle>
      <QuestionnaireDescription>
        Choose when the agent should begin the work.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="now">
          <span className="font-medium">Start now</span>
        </QuestionnaireChoice>
        <QuestionnaireChoice value="next-cycle">
          <span className="font-medium">Next development cycle</span>
        </QuestionnaireChoice>
        <QuestionnaireChoice value="backlog">
          <span className="font-medium">Add it to the backlog</span>
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>
    <QuestionnaireActions>
      <QuestionnairePrevious />
      <QuestionnaireSkip />
      <QuestionnaireNext>Next</QuestionnaireNext>
      <QuestionnaireSubmit>Save plan</QuestionnaireSubmit>
    </QuestionnaireActions>
  </Questionnaire>
))

/** A multiple item takes more than one of its fixed answers. */
export const Multiple = meta.story(() => (
  <Questionnaire
    className="mx-auto max-w-md"
    items={[
      {
        name: "context",
        required: true,
        choices: [
          { value: "source" },
          { value: "tests" },
          { value: "docs" },
          { value: "history" },
        ],
      },
    ]}
    shortcuts="letters"
    onSubmit={(event) => {
      event.preventDefault()
      const context = new FormData(event.currentTarget).getAll("context")
      toast("Context selected", {
        description: `Context: ${context.join(", ") || "None"}`,
      })
    }}
  >
    <QuestionnaireItem name="context" multiple required>
      <QuestionnaireTitle>
        What context should the agent inspect?
      </QuestionnaireTitle>
      <QuestionnaireDescription>
        Select every source that may affect the implementation.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="source">
          Relevant source files
        </QuestionnaireChoice>
        <QuestionnaireChoice value="tests">Existing tests</QuestionnaireChoice>
        <QuestionnaireChoice value="docs">
          Architecture documentation
        </QuestionnaireChoice>
        <QuestionnaireChoice value="history">
          Recent commit history
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireActions>
      <QuestionnaireSubmit>Share context</QuestionnaireSubmit>
    </QuestionnaireActions>
  </Questionnaire>
))

/** A QuestionnaireInput among the fixed choices takes an answer of one's own. */
export const Freeform = meta.story(() => (
  <Questionnaire
    className="mx-auto max-w-md"
    items={[
      {
        name: "approach",
        required: true,
        choices: [
          { value: "incremental" },
          { value: "module" },
          { value: "rewrite" },
        ],
      },
    ]}
    shortcuts="letters"
    onSubmit={(event) => {
      event.preventDefault()
      const approach = new FormData(event.currentTarget).get("approach")
      toast("Approach selected", {
        description: `Approach: ${approach ?? "None"}`,
      })
    }}
  >
    <QuestionnaireItem name="approach" required>
      <QuestionnaireTitle>
        How should the agent approach this refactor?
      </QuestionnaireTitle>
      <QuestionnaireDescription>
        Choose a strategy or write a more specific instruction.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="incremental">
          Make the smallest safe change
        </QuestionnaireChoice>
        <QuestionnaireChoice value="module">
          Refactor one module at a time
        </QuestionnaireChoice>
        <QuestionnaireChoice value="rewrite">
          Replace the implementation completely
        </QuestionnaireChoice>
        <QuestionnaireInput
          aria-label="Another refactoring approach"
          placeholder="Describe another approach…"
        />
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireActions>
      <QuestionnaireSubmit>Use this approach</QuestionnaireSubmit>
    </QuestionnaireActions>
  </Questionnaire>
))

/** QuestionnaireSkip leaves an optional item unanswered on purpose, and its status says so. */
export const Skip = meta.story(() => {
  const [constraintStatus, setConstraintStatus] =
    React.useState<QuestionnaireItemStatus>("unanswered")
  return (
    <Questionnaire
      className="mx-auto max-w-md"
      defaultItem="task"
      items={[
        { name: "task", required: true },
        { name: "constraints" },
        { name: "review", required: true },
      ]}
      onSubmit={(event) => {
        event.preventDefault()
        const answers = new FormData(event.currentTarget)
        toast("Agent brief submitted", {
          description: `Task: ${answers.get("task") ?? "None"} · Constraints: ${
            constraintStatus === "skipped"
              ? "Skipped"
              : (answers.get("constraints") ?? "None")
          } · Review: ${answers.get("review") ?? "None"}`,
        })
      }}
    >
      <QuestionnaireProgress />

      <QuestionnaireItem name="task" required>
        <QuestionnaireTitle>What kind of change is this?</QuestionnaireTitle>
        <QuestionnaireDescription>
          Choose the category that best describes the work.
        </QuestionnaireDescription>
        <QuestionnaireChoices>
          <QuestionnaireChoice value="feature">New feature</QuestionnaireChoice>
          <QuestionnaireChoice value="fix">Bug fix</QuestionnaireChoice>
          <QuestionnaireChoice value="refactor">Refactor</QuestionnaireChoice>
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>

      <QuestionnaireItem
        name="constraints"
        onStatusChange={setConstraintStatus}
      >
        <QuestionnaireTitle>
          Are there any implementation constraints?
        </QuestionnaireTitle>
        <QuestionnaireDescription>
          Answer if needed, or intentionally skip this question.
        </QuestionnaireDescription>
        <QuestionnaireChoices>
          <QuestionnaireChoice value="no-dependencies">
            Do not add dependencies
          </QuestionnaireChoice>
          <QuestionnaireChoice value="no-migrations">
            Do not change the database
          </QuestionnaireChoice>
          <QuestionnaireChoice value="preserve-api">
            Preserve the public API
          </QuestionnaireChoice>
          <QuestionnaireInput
            aria-label="Another implementation constraint"
            placeholder="Describe another constraint…"
          />
        </QuestionnaireChoices>
      </QuestionnaireItem>

      <QuestionnaireItem name="review" required>
        <QuestionnaireTitle>
          How should the work be reviewed?
        </QuestionnaireTitle>
        <QuestionnaireDescription>
          Choose the checks the agent should complete before handoff.
        </QuestionnaireDescription>
        <QuestionnaireChoices>
          <QuestionnaireChoice value="tests">
            Run the test suite
          </QuestionnaireChoice>
          <QuestionnaireChoice value="diff">
            Review the final diff
          </QuestionnaireChoice>
          <QuestionnaireChoice value="both">
            Tests and diff review
          </QuestionnaireChoice>
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>

      <QuestionnaireActions>
        <QuestionnairePrevious />
        <QuestionnaireSkip />
        <QuestionnaireNext>Next</QuestionnaireNext>
        <QuestionnaireSubmit>Submit brief</QuestionnaireSubmit>
      </QuestionnaireActions>
    </Questionnaire>
  )
})

/** shortcuts gives each answer a letter or a number key. */
export const Shortcuts = meta.story(() => {
  const [shortcuts, setShortcuts] = React.useState<
    "letters" | "numbers" | undefined
  >("letters")
  return (
    <div className="relative mx-auto flex h-full w-full max-w-md flex-col">
      <NativeSelect
        aria-label="Shortcut style"
        className="absolute end-0 top-0"
        value={shortcuts ?? "none"}
        onChange={(event) => {
          const value = event.target.value
          setShortcuts(
            value === "letters" || value === "numbers" ? value : undefined
          )
        }}
      >
        <NativeSelectOption value="none">No shortcuts</NativeSelectOption>
        <NativeSelectOption value="letters">Letters</NativeSelectOption>
        <NativeSelectOption value="numbers">Numbers</NativeSelectOption>
      </NativeSelect>

      <Questionnaire
        className="mt-auto"
        items={[
          {
            name: "action",
            required: true,
            choices: [
              { value: "inspect" },
              { value: "tests" },
              { value: "patch" },
            ],
          },
        ]}
        shortcuts={shortcuts}
        onSubmit={(event) => {
          event.preventDefault()
          const action = new FormData(event.currentTarget).get("action")
          toast("Next action selected", {
            description: `Action: ${action ?? "None"} · Shortcuts: ${shortcuts ?? "none"}`,
          })
        }}
      >
        <QuestionnaireItem name="action" required>
          <QuestionnaireTitle>
            What should the agent do next?
          </QuestionnaireTitle>
          <QuestionnaireDescription>
            Use the displayed shortcut or navigate with the keyboard.
          </QuestionnaireDescription>
          <QuestionnaireChoices>
            <QuestionnaireChoice value="inspect">
              Inspect the implementation
            </QuestionnaireChoice>
            <QuestionnaireChoice value="tests">
              Run the relevant tests
            </QuestionnaireChoice>
            <QuestionnaireChoice value="patch">
              Prepare the patch
            </QuestionnaireChoice>
          </QuestionnaireChoices>
          <QuestionnaireError />
        </QuestionnaireItem>

        <QuestionnaireActions>
          <QuestionnaireSubmit>Confirm action</QuestionnaireSubmit>
        </QuestionnaireActions>
      </Questionnaire>
    </div>
  )
})

/** A Zod schema checks the answers on submit; the questionnaire goes back to the first invalid item and shows its error. */
export const Validation = meta.story(() => {
  const [item, setItem] = React.useState("detail")
  const [errors, setErrors] = React.useState<{
    detail?: string[]
    audience?: string[]
  }>({})
  return (
    <Questionnaire
      className="mx-auto max-w-md"
      item={item}
      items={[
        { name: "detail", required: true },
        { name: "audience", required: true },
      ]}
      onItemChange={setItem}
      onSubmit={(event) => {
        event.preventDefault()
        const result = z
          .object({
            detail: z.enum(["summary", "complete"]),
            audience: z.enum(["team", "public"]),
          })
          .refine(
            (answers) =>
              answers.audience !== "public" || answers.detail !== "summary",
            {
              message:
                "Public answers need enough context. Choose a complete answer.",
              path: ["detail"],
            }
          )
          .safeParse(Object.fromEntries(new FormData(event.currentTarget)))
        if (result.success) {
          setErrors({})
          toast("Agent response configured", {
            description: `Detail: ${result.data.detail} · Audience: ${result.data.audience}`,
          })
          return
        }
        setErrors(z.flattenError(result.error).fieldErrors)
        setItem(String(result.error.issues[0].path[0]))
      }}
    >
      <Card className="w-full">
        <QuestionnaireItem
          invalid={Boolean(errors.detail)}
          name="detail"
          required
        >
          <CardHeader>
            <QuestionnaireTitle>
              How much detail should the answer include?
            </QuestionnaireTitle>
            <QuestionnaireDescription>
              Choose the response depth.
            </QuestionnaireDescription>
            <CardAction>
              <QuestionnaireProgress
                className="min-w-0"
                render={(props, state) => (
                  <div {...props}>
                    {state.current} / {state.total}
                  </div>
                )}
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            <QuestionnaireChoices>
              <QuestionnaireChoice
                value="summary"
                onChange={() => setErrors({ ...errors, detail: undefined })}
              >
                Concise summary
              </QuestionnaireChoice>
              <QuestionnaireChoice
                value="complete"
                onChange={() => setErrors({ ...errors, detail: undefined })}
              >
                Complete answer
              </QuestionnaireChoice>
            </QuestionnaireChoices>
            <QuestionnaireError>{errors.detail?.[0]}</QuestionnaireError>
          </CardContent>
        </QuestionnaireItem>

        <QuestionnaireItem
          invalid={Boolean(errors.audience)}
          name="audience"
          required
        >
          <CardHeader>
            <QuestionnaireTitle>Who will read the answer?</QuestionnaireTitle>
            <QuestionnaireDescription>
              Public answers require complete context.
            </QuestionnaireDescription>
            <CardAction>
              <QuestionnaireProgress
                className="min-w-0"
                render={(props, state) => (
                  <div {...props}>
                    {state.current} / {state.total}
                  </div>
                )}
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            <QuestionnaireChoices>
              <QuestionnaireChoice
                value="team"
                onChange={() => setErrors({ ...errors, audience: undefined })}
              >
                My team
              </QuestionnaireChoice>
              <QuestionnaireChoice
                value="public"
                onChange={() => setErrors({ ...errors, audience: undefined })}
              >
                Public audience
              </QuestionnaireChoice>
            </QuestionnaireChoices>
            <QuestionnaireError>{errors.audience?.[0]}</QuestionnaireError>
          </CardContent>
        </QuestionnaireItem>

        <CardFooter>
          <QuestionnaireActions>
            <QuestionnairePrevious />
            <QuestionnaireNext>Next</QuestionnaireNext>
            <QuestionnaireSubmit>Validate answers</QuestionnaireSubmit>
          </QuestionnaireActions>
        </CardFooter>
      </Card>
    </Questionnaire>
  )
})

/** The active item is the caller's: it is held in state, and the questionnaire says when it changes. */
export const Controlled = meta.story(() => {
  const [item, setItem] = React.useState("scope")
  return (
    <div className="relative mx-auto flex h-full w-full max-w-md flex-col">
      <p
        className="absolute end-0 top-0 text-sm text-muted-foreground"
        role="status"
      >
        Current checkpoint:{" "}
        {item === "scope"
          ? "Change scope"
          : item === "checks"
            ? "Verification"
            : "Final output"}
      </p>

      <Questionnaire
        className="mt-auto"
        item={item}
        items={[
          { name: "scope", required: true },
          { name: "checks", required: true },
          { name: "output", required: true },
        ]}
        onItemChange={setItem}
        onSubmit={(event) => {
          event.preventDefault()
          const answers = new FormData(event.currentTarget)
          toast("Agent workflow configured", {
            description: `Scope: ${answers.get("scope") ?? "None"} · Verification: ${answers.get("checks") ?? "None"} · Output: ${answers.get("output") ?? "None"}`,
          })
        }}
      >
        <QuestionnaireProgress />

        <QuestionnaireItem name="scope" required>
          <QuestionnaireTitle>What may the agent change?</QuestionnaireTitle>
          <QuestionnaireDescription>
            The host stores the active checkpoint while Questionnaire navigates.
          </QuestionnaireDescription>
          <QuestionnaireChoices>
            <QuestionnaireChoice value="component">
              Only the target component
            </QuestionnaireChoice>
            <QuestionnaireChoice value="tests">
              Component and related tests
            </QuestionnaireChoice>
            <QuestionnaireChoice value="feature">
              The complete feature area
            </QuestionnaireChoice>
          </QuestionnaireChoices>
          <QuestionnaireError />
        </QuestionnaireItem>

        <QuestionnaireItem name="checks" required>
          <QuestionnaireTitle>
            Which verification level should it use?
          </QuestionnaireTitle>
          <QuestionnaireChoices>
            <QuestionnaireChoice value="targeted">
              Targeted tests
            </QuestionnaireChoice>
            <QuestionnaireChoice value="package">
              Package tests and typecheck
            </QuestionnaireChoice>
            <QuestionnaireChoice value="full">
              Full workspace verification
            </QuestionnaireChoice>
          </QuestionnaireChoices>
          <QuestionnaireError />
        </QuestionnaireItem>

        <QuestionnaireItem name="output" required>
          <QuestionnaireTitle>
            What should the agent return when finished?
          </QuestionnaireTitle>
          <QuestionnaireChoices>
            <QuestionnaireChoice value="summary">
              Concise summary
            </QuestionnaireChoice>
            <QuestionnaireChoice value="diff">
              Summary with changed files
            </QuestionnaireChoice>
            <QuestionnaireChoice value="handoff">
              Detailed implementation handoff
            </QuestionnaireChoice>
          </QuestionnaireChoices>
          <QuestionnaireError />
        </QuestionnaireItem>

        <QuestionnaireActions>
          <QuestionnairePrevious />
          <QuestionnaireNext>Next</QuestionnaireNext>
          <QuestionnaireSubmit>Save workflow</QuestionnaireSubmit>
        </QuestionnaireActions>
      </Questionnaire>
    </div>
  )
})

/** Saved answers come back as defaults, with the saved item active. A reset button returns to them. */
export const Resume = meta.story(() => (
  <Questionnaire
    className="mx-auto max-w-md"
    defaultItem="verification"
    items={[
      { name: "change", required: true },
      { name: "verification", required: true },
      { name: "notes" },
    ]}
    onReset={() => toast("Saved answers restored")}
    onSubmit={(event) => {
      event.preventDefault()
      const answers = new FormData(event.currentTarget)
      toast("Draft updated", {
        description: `Migration: ${answers.get("change") ?? "None"} · Verification: ${answers.getAll("verification").join(", ") || "None"} · Notes: ${answers.get("notes") || "None"}`,
      })
    }}
  >
    <QuestionnaireProgress />

    <QuestionnaireItem name="change" required>
      <QuestionnaireTitle>What kind of migration is this?</QuestionnaireTitle>
      <QuestionnaireDescription>
        This answer was saved during the previous session.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="incremental" defaultChecked>
          Incremental migration
        </QuestionnaireChoice>
        <QuestionnaireChoice value="cutover">
          Single cutover
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireItem name="verification" multiple required>
      <QuestionnaireTitle>
        How should the migration be verified?
      </QuestionnaireTitle>
      <QuestionnaireDescription>
        These checks were selected during the previous session.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="tests" defaultChecked>
          Run migration tests
        </QuestionnaireChoice>
        <QuestionnaireChoice value="typecheck" defaultChecked>
          Run the typecheck
        </QuestionnaireChoice>
        <QuestionnaireChoice value="manual">
          Perform a manual smoke test
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireItem name="notes">
      <QuestionnaireTitle>
        Anything else the agent should remember?
      </QuestionnaireTitle>
      <QuestionnaireDescription>
        This note was saved with the draft.
      </QuestionnaireDescription>
      <QuestionnaireInput
        aria-label="Saved migration note"
        defaultValue="Keep the existing public API stable."
      />
    </QuestionnaireItem>

    <QuestionnaireActions>
      <Button type="reset" variant="outline">
        Reset changes
      </Button>
      <QuestionnairePrevious />
      <QuestionnaireNext>Next</QuestionnaireNext>
      <QuestionnaireSubmit>Update draft</QuestionnaireSubmit>
    </QuestionnaireActions>
  </Questionnaire>
))

/** An item that does not apply to an earlier answer is disabled, and the questionnaire passes over it. */
export const Conditional = meta.story(() => {
  const [runtime, setRuntime] = React.useState("local")
  return (
    <Questionnaire
      className="mx-auto max-w-md"
      defaultItem="runtime"
      items={[
        { name: "runtime", required: true },
        { name: "environment", required: true, disabled: runtime !== "cloud" },
        { name: "approval", required: true },
      ]}
      onSubmit={(event) => {
        event.preventDefault()
        const answers = new FormData(event.currentTarget)
        toast("Execution plan saved", {
          description: `Runtime: ${answers.get("runtime") ?? "None"} · Environment: ${answers.get("environment") ?? "Not applicable"} · Approval: ${answers.get("approval") ?? "None"}`,
        })
      }}
    >
      <QuestionnaireProgress />

      <QuestionnaireItem name="runtime" required>
        <QuestionnaireTitle>Where should the agent run?</QuestionnaireTitle>
        <QuestionnaireDescription>
          Cloud runs add an environment question to this flow.
        </QuestionnaireDescription>
        <QuestionnaireChoices>
          <QuestionnaireChoice
            checked={runtime === "local"}
            value="local"
            onChange={() => setRuntime("local")}
          >
            Local workspace
          </QuestionnaireChoice>
          <QuestionnaireChoice
            checked={runtime === "cloud"}
            value="cloud"
            onChange={() => setRuntime("cloud")}
          >
            Cloud workspace
          </QuestionnaireChoice>
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>

      <QuestionnaireItem
        disabled={runtime !== "cloud"}
        name="environment"
        required
      >
        <QuestionnaireTitle>
          Which cloud environment should it use?
        </QuestionnaireTitle>
        <QuestionnaireChoices>
          <QuestionnaireChoice value="preview">Preview</QuestionnaireChoice>
          <QuestionnaireChoice value="staging">Staging</QuestionnaireChoice>
          <QuestionnaireChoice value="isolated">
            Isolated sandbox
          </QuestionnaireChoice>
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>

      <QuestionnaireItem name="approval" required>
        <QuestionnaireTitle>
          When should the agent request approval?
        </QuestionnaireTitle>
        <QuestionnaireChoices>
          <QuestionnaireChoice value="writes">
            Before writing files
          </QuestionnaireChoice>
          <QuestionnaireChoice value="commands">
            Before running commands
          </QuestionnaireChoice>
          <QuestionnaireChoice value="sensitive">
            Only for sensitive actions
          </QuestionnaireChoice>
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>

      <QuestionnaireActions>
        <QuestionnairePrevious />
        <QuestionnaireNext>Next</QuestionnaireNext>
        <QuestionnaireSubmit>Save execution plan</QuestionnaireSubmit>
      </QuestionnaireActions>
    </Questionnaire>
  )
})

/** The status of each item, held in state, disables Next and Submit until the active item is answered. */
export const NavigationState = meta.story(() => {
  const [item, setItem] = React.useState("permission")
  const [statuses, setStatuses] = React.useState<
    Record<string, QuestionnaireItemStatus>
  >({ permission: "unanswered", verification: "unanswered" })
  return (
    <Questionnaire
      className="mx-auto max-w-md"
      item={item}
      items={[
        { name: "permission", required: true },
        { name: "verification", required: true },
      ]}
      onItemChange={setItem}
      onSubmit={(event) => {
        event.preventDefault()
        const answers = new FormData(event.currentTarget)
        toast("Permissions saved", {
          description: `Permission: ${answers.get("permission") ?? "None"} · Verification: ${answers.get("verification") ?? "None"}`,
        })
      }}
    >
      <QuestionnaireProgress />

      <QuestionnaireItem
        name="permission"
        required
        onStatusChange={(status) =>
          setStatuses((current) => ({ ...current, permission: status }))
        }
      >
        <QuestionnaireTitle>What may the agent modify?</QuestionnaireTitle>
        <QuestionnaireDescription>
          Next is intentionally disabled until an answer is selected.
        </QuestionnaireDescription>
        <QuestionnaireChoices>
          <QuestionnaireChoice value="files">Project files</QuestionnaireChoice>
          <QuestionnaireChoice value="tests">
            Project files and tests
          </QuestionnaireChoice>
          <QuestionnaireChoice value="config">
            Files, tests, and configuration
          </QuestionnaireChoice>
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>

      <QuestionnaireItem
        name="verification"
        required
        onStatusChange={(status) =>
          setStatuses((current) => ({ ...current, verification: status }))
        }
      >
        <QuestionnaireTitle>
          What must pass before completion?
        </QuestionnaireTitle>
        <QuestionnaireChoices>
          <QuestionnaireChoice value="tests">Tests</QuestionnaireChoice>
          <QuestionnaireChoice value="types">
            Tests and types
          </QuestionnaireChoice>
          <QuestionnaireChoice value="all">
            Tests, types, and visual QA
          </QuestionnaireChoice>
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>

      <QuestionnaireActions>
        <QuestionnairePrevious />
        <QuestionnaireNext
          className="data-[status=unanswered]:opacity-50"
          disabled={statuses[item] === "unanswered"}
          variant="secondary"
        >
          Next
        </QuestionnaireNext>
        <QuestionnaireSubmit disabled={statuses[item] === "unanswered"}>
          Save permissions
        </QuestionnaireSubmit>
      </QuestionnaireActions>
    </Questionnaire>
  )
})

/** The render prop of QuestionnaireProgress gets the current item and the total, to draw a progress of one's own. */
export const Progress = meta.story(() => (
  <Questionnaire
    className="mx-auto max-w-md"
    defaultItem="scope"
    items={[
      { name: "scope", required: true },
      { name: "strategy", required: true },
      { name: "tests", required: true },
      { name: "delivery", required: true },
    ]}
    onSubmit={(event) => {
      event.preventDefault()
      const answers = new FormData(event.currentTarget)
      toast("Pull request plan ready", {
        description: `Scope: ${answers.get("scope") ?? "None"} · Commits: ${answers.get("strategy") ?? "None"} · Tests: ${answers.get("tests") ?? "None"} · Delivery: ${answers.get("delivery") ?? "None"}`,
      })
    }}
  >
    <QuestionnaireProgress
      className="w-full"
      render={(props, state) => (
        <div {...props}>
          <div className="mb-2 flex gap-1.5" aria-hidden="true">
            <span
              className={
                state.current >= 1
                  ? "h-1.5 flex-1 rounded-full bg-primary"
                  : "h-1.5 flex-1 rounded-full bg-muted"
              }
            />
            <span
              className={
                state.current >= 2
                  ? "h-1.5 flex-1 rounded-full bg-primary"
                  : "h-1.5 flex-1 rounded-full bg-muted"
              }
            />
            <span
              className={
                state.current >= 3
                  ? "h-1.5 flex-1 rounded-full bg-primary"
                  : "h-1.5 flex-1 rounded-full bg-muted"
              }
            />
            <span
              className={
                state.current >= 4
                  ? "h-1.5 flex-1 rounded-full bg-primary"
                  : "h-1.5 flex-1 rounded-full bg-muted"
              }
            />
          </div>
          <span>
            Checkpoint {state.current} of {state.total}
          </span>
        </div>
      )}
    />

    <QuestionnaireItem name="scope" required>
      <QuestionnaireTitle>How large is the change?</QuestionnaireTitle>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="small">Small patch</QuestionnaireChoice>
        <QuestionnaireChoice value="medium">
          Feature-sized change
        </QuestionnaireChoice>
        <QuestionnaireChoice value="large">
          Cross-package change
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireItem name="strategy" required>
      <QuestionnaireTitle>How should commits be organized?</QuestionnaireTitle>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="single">Single commit</QuestionnaireChoice>
        <QuestionnaireChoice value="logical">
          Logical commits
        </QuestionnaireChoice>
        <QuestionnaireChoice value="squash">
          Squash before review
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireItem name="tests" required>
      <QuestionnaireTitle>Which tests should run?</QuestionnaireTitle>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="targeted">
          Targeted tests
        </QuestionnaireChoice>
        <QuestionnaireChoice value="package">Package suite</QuestionnaireChoice>
        <QuestionnaireChoice value="workspace">
          Full workspace
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireItem name="delivery" required>
      <QuestionnaireTitle>How should the work be delivered?</QuestionnaireTitle>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="patch">Patch only</QuestionnaireChoice>
        <QuestionnaireChoice value="commit">
          Committed locally
        </QuestionnaireChoice>
        <QuestionnaireChoice value="branch">
          Push a review branch
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireActions>
      <QuestionnairePrevious />
      <QuestionnaireNext>Next</QuestionnaireNext>
      <QuestionnaireSubmit>Finish plan</QuestionnaireSubmit>
    </QuestionnaireActions>
  </Questionnaire>
))

/** The active item animates in, through its data-active attribute, while progress and actions stand still. */
export const Animated = meta.story(() => (
  <Questionnaire
    className="mx-auto max-w-md"
    defaultItem="task"
    items={[
      { name: "task", required: true },
      { name: "review", required: true },
      { name: "delivery", required: true },
    ]}
    onSubmit={(event) => {
      event.preventDefault()
      const answers = new FormData(event.currentTarget)
      toast("Agent workflow saved", {
        description: `Task: ${answers.get("task") ?? "None"} · Review: ${answers.get("review") ?? "None"} · Delivery: ${answers.get("delivery") ?? "None"}`,
      })
    }}
  >
    <QuestionnaireProgress />

    <QuestionnaireItem
      className="motion-reduce:animate-none data-active:animate-in data-active:duration-300 data-active:fade-in-0 data-active:slide-in-from-bottom-2"
      name="task"
      required
    >
      <QuestionnaireTitle>What should the agent do?</QuestionnaireTitle>
      <QuestionnaireDescription>
        Choose the task for this run.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="implement">
          Implement the requested change
        </QuestionnaireChoice>
        <QuestionnaireChoice value="debug">
          Debug the current behavior
        </QuestionnaireChoice>
        <QuestionnaireChoice value="review">
          Review the implementation
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireItem
      className="motion-reduce:animate-none data-active:animate-in data-active:duration-300 data-active:fade-in-0 data-active:slide-in-from-bottom-2"
      name="review"
      required
    >
      <QuestionnaireTitle>How should the work be reviewed?</QuestionnaireTitle>
      <QuestionnaireDescription>
        Select the verification depth.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="targeted">
          Targeted checks
        </QuestionnaireChoice>
        <QuestionnaireChoice value="complete">
          Complete test suite
        </QuestionnaireChoice>
        <QuestionnaireChoice value="manual">
          Tests and manual QA
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireItem
      className="motion-reduce:animate-none data-active:animate-in data-active:duration-300 data-active:fade-in-0 data-active:slide-in-from-bottom-2"
      name="delivery"
      required
    >
      <QuestionnaireTitle>
        How should the result be delivered?
      </QuestionnaireTitle>
      <QuestionnaireDescription>
        Choose the final handoff format.
      </QuestionnaireDescription>
      <QuestionnaireChoices>
        <QuestionnaireChoice value="summary">
          Concise summary
        </QuestionnaireChoice>
        <QuestionnaireChoice value="diff">
          Summary and changed files
        </QuestionnaireChoice>
        <QuestionnaireChoice value="handoff">
          Detailed review handoff
        </QuestionnaireChoice>
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>

    <QuestionnaireActions>
      <QuestionnairePrevious />
      <QuestionnaireNext>Next</QuestionnaireNext>
      <QuestionnaireSubmit>Save workflow</QuestionnaireSubmit>
    </QuestionnaireActions>
  </Questionnaire>
))

/** In the slots of a Card: the title and description render as the card's, and stay the legend and description of the item. */
export const QuestionnaireCard = meta.story(() => {
  const taskTitleId = React.useId()
  const outputTitleId = React.useId()
  return (
    <Questionnaire
      className="mx-auto max-w-md"
      defaultItem="task"
      items={[
        {
          name: "task",
          required: true,
          choices: [{ value: "fix" }, { value: "refactor" }, { value: "docs" }],
        },
        {
          name: "output",
          required: true,
          choices: [
            { value: "summary" },
            { value: "files" },
            { value: "review" },
          ],
        },
      ]}
      shortcuts="numbers"
      onSubmit={(event) => {
        event.preventDefault()
        const answers = new FormData(event.currentTarget)
        toast("Agent task created", {
          description: `Task: ${answers.get("task") ?? "None"} · Handoff: ${answers.get("output") ?? "None"}`,
        })
      }}
    >
      <Card>
        <QuestionnaireItem aria-labelledby={taskTitleId} name="task" required>
          <CardHeader>
            <QuestionnaireTitle id={taskTitleId} render={<CardTitle />}>
              What should the agent work on?
            </QuestionnaireTitle>
            <QuestionnaireDescription render={<CardDescription />}>
              Choose the task that should be handled next.
            </QuestionnaireDescription>
            <CardAction>
              <QuestionnaireProgress />
            </CardAction>
          </CardHeader>
          <CardContent>
            <QuestionnaireChoices>
              <QuestionnaireChoice value="fix">
                Fix the failing tests
              </QuestionnaireChoice>
              <QuestionnaireChoice value="refactor">
                Refactor the data layer
              </QuestionnaireChoice>
              <QuestionnaireChoice value="docs">
                Update the integration guide
              </QuestionnaireChoice>
            </QuestionnaireChoices>
            <QuestionnaireError />
          </CardContent>
        </QuestionnaireItem>

        <QuestionnaireItem
          aria-labelledby={outputTitleId}
          name="output"
          required
        >
          <CardHeader>
            <QuestionnaireTitle id={outputTitleId} render={<CardTitle />}>
              What should the final handoff include?
            </QuestionnaireTitle>
            <QuestionnaireDescription render={<CardDescription />}>
              Pick the level of detail needed for review.
            </QuestionnaireDescription>
            <CardAction>
              <QuestionnaireProgress />
            </CardAction>
          </CardHeader>
          <CardContent>
            <QuestionnaireChoices>
              <QuestionnaireChoice value="summary">
                Summary only
              </QuestionnaireChoice>
              <QuestionnaireChoice value="files">
                Summary and changed files
              </QuestionnaireChoice>
              <QuestionnaireChoice value="review">
                Full review handoff
              </QuestionnaireChoice>
            </QuestionnaireChoices>
            <QuestionnaireError />
          </CardContent>
        </QuestionnaireItem>

        <CardFooter>
          <QuestionnaireActions className="w-full">
            <QuestionnairePrevious />
            <QuestionnaireNext>Next</QuestionnaireNext>
            <QuestionnaireSubmit>Create task</QuestionnaireSubmit>
          </QuestionnaireActions>
        </CardFooter>
      </Card>
    </Questionnaire>
  )
})

/** In a Dialog, which owns closing and cancelling: a sent answer closes it. */
export const QuestionnaireDialog = meta.story(() => {
  const [open, setOpen] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>
        Open clarification
      </DialogTrigger>
      <DialogContent>
        <Questionnaire
          defaultItem="scope"
          items={[
            { name: "scope", required: true },
            { name: "tests", required: true },
          ]}
          onSubmit={(event) => {
            event.preventDefault()
            const answers = new FormData(event.currentTarget)
            setOpen(false)
            toast("Clarification sent", {
              description: `Scope: ${answers.get("scope") ?? "None"} · Verification: ${answers.get("tests") ?? "None"}`,
            })
          }}
        >
          <QuestionnaireItem name="scope" required>
            <DialogHeader>
              <QuestionnaireProgress />
              <QuestionnaireTitle render={<DialogTitle />}>
                Which files are in scope?
              </QuestionnaireTitle>
              <QuestionnaireDescription render={<DialogDescription />}>
                Choose how broadly the agent can update the workspace.
              </QuestionnaireDescription>
            </DialogHeader>
            <QuestionnaireChoices>
              <QuestionnaireChoice value="component">
                Component only
              </QuestionnaireChoice>
              <QuestionnaireChoice value="feature">
                Complete feature directory
              </QuestionnaireChoice>
              <QuestionnaireChoice value="workspace">
                Any related workspace file
              </QuestionnaireChoice>
            </QuestionnaireChoices>
            <QuestionnaireError />
          </QuestionnaireItem>

          <QuestionnaireItem name="tests" required>
            <DialogHeader>
              <QuestionnaireProgress />
              <QuestionnaireTitle render={<DialogTitle />}>
                How much verification is needed?
              </QuestionnaireTitle>
              <QuestionnaireDescription render={<DialogDescription />}>
                Choose the checks the agent should run before handoff.
              </QuestionnaireDescription>
            </DialogHeader>
            <QuestionnaireChoices>
              <QuestionnaireChoice value="targeted">
                Targeted tests
              </QuestionnaireChoice>
              <QuestionnaireChoice value="package">
                Package tests
              </QuestionnaireChoice>
              <QuestionnaireChoice value="full">
                Full workspace verification
              </QuestionnaireChoice>
            </QuestionnaireChoices>
            <QuestionnaireError />
          </QuestionnaireItem>

          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <QuestionnaireActions>
              <QuestionnairePrevious />
              <QuestionnaireNext>Next</QuestionnaireNext>
              <QuestionnaireSubmit>Send answer</QuestionnaireSubmit>
            </QuestionnaireActions>
          </DialogFooter>
        </Questionnaire>
      </DialogContent>
    </Dialog>
  )
})
