import {
  LocalSpeaker,
  SpeakerSpreadsheetRow,
  SpeakerTalkTheme,
  TalkArrangement,
} from './types';
import {
  findS99OutlineNumberByTitle,
  findS99TitleByOutlineNumber,
} from './s99-talk-themes';
import { getWeekBoundsMondayToSunday, parseLocalISODate } from './week-utils';

export interface ParsedWeekendEvent {
  dateISO: string;
  title: string;
  notes?: string;
}

export interface ParsedWeekendCoordinatorData {
  homeCongregation: string;
  arrangements: Omit<TalkArrangement, 'id'>[];
  localSpeakers: Omit<LocalSpeaker, 'id'>[];
  events: ParsedWeekendEvent[];
  skippedEvents: string[];
  excludedFieldsCount: number;
}

const PT_MONTHS: Record<string, number> = {
  janeiro: 1,
  jan: 1,
  fevereiro: 2,
  fev: 2,
  marco: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  maio: 5,
  mai: 5,
  junho: 6,
  jun: 6,
  julho: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  setembro: 9,
  set: 9,
  outubro: 10,
  out: 10,
  novembro: 11,
  nov: 11,
  dezembro: 12,
  dez: 12,
};

const SPECIAL_EVENT_KEYWORDS = [
  'assembleia de circuito',
  'congresso regional',
  'congresso',
  'celebracao',
  'comemoracao',
  'visita do superintendente',
  'sem reuniao',
  'nao havera reuniao',
];

function normalizeForComparison(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function parsePortugueseFullDateToISO(line: string): string | null {
  const cleaned = line
    .trim()
    .replace(/^(?:domingo|s[aá]bado|segunda|ter[çc]a|quarta|quinta|sexta)[,\s-]*/i, '');

  const ptMatch = cleaned.match(
    /^(\d{1,2})\s+de\s+([A-Za-zÀ-ÿ]+)\s+de\s+(\d{4})$/i
  );
  if (ptMatch) {
    const day = Number(ptMatch[1]);
    const monthKey = normalizeForComparison(ptMatch[2]);
    const month = PT_MONTHS[monthKey];
    const year = Number(ptMatch[3]);
    if (month && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Fallback para dd/mm/yyyy quando não for timestamp de rodapé
  const slashMatch = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 2000) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return null;
}

function isFooterTimestampLine(line: string): boolean {
  return /^\d{1,2}\/\d{1,2}\/\d{4}(?:[,\s]+\d{1,2}:\d{2}(?::\d{2})?)?$/.test(
    line.trim()
  );
}

function isPageMarkerLine(line: string): boolean {
  return /^(?:p[aá]gina\s+\d+(?:\s+de\s+\d+)?|\d+\s*\/\s*\d+)$/i.test(
    line.trim()
  );
}

function isSpecialEventLine(line: string): boolean {
  const norm = normalizeForComparison(line);
  return SPECIAL_EVENT_KEYWORDS.some((kw) => norm.includes(kw));
}

function isWatchtowerStudyHeaderLine(line: string): boolean {
  return /^Estudo\s+de\s+(?:["'“”]?A\s+)?Sentinela(?:\s*[:\-–—]|\s*$)/i.test(
    line.trim()
  );
}

/**
 * Remove rigorosamente qualquer menção a:
 * - Presidente + designado
 * - Dirigente de A Sentinela + designado
 * - Leitor de A Sentinela + designado
 * - Oração Final + designado
 */
function stripExcludedRightColumn(
  rawLine: string,
  ignoredLog: Set<string>
): string {
  let cleaned = rawLine;

  const patterns: { label: string; regex: RegExp }[] = [
    {
      label: 'Presidente',
      regex: /\s*\bPresidente(?:\s+da\s+reuni[aã]o)?\b.*$/i,
    },
    {
      label: 'Dirigente de A Sentinela',
      regex:
        /\s*\bDirigente(?:\s+(?:de|do)\s+(?:Estudo\s+(?:de\s+)?)?(?:["'“”]?A\s+)?Sentinela)\b.*$/i,
    },
    {
      label: 'Dirigente de A Sentinela',
      regex: /\s*\bDirigente\s*[:\-–—].*$/i,
    },
    {
      label: 'Leitor de A Sentinela',
      regex:
        /\s*\bLeitor(?:\s+(?:de|do)\s+(?:Estudo\s+(?:de\s+)?)?(?:["'“”]?A\s+)?Sentinela)\b.*$/i,
    },
    {
      label: 'Leitor de A Sentinela',
      regex: /\s*\bLeitor\s*[:\-–—].*$/i,
    },
    {
      label: 'Oração Final',
      regex: /\s*\bOra[çc][ãa]o\s+(?:final|de\s+encerramento|inicial)\b.*$/i,
    },
  ];

  for (const { label, regex } of patterns) {
    if (regex.test(cleaned)) {
      ignoredLog.add(label);
      cleaned = cleaned.replace(regex, '');
    }
  }

  return cleaned.replace(/\s+/g, ' ').trim();
}

function checkStandaloneExcludedLine(
  line: string,
  ignoredLog: Set<string>
): { excluded: boolean; expectsNextLineName: boolean } {
  const trimmed = line.trim();

  const checks: { label: string; regex: RegExp; bareRegex: RegExp }[] = [
    {
      label: 'Presidente',
      regex: /^Presidente(?:\s+da\s+reuni[aã]o)?(?:\s*[:\-–—]|\s|$)/i,
      bareRegex: /^Presidente(?:\s+da\s+reuni[aã]o)?\s*[:\-–—]?\s*$/i,
    },
    {
      label: 'Dirigente de A Sentinela',
      regex:
        /^Dirigente(?:\s+(?:de|do)\s+(?:Estudo\s+(?:de\s+)?)?(?:["'“”]?A\s+)?Sentinela)?(?:\s*[:\-–—]|\s|$)/i,
      bareRegex:
        /^Dirigente(?:\s+(?:de|do)\s+(?:Estudo\s+(?:de\s+)?)?(?:["'“”]?A\s+)?Sentinela)?\s*[:\-–—]?\s*$/i,
    },
    {
      label: 'Leitor de A Sentinela',
      regex:
        /^Leitor(?:\s+(?:de|do)\s+(?:Estudo\s+(?:de\s+)?)?(?:["'“”]?A\s+)?Sentinela)?(?:\s*[:\-–—]|\s|$)/i,
      bareRegex:
        /^Leitor(?:\s+(?:de|do)\s+(?:Estudo\s+(?:de\s+)?)?(?:["'“”]?A\s+)?Sentinela)?\s*[:\-–—]?\s*$/i,
    },
    {
      label: 'Oração Final',
      regex:
        /^Ora[çc][ãa]o\s+(?:final|de\s+encerramento|inicial)(?:\s*[:\-–—]|\s|$)/i,
      bareRegex:
        /^Ora[çc][ãa]o\s+(?:final|de\s+encerramento|inicial)\s*[:\-–—]?\s*$/i,
    },
  ];

  for (const { label, regex, bareRegex } of checks) {
    if (regex.test(trimmed)) {
      ignoredLog.add(label);
      return {
        excluded: true,
        expectsNextLineName: bareRegex.test(trimmed),
      };
    }
  }

  return { excluded: false, expectsNextLineName: false };
}

function splitSpeakerAndCongregation(
  line: string
): { speakerName: string; congregation: string } | null {
  // Prioriza travessão (— ou –) pois nomes de congregação frequentemente usam hífen normal (-)
  const emDashMatch = line.match(/^(.+?)\s+[—–]\s+(.+)$/);
  if (emDashMatch) {
    const left = emDashMatch[1].trim();
    if (!/^#?\d{1,3}$/.test(left)) {
      return {
        speakerName: left,
        congregation: emDashMatch[2].trim(),
      };
    }
  }

  const hyphenMatch = line.match(/^(.+?)\s+-\s+(.+)$/);
  if (hyphenMatch) {
    const left = hyphenMatch[1].trim();
    if (!/^#?\d{1,3}$/.test(left)) {
      return {
        speakerName: left,
        congregation: hyphenMatch[2].trim(),
      };
    }
  }

  return null;
}

function extractOptionalOutlineFromTitle(rawTitle: string): {
  outlineNumber: string;
  themeTitle: string;
} {
  const match = rawTitle
    .trim()
    .match(/^#?(\d{1,3})\s*(?:[-—–:.]\s*|\s+)(.+)$/);
  if (match) {
    return {
      outlineNumber: match[1].trim(),
      themeTitle: match[2].trim(),
    };
  }
  return {
    outlineNumber: '',
    themeTitle: rawTitle.trim(),
  };
}

function parseAwayTalkLine(line: string): {
  speakerName: string;
  outlineNumber: string;
  congregation: string;
  scheduleNote?: string;
} | null {
  const match = line.trim().match(/^(.+?)\s+#(\d{1,3})\s+(.+)$/);
  if (!match) return null;

  const speakerName = match[1].trim();
  const outlineNumber = match[2].trim();
  const rest = match[3].trim();

  const timeTail = rest.match(
    /^(.+?)\s+(\d{1,2}[:h]\d{2}(?:\s+(?:domingo|s[aá]bado|segunda|ter[çc]a|quarta|quinta|sexta|dom|s[aá]b))?)$/i
  );

  if (timeTail) {
    return {
      speakerName,
      outlineNumber,
      congregation: timeTail[1].trim(),
      scheduleNote: timeTail[2].trim(),
    };
  }

  return {
    speakerName,
    outlineNumber,
    congregation: rest,
  };
}

function extractWeekendSongInfo(line: string): {
  isSongLine: boolean;
  isOpeningCandidate: boolean;
  songValue: string | null;
  remainingText: string;
} {
  const songPattern =
    /\b(?:C[âa]ntico(?:\s+(final|intermedi[áa]rio|inicial|de\s+abertura))?|Canto)\s*(?:n[º°.]?\s*)?(?:[:\-–—]\s*|\s+)(\d{1,3})(?:\s*[:\-–—]\s*([^\n]+?))?(?=\s*(?:\bPresidente\b|\bDirigente(?:\s+(?:de|do)\s+(?:Estudo\s+(?:de\s+)?)?(?:["'“”]?A\s+)?Sentinela)?\b|\bLeitor(?:\s+(?:de|do)\s+(?:Estudo\s+(?:de\s+)?)?(?:["'“”]?A\s+)?Sentinela)?\b|(?:\be\s+)?\bOra[çc][ãa]o\b|$))/i;

  const match = line.match(songPattern);
  if (!match) {
    return {
      isSongLine: false,
      isOpeningCandidate: false,
      songValue: null,
      remainingText: line,
    };
  }

  const qualifier = (match[1] ?? '').toLowerCase();
  const isNonOpening =
    qualifier.includes('final') ||
    qualifier.includes('intermedi') ||
    /\bora[çc][ãa]o\s+(?:final|de\s+encerramento)\b/i.test(line);
  const num = match[2].trim();
  const rawTitle = (match[3] ?? '')
    .replace(/\s+e\s+ora[çc][ãa]o.*$/i, '')
    .trim();
  const songValue = rawTitle ? `${num} - ${rawTitle}` : num;

  const remainingText = line
    .replace(match[0], ' ')
    .replace(/\b(?:e\s+)?ora[çc][ãa]o(?:\s+(?:inicial|final|de\s+encerramento))?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    isSongLine: true,
    isOpeningCandidate: !isNonOpening,
    songValue,
    remainingText,
  };
}

function congregationsMatch(a: string, b: string): boolean {
  const na = normalizeForComparison(a);
  const nb = normalizeForComparison(b);
  if (!na || !nb) return false;
  return na === nb;
}

const NAME_STOP_WORDS = new Set([
  'de',
  'da',
  'do',
  'dos',
  'das',
  'e',
  'a',
  'o',
  'em',
  'na',
  'no',
  'por',
  'com',
  'para',
  'um',
  'uma',
]);

const GENERIC_SCHEDULE_WORDS = new Set([
  'superintendente',
  'circuito',
  'discurso',
  'servico',
  'publico',
  'visita',
  'sentinela',
  'estudo',
  'congregacao',
  'cong',
  'cantico',
  'canto',
  'oracao',
  'reuniao',
  'semana',
  'fim',
  'min',
  'orador',
  'local',
  'fora',
  'tema',
  'presidente',
  'dirigente',
  'leitor',
  'final',
  'inicial',
]);

function detectCircuitOverseerVisitWeek(cleanedMainLines: string[]): {
  isCoVisit: boolean;
  speakerName?: string;
} {
  const hasCircuitOverseerKeyword = cleanedMainLines.some((line) =>
    normalizeForComparison(line).includes('superintendente de circuito')
  );
  if (!hasCircuitOverseerKeyword) {
    return { isCoVisit: false };
  }

  const multiWordCandidates = new Map<
    string,
    { occurrences: Set<string>; display: string; wordCount: number }
  >();
  const singleWordCandidates = new Map<
    string,
    { occurrences: Set<string>; display: string }
  >();

  cleanedMainLines.forEach((line, lineIdx) => {
    const withoutGenericRoles = line
      .replace(
        /\b(?:visita\s+do\s+)?(?:discurso\s+(?:p[uú]blico|de\s+servi[çc]o|final)?\s*(?:do\s+)?)?superintendente\s+de\s+circuito\b/gi,
        '|'
      )
      .replace(/\bdiscurso\s+(?:p[uú]blico|de\s+servi[çc]o|final)\b/gi, '|')
      .replace(/\bestudo\s+de\s+(?:["'“”]?A\s+)?sentinela\b/gi, '|')
      .replace(/\(\s*\d+\s*min\.?\s*\)|\b\d+\s*min\.?\b/gi, '|')
      .replace(/#?\b\d{1,3}\b/g, ' ');

    const segments = withoutGenericRoles
      .split(/[—–|/:,;()[\]]+|\s+-\s+/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    segments.forEach((rawSeg, segIdx) => {
      const segNorm = normalizeForComparison(rawSeg);
      if (
        !segNorm ||
        /^(?:circuito|congregacao|cong\.?|tema|semana|reuniao|evento|assembleia|congresso)\b/.test(
          segNorm
        )
      ) {
        return;
      }

      const rawTokens = rawSeg
        .split(/\s+/)
        .map((t) => t.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+$/g, ''))
        .filter((t) => /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]*$/.test(t));

      if (rawTokens.length === 0) return;

      const occKey = `${lineIdx}:${segIdx}`;

      if (rawTokens.length === 1) {
        const tokenNorm = normalizeForComparison(rawTokens[0]);
        if (
          tokenNorm.length >= 4 &&
          !NAME_STOP_WORDS.has(tokenNorm) &&
          !GENERIC_SCHEDULE_WORDS.has(tokenNorm)
        ) {
          const entry = singleWordCandidates.get(tokenNorm);
          if (entry) {
            entry.occurrences.add(occKey);
          } else {
            singleWordCandidates.set(tokenNorm, {
              occurrences: new Set([occKey]),
              display: rawTokens[0],
            });
          }
        }
        return;
      }

      const maxWin = Math.min(5, rawTokens.length);
      for (let len = 2; len <= maxWin; len++) {
        for (let start = 0; start <= rawTokens.length - len; start++) {
          const slice = rawTokens.slice(start, start + len);
          const normTokens = slice.map((w) => normalizeForComparison(w));
          const first = normTokens[0];
          const last = normTokens[normTokens.length - 1];

          if (
            NAME_STOP_WORDS.has(first) ||
            NAME_STOP_WORDS.has(last) ||
            normTokens.some((w) => GENERIC_SCHEDULE_WORDS.has(w))
          ) {
            continue;
          }

          const substantiveCount = normTokens.filter(
            (w) => !NAME_STOP_WORDS.has(w) && w.length >= 2
          ).length;
          if (substantiveCount < 2) continue;

          const key = normTokens.join(' ');
          const entry = multiWordCandidates.get(key);
          if (entry) {
            entry.occurrences.add(occKey);
          } else {
            multiWordCandidates.set(key, {
              occurrences: new Set([occKey]),
              display: slice.join(' '),
              wordCount: len,
            });
          }
        }
      }
    });
  });

  const repeatedMulti = Array.from(multiWordCandidates.values())
    .filter((item) => item.occurrences.size >= 2)
    .sort(
      (a, b) =>
        b.wordCount - a.wordCount || b.display.length - a.display.length
    );

  if (repeatedMulti.length > 0) {
    return {
      isCoVisit: true,
      speakerName: repeatedMulti[0].display,
    };
  }

  const repeatedSingle = Array.from(singleWordCandidates.values())
    .filter((item) => item.occurrences.size >= 2)
    .sort((a, b) => b.display.length - a.display.length);

  if (repeatedSingle.length > 0) {
    return {
      isCoVisit: true,
      speakerName: repeatedSingle[0].display,
    };
  }

  return { isCoVisit: false };
}

export function parseHourglassWeekendPdfText(
  rawText: string,
  s99Overrides?: Record<string, string>
): ParsedWeekendCoordinatorData {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  let homeCongregation = '';
  const ignoredLog = new Set<string>();
  const events: ParsedWeekendEvent[] = [];
  const seenEventDates = new Set<string>();
  const skippedEvents: string[] = [];
  const arrangements: Omit<TalkArrangement, 'id'>[] = [];
  const localSpeakerMap = new Map<
    string,
    { name: string; themes: SpeakerTalkTheme[] }
  >();

  const registerLocalSpeakerTheme = (
    name: string,
    outlineNumber: string,
    title: string
  ) => {
    const cleanName = name.replace(/\s+/g, ' ').trim();
    if (!cleanName) return;
    const key = normalizeForComparison(cleanName);
    let entry = localSpeakerMap.get(key);
    if (!entry) {
      entry = { name: cleanName, themes: [] };
      localSpeakerMap.set(key, entry);
    }

    const cleanOutline = outlineNumber.trim();
    const cleanTitle = title.trim();
    if (!cleanOutline && !cleanTitle) return;

    const existing = entry.themes.find((t) => {
      if (cleanOutline && t.outlineNumber === cleanOutline) return true;
      if (
        cleanTitle &&
        t.title &&
        normalizeForComparison(t.title) === normalizeForComparison(cleanTitle)
      ) {
        return true;
      }
      return false;
    });

    if (existing) {
      if (!existing.outlineNumber && cleanOutline) {
        existing.outlineNumber = cleanOutline;
      }
      if (!existing.title && cleanTitle) {
        existing.title = cleanTitle;
      }
      return;
    }

    entry.themes.push({
      id: `thm-imp-${entry.themes.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
      outlineNumber: cleanOutline,
      title: cleanTitle,
    });
  };

  interface WeekBlock {
    dateISO: string;
    rawLines: string[];
  }

  const weekBlocks: WeekBlock[] = [];
  let activeWeekBlock: WeekBlock | null = null;

  for (const rawLine of lines) {
    if (isFooterTimestampLine(rawLine) || isPageMarkerLine(rawLine)) {
      continue;
    }

    // Cabeçalho superior do Hourglass: "<Congregação> Reunião do fim de semana"
    const headerMatch = rawLine.match(
      /^(.*?)\s*Reuni[ãa]o\s+do\s+fim\s+de\s+semana$/i
    );
    if (headerMatch) {
      const candidateCongregation = headerMatch[1].trim();
      if (candidateCongregation && !homeCongregation) {
        homeCongregation = candidateCongregation;
      }
      continue;
    }

    const detectedDateISO = parsePortugueseFullDateToISO(rawLine);
    if (detectedDateISO) {
      activeWeekBlock = { dateISO: detectedDateISO, rawLines: [] };
      weekBlocks.push(activeWeekBlock);
      continue;
    }

    if (activeWeekBlock) {
      activeWeekBlock.rawLines.push(rawLine);
    }
  }

  for (const week of weekBlocks) {
    const currentDateISO = week.dateISO;
    let inDiscursosFora = false;
    let currentWeekOpeningSong: string | undefined;
    let expectingExcludedAssigneeName = false;
    const cleanedMainLines: string[] = [];
    const awayLines: string[] = [];

    for (const rawLine of week.rawLines) {
      if (inDiscursosFora) {
        const excludedCheck = checkStandaloneExcludedLine(rawLine, ignoredLog);
        if (excludedCheck.excluded) {
          expectingExcludedAssigneeName = excludedCheck.expectsNextLineName;
          continue;
        }
        const strippedAway = stripExcludedRightColumn(rawLine, ignoredLog);
        if (strippedAway) {
          awayLines.push(strippedAway);
        }
        continue;
      }

      if (expectingExcludedAssigneeName) {
        expectingExcludedAssigneeName = false;
        const looksLikeStructuralLine =
          /^Discursos?\s+fora\b/i.test(rawLine) ||
          extractWeekendSongInfo(rawLine).isSongLine ||
          checkStandaloneExcludedLine(rawLine, new Set()).excluded ||
          isSpecialEventLine(rawLine) ||
          isWatchtowerStudyHeaderLine(rawLine) ||
          Boolean(splitSpeakerAndCongregation(rawLine)) ||
          /superintendente\s+de\s+circuito/i.test(rawLine) ||
          /^#?\d{1,3}\s*(?:[-—–:.]\s*|\s+)/.test(rawLine);
        if (!looksLikeStructuralLine) {
          continue;
        }
      }

      // Capturar eventual cântico presente na semana do PDF antes de remover colunas à direita
      const rawSongInfo = extractWeekendSongInfo(rawLine);
      if (
        rawSongInfo.isSongLine &&
        rawSongInfo.isOpeningCandidate &&
        rawSongInfo.songValue &&
        !currentWeekOpeningSong
      ) {
        currentWeekOpeningSong = rawSongInfo.songValue;
      }

      // Excluir explicitamente linhas de Presidente, Dirigente de A Sentinela, Leitor de A Sentinela ou Oração Final
      const standaloneCheck = checkStandaloneExcludedLine(rawLine, ignoredLog);
      if (standaloneCheck.excluded) {
        expectingExcludedAssigneeName = standaloneCheck.expectsNextLineName;
        continue;
      }

      // Remover colunas da direita contendo Presidente / Dirigente de A Sentinela / Leitor de A Sentinela / Oração Final
      let line = stripExcludedRightColumn(rawLine, ignoredLog);
      if (!line) {
        continue;
      }

      const strippedSongInfo = extractWeekendSongInfo(line);
      if (strippedSongInfo.isSongLine) {
        if (
          strippedSongInfo.isOpeningCandidate &&
          strippedSongInfo.songValue &&
          !currentWeekOpeningSong
        ) {
          currentWeekOpeningSong = strippedSongInfo.songValue;
        }
        line = strippedSongInfo.remainingText;
        if (!line) {
          continue;
        }
      }

      if (/^Discursos?\s+fora\b/i.test(line)) {
        inDiscursosFora = true;
        continue;
      }

      if (isWatchtowerStudyHeaderLine(line)) {
        continue;
      }

      cleanedMainLines.push(line);
    }

    const coDetection = detectCircuitOverseerVisitWeek(cleanedMainLines);
    if (coDetection.isCoVisit) {
      if (!seenEventDates.has(currentDateISO)) {
        seenEventDates.add(currentDateISO);
        events.push({
          dateISO: currentDateISO,
          title: 'Visita do Superintendente de Circuito',
          notes: coDetection.speakerName
            ? `Superintendente: ${coDetection.speakerName}`
            : undefined,
        });
      }
    } else {
      let pendingTalkTitle: string | null = null;
      const currentWeekHomeArrangementIndices: number[] = [];

      for (const line of cleanedMainLines) {
        if (isSpecialEventLine(line) && !pendingTalkTitle) {
          skippedEvents.push(`${line} (${currentDateISO})`);
          continue;
        }

        if (!pendingTalkTitle) {
          pendingTalkTitle = line;
          continue;
        }

        // Segunda linha do discurso semanal: "<Orador> — <Congregação>"
        const speakerPair = splitSpeakerAndCongregation(line);
        if (speakerPair) {
          const parsedTalk = extractOptionalOutlineFromTitle(pendingTalkTitle);
          const outlineNumber =
            parsedTalk.outlineNumber ||
            findS99OutlineNumberByTitle(parsedTalk.themeTitle, s99Overrides);
          const themeTitle =
            parsedTalk.themeTitle ||
            findS99TitleByOutlineNumber(outlineNumber, s99Overrides);
          const isLocalSpeakerAtHome = homeCongregation
            ? congregationsMatch(speakerPair.congregation, homeCongregation)
            : false;

          const pushedIdx =
            arrangements.push({
              type: isLocalSpeakerAtHome ? 'local_home' : 'incoming',
              dateISO: currentDateISO,
              speakerName: speakerPair.speakerName,
              congregation: speakerPair.congregation,
              outlineNumber,
              themeTitle,
              openingSong: currentWeekOpeningSong,
              hasMedia: false,
            }) - 1;
          currentWeekHomeArrangementIndices.push(pushedIdx);

          if (isLocalSpeakerAtHome) {
            registerLocalSpeakerTheme(
              speakerPair.speakerName,
              outlineNumber,
              themeTitle
            );
          }

          pendingTalkTitle = null;
        } else {
          // Caso a linha anterior tenha sido um título ou subtítulo inesperado, atualiza o título pendente
          pendingTalkTitle = line;
        }
      }

      if (currentWeekOpeningSong) {
        for (const idx of currentWeekHomeArrangementIndices) {
          if (!arrangements[idx].openingSong) {
            arrangements[idx].openingSong = currentWeekOpeningSong;
          }
        }
      }
    }

    for (const awayLine of awayLines) {
      const awayTalk = parseAwayTalkLine(awayLine);
      if (awayTalk) {
        const resolvedTitle = findS99TitleByOutlineNumber(
          awayTalk.outlineNumber,
          s99Overrides
        );
        arrangements.push({
          type: 'outgoing',
          dateISO: currentDateISO,
          speakerName: awayTalk.speakerName,
          congregation: awayTalk.congregation,
          outlineNumber: awayTalk.outlineNumber,
          themeTitle: resolvedTitle,
          scheduleNote: awayTalk.scheduleNote,
          hasMedia: false,
        });

        registerLocalSpeakerTheme(
          awayTalk.speakerName,
          awayTalk.outlineNumber,
          resolvedTitle
        );
      }
    }
  }

  const localSpeakers: Omit<LocalSpeaker, 'id'>[] = Array.from(
    localSpeakerMap.values()
  ).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  return {
    homeCongregation,
    arrangements: arrangements.sort((a, b) => a.dateISO.localeCompare(b.dateISO)),
    localSpeakers,
    events: events.sort((a, b) => a.dateISO.localeCompare(b.dateISO)),
    skippedEvents,
    excludedFieldsCount: ignoredLog.size,
  };
}

export function isWeekendEventAlreadyCreated(
  rows: Pick<
    SpeakerSpreadsheetRow,
    'kind' | 'dateISO' | 'congregationCity' | 'talkNotes'
  >[],
  incomingEvent: { dateISO: string; title: string }
): boolean {
  const incTitleNorm = normalizeForComparison(incomingEvent.title);
  const incDate = parseLocalISODate(incomingEvent.dateISO);
  const incWeekMonday = incDate
    ? getWeekBoundsMondayToSunday(incDate).mondayISO
    : null;
  const isCoVisitIncoming = incTitleNorm.includes('superintendente');

  return rows.some((r) => {
    if (r.kind !== 'event') return false;
    const rowTextNorm = normalizeForComparison(
      `${r.congregationCity ?? ''} ${r.talkNotes ?? ''}`
    );

    if (r.dateISO === incomingEvent.dateISO) {
      if (
        (incTitleNorm && rowTextNorm.includes(incTitleNorm)) ||
        (isCoVisitIncoming &&
          (rowTextNorm.includes('superintendente') ||
            rowTextNorm.includes('visita')))
      ) {
        return true;
      }
    }

    if (
      isCoVisitIncoming &&
      incWeekMonday &&
      (rowTextNorm.includes('superintendente') ||
        rowTextNorm.includes('visita do sc') ||
        rowTextNorm.includes('visita sc'))
    ) {
      const rDate = parseLocalISODate(r.dateISO);
      if (
        rDate &&
        getWeekBoundsMondayToSunday(rDate).mondayISO === incWeekMonday
      ) {
        return true;
      }
    }

    return false;
  });
}
