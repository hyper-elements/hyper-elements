/**
 * The test worker reads vitest's replies only when its event loop gets a turn. A run of renders or a typecheck that
 * never waits on a timer or a file keeps it from one, and vitest fails the run ("Timeout calling onTaskUpdate") once a
 * reply has waited 60 seconds, even when every test passed. `nextTurn()` gives the loop that turn.
 */
export const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));
