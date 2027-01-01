import { join } from 'pathe';

export const loadNuxtConfig = async ({ cwd }: { cwd: string }) => ({ srcDir: join(cwd, 'app') });
