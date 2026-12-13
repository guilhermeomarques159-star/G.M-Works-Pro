export type MeetingType = 'midweek' | 'weekend';

export type MeetingSection =
  | 'abertura'
  | 'tesouros'
  | 'ministerio'
  | 'vida_crista'
  | 'discurso_publico'
  | 'sentinela'
  | 'encerramento';

export type SidebarTab = 'presidente' | 'coordenador_oradores';

export type SpeakersCoordinatorSubTab =
  | 'oradores_locais'
  | 'agenda'
  | 'audio_video';

export type ChairmanSubTab = 'cronometro' | 'configuracoes';

export type SettingsSubSection = 'preferencias' | 'importar' | 'relatorio';

export type MeetingRunPhase =
  | 'idle'
  | 'meeting_started'
  | 'part_running'
  | 'part_paused';

export interface MeetingPart {
  id: string;
  partNumber?: number;
  section: MeetingSection;
  title: string;
  assignee: string;
  assistant?: string;
  durationSeconds: number;
  originalDurationSeconds: number;
  actualSeconds: number;
  completed: boolean;
  isChairmanPart?: boolean;
  isSpecialCircuitOverseer?: boolean;
  isInfoOnly?: boolean;
}

export interface TimerSettings {
  warningThresholdSeconds: number;
  autoTimeChairmanParts: boolean;
  midweekDay: string;
  midweekStartTime: string;
  weekendDay: string;
  weekendStartTime: string;
  soundAlertOnExpire: boolean;
  keepScreenAwake: boolean;
}

export interface MeetingData {
  midweek: {
    dateLabel: string;
    weekText?: string;
    chairmanName?: string;
    openingPrayerAssignee?: string;
    closingPrayerAssignee?: string;
    noTimedParts?: boolean;
    specialEventLabel?: string;
    parts: MeetingPart[];
  };
  weekend: {
    dateLabel: string;
    weekText?: string;
    chairmanName?: string;
    openingPrayerAssignee?: string;
    closingPrayerAssignee?: string;
    noTimedParts?: boolean;
    specialEventLabel?: string;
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
  meetingDay?: string;
  meetingStartTime?: string;
  completedAt: string;
  totalPlannedSeconds: number;
  totalActualSeconds: number;
  totalMeetingClockSeconds: number;
  parts: {
    id: string;
    partNumber?: number;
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
  partNumber?: number;
  section: MeetingSection;
  title: string;
  assignee: string;
  assistant?: string;
  durationSeconds: number;
  isChairmanPart?: boolean;
  isSpecialCircuitOverseer?: boolean;
  isInfoOnly?: boolean;
}

export interface ExtractedMeetingBlock {
  meetingType: MeetingType;
  dateLabel: string;
  datePart?: string;
  weekText?: string;
  chairmanName?: string;
  openingPrayerAssignee?: string;
  closingPrayerAssignee?: string;
  meetingDateISO?: string;
  weekStartISO?: string;
  weekEndISO?: string;
  noTimedParts?: boolean;
  specialEventLabel?: string;
  parts: ExtractedMeetingPartInput[];
}

export interface ParsedHourglassResult {
  meetingType: MeetingType;
  dateLabel: string;
  parts: ExtractedMeetingPartInput[];
  meetings?: ExtractedMeetingBlock[];
  source: 'pdf-local' | 'regex';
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

export interface SpeakerTalkTheme {
  id: string;
  outlineNumber: string;
  title: string;
}

export interface LocalSpeaker {
  id: string;
  name: string;
  phone?: string;
  themes: SpeakerTalkTheme[];
}

export type TalkArrangementType = 'incoming' | 'outgoing' | 'local_home';

export interface TalkArrangement {
  id: string;
  type: TalkArrangementType;
  dateISO: string;
  speakerName: string;
  congregation: string;
  outlineNumber: string;
  themeTitle: string;
  openingSong?: string;
  scheduleNote?: string;
  hasMedia: boolean;
}
