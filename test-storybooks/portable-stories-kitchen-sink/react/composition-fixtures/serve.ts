import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { extname, join } from 'pathe';
import { entries } from 'tar';

const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
};

export async function serveRef(version: string) {
  const files = new Map<string, Uint8Array>();
  const archive = createReadStream(join(import.meta.dirname, `${version}.tgz`));
  for await (const entry of entries(archive)) {
    files.set(`/${entry.path}`, await entry.bytes());
  }

  const server = createServer((request, response) => {
    const path = request.url!.split('?')[0];
    const file = files.get(path);
    response.setHeader('Access-Control-Allow-Origin', '*');
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream');
    response.end(file);
  });

  // Each legacy preview needs its own origin before the manager probes the refs.
  await once(server.listen(0, '127.0.0.1'), 'listening');
  server.unref();
  const { port } = server.address() as AddressInfo;
  return { title: `Storybook ${version}`, url: `http://127.0.0.1:${port}` };
}
