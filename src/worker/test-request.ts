// Load route modules before the first timed test, as Start normally does on cold start.
import "../client/router";
import worker from "./server";
import type { Env } from "./types";

export function testRequest(path: string, init: RequestInit | undefined, env: Partial<Env>) {
  const request = new Request(new URL(path, "http://localhost"), init);
  return worker.fetch(
    request,
    env as Env,
    { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as ExecutionContext,
  );
}
