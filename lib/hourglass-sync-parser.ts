import {
  ExtractedMeetingBlock,
  ExtractedMeetingPartInput,
  MeetingSection,
} from './types';
import {
  cleanBibleWeekText,
  cleanChairmanName,
  parseHourglassPdfText,
} from './hourglass-parser';
import {
  doWeekRangesOverlap,
  getWeekBoundsMondayToSunday,
  isDateWithinWeek,
  parseLocalISODate,
  toLocalISODate,
  WeekBounds,
} from './week-utils';

export type HourglassSyncWeekTarget = 'current' | 'next';

/**
 * Modelo determinístico mapeado exatamente para o cronômetro do G.M Works Pro.
 */
export interface HourglassSyncedPart {
  ordem: number;
  titulo_parte: string;
  duracao_segundos: number;
  participante?: string;
  ajudante?: string;
  secao: MeetingSection;
  numero_parte?: number;
  apenas_informativo?: boolean;
  parte_presidente?: boolean;
}

export interface DeterministicSyncParseResult {
  sourceFormat: 'json' | 'dom_html' | 'text';
  isE2EEncrypted: boolean;
  blocks: ExtractedMeetingBlock[];
  selectedBlock: ExtractedMeetingBlock | null;
  parts: HourglassSyncedPart[];
}

const E2E_CIPHER_KEYS = [
  'ciphertext',
  'encryptedpayload',
  'encrypted_payload',
  'e2e',
  'e2ee',
  'encrypteddata',
  'encrypted_data',
  'sealedbox',
];

const HTML_ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&ndash;': '–',
  '&mdash;': '—',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp|ndash|mdash);/gi, (m) => {
      return HTML_ENTITY_MAP[m.toLowerCase()] ?? m;
    })
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    });
}

/**
 * Regex determinístico para extrair minutos/segundos de strings do Hourglass:
 * Aceita: "10 min", "(15 mins)", "4m", "30 minutos", "04:00", "300s", número puro "10".
 */
export function parseDurationSecondsDeterministic(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw <= 0) return 0;
    // Valores altos (>= 180) ou múltiplos de 60 acima de 90 geralmente já estão em segundos;
    // tempos de partes típicos de reunião em minutos ficam entre 1 e 90.
    return raw > 90 ? Math.round(raw) : Math.round(raw * 60);
  }

  if (typeof raw !== 'string') return 0;
  const clean = raw.trim();
  if (!clean) return 0;

  const secMatch = clean.match(/^(\d+)\s*(?:s|seg|segs|segundos?)$/i);
  if (secMatch) {
    return Math.max(0, Number.parseInt(secMatch[1], 10));
  }

  const mmSsMatch = clean.match(/^(\d{1,3}):(\d{2})$/);
  if (mmSsMatch) {
    const mins = Number.parseInt(mmSsMatch[1], 10);
    const secs = Number.parseInt(mmSsMatch[2], 10);
    return mins * 60 + secs;
  }

  const minMatch = clean.match(
    /(\d+)\s*(?:min(?:s|utos?)?\.?|m\b)/i
  );
  if (minMatch) {
    return Math.max(1, Number.parseInt(minMatch[1], 10)) * 60;
  }

  const plainNum = clean.match(/^\d+$/);
  if (plainNum) {
    const val = Number.parseInt(plainNum[0], 10);
    return val > 90 ? val : val * 60;
  }

  return 0;
}

function normalizeSectionKey(
  rawSection: unknown,
  title: string,
  partNumber?: number
): MeetingSection {
  const s = typeof rawSection === 'string' ? rawSection.toLowerCase() : '';
  const t = title.toLowerCase();

  if (s.includes('abert') || s.includes('open') || t.includes('comentários iniciais')) {
    return 'abertura';
  }
  if (s.includes('encerr') || s.includes('clos') || t.includes('comentários finais')) {
    return 'encerramento';
  }
  if (s.includes('tesour') || s.includes('treas')) return 'tesouros';
  if (s.includes('minist') || s.includes('field')) return 'ministerio';
  if (s.includes('vida') || s.includes('living') || s.includes('christian')) {
    return 'vida_crista';
  }

  if (
    t.includes('joias espirituais') ||
    t.includes('leitura da bíblia') ||
    t.includes('treasures')
  ) {
    return 'tesouros';
  }
  if (
    t.includes('iniciando conversas') ||
    t.includes('cultivando o interesse') ||
    t.includes('fazendo discípulos') ||
    t.includes('explicando suas crenças') ||
    t.includes('discurso de estudante')
  ) {
    return 'ministerio';
  }
  if (
    t.includes('estudo bíblico de congregação') ||
    t.includes('necessidades locais') ||
    t.includes('superintendente de circuito')
  ) {
    return 'vida_crista';
  }

  if (partNumber !== undefined) {
    if (partNumber <= 3) return 'tesouros';
    if (partNumber <= 6) return 'ministerio';
    return 'vida_crista';
  }

  return 'tesouros';
}

function hasE2EEncryptionIndicators(node: unknown, depth = 0): boolean {
  if (depth > 5 || node === null || node === undefined) return false;
  if (Array.isArray(node)) {
    return node.some((item) => hasE2EEncryptionIndicators(item, depth + 1));
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      const lowerKey = k.toLowerCase();
      if (E2E_CIPHER_KEYS.includes(lowerKey) && Boolean(v)) {
        return true;
      }
      if (
        (lowerKey === 'encrypted' || lowerKey === 'ise2e') &&
        v === true
      ) {
        return true;
      }
      if (typeof v === 'object' && hasE2EEncryptionIndicators(v, depth + 1)) {
        return true;
      }
    }
  }
  return false;
}

function pickString(
  obj: Record<string, unknown>,
  keys: string[]
): string | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
    if (val && typeof val === 'object') {
      const nested = val as Record<string, unknown>;
      const nestedName =
        nested.name ??
        nested.fullName ??
        nested.displayName ??
        nested.label ??
        nested.title;
      if (typeof nestedName === 'string' && nestedName.trim().length > 0) {
        return nestedName.trim();
      }
    }
  }
  return undefined;
}

function pickDurationSeconds(obj: Record<string, unknown>): number {
  const secVal = obj.durationSeconds ?? obj.duracao_segundos ?? obj.seconds;
  if (typeof secVal === 'number' && Number.isFinite(secVal) && secVal > 0) {
    return Math.round(secVal);
  }

  const minVal =
    obj.minutes ??
    obj.durationMinutes ??
    obj.duration ??
    obj.time ??
    obj.length ??
    obj.duracao;
  if (minVal !== undefined) {
    const parsed = parseDurationSecondsDeterministic(minVal);
    if (parsed > 0) return parsed;
  }

  const title = pickString(obj, ['title', 'titulo_parte', 'name', 'theme']) ?? '';
  const inTitle = title.match(/\((\d+)\s*min(?:s|utos?)?\.?\)/i);
  if (inTitle) {
    return Number.parseInt(inTitle[1], 10) * 60;
  }

  return 0;
}

function getTargetWeekBounds(weekTarget: HourglassSyncWeekTarget): WeekBounds {
  const now = new Date();
  if (weekTarget === 'next') {
    const nextRef = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 7,
      12,
      0,
      0,
      0
    );
    return getWeekBoundsMondayToSunday(nextRef);
  }
  return getWeekBoundsMondayToSunday(now);
}

function parseWeekDates(rawDate: string | undefined): {
  iso?: string;
  weekStartISO?: string;
  weekEndISO?: string;
  datePart?: string;
} {
  if (!rawDate) return {};
  const trimmed = rawDate.trim();
  const isoCandidate = parseLocalISODate(trimmed);
  if (isoCandidate) {
    const bounds = getWeekBoundsMondayToSunday(isoCandidate);
    const formatted = isoCandidate.toLocaleDateString('pt-BR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return {
      iso: toLocalISODate(isoCandidate),
      weekStartISO: bounds.mondayISO,
      weekEndISO: bounds.sundayISO,
      datePart: formatted,
    };
  }

  const brMatch = trimmed.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (brMatch) {
    const day = Number.parseInt(brMatch[1], 10);
    const month = Number.parseInt(brMatch[2], 10) - 1;
    const year = Number.parseInt(brMatch[3], 10);
    const dt = new Date(year, month, day, 12, 0, 0, 0);
    if (!Number.isNaN(dt.getTime())) {
      const bounds = getWeekBoundsMondayToSunday(dt);
      return {
        iso: toLocalISODate(dt),
        weekStartISO: bounds.mondayISO,
        weekEndISO: bounds.sundayISO,
        datePart: dt.toLocaleDateString('pt-BR', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
      };
    }
  }

  return { datePart: trimmed };
}

function buildBlockFromJsonObject(
  weekObj: Record<string, unknown>
): ExtractedMeetingBlock | null {
  const rawParts =
    (Array.isArray(weekObj.parts) && weekObj.parts) ||
    (Array.isArray(weekObj.assignments) && weekObj.assignments) ||
    (Array.isArray(weekObj.items) && weekObj.items) ||
    (Array.isArray(weekObj.midweekParts) && weekObj.midweekParts) ||
    (Array.isArray(weekObj.schedule) && weekObj.schedule) ||
    null;

  if (!rawParts) return null;

  const rawDate =
    pickString(weekObj, [
      'date',
      'weekOf',
      'weekStart',
      'startDate',
      'meetingDate',
      'dateISO',
      'dateLabel',
    ]) || '';
  const dateInfo = parseWeekDates(rawDate);
  const rawBibleReading = pickString(weekObj, [
    'bibleReading',
    'weekText',
    'reading',
    'leitura',
    'scripture',
  ]);
  const weekText = cleanBibleWeekText(rawBibleReading);
  const chairmanName = cleanChairmanName(
    pickString(weekObj, ['chairman', 'chairmanName', 'president', 'presidente'])
  );
  const openingPrayerAssignee = pickString(weekObj, [
    'openingPrayer',
    'openingPrayerAssignee',
    'initialPrayer',
    'oracaoInicial',
  ]);
  const closingPrayerAssignee = pickString(weekObj, [
    'closingPrayer',
    'closingPrayerAssignee',
    'finalPrayer',
    'oracaoFinal',
  ]);

  const parts: ExtractedMeetingPartInput[] = [];

  const openingSong = pickString(weekObj, ['openingSong', 'canticoInicial']);
  if (openingSong) {
    const numMatch = openingSong.match(/(\d+)/);
    parts.push({
      section: 'tesouros',
      title: /^c[âa]ntico/i.test(openingSong)
        ? openingSong
        : numMatch
          ? `Cântico ${numMatch[1]}: ${openingSong.replace(numMatch[1], '').replace(/^[:\s\-–]+/, '').trim()}`.replace(/:\s*$/, '')
          : `Cântico ${openingSong}`,
      assignee: '',
      durationSeconds: 0,
      isChairmanPart: false,
      isInfoOnly: true,
    });
  }

  for (const item of rawParts) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;

    const rawTitle =
      pickString(rec, [
        'titulo_parte',
        'title',
        'theme',
        'name',
        'partName',
        'label',
        'subject',
      ]) || '';
    if (!rawTitle) continue;

    const isSong =
      Boolean(rec.isSong) ||
      Boolean(rec.isInfoOnly) ||
      Boolean(rec.apenas_informativo) ||
      /^(?:C[âa]ntico|Canto|Song)\b/i.test(rawTitle);

    const numMatch = rawTitle.match(/^(\d+)\.\s+(.+)$/);
    const explicitNum =
      typeof rec.partNumber === 'number'
        ? rec.partNumber
        : typeof rec.numero_parte === 'number'
          ? rec.numero_parte
          : numMatch
            ? Number.parseInt(numMatch[1], 10)
            : undefined;

    const cleanTitle = (numMatch ? numMatch[2] : rawTitle)
      .replace(/\s*\(\d+\s*min(?:s|utos?)?\.?\)\s*$/i, '')
      .trim();

    const durationSeconds = isSong ? 0 : pickDurationSeconds(rec);
    const section = normalizeSectionKey(
      rec.section ?? rec.secao ?? rec.category ?? rec.group,
      cleanTitle,
      explicitNum
    );

    const assignee =
      pickString(rec, [
        'participante',
        'assignee',
        'assignedTo',
        'student',
        'speaker',
        'brother',
        'publisher',
      ]) || (isSong ? '' : 'A designar');

    const assistant = pickString(rec, [
      'ajudante',
      'assistant',
      'helper',
      'reader',
      'leitor',
    ]);

    const isChairmanPart =
      Boolean(rec.isChairmanPart ?? rec.parte_presidente) ||
      section === 'abertura' ||
      section === 'encerramento';

    if (!isSong && durationSeconds <= 0) continue;

    parts.push({
      partNumber: explicitNum,
      section,
      title: cleanTitle,
      assignee,
      assistant,
      durationSeconds,
      isChairmanPart,
      isInfoOnly: isSong,
    });
  }

  const middleSong = pickString(weekObj, ['middleSong', 'canticoIntermediario']);
  if (middleSong) {
    const firstLivingIdx = parts.findIndex((p) => p.section === 'vida_crista');
    const songEntry: ExtractedMeetingPartInput = {
      section: 'vida_crista',
      title: /^c[âa]ntico/i.test(middleSong) ? middleSong : `Cântico ${middleSong}`,
      assignee: '',
      durationSeconds: 0,
      isChairmanPart: false,
      isInfoOnly: true,
    };
    if (firstLivingIdx >= 0) {
      parts.splice(firstLivingIdx, 0, songEntry);
    } else {
      parts.push(songEntry);
    }
  }

  const closingSong = pickString(weekObj, ['closingSong', 'canticoFinal']);
  if (closingSong) {
    parts.push({
      section: 'vida_crista',
      title: /^c[âa]ntico/i.test(closingSong)
        ? closingSong
        : `Cântico ${closingSong}`,
      assignee: '',
      durationSeconds: 0,
      isChairmanPart: false,
      isInfoOnly: true,
    });
  }

  if (parts.length === 0) return null;

  const datePart = dateInfo.datePart || rawDate || 'Semana Sincronizada';
  return {
    meetingType: 'midweek',
    dateLabel: weekText ? `${datePart} | ${weekText}` : datePart,
    datePart,
    weekText,
    chairmanName,
    openingPrayerAssignee,
    closingPrayerAssignee,
    meetingDateISO: dateInfo.iso,
    weekStartISO: dateInfo.weekStartISO,
    weekEndISO: dateInfo.weekEndISO,
    noTimedParts: false,
    parts,
  };
}

/**
 * Converte HTML renderizado do DOM do Hourglass em texto estruturado de forma
 * 100% segura (sem executar scripts ou usar innerHTML).
 */
export function extractStructuredTextFromHtmlDom(rawHtml: string): string {
  const withoutDangerousBlocks = rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\n')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '\n');

  const withSeparators = withoutDangerousBlocks
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|tr|li|section|article|header|footer|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  return decodeHtmlEntities(withSeparators)
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').replace(/^\|\s*|\s*\|$/g, '').trim())
    .filter(Boolean)
    .join('\n');
}

export function mapBlockToSyncedParts(
  block: ExtractedMeetingBlock | null
): HourglassSyncedPart[] {
  if (!block) return [];

  const result: HourglassSyncedPart[] = [];
  let ordem = 1;

  if (block.openingPrayerAssignee) {
    result.push({
      ordem: ordem++,
      titulo_parte: 'Oração Inicial',
      duracao_segundos: 0,
      participante: block.openingPrayerAssignee,
      secao: 'abertura',
      apenas_informativo: true,
    });
  }

  for (const part of block.parts) {
    result.push({
      ordem: ordem++,
      titulo_parte: part.title,
      duracao_segundos: part.durationSeconds,
      participante: part.assignee || undefined,
      ajudante: part.assistant || undefined,
      secao: part.section,
      numero_parte: part.partNumber,
      apenas_informativo: Boolean(part.isInfoOnly),
      parte_presidente: Boolean(part.isChairmanPart),
    });
  }

  if (block.closingPrayerAssignee) {
    result.push({
      ordem: ordem++,
      titulo_parte: 'Oração Final',
      duracao_segundos: 0,
      participante: block.closingPrayerAssignee,
      secao: 'encerramento',
      apenas_informativo: true,
    });
  }

  return result;
}

function selectWeekBlockForTarget(
  blocks: ExtractedMeetingBlock[],
  weekTarget: HourglassSyncWeekTarget
): ExtractedMeetingBlock | null {
  if (blocks.length === 0) return null;
  const targetBounds = getTargetWeekBounds(weekTarget);

  const exact = blocks.find(
    (b) =>
      isDateWithinWeek(b.meetingDateISO, targetBounds) ||
      doWeekRangesOverlap(b.weekStartISO, b.weekEndISO, targetBounds)
  );
  if (exact) return exact;

  return weekTarget === 'next' && blocks.length > 1 ? blocks[1] : blocks[0];
}

export function parseHourglassSyncPayload(
  rawInput: unknown,
  weekTarget: HourglassSyncWeekTarget = 'current'
): DeterministicSyncParseResult {
  // 1. Tentar interpretar como JSON (objeto direto ou string JSON)
  let jsonCandidate: unknown = null;
  if (typeof rawInput === 'object' && rawInput !== null) {
    jsonCandidate = rawInput;
  } else if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        jsonCandidate = JSON.parse(trimmed);
      } catch {
        jsonCandidate = null;
      }
    }
  }

  if (jsonCandidate !== null) {
    const isE2EEncrypted = hasE2EEncryptionIndicators(jsonCandidate);
    const extractedBlocks: ExtractedMeetingBlock[] = [];

    const collectFromNode = (node: unknown, depth = 0) => {
      if (depth > 4 || !node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const item of node) {
          if (item && typeof item === 'object') {
            const block = buildBlockFromJsonObject(
              item as Record<string, unknown>
            );
            if (block) {
              extractedBlocks.push(block);
            } else {
              collectFromNode(item, depth + 1);
            }
          }
        }
        return;
      }

      const obj = node as Record<string, unknown>;
      const directBlock = buildBlockFromJsonObject(obj);
      if (directBlock) {
        extractedBlocks.push(directBlock);
        return;
      }

      for (const val of Object.values(obj)) {
        if (val && typeof val === 'object') {
          collectFromNode(val, depth + 1);
        }
      }
    };

    collectFromNode(jsonCandidate);

    const selectedBlock = selectWeekBlockForTarget(extractedBlocks, weekTarget);
    return {
      sourceFormat: 'json',
      isE2EEncrypted: isE2EEncrypted && extractedBlocks.length === 0,
      blocks: extractedBlocks,
      selectedBlock,
      parts: mapBlockToSyncedParts(selectedBlock),
    };
  }

  const rawString = typeof rawInput === 'string' ? rawInput : '';
  const looksLikeHtml = /<(?:html|body|div|table|tr|td|section|span|p)\b/i.test(
    rawString
  );

  const normalizedText = looksLikeHtml
    ? extractStructuredTextFromHtmlDom(rawString)
    : rawString;

  const blocks = parseHourglassPdfText(normalizedText);
  const selectedBlock = selectWeekBlockForTarget(blocks, weekTarget);

  return {
    sourceFormat: looksLikeHtml ? 'dom_html' : 'text',
    isE2EEncrypted: false,
    blocks,
    selectedBlock,
    parts: mapBlockToSyncedParts(selectedBlock),
  };
}

/**
 * Script JavaScript determinístico (sem IA) para injeção em Headless WebView
 * (Android/Flutter/Capacitor) caso a congregação use Criptografia E2E no Hourglass.
 */
export const WEBVIEW_EXTRACTION_BRIDGE_JS = `(function() {
  if (window.__GM_HOURGLASS_BRIDGE_INSTALLED__) return;
  window.__GM_HOURGLASS_BRIDGE_INSTALLED__ = true;
  var capturedJsonPayloads = [];
  var origFetch = window.fetch;
  window.fetch = function() {
    return origFetch.apply(this, arguments).then(function(res) {
      try {
        var ct = res.headers.get('content-type') || '';
        if (ct.indexOf('application/json') !== -1) {
          res.clone().json().then(function(data) {
            capturedJsonPayloads.push({ url: res.url, data: data });
          }).catch(function() {});
        }
      } catch (e) {}
      return res;
    });
  };
  window.__GM_EXTRACT_HOURGLASS_WEEK__ = function() {
    if (capturedJsonPayloads.length > 0) {
      return JSON.stringify({ type: 'network_json', payloads: capturedJsonPayloads });
    }
    var mainEl = document.querySelector('main, [role="main"], .schedule-container, body');
    return JSON.stringify({ type: 'dom_text', text: mainEl ? mainEl.innerText : document.body.innerText });
  };
})();`;
