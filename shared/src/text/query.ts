/**
 * Question → search terms for recall (TDD §9.1 steps 3–4). Uses the same
 * normalisation as the items' `searchTerms` and topic keys (terms.ts).
 */
import { normaliseTerm, singular } from './terms';

/** English and Italian words that carry no meaning for search, plus "ask Mimmo" phrasing. */
const STOP_WORDS = new Set(
  `a about above after again all also am an and any are as at be been before being below between both
but by can could did do does doing done down during each else ever every few for from further get got
had has have having he her here hers him his how i if in into is it its itself just know let like
made make many may me might mine more most much must my myself no nor not now of off on once only or
other our ours out over own please quite rather really same say she should show so some such tell
than that the their theirs them then there these they thing things this those through to too under
until up us very want was we were what when where which while who whom whose why will with would yes
yet you your yours anything something everything nothing someone good best nice great saved save
saving recall remember remind find found give list ones one any kind sort lot lots stuff mimmo brain
second

il lo la i gli le un uno una di da del dello della dei degli delle al allo alla ai agli alle dal
dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle con su
per tra fra e ed o od ma se che chi cui non piu meno anche come dove quando quale quali quanto
quanti quanta quante perche cosa mi ti si ci vi ne me te lui lei noi voi loro mio mia miei mie tuo
tua tuoi tue suo sua suoi sue nostro nostra nostri nostre vostro vostra vostri vostre questo questa
questi queste quello quella quelli quelle ho hai ha abbiamo avete hanno avevo aveva sono sei siamo
siete era erano essere avere fare fatto c'e qualche qualcosa niente nulla tutto tutti tutte molto
molti molte poco tanto ogni altro altri altre gia ancora solo sempre mai bene buono buoni buona
buone ricordami ricorda ricordi ricordo salvato salvati salvata salvate salvo trova trovami dimmi
mostrami fammi elenca cerca cercami vedere sapere voglio vorrei puoi potresti`
    .split(/\s+/)
    .filter(Boolean),
);

/** Normalised words of the question, stop-words removed, in order. */
export function questionWords(question: string): string[] {
  return normaliseTerm(question)
    .split(' ')
    .map((w) => w.replace(/^[a-z]{1,4}'/, '')) // l'aquila → aquila, dell'arte → arte
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

/**
 * Terms for `searchTerms array-contains-any` (TDD §9.1 step 3): the words, their
 * singular forms, then two-word phrases ("pastry shop"), at most `max`.
 */
export function questionTerms(question: string, max: number): string[] {
  const words = questionWords(question);
  const out = new Set<string>();
  for (const w of words) out.add(w);
  for (const w of words) out.add(singular(w));
  for (let i = 0; i + 1 < words.length; i++) {
    out.add(`${words[i]} ${words[i + 1]}`);
    out.add(`${singular(words[i]!)} ${singular(words[i + 1]!)}`);
  }
  return [...out].slice(0, max);
}

/** True for words search ignores (used to compare topic names with questions). */
export function isStopWord(word: string): boolean {
  return STOP_WORDS.has(word);
}
