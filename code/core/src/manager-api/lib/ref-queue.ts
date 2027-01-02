const MAX_CONCURRENT_REFS = 4;

export function createRefQueue() {
  const queue: Array<() => void> = [];
  let active = 0;
  return async (run: () => Promise<void>, priority: boolean) => {
    if (active < MAX_CONCURRENT_REFS) {
      active++;
    } else {
      await new Promise<void>((resolve) => {
        if (priority) {
          queue.unshift(resolve);
        } else {
          queue.push(resolve);
        }
      });
    }
    try {
      await run();
    } finally {
      const next = queue.shift();
      if (next) {
        next();
      } else {
        active--;
      }
    }
  };
}
