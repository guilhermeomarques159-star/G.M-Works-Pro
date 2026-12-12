export type MeetingType = 'midweek' | 'weekend';

export type MeetingSection =
  | 'abertura'
  | 'tesouros'
  | 'ministerio'
  | 'vida_crista'
  | 'discurso_publico'
  | 'sentinela'
  | 'encerramento';

export type SidebarTab = 'presidente';

export type ChairmanSubTab = 'cronometro' | 'configuracoes';

export type SettingsSubSection = 'preferencias' | 'importar' | 'relatorio';

export type MeetingRunPhase =
  | 'idle'
  | 'meeting_started'
  | 'part_running'
  | 'part_paused';

export interface MeetingPart {
  id: string;
  section: MeetingSection;
  title: string;
  assignee: string;
  assistant?: string;
  durationSeconds: number;
  originalDurationSeconds: number;
  actualSeconds: number;
  completed: boolean;
  isChairmanPart?: boolean;
}

export interface TimerSettings {
  warningThresholdSeconds: 60 | 30;
  autoTimeChairmanParts: boolean;
  midweekStartTime: string;
  weekendStartTime: string;
  soundAlertOnExpire: boolean;
  keepScreenAwake: boolean;
}

export interface MeetingData {
  midweek: {
    dateLabel: string;
    parts: MeetingPart[];
  };
  weekend: {
    dateLabel: string;
    parts: MeetingPart[];
  };
}

export interface ActiveTimerState {
  selectedMeeting: MeetingType | null;
  activePartIndex: number;
  phase: MeetingRunPhase;
  meetingElapsedSeconds: number;
  lastMeetingTickAt: number | null;
  lastPartTickAt: number | null;
  meetingStartedAt: number | null;
}

export interface CompletedMeetingReport {
  id: string;
  type: MeetingType;
  dateLabel: string;
  completedAt: string;
  totalPlannedSeconds: number;
  totalActualSeconds: number;
  totalMeetingClockSeconds: number;
  parts: {
    id: string;
    section: MeetingSection;
    title: string;
    assignee: string;
    assistant?: string;
    plannedSeconds: number;
    actualSeconds: number;
    isChairmanPart?: boolean;
  }[];
}

export interface ExtractedMeetingPartInput {
  section: MeetingSection;
  title: string;
  assignee: string;
  assistant?: string;
  durationSeconds: number;
  isChairmanPart?: boolean;
}

export interface ExtractedMeetingBlock {
  meetingType: MeetingType;
  dateLabel: string;
  meetingDateISO?: string;
  weekStartISO?: string;
  weekEndISO?: string;
  parts: ExtractedMeetingPartInput[];
}

export interface ParsedHourglassResult {
  meetingType: MeetingType;
  dateLabel: string;
  parts: ExtractedMeetingPartInput[];
  meetings?: ExtractedMeetingBlock[];
  source: 'ai' | 'regex';
}

export interface SavedExtraction {
  id: string;
  name: string;
  savedAt: string;
  meetings: ExtractedMeetingBlock[];
}

export interface WeekSyncNotice {
  status: 'auto_applied' | 'missing';
  weekMondayISO: string;
  weekRange: string;
  message: string;
  extractionName?: string;
}
