// Record actual workspace activation without evaluating the projects preset again.
const workspaces = new WeakSet<object>();

export function markFederationWorkspace(app: object) {
  workspaces.add(app);
}

export function getFederationRole(app: object, previewOnly?: boolean) {
  if (previewOnly) {
    return process.env.SB_INTERNAL_FEDERATION_PREVIEW === '1' ? 'preview' : undefined;
  }
  return workspaces.has(app) ? 'workspace' : undefined;
}
