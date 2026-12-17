import {
  ExtractedMeetingBlock,
  ExtractedMeetingPartInput,
  MeetingSection,
  MeetingType,
  ParsedHourglassResult,
} from './types';
import { getWeekBoundsMondayToSunday, toLocalISODate } from './week-utils';

const MONTH_MAP: Record<string, number> = {
  janeiro: 0,
  fevereiro: 1,
  marco: 2,
  março: 2,
  abril: 3,
  maio: 4,
  junho: 5,
  julho: 6,
  agosto: 7,
  setembro: 8,
  outubro: 9,
  novembro: 10,
  dezembro: 11,
};

const WEEK_HEADER_REGEX =
  /^(\d{1,2}(?:º|°)?\s+de\s+[a-zçãõéíóú]+\s+de\s+\d{4})\s*\|\s*(.+)$/i;

const DATE_ONLY_HEADER_REGEX =
  /^(\d{1,2}(?:º|°)?\s+de\s+[a-zçãõéíóú]+\s+de\s+\d{4})$/i;

const DATE_WITH_TRAILING_PIPE_REGEX =
  /^(\d{1,2}(?:º|°)?\s+de\s+[a-zçãõéíóú]+\s+de\s+\d{4})\s*\|\s*$/i;

const CHAPTER_SEQUENCE_REGEX =
  /^(?:[-–,;]\s*)?\d+(?:\s*(?:[-–,:;]|e|a)\s*\d+)*[,;]?$/i;

const TRAILING_CHAPTER_SEQUENCE_REGEX =
  /\s+(\d+(?:\s*(?:[-–,;]|e|a)\s*\d+)*)\s*$/i;

const BIBLE_BOOK_AND_CHAPTERS_REGEX =
  /^(?:[1-3](?:[º°]\.?)?\s+)?[A-Za-zÀ-ÖØ-öø-ÿ]+(?:\s+(?:de|da|do|das|dos)\s+[A-Za-zÀ-ÖØ-öø-ÿ]+)*\s+\d+(?:\s*(?:[-–,:;]|e|a)\s*\d+)*$/i;

const NUMBERED_PART_REGEX =
  /^(\d+)\.\s+(.+?)\s*\((\d+)\s*min(?:s|utos?)?\.?\)\s*(.+)$/i;

const NUMBERED_PART_NO_NAME_REGEX =
  /^(\d+)\.\s+(.+?)\s*\((\d+)\s*min(?:s|utos?)?\.?\)\s*$/i;

const CIRCUIT_OVERSEER_REGEX =
  /Tema do discurso de serviço do superintendente de circuito(?:\s*\(meio de semana\))?/i;

const ASSEMBLY_OR_CONGRESS_REGEX =
  /(assembleia\s+de\s+circuito|congresso)/i;

const INLINE_CHAIRMAN_REGEX =
  /(?:^|\s|\|)Presidente(?:\s+da\s+reuni[aã]o)?(?:\s*[:\-–]\s*|\s+)(.+)$/i;

const LINE_CHAIRMAN_REGEX =
  /^Presidente(?:\s+da\s+reuni[aã]o)?(?:\s*[:\-–]\s*|\s+)(.+)$/i;

const PRAYER_KEYWORD_REGEX =
  /(?:^|[\s|•·\-–:])(Ora[çc][ãa]o(?:\s+(?:inicial|final|de\s+abertura|de\s+encerramento))?)\b/i;

const SONG_KEYWORD_REGEX =
  /(?:^|[\s|•·\-–;,)])(?:C[âa]ntico|Canto)(?:\s+(?:inicial|intermedi[áa]rio|final|de\s+abertura|de\s+encerramento))?(?:\s*(?:n[º°.]?\s*)?[:\-–—]?\s*)(\d{1,3})(?=$|[\s:.\-–—|,;()•·/])(?!(?::\d))(.*)$/i;

const TIME_ONLY_SEGMENT_REGEX =
  /^\d{1,2}[:h]\d{2}(?:\s*(?:h|hs|hrs?))?(?:\s*[-–aàs]\s*\d{1,2}[:h]\d{2}(?:\s*(?:h|hs|hrs?))?)?$/i;

const PRINT_TIMESTAMP_LINE_REGEX =
  /^\d{1,2}\/\d{1,2}\/\d{2,4}(?:[,\s]+\d{1,2}:\d{2}(?::\d{2})?)?$/;

function hasExplicitPrayerWithSong(text: string): boolean {
  return (
    /(?:^|[|•·;/,]\s*|\be\s+)ora[çc][ãa]o\b|ora[çc][ãa]o(?:\s+(?:inicial|final|de\s+abertura|de\s+encerramento))?\s*[:\-–]|ora[çc][ãa]o\s+(?:inicial|final|de\s+abertura|de\s+encerramento)\b/i.test(
      text
    ) || /\bOra[çc][ãa]o(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]|\s*$)/.test(text)
  );
}

export function cleanChairmanName(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/^\s*Presidente(?:\s+da\s+reuni[aã]o)?\s*[:\-–|•·]*\s*/i, '')
    .replace(
      /\s*(?:[|•·;/]|\s)\s*(?:Presidente|Canto|C[âa]ntico|Ora[çc][ãa]o|Conselheiro(?:\s+auxiliar)?|Sal[ãa]o|Sala\s+[A-Z0-9]+|Leitor|Dirigente|Coment[áa]rios|Ajudante|Estudante|Anfitri[ãa]o|Indicador|Local|Hor[áa]rio|TESOUROS|FA[ÇC]A|NOSSA)\b.*$/i,
      ''
    )
    .replace(/\s*\/.*$/g, '')
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .replace(/\s+\d{1,2}:\d{2}\b.*$/g, '')
    .replace(/\s+\d+\s*min\.?\b.*$/i, '')
    .replace(/\s+\d+\.\s+.*$/g, '')
    .replace(TRAILING_CHAPTER_SEQUENCE_REGEX, '')
    .replace(/[|•·\-–:;,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || undefined;
}

const LOWERCASE_CONNECTORS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

function formatBibleBookTitleCase(book: string): string {
  return book
    .trim()
    .split(/\s+/)
    .map((word, idx) => {
      if (/^\d+$/.test(word)) return word;
      const lower = word.toLocaleLowerCase('pt-BR');
      if (idx > 0 && LOWERCASE_CONNECTORS.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1);
    })
    .join(' ');
}

export function cleanBibleWeekText(raw?: string): string {
  const firstNonTimeSegment =
    (raw ?? '')
      .split('|')
      .map((s) => s.trim())
      .find((s) => Boolean(s) && !TIME_ONLY_SEGMENT_REGEX.test(s)) ?? '';

  const base = firstNonTimeSegment
    .replace(/^\s*(?:Leitura(?:\s+da\s+B[íi]blia)?)\s*[:\-–]\s*/i, '')
    .replace(
      /^\s*\d{1,2}[:h]\d{2}(?:\s*(?:h|hs|hrs?))?(?:\s*[-–]\s*|\s+)(?=[A-Za-zÀ-ÖØ-öø-ÿ])/i,
      ''
    )
    .replace(
      /\s*(?:[|•·;/]|\s)\s*(?:Presidente|Canto|C[âa]ntico\s+\d+|Ora[çc][ãa]o|Sal[ãa]o|Sala\s+[A-Z0-9]+|Coment[áa]rios|TESOUROS)\b.*$/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (!base || TIME_ONLY_SEGMENT_REGEX.test(base)) return '';

  const bibleMatch = base.match(
    /^((?:[1-3](?:[º°]\.?)?\s+)?[A-Za-zÀ-ÖØ-öø-ÿ]+(?:\s+(?:de|da|do|das|dos)\s+[A-Za-zÀ-ÖØ-öø-ÿ]+)*)\s+(\d+(?:\s*(?:[-–,:;]|e|a)\s*\d+)*)/i
  );

  if (bibleMatch) {
    const book = formatBibleBookTitleCase(bibleMatch[1]);
    const chapters = bibleMatch[2]
      .replace(/\s*([-–:])\s*/g, '$1')
      .replace(/\s*([,;])\s*/g, '$1 ')
      .replace(/\s+/g, ' ')
      .trim();
    return `${book} ${chapters}`;
  }

  if (
    !ASSEMBLY_OR_CONGRESS_REGEX.test(base) &&
    /^(?:[1-3](?:[º°]\.?)?\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]+$/.test(base)
  ) {
    return formatBibleBookTitleCase(base);
  }

  return base;
}

function cleanPrayerAssignee(raw?: string): string | undefined {
  if (!raw) return undefined;
  let cleaned = raw
    .replace(/^\s*(?:\(\d+\s*min\.?\))?\s*[:\-–|•·]*\s*/i, '')
    .replace(
      /\s*\b(?:Presidente(?:\s+da\s+reuni[aã]o)?|Canto|C[âa]ntico|Ora[çc][ãa]o|TESOUROS|FA[ÇC]A SEU MELHOR|NOSSA VIDA|DISCURSO P[ÚU]BLICO|ESTUDO DE A SENTINELA|Coment[áa]rios)\b.*$/i,
      ''
    )
    .replace(/\s+\d{1,2}:\d{2}\s*$/, '')
    .replace(/\s*(?:\(\d+\s*min\.?\)|[:\-–|•·]+)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Caso ainda comece com número de cântico isolado após separador
  cleaned = cleaned.replace(/^\d+\s*[|•·\-–:]\s*/, '').trim();

  if (!cleaned) return undefined;
  if (/^[\d\s:;.,\-–|•·/()]+$/.test(cleaned)) return undefined;
  if (/^\d{1,2}:\d{2}$/.test(cleaned)) return undefined;
  if (
    /^(?:Presidente|Canto|C[âa]ntico|Ora[çc][ãa]o|Coment[áa]rios|TESOUROS|FA[ÇC]A|NOSSA|DISCURSO|ESTUDO)\b/i.test(
      cleaned
    )
  ) {
    return undefined;
  }

  return cleaned;
}

function extractPrayerFromLine(line: string): {
  matchedPrayerKeyword: boolean;
  kind?: 'initial' | 'final';
  assignee?: string;
} {
  const match = line.match(PRAYER_KEYWORD_REGEX);
  if (!match || match.index === undefined) {
    return { matchedPrayerKeyword: false };
  }

  const keyword = match[1].toLowerCase();
  const kind: 'initial' | 'final' | undefined =
    /final|encerramento/.test(keyword)
      ? 'final'
      : /inicial|abertura/.test(keyword)
        ? 'initial'
        : undefined;

  const afterKeyword = line.slice(match.index + match[0].length);
  const assignee = cleanPrayerAssignee(afterKeyword);

  return {
    matchedPrayerKeyword: true,
    kind,
    assignee,
  };
}

function cleanSongTheme(rawRest: string): string {
  let theme = rawRest
    .replace(/^\s*[:\-–—|•·.]+\s*/, '')
    .replace(
      /\s*(?:[|•·;/,]\s*(?:(?:e|ou)\s+)?(?:Presidente(?:\s+da\s+reuni[aã]o)?|Ora[çc][ãa]o(?:\s+(?:inicial|final|de\s+abertura|de\s+encerramento))?|Coment[áa]rios(?:\s+(?:iniciais|finais))?|Conselheiro(?:\s+auxiliar)?|Sal[ãa]o|Sala\s+[A-Z0-9]+|Local|Hor[áa]rio|TESOUROS|FA[ÇC]A SEU MELHOR|NOSSA VIDA|DISCURSO P[ÚU]BLICO|ESTUDO DE A SENTINELA)\b.*|\s+(?:(?:e|ou)\s+)?(?:Presidente(?:\s+da\s+reuni[aã]o)?|Coment[áa]rios(?:\s+(?:iniciais|finais))?|Conselheiro(?:\s+auxiliar)?|Sal[ãa]o|Sala\s+[A-Z0-9]+|TESOUROS|FA[ÇC]A SEU MELHOR|NOSSA VIDA|DISCURSO P[ÚU]BLICO|ESTUDO DE A SENTINELA)\b.*|\s+e\s+Ora[çc][ãa]o(?:\s+(?:inicial|final|de\s+abertura|de\s+encerramento))?(?:\s*[:\-–.,;(•·/|].*|\s*$|\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ].*)|\s+Ora[çc][ãa]o(?:\s+(?:inicial|final|de\s+abertura|de\s+encerramento))?\s*[:\-–.,;(•·/|].*|\s+Ora[çc][ãa]o\s+(?:inicial|final|de\s+abertura|de\s+encerramento)\b.*|\(\s*(?:e\s+)?ora[çc][ãa]o\b[^)]*\).*$)/i,
      ''
    )
    .replace(/\s+Ora[çc][ãa]o(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ].*|\s*$)/, '')
    .replace(/\s*[|•·]\s*.*$/, '')
    .replace(/(?<=\S)\s*\(\s*\d+\s*min(?:s|utos?)?\.?\s*\).*$/i, '')
    .replace(/\s*\(\s*\d+\s*min(?:s|utos?)?\.?\s*\)\s*/gi, ' ')
    .replace(/\s+\d+\s*min(?:s|utos?)?\.?\s*$/i, '')
    .replace(/\s+\d{1,2}:\d{2}\s*$/, '')
    .replace(/^\s*["“](.+?)["”]\s*$/, '$1')
    .replace(/[\s:;\-–—,|•·]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (/^(?:e|ou)$/i.test(theme)) {
    theme = '';
  }
  return theme;
}

function extractSongFromLine(line: string): {
  matchedSong: boolean;
  songNumber?: string;
  theme?: string;
  title?: string;
} {
  const match = line.match(SONG_KEYWORD_REGEX);
  if (!match) {
    return { matchedSong: false };
  }
  const songNumber = String(parseInt(match[1], 10));
  const theme = cleanSongTheme(match[2] ?? '');
  const title = theme
    ? `Cântico ${songNumber}: ${theme}`
    : `Cântico ${songNumber}`;

  return {
    matchedSong: true,
    songNumber,
    theme,
    title,
  };
}

function extractColumnsFromHeaderLine(text: string): {
  leftText: string;
  chairmanName?: string;
  prayer?: { kind?: 'initial' | 'final'; assignee: string };
  songTitle?: string;
} {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return { leftText: '' };
  }

  const chairmanMatch = normalized.match(
    /(?:^|\s|\|)Presidente(?:\s+da\s+reuni[aã]o)?(?:\s*[:\-–]\s*|\s+)/i
  );
  const prayerMatch = normalized.match(PRAYER_KEYWORD_REGEX);
  const songMatch = normalized.match(SONG_KEYWORD_REGEX);

  const indices: number[] = [];
  if (chairmanMatch && chairmanMatch.index !== undefined) {
    indices.push(chairmanMatch.index);
  }
  if (prayerMatch && prayerMatch.index !== undefined) {
    indices.push(prayerMatch.index);
  }
  if (songMatch && songMatch.index !== undefined) {
    indices.push(songMatch.index);
  }

  const splitAt = indices.length > 0 ? Math.min(...indices) : -1;
  const leftText = (splitAt >= 0 ? normalized.slice(0, splitAt) : normalized)
    .replace(/\|\s*$/, '')
    .trim();
  const rightText = splitAt >= 0 ? normalized.slice(splitAt).trim() : '';

  let chairmanName: string | undefined;
  if (rightText) {
    const cMatch = rightText.match(INLINE_CHAIRMAN_REGEX);
    if (cMatch) {
      chairmanName = cleanChairmanName(cMatch[1]);
    }
  }

  let songTitle: string | undefined;
  if (rightText) {
    const songInfo = extractSongFromLine(rightText);
    if (songInfo.matchedSong && songInfo.title) {
      songTitle = songInfo.title;
    }
  }

  let prayer: { kind?: 'initial' | 'final'; assignee: string } | undefined;
  if (rightText && (!songTitle || hasExplicitPrayerWithSong(rightText))) {
    const pInfo = extractPrayerFromLine(rightText);
    if (pInfo.matchedPrayerKeyword && pInfo.assignee) {
      prayer = { kind: pInfo.kind, assignee: pInfo.assignee };
    }
  }

  return { leftText, chairmanName, prayer, songTitle };
}

export function splitWeekTextAndChairman(
  rawWeekText?: string,
  explicitChairman?: string
): { weekText: string; chairmanName?: string } {
  const base = (rawWeekText ?? '').replace(/\s+/g, ' ').trim();
  let weekSource = base;
  let rawChairman = explicitChairman;

  const inlineMatch = base.match(INLINE_CHAIRMAN_REGEX);
  if (inlineMatch) {
    weekSource = base.slice(0, inlineMatch.index ?? 0).trim();
    if (!rawChairman) {
      rawChairman = inlineMatch[1];
    }
  }

  const normalizedWeekForCheck =
    weekSource
      .split('|')
      .map((s) => s.trim())
      .find((s) => Boolean(s) && !TIME_ONLY_SEGMENT_REGEX.test(s)) ?? '';
  if (
    normalizedWeekForCheck &&
    !/\d/.test(normalizedWeekForCheck) &&
    !ASSEMBLY_OR_CONGRESS_REGEX.test(normalizedWeekForCheck) &&
    rawChairman
  ) {
    const preStopperChairman = rawChairman
      .replace(/^\s*Presidente(?:\s+da\s+reuni[aã]o)?\s*[:\-–|•·]*\s*/i, '')
      .replace(
        /\s*(?:[|•·;/]|\s)\s*(?:Presidente|Canto|C[âa]ntico|Ora[çc][ãa]o|Conselheiro(?:\s+auxiliar)?|Sal[ãa]o|Sala\s+[A-Z0-9]+|Leitor|Dirigente|Coment[áa]rios|Ajudante|Estudante|Anfitri[ãa]o|Indicador|Local|Hor[áa]rio|TESOUROS|FA[ÇC]A|NOSSA)\b.*$/i,
        ''
      )
      .trim();
    const chapterRescue = preStopperChairman.match(
      TRAILING_CHAPTER_SEQUENCE_REGEX
    );
    if (chapterRescue) {
      weekSource = `${normalizedWeekForCheck} ${chapterRescue[1]}`;
    }
  }

  const chairmanName = cleanChairmanName(rawChairman);
  const weekText = cleanBibleWeekText(weekSource);
  return { weekText, chairmanName };
}

export function formatCleanMeetingHeader(
  rawDateLabel?: string,
  explicitChairman?: string,
  explicitWeekText?: string
): {
  headerText: string;
  datePart?: string;
  weekText: string;
  chairmanName?: string;
} {
  const trimmed = (rawDateLabel ?? '').replace(/\s+/g, ' ').trim();
  const explicitWeekClean = explicitWeekText
    ? splitWeekTextAndChairman(explicitWeekText, explicitChairman).weekText
    : '';

  if (!trimmed) {
    return {
      headerText: explicitWeekClean,
      weekText: explicitWeekClean,
      chairmanName: cleanChairmanName(explicitChairman),
    };
  }

  const pipeParts = trimmed.split(/\s*\|\s*/);
  if (pipeParts.length >= 2) {
    const datePart = pipeParts[0];
    const nonTimeParts = pipeParts
      .slice(1)
      .map((s) => s.trim())
      .filter((s) => Boolean(s) && !TIME_ONLY_SEGMENT_REGEX.test(s));
    const combinedRemainder = nonTimeParts.join(' | ');
    const remainderChairmanSplit = splitWeekTextAndChairman(
      combinedRemainder,
      explicitChairman
    );
    const firstNonTime = nonTimeParts[0] ?? '';
    const firstSegmentSplit = splitWeekTextAndChairman(
      firstNonTime,
      explicitChairman
    );
    let cleanWeekText =
      (/\d/.test(remainderChairmanSplit.weekText) &&
      !/\d/.test(firstSegmentSplit.weekText)
        ? remainderChairmanSplit.weekText
        : firstSegmentSplit.weekText) ||
      remainderChairmanSplit.weekText ||
      cleanBibleWeekText(firstNonTime);

    if (
      explicitWeekClean &&
      (!cleanWeekText ||
        (!/\d/.test(cleanWeekText) && /\d/.test(explicitWeekClean)))
    ) {
      cleanWeekText = explicitWeekClean;
    }

    return {
      headerText: cleanWeekText ? `${datePart} | ${cleanWeekText}` : datePart,
      datePart,
      weekText: cleanWeekText,
      chairmanName:
        firstSegmentSplit.chairmanName || remainderChairmanSplit.chairmanName,
    };
  }

  if (DATE_ONLY_HEADER_REGEX.test(trimmed) && explicitWeekClean) {
    return {
      headerText: `${trimmed} | ${explicitWeekClean}`,
      datePart: trimmed,
      weekText: explicitWeekClean,
      chairmanName: cleanChairmanName(explicitChairman),
    };
  }

  const { weekText, chairmanName } = splitWeekTextAndChairman(
    trimmed,
    explicitChairman
  );
  const resolvedWeekText =
    explicitWeekClean &&
    (!weekText || (!/\d/.test(weekText) && /\d/.test(explicitWeekClean)))
      ? explicitWeekClean
      : weekText || trimmed;

  return {
    headerText: resolvedWeekText,
    weekText: resolvedWeekText,
    chairmanName,
  };
}

function parsePortugueseDateToISO(dateStr: string): {
  iso: string;
  weekStartISO: string;
  weekEndISO: string;
} | null {
  const match = dateStr
    .trim()
    .match(/^(\d{1,2})(?:º|°)?\s+de\s+([a-zçãõéíóú]+)\s+de\s+(\d{4})$/i);
  if (!match) return null;

  const day = parseInt(match[1], 10);
  const monthKey = match[2].toLowerCase();
  const year = parseInt(match[3], 10);
  const month = MONTH_MAP[monthKey];

  if (month === undefined || Number.isNaN(day) || Number.isNaN(year)) {
    return null;
  }

  const dt = new Date(year, month, day, 12, 0, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;

  const bounds = getWeekBoundsMondayToSunday(dt);
  return {
    iso: toLocalISODate(dt),
    weekStartISO: bounds.mondayISO,
    weekEndISO: bounds.sundayISO,
  };
}

function isLineHeaderStopper(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (PRINT_TIMESTAMP_LINE_REGEX.test(trimmed)) return true;
  if (WEEK_HEADER_REGEX.test(trimmed)) return true;
  if (DATE_ONLY_HEADER_REGEX.test(trimmed)) return true;
  if (DATE_WITH_TRAILING_PIPE_REGEX.test(trimmed)) return true;
  if (/^(?:Presidente|Canto|Cântico|Oração|Coment[áa]rios)\b/i.test(trimmed)) {
    return true;
  }
  if (/^\d+\.\s+/.test(trimmed)) return true;
  if (CIRCUIT_OVERSEER_REGEX.test(trimmed)) return true;
  if (
    /^(?:TESOUROS DA PALAVRA DE DEUS|FAÇA SEU MELHOR NO MINISTÉRIO|NOSSA VIDA CRISTÃ|DISCURSO PÚBLICO|ESTUDO DE A SENTINELA)/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

function splitAssignees(rawNames: string): {
  assignee: string;
  assistant?: string;
} {
  const cleaned = rawNames.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { assignee: 'A designar' };
  }

  const slashParts = cleaned
    .split(/\s*\/\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (slashParts.length === 2) {
    return {
      assignee: slashParts[0],
      assistant: slashParts[1],
    };
  }

  return { assignee: cleaned };
}

function inferMidweekSection(
  line: string,
  currentSection: MeetingSection,
  partNumber?: number,
  title?: string
): MeetingSection {
  const l = line.toLowerCase();
  if (l.includes('tesouros da palavra')) return 'tesouros';
  if (l.includes('faça seu melhor')) return 'ministerio';
  if (l.includes('nossa vida cristã')) return 'vida_crista';

  if (title) {
    const t = title.toLowerCase();
    if (
      t.includes('joias espirituais') ||
      t.includes('leitura da bíblia')
    ) {
      return 'tesouros';
    }
    if (
      t.includes('estudo bíblico de congregação') ||
      t.includes('superintendente de circuito') ||
      t.includes('necessidades locais')
    ) {
      return 'vida_crista';
    }
  }

  if (partNumber !== undefined) {
    if (currentSection === 'vida_crista') return 'vida_crista';
    if (partNumber <= 3 && currentSection === 'tesouros') return 'tesouros';
    if (partNumber <= 6) return 'ministerio';
    return 'vida_crista';
  }

  return currentSection;
}

/**
 * Parser 100% local e determinístico via Regex para textos extraídos de PDFs do Hourglass
 * (padrão Meio de Semana), separando semanas, partes numeradas e casos especiais.
 */
export function parseHourglassPdfText(rawText: string): ExtractedMeetingBlock[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  interface CollectedPrayer {
    kind?: 'initial' | 'final';
    assignee: string;
    afterParts: boolean;
  }

  const weeks: ExtractedMeetingBlock[] = [];
  let currentWeek: ExtractedMeetingBlock | null = null;
  let currentSection: MeetingSection = 'tesouros';
  let currentWeekPrayers: CollectedPrayer[] = [];

  const recordPrayer = (
    assignee: string | undefined,
    kind?: 'initial' | 'final',
    afterParts = false
  ) => {
    if (!assignee) return;
    currentWeekPrayers.push({ kind, assignee, afterParts });
  };

  const flushCurrentWeek = () => {
    if (currentWeek) {
      if (currentWeekPrayers.length >= 2) {
        const explicitInitial = currentWeekPrayers.find(
          (p) => p.kind === 'initial'
        );
        const explicitFinal = [...currentWeekPrayers]
          .reverse()
          .find((p) => p.kind === 'final');

        currentWeek.openingPrayerAssignee =
          explicitInitial?.assignee ?? currentWeekPrayers[0].assignee;
        currentWeek.closingPrayerAssignee =
          explicitFinal?.assignee ??
          currentWeekPrayers[currentWeekPrayers.length - 1].assignee;
      } else if (currentWeekPrayers.length === 1) {
        const only = currentWeekPrayers[0];
        if (only.kind === 'final' || only.afterParts) {
          currentWeek.closingPrayerAssignee = only.assignee;
        } else {
          currentWeek.openingPrayerAssignee = only.assignee;
        }
      }

      weeks.push(currentWeek);
      currentWeek = null;
      currentWeekPrayers = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // Se a data veio isolada (com ou sem '|' no fim) em uma linha, unir com a continuação do cabeçalho na linha seguinte
    if (i + 1 < lines.length) {
      const nextLine = lines[i + 1];
      const isSectionOrPartStopper =
        PRINT_TIMESTAMP_LINE_REGEX.test(nextLine) ||
        WEEK_HEADER_REGEX.test(nextLine) ||
        DATE_ONLY_HEADER_REGEX.test(nextLine) ||
        DATE_WITH_TRAILING_PIPE_REGEX.test(nextLine) ||
        /^(?:Canto|C[âa]ntico|Ora[çc][ãa]o|Coment[áa]rios)\b/i.test(nextLine) ||
        /^\d+\.\s+/.test(nextLine) ||
        CIRCUIT_OVERSEER_REGEX.test(nextLine) ||
        /^(?:TESOUROS DA PALAVRA DE DEUS|FA[ÇC]A SEU MELHOR NO MINIST[ÉE]RIO|NOSSA VIDA CRIST[ÃA]|DISCURSO P[ÚU]BLICO|ESTUDO DE A SENTINELA)/i.test(
          nextLine
        );

      if (
        DATE_ONLY_HEADER_REGEX.test(line) &&
        (nextLine.startsWith('|') || !isSectionOrPartStopper)
      ) {
        line = nextLine.startsWith('|')
          ? `${line} ${nextLine}`.replace(/\s+/g, ' ').trim()
          : `${line} | ${nextLine}`.replace(/\s+/g, ' ').trim();
        i++;
      } else if (
        DATE_WITH_TRAILING_PIPE_REGEX.test(line) &&
        !isSectionOrPartStopper
      ) {
        line = `${line} ${nextLine}`.replace(/\s+/g, ' ').trim();
        i++;
      }
    }

    // 1. Início de cada semana: DD de [mês] de AAAA | TEXTO BÍBLICO
    const headerMatch = line.match(WEEK_HEADER_REGEX);
    if (headerMatch) {
      flushCurrentWeek();
      currentSection = 'tesouros';

      const datePart = headerMatch[1].trim();
      const firstLineCols = extractColumnsFromHeaderLine(headerMatch[2]);

      const leftParts: string[] = [];
      if (firstLineCols.leftText) {
        leftParts.push(firstLineCols.leftText);
      }

      let headerChairman = firstLineCols.chairmanName;
      const headerPrayers: Array<{
        kind?: 'initial' | 'final';
        assignee: string;
      }> = [];
      const headerSongs: string[] = [];
      if (firstLineCols.prayer) {
        headerPrayers.push(firstLineCols.prayer);
      }
      if (firstLineCols.songTitle) {
        headerSongs.push(firstLineCols.songTitle);
      }

      // Concatenar linhas seguintes caso o livro, os capítulos (ex: 9-10, 3-5, 7-8) ou segunda barra "|" quebrem para a linha de baixo,
      // separando antes o bloco da coluna direita (Presidente / Oração) para não misturar capítulos no nome do presidente
      while (i + 1 < lines.length) {
        const nextLine = lines[i + 1];

        if (
          LINE_CHAIRMAN_REGEX.test(nextLine) &&
          i + 2 < lines.length &&
          CHAPTER_SEQUENCE_REGEX.test(lines[i + 2].trim())
        ) {
          const midCols = extractColumnsFromHeaderLine(nextLine);
          if (!headerChairman && midCols.chairmanName) {
            headerChairman = midCols.chairmanName;
          }
          if (midCols.prayer) {
            headerPrayers.push(midCols.prayer);
          }
          if (midCols.songTitle) {
            headerSongs.push(midCols.songTitle);
          }
          i++;
          continue;
        }

        if (isLineHeaderStopper(nextLine)) {
          break;
        }

        const nextCols = extractColumnsFromHeaderLine(nextLine);
        const nextLeft = nextCols.leftText;

        const looksLikeContinuation =
          Boolean(nextLeft) &&
          !PRINT_TIMESTAMP_LINE_REGEX.test(nextLeft) &&
          !/^(?:SAL[ÃA]O|SALA\b|LOCAL\b|HOR[ÁA]RIO\b|AUDIT[ÓO]RIO\b)/i.test(
            nextLeft
          ) &&
          !(
            /^\d{1,2}[:h]\d{2}\b/i.test(nextLeft) && !nextLeft.includes('|')
          ) &&
          (nextLeft.startsWith('|') ||
            CHAPTER_SEQUENCE_REGEX.test(nextLeft) ||
            BIBLE_BOOK_AND_CHAPTERS_REGEX.test(nextLeft) ||
            /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9\s\-–,;:|()]+$/.test(nextLeft) ||
            ASSEMBLY_OR_CONGRESS_REGEX.test(nextLeft));

        if (!looksLikeContinuation) {
          break;
        }

        leftParts.push(nextLeft);
        if (!headerChairman && nextCols.chairmanName) {
          headerChairman = nextCols.chairmanName;
        }
        if (nextCols.prayer) {
          headerPrayers.push(nextCols.prayer);
        }
        if (nextCols.songTitle) {
          headerSongs.push(nextCols.songTitle);
        }
        i++;
      }

      const combinedLeft = leftParts.join(' ').replace(/\s+/g, ' ').trim();
      const leftPipeSegments = combinedLeft
        .split('|')
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && !TIME_ONLY_SEGMENT_REGEX.test(s));

      const rawWeekText = leftPipeSegments[0] || '';
      const rawAfterSecondPipe = leftPipeSegments.slice(1).join(' | ').trim();

      const weekSplit = splitWeekTextAndChairman(rawWeekText, headerChairman);
      const afterSplit = splitWeekTextAndChairman(
        rawAfterSecondPipe,
        weekSplit.chairmanName
      );
      const weekText = weekSplit.weekText || rawWeekText;
      const afterSecondPipe = afterSplit.weekText;
      const chairmanName = afterSplit.chairmanName;

      const parsedDate = parsePortugueseDateToISO(datePart);

      // Caso Especial: Assembleia de Circuito ou Congresso após o segundo '|'
      const specialAfterSecondPipe = ASSEMBLY_OR_CONGRESS_REGEX.test(
        afterSecondPipe
      );
      const specialMatchText = specialAfterSecondPipe
        ? afterSecondPipe
        : ASSEMBLY_OR_CONGRESS_REGEX.test(weekText)
          ? weekText
          : '';

      if (specialMatchText) {
        const eventMatch = specialMatchText.match(ASSEMBLY_OR_CONGRESS_REGEX);
        const eventLabel = eventMatch
          ? /congresso/i.test(eventMatch[1])
            ? 'Congresso'
            : 'Assembleia de Circuito'
          : 'Assembleia de Circuito';

        currentWeek = {
          meetingType: 'midweek',
          dateLabel: afterSecondPipe
            ? `${datePart} | ${weekText} | ${afterSecondPipe}`
            : `${datePart} | ${weekText}`,
          datePart,
          weekText,
          chairmanName,
          meetingDateISO: parsedDate?.iso,
          weekStartISO: parsedDate?.weekStartISO,
          weekEndISO: parsedDate?.weekEndISO,
          noTimedParts: true,
          specialEventLabel: eventLabel,
          parts: [],
        };
      } else {
        currentWeek = {
          meetingType: 'midweek',
          dateLabel: weekText ? `${datePart} | ${weekText}` : datePart,
          datePart,
          weekText,
          chairmanName,
          meetingDateISO: parsedDate?.iso,
          weekStartISO: parsedDate?.weekStartISO,
          weekEndISO: parsedDate?.weekEndISO,
          noTimedParts: false,
          parts: [],
        };

        for (const hs of headerSongs) {
          currentWeek.parts.push({
            section: currentSection,
            title: hs,
            assignee: '',
            durationSeconds: 0,
            isChairmanPart: false,
            isInfoOnly: true,
          });
        }
        for (const hp of headerPrayers) {
          recordPrayer(hp.assignee, hp.kind, false);
        }
      }
      continue;
    }

    if (!currentWeek) {
      continue;
    }

    // Se houver linha separada do Presidente logo abaixo do cabeçalho, extrair apenas o nome
    // (e também capturar eventual Cântico ou Oração na mesma linha em layouts de duas colunas)
    const lineChairmanMatch = line.match(LINE_CHAIRMAN_REGEX);
    if (lineChairmanMatch) {
      if (!currentWeek.chairmanName) {
        currentWeek.chairmanName = cleanChairmanName(lineChairmanMatch[1]);
      }
      if (!currentWeek.noTimedParts) {
        const sameLineSong = extractSongFromLine(line);
        if (sameLineSong.matchedSong && sameLineSong.title) {
          currentWeek.parts.push({
            section: currentSection,
            title: sameLineSong.title,
            assignee: '',
            durationSeconds: 0,
            isChairmanPart: false,
            isInfoOnly: true,
          });
        }
        if (
          !sameLineSong.matchedSong ||
          hasExplicitPrayerWithSong(line)
        ) {
          const sameLinePrayer = extractPrayerFromLine(line);
          if (sameLinePrayer.matchedPrayerKeyword && sameLinePrayer.assignee) {
            recordPrayer(
              sameLinePrayer.assignee,
              sameLinePrayer.kind,
              currentWeek.parts.some((p) => !p.isInfoOnly)
            );
          }
        }
      }
      continue;
    }

    // Se a semana é Assembleia ou Congresso (sem partes cronometradas), pular partes eventuais até o próximo cabeçalho
    if (currentWeek.noTimedParts) {
      continue;
    }

    // Atualizar seção atual se for cabeçalho de seção
    currentSection = inferMidweekSection(line, currentSection);

    // 2. Caso Especial: Visita do Superintendente de Circuito (sem número, 30 min padrão)
    const coMatch = line.match(CIRCUIT_OVERSEER_REGEX);
    if (coMatch) {
      let speakerName = line
        .slice((coMatch.index ?? 0) + coMatch[0].length)
        .replace(/^\s*(?:\(\d+\s*min\.?\))?\s*[:\-–|]*\s*/i, '')
        .trim();

      if (!speakerName && i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        if (!isLineHeaderStopper(nextLine)) {
          speakerName = nextLine
            .replace(/^\s*[:\-–|]*\s*/, '')
            .trim();
          i++;
        }
      }

      const specialPart: ExtractedMeetingPartInput = {
        section: 'vida_crista',
        title:
          'Tema do discurso de serviço do superintendente de circuito (meio de semana)',
        assignee: speakerName || 'Superintendente de Circuito',
        durationSeconds: 30 * 60,
        isChairmanPart: false,
        isSpecialCircuitOverseer: true,
      };
      currentWeek.parts.push(specialPart);
      continue;
    }

    // 3. Partes Numeradas: ^(\d+)\.\s+(.+?)\s*\((\d+)\s*min\)\s*(.+)$
    const partMatch =
      line.match(NUMBERED_PART_REGEX) ||
      line.match(NUMBERED_PART_NO_NAME_REGEX);

    if (partMatch) {
      const partNumber = parseInt(partMatch[1], 10);
      const title = partMatch[2].trim();
      const minutes = parseInt(partMatch[3], 10);
      const rawAssignees = (partMatch[4] ?? '').trim();
      const { assignee, assistant } = splitAssignees(rawAssignees);

      const section = inferMidweekSection(
        line,
        currentSection,
        partNumber,
        title
      );
      currentSection = section;

      currentWeek.parts.push({
        partNumber,
        section,
        title,
        assignee,
        assistant,
        durationSeconds: Math.max(1, minutes) * 60,
        isChairmanPart: false,
      });
      continue;
    }

    // 4. Cânticos informativos contínuos (sem cronômetro, posicionados conforme a seção da semana)
    const songInfo = extractSongFromLine(line);
    if (songInfo.matchedSong && songInfo.songNumber) {
      let songTitle = songInfo.title || `Cântico ${songInfo.songNumber}`;
      if (
        !songInfo.theme &&
        !/ora[çc][ãa]o/i.test(line) &&
        i + 1 < lines.length
      ) {
        const nextLine = lines[i + 1];
        if (
          !isLineHeaderStopper(nextLine) &&
          !/^\d{1,2}:\d{2}\b/.test(nextLine) &&
          !/^(?:e\s+)?ora[çc][ãa]o\b/i.test(nextLine)
        ) {
          const wrappedTheme = cleanSongTheme(nextLine);
          if (wrappedTheme) {
            songTitle = `Cântico ${songInfo.songNumber}: ${wrappedTheme}`;
            i++;
          }
        }
      }

      currentWeek.parts.push({
        section: currentSection,
        title: songTitle,
        assignee: '',
        durationSeconds: 0,
        isChairmanPart: false,
        isInfoOnly: true,
      });
    }

    // 5. Orações (de cima para baixo: primeira = Oração Inicial, última = Oração Final)
    const shouldCheckPrayer =
      !songInfo.matchedSong || hasExplicitPrayerWithSong(line);
    if (shouldCheckPrayer) {
      const prayerInfo = extractPrayerFromLine(line);
      if (prayerInfo.matchedPrayerKeyword) {
        let prayerAssignee = prayerInfo.assignee;
        if (!prayerAssignee && i + 1 < lines.length) {
          const nextLine = lines[i + 1];
          if (
            !isLineHeaderStopper(nextLine) &&
            !/^(?:Coment[áa]rios|Canto|C[âa]ntico|Ora[çc][ãa]o)\b/i.test(
              nextLine
            )
          ) {
            const candidate = cleanPrayerAssignee(nextLine);
            if (candidate) {
              prayerAssignee = candidate;
              i++;
            }
          }
        }
        if (prayerAssignee) {
          recordPrayer(
            prayerAssignee,
            prayerInfo.kind,
            currentWeek.parts.some((p) => !p.isInfoOnly)
          );
        }
      }
    }
  }

  flushCurrentWeek();

  // Filtrar apenas semanas válidas (que tenham partes cronometradas OU sejam marcadas explicitamente como Assembleia/Congresso sem partes)
  return weeks.filter(
    (w) => w.noTimedParts || w.parts.some((p) => !p.isInfoOnly)
  );
}

/**
 * Fallback simples por linha para textos avulsos (mantido 100% local via Regex).
 */
export function parseHourglassClient(rawInput: string): ParsedHourglassResult {
  const blocks = parseHourglassPdfText(rawInput);
  if (blocks.length > 0) {
    return {
      meetingType: blocks[0].meetingType,
      dateLabel: blocks[0].dateLabel,
      parts: blocks[0].parts,
      meetings: blocks,
      source: 'pdf-local',
    };
  }

  const lines = rawInput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parts: ExtractedMeetingPartInput[] = [];
  let currentSection: MeetingSection = 'tesouros';

  for (const line of lines) {
    currentSection = inferMidweekSection(line, currentSection);
    const match =
      line.match(NUMBERED_PART_REGEX) ||
      line.match(NUMBERED_PART_NO_NAME_REGEX);
    if (match) {
      const partNumber = parseInt(match[1], 10);
      const title = match[2].trim();
      const minutes = parseInt(match[3], 10);
      const { assignee, assistant } = splitAssignees(match[4] ?? '');
      const section = inferMidweekSection(
        line,
        currentSection,
        partNumber,
        title
      );
      parts.push({
        partNumber,
        section,
        title,
        assignee,
        assistant,
        durationSeconds: Math.max(1, minutes) * 60,
        isChairmanPart: false,
      });
      continue;
    }

    const songInfo = extractSongFromLine(line);
    if (songInfo.matchedSong && songInfo.title) {
      parts.push({
        section: currentSection,
        title: songInfo.title,
        assignee: '',
        durationSeconds: 0,
        isChairmanPart: false,
        isInfoOnly: true,
      });
    }
  }

  return {
    meetingType: 'midweek',
    dateLabel: 'Semana Atual',
    parts,
    source: 'regex',
  };
}
