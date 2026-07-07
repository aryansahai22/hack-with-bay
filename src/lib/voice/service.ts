import { currentUser } from "@/lib/auth";
import { neo4jConfigured, upsertVoiceGraph } from "@/lib/graph/neo4j";
import { persistVoiceGraphToButterbase } from "@/lib/voice/butterbase";
import { extractVoiceGraph } from "@/lib/voice/extract";
import { normalizeVoiceGraph } from "@/lib/voice/normalize";
import type { VoiceGraphRequest, VoiceGraphResponse } from "@/lib/voice/types";

export async function buildVoiceGraph(request: VoiceGraphRequest): Promise<VoiceGraphResponse> {
  const user = await currentUser().catch(() => null);
  const extraction = await extractVoiceGraph({ ...request, userId: request.userId ?? user?.id });
  const graph = normalizeVoiceGraph({ ...request, userId: request.userId ?? user?.id }, extraction);

  const [butterbase, neo4j] = await Promise.all([
    persistVoiceGraphToButterbase(graph),
    persistToNeo4j(graph),
  ]);

  return {
    ...graph,
    persistence: {
      butterbase: butterbase.ok,
      neo4j: neo4j.ok,
      details: { butterbase, neo4j },
    },
  };
}

async function persistToNeo4j(graph: VoiceGraphResponse) {
  if (!neo4jConfigured()) {
    return { attempted: false, ok: false, error: "Neo4j is not configured." };
  }

  try {
    await upsertVoiceGraph(graph);
    return { attempted: true, ok: true };
  } catch (error) {
    return {
      attempted: true,
      ok: false,
      error: error instanceof Error ? error.message : "Neo4j voice persistence failed.",
    };
  }
}
