import { getDatabase } from "@/server/db/client";
import { handle, ok } from "@/server/http/respond";
import { listSamples } from "@/server/repository/samples";
import type { SampleItem } from "@/shared/documents";

export const dynamic = "force-dynamic";

export const GET = handle(async () => ok<SampleItem[]>(await listSamples(getDatabase())));
