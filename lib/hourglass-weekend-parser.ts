import { LocalSpeaker, SpeakerTalkTheme, TalkArrangement } from './types';
import {
  findS99OutlineNumberByTitle,
  findS99TitleByOutlineNumber,
} from './s99-talk-themes';

export interface ParsedWeekendCoordinatorData {
  homeCongregation: string;
  arrangements: Omit<TalkArrangement, 'id'>[];
  localSpeakers: Omit<LocalSpeaker, 'id'>[];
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

/**
 * Remove rigorosamente qualquer menção a:
 * - Presidente + designado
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
      regex: /\s*\bPresidente\b.*$/i,
    },
    {
      label: 'Leitor de A Sentinela',
      regex: /\s*\bLeitor\s+de\s+A\s+Sentinela\b.*$/i,
    },
    {
      label: 'Oração Final',
      regex: /\s*\bOra[çc][ãa]o\s+final\b.*$/i,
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

function isStandaloneExcludedLine(
  line: string,
  ignoredLog: Set<string>
): boolean {
  const trimmed = line.trim();
  if (/^Presidente\b/i.test(trimmed)) {
    ignoredLog.add('Presidente');
    return true;
  }
  if (/^Leitor\s+de\s+A\s+Sentinela\b/i.test(trimmed)) {
    ignoredLog.add('Leitor de A Sentinela');
    return true;
  }
  if (/^Ora[çc][ãa]o\s+(?:final|inicial)\b/i.test(trimmed)) {
    ignoredLog.add('Oração Final');
    return true;
  }
  return false;
}

function splitSpeakerAndCongregation(
  line: string
): { speakerName: string; congregation: string } | null {
  // Prioriza travessão (— ou –) pois nomes de congregação frequentemente usam hífen normal (-)
  const emDashMatch = line.match(/^(.+?)\s+[—–]\s+(.+)$/);
  if (emDashMatch) {
    return {
      speakerName: emDashMatch[1].trim(),
      congregation: emDashMatch[2].trim(),
    };
  }

  const hyphenMatch = line.match(/^(.+?)\s+-\s+(.+)$/);
  if (hyphenMatch) {
    return {
      speakerName: hyphenMatch[1].trim(),
      congregation: hyphenMatch[2].trim(),
    };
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
    /\b(?:C[âa]ntico(?:\s+(final|intermedi[áa]rio|inicial|de\s+abertura))?|Canto)\s*(?:n[º°.]?\s*)?(?:[:\-–—]\s*|\s+)(\d{1,3})(?:\s*[:\-–—]\s*([^\n]+?))?(?=\s*(?:\bPresidente\b|\bLeitor\s+de\s+A\s+Sentinela\b|\bOra[çc][ãa]o\b|$))/i;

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
    qualifier.includes('final') || qualifier.includes('intermedi');
  const num = match[2].trim();
  const rawTitle = (match[3] ?? '')
    .replace(/\s+e\s+ora[çc][ãa]o.*$/i, '')
    .trim();
  const songValue = rawTitle ? `${num} - ${rawTitle}` : num;

  const remainingText = line
    .replace(match[0], ' ')
    .replace(/\b(?:e\s+)?ora[çc][ãa]o(?:\s+(?:inicial|final))?\b/gi, ' ')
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

  let currentDateISO: string | null = null;
  let inDiscursosFora = false;
  let pendingTalkTitle: string | null = null;
  let currentWeekOpeningSong: string | undefined;
  let currentWeekHomeArrangementIndices: number[] = [];

  for (const rawLine of lines) {
    if (isFooterTimestampLine(rawLine) || isPageMarkerLine(rawLine)) {
      continue;
    }

    // Cabeçalho superior do Hourglass: "<Congregação> Reunião do fim de semana"
    const headerMatch = rawLine.match(/^(.*?)\s*Reuni[ãa]o\s+do\s+fim\s+de\s+semana$/i);
    if (headerMatch) {
      const candidateCongregation = headerMatch[1].trim();
      if (candidateCongregation && !homeCongregation) {
        homeCongregation = candidateCongregation;
      }
      continue;
    }

    // Nova semana (data do fim de semana)
    const detectedDateISO = parsePortugueseFullDateToISO(rawLine);
    if (detectedDateISO) {
      currentDateISO = detectedDateISO;
      inDiscursosFora = false;
      pendingTalkTitle = null;
      currentWeekOpeningSong = undefined;
      currentWeekHomeArrangementIndices = [];
      continue;
    }

    if (!currentDateISO) {
      continue;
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
      for (const idx of currentWeekHomeArrangementIndices) {
        if (!arrangements[idx].openingSong) {
          arrangements[idx].openingSong = currentWeekOpeningSong;
        }
      }
    }

    // Excluir explicitamente linhas que começam com Presidente, Leitor de A Sentinela ou Oração Final
    if (isStandaloneExcludedLine(rawLine, ignoredLog)) {
      continue;
    }

    // Remover colunas da direita contendo Presidente / Leitor de A Sentinela / Oração Final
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
        for (const idx of currentWeekHomeArrangementIndices) {
          if (!arrangements[idx].openingSong) {
            arrangements[idx].openingSong = currentWeekOpeningSong;
          }
        }
      }
      line = strippedSongInfo.remainingText;
      if (!line) {
        continue;
      }
    }

    if (/^Discursos?\s+fora\b/i.test(line)) {
      inDiscursosFora = true;
      pendingTalkTitle = null;
      continue;
    }

    if (inDiscursosFora) {
      const awayTalk = parseAwayTalkLine(line);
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
        continue;
      }
    }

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

  const localSpeakers: Omit<LocalSpeaker, 'id'>[] = Array.from(
    localSpeakerMap.values()
  ).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  return {
    homeCongregation,
    arrangements: arrangements.sort((a, b) => a.dateISO.localeCompare(b.dateISO)),
    localSpeakers,
    skippedEvents,
    excludedFieldsCount: ignoredLog.size,
  };
}
