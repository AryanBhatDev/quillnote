import { Database } from "bun:sqlite";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** The collection sizes every benchmark uses. */
export const SIZES = [500, 5_000, 10_000] as const;

/** A note as Quillnote 0.2 stores it. */
export interface BenchNote {
  id: string;
  title: string;
  body: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export type Format = "json" | "sqlite";

/** A word that only the notes in `rareNotes` contain, in their bodies and never in a title. */
export const RARE_WORD = "zephyrine";
/** The most common word: nearly every body has it, so it is the most work a one-word search can ask for. */
export const COMMON_WORD = "the";

/** Which notes contain RARE_WORD. */
export const rareNotes = (count: number): number[] => [0.1, 0.5, 0.9].map((part) => Math.floor(count * part));

/** Text that only note `index` contains. It is the body's first line, so seeing it means the body is on screen. */
export const bodyMark = (index: number): string => `Ref-${String(index).padStart(5, "0")}`;

/** About 100 KB: the last note, so one key reaches it. Every 50th note is about 20 KB; the rest are 0.3-4 KB. */
function bodySize(index: number, count: number, random: () => number): number {
  if (index === count - 1) return 100_000;
  if (index % 50 === 25) return 20_000;
  // Skewed towards short notes, as real collections are.
  return 300 + Math.floor(3_700 * random() ** 2);
}

/**
 * Note `index` of a `count`-note collection; 0 is the most recently edited.
 * It depends on nothing but its arguments, so any note can be made on its own.
 */
export function noteAt(index: number, count: number): BenchNote {
  const random = generator(index + 1);
  const pick = (words: readonly string[]) => words[Math.floor(random() * words.length)]!;
  const title = `${capital(pick(ADJECTIVES))} ${pick(NOUNS)} ${String(index).padStart(5, "0")}`;
  const size = bodySize(index, count, random);
  const rare = rareNotes(count).includes(index);

  const lines = [`${bodyMark(index)} ${sentence(random)}`];
  let length = lines[0]!.length;
  while (length < size) {
    const line = nextLine(random, lines.length);
    lines.push(line);
    length += line.length + 1;
  }
  if (rare) lines.splice(1, 0, "", `The ${RARE_WORD} jar is on the top shelf.`);

  const edited = Date.UTC(2026, 0, 1) - index * 7 * 60_000;
  return {
    id: (index + 1).toString(36).padStart(6, "0"),
    title,
    body: lines.join("\n"),
    tags: Array.from(new Set(Array.from({ length: Math.floor(random() * 4) }, () => pick(TAGS)))),
    createdAt: new Date(edited - Math.floor(random() * 90) * 86_400_000).toISOString(),
    updatedAt: new Date(edited).toISOString(),
  };
}

/** Writes the collection into `dir` as a 0.2 notes file and returns the file's path. */
export async function writeCollection(dir: string, count: number, format: Format): Promise<string> {
  await mkdir(dir, { recursive: true });
  const notes = Array.from({ length: count }, (_, index) => noteAt(index, count));
  if (format === "json") {
    const path = join(dir, "notes.json");
    await writeFile(path, `${JSON.stringify({ version: 1, notes }, null, 2)}\n`);
    return path;
  }
  const path = join(dir, "notes.db");
  const db = new Database(path, { create: true });
  // The table and version apps/cli/src/store/sqlite.ts creates.
  db.exec(`
    CREATE TABLE notes (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      tags TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    PRAGMA user_version = 1;
  `);
  const insert = db.prepare("INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?)");
  db.transaction(() => {
    for (const n of notes) insert.run(n.id, n.title, n.body, JSON.stringify(n.tags), n.createdAt, n.updatedAt);
  })();
  insert.finalize();
  db.close();
  return path;
}

/** mulberry32: small, fast and the same on every platform. Never Math.random, or collections would differ. */
export function generator(seed: number): () => number {
  let state = Math.imul(seed, 0x9e3779b1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);

/** Markdown of the kinds people write, plus some accents, wide characters and emoji. */
function nextLine(random: () => number, line: number): string {
  const kind = random();
  if (line % 9 === 3) return `## ${capital(word(random))} ${word(random)}`;
  if (kind < 0.12) return `- [${random() < 0.5 ? "x" : " "}] ${sentence(random)}`;
  if (kind < 0.3) return `- ${sentence(random)}`;
  if (kind < 0.33) return `> ${sentence(random)} ☕️ café, 東京 and 👩‍💻`;
  if (kind < 0.36) return `\`const ${word(random)} = "${word(random)}";\``;
  if (kind < 0.5) return "";
  return Array.from({ length: 1 + Math.floor(random() * 4) }, () => sentence(random)).join(" ");
}

function sentence(random: () => number): string {
  const words = Array.from({ length: 5 + Math.floor(random() * 10) }, () => (random() < 0.35 ? glue(random) : word(random)));
  return `${capital(words.join(" "))}.`;
}

const GLUE = "the the the of and to in a is for that with on it as was by at from".split(" ");
const glue = (random: () => number) => GLUE[Math.floor(random() * GLUE.length)]!;

/** 20,000 made-up words, with low ones far more common, so the search index has a realistic spread. */
const VOCABULARY = makeVocabulary(20_000);
const word = (random: () => number) => VOCABULARY[Math.floor(VOCABULARY.length ** random()) - 1]!;

function makeVocabulary(size: number): string[] {
  const random = generator(20_261_222);
  const starts = "b c d f g h j k l m n p r s t v w br ch cl dr fl gr pl pr sh st th tr".split(" ");
  const middles = "a e i o u ai ea oo ou".split(" ");
  const ends = "n r s t l m nd st ck ng".split(" ");
  const pick = (parts: string[]) => parts[Math.floor(random() * parts.length)]!;
  const words = new Set<string>();
  while (words.size < size) {
    let made = "";
    for (let part = 1 + Math.floor(random() * 3); part > 0; part--) made += pick(starts) + pick(middles);
    words.add(made + pick(ends));
  }
  return [...words];
}

const ADJECTIVES = "quiet amber narrow early second broken folded distant plain silver open heavy hollow bright winter paper".split(" ");
const NOUNS = "harbour ledger recipe meeting garden outline journey manual window letter budget lesson station engine market draft".split(" ");
const TAGS = "work home ideas reading travel recipes work/api work/design health music".split(" ");
