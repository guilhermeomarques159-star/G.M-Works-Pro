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
  /^(\d{1,2}\s+de\s+[a-zçãõéíóú]+\s+de\s+\d{4})\s*\|\s*(.+)$/i;

const NUMBERED_PART_REGEX =
  /^(\d+)\.\s+(.+?)\s*\((\d+)\s*min\.?\)\s*(.+)$/i;

const NUMBERED_PART_NO_NAME_REGEX =
  /^(\d+)\.\s+(.+?)\s*\((\d+)\s*min\.?\)\s*$/i;

const CIRCUIT_OVERSEER_REGEX =
  /Tema do discurso de serviço do superintendente de circuito(?:\s*\(meio de semana\))?/i;

const ASSEMBLY_OR_CONGRESS_REGEX =
  /(assembleia\s+de\s+circuito|congresso)/i;

function parsePortugueseDateToISO(dateStr: string): {
  iso: string;
  weekStartISO: string;
  weekEndISO: string;
} | null {
  const match = dateStr
    .trim()
    .match(/^(\d{1,2})\s+de\s+([a-zçãõéíóú]+)\s+de\s+(\d{4})$/i);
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

  const weeks: ExtractedMeetingBlock[] = [];
  let currentWeek: ExtractedMeetingBlock | null = null;
  let currentSection: MeetingSection = 'tesouros';

  const flushCurrentWeek = () => {
    if (currentWeek) {
      weeks.push(currentWeek);
      currentWeek = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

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
      const weekText = pipeSegments[1] || headerMatch[2].trim();
      const afterSecondPipe = pipeSegments.slice(2).join(' | ').trim();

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
          meetingDateISO: parsedDate?.iso,
          weekStartISO: parsedDate?.weekStartISO,
          weekEndISO: parsedDate?.weekEndISO,
          noTimedParts: false,
          parts: [],
        };
      }
      continue;
    }

    if (!currentWeek) {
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
