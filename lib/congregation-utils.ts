const BRAZILIAN_UFS = new Set([
  'ac',
  'al',
  'ap',
  'am',
  'ba',
  'ce',
  'df',
  'es',
  'go',
  'ma',
  'mt',
  'ms',
  'mg',
  'pa',
  'pb',
  'pr',
  'pe',
  'pi',
  'rj',
  'rn',
  'rs',
  'ro',
  'rr',
  'sc',
  'sp',
  'se',
  'to',
]);

const STOPWORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'e',
  'em',
  'na',
  'no',
  'nas',
  'nos',
  'a',
  'o',
]);

const UNAMBIGUOUS_ABBR: Record<string, string> = {
  jd: 'jardim',
  jdm: 'jardim',
  jrd: 'jardim',
  vl: 'vila',
  vla: 'vila',
  pq: 'parque',
  prq: 'parque',
  conj: 'conjunto',
  cj: 'conjunto',
  res: 'residencial',
  chac: 'chacara',
  est: 'estancia',
  rec: 'recanto',
  sta: 'santa',
  sto: 'santo',
  rib: 'ribeirao',
  pres: 'presidente',
  prof: 'professor',
  dr: 'doutor',
  cel: 'coronel',
  gen: 'general',
  maj: 'major',
  eng: 'engenheiro',
  gov: 'governador',
  brig: 'brigadeiro',
  cap: 'capitao',
  ten: 'tenente',
  com: 'comendador',
  mons: 'monsenhor',
  pe: 'padre',
  conc: 'conceicao',
  av: 'avenida',
  al: 'alameda',
  trav: 'travessa',
};

const AMBIGUOUS_ABBR: Record<string, string[]> = {
  s: ['sao', 'santo', 'santa'],
  st: ['santo', 'santa', 'sao'],
  j: ['jose', 'joao', 'joaquim', 'jardim', 'jesus'],
  p: ['paulista', 'paulo', 'pedro', 'porto', 'presidente', 'parque', 'ponta', 'paraiso'],
  c: ['carlos', 'cruz', 'caetano', 'campo', 'campos', 'centro', 'central'],
  b: ['bernardo', 'barra', 'bela', 'bom'],
  m: ['maria', 'monte', 'miguel', 'marcos', 'mateus'],
  f: ['francisco', 'fernando', 'fatima'],
  r: ['ribeirao', 'rio', 'rosa'],
  n: ['nossa', 'novo', 'nova'],
  cent: ['centro', 'central'],
  ctr: ['centro', 'central'],
  pta: ['paulista', 'ponta', 'preta'],
  pt: ['ponta', 'porto', 'preto', 'preta'],
  camp: ['campinas', 'campos', 'campestre'],
  paul: ['paulista', 'paulo'],
};

export function normalizeCongregationText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function cleanAndTokenizeSegment(rawSegment: string): string[] {
  let text = normalizeCongregationText(rawSegment);
  if (!text) return [];

  // Expande abreviações compostas comuns antes de separar pontos
  text = text
    .replace(/\bn\.?\s*sra\.?\b/g, 'nossa senhora')
    .replace(/\bn\.?\s*s\.?\b/g, 'nossa senhora')
    .replace(/\bcongregacao\b/g, ' ')
    .replace(/\bcong\.?\b/g, ' ')
    .replace(/\bsalao\s+do\s+reino\b/g, ' ');

  const rawWords = text
    .replace(/[._]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const tokens: string[] = [];
  for (const w of rawWords) {
    if (STOPWORDS.has(w)) continue;
    const expanded = UNAMBIGUOUS_ABBR[w] ?? w;
    tokens.push(expanded);
  }
  return tokens;
}

export interface ParsedCongregationName {
  tokens: string[];
  segments: string[][];
}

export function parseCongregationName(raw: string): ParsedCongregationName {
  const normalized = normalizeCongregationText(raw);
  if (!normalized) {
    return { tokens: [], segments: [] };
  }

  // Separa por delimitadores usuais de "Congregação - Cidade - UF" ou "Bairro (Cidade)"
  const rawSegments = normalized
    .split(/[-/,|()]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Remove UF final (ex: "Altinópolis - SP" -> remove "SP") se houver mais de 1 segmento ou palavra
  const filteredSegments: string[][] = [];
  for (let i = 0; i < rawSegments.length; i++) {
    const segTokens = cleanAndTokenizeSegment(rawSegments[i]);
    if (segTokens.length === 0) continue;

    const isLastSegment = i === rawSegments.length - 1;
    if (
      isLastSegment &&
      segTokens.length === 1 &&
      (BRAZILIAN_UFS.has(segTokens[0]) || segTokens[0] === 'brasil') &&
      filteredSegments.length > 0
    ) {
      continue;
    }

    // Se o último token de um único segmento for uma UF colada (ex: "Altinópolis SP")
    if (
      isLastSegment &&
      segTokens.length >= 2 &&
      BRAZILIAN_UFS.has(segTokens[segTokens.length - 1])
    ) {
      segTokens.pop();
    }

    if (segTokens.length > 0) {
      filteredSegments.push(segTokens);
    }
  }

  const tokens = filteredSegments.flat();
  return { tokens, segments: filteredSegments };
}

function tokensEquivalent(a: string, b: string, allowSingleLetter: boolean): boolean {
  if (a === b) return true;

  const ambA = AMBIGUOUS_ABBR[a];
  if (ambA && ambA.some((target) => target === b || b.startsWith(target))) {
    return true;
  }
  const ambB = AMBIGUOUS_ABBR[b];
  if (ambB && ambB.some((target) => target === a || a.startsWith(target))) {
    return true;
  }

  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;

  if (shorter.length >= 3 && longer.startsWith(shorter)) {
    return true;
  }

  if (allowSingleLetter && shorter.length === 1 && longer.length >= 2) {
    return longer.startsWith(shorter);
  }

  return false;
}

function tokenArraysMatch(
  a: string[],
  b: string[],
  allowSingleLetter: boolean
): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!tokensEquivalent(a[i], b[i], allowSingleLetter)) {
      return false;
    }
  }
  return true;
}

function isOrderedSubsequenceMatch(
  smaller: string[],
  larger: string[],
  allowSingleLetter: boolean
): boolean {
  if (smaller.length === 0 || smaller.length > larger.length) return false;
  let j = 0;
  for (let i = 0; i < larger.length && j < smaller.length; i++) {
    if (tokensEquivalent(smaller[j], larger[i], allowSingleLetter)) {
      j++;
    }
  }
  return j === smaller.length;
}

/**
 * Compara se dois nomes representam exatamente a mesma congregação/cidade
 * (incluindo abreviações como "Jd." <-> "Jardim", "Rib." <-> "Ribeirão",
 * "S. J. da Barra" <-> "São Joaquim da Barra - SP", e ordem invertida de segmentos).
 */
export function areSameCongregationFull(aRaw: string, bRaw: string): boolean {
  const pa = parseCongregationName(aRaw);
  const pb = parseCongregationName(bRaw);
  if (pa.tokens.length === 0 || pb.tokens.length === 0) return false;

  const hasLongToken =
    pa.tokens.some((t) => t.length >= 3) && pb.tokens.some((t) => t.length >= 3);
  const allowSingle = hasLongToken && Math.min(pa.tokens.length, pb.tokens.length) >= 2;

  if (tokenArraysMatch(pa.tokens, pb.tokens, allowSingle)) {
    return true;
  }

  // Mesmos segmentos em ordem invertida (ex: "Ribeirão Preto - Jardim Paulista" vs "Jardim Paulista - Ribeirão Preto")
  if (pa.segments.length >= 2 && pa.segments.length === pb.segments.length) {
    const used = new Array<boolean>(pb.segments.length).fill(false);
    let allMatched = true;
    for (const segA of pa.segments) {
      const idx = pb.segments.findIndex(
        (segB, bIdx) => !used[bIdx] && tokenArraysMatch(segA, segB, allowSingle)
      );
      if (idx === -1) {
        allMatched = false;
        break;
      }
      used[idx] = true;
    }
    if (allMatched) return true;
  }

  return false;
}

/**
 * Verifica se um nome curto/parcial (ex: só a cidade "Altinópolis" ou só o bairro "Jd. Paulista")
 * corresponde a um segmento ou subconjunto completo do outro nome.
 */
export function isCongregationOrCityMatch(aRaw: string, bRaw: string): boolean {
  if (areSameCongregationFull(aRaw, bRaw)) return true;

  const pa = parseCongregationName(aRaw);
  const pb = parseCongregationName(bRaw);
  if (pa.tokens.length === 0 || pb.tokens.length === 0) return false;

  const smaller = pa.tokens.length <= pb.tokens.length ? pa : pb;
  const larger = pa.tokens.length <= pb.tokens.length ? pb : pa;

  // Exige pelo menos 1 token substantivo (>= 4 letras ou >= 2 tokens) para evitar falsos positivos
  const hasSubstantiveToken =
    smaller.tokens.some((t) => t.length >= 4) ||
    (smaller.tokens.length >= 2 && smaller.tokens.some((t) => t.length >= 3));
  if (!hasSubstantiveToken) return false;

  const allowSingle = smaller.tokens.length >= 2 && larger.tokens.some((t) => t.length >= 3);

  // Match com algum segmento inteiro do maior (ex: "Ribeirão Preto" em "Jardim Paulista - Ribeirão Preto")
  for (const seg of larger.segments) {
    if (tokenArraysMatch(smaller.tokens, seg, allowSingle)) {
      return true;
    }
  }

  // Match como subsequência ordenada (ex: "São Joaquim" em "São Joaquim da Barra")
  return isOrderedSubsequenceMatch(smaller.tokens, larger.tokens, allowSingle);
}

/**
 * Filtro flexível para lista suspensa no campo "Congregação e Cidade"
 * enquanto o usuário está digitando (suporta abreviações e nomes parciais).
 */
export function doesCongregationMatchQuery(
  candidateCongregation: string,
  candidateCoordinator: string,
  query: string
): boolean {
  const normQ = normalizeCongregationText(query);
  if (!normQ) return true;

  if (
    normalizeCongregationText(candidateCongregation).includes(normQ) ||
    normalizeCongregationText(candidateCoordinator).includes(normQ)
  ) {
    return true;
  }

  const pq = parseCongregationName(query);
  const pc = parseCongregationName(candidateCongregation);
  if (pq.tokens.length === 0 || pc.tokens.length === 0) return false;

  // Cada token digitado deve bater com algum token da congregação (permite prefixo >= 2 chars)
  return pq.tokens.every((qt) =>
    pc.tokens.some((ct) => {
      if (tokensEquivalent(qt, ct, pq.tokens.length >= 2)) return true;
      return qt.length >= 2 && ct.startsWith(qt);
    })
  );
}

/**
 * Dado um nome digitado ou vindo de PDF e a lista de congregações já cadastradas com coordenador,
 * identifica a congregação correspondente mesmo abreviada ou parcial.
 * Se houver mais de uma congregação distinta para a mesma cidade sem especificar o bairro,
 * retorna null para não escolher errado — a menos que apenas uma congregação corresponda (ou todas
 * compartilhem o mesmo coordenador).
 */
export function findBestCongregationMatch<
  T extends { congregationCity: string; coordinatorName?: string }
>(inputName: string, candidates: T[]): T | null {
  const parsedInput = parseCongregationName(inputName);
  if (parsedInput.tokens.length === 0 || candidates.length === 0) return null;

  // Evita auto-identificar com apenas 1-2 letras soltas
  const rawJoined = parsedInput.tokens.join('');
  if (rawJoined.length < 3) return null;

  // 1. Prioridade máxima: correspondência completa (com suporte a abreviações / UF / ordem)
  const fullMatches = candidates.filter((c) =>
    areSameCongregationFull(inputName, c.congregationCity)
  );
  if (fullMatches.length === 1) return fullMatches[0];
  if (fullMatches.length > 1) {
    const exactNorm = normalizeCongregationText(inputName);
    const exact = fullMatches.find(
      (c) => normalizeCongregationText(c.congregationCity) === exactNorm
    );
    return exact ?? fullMatches[0];
  }

  // 2. Correspondência por segmento/cidade/nome parcial, exigindo que não seja ambíguo
  const partialMatches = candidates.filter((c) =>
    isCongregationOrCityMatch(inputName, c.congregationCity)
  );
  if (partialMatches.length === 1) {
    return partialMatches[0];
  }
  if (partialMatches.length > 1) {
    // Se todas as variações pertencem ao mesmo coordenador, pode identificar com segurança
    const coordKeys = new Set(
      partialMatches
        .map((c) => normalizeCongregationText(c.coordinatorName ?? ''))
        .filter(Boolean)
    );
    if (coordKeys.size === 1) {
      return [...partialMatches].sort(
        (a, b) => b.congregationCity.length - a.congregationCity.length
      )[0];
    }
  }

  return null;
}

/**
 * Escolhe o nome mais completo entre duas variações da mesma congregação
 * (ex: prefere "Jardim Paulista - Ribeirão Preto - SP" sobre "Jd. Paulista - Rib. Preto").
 */
export function pickMoreCompleteCongregationName(a: string, b: string): string {
  const ta = a.trim();
  const tb = b.trim();
  if (!ta) return tb;
  if (!tb) return ta;
  const hasDotA = /\./.test(ta);
  const hasDotB = /\./.test(tb);
  if (hasDotA !== hasDotB) {
    return hasDotA ? tb : ta;
  }
  return tb.length > ta.length ? tb : ta;
}
