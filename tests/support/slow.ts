// A test too long to run on every change (a few seconds or more: whole days of the town, every state of a screen).
// `npm test` reports it as skipped; `npm run test:all` runs it (scripts/test.mjs sets TEST_SLOW).
import { test } from "node:test";

export const slow = (name: string, fn: () => void | Promise<void>) =>
  test(name, { skip: process.env.TEST_SLOW ? false : "slow: npm run test:all" }, fn);
