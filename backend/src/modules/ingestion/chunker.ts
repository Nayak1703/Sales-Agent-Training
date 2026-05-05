/**
 * Paragraph-aware chunker.
 *
 * We approximate tokens with characters at 4 chars/token (roughly true
 * for English/Hinglish on tiktoken's cl100k_base). MVP doesn't need an
 * exact tokenizer — embedding cost differences are tiny and retrieval
 * quality depends far more on chunk *boundaries* than chunk *size*.
 *
 *  TARGET_CHARS  = 3200  ≈ 800 tokens
 *  OVERLAP_CHARS = 400   ≈ 100 tokens
 *
 * Algorithm: split on `\n\n`, greedily pack paragraphs into a buffer,
 * flush when adding the next paragraph would exceed TARGET. Each new
 * chunk starts with the tail of the previous chunk so we don't lose
 * context across boundaries.
 *
 * Edge cases:
 *  - Empty / whitespace input → returns [].
 *  - A single paragraph longer than TARGET is emitted as its own chunk.
 *    OpenAI's embedding endpoint accepts up to 8191 tokens per input,
 *    so we tolerate one big chunk over splitting mid-sentence.
 */

const TARGET_CHARS = 3200;
const OVERLAP_CHARS = 400;

export interface ChunkOptions {
  targetChars?: number;
  overlapChars?: number;
}

export function chunk(text: string, opts: ChunkOptions = {}): string[] {
  const target = opts.targetChars ?? TARGET_CHARS;
  const overlap = opts.overlapChars ?? OVERLAP_CHARS;

  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  for (const p of paragraphs) {
    const candidate = current ? `${current}\n\n${p}` : p;

    if (candidate.length <= target) {
      current = candidate;
      continue;
    }

    // Adding `p` would overflow. Flush `current` first (if any).
    if (current) {
      chunks.push(current);
      const tail = current.length > overlap ? current.slice(-overlap) : current;
      // Snap the tail to a word boundary so we don't start with half a word.
      const snapped = tail.replace(/^\S*\s+/, "");
      current = `${snapped}\n\n${p}`;
    } else {
      // No `current` — `p` itself is bigger than target. Emit it as one chunk.
      chunks.push(p);
      current = "";
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}
