import { SEMVER, versionLine } from './cycle.ts';

const NUMBER = '(?:0|[1-9]\\d{0,3})';
const LINE = new RegExp(`^${NUMBER}\\.${NUMBER}$`);
const RELEASE = new RegExp(`^(${NUMBER}\\.${NUMBER})\\.(${NUMBER})$`);
// A version whose numbers RELEASE can read, so that the kind of the plan follows from it.
const CANONICAL = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-|$)`);

// What a run of the plan workflow writes. `name` is the stem of the plan files: the line for a plan
// of a line, the version for a patch.
export type PlanRequest =
  | {
      kind: 'line';
      name: string;
      line: string;
      // Without it, the agent takes the newest prerelease of the line.
      version?: string;
    }
  | {
      kind: 'patch';
      name: string;
      line: string;
      version: string;
      window: { from: string; to: string };
    };

// Say why a plan that passes check is still not the plan that was asked for.
export const planMismatch = (
  plan: { line: string; version: string; start: { tag: string }; end: { tag: string } },
  request: PlanRequest
): string | undefined => {
  if (plan.line !== request.line) {
    return `The plan is for the line ${plan.line}, not for ${request.line}.`;
  }
  if (request.version && plan.version !== request.version) {
    return `The plan is for the version ${plan.version}, not for ${request.version}.`;
  }
  const { start, end } = plan;
  if (
    request.kind === 'patch' &&
    (start.tag !== request.window.from || end.tag !== request.window.to)
  ) {
    return `The plan has the window from ${start.tag} to ${end.tag}, not from ${request.window.from} to ${request.window.to}.`;
  }
  return undefined;
};

type Inputs = { line: string; version?: string | undefined; from?: string | undefined };

// Read the inputs of a plan run, or say why they are refused. A published patch of the line, such
// as 11.0.2, asks for a plan of that patch; every other version for a plan of the line.
export const planRequest = ({ line, version = '', from = '' }: Inputs): PlanRequest | string => {
  if (!LINE.test(line)) {
    return `line ${JSON.stringify(line)} is not a release line such as 11.1.`;
  }
  if (version !== '') {
    let lineOfVersion: string;
    try {
      lineOfVersion = versionLine(version);
    } catch {
      return `version ${JSON.stringify(version)} is not a Storybook version such as 11.1.0-beta.2.`;
    }
    if (lineOfVersion !== line) {
      return `version ${JSON.stringify(version)} is on the line ${lineOfVersion}, not on the line ${line}.`;
    }
    if (!CANONICAL.test(version)) {
      return `version ${JSON.stringify(version)} is not a Storybook version such as 11.1.0-beta.2.`;
    }
  }
  const patch = Number(RELEASE.exec(version)?.[2] ?? 0);
  if (patch === 0) {
    return from === ''
      ? { kind: 'line', name: line, line, ...(version ? { version } : {}) }
      : 'from is the start of the window of a patch, and needs a version such as 11.0.2.';
  }
  const start = from === '' ? `${line}.${patch - 1}` : from;
  const [, lineOfStart, patchOfStart] = RELEASE.exec(start) ?? [];
  if (lineOfStart === undefined) {
    return `from ${JSON.stringify(from)} is not a release such as 11.0.0.`;
  }
  if (lineOfStart !== line) {
    return `from ${JSON.stringify(from)} is on the line ${lineOfStart}, not on the line ${line}.`;
  }
  if (Number(patchOfStart) >= patch) {
    return `from ${JSON.stringify(from)} is not older than the version ${version}.`;
  }
  return {
    kind: 'patch',
    name: version,
    line,
    version,
    window: { from: `v${start}`, to: `v${version}` },
  };
};

const LINE_NAME = /^(\d+\.\d+)(?:-since-[0-9A-Za-z.-]+)?\.md$/;

// Read what the name of a plan file says its header holds: a name such as 11.0.2.md is of that
// version and its line, and 11.1.md or 11.1-since-beta.2.md of that line. Any other name says
// nothing.
export const headerOfName = (file: string): { line: string; version?: string } | undefined => {
  const stem = file.replace(/\.md$/, '');
  if (stem !== file && SEMVER.test(stem)) {
    return { line: versionLine(stem), version: stem };
  }
  const line = LINE_NAME.exec(file)?.[1];
  return line === undefined ? undefined : { line };
};
