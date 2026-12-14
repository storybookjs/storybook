import { versionLine } from './cycle.ts';

const LINE = /^(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})$/;

export interface PlanRequest {
  line: string;
  // Without it, the agent takes the newest prerelease of the line.
  version?: string;
}

// Say why a plan that passes check is still not the plan that was asked for.
export const planMismatch = (
  plan: { line: string; version: string },
  request: PlanRequest
): string | undefined => {
  if (plan.line !== request.line) {
    return `The plan is for the line ${plan.line}, not for ${request.line}.`;
  }
  if (request.version && plan.version !== request.version) {
    return `The plan is for the version ${plan.version}, not for ${request.version}.`;
  }
  return undefined;
};

// Read the inputs of a plan run, or say why they are refused.
export const planRequest = (line: string, version: string): PlanRequest | string => {
  if (!LINE.test(line)) {
    return `line ${JSON.stringify(line)} is not a release line such as 11.1.`;
  }
  if (version === '') {
    return { line };
  }
  let lineOfVersion: string;
  try {
    lineOfVersion = versionLine(version);
  } catch {
    return `version ${JSON.stringify(version)} is not a Storybook version such as 11.1.0-beta.2.`;
  }
  return lineOfVersion === line
    ? { line, version }
    : `version ${JSON.stringify(version)} is on the line ${lineOfVersion}, not on the line ${line}.`;
};
