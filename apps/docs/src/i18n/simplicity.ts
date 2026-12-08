/**
 * Lightweight docs simplicity linter (CLAUDE.md "Keep the docs simple").
 *
 * Enforces plain, concise prose and small examples over
 * `apps/docs/src/content/docs/**\/*.mdx` and `apps/docs/src/examples/**`:
 * - Max prose sentence length: 35 words
 * - Small banned-words list (EN + ES filler and jargon)
 * - Max fenced code block length: 55 lines (current worst: 54 in date-picker.mdx)
 * - Max live example file length: 150 lines (current worst: 147 in date-picker/views/solid.tsx)
 */

export const MAX_SENTENCE_WORDS = 35;
export const MAX_FENCED_CODE_LINES = 55;
export const MAX_EXAMPLE_FILE_LINES = 150;

export const BANNED_WORDS = [
  "simply",
  "obviously",
  "basically",
  "easily",
  "effortlessly",
  "straightforward",
  "leverage",
  "utilize",
  "facilitate",
  "seamless",
  "seamlessly",
  "robust",
  "powerful",
  "intuitive",
  "comprehensive",
  "paradigm",
  "synergy",
  "in order to",
  "please note",
  "it is worth noting",
  "needless to say",
  "simplemente",
  "obviamente",
  "básicamente",
  "fácilmente",
  "sencillamente",
  "intuitivo",
  "intuitiva",
  "robusto",
  "robusta",
  "potente",
] as const;

export interface SimplicityPage {
  /** Path relative to repo or content dir, used in diagnostics. */
  id: string;
  /** Raw MDX/Markdown content. */
  content: string;
}

export interface SimplicityExample {
  /** Path relative to repo or examples dir, used in diagnostics. */
  id: string;
  /** Raw source content. */
  content: string;
}

export type SimplicityIssueRule =
  | "sentence-too-long"
  | "banned-word"
  | "code-block-too-long"
  | "example-too-long";

export interface SimplicityIssue {
  id: string;
  line: number;
  rule: SimplicityIssueRule;
  message: string;
}

export interface SimplicityOptions {
  maxSentenceWords?: number;
  maxFencedCodeLines?: number;
  maxExampleFileLines?: number;
  bannedWords?: readonly string[];
}

export interface SimplicityResult {
  ok: boolean;
  checkedPages: number;
  checkedExamples: number;
  issues: SimplicityIssue[];
}

interface ProseParagraph {
  line: number;
  text: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isNonProseLine(trimmed: string): boolean {
  if (!trimmed) return true;
  if (/^(?:import|export)\s/.test(trimmed)) return true;
  if (/^#{1,6}\s/.test(trimmed)) return true;
  if (/^\|/.test(trimmed)) return true;
  if (/^[-*_]{3,}$/.test(trimmed)) return true;
  if (/^<[A-Z][\w.]*/.test(trimmed) || /^<\/[A-Z][\w.]*>/.test(trimmed)) return true;
  if (/^\/>$/.test(trimmed) || /^[{}[\](),;]+$/.test(trimmed)) return true;
  if (/^\w+=\{/.test(trimmed) || /^\w+="[^"]*"\s*\/?>?$/.test(trimmed)) return true;
  return false;
}

function scanMdxBlocks(content: string): {
  paragraphs: ProseParagraph[];
  fencedBlocks: Array<{ line: number; length: number }>;
} {
  const lines = content.split(/\r?\n/);
  let i = 0;

  // Skip YAML frontmatter if present at the top of the file.
  if (lines[0]?.trim() === "---") {
    i = 1;
    while (i < lines.length && lines[i]!.trim() !== "---") i += 1;
    i += 1;
  }

  const paragraphs: ProseParagraph[] = [];
  const fencedBlocks: Array<{ line: number; length: number }> = [];
  let inFence = false;
  let fenceStart = 0;
  let fenceLines = 0;
  let currentPara: ProseParagraph | null = null;

  const flushPara = () => {
    if (currentPara) {
      paragraphs.push(currentPara);
      currentPara = null;
    }
  };

  for (; i < lines.length; i++) {
    const lineNum = i + 1;
    const raw = lines[i]!;
    const trimmed = raw.trim();

    if (/^```/.test(trimmed)) {
      flushPara();
      if (!inFence) {
        inFence = true;
        fenceStart = lineNum;
        fenceLines = 0;
      } else {
        fencedBlocks.push({ line: fenceStart, length: fenceLines });
        inFence = false;
      }
      continue;
    }

    if (inFence) {
      fenceLines += 1;
      continue;
    }

    if (isNonProseLine(trimmed)) {
      flushPara();
      continue;
    }

    // List items start their own prose unit so bullet points don't merge into one giant sentence.
    const isListItem = /^(?:[-*+]|\d+\.)\s+/.test(trimmed);
    const cleanedLine = trimmed.replace(/^(?:[-*+]|\d+\.)\s+/, "");
    if (isListItem) {
      flushPara();
      currentPara = { line: lineNum, text: cleanedLine };
    } else if (currentPara) {
      currentPara.text += ` ${cleanedLine}`;
    } else {
      currentPara = { line: lineNum, text: cleanedLine };
    }
  }

  flushPara();
  return { paragraphs, fencedBlocks };
}

function cleanProseForSentences(text: string): string {
  return text
    .replace(/`[^`]+`/g, "CODE")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanProseForBannedWords(text: string): string {
  return text
    .replace(/`[^`]+`/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_~]/g, "");
}

function compileBannedPatterns(words: readonly string[]): Array<{ word: string; re: RegExp }> {
  return words.map((word) => ({
    word,
    // Unicode-aware word boundaries so accented Spanish words match accurately.
    re: new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(word)}(?![\\p{L}\\p{N}_])`, "iu"),
  }));
}

export function checkDocsSimplicity(
  pages: readonly SimplicityPage[],
  examples: readonly SimplicityExample[] = [],
  options: SimplicityOptions = {},
): SimplicityResult {
  const maxSentenceWords = options.maxSentenceWords ?? MAX_SENTENCE_WORDS;
  const maxFencedCodeLines = options.maxFencedCodeLines ?? MAX_FENCED_CODE_LINES;
  const maxExampleFileLines = options.maxExampleFileLines ?? MAX_EXAMPLE_FILE_LINES;
  const bannedPatterns = compileBannedPatterns(options.bannedWords ?? BANNED_WORDS);

  const issues: SimplicityIssue[] = [];

  for (const page of pages) {
    const { paragraphs, fencedBlocks } = scanMdxBlocks(page.content);

    for (const block of fencedBlocks) {
      if (block.length > maxFencedCodeLines) {
        issues.push({
          id: page.id,
          line: block.line,
          rule: "code-block-too-long",
          message: `fenced code block has ${block.length} lines (max ${maxFencedCodeLines})`,
        });
      }
    }

    for (const para of paragraphs) {
      const sentenceText = cleanProseForSentences(para.text);
      for (const sentence of sentenceText.split(/(?<=[.!?])\s+/)) {
        const words = sentence.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
        if (words.length > maxSentenceWords) {
          const preview = sentence.length > 90 ? `${sentence.slice(0, 87)}...` : sentence;
          issues.push({
            id: page.id,
            line: para.line,
            rule: "sentence-too-long",
            message: `sentence has ${words.length} words (max ${maxSentenceWords}): "${preview}"`,
          });
        }
      }

      const bannedText = cleanProseForBannedWords(para.text);
      for (const { word, re } of bannedPatterns) {
        if (re.test(bannedText)) {
          issues.push({
            id: page.id,
            line: para.line,
            rule: "banned-word",
            message: `avoid filler/jargon word "${word}" — use plain, direct wording`,
          });
        }
      }
    }
  }

  for (const example of examples) {
    const trimmed = example.content.trimEnd();
    const lines = trimmed ? trimmed.split(/\r?\n/).length : 0;
    if (lines > maxExampleFileLines) {
      issues.push({
        id: example.id,
        line: 1,
        rule: "example-too-long",
        message: `example file has ${lines} lines (max ${maxExampleFileLines}) — keep one idea per example`,
      });
    }
  }

  return {
    ok: issues.length === 0,
    checkedPages: pages.length,
    checkedExamples: examples.length,
    issues,
  };
}
