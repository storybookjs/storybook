import { type SkillTextTransport, skillVocabulary } from './skill-vocabulary.ts';

export type ComponentDocsSkillInputs = {
  transport: SkillTextTransport;
  // Storybook has component manifests for this project, or composes a Storybook that has them.
  docsSupported: boolean;
  // `refs` compose other Storybooks, whose docs the commands fetch from their URLs.
  composed: boolean;
};

export function buildComponentDocsSkill(inputs: ComponentDocsSkillInputs): string {
  const v = skillVocabulary(inputs.transport);
  if (!inputs.docsSupported) {
    return `# Storybook component docs

This Storybook has no component docs to look up. Skip this step, and read the source files of the components you use instead.`;
  }
  const list = v.name('docs.list');
  const show = v.name('docs.show');
  const tools = v.cli
    ? `\`\`\`sh
${v.ref('docs.list')}             # every component and docs page, with its id
${v.ref('docs.show')} --id <id>   # props and usage examples of one entry
${v.ref('docs.showStory')} --storyId <id>   # the code of a story that docs show only lists
\`\`\``
    : `- ${list}: every component and docs page, with its id
- ${show} with an \`id\`: props and usage examples of one entry
- ${v.name('docs.showStory')} with a \`storyId\`: the code of a story that ${show} only lists`;
  const oncePerId = v.cli
    ? `once per id, each in its own command, and read its whole output without \`head\` or \`tail\``
    : 'once per id and read its whole result';
  const sources = v.cli
    ? 'to both commands that show it: `--storybookId acme`'
    : `as \`storybookId: "acme"\` to ${show} and ${v.name('docs.showStory')}`;
  // The tools say when a sandbox keeps them from a port or from localhost. A failed fetch of a
  // composed Storybook's docs looks like any network error, so this text names the sandbox.
  const remote =
    v.cli && inputs.composed
      ? `\n\nThe docs of a composed Storybook come from its URL. When a command reports that it could not fetch them and it runs in a sandbox, re-run it with escalated permissions, outside the sandbox.`
      : '';
  // Repeats what `docs list` prints: agents act on the skill text more than on command output.
  const privateSource =
    v.cli && inputs.composed
      ? `\n\nWhen ${list} shows a composed Storybook as private, it prints the MCP server that lists the components of that Storybook. Look them up there before you edit any file. When your tools do not include that MCP server, do not add a component or a native element that it could have: end your turn and ask the user to connect it, as ${list} describes. Go on without it only after the user says so.`
      : '';
  return `# Storybook component docs

${v.notes}

${tools}

Do this before you edit any file: ${v.run} ${list} once and read its ${v.output}, then ${v.run} ${show} with an id from that ${v.output} for every listed component your change uses, even one you only add such as a button, and for each one you are asked about. Never guess an id. Reuse what exists instead of building a duplicate. Use only the props that ${show} documents, never one you assume from a name or another library. ${v.Run} ${show} ${oncePerId}: the props often come after long story examples. Answer props, API and usage questions from these ${v.commands}. Read source files or \`node_modules\` only when the ${v.commands} return nothing relevant. When ${list} groups its entries under sources (\`id: acme\`), pass the source of the entry ${sources}.${remote}${privateSource}`;
}
