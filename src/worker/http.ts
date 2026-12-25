import type { z } from "zod";
import type { Env } from "./types";

export interface WorkerContext {
  env: Env;
  ctx: ExecutionContext;
}

export interface ApiRequest<Param extends string = never> {
  request: Request;
  params: Record<Param, string>;
  context: WorkerContext & { userId: string; userEmail: string };
}

export interface AuthRequest {
  request: Request;
  context: WorkerContext;
}

// HTTP routes accept raw requests. Return only the schema's parsed output to handlers.
export async function parseJson<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.output<T> | Response> {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json" && !type?.match(/^application\/[\w.+-]+\+json$/)) {
    return Response.json({ error: "Expected application/json" }, { status: 415 });
  }
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Malformed JSON in request body" }, { status: 400 });
  }
  const result = schema.safeParse(input);
  if (!result.success) return Response.json(result, { status: 400 });
  return result.data;
}

export function methodNotAllowed(allow: string) {
  return new Response(null, { status: 405, headers: { Allow: allow } });
}
