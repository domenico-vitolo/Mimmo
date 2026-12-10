/**
 * Live smoke test (plan §3.3): runs the real prompt, schema and Gemini on fixtures
 * without touching Firestore or Storage — one generation + one embedding call each.
 * M4 text fixtures + M5 files (book cover, text PDF, scanned PDF, short YouTube video).
 * Run: node functions/scripts/run-smoke.mjs [fixture name part]  (needs GEMINI_API_KEY in the environment)
 */
import type { ItemCard, ItemContent, ItemFile } from '@mimmo/shared/types/item';
import { buildSearchTerms } from '@mimmo/shared/text/terms';
import { realGemini } from '../src/lib/gemini';
import type { FileStore } from '../src/processing/inputs/files';
import { prepareInput } from '../src/processing/inputs/prepare';
import { embeddingText } from '../src/processing/processItem';
import { buildRequest } from '../src/processing/prompt';
import { parseGeneration } from '../src/processing/schema';
import { bookCover, pageImage, scannedPdf, textPdf } from '../test/fixtures';

const card = (over: Partial<ItemCard>): ItemCard =>
  ({
    status: 'processing',
    titleSetByOwner: false,
    entities: [],
    topicIds: [],
    files: [],
    proc: {},
    ...over,
  }) as ItemCard;

const file = (path: string, kind: 'image' | 'pdf', mime: string): ItemFile => ({
  path,
  kind,
  mime,
  size: 1,
  sha256: 'x',
  name: path,
});

const memory: Record<string, Buffer> = {
  'cover.jpg': await bookCover(),
  'paper.pdf': textPdf(
    [
      'Sleep and memory consolidation',
      'Abstract. We review evidence that slow-wave sleep and sleep spindles support',
      'the consolidation of declarative memories. Hippocampal replay during non-REM',
      'sleep reactivates recently encoded experiences, strengthening neocortical traces.',
      'Targeted memory reactivation with sounds or odours during sleep improves recall,',
      'while sleep deprivation impairs the encoding of new information the next day.',
    ],
    'Sleep and memory consolidation: a review',
  ),
  'scan.pdf': await scannedPdf(
    await pageImage([
      'CONTRATTO DI LOCAZIONE',
      'Tra il Sig. Mario Rossi (locatore) e la Sig.ra Anna Bianchi (conduttrice)',
      'si conviene la locazione dell’appartamento in Via Roma 12, Bologna,',
      'per la durata di quattro anni a partire dal 1 marzo 2027.',
      'Canone mensile: 850 euro, da versare entro il giorno 5 di ogni mese.',
    ]),
  ),
};
const store: FileStore = {
  read: async (p) => memory[p]!,
  write: async () => undefined,
};

const fixtures: { name: string; card: ItemCard; content: ItemContent; expect: string }[] = [
  {
    name: 'Italian note',
    card: card({ type: 'note' }),
    content: {
      noteText:
        'Ricordarmi di provare la torta Sacher da Demel a Vienna, vicino al Graben. Mi hanno detto che la cioccolata calda è ancora meglio di quella del Café Sacher.',
    },
    expect: 'Italian title/summary',
  },
  {
    name: 'English link',
    card: card({ type: 'link', normalizedUrl: 'https://en.wikipedia.org/wiki/Sachertorte' }),
    content: {},
    expect: 'English',
  },
  {
    name: 'German reel',
    card: card({ type: 'instagram_reel', sourceUrl: 'https://www.instagram.com/reel/C0ffee123/' }),
    content: {
      ownerText:
        'Die 3 besten Konditoreien in Wien: 1. Demel am Kohlmarkt – die Annatorte probieren. 2. Café Sperl – klassische Melange. 3. Aida – rosa Kultcafé mit Punschkrapfen.',
    },
    expect: 'English',
  },
  {
    name: 'Book cover photo',
    card: card({ type: 'image', files: [file('cover.jpg', 'image', 'image/jpeg')] }),
    content: {},
    expect: 'title names the book and Daniel Kahneman; book entity',
  },
  {
    name: 'Text PDF',
    card: card({ type: 'pdf', files: [file('paper.pdf', 'pdf', 'application/pdf')] }),
    content: {},
    expect: 'English paper summary; paper entity',
  },
  {
    name: 'Scanned PDF',
    card: card({ type: 'pdf', files: [file('scan.pdf', 'pdf', 'application/pdf')] }),
    content: {},
    expect: 'Italian (lease contract); extractedText = transcription',
  },
  {
    name: 'YouTube short video',
    // "Me at the zoo" (19 s), the first YouTube video: public and stable.
    card: card({ type: 'youtube', normalizedUrl: 'https://youtube.com/watch?v=jNQXAC9IVRw' }),
    content: {},
    expect: 'English summary of the zoo/elephants clip',
  },
];

const topics = [
  { name: 'Pastry shops', parent: null },
  { name: 'Travel', parent: null },
  { name: 'Vienna', parent: 'Travel' },
  { name: 'Books', parent: null },
];

const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error('Set GEMINI_API_KEY');
const gemini = realGemini(key);

const only = process.argv[2];
for (const f of fixtures.filter((x) => !only || x.name.includes(only))) {
  const input = await prepareInput('smoke', f.card, f.content, { gemini, files: store });
  if (input.status !== 'ok') throw new Error(`${f.name}: ${input.status}`);
  const t0 = Date.now();
  const gen = parseGeneration(
    await gemini.generateJson(buildRequest(input.item, topics, input.media)),
  );
  const terms = buildSearchTerms(
    gen.searchTerms,
    gen.entities.map((e) => e.name),
    40,
  );
  const mainText = [input.mainText, gen.extractedText].filter(Boolean).join('\n\n');
  const vector = await gemini.embed(embeddingText(gen, terms, mainText));
  console.log(`\n=== ${f.name} (${Date.now() - t0} ms) ===`);
  console.log(
    JSON.stringify(
      {
        ...gen,
        extractedText: gen.extractedText?.slice(0, 400),
        searchTerms: terms,
        vector: vector.length,
        thumb: input.thumb ? ('url' in input.thumb ? input.thumb.url : 'jpeg') : null,
      },
      null,
      2,
    ),
  );
  console.log(`expect: ${f.expect}`);
}
