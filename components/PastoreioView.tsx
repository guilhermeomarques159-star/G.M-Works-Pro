'use client';

import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Users,
  UserPlus,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Phone,
  MapPin,
  FileText,
  CheckCircle2,
  Clock,
  Pencil,
  Trash2,
  X,
  History,
  Link2,
  Unlink,
  User,
  ClipboardCheck,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { useMeeting } from './MeetingProvider';
import {
  PastoreioFamily,
  PastoreioMemberNote,
  PastoreioPerson,
  PastoreioVisit,
} from '@/lib/types';
import { parseLocalISODate } from '@/lib/week-utils';
import { formatBrazilianPhoneDisplay } from '@/lib/phone-utils';

function getTodayISODate(nowMs?: number): string {
  const d = nowMs && nowMs > 0 ? new Date(nowMs) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateBR(dateISO: string): string {
  if (!dateISO) return '';
  const dt = parseLocalISODate(dateISO);
  if (!dt) return dateISO;
  return dt.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatDateWithWeekdayBR(dateISO: string): string {
  if (!dateISO) return '';
  const dt = parseLocalISODate(dateISO);
  if (!dt) return dateISO;
  const formatted = formatDateBR(dateISO);
  const weekday = dt.toLocaleDateString('pt-BR', { weekday: 'short' });
  const cleanWeekday = weekday.replace('.', '');
  const cap =
    cleanWeekday.charAt(0).toLocaleUpperCase('pt-BR') + cleanWeekday.slice(1);
  return `${formatted} (${cap})`;
}

function daysBetweenISO(olderISO: string, newerISO: string): number {
  const a = parseLocalISODate(olderISO);
  const b = parseLocalISODate(newerISO);
  if (!a || !b) return Number.POSITIVE_INFINITY;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

function sanitizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

const WEEKDAY_HEADERS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function PastoreioView() {
  const {
    pastoreioSubTab,
    setPastoreioSubTab,
    pastoreioFamilies,
    pastoreioPeople,
    pastoreioVisits,
    addPastoreioFamily,
    updatePastoreioFamily,
    deletePastoreioFamily,
    addPastoreioPerson,
    updatePastoreioPerson,
    deletePastoreioPerson,
    setPersonFamily,
    addPastoreioVisit,
    updatePastoreioVisit,
    completePastoreioVisit,
    deletePastoreioVisit,
    nowMs,
  } = useMeeting();

  const todayISO = useMemo(() => getTodayISODate(nowMs), [nowMs]);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    onConfirm: () => void;
  } | null>(null);

  const peopleById = useMemo(() => {
    const map = new Map<string, PastoreioPerson>();
    for (const p of pastoreioPeople) map.set(p.id, p);
    return map;
  }, [pastoreioPeople]);

  const familiesById = useMemo(() => {
    const map = new Map<string, PastoreioFamily>();
    for (const f of pastoreioFamilies) map.set(f.id, f);
    return map;
  }, [pastoreioFamilies]);

  const membersByFamilyId = useMemo(() => {
    const map = new Map<string, PastoreioPerson[]>();
    for (const p of pastoreioPeople) {
      if (!p.familyId) continue;
      const list = map.get(p.familyId) ?? [];
      list.push(p);
      map.set(p.familyId, list);
    }
    return map;
  }, [pastoreioPeople]);

  // Indicador de visitas pendentes do dia (ponto vermelho sem contador)
  const pendingTodayVisits = useMemo(
    () =>
      pastoreioVisits.filter(
        (v) => v.status === 'scheduled' && v.scheduledDateISO === todayISO
      ),
    [pastoreioVisits, todayISO]
  );

  // Última visita concluída e próxima visita agendada por pessoa
  const visitStatsByPersonId = useMemo(() => {
    const map = new Map<
      string,
      { nextVisit: PastoreioVisit | null; lastCompleted: PastoreioVisit | null }
    >();

    const sortedScheduled = pastoreioVisits
      .filter((v) => v.status === 'scheduled')
      .sort((a, b) =>
        `${a.scheduledDateISO} ${a.scheduledTime || ''}`.localeCompare(
          `${b.scheduledDateISO} ${b.scheduledTime || ''}`
        )
      );

    const sortedCompleted = pastoreioVisits
      .filter((v) => v.status === 'completed')
      .sort((a, b) =>
        (b.completedAt || b.scheduledDateISO).localeCompare(
          a.completedAt || a.scheduledDateISO
        )
      );

    for (const p of pastoreioPeople) {
      const nextVisit =
        sortedScheduled.find((v) => v.personIds.includes(p.id)) ?? null;
      const lastCompleted =
        sortedCompleted.find((v) => v.personIds.includes(p.id)) ?? null;
      map.set(p.id, { nextVisit, lastCompleted });
    }
    return map;
  }, [pastoreioPeople, pastoreioVisits]);

  const isPersonRecent = (personId: string): boolean => {
    const stats = visitStatsByPersonId.get(personId);
    if (!stats?.lastCompleted) return false;
    const refDate =
      stats.lastCompleted.completedAt || stats.lastCompleted.scheduledDateISO;
    return daysBetweenISO(refDate, todayISO) <= 30;
  };

  // ---------------- FILTROS E VISUALIZAÇÃO DA ABA PESSOAS ----------------
  const [searchQuery, setSearchQuery] = useState('');
  const [personFilter, setPersonFilter] = useState<
    'all' | 'scheduled' | 'no_recent'
  >('all');
  const [viewMode, setViewMode] = useState<'families' | 'individual'>(
    'families'
  );
  const [expandedFamilies, setExpandedFamilies] = useState<
    Record<string, boolean>
  >({});

  const toggleFamilyExpanded = (familyId: string) => {
    setExpandedFamilies((prev) => ({
      ...prev,
      [familyId]: !(prev[familyId] ?? true),
    }));
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesPersonFilterAndSearch = (
    person: PastoreioPerson,
    familyName?: string
  ): boolean => {
    const stats = visitStatsByPersonId.get(person.id);
    if (personFilter === 'scheduled' && !stats?.nextVisit) return false;
    if (personFilter === 'no_recent' && isPersonRecent(person.id)) return false;

    if (!normalizedQuery) return true;
    const haystack = [
      person.fullName,
      person.phone ?? '',
      person.address ?? '',
      person.notes ?? '',
      familyName ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  };

  const filteredFamilies = useMemo(() => {
    return pastoreioFamilies.filter((fam) => {
      const members = membersByFamilyId.get(fam.id) ?? [];
      const familyHasScheduled =
        members.some((m) => Boolean(visitStatsByPersonId.get(m.id)?.nextVisit)) ||
        pastoreioVisits.some(
          (v) => v.status === 'scheduled' && v.familyId === fam.id
        );
      const familyHasRecent = members.some((m) => isPersonRecent(m.id));

      if (personFilter === 'scheduled' && !familyHasScheduled) return false;
      if (personFilter === 'no_recent' && familyHasRecent) return false;

      if (!normalizedQuery) return true;
      if (
        fam.name.toLowerCase().includes(normalizedQuery) ||
        (fam.address ?? '').toLowerCase().includes(normalizedQuery)
      ) {
        return true;
      }
      return members.some((m) => matchesPersonFilterAndSearch(m, fam.name));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pastoreioFamilies,
    membersByFamilyId,
    personFilter,
    normalizedQuery,
    visitStatsByPersonId,
    pastoreioVisits,
  ]);

  const ungroupedPeople = useMemo(() => {
    return pastoreioPeople.filter(
      (p) => !p.familyId && matchesPersonFilterAndSearch(p)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pastoreioPeople, personFilter, normalizedQuery, visitStatsByPersonId]);

  const allFilteredPeople = useMemo(() => {
    return pastoreioPeople.filter((p) => {
      const fam = p.familyId ? familiesById.get(p.familyId) : undefined;
      return matchesPersonFilterAndSearch(p, fam?.name);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pastoreioPeople,
    familiesById,
    personFilter,
    normalizedQuery,
    visitStatsByPersonId,
  ]);

  // ---------------- MODAL: CADASTRO / EDIÇÃO DE PESSOA ----------------
  const [personModalOpen, setPersonModalOpen] = useState(false);
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null);
  const [personFullName, setPersonFullName] = useState('');
  const [personGroupMode, setPersonGroupMode] = useState<
    'individual' | 'family'
  >('individual');
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('');
  const [newInlineFamilyName, setNewInlineFamilyName] = useState('');
  const [personNotes, setPersonNotes] = useState('');
  const [personFormError, setPersonFormError] = useState<string | null>(null);

  const openNewPersonModal = (presetFamilyId?: string) => {
    setEditingPersonId(null);
    setPersonFullName('');
    if (presetFamilyId) {
      setPersonGroupMode('family');
      setSelectedFamilyId(presetFamilyId);
    } else {
      setPersonGroupMode('individual');
      setSelectedFamilyId('');
    }
    setNewInlineFamilyName('');
    setPersonNotes('');
    setPersonFormError(null);
    setPersonModalOpen(true);
  };

  const openEditPersonModal = (person: PastoreioPerson) => {
    setEditingPersonId(person.id);
    setPersonFullName(person.fullName);
    if (person.familyId) {
      setPersonGroupMode('family');
      setSelectedFamilyId(person.familyId);
    } else {
      setPersonGroupMode('individual');
      setSelectedFamilyId('');
    }
    setNewInlineFamilyName('');
    setPersonNotes(person.notes ?? '');
    setPersonFormError(null);
    setPersonModalOpen(true);
  };

  const handleSavePerson = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = personFullName.trim();
    if (!cleanName) {
      setPersonFormError('Informe o nome completo da pessoa.');
      return;
    }

    let resolvedFamilyId: string | undefined;
    if (personGroupMode === 'family') {
      const cleanNewFam = newInlineFamilyName.trim();
      if (cleanNewFam) {
        const existingMatch = pastoreioFamilies.find(
          (f) => f.name.trim().toLowerCase() === cleanNewFam.toLowerCase()
        );
        resolvedFamilyId = existingMatch
          ? existingMatch.id
          : addPastoreioFamily({ name: cleanNewFam });
      } else if (selectedFamilyId && familiesById.has(selectedFamilyId)) {
        resolvedFamilyId = selectedFamilyId;
      } else {
        setPersonFormError(
          'Selecione uma família já cadastrada ou escreva um novo nome da família.'
        );
        return;
      }
    }

    const payload = {
      fullName: cleanName,
      familyId: resolvedFamilyId,
      notes: personNotes.trim() || undefined,
    };

    if (editingPersonId) {
      updatePastoreioPerson(editingPersonId, payload);
    } else {
      addPastoreioPerson(payload);
    }
    if (resolvedFamilyId) {
      setExpandedFamilies((prev) => ({ ...prev, [resolvedFamilyId!]: true }));
    }
    setPersonModalOpen(false);
  };

  // ---------------- MODAL: CADASTRO / EDIÇÃO DE FAMÍLIA ----------------
  const [familyModalOpen, setFamilyModalOpen] = useState(false);
  const [editingFamilyId, setEditingFamilyId] = useState<string | null>(null);
  const [familyNameInput, setFamilyNameInput] = useState('');
  const [familyAddressInput, setFamilyAddressInput] = useState('');
  const [familyNotesInput, setFamilyNotesInput] = useState('');
  const [familyFormError, setFamilyFormError] = useState<string | null>(null);

  const openEditFamilyModal = (fam: PastoreioFamily) => {
    setEditingFamilyId(fam.id);
    setFamilyNameInput(fam.name);
    setFamilyAddressInput(fam.address ?? '');
    setFamilyNotesInput(fam.notes ?? '');
    setFamilyFormError(null);
    setFamilyModalOpen(true);
  };

  const handleSaveFamily = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = familyNameInput.trim();
    if (!cleanName) {
      setFamilyFormError('Informe o nome da família (ex: Família Jayme).');
      return;
    }
    const payload = {
      name: cleanName,
      address: familyAddressInput.trim() || undefined,
      notes: familyNotesInput.trim() || undefined,
    };
    if (editingFamilyId) {
      updatePastoreioFamily(editingFamilyId, payload);
    } else {
      const createdId = addPastoreioFamily(payload);
      setExpandedFamilies((prev) => ({ ...prev, [createdId]: true }));
    }
    setFamilyModalOpen(false);
  };

  // ---------------- MODAL: AGENDAR VISITA ----------------
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [editingVisitId, setEditingVisitId] = useState<string | null>(null);
  const [visitTargetMode, setVisitTargetMode] = useState<'family' | 'people'>(
    'family'
  );
  const [visitFamilyId, setVisitFamilyId] = useState<string>('');
  const [visitPersonIds, setVisitPersonIds] = useState<string[]>([]);
  const [visitDateISO, setVisitDateISO] = useState(todayISO);
  const [visitTime, setVisitTime] = useState('19:30');
  const [visitLocation, setVisitLocation] = useState('');
  const [visitAgendaNotes, setVisitAgendaNotes] = useState('');
  const [visitFormError, setVisitFormError] = useState<string | null>(null);

  const openScheduleVisitModal = (opts?: {
    familyId?: string;
    personIds?: string[];
    dateISO?: string;
    existingVisit?: PastoreioVisit;
  }) => {
    if (opts?.existingVisit) {
      const v = opts.existingVisit;
      setEditingVisitId(v.id);
      setVisitTargetMode(v.familyId ? 'family' : 'people');
      setVisitFamilyId(v.familyId ?? '');
      setVisitPersonIds([...v.personIds]);
      setVisitDateISO(v.scheduledDateISO);
      setVisitTime(v.scheduledTime ?? '');
      setVisitLocation(v.location ?? '');
      setVisitAgendaNotes(v.agendaNotes ?? '');
      setVisitFormError(null);
      setScheduleModalOpen(true);
      return;
    }

    setEditingVisitId(null);
    if (opts?.familyId) {
      const fam = familiesById.get(opts.familyId);
      const members = membersByFamilyId.get(opts.familyId) ?? [];
      setVisitTargetMode('family');
      setVisitFamilyId(opts.familyId);
      setVisitPersonIds(members.map((m) => m.id));
      setVisitLocation(
        fam?.address || members.find((m) => m.address)?.address || ''
      );
    } else if (opts?.personIds && opts.personIds.length > 0) {
      const firstPerson = peopleById.get(opts.personIds[0]);
      setVisitTargetMode('people');
      setVisitFamilyId('');
      setVisitPersonIds(opts.personIds);
      setVisitLocation(firstPerson?.address ?? '');
    } else {
      const defaultMode = pastoreioFamilies.length > 0 ? 'family' : 'people';
      setVisitTargetMode(defaultMode);
      const firstFam = pastoreioFamilies[0];
      if (defaultMode === 'family' && firstFam) {
        const members = membersByFamilyId.get(firstFam.id) ?? [];
        setVisitFamilyId(firstFam.id);
        setVisitPersonIds(members.map((m) => m.id));
        setVisitLocation(
          firstFam.address || members.find((m) => m.address)?.address || ''
        );
      } else {
        setVisitFamilyId('');
        setVisitPersonIds([]);
        setVisitLocation('');
      }
    }

    setVisitDateISO(opts?.dateISO || todayISO);
    setVisitTime('19:30');
    setVisitAgendaNotes('');
    setVisitFormError(null);
    setScheduleModalOpen(true);
  };

  const handleSelectVisitFamily = (famId: string) => {
    setVisitFamilyId(famId);
    const fam = familiesById.get(famId);
    const members = membersByFamilyId.get(famId) ?? [];
    setVisitPersonIds(members.map((m) => m.id));
    if (!visitLocation.trim()) {
      setVisitLocation(
        fam?.address || members.find((m) => m.address)?.address || ''
      );
    }
  };

  const toggleVisitPersonId = (personId: string) => {
    setVisitPersonIds((prev) =>
      prev.includes(personId)
        ? prev.filter((id) => id !== personId)
        : [...prev, personId]
    );
  };

  const handleSaveScheduledVisit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!visitDateISO) {
      setVisitFormError('Informe a data da visita.');
      return;
    }
    if (visitPersonIds.length === 0) {
      setVisitFormError(
        'Selecione pelo menos uma pessoa ou família com membros cadastrados.'
      );
      return;
    }

    const fam =
      visitTargetMode === 'family' && visitFamilyId
        ? familiesById.get(visitFamilyId)
        : undefined;

    if (editingVisitId) {
      updatePastoreioVisit(editingVisitId, {
        scheduledDateISO: visitDateISO,
        scheduledTime: visitTime.trim() || undefined,
        familyId: fam?.id,
        familyName: fam?.name,
        personIds: visitPersonIds,
        location: visitLocation.trim() || undefined,
        agendaNotes: visitAgendaNotes.trim() || undefined,
      });
    } else {
      addPastoreioVisit({
        status: 'scheduled',
        scheduledDateISO: visitDateISO,
        scheduledTime: visitTime.trim() || undefined,
        familyId: fam?.id,
        familyName: fam?.name,
        personIds: visitPersonIds,
        location: visitLocation.trim() || undefined,
        agendaNotes: visitAgendaNotes.trim() || undefined,
        memberNotes: [],
      });
    }

    setScheduleModalOpen(false);
    setPastoreioSubTab('agenda');
  };

  // ---------------- MODAL: REGISTRO PÓS-VISITA INDIVIDUALIZADO ----------------
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [loggingVisitId, setLoggingVisitId] = useState<string | null>(null);
  const [logFamilyId, setLogFamilyId] = useState<string | undefined>(undefined);
  const [logFamilyName, setLogFamilyName] = useState<string | undefined>(
    undefined
  );
  const [logDateISO, setLogDateISO] = useState(todayISO);
  const [logAgendaRef, setLogAgendaRef] = useState('');
  const [logLocation, setLogLocation] = useState('');
  const [logPresentPersonIds, setLogPresentPersonIds] = useState<string[]>([]);
  const [logGeneralNotes, setLogGeneralNotes] = useState('');
  const [logMemberNotesMap, setLogMemberNotesMap] = useState<
    Record<string, string>
  >({});
  const [logError, setLogError] = useState<string | null>(null);

  const openPostVisitModal = (opts: {
    visit?: PastoreioVisit;
    familyId?: string;
    personIds?: string[];
  }) => {
    if (opts.visit) {
      const v = opts.visit;
      setLoggingVisitId(v.id);
      setLogFamilyId(v.familyId);
      setLogFamilyName(v.familyName);
      setLogDateISO(v.completedAt || v.scheduledDateISO || todayISO);
      setLogAgendaRef(v.agendaNotes ?? '');
      setLogLocation(v.location ?? '');
      setLogPresentPersonIds([...v.personIds]);
      setLogGeneralNotes(v.generalNotes ?? '');
      const notesMap: Record<string, string> = {};
      for (const mn of v.memberNotes) {
        notesMap[mn.personId] = mn.note;
      }
      setLogMemberNotesMap(notesMap);
      setLogError(null);
      setLogModalOpen(true);
      return;
    }

    const fam = opts.familyId ? familiesById.get(opts.familyId) : undefined;
    const famMembers = opts.familyId
      ? membersByFamilyId.get(opts.familyId) ?? []
      : [];
    const initialIds =
      opts.personIds && opts.personIds.length > 0
        ? opts.personIds
        : famMembers.map((m) => m.id);

    setLoggingVisitId(null);
    setLogFamilyId(fam?.id);
    setLogFamilyName(fam?.name);
    setLogDateISO(todayISO);
    setLogAgendaRef('');
    setLogLocation(
      fam?.address ||
        initialIds.map((id) => peopleById.get(id)?.address).find(Boolean) ||
        ''
    );
    setLogPresentPersonIds(initialIds);
    setLogGeneralNotes('');
    setLogMemberNotesMap({});
    setLogError(null);
    setLogModalOpen(true);
  };

  const toggleLogPresentPerson = (personId: string) => {
    setLogPresentPersonIds((prev) =>
      prev.includes(personId)
        ? prev.filter((id) => id !== personId)
        : [...prev, personId]
    );
  };

  const handleSavePostVisit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!logDateISO) {
      setLogError('Informe a data em que a visita foi realizada.');
      return;
    }
    if (logPresentPersonIds.length === 0) {
      setLogError('Selecione pelo menos uma pessoa presente na visita.');
      return;
    }

    const memberNotes: PastoreioMemberNote[] = logPresentPersonIds.map(
      (pid) => ({
        personId: pid,
        personName: peopleById.get(pid)?.fullName ?? 'Pessoa',
        note: (logMemberNotesMap[pid] ?? '').trim(),
      })
    );

    if (loggingVisitId) {
      completePastoreioVisit(loggingVisitId, {
        completedAt: logDateISO,
        personIds: logPresentPersonIds,
        generalNotes: logGeneralNotes.trim(),
        memberNotes,
      });
    } else {
      addPastoreioVisit({
        status: 'completed',
        scheduledDateISO: logDateISO,
        completedAt: logDateISO,
        familyId: logFamilyId,
        familyName: logFamilyName,
        personIds: logPresentPersonIds,
        location: logLocation.trim() || undefined,
        agendaNotes: logAgendaRef.trim() || undefined,
        generalNotes: logGeneralNotes.trim(),
        memberNotes,
      });
    }

    setLogModalOpen(false);
  };

  // ---------------- MODAIS DE PERFIL INDIVIDUAL E HISTÓRICO DA FAMÍLIA ----------------
  const [profilePersonId, setProfilePersonId] = useState<string | null>(null);
  const [familyHistoryId, setFamilyHistoryId] = useState<string | null>(null);
  const [personQuickFamDraft, setPersonQuickFamDraft] = useState<string>('');
  const [addMemberSelectId, setAddMemberSelectId] = useState<string>('');

  const profilePerson = profilePersonId
    ? peopleById.get(profilePersonId) ?? null
    : null;
  const profilePersonVisits = useMemo(() => {
    if (!profilePersonId) return [];
    return pastoreioVisits
      .filter((v) => v.personIds.includes(profilePersonId))
      .sort((a, b) =>
        (b.completedAt || b.scheduledDateISO).localeCompare(
          a.completedAt || a.scheduledDateISO
        )
      );
  }, [profilePersonId, pastoreioVisits]);

  const activeHistoryFamily = familyHistoryId
    ? familiesById.get(familyHistoryId) ?? null
    : null;
  const activeFamilyMembers = useMemo(
    () => (familyHistoryId ? membersByFamilyId.get(familyHistoryId) ?? [] : []),
    [familyHistoryId, membersByFamilyId]
  );
  const activeFamilyVisits = useMemo(() => {
    if (!familyHistoryId) return [];
    const memberSet = new Set(activeFamilyMembers.map((m) => m.id));
    return pastoreioVisits
      .filter(
        (v) =>
          v.familyId === familyHistoryId ||
          v.personIds.some((pid) => memberSet.has(pid))
      )
      .sort((a, b) =>
        (b.completedAt || b.scheduledDateISO).localeCompare(
          a.completedAt || a.scheduledDateISO
        )
      );
  }, [familyHistoryId, activeFamilyMembers, pastoreioVisits]);

  // ---------------- CALENDÁRIO E AGENDA DE VISITAS ----------------
  const [calendarMonth, setCalendarMonth] = useState<{
    year: number;
    month: number;
  }>(() => {
    const dt = parseLocalISODate(todayISO) ?? new Date();
    return { year: dt.getFullYear(), month: dt.getMonth() };
  });
  const [selectedAgendaDateISO, setSelectedAgendaDateISO] = useState<
    string | null
  >(null);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(calendarMonth.year, calendarMonth.month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(
      calendarMonth.year,
      calendarMonth.month + 1,
      0
    ).getDate();

    const cells: {
      dateISO: string | null;
      dayNum: number | null;
      hasScheduled: boolean;
      hasPendingToday: boolean;
      hasCompleted: boolean;
    }[] = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({
        dateISO: null,
        dayNum: null,
        hasScheduled: false,
        hasPendingToday: false,
        hasCompleted: false,
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${calendarMonth.year}-${String(calendarMonth.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayVisits = pastoreioVisits.filter(
        (v) => (v.completedAt || v.scheduledDateISO) === iso || v.scheduledDateISO === iso
      );
      const hasScheduled = dayVisits.some(
        (v) => v.status === 'scheduled' && v.scheduledDateISO === iso
      );
      const hasPendingToday = iso === todayISO && hasScheduled;
      const hasCompleted = dayVisits.some(
        (v) =>
          v.status === 'completed' &&
          (v.completedAt || v.scheduledDateISO) === iso
      );
      cells.push({
        dateISO: iso,
        dayNum: day,
        hasScheduled,
        hasPendingToday,
        hasCompleted,
      });
    }

    return cells;
  }, [calendarMonth, pastoreioVisits, todayISO]);

  const calendarMonthLabel = useMemo(() => {
    const dt = new Date(calendarMonth.year, calendarMonth.month, 1);
    const label = dt.toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    });
    return label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1);
  }, [calendarMonth]);

  const agendaFilteredVisits = useMemo(() => {
    if (!selectedAgendaDateISO) return pastoreioVisits;
    return pastoreioVisits.filter(
      (v) =>
        v.scheduledDateISO === selectedAgendaDateISO ||
        v.completedAt === selectedAgendaDateISO
    );
  }, [pastoreioVisits, selectedAgendaDateISO]);

  const todayScheduledVisits = useMemo(
    () =>
      agendaFilteredVisits
        .filter((v) => v.status === 'scheduled' && v.scheduledDateISO === todayISO)
        .sort((a, b) =>
          (a.scheduledTime || '').localeCompare(b.scheduledTime || '')
        ),
    [agendaFilteredVisits, todayISO]
  );

  const upcomingScheduledVisits = useMemo(
    () =>
      agendaFilteredVisits
        .filter((v) => v.status === 'scheduled' && v.scheduledDateISO !== todayISO)
        .sort((a, b) =>
          `${a.scheduledDateISO} ${a.scheduledTime || ''}`.localeCompare(
            `${b.scheduledDateISO} ${b.scheduledTime || ''}`
          )
        ),
    [agendaFilteredVisits, todayISO]
  );

  const completedVisits = useMemo(
    () =>
      agendaFilteredVisits
        .filter((v) => v.status === 'completed')
        .sort((a, b) =>
          (b.completedAt || b.scheduledDateISO).localeCompare(
            a.completedAt || a.scheduledDateISO
          )
        ),
    [agendaFilteredVisits]
  );

  const formatVisitTitle = (v: PastoreioVisit): string => {
    if (v.familyName) return v.familyName;
    const names = v.personIds
      .map((id) => peopleById.get(id)?.fullName)
      .filter((n): n is string => Boolean(n));
    if (names.length > 0) return names.join(', ');
    if (v.memberNotes.length > 0) {
      return v.memberNotes.map((m) => m.personName).join(', ');
    }
    return 'Visita Pastoral';
  };

  const formatVisitParticipantsList = (v: PastoreioVisit): string => {
    const names = v.personIds
      .map((id) => peopleById.get(id)?.fullName)
      .filter((n): n is string => Boolean(n));
    if (names.length > 0) return names.join(', ');
    if (v.memberNotes.length > 0) {
      return v.memberNotes.map((m) => m.personName).join(', ');
    }
    return '';
  };

  // ---------------- RENDERIZAÇÃO DE COMPONENTES AUXILIARES ----------------
  const renderPersonRow = (person: PastoreioPerson, showFamilyBadge = false) => {
    const stats = visitStatsByPersonId.get(person.id);
    const fam = person.familyId ? familiesById.get(person.familyId) : undefined;
    const waDigits = person.phone ? sanitizePhoneForWhatsApp(person.phone) : '';

    return (
      <div
        key={person.id}
        className="py-3.5 first:pt-2.5 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <button
              type="button"
              onClick={() => {
                setProfilePersonId(person.id);
                setPersonQuickFamDraft(person.familyId ?? '');
              }}
              className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6] hover:text-[#2756CA] dark:hover:text-[#7AA2FF] text-left transition-colors break-words"
            >
              {person.fullName}
            </button>
            {showFamilyBadge && fam && (
              <>
                <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                  ·
                </span>
                <span className="text-xs font-semibold text-[#2756CA] dark:text-[#7AA2FF]">
                  {fam.name}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70">
            {person.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 shrink-0" />
                {waDigits ? (
                  <a
                    href={`https://wa.me/${waDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[#2756CA] dark:hover:text-[#7AA2FF] underline-offset-2 hover:underline"
                  >
                    {formatBrazilianPhoneDisplay(person.phone)}
                  </a>
                ) : (
                  <span>{formatBrazilianPhoneDisplay(person.phone)}</span>
                )}
              </span>
            )}
            {person.phone && person.address && (
              <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">·</span>
            )}
            {person.address && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{person.address}</span>
              </span>
            )}
          </div>

          {(stats?.nextVisit || stats?.lastCompleted || person.notes) && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60">
              {stats?.nextVisit && (
                <span className="inline-flex items-center gap-1.5 font-medium text-[#2756CA] dark:text-[#7AA2FF]">
                  {stats.nextVisit.scheduledDateISO === todayISO && (
                    <span
                      className="w-2 h-2 rounded-full bg-rose-500 shrink-0"
                      aria-label="Visita pendente hoje"
                    />
                  )}
                  <span>
                    Agendada: {formatDateBR(stats.nextVisit.scheduledDateISO)}
                    {stats.nextVisit.scheduledTime
                      ? ` às ${stats.nextVisit.scheduledTime}`
                      : ''}
                  </span>
                </span>
              )}
              {stats?.nextVisit && stats?.lastCompleted && (
                <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                  ·
                </span>
              )}
              {stats?.lastCompleted && (
                <span className="tabular-nums">
                  Última visita:{' '}
                  {formatDateBR(
                    stats.lastCompleted.completedAt ||
                      stats.lastCompleted.scheduledDateISO
                  )}
                </span>
              )}
              {person.notes && (
                <>
                  {(stats?.nextVisit || stats?.lastCompleted) && (
                    <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                      ·
                    </span>
                  )}
                  <span className="truncate max-w-md">{person.notes}</span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end lg:self-center">
          <button
            type="button"
            onClick={() => {
              setProfilePersonId(person.id);
              setPersonQuickFamDraft(person.familyId ?? '');
            }}
            className="min-h-[38px] px-3 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <History className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
            <span>Perfil</span>
          </button>

          <button
            type="button"
            onClick={() => openScheduleVisitModal({ personIds: [person.id] })}
            className="min-h-[38px] px-3 rounded-lg bg-[#2756CA]/10 hover:bg-[#2756CA]/18 dark:bg-[#2756CA]/25 dark:hover:bg-[#2756CA]/35 text-[#2756CA] dark:text-[#7AA2FF] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>Agendar</span>
          </button>

          <button
            type="button"
            onClick={() => openPostVisitModal({ personIds: [person.id] })}
            className="min-h-[38px] px-3 rounded-lg bg-[#244437]/12 hover:bg-[#244437]/20 dark:bg-[#244437]/35 dark:hover:bg-[#244437]/50 text-[#244437] dark:text-[#5EC498] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Registrar</span>
          </button>

          {person.familyId ? (
            <button
              type="button"
              onClick={() => setPersonFamily(person.id, undefined)}
              title="Desvincular desta família"
              className="min-h-[38px] px-2.5 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C]/75 dark:text-[#F4F4F6]/75 text-xs font-medium inline-flex items-center gap-1"
            >
              <Unlink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Desvincular</span>
            </button>
          ) : (
            pastoreioFamilies.length > 0 && (
              <select
                aria-label={`Vincular ${person.fullName} a uma família`}
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    setPersonFamily(person.id, e.target.value);
                  }
                }}
                className="min-h-[38px] px-2.5 rounded-lg bg-[#F4F4F6] dark:bg-[#23222A] border border-[#18171C]/10 dark:border-white/10 text-xs text-[#18171C] dark:text-[#F4F4F6]"
              >
                <option value="">Vincular família...</option>
                {pastoreioFamilies.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )
          )}

          <button
            type="button"
            onClick={() => openEditPersonModal(person)}
            aria-label={`Editar ${person.fullName}`}
            className="min-h-[38px] min-w-[38px] rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] inline-flex items-center justify-center"
          >
            <Pencil className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
          </button>

          <button
            type="button"
            onClick={() =>
              setPendingConfirm({
                title: 'Excluir cadastro',
                description: `Tem certeza que deseja excluir "${person.fullName}"?`,
                onConfirm: () => {
                  deletePastoreioPerson(person.id);
                  setPendingConfirm(null);
                },
              })
            }
            aria-label={`Excluir ${person.fullName}`}
            className="min-h-[38px] min-w-[38px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 min-w-0">
      {/* SUB-ABA 1: PESSOAS E FAMÍLIAS */}
      {pastoreioSubTab === 'pessoas' ? (
        <div className="space-y-5 min-w-0">
          {/* Painel de Ações, Busca e Filtros */}
          <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                  <span>Pessoas e Famílias</span>
                </h2>
                <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
                  Cadastre irmãos e organize-os em pacotes familiares para agendar e registrar visitas em conjunto.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openNewPersonModal()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>Novo Cadastro</span>
                </button>
              </div>
            </div>

            {/* Busca e Filtros */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1 border-t border-[#18171C]/10 dark:border-white/[0.07]">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#18171C]/45 dark:text-[#F4F4F6]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nome, família, telefone ou bairro..."
                  aria-label="Buscar pessoas ou famílias"
                  className="w-full min-h-[42px] pl-10 pr-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setPersonFilter('all')}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      personFilter === 'all'
                        ? 'bg-[#2756CA] text-white'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    Todos ({pastoreioPeople.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPersonFilter('scheduled')}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      personFilter === 'scheduled'
                        ? 'bg-[#2756CA] text-white'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    Com visita agendada
                  </button>
                  <button
                    type="button"
                    onClick={() => setPersonFilter('no_recent')}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      personFilter === 'no_recent'
                        ? 'bg-[#765528] text-white'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    Sem visita recente
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setViewMode('families')}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      viewMode === 'families'
                        ? 'bg-[#18171C] dark:bg-white text-white dark:text-[#18171C]'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70'
                    }`}
                  >
                    Por Famílias
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('individual')}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      viewMode === 'individual'
                        ? 'bg-[#18171C] dark:bg-white text-white dark:text-[#18171C]'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70'
                    }`}
                  >
                    Lista Individual
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Lista Principal */}
          {pastoreioPeople.length === 0 && pastoreioFamilies.length === 0 ? (
            <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-8 text-center space-y-3">
              <Users className="w-10 h-10 text-[#18171C]/25 dark:text-[#F4F4F6]/25 mx-auto" />
              <div className="space-y-1">
                <h3 className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
                  Nenhuma pessoa ou família cadastrada ainda
                </h3>
                <p className="text-xs sm:text-sm text-[#18171C]/60 dark:text-[#F4F4F6]/60 max-w-md mx-auto">
                  Comece cadastrando as pessoas e agrupando-as por família para acompanhar cada visita pastoral com praticidade.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openNewPersonModal()}
                  className="min-h-[42px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Fazer Primeiro Cadastro</span>
                </button>
              </div>
            </section>
          ) : viewMode === 'individual' ? (
            <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5">
              {allFilteredPeople.length === 0 ? (
                <p className="text-sm text-center py-6 text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                  Nenhuma pessoa encontrada com os filtros atuais.
                </p>
              ) : (
                <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                  {allFilteredPeople.map((person) =>
                    renderPersonRow(person, true)
                  )}
                </div>
              )}
            </section>
          ) : (
            <div className="space-y-4">
              {/* Famílias Agrupadas */}
              {filteredFamilies.map((fam) => {
                const allMembers = membersByFamilyId.get(fam.id) ?? [];
                const visibleMembers = normalizedQuery
                  ? allMembers.filter(
                      (m) =>
                        fam.name.toLowerCase().includes(normalizedQuery) ||
                        matchesPersonFilterAndSearch(m, fam.name)
                    )
                  : allMembers.filter((m) =>
                      matchesPersonFilterAndSearch(m, fam.name)
                    );
                const isExpanded = expandedFamilies[fam.id] ?? true;

                const familyScheduled = pastoreioVisits
                  .filter(
                    (v) =>
                      v.status === 'scheduled' &&
                      (v.familyId === fam.id ||
                        v.personIds.some((pid) =>
                          allMembers.some((m) => m.id === pid)
                        ))
                  )
                  .sort((a, b) =>
                    a.scheduledDateISO.localeCompare(b.scheduledDateISO)
                  )[0];

                const hasPendingToday =
                  familyScheduled?.scheduledDateISO === todayISO;

                return (
                  <section
                    key={fam.id}
                    className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none overflow-hidden"
                  >
                    <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => toggleFamilyExpanded(fam.id)}
                        className="min-w-0 flex-1 text-left flex items-start gap-3 group"
                      >
                        <span className="mt-0.5 w-9 h-9 rounded-xl bg-[#2756CA]/10 dark:bg-[#2756CA]/20 text-[#2756CA] dark:text-[#7AA2FF] flex items-center justify-center shrink-0">
                          {isExpanded ? (
                            <ChevronUp className="w-5 h-5" />
                          ) : (
                            <ChevronDown className="w-5 h-5" />
                          )}
                        </span>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-base sm:text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] group-hover:text-[#2756CA] dark:group-hover:text-[#7AA2FF] transition-colors">
                              {fam.name}
                            </h3>
                            {hasPendingToday && (
                              <span
                                className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0"
                                title="Visita agendada para hoje"
                              />
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                            <span className="tabular-nums font-medium">
                              {allMembers.length}{' '}
                              {allMembers.length === 1 ? 'pessoa' : 'pessoas'}
                            </span>
                            {fam.address && (
                              <>
                                <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                                  ·
                                </span>
                                <span>{fam.address}</span>
                              </>
                            )}
                            {familyScheduled && (
                              <>
                                <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                                  ·
                                </span>
                                <span className="font-medium text-[#2756CA] dark:text-[#7AA2FF]">
                                  Próxima visita:{' '}
                                  {formatDateBR(familyScheduled.scheduledDateISO)}
                                  {familyScheduled.scheduledTime
                                    ? ` às ${familyScheduled.scheduledTime}`
                                    : ''}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openNewPersonModal(fam.id)}
                          className="min-h-[38px] px-3 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                          <span>Membro</span>
                        </button>

                        <button
                          type="button"
                          disabled={allMembers.length === 0}
                          onClick={() =>
                            openScheduleVisitModal({ familyId: fam.id })
                          }
                          className="min-h-[38px] px-3 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>Agendar Família</span>
                        </button>

                        <button
                          type="button"
                          disabled={allMembers.length === 0}
                          onClick={() =>
                            openPostVisitModal({ familyId: fam.id })
                          }
                          className="min-h-[38px] px-3 rounded-lg bg-[#244437] hover:bg-[#1D372C] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Registrar Visita</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setFamilyHistoryId(fam.id);
                            setAddMemberSelectId('');
                          }}
                          className="min-h-[38px] px-3 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <History className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                          <span>Histórico</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditFamilyModal(fam)}
                          aria-label={`Editar ${fam.name}`}
                          className="min-h-[38px] min-w-[38px] rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] inline-flex items-center justify-center"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              title: 'Excluir família',
                              description: `Tem certeza que deseja excluir o grupo familiar "${fam.name}"?`,
                              onConfirm: () => {
                                deletePastoreioFamily(fam.id);
                                setPendingConfirm(null);
                              },
                            })
                          }
                          aria-label={`Excluir ${fam.name}`}
                          className="min-h-[38px] min-w-[38px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-[#18171C]/10 dark:border-white/[0.07]">
                        {visibleMembers.length === 0 ? (
                          <p className="text-xs text-[#18171C]/55 dark:text-[#F4F4F6]/55 py-3">
                            {allMembers.length === 0
                              ? 'Nenhum membro vinculado a esta família ainda. Use "+ Membro" para adicionar.'
                              : 'Nenhum membro desta família corresponde ao filtro.'}
                          </p>
                        ) : (
                          <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                            {visibleMembers.map((member) =>
                              renderPersonRow(member, false)
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                );
              })}

              {/* Cadastros Individuais sem Família */}
              {ungroupedPeople.length > 0 && (
                <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#18171C]/10 dark:border-white/[0.07]">
                    <h3 className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
                      <User className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF]" />
                      <span>Cadastros Individuais</span>
                    </h3>
                    <span className="text-xs text-[#18171C]/55 dark:text-[#F4F4F6]/55 tabular-nums">
                      {ungroupedPeople.length}{' '}
                      {ungroupedPeople.length === 1 ? 'pessoa' : 'pessoas'}
                    </span>
                  </div>
                  <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                    {ungroupedPeople.map((person) =>
                      renderPersonRow(person, false)
                    )}
                  </div>
                </section>
              )}

              {filteredFamilies.length === 0 && ungroupedPeople.length === 0 && (
                <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-6 text-center">
                  <p className="text-sm text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                    Nenhum resultado encontrado para os filtros selecionados.
                  </p>
                </section>
              )}
            </div>
          )}
        </div>
      ) : (
        /* SUB-ABA 2: AGENDA DE VISITAS */
        <div className="space-y-5 min-w-0">
          {/* Cabeçalho da Agenda + Botão Agendar */}
          <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                <span>Agenda e Programação de Visitas</span>
                {pendingTodayVisits.length > 0 && (
                  <span
                    className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0"
                    title="Visitas pendentes para hoje"
                  />
                )}
              </h2>
              <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
                Programe visitas por família ou pessoa, acompanhe o calendário e registre as anotações pós-visita.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                openScheduleVisitModal({
                  dateISO: selectedAgendaDateISO || todayISO,
                })
              }
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-4 h-4 shrink-0" />
              <span>Agendar Visita</span>
            </button>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Calendário Mensal Interativo */}
            <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
                  {calendarMonthLabel}
                </h3>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Mês anterior"
                    onClick={() =>
                      setCalendarMonth((prev) =>
                        prev.month === 0
                          ? { year: prev.year - 1, month: 11 }
                          : { year: prev.year, month: prev.month - 1 }
                      )
                    }
                    className="min-h-[38px] min-w-[38px] rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] inline-flex items-center justify-center"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Próximo mês"
                    onClick={() =>
                      setCalendarMonth((prev) =>
                        prev.month === 11
                          ? { year: prev.year + 1, month: 0 }
                          : { year: prev.year, month: prev.month + 1 }
                      )
                    }
                    className="min-h-[38px] min-w-[38px] rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] inline-flex items-center justify-center"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAY_HEADERS.map((wd) => (
                  <span
                    key={wd}
                    className="text-[11px] font-semibold text-[#18171C]/50 dark:text-[#F4F4F6]/50 py-1"
                  >
                    {wd}
                  </span>
                ))}

                {calendarDays.map((cell, idx) => {
                  if (!cell.dateISO || !cell.dayNum) {
                    return <div key={`empty-${idx}`} className="h-10" />;
                  }

                  const isSelected = selectedAgendaDateISO === cell.dateISO;
                  const isToday = cell.dateISO === todayISO;

                  return (
                    <button
                      key={cell.dateISO}
                      type="button"
                      onClick={() =>
                        setSelectedAgendaDateISO((prev) =>
                          prev === cell.dateISO ? null : cell.dateISO
                        )
                      }
                      className={`h-10 rounded-xl flex flex-col items-center justify-center relative text-xs font-display tabular-nums transition-colors ${
                        isSelected
                          ? 'bg-[#2756CA] text-white font-bold'
                          : isToday
                            ? 'bg-[#2756CA]/12 dark:bg-[#2756CA]/25 text-[#2756CA] dark:text-[#7AA2FF] font-bold'
                            : 'text-[#18171C] dark:text-[#F4F4F6] hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <span>{cell.dayNum}</span>
                      {(cell.hasScheduled || cell.hasCompleted) && (
                        <span className="flex items-center gap-0.5 mt-0.5">
                          {cell.hasScheduled && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                cell.hasPendingToday
                                  ? 'bg-rose-500'
                                  : isSelected
                                    ? 'bg-white'
                                    : 'bg-[#2756CA] dark:bg-[#7AA2FF]'
                              }`}
                            />
                          )}
                          {cell.hasCompleted && !cell.hasScheduled && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isSelected
                                  ? 'bg-white/80'
                                  : 'bg-[#244437] dark:bg-[#5EC498]'
                              }`}
                            />
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedAgendaDateISO && (
                <div className="pt-2 border-t border-[#18171C]/10 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#18171C]/75 dark:text-[#F4F4F6]/75">
                    Filtrando: <strong>{formatDateBR(selectedAgendaDateISO)}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        openScheduleVisitModal({
                          dateISO: selectedAgendaDateISO,
                        })
                      }
                      className="text-[#2756CA] dark:text-[#7AA2FF] font-semibold hover:underline"
                    >
                      + Agendar neste dia
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAgendaDateISO(null)}
                      className="text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:underline"
                    >
                      Ver todas
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Lista Cronológica de Visitas */}
            <div className="lg:col-span-7 space-y-4">
              {/* Visitas de Hoje */}
              {todayScheduledVisits.length > 0 && (
                <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                    <span>Visitas de Hoje</span>
                  </h3>
                  <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                    {todayScheduledVisits.map((v) => (
                      <div
                        key={v.id}
                        className="py-3.5 first:pt-1 last:pb-1 space-y-2.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70">
                              <span className="font-display font-semibold tabular-nums text-[#2756CA] dark:text-[#7AA2FF]">
                                {formatDateWithWeekdayBR(v.scheduledDateISO)}
                                {v.scheduledTime ? ` · ${v.scheduledTime}` : ''}
                              </span>
                              {v.location && (
                                <>
                                  <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                                    ·
                                  </span>
                                  <span>{v.location}</span>
                                </>
                              )}
                            </div>
                            <p className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
                              {formatVisitTitle(v)}
                            </p>
                            {v.familyName && (
                              <p className="text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70">
                                Participantes: {formatVisitParticipantsList(v)}
                              </p>
                            )}
                            {v.agendaNotes && (
                              <p className="text-xs sm:text-sm text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                                <strong>Pauta:</strong> {v.agendaNotes}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openPostVisitModal({ visit: v })}
                              className="min-h-[38px] px-3 rounded-lg bg-[#244437] hover:bg-[#1D372C] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              <span>Concluir e Registrar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openScheduleVisitModal({ existingVisit: v })
                              }
                              aria-label="Editar agendamento"
                              className="min-h-[38px] min-w-[38px] rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] inline-flex items-center justify-center"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  title: 'Excluir visita',
                                  description: `Tem certeza que deseja excluir a visita de "${formatVisitTitle(v)}"?`,
                                  onConfirm: () => {
                                    deletePastoreioVisit(v.id);
                                    setPendingConfirm(null);
                                  },
                                })
                              }
                              aria-label="Excluir visita"
                              className="min-h-[38px] min-w-[38px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Próximas Visitas */}
              <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                  <span>Próximas Visitas</span>
                </h3>
                {upcomingScheduledVisits.length === 0 ? (
                  <p className="text-xs sm:text-sm text-[#18171C]/60 dark:text-[#F4F4F6]/60 py-2">
                    Nenhuma visita futura programada{selectedAgendaDateISO ? ' para esta data' : ''}.
                  </p>
                ) : (
                  <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                    {upcomingScheduledVisits.map((v) => (
                      <div
                        key={v.id}
                        className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70">
                            <span className="font-display font-semibold tabular-nums text-[#2756CA] dark:text-[#7AA2FF]">
                              {formatDateWithWeekdayBR(v.scheduledDateISO)}
                              {v.scheduledTime ? ` · ${v.scheduledTime}` : ''}
                            </span>
                            {v.location && (
                              <>
                                <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                                  ·
                                </span>
                                <span>{v.location}</span>
                              </>
                            )}
                          </div>
                          <p className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
                            {formatVisitTitle(v)}
                          </p>
                          {v.familyName && (
                            <p className="text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70">
                              Participantes: {formatVisitParticipantsList(v)}
                            </p>
                          )}
                          {v.agendaNotes && (
                            <p className="text-xs sm:text-sm text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                              <strong>Pauta:</strong> {v.agendaNotes}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openPostVisitModal({ visit: v })}
                            className="min-h-[38px] px-3 rounded-lg bg-[#244437]/12 hover:bg-[#244437]/20 dark:bg-[#244437]/35 dark:hover:bg-[#244437]/50 text-[#244437] dark:text-[#5EC498] text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>Concluir</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openScheduleVisitModal({ existingVisit: v })
                            }
                            aria-label="Editar visita"
                            className="min-h-[38px] min-w-[38px] rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] inline-flex items-center justify-center"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingConfirm({
                                title: 'Excluir visita',
                                description: `Tem certeza que deseja excluir a visita agendada para "${formatVisitTitle(v)}"?`,
                                onConfirm: () => {
                                  deletePastoreioVisit(v.id);
                                  setPendingConfirm(null);
                                },
                              })
                            }
                            aria-label="Excluir visita"
                            className="min-h-[38px] min-w-[38px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Visitas Concluídas */}
              <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#244437] dark:text-[#5EC498] shrink-0" />
                  <span>Visitas Concluídas</span>
                </h3>
                {completedVisits.length === 0 ? (
                  <p className="text-xs sm:text-sm text-[#18171C]/60 dark:text-[#F4F4F6]/60 py-2">
                    Nenhuma visita registrada como concluída ainda.
                  </p>
                ) : (
                  <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                    {completedVisits.map((v) => (
                      <div
                        key={v.id}
                        className="py-3.5 first:pt-1 last:pb-1 space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                              <span className="font-display font-semibold tabular-nums text-[#244437] dark:text-[#5EC498]">
                                Realizada em{' '}
                                {formatDateBR(v.completedAt || v.scheduledDateISO)}
                              </span>
                              {v.location && (
                                <>
                                  <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                                    ·
                                  </span>
                                  <span>{v.location}</span>
                                </>
                              )}
                            </div>
                            <p className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
                              {formatVisitTitle(v)}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openPostVisitModal({ visit: v })}
                              className="min-h-[34px] px-2.5 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                              <span>Editar Registro</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  title: 'Excluir registro de visita',
                                  description: `Tem certeza que deseja excluir o registro concluído de "${formatVisitTitle(v)}"?`,
                                  onConfirm: () => {
                                    deletePastoreioVisit(v.id);
                                    setPendingConfirm(null);
                                  },
                                })
                              }
                              aria-label="Excluir registro"
                              className="min-h-[34px] min-w-[34px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {v.agendaNotes && (
                          <p className="text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70">
                            <strong>Pauta prévia:</strong> {v.agendaNotes}
                          </p>
                        )}
                        {v.generalNotes && (
                          <p className="text-xs sm:text-sm text-[#18171C]/85 dark:text-[#F4F4F6]/85">
                            <strong>Anotações gerais:</strong> {v.generalNotes}
                          </p>
                        )}

                        {v.memberNotes.some((m) => m.note.trim()) && (
                          <div className="pt-1 space-y-1">
                            {v.memberNotes
                              .filter((m) => m.note.trim())
                              .map((mn) => (
                                <p
                                  key={mn.personId}
                                  className="text-xs text-[#18171C]/85 dark:text-[#F4F4F6]/85 px-2.5 py-1.5 rounded-lg bg-[#F4F4F6] dark:bg-[#111015]"
                                >
                                  <strong>{mn.personName}:</strong> {mn.note}
                                </p>
                              ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MODAL 1: NOVO / EDITAR CADASTRO DE PESSOA ---------------- */}
      {personModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
                {editingPersonId ? 'Editar Cadastro' : 'Novo Cadastro'}
              </h3>
              <button
                type="button"
                onClick={() => setPersonModalOpen(false)}
                aria-label="Fechar"
                className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePerson} className="space-y-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="p-fullname"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Nome Completo *
                </label>
                <input
                  id="p-fullname"
                  type="text"
                  required
                  value={personFullName}
                  onChange={(e) => setPersonFullName(e.target.value)}
                  placeholder="Ex: Kleber Jayme"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="p-family"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Grupo/ Família
                </label>
                <select
                  id="p-family"
                  value={personGroupMode}
                  onChange={(e) => {
                    const nextMode = e.target.value as 'individual' | 'family';
                    setPersonGroupMode(nextMode);
                    setPersonFormError(null);
                    if (nextMode === 'individual') {
                      setSelectedFamilyId('');
                      setNewInlineFamilyName('');
                    }
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                >
                  <option value="individual">Cadastro Individual</option>
                  <option value="family">Nome da Família</option>
                </select>

                {personGroupMode === 'family' && (
                  <div className="rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/12 dark:border-white/10 p-3 space-y-2.5">
                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold text-[#18171C]/75 dark:text-[#F4F4F6]/75">
                        Nomes da Família já cadastrados
                      </span>
                      {pastoreioFamilies.length === 0 ? (
                        <p className="text-xs text-[#18171C]/55 dark:text-[#F4F4F6]/55 py-1">
                          Nenhuma família cadastrada ainda.
                        </p>
                      ) : (
                        <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                          {pastoreioFamilies.map((f) => {
                            const isSelected = selectedFamilyId === f.id;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => {
                                  setSelectedFamilyId((prev) =>
                                    prev === f.id ? '' : f.id
                                  );
                                  setNewInlineFamilyName('');
                                  setPersonFormError(null);
                                }}
                                className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg border text-left text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors ${
                                  isSelected
                                    ? 'bg-[#2756CA] border-[#2756CA] text-white'
                                    : 'bg-white dark:bg-[#18171C] border-[#18171C]/10 dark:border-white/10 text-[#18171C] dark:text-[#F4F4F6] hover:bg-[#E7E9F0] dark:hover:bg-[#23222A]'
                                }`}
                              >
                                <span className="truncate">{f.name}</span>
                                {isSelected && (
                                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#18171C]/10 dark:border-white/[0.08]">
                      <label
                        htmlFor="p-new-family"
                        className="block text-xs font-medium text-[#18171C]/75 dark:text-[#F4F4F6]/75"
                      >
                        Ou escreva um novo nome da família
                      </label>
                      <input
                        id="p-new-family"
                        type="text"
                        value={newInlineFamilyName}
                        onChange={(e) => {
                          setNewInlineFamilyName(e.target.value);
                          if (e.target.value.trim()) {
                            setSelectedFamilyId('');
                          }
                          setPersonFormError(null);
                        }}
                        placeholder="Ex: Família Silva"
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="p-notes"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Observações Gerais
                </label>
                <textarea
                  id="p-notes"
                  rows={3}
                  value={personNotes}
                  onChange={(e) => setPersonNotes(e.target.value)}
                  placeholder="Informações importantes, horários preferidos, necessidades..."
                  className="w-full p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              {personFormError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {personFormError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPersonModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F4F4F6] dark:bg-[#23222A] text-[#18171C] dark:text-[#F4F4F6] text-xs sm:text-sm font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold"
                >
                  {editingPersonId ? 'Salvar Alterações' : 'Salvar Cadastro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- MODAL 2: CRIAR / EDITAR FAMÍLIA ---------------- */}
      {familyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
                {editingFamilyId ? 'Editar Família' : 'Nova Família'}
              </h3>
              <button
                type="button"
                onClick={() => setFamilyModalOpen(false)}
                aria-label="Fechar"
                className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFamily} className="space-y-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="f-name"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Nome da Família *
                </label>
                <input
                  id="f-name"
                  type="text"
                  required
                  value={familyNameInput}
                  onChange={(e) => setFamilyNameInput(e.target.value)}
                  placeholder="Ex: Família Jayme"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="f-address"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Endereço / Bairro
                </label>
                <input
                  id="f-address"
                  type="text"
                  value={familyAddressInput}
                  onChange={(e) => setFamilyAddressInput(e.target.value)}
                  placeholder="Ex: Jardim Canadá"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="f-notes"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Observações da Família
                </label>
                <textarea
                  id="f-notes"
                  rows={2}
                  value={familyNotesInput}
                  onChange={(e) => setFamilyNotesInput(e.target.value)}
                  placeholder="Observações gerais do núcleo familiar..."
                  className="w-full p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              {familyFormError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {familyFormError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFamilyModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F4F4F6] dark:bg-[#23222A] text-[#18171C] dark:text-[#F4F4F6] text-xs sm:text-sm font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold"
                >
                  {editingFamilyId ? 'Salvar Alterações' : 'Criar Família'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- MODAL 3: AGENDAR VISITA ---------------- */}
      {scheduleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
                {editingVisitId ? 'Editar Agendamento' : 'Agendar Visita'}
              </h3>
              <button
                type="button"
                onClick={() => setScheduleModalOpen(false)}
                aria-label="Fechar"
                className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveScheduledVisit} className="space-y-4">
              {/* Modo de Seleção: Família Inteira vs Pessoas Específicas */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                  Quem participará da visita?
                </span>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
                  <button
                    type="button"
                    disabled={pastoreioFamilies.length === 0}
                    onClick={() => {
                      setVisitTargetMode('family');
                      const first = pastoreioFamilies[0];
                      if (first) handleSelectVisitFamily(first.id);
                    }}
                    className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold disabled:opacity-40 transition-colors ${
                      visitTargetMode === 'family'
                        ? 'bg-[#2756CA] text-white'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70'
                    }`}
                  >
                    Família Inteira (Pacote)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVisitTargetMode('people');
                      setVisitFamilyId('');
                    }}
                    className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                      visitTargetMode === 'people'
                        ? 'bg-[#2756CA] text-white'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70'
                    }`}
                  >
                    Pessoas Específicas
                  </button>
                </div>

                {visitTargetMode === 'family' && pastoreioFamilies.length > 0 && (
                  <select
                    value={visitFamilyId}
                    onChange={(e) => handleSelectVisitFamily(e.target.value)}
                    aria-label="Selecionar família"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  >
                    <option value="">Escolher família...</option>
                    {pastoreioFamilies.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({(membersByFamilyId.get(f.id) ?? []).length}{' '}
                        membros)
                      </option>
                    ))}
                  </select>
                )}

                {pastoreioPeople.length === 0 ? (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    Cadastre pelo menos uma pessoa na aba &ldquo;Pessoas e Famílias&rdquo; antes de agendar.
                  </p>
                ) : (
                  <div className="max-h-40 overflow-y-auto rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] p-2.5 space-y-1.5">
                    {pastoreioPeople.map((p) => {
                      const checked = visitPersonIds.includes(p.id);
                      const famName = p.familyId
                        ? familiesById.get(p.familyId)?.name
                        : undefined;
                      return (
                        <label
                          key={p.id}
                          className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white dark:hover:bg-[#18171C] cursor-pointer text-xs sm:text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleVisitPersonId(p.id)}
                            className="w-4 h-4 accent-[#2756CA]"
                          />
                          <span className="font-medium text-[#18171C] dark:text-[#F4F4F6]">
                            {p.fullName}
                          </span>
                          {famName && (
                            <span className="text-xs text-[#18171C]/50 dark:text-[#F4F4F6]/50">
                              ({famName})
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="v-date"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Data *
                  </label>
                  <input
                    id="v-date"
                    type="date"
                    required
                    value={visitDateISO}
                    onChange={(e) => setVisitDateISO(e.target.value)}
                    className="w-[220px] min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm font-display tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="v-time"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Horário
                  </label>
                  <input
                    id="v-time"
                    type="time"
                    value={visitTime}
                    onChange={(e) => setVisitTime(e.target.value)}
                    className="w-[220px] min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm font-display tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="v-location"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Local / Endereço
                </label>
                <input
                  id="v-location"
                  type="text"
                  value={visitLocation}
                  onChange={(e) => setVisitLocation(e.target.value)}
                  placeholder="Ex: Residência da família, Salão do Reino ou videochamada"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="v-agenda"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Informações Prévias / Pauta da Visita
                </label>
                <textarea
                  id="v-agenda"
                  rows={3}
                  value={visitAgendaNotes}
                  onChange={(e) => setVisitAgendaNotes(e.target.value)}
                  placeholder="Motivo da visita, pedidos de oração, textos bíblicos ou assuntos a tratar..."
                  className="w-full p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              {visitFormError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {visitFormError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setScheduleModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F4F4F6] dark:bg-[#23222A] text-[#18171C] dark:text-[#F4F4F6] text-xs sm:text-sm font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold"
                >
                  {editingVisitId ? 'Salvar Alterações' : 'Salvar Agendamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- MODAL 4: REGISTRO PÓS-VISITA INDIVIDUALIZADO ---------------- */}
      {logModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
                  Registro de Visita Realizada
                </h3>
                {logFamilyName && (
                  <p className="text-xs font-semibold text-[#2756CA] dark:text-[#7AA2FF]">
                    {logFamilyName}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLogModalOpen(false)}
                aria-label="Fechar"
                className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePostVisit} className="space-y-4">
              {logAgendaRef && (
                <div className="p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] text-xs space-y-1">
                  <span className="font-semibold text-[#2756CA] dark:text-[#7AA2FF] block">
                    Pauta / Informações prévias combinadas:
                  </span>
                  <p className="text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                    {logAgendaRef}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="log-date"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Data da Visita *
                  </label>
                  <input
                    id="log-date"
                    type="date"
                    required
                    value={logDateISO}
                    onChange={(e) => setLogDateISO(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm font-display tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                {!loggingVisitId && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="log-loc"
                      className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                    >
                      Local
                    </label>
                    <input
                      id="log-loc"
                      type="text"
                      value={logLocation}
                      onChange={(e) => setLogLocation(e.target.value)}
                      placeholder="Ex: Residência da família"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                    />
                  </div>
                )}
              </div>

              {/* Pessoas presentes na visita */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                  Membros presentes nesta visita *
                </span>
                <div className="flex flex-wrap gap-2 p-2.5 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
                  {pastoreioPeople.map((p) => {
                    const checked = logPresentPersonIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#2756CA] border-[#2756CA] text-white'
                            : 'bg-white dark:bg-[#18171C] border-[#18171C]/10 dark:border-white/10 text-[#18171C] dark:text-[#F4F4F6]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleLogPresentPerson(p.id)}
                          className="sr-only"
                        />
                        <span>{p.fullName}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Anotações Gerais da Visita */}
              <div className="space-y-1.5">
                <label
                  htmlFor="log-general"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Anotações Gerais da Visita
                </label>
                <textarea
                  id="log-general"
                  rows={3}
                  value={logGeneralNotes}
                  onChange={(e) => setLogGeneralNotes(e.target.value)}
                  placeholder="Resumo geral da visita, textos considerados, ambiente e próximos passos..."
                  className="w-full p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              {/* Anotações Individualizadas por Membro Presente */}
              {logPresentPersonIds.length > 0 && (
                <div className="space-y-3 pt-1 border-t border-[#18171C]/10 dark:border-white/[0.07]">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-[#18171C]/70 dark:text-[#F4F4F6]/70">
                    Anotações Individuais por Pessoa Presente
                  </span>

                  <div className="space-y-3">
                    {logPresentPersonIds.map((pid) => {
                      const person = peopleById.get(pid);
                      if (!person) return null;
                      return (
                        <div key={pid} className="space-y-1.5">
                          <label
                            htmlFor={`member-note-${pid}`}
                            className="block text-xs font-semibold text-[#2756CA] dark:text-[#7AA2FF]"
                          >
                            Anotações sobre {person.fullName}
                          </label>
                          <textarea
                            id={`member-note-${pid}`}
                            rows={2}
                            value={logMemberNotesMap[pid] ?? ''}
                            onChange={(e) =>
                              setLogMemberNotesMap((prev) => ({
                                ...prev,
                                [pid]: e.target.value,
                              }))
                            }
                            placeholder={`Observações individuais, progresso ou necessidades de ${person.fullName}...`}
                            className="w-full p-2.5 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {logError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {logError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLogModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F4F4F6] dark:bg-[#23222A] text-[#18171C] dark:text-[#F4F4F6] text-xs sm:text-sm font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs sm:text-sm font-semibold"
                >
                  Salvar Registro da Visita
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- MODAL 5: PERFIL E HISTÓRICO DA PESSOA ---------------- */}
      {profilePerson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
                  {profilePerson.fullName}
                </h3>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70">
                  {profilePerson.phone && (
                    <span>{formatBrazilianPhoneDisplay(profilePerson.phone)}</span>
                  )}
                  {profilePerson.phone && profilePerson.address && <span>·</span>}
                  {profilePerson.address && <span>{profilePerson.address}</span>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfilePersonId(null)}
                aria-label="Fechar perfil"
                className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {profilePerson.notes && (
              <div className="p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] text-xs sm:text-sm text-[#18171C]/85 dark:text-[#F4F4F6]/85">
                <span className="font-semibold block text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 mb-0.5">
                  Observações gerais
                </span>
                {profilePerson.notes}
              </div>
            )}

            {/* Vínculo Familiar direto no Perfil */}
            <div className="p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#18171C]/75 dark:text-[#F4F4F6]/75 inline-flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                <span>Vínculo Familiar</span>
              </span>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Selecionar família no perfil"
                  value={personQuickFamDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPersonQuickFamDraft(val);
                    setPersonFamily(profilePerson.id, val || undefined);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                >
                  <option value="">Sem família (individual)</option>
                  {pastoreioFamilies.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Ações rápidas */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setProfilePersonId(null);
                  openScheduleVisitModal({ personIds: [profilePerson.id] });
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Agendar Visita</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfilePersonId(null);
                  openPostVisitModal({ personIds: [profilePerson.id] });
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Registrar Visita Agora</span>
              </button>
            </div>

            {/* Histórico de Visitas da Pessoa */}
            <div className="space-y-2.5 pt-2 border-t border-[#18171C]/10 dark:border-white/[0.07]">
              <h4 className="font-display text-sm font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF]" />
                <span>Histórico de Visitas</span>
              </h4>
              {profilePersonVisits.length === 0 ? (
                <p className="text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 py-2">
                  Nenhuma visita registrada ou agendada para esta pessoa.
                </p>
              ) : (
                <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                  {profilePersonVisits.map((v) => {
                    const personNote = v.memberNotes.find(
                      (m) => m.personId === profilePerson.id
                    )?.note;
                    return (
                      <div key={v.id} className="py-3 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display font-semibold tabular-nums text-[#2756CA] dark:text-[#7AA2FF]">
                            {v.status === 'completed'
                              ? `Realizada em ${formatDateBR(v.completedAt || v.scheduledDateISO)}`
                              : `Agendada para ${formatDateBR(v.scheduledDateISO)}${v.scheduledTime ? ` às ${v.scheduledTime}` : ''}`}
                          </span>
                          {v.familyName && (
                            <span className="text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                              {v.familyName}
                            </span>
                          )}
                        </div>
                        {v.agendaNotes && (
                          <p className="text-[#18171C]/75 dark:text-[#F4F4F6]/75">
                            <strong>Pauta:</strong> {v.agendaNotes}
                          </p>
                        )}
                        {v.generalNotes && (
                          <p className="text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                            <strong>Geral:</strong> {v.generalNotes}
                          </p>
                        )}
                        {personNote && (
                          <p className="text-xs sm:text-sm text-[#18171C] dark:text-[#F4F4F6] px-2.5 py-1.5 rounded-lg bg-[#2756CA]/10 dark:bg-[#2756CA]/15">
                            <strong>Sobre {profilePerson.fullName}:</strong>{' '}
                            {personNote}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MODAL 6: HISTÓRICO E MEMBROS DA FAMÍLIA ---------------- */}
      {activeHistoryFamily && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <h3 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
                  {activeHistoryFamily.name}
                </h3>
                {activeHistoryFamily.address && (
                  <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                    {activeHistoryFamily.address}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFamilyHistoryId(null)}
                aria-label="Fechar histórico da família"
                className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeHistoryFamily.notes && (
              <p className="p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] text-xs sm:text-sm text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                {activeHistoryFamily.notes}
              </p>
            )}

            {/* Gerenciar Membros Vinculados */}
            <div className="p-3.5 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                  Membros do Pacote Familiar ({activeFamilyMembers.length})
                </span>
                {pastoreioPeople.some(
                  (p) => p.familyId !== activeHistoryFamily.id
                ) && (
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Vincular pessoa existente a esta família"
                      value={addMemberSelectId}
                      onChange={(e) => {
                        if (e.target.value) {
                          setPersonFamily(e.target.value, activeHistoryFamily.id);
                          setAddMemberSelectId('');
                        }
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                    >
                      <option value="">+ Vincular pessoa cadastrada...</option>
                      {pastoreioPeople
                        .filter((p) => p.familyId !== activeHistoryFamily.id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>

              {activeFamilyMembers.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {activeFamilyMembers.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 text-xs font-medium text-[#18171C] dark:text-[#F4F4F6]"
                    >
                      <span>{m.fullName}</span>
                      <button
                        type="button"
                        onClick={() => setPersonFamily(m.id, undefined)}
                        aria-label={`Desvincular ${m.fullName}`}
                        className="text-[#18171C]/45 hover:text-rose-600 dark:text-[#F4F4F6]/45 dark:hover:text-rose-400"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Histórico de Visitas da Família */}
            <div className="space-y-2.5 pt-1 border-t border-[#18171C]/10 dark:border-white/[0.07]">
              <h4 className="font-display text-sm font-bold text-[#18171C] dark:text-[#F4F4F6]">
                Histórico Geral de Visitas da Família
              </h4>
              {activeFamilyVisits.length === 0 ? (
                <p className="text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 py-2">
                  Nenhuma visita registrada para esta família ainda.
                </p>
              ) : (
                <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                  {activeFamilyVisits.map((v) => (
                    <div key={v.id} className="py-3 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display font-semibold tabular-nums text-[#2756CA] dark:text-[#7AA2FF]">
                          {v.status === 'completed'
                            ? `Realizada em ${formatDateBR(v.completedAt || v.scheduledDateISO)}`
                            : `Agendada para ${formatDateBR(v.scheduledDateISO)}${v.scheduledTime ? ` às ${v.scheduledTime}` : ''}`}
                        </span>
                        <span className="text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                          {formatVisitParticipantsList(v)}
                        </span>
                      </div>
                      {v.agendaNotes && (
                        <p className="text-[#18171C]/75 dark:text-[#F4F4F6]/75">
                          <strong>Pauta:</strong> {v.agendaNotes}
                        </p>
                      )}
                      {v.generalNotes && (
                        <p className="text-[#18171C]/85 dark:text-[#F4F4F6]/85">
                          <strong>Anotações gerais:</strong> {v.generalNotes}
                        </p>
                      )}
                      {v.memberNotes
                        .filter((mn) => mn.note.trim())
                        .map((mn) => (
                          <p
                            key={mn.personId}
                            className="text-xs text-[#18171C]/85 dark:text-[#F4F4F6]/85 px-2.5 py-1.5 rounded-lg bg-[#F4F4F6] dark:bg-[#111015]"
                          >
                            <strong>{mn.personName}:</strong> {mn.note}
                          </p>
                        ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title}
        description={pendingConfirm?.description || ''}
        onConfirm={() => pendingConfirm?.onConfirm()}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
