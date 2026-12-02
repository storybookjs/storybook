import { loadCatalog } from './lib/catalog.ts';
import { pushReposByOwner } from './lib/push-targets.ts';

// Prints one `<owner>=<repo>,<repo>` line per org, the format of $GITHUB_OUTPUT.
for (const { owner, names } of pushReposByOwner(loadCatalog())) {
  console.log(`${owner}=${names.join(',')}`);
}
