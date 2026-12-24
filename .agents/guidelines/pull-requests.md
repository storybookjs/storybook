# Pull Request Requirements

This document is canonical for what a Storybook pull request needs before it can merge.
`AGENTS.md` owns the pointer to this file.

PRs target `next`, not `main`.
Maintainers cherry-pick fixes into `main` as part of the release process, so a PR targets `main` only when it is specific to the current release.
The other exception is a stacked PR, which targets the unmerged branch it builds on.
Danger fails a PR that targets `main` or a release branch and warns on any other base than `next`, unless the author is an `OWNER` or `MEMBER`; see `checkTargetBranch` in [`scripts/dangerfile.ts`](../../scripts/dangerfile.ts).

The `Danger` status check validates PR metadata, not the diff.
It reads only the title, body, labels, and reviews, and it executes `scripts/dangerfile.ts` from the base branch, so nothing committed inside a PR can change that PR's own Danger result.
Reproduce it locally against a real PR with `DANGER_GITHUB_API_TOKEN="$(gh auth token)" pnpm --dir scripts exec danger pr <pr-url> --dangerfile dangerfile.ts`.

- **Title** must match `Area: Summary`, with both parts starting with a capital letter, for example `CSF: Add conservative story mutation API`. Conventional-commit titles such as `fix(csf-tools): add ...` fail the check, even though commit messages in this repo do use that form.
- **Body** must contain a `#### Manual testing` heading followed by steps a maintainer can follow. The check bypasses `OWNER` and `MEMBER` authors, but private org membership resolves to `CONTRIBUTOR` for the CI token, so write the section even when you are a member.
- **For non-release PRs targeting `next`, labels** must satisfy the exactly-one rules in [`scripts/dangerfile.ts`](../../scripts/dangerfile.ts). The valid change types come from the `pr-log` configuration in [`code/package.json`](../../code/package.json); the `qa:` label set is defined in the dangerfile. Check those sources instead of copying their current values into agent guidance. The dangerfile also defines the separate release-PR rule. `other` is listed in the PR template but is not a valid change type for Danger, and `BREAKING CHANGE` is rejected unless the dangerfile reads the branch version as major.
- **Do not add a `ci:*` label.** The review bot or a maintainer adds it once automated review has finished, so CI does not run on work that is still changing.
For a pkg.pr.new canary, follow the [canary skill](../skills/canary/SKILL.md) and [`CONTRIBUTING/RELEASING.md`](../../CONTRIBUTING/RELEASING.md).

## Migration notes

Add an entry to `MIGRATION.md` only for a breaking change or a deprecation: a change after which users have to change their code, config or setup, now or before the next major.

A change is not breaking when the old behavior was a bug, even when users notice it. To decide whether a change is breaking, ask whether it could ship in a minor release, whatever the next release is. If it could, it gets no entry, unless it deprecates something. A user-visible fix belongs in the PR description, which the changelog links to.

An entry is for removing or renaming an API, option or package, raising a supported version, or deprecating something. A fix that makes a name, an output or an error match what the docs or another part of Storybook already said gets none.

## Greptile review

Greptile reviews a PR by itself when the PR leaves draft, and again on each push after that. It does not review a draft PR by itself. To ask for a review of a draft, comment `@greptileai review` on the PR (`gh pr comment <number> --body "@greptileai review"`). Greptile reacts with 👀, starts a "Greptile Review" check on the head commit, and posts a summary comment and inline comments after about five minutes. It reviews the head at the time of the comment, so push first. A local `greptile review` CLI run does not replace the review on the PR.

To wait for the review and see what is left on the PR, use the [`check-pr` skill](../skills/check-pr/SKILL.md). It does not ask Greptile for a review, so on a draft, comment first.
