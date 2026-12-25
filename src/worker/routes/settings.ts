import { parseJson } from "../http";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { makeDb } from "../db/client";
import { userSettings } from "../db/schema";

const settingsSchema = z
  .object({
    theme: z.enum(["light", "dark", "system"]).optional(),
    accent: z
      .enum(["green", "blue", "indigo", "purple", "orange", "rose", "teal", "yellow", "slate"])
      .optional(),
    defaultMode: z.enum(["richtext", "markdown"]).optional(),
    copyMarkdownByDefault: z.boolean().optional(),
    smartTypography: z.boolean().optional(),
  })
  .passthrough();

export async function readSettings(database: D1Database, userId: string) {
  const db = makeDb(database);
  const [row] = await db
    .select({ settings: userSettings.settings })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  if (!row) return Response.json({ settings: {} });
  try {
    return Response.json({ settings: JSON.parse(row.settings) });
  } catch {
    return Response.json({ settings: {} });
  }
}

export async function writeSettings(request: Request, database: D1Database, userId: string) {
  const body = await parseJson(request, settingsSchema);
  if (body instanceof Response) return body;
  const json = JSON.stringify(body);
  const db = makeDb(database);

  await db
    .insert(userSettings)
    .values({ userId, settings: json })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { settings: sql`excluded.settings` },
    });

  return Response.json({ settings: body });
}
