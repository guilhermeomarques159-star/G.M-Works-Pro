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

const NUMBERED_PART_REGEX =
  /^(\d+)\.\s+(.+?)\s*\((\d+)\s*min(?:s|utos?)?\.?\)\s*(.+)$/i;

const NUMBERED_PART_NO_NAME_REGEX =
  /^(\d+)\.\s+(.+?)\s*\((\d+)\s*min(?:s|utos?)?\.?\)\s*$/i;

const CIRCUIT_OVERSEER_REGEX =
  /Tema do discurso de serviço do superintendente de circuito(?:\s*\(meio de semana\))?/i;

const ASSEMBLY_OR_CONGRESS_REGEX =
  /(assembleia\s+de\s+circuito|congresso)/i;

const INLINE_CHAIRMAN_REGEX =
  /(?:^|\s)Presidente(?:\s+da\s+reuni[aã]o)?(?:\s*[:\-–]\s*|\s+)(.+)$/i;

const LINE_CHAIRMAN_REGEX =
  /^Presidente(?:\s+da\s+reuni[aã]o)?(?:\s*[:\-–]\s*|\s+)(.+)$/i;

const PRAYER_KEYWORD_REGEX =
  /(?:^|[\s|•·\-–:])(Ora[çc][ãa]o(?:\s+(?:inicial|final|de\s+abertura|de\s+encerramento))?)\b/i;

export function cleanChairmanName(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/^\s*Presidente(?:\s+da\s+reuni[aã]o)?\s*[:\-–]?\s*/i, '')
    .replace(/\s+(?:Canto|Cântico|Oração|Ora[çc][ãa]o)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || undefined;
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

export function splitWeekTextAndChairman(
  rawWeekText?: string,
  explicitChairman?: string
): { weekText: string; chairmanName?: string } {
  const base = (rawWeekText ?? '').replace(/\s+/g, ' ').trim();
  let weekText = base;
  let chairmanName = cleanChairmanName(explicitChairman);

  const inlineMatch = base.match(INLINE_CHAIRMAN_REGEX);
  if (inlineMatch) {
    weekText = base.slice(0, inlineMatch.index ?? 0).trim();
    if (!chairmanName) {
      chairmanName = cleanChairmanName(inlineMatch[1]);
    }
  }

  return { weekText, chairmanName };
}

export function formatCleanMeetingHeader(
  rawDateLabel?: string,
  explicitChairman?: string
): {
  headerText: string;
  datePart?: string;
  weekText: string;
  chairmanName?: string;
} {
  const trimmed = (rawDateLabel ?? '').replace(/\s+/g, ' ').trim();
  if (!trimmed) {
    return {
      headerText: '',
      weekText: '',
      chairmanName: cleanChairmanName(explicitChairman),
    };
  }

  const pipeParts = trimmed.split(/\s*\|\s*/);
  if (pipeParts.length >= 2) {
    const datePart = pipeParts[0];
    const { weekText, chairmanName } = splitWeekTextAndChairman(
      pipeParts.slice(1).join(' | '),
      explicitChairman
    );
    const cleanWeekText = weekText || pipeParts.slice(1).join(' | ');
    return {
      headerText: `${datePart} | ${cleanWeekText}`,
      datePart,
      weekText: cleanWeekText,
      chairmanName,
    };
  }

  const { weekText, chairmanName } = splitWeekTextAndChairman(
    trimmed,
    explicitChairman
  );
  return {
    headerText: weekText || trimmed,
    weekText: weekText || trimmed,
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
  if (WEEK_HEADER_REGEX.test(trimmed)) return true;
  if (/^(?:Presidente|Canto|Cântico|Oração)\b/i.test(trimmed)) return true;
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
    if (partNumber <= 3) return 'tesouros';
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

    // Se a data veio isolada em uma linha e o '|' veio na linha seguinte, unir para formar o cabeçalho
    if (
      DATE_ONLY_HEADER_REGEX.test(line) &&
      i + 1 < lines.length &&
      lines[i + 1].startsWith('|')
    ) {
      line = `${line} ${lines[i + 1]}`.replace(/\s+/g, ' ').trim();
      i++;
    }

    // 1. Início de cada semana: DD de [mês] de AAAA | TEXTO BÍBLICO
    const headerMatch = line.match(WEEK_HEADER_REGEX);
    if (headerMatch) {
      flushCurrentWeek();
      currentSection = 'tesouros';

      let fullHeader = line;

      // Concatenar linha seguinte caso a numeração do capítulo ou texto da semana quebre para a linha de baixo
      // (desde que não comece com Presidente ou Canto, nem outra parte/cabeçalho)
      while (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        if (isLineHeaderStopper(nextLine)) {
          break;
        }
        // Evitar concatenar caso já exista texto e a próxima linha pareça um evento separado ou texto longo não relacionado,
        // mas concatenar quebras de capítulo (ex: 49-50, 1-2), segunda barra "|" ou continuação de texto bíblico
        const looksLikeContinuation =
          nextLine.startsWith('|') ||
          /^\d+(?:\s*[-–,a]\s*\d+)?$/.test(nextLine) ||
          /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9\s\-–,;:|()]+$/.test(nextLine) ||
          ASSEMBLY_OR_CONGRESS_REGEX.test(nextLine);

        if (!looksLikeContinuation) {
          break;
        }

        fullHeader = `${fullHeader} ${nextLine}`.replace(/\s+/g, ' ').trim();
        i++;
      }

      // Usar o caractere '|' como divisor para separar Dados (Data), Texto da Semana e eventual 3º bloco
      const pipeSegments = fullHeader
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);

      const datePart = pipeSegments[0] || headerMatch[1].trim();
      const rawWeekText = pipeSegments[1] || headerMatch[2].trim();
      const rawAfterSecondPipe = pipeSegments.slice(2).join(' | ').trim();

      const weekSplit = splitWeekTextAndChairman(rawWeekText);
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
          dateLabel: `${datePart} | ${weekText}`,
          datePart,
          weekText,
          chairmanName,
          meetingDateISO: parsedDate?.iso,
          weekStartISO: parsedDate?.weekStartISO,
          weekEndISO: parsedDate?.weekEndISO,
          noTimedParts: false,
          parts: [],
        };

        const headerPrayer = extractPrayerFromLine(fullHeader);
        if (headerPrayer.matchedPrayerKeyword && headerPrayer.assignee) {
          recordPrayer(headerPrayer.assignee, headerPrayer.kind, false);
        }
      }
      continue;
    }

    if (!currentWeek) {
      continue;
    }

    // Se houver linha separada do Presidente logo abaixo do cabeçalho, extrair apenas o nome
    // (e também capturar eventual Oração na mesma linha em layouts de duas colunas)
    const lineChairmanMatch = line.match(LINE_CHAIRMAN_REGEX);
    if (lineChairmanMatch) {
      if (!currentWeek.chairmanName) {
        currentWeek.chairmanName = cleanChairmanName(lineChairmanMatch[1]);
      }
      const sameLinePrayer = extractPrayerFromLine(line);
      if (sameLinePrayer.matchedPrayerKeyword && sameLinePrayer.assignee) {
        recordPrayer(
          sameLinePrayer.assignee,
          sameLinePrayer.kind,
          currentWeek.parts.length > 0
        );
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

    // 4. Orações (de cima para baixo: primeira = Oração Inicial, última = Oração Final)
    const prayerInfo = extractPrayerFromLine(line);
    if (prayerInfo.matchedPrayerKeyword) {
      let prayerAssignee = prayerInfo.assignee;
      if (!prayerAssignee && i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        if (
          !isLineHeaderStopper(nextLine) &&
          !/^(?:Coment[áa]rios|Canto|C[âa]ntico|Ora[çc][ãa]o)\b/i.test(nextLine)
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
          currentWeek.parts.length > 0
        );
      }
    }
  }

  flushCurrentWeek();

  // Filtrar apenas semanas válidas (que tenham partes OU sejam marcadas explicitamente como Assembleia/Congresso sem partes)
  return weeks.filter((w) => w.noTimedParts || w.parts.length > 0);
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
    }
  }

  return {
    meetingType: 'midweek',
    dateLabel: 'Semana Atual',
    parts,
    source: 'regex',
  };
}
