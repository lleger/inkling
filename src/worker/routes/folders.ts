import { type ApiRequest, parseJson } from "../http";
import { folderIconSchema } from "../../shared/payloads";
import { clearFolderIcon, listFolderMetadata, setFolderIcon } from "../db/queries";

export async function listFolders({ context: { env, userId } }: ApiRequest) {
  const folders = await listFolderMetadata(env.DB, userId);
  return Response.json({ folders });
}

export async function updateFolderIcon({ request, context: { env, userId } }: ApiRequest) {
  const body = await parseJson(request, folderIconSchema);
  if (body instanceof Response) return body;

  if (body.icon_type === null || body.icon_value === null) {
    await clearFolderIcon(env.DB, userId, body.path);
    return Response.json({ success: true });
  }

  await setFolderIcon(env.DB, userId, body.path, body.icon_type, body.icon_value);
  return Response.json({ success: true });
}
