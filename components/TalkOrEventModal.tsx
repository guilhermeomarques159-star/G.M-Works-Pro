'use client';

import React, { useMemo, useState } from 'react';
import { Award, Trash2, X } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import CatalogLookupInput from './CatalogLookupInput';
import { useMeeting } from './MeetingProvider';
import {
  CoordinatorStatusColor,
  SpeakerPerformanceRating,
  SpeakerSpreadsheetRow,
  SpecialTalkType,
  SpreadsheetRowKind,
  TalkArrangementType,
} from '@/lib/types';
import {
  areSameCongregationFull,
  doesCongregationMatchQuery,
  findBestCongregationMatch,
  isCongregationOrCityMatch,
  normalizeCongregationText,
  pickMoreCompleteCongregationName,
} from '@/lib/congregation-utils';
import {
  findS99TitleByOutlineNumber,
  getMergedS99Themes,
} from '@/lib/s99-talk-themes';
import { parseLocalISODate, toLocalISODate } from '@/lib/week-utils';
import { formatBrazilianPhoneInput } from '@/lib/phone-utils';

function buildWeeklyScheduleDates(
  startISO: string,
  endISO?: string
): string[] {
  const cleanStart = startISO.slice(0, 10);
  if (!endISO) return [cleanStart];
  const cleanEnd = endISO.slice(0, 10);
  if (!cleanEnd || cleanEnd <= cleanStart) return [cleanStart];

  const startDt = parseLocalISODate(cleanStart);
  const endDt = parseLocalISODate(cleanEnd);
  if (!startDt || !endDt) return [cleanStart];

  const dates: string[] = [];
  const cursor = new Date(startDt);
  const MAX_WEEKS = 104;
  while (cursor.getTime() <= endDt.getTime() && dates.length < MAX_WEEKS) {
    dates.push(toLocalISODate(cursor));
    cursor.setDate(cursor.getDate() + 7);
  }
  if (dates.length < MAX_WEEKS && dates[dates.length - 1] !== cleanEnd) {
    dates.push(cleanEnd);
  }
  return dates;
}

const MONTH_ABBR_PT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

function formatConventionDateDisplay(startISO: string, endISO: string): string {
  const s = parseLocalISODate(startISO);
  const e = parseLocalISODate(endISO);
  if (!s || !e) return startISO;
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
    return `${s.getDate()}-${e.getDate()}-${MONTH_ABBR_PT[s.getMonth()]}`;
  }
  return `${s.getDate()}-${MONTH_ABBR_PT[s.getMonth()]} a ${e.getDate()}-${MONTH_ABBR_PT[e.getMonth()]}`;
}

const RATING_LABEL: Record<SpeakerPerformanceRating, string> = {
  acima_media: 'Acima da Média',
  bom: 'Bom',
  medio: 'Médio',
  ruim: 'Ruim',
};

const COORDINATOR_RATING_OPTIONS: {
  value: SpeakerPerformanceRating;
  label: string;
}[] = [
  { value: 'bom', label: 'Bom' },
  { value: 'medio', label: 'Médio' },
  { value: 'ruim', label: 'Ruim' },
];

const SPECIAL_TALK_OPTIONS: {
  value: SpecialTalkType;
  label: string;
}[] = [
  { value: 'public', label: 'Discurso Público' },
  { value: 'special_talk', label: 'Discurso Especial' },
  { value: 'special_meeting', label: 'Reunião Especial' },
  { value: 'convention_assembly', label: 'Congresso e Assembleia' },
  { value: 'circuit_overseer_visit', label: 'Visita do Superintendente' },
];

const SPECIAL_TALK_LABEL: Record<SpecialTalkType, string> = {
  public: 'Discurso Público',
  special_talk: 'Discurso Especial',
  special_meeting: 'Reunião Especial',
  convention_assembly: 'Congresso e Assembleia',
  circuit_overseer_visit: 'Visita do Superintendente',
};

function isEventSpecialTalkType(type?: SpecialTalkType): boolean {
  return (
    type === 'convention_assembly' || type === 'circuit_overseer_visit'
  );
}

function resolveSpecialTalkType(row: SpeakerSpreadsheetRow): SpecialTalkType {
  if (row.specialTalkType) return row.specialTalkType;
  return row.highlightRow ? 'special_talk' : 'public';
}

function getRatingColorBadgeClass(
  rating?: SpeakerPerformanceRating | ''
): string {
  switch (rating) {
    case 'acima_media':
    case 'bom':
      return 'bg-[#00B050] text-[#081C10] dark:bg-[#157F43] dark:text-white';
    case 'medio':
      return 'bg-[#FFF200] text-[#18171C] dark:bg-[#D4A710] dark:text-[#111015]';
    case 'ruim':
      return 'bg-[#FF2D2D] text-white dark:bg-[#B91C1C] dark:text-white';
    default:
      return 'bg-[#E5E7EB] text-[#18171C]/75 dark:bg-white/10 dark:text-[#F4F4F6]/75';
  }
}

export interface TalkOrEventModalProps {
  open: boolean;
  editingRow: SpeakerSpreadsheetRow | null;
  initialDateISO?: string;
  initialKind?: SpreadsheetRowKind;
  initialArrangementType?: TalkArrangementType;
  defaultYear: number;
  onSaved?: (
    savedYear: number,
    savedDateISO: string,
    savedKind: SpreadsheetRowKind
  ) => void;
  onClose: () => void;
}

export default function TalkOrEventModal(props: TalkOrEventModalProps) {
  if (!props.open) return null;
  const modalKey =
    props.editingRow?.id ??
    `new-${props.initialDateISO ?? ''}-${props.initialKind ?? 'talk'}-${props.initialArrangementType ?? 'incoming'}-${props.defaultYear}`;

  return <TalkOrEventModalContent key={modalKey} {...props} />;
}

function TalkOrEventModalContent({
  editingRow,
  initialDateISO,
  initialKind = 'talk',
  initialArrangementType = 'incoming',
  defaultYear,
  onSaved,
  onClose,
}: TalkOrEventModalProps) {
  const {
    speakerSpreadsheetRows,
    talkArrangements,
    externalCoordinators,
    s99Overrides,
    addSpreadsheetRow,
    updateSpreadsheetRow,
    deleteSpreadsheetRow,
    addExternalCoordinator,
    nowMs,
  } = useMeeting();

  const arrangementById = useMemo(
    () => new Map(talkArrangements.map((a) => [a.id, a])),
    [talkArrangements]
  );

  const initialComputedDateISO = (() => {
    if (editingRow) return editingRow.dateISO;
    const refDate = nowMs > 0 ? new Date(nowMs) : new Date();
    const todayFallback = `${refDate.getFullYear()}-${String(refDate.getMonth() + 1).padStart(2, '0')}-${String(refDate.getDate()).padStart(2, '0')}`;
    return initialDateISO || todayFallback;
  })();

  const [formKind, setFormKind] = useState<SpreadsheetRowKind>(() => {
    if (!editingRow) return initialKind;
    if (isEventSpecialTalkType(editingRow.specialTalkType)) return 'talk';
    return editingRow.kind;
  });
  const [formArrangementType, setFormArrangementType] =
    useState<TalkArrangementType>(() => {
      if (!editingRow) return initialArrangementType;
      return (
        editingRow.arrangementType ??
        (editingRow.linkedArrangementId
          ? arrangementById.get(editingRow.linkedArrangementId)?.type
          : undefined) ??
        'incoming'
      );
    });
  const [formYear, setFormYear] = useState<number>(() =>
    editingRow
      ? editingRow.year
      : Number(initialComputedDateISO.slice(0, 4)) || defaultYear
  );
  const [formDateISO, setFormDateISO] = useState<string>(initialComputedDateISO);
  const [formEndDateISO, setFormEndDateISO] = useState<string>(
    editingRow?.endDateISO || initialComputedDateISO
  );
  const formDateDisplay = editingRow?.dateDisplay ?? '';
  const [formCongregationCity, setFormCongregationCity] = useState(
    editingRow?.congregationCity ?? ''
  );
  const [formSpeakerName, setFormSpeakerName] = useState(
    editingRow?.speakerName ?? ''
  );
  const [formOutlineNumber, setFormOutlineNumber] = useState(
    editingRow?.outlineNumber ?? ''
  );
  const [formThemeTitle, setFormThemeTitle] = useState(
    editingRow?.themeTitle ?? ''
  );
  const [formSpeakerRating, setFormSpeakerRating] = useState<
    SpeakerPerformanceRating | ''
  >(editingRow?.speakerRating ?? '');
  const [formTalkNotes, setFormTalkNotes] = useState(
    editingRow?.talkNotes ?? ''
  );
  const [formSpecialTalkType, setFormSpecialTalkType] =
    useState<SpecialTalkType>(() =>
      editingRow ? resolveSpecialTalkType(editingRow) : 'public'
    );
  const isEventSpecialOption =
    formKind === 'talk' && isEventSpecialTalkType(formSpecialTalkType);
  const isSpecialMeetingOption =
    formKind === 'talk' && formSpecialTalkType === 'special_meeting';
  const [formError, setFormError] = useState<string | null>(null);
  const [congDropdownOpen, setCongDropdownOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [newCoordName, setNewCoordName] = useState(
    editingRow?.coordinatorName ?? ''
  );
  const [newCoordPhone, setNewCoordPhone] = useState(
    editingRow?.coordinatorPhone
      ? formatBrazilianPhoneInput(editingRow.coordinatorPhone)
      : ''
  );
  const [newCoordRating, setNewCoordRating] = useState<
    SpeakerPerformanceRating | ''
  >(editingRow?.coordinatorRating ?? '');
  const [newCoordArrangementText, setNewCoordArrangementText] = useState(
    editingRow?.coordinatorArrangementText ?? ''
  );

  const outlinesCatalog = useMemo(
    () => getMergedS99Themes(s99Overrides),
    [s99Overrides]
  );

  const resolveRowType = (row: SpeakerSpreadsheetRow): TalkArrangementType => {
    if (row.arrangementType) return row.arrangementType;
    if (row.linkedArrangementId) {
      const linked = arrangementById.get(row.linkedArrangementId);
      if (linked) return linked.type;
    }
    return 'incoming';
  };

  const registeredCongregations = useMemo(() => {
    const list: {
      congregationCity: string;
      coordinatorName: string;
      coordinatorPhone: string;
      coordinatorArrangementText: string;
      coordinatorRating?: SpeakerPerformanceRating;
      coordinatorNotes: string;
      talksCount: number;
    }[] = [];

    for (const ext of externalCoordinators) {
      const name = ext.congregationCity.trim();
      if (!name) continue;
      list.push({
        congregationCity: name,
        coordinatorName: ext.coordinatorName.trim(),
        coordinatorPhone: ext.coordinatorPhone?.trim() || '',
        coordinatorArrangementText:
          ext.coordinatorArrangementText?.trim() || '',
        coordinatorRating: ext.coordinatorRating,
        coordinatorNotes: ext.coordinatorNotes?.trim() || '',
        talksCount: 0,
      });
    }

    for (const row of speakerSpreadsheetRows) {
      if (row.kind !== 'talk') continue;
      const name = row.congregationCity.trim();
      if (!name) continue;

      const coordName = row.coordinatorName?.trim() || '';
      const coordPhone = row.coordinatorPhone?.trim() || '';
      const coordNotes = row.coordinatorNotes?.trim() || '';
      const coordArrText = row.coordinatorArrangementText?.trim() || '';
      const hasCoordinatorInfo = Boolean(
        coordName ||
          coordPhone ||
          row.coordinatorRating ||
          coordNotes ||
          coordArrText
      );
      if (!hasCoordinatorInfo) continue;

      const normCoord = normalizeCongregationText(coordName);
      const existing = list.find((item) => {
        if (areSameCongregationFull(item.congregationCity, name)) {
          const itemCoord = normalizeCongregationText(item.coordinatorName);
          return !normCoord || !itemCoord || normCoord === itemCoord;
        }
        if (
          normCoord &&
          normalizeCongregationText(item.coordinatorName) === normCoord &&
          isCongregationOrCityMatch(item.congregationCity, name)
        ) {
          return true;
        }
        return false;
      });

      if (!existing) {
        list.push({
          congregationCity: name,
          coordinatorName: coordName,
          coordinatorPhone: coordPhone,
          coordinatorArrangementText: coordArrText,
          coordinatorRating: row.coordinatorRating,
          coordinatorNotes: coordNotes,
          talksCount: 1,
        });
      } else {
        existing.talksCount += 1;
        existing.congregationCity = pickMoreCompleteCongregationName(
          existing.congregationCity,
          name
        );
        if (!existing.coordinatorName && coordName) {
          existing.coordinatorName = coordName;
        }
        if (!existing.coordinatorPhone && coordPhone) {
          existing.coordinatorPhone = coordPhone;
        }
        if (!existing.coordinatorArrangementText && coordArrText) {
          existing.coordinatorArrangementText = coordArrText;
        }
        if (!existing.coordinatorRating && row.coordinatorRating) {
          existing.coordinatorRating = row.coordinatorRating;
        }
        if (!existing.coordinatorNotes && coordNotes) {
          existing.coordinatorNotes = coordNotes;
        }
      }
    }

    return list.sort((a, b) =>
      a.congregationCity.localeCompare(b.congregationCity, 'pt-BR')
    );
  }, [externalCoordinators, speakerSpreadsheetRows]);

  const matchingCongregations = useMemo(() => {
    if (!formCongregationCity.trim()) return registeredCongregations;
    return registeredCongregations.filter((c) =>
      doesCongregationMatchQuery(
        c.congregationCity,
        c.coordinatorName,
        formCongregationCity
      )
    );
  }, [registeredCongregations, formCongregationCity]);

  const matchedExactCongregation = useMemo(() => {
    if (!formCongregationCity.trim()) return null;
    return findBestCongregationMatch(
      formCongregationCity,
      registeredCongregations
    );
  }, [registeredCongregations, formCongregationCity]);

  const showNewCoordinatorFields =
    Boolean(formCongregationCity.trim()) &&
    !matchedExactCongregation &&
    matchingCongregations.length === 0;

  const applyCongregationData = (item: { congregationCity: string }) => {
    setFormCongregationCity(item.congregationCity);
    setCongDropdownOpen(false);
  };

  const handleCongregationInputChange = (val: string) => {
    setFormCongregationCity(val);
    setCongDropdownOpen(true);
  };

  const handleOutlineChange = (val: string) => {
    setFormOutlineNumber(val);
    const trimmed = val.trim();
    if (!trimmed) {
      setFormThemeTitle('');
      return;
    }
    const foundTitle = findS99TitleByOutlineNumber(trimmed, s99Overrides);
    setFormThemeTitle(foundTitle ?? '');
  };

  const handleSaveRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDateISO) {
      setFormError(
        formKind === 'event'
          ? 'Informe a data inicial.'
          : 'Informe a data para ordenar o registro.'
      );
      return;
    }
    const isConventionAssembly =
      formKind === 'talk' && formSpecialTalkType === 'convention_assembly';
    const hasEndDateField = formKind === 'event' || isEventSpecialOption;
    const cleanEndDate = hasEndDateField ? formEndDateISO.trim() : '';
    if (cleanEndDate && cleanEndDate < formDateISO) {
      setFormError('A data final deve ser igual ou posterior à data inicial.');
      return;
    }
    if (isEventSpecialOption) {
      const derivedYear = Number(formDateISO.slice(0, 4)) || formYear;
      const hasRange = Boolean(cleanEndDate && cleanEndDate > formDateISO);
      const eventLabel = isConventionAssembly
        ? hasRange
          ? 'Congresso'
          : 'Assembleia'
        : SPECIAL_TALK_LABEL[formSpecialTalkType];
      const eventPayload: Omit<SpeakerSpreadsheetRow, 'id'> = {
        year: derivedYear,
        kind: 'event',
        arrangementType: undefined,
        specialTalkType: formSpecialTalkType,
        dateISO: formDateISO,
        endDateISO: hasRange ? cleanEndDate : undefined,
        dateDisplay: hasRange
          ? formatConventionDateDisplay(formDateISO, cleanEndDate)
          : isConventionAssembly
            ? undefined
            : formDateDisplay.trim() || undefined,
        congregationCity: eventLabel,
        speakerName: '',
        outlineNumber: '',
        themeTitle: '',
        speakerRating: undefined,
        talkNotes: formTalkNotes.trim() || undefined,
        coordinatorName: undefined,
        coordinatorPhone: undefined,
        coordinatorArrangementText: undefined,
        coordinatorStatusColor: 'none',
        coordinatorRating: undefined,
        coordinatorNotes: undefined,
        highlightRow: false,
      };
      if (editingRow?.id) {
        updateSpreadsheetRow(editingRow.id, eventPayload);
      } else {
        addSpreadsheetRow(eventPayload);
      }
      onSaved?.(derivedYear, formDateISO, 'event');
      onClose();
      return;
    }

    if (!formCongregationCity.trim() && !isSpecialMeetingOption) {
      setFormError('Informe a congregação e cidade.');
      return;
    }

    const derivedYear = Number(formDateISO.slice(0, 4)) || formYear;
    const cleanCong =
      formCongregationCity.trim() ||
      (isSpecialMeetingOption
        ? formThemeTitle.trim() || formSpeakerName.trim() || 'Reunião Especial'
        : '');
    const matchedCong = formCongregationCity.trim()
      ? findBestCongregationMatch(cleanCong, registeredCongregations)
      : null;
    const existingRow = editingRow ?? undefined;
    const keptSameCong =
      Boolean(existingRow) &&
      areSameCongregationFull(existingRow!.congregationCity, cleanCong);

    const isNewCongregation = Boolean(formCongregationCity.trim()) && !matchedCong;
    const inlineCoordName = newCoordName.trim();
    const inlineCoordPhone = newCoordPhone.trim();
    const inlineCoordArrangementText = newCoordArrangementText.trim();
    const inlineCoordRating = newCoordRating || undefined;

    if (isNewCongregation) {
      const alreadyInExternal = externalCoordinators.some((ext) =>
        areSameCongregationFull(ext.congregationCity, cleanCong)
      );
      if (!alreadyInExternal) {
        addExternalCoordinator({
          congregationCity: cleanCong,
          coordinatorName: inlineCoordName,
          coordinatorPhone: inlineCoordPhone || undefined,
          coordinatorArrangementText: inlineCoordArrangementText || undefined,
          coordinatorRating: inlineCoordRating,
          coordinatorNotes: undefined,
        });
      }
    }

    const resolvedCoordName = isNewCongregation
      ? inlineCoordName || undefined
      : keptSameCong && existingRow?.coordinatorName
        ? existingRow.coordinatorName
        : matchedCong?.coordinatorName || undefined;
    const resolvedCoordPhone = isNewCongregation
      ? inlineCoordPhone || undefined
      : keptSameCong && existingRow?.coordinatorPhone
        ? existingRow.coordinatorPhone
        : matchedCong?.coordinatorPhone || undefined;
    const resolvedCoordArrangementText = isNewCongregation
      ? inlineCoordArrangementText || undefined
      : keptSameCong && existingRow?.coordinatorArrangementText
        ? existingRow.coordinatorArrangementText
        : matchedCong?.coordinatorArrangementText || undefined;
    const resolvedCoordRating = isNewCongregation
      ? inlineCoordRating
      : keptSameCong && existingRow?.coordinatorRating
        ? existingRow.coordinatorRating
        : matchedCong?.coordinatorRating || undefined;
    const resolvedCoordNotes = isNewCongregation
      ? keptSameCong
        ? existingRow?.coordinatorNotes || undefined
        : undefined
      : keptSameCong && existingRow?.coordinatorNotes
        ? existingRow.coordinatorNotes
        : matchedCong?.coordinatorNotes || undefined;

    const derivedColorFromRating: CoordinatorStatusColor = !resolvedCoordRating
      ? 'none'
      : resolvedCoordRating === 'ruim'
        ? 'red'
        : resolvedCoordRating === 'medio'
          ? 'yellow'
          : 'green';

    const isSpecialTalk =
      formKind === 'talk' && formSpecialTalkType !== 'public';

    const payload: Omit<SpeakerSpreadsheetRow, 'id'> = {
      year: derivedYear,
      kind: 'talk',
      arrangementType: formArrangementType,
      specialTalkType: formKind === 'talk' ? formSpecialTalkType : 'public',
      dateISO: formDateISO,
      endDateISO:
        formKind === 'event' && cleanEndDate && cleanEndDate > formDateISO
          ? cleanEndDate
          : undefined,
      dateDisplay:
        formKind === 'event' ? undefined : formDateDisplay.trim() || undefined,
      congregationCity: cleanCong,
      speakerName: formKind === 'talk' ? formSpeakerName.trim() : '',
      outlineNumber: formKind === 'talk' ? formOutlineNumber.trim() : '',
      themeTitle: formKind === 'talk' ? formThemeTitle.trim() : '',
      speakerRating:
        formKind === 'talk' && formSpeakerRating
          ? formSpeakerRating
          : undefined,
      talkNotes: formTalkNotes.trim() || undefined,
      coordinatorName: resolvedCoordName,
      coordinatorPhone: resolvedCoordPhone,
      coordinatorArrangementText: resolvedCoordArrangementText,
      coordinatorStatusColor: derivedColorFromRating,
      coordinatorRating: resolvedCoordRating,
      coordinatorNotes: resolvedCoordNotes,
      highlightRow: isSpecialTalk,
    };

    const editingId = editingRow?.id ?? null;

    if (formKind === 'event') {
      const scheduledDates = buildWeeklyScheduleDates(
        formDateISO,
        cleanEndDate
      );
      const targetTypes: TalkArrangementType[] =
        formArrangementType === 'outgoing'
          ? ['outgoing', 'incoming']
          : [formArrangementType, 'outgoing'];

      if (editingId) {
        updateSpreadsheetRow(editingId, payload);
      }

      for (const dateISO of scheduledDates) {
        const rowYear = Number(dateISO.slice(0, 4)) || derivedYear;
        for (const targetType of targetTypes) {
          if (
            editingId &&
            dateISO === formDateISO &&
            targetType === formArrangementType
          ) {
            continue;
          }
          const alreadyExists = speakerSpreadsheetRows.some(
            (r) =>
              r.id !== editingId &&
              r.kind === 'talk' &&
              resolveRowType(r) === targetType &&
              r.dateISO === dateISO &&
              areSameCongregationFull(r.congregationCity, cleanCong)
          );
          if (alreadyExists) continue;

          addSpreadsheetRow({
            year: rowYear,
            kind: 'talk',
            arrangementType: targetType,
            specialTalkType: 'public',
            dateISO,
            endDateISO:
              dateISO === formDateISO && cleanEndDate
                ? cleanEndDate
                : undefined,
            congregationCity: cleanCong,
            speakerName: '',
            outlineNumber: '',
            themeTitle: '',
            talkNotes: formTalkNotes.trim() || undefined,
            coordinatorName: resolvedCoordName,
            coordinatorPhone: resolvedCoordPhone,
            coordinatorArrangementText: resolvedCoordArrangementText,
            coordinatorStatusColor: derivedColorFromRating,
            coordinatorRating: resolvedCoordRating,
            coordinatorNotes: resolvedCoordNotes,
            highlightRow: false,
          });
        }
      }
    } else if (editingId) {
      updateSpreadsheetRow(editingId, payload);
    } else {
      addSpreadsheetRow(payload);
    }

    const isLocalHomeTalk =
      formKind === 'talk' && formArrangementType === 'local_home';

    if (isSpecialTalk) {
      const wasAlreadySpecial =
        Boolean(existingRow) &&
        resolveSpecialTalkType(existingRow!) !== 'public';
      const shouldMirror = !editingId || !wasAlreadySpecial;

      if (shouldMirror) {
        if (formArrangementType !== 'outgoing') {
          const hasOutgoingOnDate = speakerSpreadsheetRows.some(
            (r) =>
              r.id !== editingId &&
              r.kind === 'talk' &&
              resolveRowType(r) === 'outgoing' &&
              r.dateISO === formDateISO
          );
          if (!hasOutgoingOnDate) {
            addSpreadsheetRow({
              year: derivedYear,
              kind: 'talk',
              arrangementType: 'outgoing',
              specialTalkType: formSpecialTalkType,
              dateISO: formDateISO,
              dateDisplay: formDateDisplay.trim() || undefined,
              congregationCity: cleanCong,
              speakerName: '',
              outlineNumber: formOutlineNumber.trim(),
              themeTitle: formThemeTitle.trim(),
              speakerRating: undefined,
              talkNotes: formTalkNotes.trim() || undefined,
              coordinatorStatusColor: 'none',
              highlightRow: true,
            });
          }
        } else if (!editingId) {
          const hasIncomingOrLocalOnDate = speakerSpreadsheetRows.some(
            (r) =>
              r.id !== editingId &&
              r.kind === 'talk' &&
              resolveRowType(r) !== 'outgoing' &&
              r.dateISO === formDateISO
          );
          if (!hasIncomingOrLocalOnDate) {
            addSpreadsheetRow({
              year: derivedYear,
              kind: 'talk',
              arrangementType: 'local_home',
              specialTalkType: formSpecialTalkType,
              dateISO: formDateISO,
              dateDisplay: formDateDisplay.trim() || undefined,
              congregationCity: cleanCong,
              speakerName: formSpeakerName.trim(),
              outlineNumber: formOutlineNumber.trim(),
              themeTitle: formThemeTitle.trim(),
              speakerRating: formSpeakerRating || undefined,
              talkNotes: formTalkNotes.trim() || undefined,
              coordinatorName: resolvedCoordName,
              coordinatorPhone: resolvedCoordPhone,
              coordinatorArrangementText: resolvedCoordArrangementText,
              coordinatorStatusColor: derivedColorFromRating,
              coordinatorRating: resolvedCoordRating,
              coordinatorNotes: resolvedCoordNotes,
              highlightRow: true,
            });
          }
        }
      }
    } else if (isLocalHomeTalk) {
      const wasAlreadyLocalHome =
        Boolean(existingRow) && resolveRowType(existingRow!) === 'local_home';
      const shouldMirrorLocal = !editingId || !wasAlreadyLocalHome;

      if (shouldMirrorLocal) {
        const hasOutgoingOnDate = speakerSpreadsheetRows.some(
          (r) =>
            r.id !== editingId &&
            r.kind === 'talk' &&
            resolveRowType(r) === 'outgoing' &&
            r.dateISO === formDateISO
        );
        if (!hasOutgoingOnDate) {
          addSpreadsheetRow({
            year: derivedYear,
            kind: 'talk',
            arrangementType: 'outgoing',
            specialTalkType: 'public',
            dateISO: formDateISO,
            dateDisplay: formDateDisplay.trim() || undefined,
            congregationCity: cleanCong,
            speakerName: '',
            outlineNumber: '',
            themeTitle: '',
            talkNotes: 'Feito arranjo local',
            coordinatorStatusColor: 'none',
            highlightRow: false,
          });
        }
      }
    }

    onSaved?.(derivedYear, formDateISO, 'talk');
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
        <div className="w-[90vw] max-w-[90vw] sm:max-w-[500px] max-h-[88dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/12 p-4 sm:p-6 shadow-2xl space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#18171C]/10 dark:border-white/10">
            <h3 className="font-display text-base sm:text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
              {editingRow
                ? 'Editar Registro e Avaliações'
                : 'Agenda e Discurso Público'}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar janela"
              className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#18171C]/65 dark:text-[#F4F4F6]/65 hover:bg-black/5 dark:hover:bg-white/[0.08]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveRow} className="space-y-4">
            {/* Tipo de linha: Agendamento (esquerda, marrom) ou Discurso Público (direita, azul e padrão) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setFormKind('event')}
                className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  formKind === 'event'
                    ? 'bg-[#765528] text-white'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                }`}
              >
                Agendamento
              </button>
              <button
                type="button"
                onClick={() => setFormKind('talk')}
                className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  formKind === 'talk'
                    ? 'bg-[#2756CA] text-white'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                }`}
              >
                Discurso Público
              </button>
            </div>

            {formKind === 'talk' && !isEventSpecialOption && (
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                  Origem / Tipo do Orador
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
                  {(
                    [
                      { value: 'incoming', label: 'Orador de Fora' },
                      { value: 'outgoing', label: 'Orador Saindo' },
                      { value: 'local_home', label: 'Orador Local' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFormArrangementType(opt.value)}
                      className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        formArrangementType === opt.value
                          ? 'bg-[#2756CA] text-white'
                          : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {formKind === 'talk' && (
                /* 1. Discursos e Eventos — sempre largura total acima da data */
                <div className="sm:col-span-2 space-y-1 min-w-0">
                  <label
                    htmlFor="spr-special-type"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Discursos e Eventos
                  </label>
                  <select
                    id="spr-special-type"
                    value={formSpecialTalkType}
                    onChange={(e) =>
                      setFormSpecialTalkType(
                        e.target.value as SpecialTalkType
                      )
                    }
                    className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                  >
                    {SPECIAL_TALK_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 2. Data / Data Inicial */}
              <div
                className={`space-y-1 min-w-0 ${
                  formKind === 'talk' && !isEventSpecialOption
                    ? 'sm:col-span-2'
                    : ''
                }`}
              >
                <label
                  htmlFor="spr-date"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  {formKind === 'event' || isEventSpecialOption
                    ? 'Data Inicial *'
                    : 'Data'}
                </label>
                <input
                  id="spr-date"
                  type="date"
                  required
                  value={formDateISO}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    if (
                      nextDate &&
                      (!formEndDateISO ||
                        formEndDateISO < nextDate ||
                        formEndDateISO === formDateISO)
                    ) {
                      setFormEndDateISO(nextDate);
                    } else if (!nextDate && formEndDateISO === formDateISO) {
                      setFormEndDateISO('');
                    }
                    setFormDateISO(nextDate);
                  }}
                  className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              {/* 3. Data Final (Agendamento, Congresso/Assembleia e Visita do Superintendente) */}
              {(formKind === 'event' || isEventSpecialOption) && (
                <div className="space-y-1 min-w-0">
                  <label
                    htmlFor="spr-end-date"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Data Final
                  </label>
                  <input
                    id="spr-end-date"
                    type="date"
                    min={formDateISO || undefined}
                    value={formEndDateISO}
                    onChange={(e) => setFormEndDateISO(e.target.value)}
                    className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>
              )}

              {/* 3. Congregação e Cidade */}
              {!isEventSpecialOption && (
                <div className="sm:col-span-2 space-y-1.5 relative min-w-0">
                  <label
                    htmlFor="spr-cong"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    {isSpecialMeetingOption
                      ? 'Congregação e Cidade'
                      : 'Congregação e Cidade *'}
                  </label>
                  <input
                    id="spr-cong"
                    type="text"
                    required={!isSpecialMeetingOption}
                    value={formCongregationCity}
                    onChange={(e) =>
                      handleCongregationInputChange(e.target.value)
                    }
                    onFocus={() => {
                      if (registeredCongregations.length > 0) {
                        setCongDropdownOpen(true);
                      }
                    }}
                    placeholder={
                      isSpecialMeetingOption
                        ? 'Ex: Orador de Betel ou Visita do Membro do Corpo Governante'
                        : 'Digite ou escolha uma congregação cadastrada (ex: Altinópolis - SP)'
                    }
                    className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                  />

                {congDropdownOpen && matchingCongregations.length > 0 && (
                  <div className="rounded-xl border border-[#18171C]/15 dark:border-white/15 bg-white dark:bg-[#1E1D24] shadow-lg max-h-48 overflow-y-auto divide-y divide-[#18171C]/8 dark:divide-white/8">
                    <div className="px-3 py-1 flex items-center justify-between text-[11px] font-semibold text-[#18171C]/65 dark:text-[#F4F4F6]/65 bg-[#F4F4F6]/70 dark:bg-[#141318]">
                      <span>
                        Congregações cadastradas ({matchingCongregations.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setCongDropdownOpen(false)}
                        className="min-h-[44px] px-2 text-xs text-[#2756CA] dark:text-[#89A8FF] hover:underline"
                      >
                        Fechar
                      </button>
                    </div>
                    {matchingCongregations.map((c) => (
                      <button
                        key={c.congregationCity}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applyCongregationData(c);
                        }}
                        className="w-full min-h-[44px] px-3 py-2 text-left hover:bg-[#2756CA]/8 dark:hover:bg-[#2756CA]/20 transition-colors flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                            {c.congregationCity}
                          </div>
                          <div className="text-[11px] text-[#18171C]/65 dark:text-[#F4F4F6]/65 truncate">
                            {c.coordinatorName
                              ? `Coord.: ${c.coordinatorName}${c.coordinatorPhone ? ` · ${c.coordinatorPhone}` : ''}`
                              : 'Sem coordenador cadastrado ainda'}
                          </div>
                        </div>
                        {c.coordinatorRating && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${getRatingColorBadgeClass(c.coordinatorRating)}`}
                          >
                            {RATING_LABEL[c.coordinatorRating]}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                {matchedExactCongregation && (
                  <div className="rounded-xl px-3 py-2 bg-[#2756CA]/8 dark:bg-[#2756CA]/18 border border-[#2756CA]/20 text-[11px] text-[#18171C] dark:text-[#F4F4F6] space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-[#2756CA] dark:text-[#89A8FF]">
                        Coordenador já cadastrado ·{' '}
                        {matchedExactCongregation.congregationCity}
                        {matchedExactCongregation.talksCount > 0
                          ? ` (${matchedExactCongregation.talksCount} ${
                              matchedExactCongregation.talksCount === 1
                                ? 'registro'
                                : 'registros'
                            })`
                          : ''}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          applyCongregationData(matchedExactCongregation)
                        }
                        className="min-h-[44px] px-2 text-xs font-semibold text-[#2756CA] dark:text-[#89A8FF] hover:underline"
                      >
                        Aplicar dados
                      </button>
                    </div>
                    <div className="text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                      Coordenador:{' '}
                      <strong>
                        {matchedExactCongregation.coordinatorName ||
                          'Não informado'}
                      </strong>
                      {matchedExactCongregation.coordinatorPhone
                        ? ` · Tel: ${matchedExactCongregation.coordinatorPhone}`
                        : ''}
                      {matchedExactCongregation.coordinatorRating
                        ? ` · Nota: ${RATING_LABEL[matchedExactCongregation.coordinatorRating]}`
                        : ''}
                    </div>
                    {matchedExactCongregation.coordinatorNotes && (
                      <div className="text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                        Obs.: {matchedExactCongregation.coordinatorNotes}
                      </div>
                    )}
                  </div>
                )}

                {showNewCoordinatorFields && (
                  <div className="rounded-xl p-3 sm:p-3.5 bg-[#F4F4F6]/75 dark:bg-[#111015]/80 border border-[#2756CA]/25 dark:border-[#7AA2FF]/25 space-y-3">
                    <div className="flex items-center gap-2 pb-1.5 border-b border-[#18171C]/10 dark:border-white/[0.08]">
                      <Award className="w-4 h-4 shrink-0 text-[#2756CA] dark:text-[#7AA2FF]" />
                      <span className="font-display text-xs sm:text-sm font-bold text-[#18171C] dark:text-[#F4F4F6]">
                        Coordenador de Oradores &amp; Arranjo (Outra Congregação)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1 min-w-0">
                        <label
                          htmlFor="modal-new-coord-name"
                          className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                        >
                          Nome do Coordenador
                        </label>
                        <input
                          id="modal-new-coord-name"
                          type="text"
                          value={newCoordName}
                          onChange={(e) => setNewCoordName(e.target.value)}
                          placeholder="Ex: Igor Gomes"
                          className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                        />
                      </div>

                      <div className="space-y-1 min-w-0">
                        <label
                          htmlFor="modal-new-coord-phone"
                          className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                        >
                          Telefone / Contato
                        </label>
                        <input
                          id="modal-new-coord-phone"
                          type="tel"
                          inputMode="tel"
                          maxLength={15}
                          value={newCoordPhone}
                          onChange={(e) =>
                            setNewCoordPhone(
                              formatBrazilianPhoneInput(e.target.value)
                            )
                          }
                          placeholder="(00) 00000-0000"
                          className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1 min-w-0">
                        <label
                          htmlFor="modal-new-coord-rating"
                          className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                        >
                          Nota do Coordenador
                        </label>
                        <div className="flex items-center gap-2 min-w-0">
                          <select
                            id="modal-new-coord-rating"
                            value={newCoordRating}
                            onChange={(e) =>
                              setNewCoordRating(
                                e.target.value as SpeakerPerformanceRating | ''
                              )
                            }
                            className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                          >
                            <option value="">Sem Nota</option>
                            {COORDINATOR_RATING_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <span
                            className={`h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center shrink-0 ${getRatingColorBadgeClass(newCoordRating)}`}
                          >
                            {newCoordRating
                              ? RATING_LABEL[newCoordRating]
                              : 'Sem Nota'}
                          </span>
                        </div>
                      </div>

                      <div className="sm:col-span-2 space-y-1 min-w-0">
                        <label
                          htmlFor="modal-new-coord-arrangement"
                          className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                        >
                          Texto do Arranjo / Status
                        </label>
                        <input
                          id="modal-new-coord-arrangement"
                          type="text"
                          value={newCoordArrangementText}
                          onChange={(e) =>
                            setNewCoordArrangementText(e.target.value)
                          }
                          placeholder="Ex: Substituição para... / (Falta o Contato)"
                          className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
              )}

              {formKind === 'talk' && !isEventSpecialOption && (
                <>
                  {/* 4. Orador */}
                  <div className="sm:col-span-2 space-y-1 min-w-0">
                    <label
                      htmlFor="spr-speaker"
                      className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                    >
                      Orador
                    </label>
                    <input
                      id="spr-speaker"
                      type="text"
                      value={formSpeakerName}
                      onChange={(e) => setFormSpeakerName(e.target.value)}
                      placeholder="Ex: Miguel Patachi"
                      className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                    />
                  </div>

                  {/* 5. Número do Esboço */}
                  <div className="sm:col-span-2 space-y-1 min-w-0">
                    <label
                      htmlFor="spr-outline"
                      className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                    >
                      Número do Esboço
                    </label>
                    <CatalogLookupInput
                      id="spr-outline"
                      inputMode="numeric"
                      value={formOutlineNumber}
                      onChange={handleOutlineChange}
                      onSelectEntry={(num, title) => {
                        setFormOutlineNumber(num);
                        setFormThemeTitle(title);
                      }}
                      catalog={outlinesCatalog}
                      formatBadge={(n) => `Nº ${n}`}
                      autoResolveExactNumberOnBlur={false}
                      kindLabel="Esboços"
                      placeholder="Ex: 111"
                      className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                    />
                  </div>

                  {/* 6. Tema do Discurso */}
                  <div className="sm:col-span-2 space-y-1 min-w-0">
                    {isSpecialMeetingOption ? (
                      <>
                        <label
                          htmlFor="spr-theme-free"
                          className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                        >
                          Tema do Discurso / Nome Avulso
                        </label>
                        <input
                          id="spr-theme-free"
                          type="text"
                          value={formThemeTitle}
                          onChange={(e) => setFormThemeTitle(e.target.value)}
                          placeholder="Ex: Orador de Betel ou Visita do Membro do Corpo Governante"
                          className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                        />
                      </>
                    ) : (
                      <>
                        <span className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                          Tema do Discurso
                        </span>
                        <div
                          aria-live="polite"
                          className={`w-full min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl border text-base flex items-center break-words ${
                            formThemeTitle.trim()
                              ? 'bg-[#F4F4F6] dark:bg-[#111015] border-[#18171C]/12 dark:border-white/10 text-[#18171C] dark:text-[#F4F4F6]'
                              : 'bg-[#F4F4F6]/60 dark:bg-[#111015]/60 border-[#18171C]/10 dark:border-white/[0.08] text-[#18171C]/45 dark:text-[#F4F4F6]/45'
                          }`}
                        >
                          {formThemeTitle.trim() ||
                            'Preenchido automaticamente pelo número do esboço'}
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}

              {/* 8. Anotações */}
              <div className="sm:col-span-2 space-y-1 min-w-0">
                <label
                  htmlFor="spr-talk-notes"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  {formKind === 'event' || isEventSpecialOption
                    ? 'Anotações'
                    : 'Anotações atuais e futuras do discurso / orador'}
                </label>
                <textarea
                  id="spr-talk-notes"
                  rows={2}
                  value={formTalkNotes}
                  onChange={(e) => setFormTalkNotes(e.target.value)}
                  placeholder={
                    formKind === 'event' || isEventSpecialOption
                      ? 'Observações sobre o evento...'
                      : 'Observações sobre entrega, pontos fortes, lembretes futuros, hospedagem ou substituição...'
                  }
                  className="w-full p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>
            </div>

            {formError && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {formError}
              </p>
            )}

            <div
              className={`flex flex-wrap items-center gap-2 pt-2 border-t border-[#18171C]/10 dark:border-white/10 ${
                editingRow ? 'justify-between' : 'justify-end'
              }`}
            >
              {editingRow && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="min-h-[44px] px-4 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Excluir</span>
                </button>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs sm:text-sm font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`min-h-[44px] px-5 rounded-xl text-white text-xs sm:text-sm font-semibold transition-colors ${
                    formKind === 'event'
                      ? 'bg-[#765528] hover:bg-[#5E4420]'
                      : 'bg-[#2756CA] hover:bg-[#1E46AD]'
                  }`}
                >
                  {editingRow ? 'Salvar Alterações' : 'Adicionar'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Excluir registro"
        description="Tem certeza que deseja excluir este registro? Todas as informações desta linha serão removidas."
        confirmLabel="Excluir"
        onConfirm={() => {
          if (editingRow) {
            deleteSpreadsheetRow(editingRow.id);
          }
          setConfirmDeleteOpen(false);
          onClose();
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
