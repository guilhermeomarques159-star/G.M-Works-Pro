import { MeetingPart } from './types';

export type SemaphoreStatus = 'green' | 'amber' | 'red';

/**
 * Formats seconds into MM:SS or -MM:SS when negative.
 * Uses HH:MM:SS if >= 60 minutes absolute.
 */
export function formatCountdown(remainingSeconds: number): string {
  const isNegative = remainingSeconds < 0;
  const abs = Math.abs(Math.trunc(remainingSeconds));
  const hours = Math.floor(abs / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;

  const pad = (n: number) => n.toString().padStart(2, '0');
  const core =
    hours > 0
      ? `${hours}:${pad(mins)}:${pad(secs)}`
      : `${pad(mins)}:${pad(secs)}`;

  return isNegative ? `-${core}` : core;
}

export function formatElapsedForward(
  elapsedSeconds: number,
  alwaysShowHours = false
): string {
  const abs = Math.max(0, Math.trunc(elapsedSeconds));
  const hours = Math.floor(abs / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  if (alwaysShowHours || hours > 0) {
    return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatDurationLabel(totalSeconds: number): string {
  const mins = Math.round(totalSeconds / 60);
  const formattedMins = mins >= 0 && mins <= 9 ? `0${mins}` : String(mins);
  return `${formattedMins} min`;
}

export function formatClockTime(date: Date): string {
  return date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatShortClock(date: Date): string {
  return date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatCurrentDateLabel(date: Date): string {
  const weekday = date.toLocaleDateString('pt-BR', { weekday: 'long' });
  const day = date.toLocaleDateString('pt-BR', { day: 'numeric' });
  const month = date.toLocaleDateString('pt-BR', { month: 'long' });
  const capitalizedWeekday =
    weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalizedWeekday} ${day} de ${month}`;
}

export function getSemaphoreStatus(
  remainingSeconds: number,
  warningThresholdSeconds: number
): SemaphoreStatus {
  if (remainingSeconds <= 0) return 'red';
  if (remainingSeconds <= warningThresholdSeconds) return 'amber';
  return 'green';
}

export function getSemaphoreLabel(
  status: SemaphoreStatus,
  warningThresholdSeconds: number
): string {
  switch (status) {
    case 'green':
      return 'No Prazo';
    case 'amber':
      return `Atenção · ${warningThresholdSeconds}s restantes`;
    case 'red':
      return 'Tempo Esgotado';
  }
}

export interface MeetingForecast {
  estimatedEndTime: string;
  remainingTotalSeconds: number;
  status: 'on_time' | 'ahead' | 'late';
  deltaMinutes: number;
  scheduledEndTime: string;
}

export function calculateMeetingForecast(
  parts: MeetingPart[],
  activePartIndex: number,
  elapsedInCurrentPart: number,
  scheduledStartHHMM: string,
  nowMs: number
): MeetingForecast {
  const currentPart = parts[activePartIndex];
  const currentRemaining = currentPart
    ? Math.max(0, currentPart.durationSeconds - elapsedInCurrentPart)
    : 0;

  let upcomingRemaining = 0;
  for (let i = activePartIndex + 1; i < parts.length; i++) {
    if (!parts[i].completed) {
      upcomingRemaining += parts[i].durationSeconds;
    }
  }

  const remainingTotalSeconds = currentRemaining + upcomingRemaining;
  const estimatedEndDate = new Date(nowMs + remainingTotalSeconds * 1000);
  const estimatedEndTime = formatShortClock(estimatedEndDate);

  // Scheduled end based on total original duration from scheduled start
  const totalOriginalSeconds = parts.reduce(
    (sum, p) => sum + p.originalDurationSeconds,
    0
  );

  const [startH, startM] = scheduledStartHHMM.split(':').map(Number);
  const scheduledStart = new Date(nowMs);
  scheduledStart.setHours(
    Number.isFinite(startH) ? startH : 19,
    Number.isFinite(startM) ? startM : 30,
    0,
    0
  );
  const scheduledEnd = new Date(
    scheduledStart.getTime() + totalOriginalSeconds * 1000
  );
  const scheduledEndTime = formatShortClock(scheduledEnd);

  // Check if current time is near the scheduled meeting window (±4h)
  const diffFromStartHours =
    Math.abs(nowMs - scheduledStart.getTime()) / (1000 * 3600);

  let deltaSeconds = 0;
  if (diffFromStartHours <= 4) {
    deltaSeconds = Math.round(
      (estimatedEndDate.getTime() - scheduledEnd.getTime()) / 1000
    );
  } else {
    // Pace-based forecast when running outside scheduled clock hours
    let completedPlanned = 0;
    let completedActual = 0;
    for (let i = 0; i < activePartIndex; i++) {
      completedPlanned += parts[i].originalDurationSeconds;
      completedActual += parts[i].actualSeconds;
    }
    const currentOvertime = currentPart
      ? Math.max(0, elapsedInCurrentPart - currentPart.originalDurationSeconds)
      : 0;
    const currentPlannedAdjust = currentPart
      ? currentPart.durationSeconds - currentPart.originalDurationSeconds
      : 0;
    deltaSeconds =
      completedActual -
      completedPlanned +
      currentOvertime +
      currentPlannedAdjust;
  }

  const deltaMinutes = Math.round(deltaSeconds / 60);
  let status: 'on_time' | 'ahead' | 'late' = 'on_time';
  if (deltaMinutes >= 1) {
    status = 'late';
  } else if (deltaMinutes <= -1) {
    status = 'ahead';
  }

  return {
    estimatedEndTime,
    remainingTotalSeconds,
    status,
    deltaMinutes,
    scheduledEndTime,
  };
}

const WEEKDAY_NAME_TO_INDEX: Record<string, number> = {
  domingo: 0,
  'segunda-feira': 1,
  segunda: 1,
  'terça-feira': 2,
  'terca-feira': 2,
  terca: 2,
  terça: 2,
  'quarta-feira': 3,
  quarta: 3,
  'quinta-feira': 4,
  quinta: 4,
  'sexta-feira': 5,
  sexta: 5,
  sábado: 6,
  sabado: 6,
};

export interface MidweekPreStartStatus {
  scheduleKey: string;
  scheduledStartMs: number;
  diffMs: number;
  preStartSecondsRemaining: number | null;
  isWithinAutoStartWindow: boolean;
}

export function getMidweekScheduleStatus(
  nowMs: number,
  midweekDay: string,
  midweekStartTime: string
): MidweekPreStartStatus | null {
  if (!Number.isFinite(nowMs) || nowMs <= 0) return null;
  const targetDayIndex =
    WEEKDAY_NAME_TO_INDEX[midweekDay.trim().toLowerCase()];
  if (targetDayIndex === undefined) return null;

  const timeMatch = midweekStartTime.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!timeMatch) return null;

  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const nowDate = new Date(nowMs);
  if (nowDate.getDay() !== targetDayIndex) {
    return null;
  }

  const scheduledDate = new Date(nowDate);
  scheduledDate.setHours(hour, minute, 0, 0);
  const scheduledStartMs = scheduledDate.getTime();
  const diffMs = scheduledStartMs - nowMs;

  const yyyy = nowDate.getFullYear();
  const mm = String(nowDate.getMonth() + 1).padStart(2, '0');
  const dd = String(nowDate.getDate()).padStart(2, '0');
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const scheduleKey = `${yyyy}-${mm}-${dd}::${targetDayIndex}::${hhmm}`;

  const preStartSecondsRemaining =
    diffMs > 0 && diffMs <= 60_000 ? Math.ceil(diffMs / 1000) : null;
  const isWithinAutoStartWindow = diffMs <= 0 && diffMs >= -15_000;

  return {
    scheduleKey,
    scheduledStartMs,
    diffMs,
    preStartSecondsRemaining,
    isWithinAutoStartWindow,
  };
}

export function normalizeChairmanCompareName(raw?: string): string {
  if (!raw) return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(
      /^\s*(?:presidente(?:\s+da\s+reuniao)?|irmao|ir\.?)\s*[:\-–|•·]*\s*/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isMatchingChairmanName(
  userName?: string,
  meetingChairmanName?: string
): boolean {
  const normUser = normalizeChairmanCompareName(userName);
  const normChairman = normalizeChairmanCompareName(meetingChairmanName);
  if (!normUser || !normChairman) return false;
  return normUser === normChairman;
}

