import { expect, it, vi } from "vitest";
import { describeRequest, observe } from "./telemetry";

it.each([
  ["/api/notes?q=private", "notes.search"],
  ["/api/notes/private/versions/private", "GET /api/notes/:id/versions/:vid"],
  ["/api/attachments/uploads/private?token=private", "GET /api/attachments/uploads/:token"],
  ["/api/auth/reset-password/private", "GET /api/auth/*"],
  ["/private", "GET /other"],
])("uses bounded operation names for %s", (path, operation) => {
  const fields = describeRequest(new Request("https://example.org" + path));
  expect(fields.operation).toBe(operation);
  expect(JSON.stringify(fields)).not.toContain("private");
});

it("correlates failures without logging the exception or input", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const span = { setAttribute: vi.fn(), spanContext: () => ({ traceId: "abc" }) };
  const ctx = {
    tracing: { enterSpan: (_name: string, run: (span: unknown) => unknown) => run(span) },
  } as unknown as ExecutionContext;
  try {
    await expect(
      observe(new Request("https://example.org/api/notes?q=private"), ctx, async () => {
        throw new Error("private");
      }),
    ).rejects.toThrow("private");
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ traceId: "abc", status: 500, outcome: "error" }),
    );
    expect(JSON.stringify([log.mock.calls, span.setAttribute.mock.calls])).not.toContain("private");
  } finally {
    log.mockRestore();
  }
});
