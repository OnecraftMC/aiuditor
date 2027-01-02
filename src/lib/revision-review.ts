const markers = {
  Angka: /[+\-−]?\d+(?:[.,]\d+)*%?/gu,
  Sitasi: /\([^()\n]*\b(?:19|20)\d{2}[a-z]?\b[^()\n]*\)|\[\d+(?:\s*[,–-]\s*\d+)*\]|[\p{Lu}][\p{L}'’-]+(?: et al\.?)? \((?:19|20)\d{2}[a-z]?\)/gu,
  Klaim: /\b(?:mungkin|dapat|cenderung|berkaitan dengan|berhubungan dengan|menyebabkan|membuktikan|pasti|may|might|could|associated with|causes?|proves?|suggests?)\b/giu,
};

function extractMarkers(source: string) {
  const citations = Array.from(source.matchAll(markers.Sitasi));
  let cursor = 0;
  const numbers = Array.from(source.matchAll(markers.Angka)).filter(match => {
    while (cursor < citations.length && citations[cursor].index + citations[cursor][0].length <= match.index) {
      cursor++;
    }
    return cursor === citations.length || match.index < citations[cursor].index;
  });
  return { Angka: numbers, Sitasi: citations, Klaim: Array.from(source.matchAll(markers.Klaim)) };
}

export function reviewRevision(original: string, revision: string) {
  const before = extractMarkers(original);
  const after = extractMarkers(revision);
  const findings = [];
  for (const kind of Object.keys(markers) as (keyof typeof markers)[]) {
    const left = before[kind];
    const right = after[kind];
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      const a = left[i], b = right[i];
      if (a?.[0] === b?.[0]) continue;
      findings.push({ kind, from: a?.[0], to: b?.[0], originalIndex: a?.index, revisionIndex: b?.index });
    }
  }
  return findings;
}
