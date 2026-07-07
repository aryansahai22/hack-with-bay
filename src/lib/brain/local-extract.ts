const STOP_WORDS = new Set([
  "about",
  "after",
  "again",
  "also",
  "because",
  "before",
  "being",
  "between",
  "could",
  "from",
  "have",
  "into",
  "that",
  "their",
  "there",
  "these",
  "they",
  "this",
  "with",
  "would",
  "your",
]);

export function localExtract(text: string): {
  summary: string;
  entities: string[];
  relationships: Array<{ from: string; type: string; to: string; confidence: number }>;
} {
  const clean = text.replace(/\s+/g, " ").trim();
  const words = clean.match(/[A-Za-z][A-Za-z0-9_-]+/g) ?? [];
  const entities = [...new Set(words.filter((word) => /^[A-Z][A-Za-z0-9_-]{2,}$/.test(word)))].slice(0, 10);
  const topics = [...new Set(words.map((word) => word.toLowerCase()).filter((word) => word.length > 5 && !STOP_WORDS.has(word)))].slice(0, 6);
  const summary = clean.length > 220 ? `${clean.slice(0, 217)}...` : clean;

  const relationships = entities.slice(0, 4).flatMap((entity) =>
    topics.slice(0, 3).map((topic) => ({
      from: entity,
      type: "ABOUT",
      to: topic,
      confidence: 0.62,
    })),
  );

  return { summary, entities: [...entities, ...topics], relationships };
}
