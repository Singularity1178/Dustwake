// A second test reporter for `npm test` (scripts/test.mjs): names the tests that ran long without being declared
// slow, so the everyday run does not creep back up. A warning only: timings vary with the machine.
const LIMIT_MS = 8000;

export default async function* slowReport(events) {
  const over = [];
  for await (const { type, data } of events) {
    if ((type === "test:pass" || type === "test:fail") && data.details.duration_ms > LIMIT_MS) {
      over.push(`  ${(data.details.duration_ms / 1000).toFixed(1)} s  ${data.name}`);
    }
  }
  if (over.length) {
    yield `\nThese tests took over ${LIMIT_MS / 1000} s. Make them quicker, or declare them with slow() (docs/howto/add-a-test.md):\n${over.join("\n")}\n`;
  }
}
