---
name: build-it
description: Builds a change end to end, from the issue to a reviewed draft PR. Implement, review, hunt invariants, QA in real projects, open the PR, act on the bot reviews, then hand over to a human.
disable-model-invocation: true
metadata:
  internal: true
---

# Build it

Takes a change from a spec to a draft PR that is ready for a human. Steps 1 to 10 run without the user. Hold the decisions that belong to the user for step 10: a design-level fix (one that changes a rule the spec states), and a high-severity bot finding you disagree with. Invoking this skill authorizes the draft PR, the review request on it, the replies on bot threads, the status change of the Linear issue, and the encodings that `no-comments` offers.

Each step names the skill that does the work. Read that skill when you reach the step, not before.

## Steps

1. **Pin the spec.** The problem to solve: an issue the user named (Linear, GitHub), a prompt, or a problem from earlier in this conversation. Write it to a spec file outside the checkout, with the decisions made so far, and give that file as the spec to the reviews in steps 4, 5 and 8: a subagent cannot read this conversation. When the spec comes from a Linear issue, set that issue to In Progress now, before any other work. Branch from `origin/next` and record the base SHA: `origin/next` moves during a session.

2. **Implement.** Follow `AGENTS.md` and the guidelines it points to. Run the focused tests and `pnpm fmt:write` from the repository root, then commit. The reviews compare commits, so they do not see uncommitted work; commit each later fix too, and step 7 shapes the history. When a user can see or run the change, prove it with [`verify`](../verify/SKILL.md), and update its feature map when the PR changes a mapped feature. Done when the focused tests pass, `verify` reports `pass`, or `incomplete` with only gaps that step 6 covers, and the working tree is clean.

3. **Strip the comments.** Run [`no-comments`](../no-comments/SKILL.md) on the diff since the base SHA. Its encodings are pre-approved; the unenforced constraints it reports go to step 10. Commit the result.

4. **Review.** Run [`code-review`](../code-review/SKILL.md) since the base SHA. Fix the valid findings, commit the fixes, and run it again until only findings judged and left on purpose remain.

5. **Hunt.** Run [`invariants-hunt`](../invariants-hunt/SKILL.md) since the base SHA. Fix what survives the evidence gate. Hold the design-level findings for step 10.

6. **QA in the real world.** Run [`real-world-qa`](../real-world-qa/SKILL.md). Fix and commit the findings, and keep the evidence for the PR body. Capture it on the base and on the head, for the "Before and after" of step 8.

7. **Shape the history.** Rebuild the commits as the [`pr` skill](../pr/SKILL.md) "Commit history" section says.

8. **Open the draft PR, and get two reviews in parallel.**
   - Open the PR with [`open-pr`](../open-pr/SKILL.md), without its questions: choose the type and QA labels yourself with the heuristics of the [`pr` skill](../pr/SKILL.md), and skip the canary. Add no `ci:*` label; see [Pull requests](../../guidelines/pull-requests.md).
   - Start the PR body with each issue the spec comes from, as a link to that issue: `Closes #<number>` for a GitHub issue, `Closes [SB-<number>](<Linear URL>)` for a Linear issue, and the same form for any other tracker. Write `Part of` when the PR does not finish the issue.
   - Show what changes for the user, before and after. Pick what fits the change:
     - **Visual change:** before and after screenshots.
     - **UI behaviour:** before and after recordings, best side by side in one video. Two videos are also an okay fallback.
     - **Performance a user notices:** a side-by-side recording with the timings or metrics on screen. It can record the UI, the terminal output, or both. This is strongly recommended.
     - **Code behaviour:** consumer code, such as a story in CSF or a call to a public API, and what it gave before and gives now, or how that code must change. Do not copy the PR's diff.

     Use the tools that work on your system, for example a `record-video` skill or headless Playwright. Attach the media with a `github-attachments` skill when you have one. When you cannot capture something, describe the before and after in words, and say so in the hand-over.
   - Assign the PR to the user who invoked this skill.
   - Ask Greptile for a review, as [Pull requests](../../guidelines/pull-requests.md) says.
   - Run [`second-opinion`](../second-opinion/SKILL.md) on the PR.

9. **Act on the reviews.** Wait for the Greptile review and collect its findings with [`check-pr`](../check-pr/SKILL.md). Handle each bot thread as the [`handle-pr-comments`](../handle-pr-comments/SKILL.md) "Bot comments" section says: reply before you resolve. Leave each human thread to the user, unchanged. Also fix the confirmed findings of the second opinion, and push. Then list the unresolved review threads of every open PR in the stack, not only this one. Done when the only unresolved bot threads are the high-severity findings you disagree with.

10. **Hand over.** Tell the user the PR is ready for their review. Give the PR link, the labels you chose, and, per reviewer (no-comments, code review, hunt, real-world QA, Greptile, second opinion), what it found, what you fixed, and what you dropped and why, with the constraints `no-comments` left unenforced. List the human comments that arrived. Present each held decision with a recommendation: the design-level fixes, and each high-severity bot finding you disagree with, with the bot's reasoning and yours side by side. End with the next step: when the user approves the work, they continue with [`ready-for-review`](../ready-for-review/SKILL.md), for example `/ready-for-review for Valentin`.

## After the hand-over

The human leads from here:

- **The author's feedback.** Fix it, fold each fix into the commit that owns it, and push. You can force-push without asking: no one else reviews the PR yet. After a big change, run steps 3 to 6 again.
- **The first human review by someone other than the author.** From then on, add each fix as a new commit; the [`pr` skill](../pr/SKILL.md) "Commit history" section says why.
- **CI and the review by a maintainer.** When the user approves the PR, they invoke [`ready-for-review`](../ready-for-review/SKILL.md) and name the reviewer.
- **The next PR.** When the work needs several PRs, continue in the same conversation and start again at step 1 for the next one.
