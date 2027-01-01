# Check a draft against what a run does

This is the second look at the draft of a QA plan, or at a fragment of one, before it is rendered: at every entry, every manual check, and every decision of no QA, of a PR and of a group.
Its aim is to find what a run or a person would trip over, so read each of them as someone who expects a fault in it.

## The standard

A run of the sweep follows `ecosystem-qa/prompts/upgrade.md` and `ecosystem-qa/prompts/plan-checks.md`.
Have both read in full before the first entry.
A run upgrades a listed repo, at the commit the sweep tests, to the plan's version, applies the migration notes, and then does the steps of the entry as they are written.
It ends the entry as `pass`, `fail`, `skip`, or `blocked`, and whoever reads its result later sees only what it recorded.

## Where a fact comes from

- What the release does: the code at the tag that ends the window, `git show <end tag>:<path>`, and `MIGRATION.md` at that tag.
- What a repo has: its files at the commit the sweep tests, read as "Step 2: Read the catalog" of `SKILL.md` next to this file says.
- What a PR changed: its file list, `gh pr view <number> --repo storybookjs/storybook --json files --jq '.files[].path'`, and those files at the end tag.
- Never the title, the body, or the manual testing section of a PR, and never a reason or an outcome of the draft: those are what is checked, and a later PR of the window may have changed what an earlier one describes.

Check a fact again also when the draft, or your memory of writing it, says that it was checked.

## Each entry

Take the entry once for each repo it lists.

1. **Skip.** Does this repo have what each step and each clause of the expected outcome assumes, such as a file, a setting, an addon, or a version, and is its repo reason true at its commit? A run reports `skip` for a project that lacks what the entry describes.
2. **Blocked.** Can the run do each step as it is written, with the tools, the rules, and the limits that the two prompt files give it, and does the upgrade of this repo get as far as the plan checks?
3. **Wrong fail.** Is the expected outcome what the code at the end tag does on this repo after the upgrade and the migration notes? Follow the code for each clause.
4. **One reading.** Can a person decide between pass and fail from a log, a file, a screenshot, or a snapshot that the steps record, in one reading and without weighing it?
5. **Reach.** For each PR the entry lists: does a step run the code that this PR changed, as it is at the end tag?

## Each manual check

6. Can a person follow it who does not open the PR: does it name the environment, what to do, and what has to be seen?
7. Is its reason true: can the sweep really not test the change on a repo of the catalog?

## Each decision of no QA

8. Is the reason true for every file that the PR, or each PR of the group, changed, and for each repo it names?

## A finding

A finding is one fault, in four parts:

- the slug of the entry, or the PR number or the group of the decision,
- the text at fault, quoted,
- the evidence: a file and a line that you read, at the end tag or in a repo,
- the correction: the words that should stand there, or the decision that should replace this one.

What you could not settle is no finding. Name it as open, in one line.
