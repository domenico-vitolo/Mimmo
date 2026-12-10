/**
 * Live recall smoke test (M7, plan §3.3): the real answer prompt and Gemini stream on
 * hand-made candidates, without Firestore — one streamed generation per case, plus
 * one query embedding to confirm the query format is accepted. M8 adds follow-ups
 * (earlier messages as turns) and their expected sources.
 * Run: node functions/scripts/run-smoke.mjs recall [case name part]  (needs GEMINI_API_KEY)
 */
import { config } from '@mimmo/shared/config';
import { realGemini } from '../src/lib/gemini';
import type { Candidate } from '../src/recall/candidates';
import type { PastMessage } from '../src/recall/history';
import { recallRequest } from '../src/recall/prompt';
import { queryEmbeddingText } from '../src/recall/retrieve';
import { SourcesSplitter, parseSources } from '../src/recall/sourcesSplitter';

const day = (d: number) => new Date(Date.UTC(2026, 10, d, 10));
const base = { entities: [] as Candidate['entities'] };

const reels: Candidate[] = [
  {
    ...base,
    ref: 'S1',
    itemId: 'reelVienna',
    type: 'instagram_reel',
    createdAt: day(28),
    title: 'Best Konditoreien in Vienna',
    summary: 'A reel about three classic Viennese pastry shops and what to order.',
    entities: [
      { kind: 'place', name: 'Café Demel', details: 'Vienna, Kohlmarkt' },
      { kind: 'place', name: 'Konditorei Oberlaa', details: 'Vienna' },
    ],
    link: 'https://www.instagram.com/reel/abc/',
    text: 'Demel: Sachertorte and Annatorte. Oberlaa: Oberlaa Kranz and macarons. Both are a must in the first district.',
  },
  {
    ...base,
    ref: 'S2',
    itemId: 'reelNaples',
    type: 'instagram_reel',
    createdAt: day(30),
    title: 'Sfogliatella frolla o riccia?',
    summary: 'Un reel sulla migliore sfogliatella di Napoli.',
    entities: [{ kind: 'place', name: 'Pasticceria Mary', details: 'Napoli, Galleria Umberto I' }],
    link: 'https://www.instagram.com/reel/def/',
    text: 'Da Mary in Galleria Umberto la sfogliatella riccia è appena sfornata, costa 2 euro.',
  },
  {
    ...base,
    ref: 'S3',
    itemId: 'linkRunning',
    type: 'link',
    createdAt: day(12),
    title: 'How to start running after 30',
    summary: 'Beginner running plan: three short runs a week.',
    link: 'https://example.com/running',
    text: 'Start with run-walk intervals.',
  },
];

const notes: Candidate[] = [
  {
    ...base,
    ref: 'S1',
    itemId: 'n1',
    type: 'note',
    createdAt: day(2),
    title: 'Doubt and faith',
    text: 'Doubt is not the opposite of faith. It is part of it — I keep coming back to this when I think about God.',
  },
  {
    ...base,
    ref: 'S2',
    itemId: 'n2',
    type: 'note',
    createdAt: day(14),
    title: 'Dio nelle piccole cose',
    text: 'Forse Dio sta nei gesti piccoli: fare il caffè a qualcuno, tenere aperta una porta.',
  },
  {
    ...base,
    ref: 'S3',
    itemId: 'n3',
    type: 'note',
    createdAt: day(20),
    title: 'Shopping list',
    text: 'Milk, eggs, flour, coffee.',
  },
];

const english: Candidate[] = [
  {
    ...base,
    ref: 'S1',
    itemId: 'pdfSleep',
    type: 'pdf',
    createdAt: day(5),
    title: 'Light exposure and sleep timing (paper)',
    summary:
      'A study showing that 30 minutes of morning daylight advances sleep onset by about 20 minutes.',
    text: 'Participants exposed to morning light fell asleep earlier and reported better sleep quality.',
  },
  reels[2]!,
];

const answered = (q: string, text: string, sourceItemIds: string[]): PastMessage[] => [
  { role: 'user', text: q },
  { role: 'assistant', text, match: 'direct', sourceItemIds, closestItemIds: [] },
];

const cases: {
  name: string;
  q: string;
  cands: Candidate[];
  history?: PastMessage[];
  expect?: string[];
}[] = [
  { name: 'pastry', q: 'Recall me if I have some good pastry shops saved', cands: reels },
  { name: 'god', q: 'Recall my thoughts about god', cands: notes },
  { name: 'italian', q: 'Cosa ho salvato sul sonno e la luce del mattino?', cands: english },
  { name: 'none', q: 'Do I have any lasagna recipes?', cands: reels },
  {
    name: 'naples',
    q: 'only the ones in Naples',
    cands: reels,
    history: answered(
      'Recall me if I have some good pastry shops saved',
      'You saved three pastry shops:\n- **Café Demel** (Vienna)\n- **Konditorei Oberlaa** (Vienna)\n- **Pasticceria Mary** (Naples)',
      ['reelVienna', 'reelNaples'],
    ),
    expect: ['reelNaples'],
  },
  {
    name: 'second',
    q: 'show me the second note in full',
    cands: notes,
    history: answered(
      'Recall my thoughts about god',
      'You wrote two notes about God: one on doubt being part of faith, one on finding God in small gestures.',
      ['n1', 'n2'],
    ),
    expect: ['n2'],
  },
];

const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error('Set GEMINI_API_KEY');
const gemini = realGemini(key);
const only = process.argv[2];

if (!only) {
  const v = await gemini.embed(queryEmbeddingText('pastry shops'));
  console.log(`query embedding: ${v.length} values`);
}

for (const c of cases.filter((x) => !only || x.name.includes(only))) {
  const t0 = Date.now();
  const splitter = new SourcesSplitter();
  let shown = '';
  let first = 0;
  for await (const piece of gemini.streamText(recallRequest(c.q, c.cands, c.history))) {
    first ||= Date.now() - t0;
    shown += splitter.push(piece);
  }
  const end = splitter.end();
  shown += end.rest;
  const refs = new Map(c.cands.map((x) => [x.ref, x.itemId]));
  const parsed = parseSources(end.tail, refs, config.maxClosest);
  console.log(`\n=== ${c.name}: ${c.q}  (first text ${first} ms, total ${Date.now() - t0} ms)`);
  console.log(shown.trim());
  console.log('→', JSON.stringify(parsed), shown.includes('<<<') ? '!! delimiter leaked' : '');
  if (c.expect && JSON.stringify(parsed.sources) !== JSON.stringify(c.expect)) {
    console.log(`!! expected sources ${JSON.stringify(c.expect)}`);
  }
}
