// After every test, the worker reads what vitest has sent it (see event-loop.ts): without it, render.test.tsx renders
// every template back to back without one turn, and on a slow machine or a busy CI runner that's over a minute.
import { nextTurn } from "./event-loop";

afterEach(nextTurn);
