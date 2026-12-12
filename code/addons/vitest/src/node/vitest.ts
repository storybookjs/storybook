import { enableCompileCache } from 'node:module';

enableCompileCache();

// A static import would load before the cache is on, and Node would compile it without the cache.
await import('./test-runner-process.ts');
