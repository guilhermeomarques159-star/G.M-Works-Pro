export interface WeekBounds {
  monday: Date;
  sunday: Date;
  mondayISO: string;
  sundayISO: string;
  formattedRange: string;
}

export function toLocalISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalISODate(iso: string): Date | null {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(year, month, day, 12, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Calcula o intervalo exato da semana começando na Segunda-feira (1) até Domingo (0 -> 7).
 */
export function getWeekBoundsMondayToSunday(
  referenceDate: Date = new Date()
): WeekBounds {
  const ref = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );

  // getDay(): 0 = Domingo, 1 = Segunda ... 6 = Sábado
  const dayOfWeek = ref.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const monday = new Date(ref);
  monday.setDate(ref.getDate() + diffToMonday);
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  const mondayISO = toLocalISODate(monday);
  const sundayISO = toLocalISODate(sunday);

  const fmtShort = (d: Date) =>
    d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

  const formattedRange = `Seg ${fmtShort(monday)} até Dom ${fmtShort(sunday)}`;

  return {
    monday,
    sunday,
    mondayISO,
    sundayISO,
    formattedRange,
  };
}

export function isDateWithinWeek(
  candidateISO: string | undefined,
  weekBounds: WeekBounds
): boolean {
  if (!candidateISO) return false;
  const clean = candidateISO.slice(0, 10);
  return clean >= weekBounds.mondayISO && clean <= weekBounds.sundayISO;
}

export function doWeekRangesOverlap(
  startISO: string | undefined,
  endISO: string | undefined,
  weekBounds: WeekBounds
): boolean {
  if (!startISO && !endISO) return false;
  const s = (startISO || endISO || '').slice(0, 10);
  const e = (endISO || startISO || '').slice(0, 10);
  if (!s || !e) return false;
  return s <= weekBounds.sundayISO && e >= weekBounds.mondayISO;
}
