import { z } from "zod";
import { getDatabase } from "@/server/db/client";
import { readJson } from "@/server/http/json-body";
import { limits } from "@/server/http/limits";
import { ok } from "@/server/http/respond";
import { clientIpKey, handleMutation, requireWorkspace } from "@/server/http/session";
import { getBoss } from "@/server/queue/sender";
import { openSample } from "@/server/usecase/open-sample";
import { toListItems } from "@/server/usecase/read-documents";
import type { UploadResult } from "@/shared/documents";

const bodySchema = z.object({ sampleKey: z.string() });

export const POST = handleMutation(async (request: Request) => {
  limits().sample.check(clientIpKey(request));
  const workspace = await requireWorkspace(request);
  const { sampleKey } = await readJson(request, bodySchema);
  const db = getDatabase();
  const { document, existing } = await openSample({ db, boss: await getBoss() }, { workspaceId: workspace.id, sampleKey });
  const [item] = await toListItems(db, workspace.id, [document]);
  return ok<UploadResult>({ document: item!, existing }, { status: existing ? 200 : 201 });
});
