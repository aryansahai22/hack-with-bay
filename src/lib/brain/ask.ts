import type { AskResponse, ContextItem } from "@/lib/types";
import { cogneeDatasetForUser, recallFromCognee, rememberBrainAnswerInCognee } from "@/lib/providers/cognee";
import { queryGraph } from "@/lib/graph/neo4j";
import { listContextItems } from "@/lib/store";
import { localExtract } from "@/lib/brain/local-extract";

export async function askBrain(userId: string, question: string): Promise<AskResponse> {
  const [cogneeAnswer, graphPaths, contextItems] = await Promise.all([
    recallFromCognee(userId, question),
    queryGraph(userId, question),
    listContextItems(userId),
  ]);

  const ranked = rankContext(question, contextItems).slice(0, 5);
  const localAnswer = synthesizeAnswer(question, ranked);
  const answerText = cogneeAnswer?.answer ?? localAnswer;
  const sources = ranked.map((item) => ({
    title: item.title,
    source: item.source,
    sourceUrl: item.source_url,
    snippet: (item.summary ?? item.raw_text).slice(0, 240),
  }));
  const graphResults =
    graphPaths.length > 0
      ? graphPaths
      : cogneeAnswer?.graphPaths.length
        ? cogneeAnswer.graphPaths
        : ranked.slice(0, 4).flatMap((item) => {
            const extraction = localExtract(item.raw_text);
            return extraction.relationships.slice(0, 2).map((relationship) => ({
              label: `${relationship.from} ${relationship.type} ${relationship.to}`,
              nodes: [relationship.from, relationship.to],
              sourceId: item.id,
              confidence: relationship.confidence,
            }));
          });

  if (cogneeAnswer) {
    await rememberBrainAnswerInCognee({
      userId,
      question,
      answer: answerText,
      context: sources.map((source) => `${source.source}: ${source.title} - ${source.snippet}`).join("\n"),
    }).catch(() => undefined);
  }

  return {
    answer: answerText,
    memory: {
      provider: cogneeAnswer ? "cognee" : "local",
      status: cogneeAnswer ? "available" : "fallback",
      dataset: cogneeAnswer?.dataset ?? cogneeDatasetForUser(userId),
    },
    sources,
    graphPaths: graphResults,
  };
}

function rankContext(question: string, items: ContextItem[]): ContextItem[] {
  const terms = new Set(question.toLowerCase().match(/[a-z0-9_-]{3,}/g) ?? []);
  return items
    .map((item) => {
      const haystack = `${item.title} ${item.summary ?? ""} ${item.raw_text}`.toLowerCase();
      const score = [...terms].reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0);
      return { item, score };
    })
    .sort((a, b) => b.score - a.score || b.item.updated_at.localeCompare(a.item.updated_at))
    .map(({ item }) => item);
}

function synthesizeAnswer(question: string, items: ContextItem[]): string {
  if (items.length === 0) {
    return "I do not have enough connected context yet. Connect Slack, Gmail, or Drive, then build the brain.";
  }

  const sourceList = items
    .slice(0, 3)
    .map((item) => `${item.source}: ${item.title}`)
    .join("; ");
  const facts = items
    .slice(0, 3)
    .map((item) => item.summary ?? item.raw_text)
    .join(" ");

  return `Based on the connected context for "${question}", the strongest evidence comes from ${sourceList}. ${facts.slice(0, 520)}`;
}
