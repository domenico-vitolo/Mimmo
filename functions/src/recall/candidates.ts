import type { Timestamp } from 'firebase-admin/firestore';
import { config } from '@mimmo/shared/config';
import type { ItemCard, ItemContent, ItemType } from '@mimmo/shared/types/item';
import { db } from '../lib/admin';

/** One candidate as the answer prompt sees it (TDD §9.1 step 6). */
export interface Candidate {
  /** Short reference used in the prompt and the model's JSON: S1, S2… */
  ref: string;
  itemId: string;
  type: ItemType;
  createdAt: Date | null;
  title?: string;
  summary?: string;
  entities: ItemCard['entities'];
  link?: string;
  /** Notes: the full text (capped later). Others: their own text. */
  text: string;
}

/** The item's text for the prompt: the note itself, or extracted/owner text. */
function textOf(type: ItemType, content: ItemContent | undefined): string {
  if (!content) return '';
  if (type === 'note') return [content.noteText, content.ownerText].filter(Boolean).join('\n\n');
  return content.extractedText || content.ownerText || '';
}

/**
 * Loads the cards and full texts of the fused ids, in order. Ids whose card is gone
 * (deleted while the index lagged) are skipped.
 */
export async function loadCandidates(ids: string[]): Promise<Candidate[]> {
  if (!ids.length) return [];
  const items = db.collection('items');
  const snaps = await db.getAll(
    ...ids.flatMap((id) => [items.doc(id), items.doc(id).collection('content').doc('main')]),
  );
  const out: Candidate[] = [];
  ids.forEach((itemId, i) => {
    const card = snaps[i * 2]!.data() as ItemCard<Timestamp> | undefined;
    if (!card) return;
    const content = snaps[i * 2 + 1]!.data() as ItemContent | undefined;
    out.push({
      ref: `S${out.length + 1}`,
      itemId,
      type: card.type,
      createdAt: card.createdAt?.toDate?.() ?? null,
      ...(card.title ? { title: card.title } : {}),
      ...(card.summary ? { summary: card.summary } : {}),
      entities: card.entities ?? [],
      ...(card.sourceUrl ? { link: card.sourceUrl } : {}),
      text: textOf(card.type, content),
    });
  });
  return out;
}

const TYPE_NAME: Record<ItemType, string> = {
  note: 'Note (the owner’s own words)',
  instagram_reel: 'Instagram reel',
  instagram_post: 'Instagram post',
  tiktok: 'TikTok',
  youtube: 'YouTube video',
  pdf: 'PDF',
  image: 'Photo',
  link: 'Web article',
};

const dateText = (d: Date | null) =>
  d
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone: config.timeZone,
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(d)
    : 'unknown date';

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max).trimEnd()} […]` : text;

/** One candidate block of the prompt (TDD §9.1: notes up to 4,000 chars, others 1,500). */
export function candidateBlock(c: Candidate): string {
  const lines = [`[${c.ref}] ${TYPE_NAME[c.type]} · saved ${dateText(c.createdAt)}`];
  lines.push(`Title: ${c.title ?? '(none)'}`);
  if (c.type === 'note') {
    lines.push(`Text:\n${cut(c.text, config.recallNoteChars)}`);
    return lines.join('\n');
  }
  if (c.summary) lines.push(`Summary: ${c.summary}`);
  if (c.entities.length) {
    const names = c.entities.map((e) =>
      e.details ? `${e.name} (${e.kind}, ${e.details})` : `${e.name} (${e.kind})`,
    );
    lines.push(`Mentions: ${names.join('; ')}`);
  }
  if (c.link) lines.push(`Link: ${c.link}`);
  if (c.text) lines.push(`Text:\n${cut(c.text, config.recallTextChars)}`);
  return lines.join('\n');
}
