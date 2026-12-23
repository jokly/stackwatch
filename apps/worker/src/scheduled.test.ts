import { createScheduledController } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
import worker from "./index.ts";

it("the hourly job reads every answer to its end: Cloudflare logs one left unread as canceled", async () => {
  const answers: Response[] = [];
  const own = exports.default.fetch.bind(exports.default);
  vi.spyOn(exports.default, "fetch").mockImplementation(async (...request) => {
    const answer = await own(...request);
    answers.push(answer);
    return answer;
  });
  await worker.scheduled(createScheduledController(), env);

  // The sync, the history of the exchange, the sums of the charts.
  expect(answers.map(({ status }) => status)).toEqual([200, 204, 200]);
  expect(answers.filter(({ body, bodyUsed }) => body !== null && !bodyUsed)).toEqual([]);
});
