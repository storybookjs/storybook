---
name: open-pr
description: Opens a draft pull request from the current branch. Pushes the branch, detects the base branch, asks for the labels and runs `gh pr create`. Use when the user asks to open, create or submit a pull request, or invokes /open-pr. The conventions for the title, labels, commits and body are in the pr skill.
allowed-tools: Bash, Read, AskQuestion
metadata:
  internal: true
---

# Open Pull Request

Opens a draft PR from the current branch following Storybook conventions.

## Workflow

### 1. Gather context

Run in parallel: `git status`, `git diff`, `git log --oneline <base>...HEAD` (after step 2), `git branch -vv`.

Push first if needed: `git push -u origin HEAD`.

### 2. Detect base branch

```bash
git fetch origin
bash .agents/skills/open-pr/scripts/detect-base-branch.sh
```

Detects base in order: tracked upstream → reflog checkout source → closest `origin/*` ancestor (fewest commits from branch tip to HEAD). Supports telescoped/stacked PRs off feature branches, not only `next`/`main`. Skips branches at the same commit as HEAD. Tie-break: feature branch over trunk, then `next` over `main`. Falls back to `next`. Tell the user the result.

A base other than `next` is right only for a stacked PR, where the base is the unmerged branch this one builds on. If the script prints `main`, a release branch, or a branch the user did not build on, do not use it without the user's confirmation. [Pull requests](../../guidelines/pull-requests.md) has the rule and what Danger does with each base.

### 3. Ask for labels

Ask the user two questions with your agent's question tool (`AskUserQuestion` in Claude Code). Options from `.github/PULL_REQUEST_TEMPLATE.md`:

| Question   | Options                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| QA label   | `qa:needed`, `qa:skip`                                                                                                   |
| Type label | `bug`, `maintenance`, `dependencies`, `build`, `cleanup`, `documentation`, `feature request`, `BREAKING CHANGE` |

The valid change types are the `pr-log` configuration in `code/package.json` plus its `skipLabels`. `other` is not among them, and `BREAKING CHANGE` only passes while that branch is on the next major. See [Pull requests](../../guidelines/pull-requests.md).

### 4. Draft title and body

**Title:** `[Area]: [Description]` — see the `pr` skill for format and examples.

**Body:** Read `.github/PULL_REQUEST_TEMPLATE.md`. Copy it **exactly** (keep all HTML comments). Fill in:

- `Closes #` when an issue is linked
- **What I did**
- Testing checkboxes and mandatory manual-testing steps (or state why none is needed)
- Documentation checkboxes when applicable
- Leave maintainer checklist items unchecked

### 5. Create the PR

```bash
gh pr create \
  --draft \
  --base "<detected-base>" \
  --title "<Area>: <Description>" \
  --body "$(cat <<'EOF'
<FILLED_TEMPLATE>
EOF
)" \
  --assignee @me \
  --label "<type>,<qa>"
```

### 6. Report and offer canary

Share the PR URL. Then ask the user: "Do you want to create a canary release for this PR?"

- **Yes** — follow the `canary` skill
- **No** — stop

## Notes

- Always draft; always assign `@me`.
- For canary details after publishing, see the `canary` skill.
