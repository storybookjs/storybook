# Ecosystem QA runbook

This runbook takes you through one QA cycle of a Storybook release line, such as 11.1, from the Actions page.
You need write access to `storybookjs/storybook` and `gh` logged in.
The [README](README.md) explains every step in depth. This file only says what to do.

## Before the first sweep of a line

The filer files each finding into the milestone of the major, such as `11`, with the label `upgrade:<line>`, such as `upgrade:11.1`.
A filing whose milestone or label is missing stops before it files anything and names what is missing.

1. Check that the milestone of the major is open:

   ```sh
   gh api 'repos/storybookjs/storybook/milestones?state=open&per_page=100' --jq '.[].title'
   ```

2. Create the label of the line once:

   ```sh
   gh label create upgrade:11.1 --repo storybookjs/storybook --color ededed
   ```

3. Bring `qa/plans` up to `next` with a pull request from `next` into `qa/plans`.
   A plan sweep runs only with the harness of `next`, and its plan job stops with an error that names the files that differ until the merge is in.

## Run the static sweep

1. On the Actions page, open **Ecosystem QA: static sweep** and select **Run workflow** on `next`.
2. Fill in the form:
   - `repo`: `owned,tier1`, or a catalog id such as `mealdrop` for a first try.
   - `version`: the published version to upgrade to, such as `11.1.0-beta.0`.
     For the canary of a pull request, leave `version` empty and give `build` as its canary comment names it, such as `f9e865b`.
   - `os`: `linux,windows`. Only the repos that the catalog marks `windows` run on Windows.
   - Keep `dry` on.
3. Wait for the run to end. Each repo job ends at the latest 90 minutes after its time budget, which is 90 minutes by default.
4. Open the Step Summary of the job **Propose issues (dry run)**. It lists every issue that a filing would create or comment on, and above the list the `gh workflow run` command that files them.
5. Run that command to file. It works until the result artifacts expire, 90 days after the run, and the summary names that day.
   A command printed before the static sweep had a workflow of its own names `ecosystem-qa.yml`. Run it with `ecosystem-qa-static.yml` and the same flags.

## Run the plan sweep

1. Write the plan: in Claude Code, in a checkout of this repository, run `/qa-plan 11.1`.
   The skill opens the plan as a pull request against `qa/plans`.
2. Review the plan PR and merge it.
   The merge starts batch 1 as a dry run, creates the manual QA discussion, and the first batch creates the tracking discussion in the category `QA sweeps`.
3. Each batch adds a comment to the tracking discussion with its numbers and the `gh workflow run` command that files it, and starts the next batch.
   Run the command of each batch to file its findings.
4. When the chain stops for another reason, such as the spend cap or a batch that left no result, the last comment says why and prints the command that starts the next batch.
5. When the harness changed on `next` between two batches, the next batch shows up as a red run in the list of workflow runs, and no new comment explains it: the last comment still says that the batch is started.
   Merge `next` into `qa/plans`, then dispatch that batch by hand as [Sweep a plan from `qa/plans`](README.md#sweep-a-plan-from-qaplans) shows, with the plan, hash, version and engines of the last comment.

The spend cap of one plan is 250 dollars, or the repository variable `ECOSYSTEM_QA_CYCLE_CAP_USD`.
The tracking discussion shows what the plan has spent so far.

## Add a repo

1. Probe the repo without cloning it. The command prints one line of JSON with the commit, the package manager, and each Storybook directory with its version, framework and addons:

   ```sh
   node ecosystem-qa/pin.ts <owner>/<name> >> pins.jsonl
   ```

2. Add an entry to `catalog.json` from that line, with `class` `owned`, `tier1` or `tier2`.
   Set `windows: true` only for a repo that should also run on Windows.
3. An entry with `pushTo` tests a fork under `storybook-tmp`, whose `qa/base` branch sits at the pinned commit.
   For a tier 2 entry, the script below makes the fork and the branch. Run it with `--dry` first to see the calls:

   ```sh
   ecosystem-qa/tools/fork-tier2.sh --dry pins.jsonl
   ecosystem-qa/tools/fork-tier2.sh pins.jsonl
   ```

   For a tier 1 entry, fork the repo into `storybook-tmp` by hand and push `qa/base` at the pinned commit.

4. Check that the catalog accepts the entry. The command prints one job for each operating system, or names the ids it knows:

   ```sh
   node ecosystem-qa/plan.ts --repos <id> --os linux,windows --engines claude
   ```

5. Open a PR against `next` with the change to `catalog.json`.
   Ask the owner of the GitHub App that pushes the upgraded state to install it on the new fork. Without that, the filing job of a sweep that tested the repo fails before it files anything.

## Start with the regressions

A finding that a replay confirmed has the label `qa:regression`: it fails on the version under test and passes on the stable version before it.

```sh
gh issue list --repo storybookjs/storybook --search 'is:open milestone:"11" label:upgrade:11.1 label:qa:regression'
```

`qa:pre-existing` means that the stable version fails too, and `qa:unconfirmed` that the failure did not come back on the version under test.
Each version is replayed once, so when a result looks flaky, run `confirm.ts` with the replay script of the issue.
An issue without one of these labels was not replayed or gave no clear answer, so it can still be a regression.
[Confirm a finding](README.md#confirm-a-finding) says how the labels come about.

## Read the Windows delta

A finding gets the label `windows` when every sighting of it came from a Windows runner and the agent reported it as Windows-only.
To list the open Windows findings of the line:

```sh
gh issue list --repo storybookjs/storybook --search 'is:open milestone:"11" label:upgrade:11.1 label:windows'
```

A finding that both Linux and Windows show has no `windows` label, and its issue lists the sightings of each operating system.
