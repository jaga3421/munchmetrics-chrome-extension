export const NAME_LIMIT = 30;

const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

export function nameGraphemes(value) {
  return segmenter
    ? Array.from(segmenter.segment(value), ({ segment }) => segment)
    : Array.from(value);
}

export function normalizeWrappedName(raw, trim = true) {
  const clean = String(raw ?? '')
    .slice(0, 2048)
    .normalize('NFC')
    .replace(/\s+/gu, ' ')
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu,
      ''
    );
  const limited = nameGraphemes(trim ? clean.trim() : clean)
    .slice(0, NAME_LIMIT)
    .join('');
  if (!trim) return limited;
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(limited) ? limited.trim() : '';
}
