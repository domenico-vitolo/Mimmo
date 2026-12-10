import type { ItemType } from '@mimmo/shared/types/item';

/** Type labels (MASTER §1 Icons). PDFs say "PDF" until the AI knows it's a paper. */
export const TYPE_LABEL: Record<ItemType, string> = {
  note: 'Note',
  instagram_reel: 'Instagram reel',
  instagram_post: 'Instagram post',
  tiktok: 'TikTok',
  youtube: 'YouTube video',
  pdf: 'PDF',
  image: 'Photo',
  link: 'Web article',
};
