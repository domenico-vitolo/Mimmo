// Test files made on the fly (no binaries in the repo): photos via sharp, PDFs written by hand.
import sharp from 'sharp';

/** A small PDF from raw objects (1-based, in order); writes the xref table. */
function pdf(objects: (string | Buffer)[]): Buffer {
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n')];
  const offsets: number[] = [];
  let size = chunks[0]!.length;
  objects.forEach((obj, i) => {
    const body = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`),
      typeof obj === 'string' ? Buffer.from(obj) : obj,
      Buffer.from('\nendobj\n'),
    ]);
    offsets.push(size);
    chunks.push(body);
    size += body.length;
  });
  const xref = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>`,
    'startxref',
    String(size),
    '%%EOF',
  ].join('\n');
  chunks.push(Buffer.from(xref));
  return Buffer.concat(chunks);
}

const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);

/** A one-page PDF with a real text layer and a title in its metadata. */
export function textPdf(lines: string[], title = 'Sleep and memory consolidation'): Buffer {
  const text = lines
    .map((l, i) => `BT /F1 12 Tf 50 ${750 - i * 18} Td (${esc(l)}) Tj ET`)
    .join('\n');
  return pdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Title (${esc(title)}) /Author (A. Researcher) >>`,
  ]);
}

/** A page photo with these lines of text on it (for live tests of scanned PDFs). */
export function pageImage(lines: string[]): Promise<Buffer> {
  const text = lines
    .map((l, i) => `<text x="60" y="${120 + i * 44}" font-size="30" fill="#222">${l}</text>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600"><rect width="100%" height="100%" fill="#f4f1ea"/>${text}</svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}

/** A "scanned" PDF: one page that is only a JPEG picture, no text layer. */
export async function scannedPdf(page?: Buffer): Promise<Buffer> {
  const jpeg =
    page ??
    (await sharp({ create: { width: 300, height: 400, channels: 3, background: '#f4f1ea' } })
      .jpeg()
      .toBuffer());
  const { width = 300, height = 400 } = await sharp(jpeg).metadata();
  const draw = 'q 612 0 0 792 0 0 cm /Im1 Do Q';
  return pdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R >> >> >>',
    `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
    Buffer.concat([
      Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      ),
      jpeg,
      Buffer.from('\nendstream'),
    ]),
    '<< /Producer (Scanner) >>',
  ]);
}

/** A tall "book cover" JPEG with an EXIF orientation that rotates it (6 = 90° clockwise). */
export function bookCover(width = 1200, height = 1800): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#1d3557"/>
    <text x="50%" y="40%" font-size="90" fill="#fff" text-anchor="middle">THINKING, FAST AND SLOW</text>
    <text x="50%" y="60%" font-size="60" fill="#fff" text-anchor="middle">Daniel Kahneman</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg().withMetadata({ orientation: 6 }).toBuffer();
}

/** A plain PNG of the given size (multi-image posts). */
export function photo(width: number, height: number, background = '#a8dadc'): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer();
}

/**
 * A HEIF photo. sharp's bundled encoder writes AV1-HEIF only (iPhone HEIC is HEVC,
 * which needs the heic-decode fallback); both arrive as image/heic or image/heif.
 */
export function heicPhoto(): Promise<Buffer> {
  return sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#e63946' } })
    .heif({ compression: 'av1' })
    .toBuffer();
}
