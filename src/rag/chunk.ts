export type Chunk = { source: string; index: number; content: string };

export function chunkText(
  source: string,
  text: string,
  maxChars = 1000,
): Chunk[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: Chunk[] = [];
  let current: string[] = [];

  for (const paragraph of paragraphs) {
    const currentLength = current.join("\n\n").length;

    // Would adding this paragraph make the chunk too long?
    if (current.length > 0 && currentLength + paragraph.length > maxChars) {
      chunks.push({
        source,
        index: chunks.length,
        content: current.join("\n\n"),
      });
      current = [current[current.length - 1]]; // overlap: carry the last paragraph over
    }

    current.push(paragraph);
  }

  // Save whatever is left
  if (current.length > 0) {
    chunks.push({
      source,
      index: chunks.length,
      content: current.join("\n\n"),
    });
  }

  return chunks;
}
