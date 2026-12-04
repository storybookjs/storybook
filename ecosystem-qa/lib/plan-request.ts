import { versionLine } from './cycle.ts';

const LINE = /^(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})$/;

export interface PlanRequest {
  line: string;
  // Without it, the agent takes the newest prerelease of the line.
  version?: string;
}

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
