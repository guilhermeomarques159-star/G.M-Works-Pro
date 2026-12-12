import { MeetingSection, MeetingType, ParsedHourglassResult } from './types';

function stripHtmlTags(input: string): string {
  // Replace table cells / block elements with readable separators before stripping tags
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(tr|div|p|li|h[1-6])>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function detectMeetingType(text: string): MeetingType {
  const lower = text.toLowerCase();
  if (
    lower.includes('sentinela') ||
    lower.includes('watchtower') ||
    lower.includes('discurso público') ||
    lower.includes('public talk') ||
    lower.includes('fim de semana') ||
    lower.includes('weekend')
  ) {
    if (
      !lower.includes('tesouros da palavra') &&
      !lower.includes('faça seu melhor')
    ) {
      return 'weekend';
    }
  }
  return 'midweek';
}

function detectDateLabel(text: string): string {
  const datePatterns = [
    /\b\d{1,2}\s+de\s+[a-zçãõéíóú]+(?:\s+de\s+\d{4})?/i,
    /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?/,
  ];
  let dateStr = '';
  for (const pat of datePatterns) {
    const match = text.match(pat);
    if (match) {
      dateStr = match[0];
      break;
    }
  }
  if (!dateStr) {
    dateStr = new Date().toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'long',
    });
  }

  // Tenta detectar leitura bíblica ou texto da semana no cabeçalho (ex: EZEQUIEL 3-4, SALMOS 1-5)
  const headerSample = text.split(/\r?\n/).slice(0, 5).join(' ');
  const bibleReadingMatch = headerSample.match(
    /(?:\|\s*|Leitura(?:\s+da\s+semana)?:\s*|Texto\s+da\s+semana:\s*)?([A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3,}(?:\s+\d+\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3,})?\s+\d+(?:\s*[-–a]\s*\d+)?)/
  );
  if (bibleReadingMatch) {
    const candidate = bibleReadingMatch[1].trim();
    if (!dateStr.includes(candidate)) {
      return `${dateStr} | ${candidate}`;
    }
  }

  return dateStr;
}

function inferSection(
  line: string,
  currentSection: MeetingSection,
  meetingType: MeetingType
): MeetingSection {
  const l = line.toLowerCase();
  if (meetingType === 'weekend') {
    if (l.includes('sentinela') || l.includes('watchtower')) return 'sentinela';
    if (l.includes('discurso público') || l.includes('public talk'))
      return 'discurso_publico';
    if (l.includes('encerramento') || l.includes('finais') || l.includes('oração final'))
      return 'encerramento';
    if (l.includes('inicial') || l.includes('abertura')) return 'abertura';
    return currentSection;
  }

  if (l.includes('tesouros da palavra') || l.includes('treasures'))
    return 'tesouros';
  if (l.includes('faça seu melhor') || l.includes('apply yourself'))
    return 'ministerio';
  if (l.includes('nossa vida cristã') || l.includes('living as christians'))
    return 'vida_crista';
  if (l.includes('comentários finais') || l.includes('concluding'))
    return 'encerramento';
  if (l.includes('comentários iniciais') || l.includes('abertura'))
    return 'abertura';

  return currentSection;
}

function parseCsvRows(raw: string): ParsedHourglassResult | null {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  const first = lines[0];
  const delimiter = first.includes(';') ? ';' : ',';
  const splitLine = (line: string) =>
    line
      .split(delimiter)
      .map((cell) => cell.replace(/^["']|["']$/g, '').trim());

  const headers = splitLine(first).map((h) => h.toLowerCase());
  const looksLikeCsv =
    headers.length >= 2 &&
    headers.some((h) =>
      /(parte|part|tema|title|tempo|min|duration|designado|assignee|brother|nome)/.test(
        h
      )
    );

  if (!looksLikeCsv) return null;

  const idxTitle = headers.findIndex((h) =>
    /(parte|part|tema|title|assunto|designação)/.test(h)
  );
  const idxAssignee = headers.findIndex((h) =>
    /(designado|assignee|estudante|orador|dirigente|nome|brother)/.test(h)
  );
  const idxAssistant = headers.findIndex((h) =>
    /(ajudante|assistant|leitor|reader)/.test(h)
  );
  const idxTime = headers.findIndex((h) =>
    /(tempo|min|duration|duração)/.test(h)
  );
  const idxSection = headers.findIndex((h) => /(seção|section|grupo)/.test(h));

  const meetingType = detectMeetingType(raw);
  let currentSection: MeetingSection =
    meetingType === 'weekend' ? 'discurso_publico' : 'tesouros';

  const parts: ParsedHourglassResult['parts'] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.every((c) => !c)) continue;

    const title = (idxTitle >= 0 ? cols[idxTitle] : cols[0]) || 'Parte';
    const assignee =
      (idxAssignee >= 0 ? cols[idxAssignee] : cols[1]) || 'A designar';
    const assistant = idxAssistant >= 0 ? cols[idxAssistant] || undefined : undefined;
    const rawTime = idxTime >= 0 ? cols[idxTime] : '';
    const minMatch = rawTime.match(/(\d+)/);
    const minutes = minMatch ? parseInt(minMatch[1], 10) : 5;

    if (idxSection >= 0 && cols[idxSection]) {
      currentSection = inferSection(cols[idxSection], currentSection, meetingType);
    } else {
      currentSection = inferSection(title, currentSection, meetingType);
    }

    const isChairmanPart = /presidente|comentários iniciais|comentários finais|transição|cântico/i.test(
      title
    );

    parts.push({
      section: currentSection,
      title,
      assignee,
      assistant,
      durationSeconds: Math.max(1, minutes) * 60,
      isChairmanPart,
    });
  }

  if (parts.length === 0) return null;

  return {
    meetingType,
    dateLabel: detectDateLabel(raw),
    parts,
    source: 'regex',
  };
}

export function parseHourglassClient(rawInput: string): ParsedHourglassResult {
  const trimmed = rawInput.trim();

  // 1. Check JSON first
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed);
      const items = Array.isArray(json) ? json : json.parts || json.assignments || [];
      if (Array.isArray(items) && items.length > 0) {
        const meetingType: MeetingType =
          json.meetingType === 'weekend' ||
          detectMeetingType(JSON.stringify(json)) === 'weekend'
            ? 'weekend'
            : 'midweek';
        let section: MeetingSection =
          meetingType === 'weekend' ? 'discurso_publico' : 'tesouros';

        const parts = items.map((item: Record<string, unknown>) => {
          const title = String(item.title || item.part || item.tema || 'Parte');
          section = inferSection(
            String(item.section || title),
            section,
            meetingType
          );
          const mins =
            Number(item.durationMinutes) ||
            (Number(item.durationSeconds)
              ? Math.round(Number(item.durationSeconds) / 60)
              : 0) ||
            Number(item.minutes) ||
            5;

          return {
            section,
            title,
            assignee: String(item.assignee || item.brother || item.name || 'A designar'),
            assistant: item.assistant ? String(item.assistant) : undefined,
            durationSeconds: Math.max(1, mins) * 60,
            isChairmanPart: Boolean(item.isChairmanPart),
          };
        });

        return {
          meetingType,
          dateLabel: String(json.dateLabel || json.date || detectDateLabel(trimmed)),
          parts,
          source: 'regex',
        };
      }
    } catch {
      // Fallback to text/CSV parsing
    }
  }

  // 2. Check CSV
  const csvParsed = parseCsvRows(trimmed);
  if (csvParsed) return csvParsed;

  // 3. Clean HTML if pasted from Hourglass DOM
  const cleanText = /<[a-z][\s\S]*>/i.test(trimmed)
    ? stripHtmlTags(trimmed)
    : trimmed;

  const meetingType = detectMeetingType(cleanText);
  const dateLabel = detectDateLabel(cleanText);

  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let currentSection: MeetingSection =
    meetingType === 'weekend' ? 'discurso_publico' : 'tesouros';

  const parts: ParsedHourglassResult['parts'] = [];

  for (const rawLine of lines) {
    // Update section if line is a section header
    const nextSection = inferSection(rawLine, currentSection, meetingType);
    const isHeaderOnly =
      /^(tesouros da palavra de deus|faça seu melhor no ministério|nossa vida cristã|discurso público|estudo de a sentinela)$/i.test(
        rawLine.replace(/[:\-–]/g, '').trim()
      );
    if (isHeaderOnly) {
      currentSection = nextSection;
      continue;
    }
    currentSection = nextSection;

    // Look for duration like "(10 min)", "10 min", "10m", "30 min."
    const timeRegex = /\(?(\d{1,2})\s*(?:min(?:utos?)?|m)\b\)?/i;
    const timeMatch = rawLine.match(timeRegex);

    if (!timeMatch) {
      // Skip metadata header lines like "Presidente: Carlos" or "Reunião..."
      continue;
    }

    const minutes = parseInt(timeMatch[1], 10);
    let working = rawLine.replace(timeRegex, '').replace(/\(\s*\)/g, '').trim();

    // Remove leading numbering like "1. " or "4) "
    working = working.replace(/^\d+[\.)\-]\s*/, '').trim();

    // Extract assistant/reader if present
    let assistant: string | undefined;
    const assistantMatch = working.match(
      /(?:\/|\||-|,)?\s*(?:ajudante|leitor|assistant|reader)\s*[:\-]\s*([^/|–\n]+)/i
    );
    if (assistantMatch) {
      assistant = assistantMatch[1].trim();
      working = working.replace(assistantMatch[0], '').trim();
    }

    // Separate title and assignee via "-", "–", "|" or "Orador:" / "Dirigente:"
    let title = working;
    let assignee = 'A designar';

    const roleSplit = working.match(
      /^(.*?)(?:\s*[-–|]\s*|\s+)(?:Orador|Dirigente|Estudante|Designado)\s*[:\-]\s*(.+)$/i
    );
    if (roleSplit) {
      title = roleSplit[1].replace(/[-–|]\s*Tema\s*[:\-]\s*/i, '').trim();
      assignee = roleSplit[2].trim();
    } else {
      const segments = working
        .split(/\s*(?:\||—|–| - )\s*/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (segments.length >= 2) {
        assignee = segments[segments.length - 1];
        title = segments
          .slice(0, segments.length - 1)
          .join(' — ')
          .replace(/^Tema\s*[:\-]\s*/i, '')
          .trim();
      }
    }

    title = title.replace(/[-–|:\s]+$/, '').trim() || 'Parte da Reunião';
    assignee = assignee.replace(/[-–|:\s]+$/, '').trim() || 'A designar';

    const isChairmanPart =
      /comentários iniciais|comentários finais|transição|presidente/i.test(title) &&
      minutes <= 6;

    parts.push({
      section: currentSection,
      title,
      assignee,
      assistant,
      durationSeconds: Math.max(1, minutes) * 60,
      isChairmanPart,
    });
  }

  return {
    meetingType,
    dateLabel,
    parts,
    source: 'regex',
  };
}
