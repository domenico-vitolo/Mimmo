/**
 * Every tunable value lives here (TDD §4). Later milestones add model IDs,
 * retrieval sizes, thresholds and retry timings.
 */
export const config = {
  /** Cloud Functions, Firestore and Cloud Tasks region (TDD D1). */
  region: 'europe-west1',
  /** Owner's time zone: dates in server messages ("Already saved on 3 Dec"). */
  timeZone: 'Europe/Rome',
  /** Largest file accepted, in bytes (TDD D6). Mirrored in storage rules. */
  maxFileBytes: 25 * 1024 * 1024,
  /** Most files in one save (several photos become one item, D9). */
  maxFilesPerItem: 10,
  /** Longest text accepted in one save, in characters. */
  maxTextChars: 100_000,
  /** File types accepted (TDD §6.2). Mirrored in storage rules. */
  acceptedMimes: [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/heic',
    'image/heif',
    'image/webp',
  ],
  /** Characters of a note kept on the card for Home/Library rows (TDD §5.1). */
  previewChars: 200,
  /** How long to wait when resolving a TikTok short link, in ms (TDD §6.3). */
  shortLinkTimeoutMs: 5000,
  /** Separator between the owner's earlier text and text added later (TDD §6.7). */
  addedTextSeparator: '\n\n',
  /** Longest title the owner may type on the item page (M6). */
  maxOwnerTitleChars: 200,
  /** Rows shown under "Recently saved" on Home (MASTER §3.1). */
  recentItems: 3,

  // ── AI processing (TDD §7, §13) ──
  /** Generation model; confirmed on the live models list 2026-12-09. */
  generationModel: 'gemini-3.5-flash-lite',
  /** Used when the main model answers 503 "high demand" (seen live on the free tier, 2026-12-09). */
  generationFallbackModel: 'gemini-3.1-flash-lite',
  /** Waits before re-trying a 503 inside one task, in ms. */
  overloadRetryMs: [2_000, 6_000],
  /** Embedding model and vector size (TDD §5.3, §7.4). */
  embeddingModel: 'gemini-embedding-2',
  embeddingDims: 768,
  /** Gemini request timeout, in ms. */
  geminiTimeoutMs: 240_000, // long enough for a scan's transcription (M5 review)
  /** Characters of the main text sent to the generation call (TDD §7.1 PDFs). */
  generationInputChars: 30_000,
  /** Characters of the main text in the embedding input (TDD §7.4). */
  embeddingInputChars: 6_000,
  /** Most search terms kept per item (TDD §5.3). */
  maxSearchTerms: 40,
  /** Longest AI title, in characters (TDD §7.2). */
  maxTitleChars: 80,
  /** Topics per item (TDD §5.1). */
  maxTopicsPerItem: 3,
  /** Attempts before an item becomes `failed` (TDD §7.5, D12). */
  maxAttempts: 3,
  /** Wait after a quota error before `retryQueued` tries again, in ms (TDD §7.5). */
  quotaRetryMs: 25 * 60 * 1000, // < the 30-min sweep interval, so the item is due at the next run
  /** Items re-enqueued per `retryQueued` run (TDD §7.5). */
  retryBatch: 10,
  /** A multi-image share with no new part for this long is finished as is (TDD §7.5). */
  stalledShareMs: 10 * 60 * 1000,
  /** A `processing` item untouched this long lost its task: enqueue it again (M4 safety net + backfill). */
  stalledProcessingMs: 60 * 60 * 1000,
  /** Restarts of a run that keeps losing its task (crash, timeout) before it is `failed`. */
  maxStalls: 3,
  /** Most `processing` items `retryQueued` looks at per run. */
  stalledScanMax: 500,
  /** Web page fetch for links (TDD §7.1). */
  pageTimeoutMs: 10_000,
  pageMaxBytes: 5 * 1024 * 1024,
  /** Shortest article text Readability must find before og: tags are used instead. */
  minArticleChars: 200,

  // ── Files: photos, PDFs, YouTube (TDD §7.1, M5) ──
  /** Longest side of the stored thumbnail, in px (TDD §5.8). */
  thumbPx: 400,
  /** Longest side of a photo sent to Gemini, in px (TDD §7.1). */
  modelImagePx: 1600,
  /** JPEG quality of thumbnails, images sent to Gemini, and HEIC → JPEG conversions. */
  jpegQuality: 82,
  /** A PDF with fewer text characters than this per page has no real text layer: it's a scan. */
  minPdfCharsPerPage: 50,
  /** Scanned PDFs up to this size go inline; larger ones through the Gemini Files API. */
  inlinePdfMaxBytes: 15 * 1024 * 1024,
  /** How long to wait for an uploaded file to become ready in the Gemini Files API, in ms. */
  geminiFileReadyMs: 60_000,

  // ── Recall (TDD §9, M7) ──
  /** Longest question accepted, in characters. */
  maxQuestionChars: 2_000,
  /** Results kept from each retrieval route: meaning, words, topic (TDD §9.1). */
  recallRouteTop: 25,
  /** Rows read per words/topic query before ranking them in memory. */
  recallRouteScan: 200,
  /** Most question terms in the words query (Firestore `array-contains-any` allows 30). */
  recallMaxTerms: 30,
  /** Reciprocal rank fusion constant (TDD §9.1). */
  rrfK: 60,
  /** Candidates given to the model after fusion (TDD §9.1). */
  recallCandidates: 20,
  /** Characters of a note's text in the answer prompt (TDD §9.1). */
  recallNoteChars: 4_000,
  /** Characters of other items' text in the answer prompt (TDD §9.1). */
  recallTextChars: 1_500,
  /** How long the topic list is cached per function instance, in ms (TDD §9.1). */
  topicCacheMs: 5 * 60 * 1000,
  /** Answer stream timeout, in ms. */
  recallTimeoutMs: 90_000, // per model attempt; the function itself allows 180 s
  /** Most "closest" items when nothing matches (TDD §9.2). */
  maxClosest: 3,
  /** Sources shown under an answer before "Show more" (D7). */
  sourcesShown: 10,
  /** Earlier chat messages given to the answer call on a follow-up (TDD §9.2, M8). */
  recallHistoryMessages: 6,
  /** Newest messages read to find them (failed answers are skipped). */
  recallHistoryScan: 20,
  /** Most of the previous answer's sources always added to a follow-up's candidates (TDD §9.1 step 5). */
  recallFollowupSources: 10,

  // ── Weekly topic tidy-up (TDD §8, M9) ──
  /** When `tidyTopics` runs (Cloud Scheduler syntax, owner's time zone). */
  tidySchedule: 'every sunday 03:00',
  /** Item titles shown per topic to the tidy-up model (TDD §8 step 1). */
  tidySampleTitles: 5,
  /** A top-level topic with more direct items than this and no subtopics shows all its titles (split candidate). */
  tidySplitOver: 25,
  /** Most titles listed for one topic, even a big one (keeps the prompt bounded). */
  tidyMaxTitles: 300,
  /** Fewest items a new subtopic from a split must get (one-item subtopics are clutter). */
  tidyMinSubtopicItems: 2,
  /** Longest topic name the tidy-up may write, in characters and words. */
  tidyMaxNameChars: 40,
  tidyMaxNameWords: 4,
} as const;
