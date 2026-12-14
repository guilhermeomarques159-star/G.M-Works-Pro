'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Copy,
  Check,
  Users,
  CalendarRange,
  Radio,
  ArrowDownLeft,
  ArrowUpRight,
  Image as ImageIcon,
  Music,
  Phone,
  Send,
  X,
  FileUp,
  Loader2,
  Home,
  Clock,
  FolderOpen,
  FileArchive,
  Download,
} from 'lucide-react';
import { useMeeting } from './MeetingProvider';
import {
  LocalSpeaker,
  SpeakerTalkTheme,
  TalkArrangement,
  TalkArrangementType,
} from '@/lib/types';
import { parseLocalISODate } from '@/lib/week-utils';
import { extractTextFromPdf } from '@/lib/pdf-extractor';
import { parseHourglassWeekendPdfText } from '@/lib/hourglass-weekend-parser';
import {
  convertFileListToPlaylists,
  findBestMatchingPlaylist,
  loadSavedPlaylistFolder,
  pickPlaylistDirectoryWithNativeApi,
  savePlaylistFolderFiles,
  searchSavedPlaylistFolderOnDemand,
  StoredPlaylistFile,
} from '@/lib/playlist-folder-store';

function formatBrazilianDateWithWeekday(dateISO: string): string {
  if (!dateISO) return '';
  const dt = parseLocalISODate(dateISO);
  if (!dt) return dateISO;
  const formatted = dt.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const weekday = dt.toLocaleDateString('pt-BR', { weekday: 'long' });
  const capitalizedWeekday =
    weekday.charAt(0).toLocaleUpperCase('pt-BR') + weekday.slice(1);
  return `${formatted} (${capitalizedWeekday})`;
}

function formatShortDateBR(dateISO: string): string {
  if (!dateISO) return '';
  const dt = parseLocalISODate(dateISO);
  if (!dt) return dateISO;
  return dt.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function createEmptyThemeRow(): SpeakerTalkTheme {
  return {
    id: `thm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    outlineNumber: '',
    title: '',
  };
}

function getDefaultWeekendISODate(baseMs?: number): string {
  const now = baseMs && baseMs > 0 ? new Date(baseMs) : new Date();
  const day = now.getDay();
  const daysUntilSunday = day === 0 ? 0 : 7 - day;
  const sunday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + daysUntilSunday
  );
  const y = sunday.getFullYear();
  const m = String(sunday.getMonth() + 1).padStart(2, '0');
  const d = String(sunday.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function SpeakersCoordinatorView() {
  const {
    speakersSubTab,
    setSpeakersSubTab,
    selectedArrangementForAV,
    setSelectedArrangementForAV,
    homeCongregation,
    localSpeakers,
    addLocalSpeaker,
    updateLocalSpeaker,
    deleteLocalSpeaker,
    talkArrangements,
    addTalkArrangement,
    updateTalkArrangement,
    deleteTalkArrangement,
    importWeekendCoordinatorData,
    nowMs,
  } = useMeeting();

  const [importingPdf, setImportingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
    detail?: string;
  } | null>(null);

  const handleImportWeekendPdf = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportingPdf(true);
    setPdfFeedback(null);
    try {
      const { text } = await extractTextFromPdf(file);
      const parsed = parseHourglassWeekendPdfText(text);

      if (parsed.arrangements.length === 0 && parsed.localSpeakers.length === 0) {
        setPdfFeedback({
          kind: 'error',
          message:
            'Nenhum discurso ou orador foi identificado neste PDF. Verifique se é o formulário "Reunião do fim de semana" do Hourglass.',
        });
        return;
      }

      importWeekendCoordinatorData({
        homeCongregation: parsed.homeCongregation,
        localSpeakers: parsed.localSpeakers,
        arrangements: parsed.arrangements,
      });

      const congInfo = parsed.homeCongregation
        ? ` (${parsed.homeCongregation})`
        : '';
      const skippedText =
        parsed.skippedEvents.length > 0
          ? ` Eventos ignorados: ${parsed.skippedEvents.join(', ')}.`
          : '';

      setPdfFeedback({
        kind: 'success',
        message: `Formulário importado${congInfo}: ${parsed.arrangements.length} discursos/arranjos e ${parsed.localSpeakers.length} oradores locais preenchidos.`,
        detail: `Presidente, Leitor de A Sentinela e Oração Final não foram copiados.${skippedText}`,
      });
    } catch {
      setPdfFeedback({
        kind: 'error',
        message: 'Não foi possível ler o arquivo PDF selecionado.',
      });
    } finally {
      setImportingPdf(false);
    }
  };

  // ---------------- PASTA .JWLPLAYLIST PARA ÁUDIO E VÍDEO ----------------
  const dirInputRef = useRef<HTMLInputElement | null>(null);
  const singlePlaylistInputRef = useRef<HTMLInputElement | null>(null);
  const [playlistFolderName, setPlaylistFolderName] = useState<string>('');
  const [playlistFiles, setPlaylistFiles] = useState<StoredPlaylistFile[]>([]);
  const [selectedPlaylistPath, setSelectedPlaylistPath] = useState<string | null>(
    null
  );
  const [selectingPlaylistFolder, setSelectingPlaylistFolder] = useState(false);
  const [searchingPlaylistFile, setSearchingPlaylistFile] = useState(false);
  const [playlistFolderFeedback, setPlaylistFolderFeedback] = useState<{
    kind: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [sharePlaylistFeedback, setSharePlaylistFeedback] = useState<
    string | null
  >(null);

  useEffect(() => {
    let active = true;
    loadSavedPlaylistFolder().then((saved) => {
      if (!active || !saved) return;
      setPlaylistFolderName(saved.folderName);
      setPlaylistFiles(saved.files);
    });
    return () => {
      active = false;
    };
  }, []);

  // ---------------- SEÇÃO 1: ORADORES LOCAIS ----------------
  const [speakerFormOpen, setSpeakerFormOpen] = useState(false);
  const [editingSpeakerId, setEditingSpeakerId] = useState<string | null>(null);
  const [speakerName, setSpeakerName] = useState('');
  const [speakerPhone, setSpeakerPhone] = useState('');
  const [speakerThemes, setSpeakerThemes] = useState<SpeakerTalkTheme[]>([
    createEmptyThemeRow(),
  ]);
  const [speakerError, setSpeakerError] = useState<string | null>(null);
  const [copiedSpeakersList, setCopiedSpeakersList] = useState(false);

  const openNewSpeakerForm = () => {
    setEditingSpeakerId(null);
    setSpeakerName('');
    setSpeakerPhone('');
    setSpeakerThemes([createEmptyThemeRow()]);
    setSpeakerError(null);
    setSpeakerFormOpen(true);
  };

  const openEditSpeakerForm = (speaker: LocalSpeaker) => {
    setEditingSpeakerId(speaker.id);
    setSpeakerName(speaker.name);
    setSpeakerPhone(speaker.phone ?? '');
    setSpeakerThemes(
      speaker.themes.length > 0
        ? speaker.themes.map((t) => ({ ...t }))
        : [createEmptyThemeRow()]
    );
    setSpeakerError(null);
    setSpeakerFormOpen(true);
  };

  const handleSaveSpeaker = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = speakerName.trim();
    if (!cleanName) {
      setSpeakerError('Informe o nome do orador.');
      return;
    }

    const validThemes = speakerThemes
      .map((t) => ({
        id: t.id,
        outlineNumber: t.outlineNumber.trim(),
        title: t.title.trim(),
      }))
      .filter((t) => t.outlineNumber || t.title);

    if (validThemes.length === 0) {
      setSpeakerError('Adicione pelo menos um tema com número ou título.');
      return;
    }

    const payload = {
      name: cleanName,
      phone: speakerPhone.trim() || undefined,
      themes: validThemes,
    };

    if (editingSpeakerId) {
      updateLocalSpeaker(editingSpeakerId, payload);
    } else {
      addLocalSpeaker(payload);
    }

    setSpeakerFormOpen(false);
    setEditingSpeakerId(null);
    setSpeakerError(null);
  };

  const speakersExportText = useMemo(() => {
    if (localSpeakers.length === 0) return '';
    const blocks = localSpeakers.map((spk, idx) => {
      const phonePart = spk.phone ? ` · Contato: ${spk.phone}` : '';
      const header = `*${idx + 1}. ${spk.name}*${phonePart}`;
      const themeLines = spk.themes.map((t) => {
        const num = t.outlineNumber ? `Esboço nº ${t.outlineNumber}` : 'Tema';
        return t.title ? `- ${num}: ${t.title}` : `- ${num}`;
      });
      return [header, ...themeLines].join('\n');
    });
    return `*Lista de Oradores Locais*\n\n${blocks.join('\n\n')}`;
  }, [localSpeakers]);

  const handleCopySpeakersList = async () => {
    if (!speakersExportText) return;
    try {
      await navigator.clipboard.writeText(speakersExportText);
      setCopiedSpeakersList(true);
      setTimeout(() => setCopiedSpeakersList(false), 2400);
    } catch {
      // Clipboard indisponível
    }
  };

  // ---------------- SEÇÃO 2: AGENDA DE ARRANJOS ----------------
  const [arrangementFilter, setArrangementFilter] = useState<
    'all' | 'incoming' | 'local'
  >('all');
  const [arrangementFormOpen, setArrangementFormOpen] = useState(false);
  const [editingArrangementId, setEditingArrangementId] = useState<
    string | null
  >(null);
  const [arrType, setArrType] = useState<TalkArrangementType>('incoming');
  const [arrDateISO, setArrDateISO] = useState(getDefaultWeekendISODate);
  const [arrSpeakerName, setArrSpeakerName] = useState('');
  const [arrCongregation, setArrCongregation] = useState('');
  const [arrOutlineNumber, setArrOutlineNumber] = useState('');
  const [arrThemeTitle, setArrThemeTitle] = useState('');
  const [arrOpeningSong, setArrOpeningSong] = useState('');
  const [arrScheduleNote, setArrScheduleNote] = useState('');
  const [arrHasMedia, setArrHasMedia] = useState(false);
  const [arrError, setArrError] = useState<string | null>(null);

  const selectedLocalSpeakerForArr = useMemo(() => {
    if (arrType === 'incoming') return null;
    const target = arrSpeakerName.trim().toLowerCase();
    if (!target) return null;
    return (
      localSpeakers.find((s) => s.name.trim().toLowerCase() === target) ?? null
    );
  }, [arrType, arrSpeakerName, localSpeakers]);

  const openNewArrangementForm = () => {
    setEditingArrangementId(null);
    setArrType('incoming');
    setArrDateISO(getDefaultWeekendISODate());
    setArrSpeakerName('');
    setArrCongregation('');
    setArrOutlineNumber('');
    setArrThemeTitle('');
    setArrOpeningSong('');
    setArrScheduleNote('');
    setArrHasMedia(false);
    setArrError(null);
    setArrangementFormOpen(true);
  };

  const openEditArrangementForm = (item: TalkArrangement) => {
    setEditingArrangementId(item.id);
    setArrType(item.type);
    setArrDateISO(item.dateISO);
    setArrSpeakerName(item.speakerName);
    setArrCongregation(item.congregation);
    setArrOutlineNumber(item.outlineNumber);
    setArrThemeTitle(item.themeTitle);
    setArrOpeningSong(item.openingSong ?? '');
    setArrScheduleNote(item.scheduleNote ?? '');
    setArrHasMedia(item.hasMedia);
    setArrError(null);
    setArrangementFormOpen(true);
  };

  const handleSaveArrangement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!arrDateISO) {
      setArrError('Informe a data do discurso.');
      return;
    }
    if (!arrSpeakerName.trim()) {
      setArrError('Informe o nome do orador.');
      return;
    }
    if (!arrCongregation.trim()) {
      setArrError('Informe a congregação.');
      return;
    }
    if (!arrOutlineNumber.trim() && !arrThemeTitle.trim()) {
      setArrError('Informe o número ou título do tema.');
      return;
    }

    const payload: Omit<TalkArrangement, 'id'> = {
      type: arrType,
      dateISO: arrDateISO,
      speakerName: arrSpeakerName.trim(),
      congregation: arrCongregation.trim(),
      outlineNumber: arrOutlineNumber.trim(),
      themeTitle: arrThemeTitle.trim(),
      openingSong: arrOpeningSong.trim() || undefined,
      scheduleNote: arrScheduleNote.trim() || undefined,
      hasMedia: arrHasMedia,
    };

    if (editingArrangementId) {
      updateTalkArrangement(editingArrangementId, payload);
    } else {
      addTalkArrangement(payload);
    }

    setArrangementFormOpen(false);
    setEditingArrangementId(null);
    setArrError(null);
  };

  const filteredArrangements = useMemo(() => {
    const sorted = [...talkArrangements].sort((a, b) =>
      a.dateISO.localeCompare(b.dateISO)
    );
    if (arrangementFilter === 'all') return sorted;
    if (arrangementFilter === 'incoming') {
      return sorted.filter((item) => item.type === 'incoming');
    }
    return sorted.filter(
      (item) => item.type === 'outgoing' || item.type === 'local_home'
    );
  }, [talkArrangements, arrangementFilter]);

  // ---------------- SEÇÃO 3: RESUMO PARA ÁUDIO E VÍDEO ----------------
  const sortedArrangementsForAV = useMemo(
    () =>
      [...talkArrangements].sort((a, b) => a.dateISO.localeCompare(b.dateISO)),
    [talkArrangements]
  );

  const todayISO = useMemo(() => {
    if (!nowMs || nowMs <= 0) return '';
    const d = new Date(nowMs);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, [nowMs]);

  const defaultWeekendISO = useMemo(
    () => (nowMs > 0 ? getDefaultWeekendISODate(nowMs) : ''),
    [nowMs]
  );

  const initialAVArrangement = useMemo(() => {
    if (selectedArrangementForAV) {
      const found = sortedArrangementsForAV.find(
        (a) => a.id === selectedArrangementForAV
      );
      if (found) return found;
    }
    return (
      sortedArrangementsForAV.find(
        (a) =>
          (a.type === 'incoming' || a.type === 'local_home') &&
          (!todayISO || a.dateISO >= todayISO)
      ) ??
      sortedArrangementsForAV.find(
        (a) => !todayISO || a.dateISO >= todayISO
      ) ??
      sortedArrangementsForAV[0] ??
      null
    );
  }, [selectedArrangementForAV, sortedArrangementsForAV, todayISO]);

  const [avOverrides, setAvOverrides] = useState<{
    sourceId: string;
    dateISO: string;
    speakerLabel: string;
    themeLabel: string;
    openingSong: string;
    hasMedia: boolean;
  } | null>(null);
  const [copiedAVSummary, setCopiedAVSummary] = useState(false);

  const activeAVFields = useMemo(() => {
    const targetId = selectedArrangementForAV ?? initialAVArrangement?.id ?? 'manual';
    if (avOverrides && avOverrides.sourceId === targetId) {
      return avOverrides;
    }

    const matched = sortedArrangementsForAV.find((a) => a.id === targetId);
    if (matched) {
      const originLabel =
        matched.type === 'outgoing'
          ? `Orador Local · Destino: ${matched.congregation}`
          : matched.type === 'local_home'
            ? `Orador Local — ${matched.congregation}`
            : `Congregação ${matched.congregation}`;
      const themeParts = [
        matched.outlineNumber ? `Nº ${matched.outlineNumber}` : '',
        matched.themeTitle,
      ]
        .filter(Boolean)
        .join(' — ');

      return {
        sourceId: matched.id,
        dateISO: matched.dateISO,
        speakerLabel: `${matched.speakerName} (${originLabel})`,
        themeLabel: themeParts,
        openingSong: matched.openingSong ?? '',
        hasMedia: matched.hasMedia,
      };
    }

    return {
      sourceId: 'manual',
      dateISO: defaultWeekendISO,
      speakerLabel: '',
      themeLabel: '',
      openingSong: '',
      hasMedia: false,
    };
  }, [
    avOverrides,
    selectedArrangementForAV,
    initialAVArrangement,
    sortedArrangementsForAV,
    defaultWeekendISO,
  ]);

  const updateAVField = (
    patch: Partial<{
      dateISO: string;
      speakerLabel: string;
      themeLabel: string;
      openingSong: string;
      hasMedia: boolean;
    }>
  ) => {
    setAvOverrides({
      ...activeAVFields,
      ...patch,
    });
  };

  const handleSelectArrangementForAV = (value: string) => {
    if (value === 'manual') {
      setSelectedArrangementForAV('manual');
      setAvOverrides({
        sourceId: 'manual',
        dateISO: getDefaultWeekendISODate(),
        speakerLabel: '',
        themeLabel: '',
        openingSong: '',
        hasMedia: false,
      });
      return;
    }
    setSelectedArrangementForAV(value);
    setAvOverrides(null);
    setSelectedPlaylistPath(null);
    setSharePlaylistFeedback(null);
  };

  const resolvedPlaylistMatch = useMemo(() => {
    if (!activeAVFields.hasMedia || playlistFiles.length === 0) {
      return { file: null as StoredPlaylistFile | null, confident: false };
    }
    if (selectedPlaylistPath) {
      const manual = playlistFiles.find(
        (f) => f.relativePath === selectedPlaylistPath
      );
      if (manual) {
        return { file: manual, confident: true };
      }
    }
    const auto = findBestMatchingPlaylist(playlistFiles, {
      dateISO: activeAVFields.dateISO,
      speakerLabel: activeAVFields.speakerLabel,
      themeLabel: activeAVFields.themeLabel,
    });
    return { file: auto.match, confident: auto.confident };
  }, [activeAVFields, playlistFiles, selectedPlaylistPath]);

  const resolvedPlaylistFile = resolvedPlaylistMatch.file;

  const applyScannedPlaylistFolder = (
    folderName: string,
    files: StoredPlaylistFile[],
    fromMediaButton = false
  ) => {
    setPlaylistFolderName(folderName);
    setPlaylistFiles(files);

    if (files.length === 0) {
      setSelectedPlaylistPath(null);
      setPlaylistFolderFeedback({
        kind: 'warning',
        message: `Pasta "${folderName}" selecionada, mas nenhum arquivo .jwlplaylist foi encontrado nela.`,
      });
      return;
    }

    const best = findBestMatchingPlaylist(files, {
      dateISO: activeAVFields.dateISO,
      speakerLabel: activeAVFields.speakerLabel,
      themeLabel: activeAVFields.themeLabel,
    });

    if (best.match) {
      setSelectedPlaylistPath(best.match.relativePath);
    }

    setPlaylistFolderFeedback({
      kind: 'success',
      message: fromMediaButton && best.match
        ? `Arquivo encontrado na pasta "${folderName}": ${best.match.name}`
        : `Pasta "${folderName}" carregada com ${files.length} ${
            files.length === 1 ? 'arquivo .jwlplaylist' : 'arquivos .jwlplaylist'
          }.`,
    });
  };

  const handleChoosePlaylistFolder = async () => {
    setSelectingPlaylistFolder(true);
    setPlaylistFolderFeedback(null);
    try {
      const result = await pickPlaylistDirectoryWithNativeApi();
      if (result.status === 'cancelled') {
        return;
      }
      if (result.status === 'picked') {
        applyScannedPlaylistFolder(result.folderName, result.files, false);
        return;
      }
      // Fallback para navegador/iframe que não permite showDirectoryPicker
      dirInputRef.current?.click();
    } finally {
      setSelectingPlaylistFolder(false);
    }
  };

  const handleFallbackDirectoryPick = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) {
      e.target.value = '';
      return;
    }
    const { folderName, files: playlists } = convertFileListToPlaylists(files);
    e.target.value = '';
    await savePlaylistFolderFiles(folderName, playlists);
    applyScannedPlaylistFolder(folderName, playlists, activeAVFields.hasMedia);
  };

  const handleSinglePlaylistFilesPick = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) {
      e.target.value = '';
      return;
    }
    const { files: playlists } = convertFileListToPlaylists(files);
    e.target.value = '';
    const folderLabel = playlistFolderName || 'Arquivos .jwlplaylist';
    await savePlaylistFolderFiles(folderLabel, playlists);
    applyScannedPlaylistFolder(folderLabel, playlists, activeAVFields.hasMedia);
  };

  const handleSelectHasMediaYes = async () => {
    updateAVField({ hasMedia: true });
    setSharePlaylistFeedback(null);
    setSearchingPlaylistFile(true);
    try {
      const found = await searchSavedPlaylistFolderOnDemand();
      if (!found) {
        setPlaylistFolderFeedback({
          kind: 'warning',
          message:
            'Nenhuma pasta selecionada ainda. Clique em "Escolher Pasta (.jwlplaylist)" para buscar automaticamente.',
        });
        return;
      }
      applyScannedPlaylistFolder(found.folderName, found.files, true);
    } finally {
      setSearchingPlaylistFile(false);
    }
  };

  const handleSelectHasMediaNo = () => {
    updateAVField({ hasMedia: false });
    setSelectedPlaylistPath(null);
    setSharePlaylistFeedback(null);
  };

  const handleDownloadPlaylistFile = (item: StoredPlaylistFile) => {
    const url = URL.createObjectURL(item.file);
    const link = document.createElement('a');
    link.href = url;
    link.download = item.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const avFormattedMessage = useMemo(() => {
    const dateDisplay = activeAVFields.dateISO
      ? formatBrazilianDateWithWeekday(activeAVFields.dateISO)
      : 'A definir';
    const speakerDisplay = activeAVFields.speakerLabel.trim() || 'A definir';
    const themeDisplay = activeAVFields.themeLabel.trim() || 'A definir';
    const songDisplay = activeAVFields.openingSong.trim() || 'A definir';
    const mediaDisplay = activeAVFields.hasMedia
      ? resolvedPlaylistFile
        ? `Sim (arquivo anexo: ${resolvedPlaylistFile.name})`
        : 'Sim (enviar arquivo de playlist)'
      : 'Não possui imagens';

    return [
      '*Resumo para Áudio e Vídeo*',
      '',
      `*Data:* ${dateDisplay}`,
      `*Orador:* ${speakerDisplay}`,
      `*Tema:* ${themeDisplay}`,
      `*Cântico escolhido:* ${songDisplay}`,
      `*Mídia/Imagens (JW Library):* ${mediaDisplay}`,
    ].join('\n');
  }, [activeAVFields, resolvedPlaylistFile]);

  const handleCopyAVSummary = async () => {
    try {
      await navigator.clipboard.writeText(avFormattedMessage);
      setCopiedAVSummary(true);
      setTimeout(() => setCopiedAVSummary(false), 2400);
    } catch {
      // Clipboard indisponível
    }
  };

  const handleSendTextAndPlaylist = async () => {
    if (!resolvedPlaylistFile) {
      await handleCopyAVSummary();
      return;
    }

    setSharePlaylistFeedback(null);
    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };

    if (
      typeof nav.share === 'function' &&
      (!nav.canShare || nav.canShare({ files: [resolvedPlaylistFile.file] }))
    ) {
      try {
        await nav.share({
          title: 'Resumo para Áudio e Vídeo',
          text: avFormattedMessage,
          files: [resolvedPlaylistFile.file],
        });
        setSharePlaylistFeedback(
          `Texto e arquivo "${resolvedPlaylistFile.name}" enviados para compartilhamento.`
        );
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    // Fallback seguro para desktop/iframe: copia o texto + baixa o .jwlplaylist para anexar
    try {
      await navigator.clipboard.writeText(avFormattedMessage);
    } catch {
      // ignora erro de clipboard
    }
    handleDownloadPlaylistFile(resolvedPlaylistFile);
    setSharePlaylistFeedback(
      `Texto copiado e "${resolvedPlaylistFile.name}" baixado! Abra o WhatsApp para colar o texto e anexar o arquivo.`
    );
  };

  const whatsappShareHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(avFormattedMessage)}`,
    [avFormattedMessage]
  );

  const importBanner = (
    <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:px-5 sm:py-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
              Preencher com Formulário do Fim de Semana (PDF)
            </h2>
            {homeCongregation && (
              <span className="text-xs font-medium text-[#2756CA] dark:text-[#7AA2FF]">
                · {homeCongregation}
              </span>
            )}
          </div>
          <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
            Importa automaticamente discursos, discursos fora e oradores locais, ignorando Presidente, Leitor de A Sentinela e Oração Final.
          </p>
        </div>

        <label
          className={`min-h-[42px] px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            importingPdf ? 'opacity-70 pointer-events-none' : ''
          }`}
        >
          {importingPdf ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Importando PDF...</span>
            </>
          ) : (
            <>
              <FileUp className="w-4 h-4 shrink-0" />
              <span>Importar Formulário PDF</span>
            </>
          )}
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleImportWeekendPdf}
            disabled={importingPdf}
            className="sr-only"
          />
        </label>
      </div>

      {pdfFeedback && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start justify-between gap-3 ${
            pdfFeedback.kind === 'success'
              ? 'bg-[#244437]/10 dark:bg-[#244437]/30 text-[#1E3B2F] dark:text-[#86E0B7] border border-[#244437]/20 dark:border-[#5EC498]/25'
              : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <p className="font-semibold">{pdfFeedback.message}</p>
            {pdfFeedback.detail && (
              <p className="opacity-80">{pdfFeedback.detail}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPdfFeedback(null)}
            aria-label="Fechar aviso"
            className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </section>
  );

  const playlistFolderBanner = (
    <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:px-5 sm:py-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
              Pasta de Playlists (.jwlplaylist)
            </h2>
            {playlistFolderName && (
              <span className="text-xs font-medium text-[#2756CA] dark:text-[#7AA2FF]">
                · {playlistFolderName} ({playlistFiles.length}{' '}
                {playlistFiles.length === 1 ? 'arquivo' : 'arquivos'})
              </span>
            )}
          </div>
          <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
            Escolha a pasta onde ficam os arquivos .jwlplaylist. Sempre que marcar &ldquo;Sim (enviar arquivo de playlist)&rdquo;, o app busca o arquivo nela para enviar junto com o texto.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleChoosePlaylistFolder}
            disabled={selectingPlaylistFolder}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] disabled:opacity-70 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            {selectingPlaylistFolder ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Abrindo pasta...</span>
              </>
            ) : (
              <>
                <FolderOpen className="w-4 h-4 shrink-0" />
                <span>
                  {playlistFolderName
                    ? 'Alterar Pasta (.jwlplaylist)'
                    : 'Escolher Pasta (.jwlplaylist)'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => singlePlaylistInputRef.current?.click()}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FileArchive className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
            <span>Arquivo .jwlplaylist</span>
          </button>
        </div>

        <input
          ref={dirInputRef}
          type="file"
          multiple
          onChange={handleFallbackDirectoryPick}
          className="sr-only"
          {...({
            webkitdirectory: '',
            directory: '',
          } as React.InputHTMLAttributes<HTMLInputElement>)}
        />
        <input
          ref={singlePlaylistInputRef}
          type="file"
          accept=".jwlplaylist"
          multiple
          onChange={handleSinglePlaylistFilesPick}
          className="sr-only"
        />
      </div>

      {playlistFolderFeedback && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start justify-between gap-3 ${
            playlistFolderFeedback.kind === 'success'
              ? 'bg-[#244437]/10 dark:bg-[#244437]/30 text-[#1E3B2F] dark:text-[#86E0B7] border border-[#244437]/20 dark:border-[#5EC498]/25'
              : playlistFolderFeedback.kind === 'warning'
                ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20'
                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20'
          }`}
        >
          <p className="font-semibold min-w-0">
            {playlistFolderFeedback.message}
          </p>
          <button
            type="button"
            onClick={() => setPlaylistFolderFeedback(null)}
            aria-label="Fechar aviso"
            className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </section>
  );

  // ---------------- RENDERIZAÇÃO POR SEÇÃO ----------------
  if (speakersSubTab === 'oradores_locais') {
    return (
      <div className="space-y-5 min-w-0">
        {importBanner}
        {/* Barra de ações da seção 1 */}
        <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
                <Users className="w-5 h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                <span>Oradores Locais e Temas</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
                Cadastre os oradores da congregação e seus esboços para enviar a outras congregações.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={localSpeakers.length === 0}
                onClick={handleCopySpeakersList}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#244437] hover:bg-[#1D372C] disabled:opacity-40 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {copiedSpeakersList ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Lista copiada</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>Copiar Lista para Envio</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={openNewSpeakerForm}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Novo Orador</span>
              </button>
            </div>
          </div>

          {speakerFormOpen && (
            <form
              onSubmit={handleSaveSpeaker}
              className="p-4 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
                  {editingSpeakerId ? 'Editar Orador Local' : 'Cadastrar Orador Local'}
                </h3>
                <button
                  type="button"
                  onClick={() => setSpeakerFormOpen(false)}
                  aria-label="Fechar formulário"
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/[0.06]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="speaker-name"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Nome do Orador *
                  </label>
                  <input
                    id="speaker-name"
                    type="text"
                    required
                    value={speakerName}
                    onChange={(e) => setSpeakerName(e.target.value)}
                    placeholder="Ex: Carlos Eduardo Silva"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="speaker-phone"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Contato / Telefone (opcional)
                  </label>
                  <input
                    id="speaker-phone"
                    type="tel"
                    value={speakerPhone}
                    onChange={(e) => setSpeakerPhone(e.target.value)}
                    placeholder="Ex: (11) 99999-9999"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                    Temas e Esboços
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSpeakerThemes((prev) => [
                        ...prev,
                        createEmptyThemeRow(),
                      ])
                    }
                    className="min-h-[34px] px-3 rounded-lg bg-[#2756CA]/12 hover:bg-[#2756CA]/20 dark:bg-[#2756CA]/25 text-[#2756CA] dark:text-[#7AA2FF] text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Tema</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {speakerThemes.map((theme, index) => (
                    <div
                      key={theme.id}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        value={theme.outlineNumber}
                        onChange={(e) =>
                          setSpeakerThemes((prev) =>
                            prev.map((item) =>
                              item.id === theme.id
                                ? {
                                    ...item,
                                    outlineNumber: e.target.value.replace(
                                      /\D/g,
                                      ''
                                    ),
                                  }
                                : item
                            )
                          )
                        }
                        placeholder={`Nº (${index + 1})`}
                        aria-label={`Número do esboço ${index + 1}`}
                        className="w-full sm:w-28 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm font-display tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                      />
                      <input
                        type="text"
                        value={theme.title}
                        onChange={(e) =>
                          setSpeakerThemes((prev) =>
                            prev.map((item) =>
                              item.id === theme.id
                                ? { ...item, title: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="Título do tema do discurso público"
                        aria-label={`Título do tema ${index + 1}`}
                        className="flex-1 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                      />
                      {speakerThemes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSpeakerThemes((prev) =>
                              prev.filter((item) => item.id !== theme.id)
                            )
                          }
                          aria-label="Remover tema"
                          className="min-h-[40px] min-w-[40px] px-2 rounded-lg bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {speakerError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {speakerError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSpeakerFormOpen(false)}
                  className="min-h-[40px] px-4 rounded-xl bg-white dark:bg-[#23222A] border border-[#18171C]/10 dark:border-transparent text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold"
                >
                  {editingSpeakerId ? 'Salvar Alterações' : 'Salvar Orador'}
                </button>
              </div>
            </form>
          )}

          {localSpeakers.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-3 border-t border-[#18171C]/10 dark:border-white/[0.07]">
              <Users className="w-9 h-9 text-[#18171C]/30 dark:text-[#F4F4F6]/30 mx-auto" />
              <div className="space-y-1">
                <p className="font-display text-base font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                  Nenhum orador local cadastrado
                </p>
                <p className="text-xs sm:text-sm text-[#18171C]/60 dark:text-[#F4F4F6]/60 max-w-md mx-auto">
                  Cadastre os irmãos locais e seus esboços para copiar e enviar rapidamente para outras congregações.
                </p>
              </div>
              {!speakerFormOpen && (
                <button
                  type="button"
                  onClick={openNewSpeakerForm}
                  className="min-h-[42px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>Cadastrar Primeiro Orador</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07] border-t border-[#18171C]/10 dark:border-white/[0.07]">
              {localSpeakers.map((speaker) => (
                <div
                  key={speaker.id}
                  className="py-4 first:pt-4 last:pb-1 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <h3 className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6] break-words">
                        {speaker.name}
                      </h3>
                      {speaker.phone && (
                        <span className="text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          <span>{speaker.phone}</span>
                        </span>
                      )}
                      <span className="text-xs text-[#18171C]/50 dark:text-[#F4F4F6]/50 tabular-nums">
                        · {speaker.themes.length}{' '}
                        {speaker.themes.length === 1 ? 'tema' : 'temas'}
                      </span>
                    </div>

                    <ul className="space-y-1 pt-0.5">
                      {speaker.themes.map((theme) => (
                        <li
                          key={theme.id}
                          className="text-xs sm:text-sm text-[#18171C]/80 dark:text-[#F4F4F6]/80 flex items-baseline gap-2"
                        >
                          {theme.outlineNumber ? (
                            <span className="font-display font-semibold tabular-nums text-[#2756CA] dark:text-[#7AA2FF] shrink-0">
                              {theme.title
                                ? `Nº ${theme.outlineNumber}`
                                : `Esboço nº ${theme.outlineNumber}`}
                            </span>
                          ) : (
                            <span className="font-display font-semibold text-[#2756CA] dark:text-[#7AA2FF] shrink-0">
                              Tema
                            </span>
                          )}
                          {theme.title && (
                            <>
                              <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                                —
                              </span>
                              <span className="break-words">{theme.title}</span>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
                    <button
                      type="button"
                      onClick={() => openEditSpeakerForm(speaker)}
                      aria-label={`Editar ${speaker.name}`}
                      className="min-h-[38px] px-3 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteLocalSpeaker(speaker.id)}
                      aria-label={`Excluir ${speaker.name}`}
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
      </div>
    );
  }

  if (speakersSubTab === 'agenda') {
    return (
      <div className="space-y-5 min-w-0">
        {importBanner}
        <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
                <CalendarRange className="w-5 h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                <span>Arranjo de Discursos</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
                Agenda cronológica de oradores recebidos e enviados para outras congregações.
              </p>
            </div>

            <button
              type="button"
              onClick={openNewArrangementForm}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Registrar Arranjo</span>
            </button>
          </div>

          {arrangementFormOpen && (
            <form
              onSubmit={handleSaveArrangement}
              className="p-4 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
                  {editingArrangementId
                    ? 'Editar Arranjo de Discurso'
                    : 'Novo Arranjo de Discurso'}
                </h3>
                <button
                  type="button"
                  onClick={() => setArrangementFormOpen(false)}
                  aria-label="Fechar formulário de arranjo"
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/[0.06]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Tipo de Arranjo */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                  Tipo de Arranjo
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setArrType('incoming')}
                    className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      arrType === 'incoming'
                        ? 'bg-[#2756CA] text-white'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <ArrowDownLeft className="w-4 h-4 shrink-0" />
                    <span>Orador de Fora</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setArrType('outgoing')}
                    className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      arrType === 'outgoing'
                        ? 'bg-[#244437] text-white'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <ArrowUpRight className="w-4 h-4 shrink-0" />
                    <span>Local (Vai visitar)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setArrType('local_home')}
                    className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      arrType === 'local_home'
                        ? 'bg-[#244437] text-white'
                        : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <Home className="w-4 h-4 shrink-0" />
                    <span>Local (Na congregação)</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="arr-date"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Data do Discurso *
                  </label>
                  <input
                    id="arr-date"
                    type="date"
                    required
                    value={arrDateISO}
                    onChange={(e) => setArrDateISO(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm font-display tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="arr-congregation"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    {arrType === 'incoming'
                      ? 'Congregação de Origem *'
                      : arrType === 'outgoing'
                        ? 'Congregação de Destino *'
                        : 'Congregação *'}
                  </label>
                  <input
                    id="arr-congregation"
                    type="text"
                    required
                    value={arrCongregation}
                    onChange={(e) => setArrCongregation(e.target.value)}
                    placeholder="Ex: Congregação Jardim Paulista"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="arr-speaker"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Nome do Orador *
                  </label>
                  {arrType !== 'incoming' && localSpeakers.length > 0 ? (
                    <div className="space-y-1.5">
                      <select
                        value={
                          selectedLocalSpeakerForArr
                            ? selectedLocalSpeakerForArr.id
                            : ''
                        }
                        onChange={(e) => {
                          const found = localSpeakers.find(
                            (s) => s.id === e.target.value
                          );
                          if (found) {
                            setArrSpeakerName(found.name);
                            if (found.themes.length === 1) {
                              setArrOutlineNumber(found.themes[0].outlineNumber);
                              setArrThemeTitle(found.themes[0].title);
                            }
                          }
                        }}
                        aria-label="Selecionar orador local cadastrado"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                      >
                        <option value="">
                          Selecionar orador cadastrado (opcional)...
                        </option>
                        {localSpeakers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <input
                        id="arr-speaker"
                        type="text"
                        required
                        value={arrSpeakerName}
                        onChange={(e) => setArrSpeakerName(e.target.value)}
                        placeholder="Nome completo do orador"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                      />
                    </div>
                  ) : (
                    <input
                      id="arr-speaker"
                      type="text"
                      required
                      value={arrSpeakerName}
                      onChange={(e) => setArrSpeakerName(e.target.value)}
                      placeholder="Ex: Marcos Antônio Ferreira"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="arr-song"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Cântico Inicial Escolhido (opcional)
                  </label>
                  <input
                    id="arr-song"
                    type="text"
                    value={arrOpeningSong}
                    onChange={(e) => setArrOpeningSong(e.target.value)}
                    placeholder="Ex: 118 ou 118 - Dá-nos mais fé"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                {selectedLocalSpeakerForArr &&
                  selectedLocalSpeakerForArr.themes.length > 0 && (
                    <div className="sm:col-span-2 space-y-1.5">
                      <label
                        htmlFor="arr-quick-theme"
                        className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                      >
                        Puxar tema cadastrado de {selectedLocalSpeakerForArr.name}
                      </label>
                      <select
                        id="arr-quick-theme"
                        value=""
                        onChange={(e) => {
                          const t = selectedLocalSpeakerForArr.themes.find(
                            (x) => x.id === e.target.value
                          );
                          if (t) {
                            setArrOutlineNumber(t.outlineNumber);
                            setArrThemeTitle(t.title);
                          }
                        }}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                      >
                        <option value="">Escolher esboço do orador...</option>
                        {selectedLocalSpeakerForArr.themes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.outlineNumber ? `Nº ${t.outlineNumber} — ` : ''}
                            {t.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="arr-outline"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Número do Esboço
                  </label>
                  <input
                    id="arr-outline"
                    type="text"
                    inputMode="numeric"
                    value={arrOutlineNumber}
                    onChange={(e) =>
                      setArrOutlineNumber(e.target.value.replace(/\D/g, ''))
                    }
                    placeholder="Ex: 142"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm font-display tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="arr-theme"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Título do Tema *
                  </label>
                  <input
                    id="arr-theme"
                    type="text"
                    value={arrThemeTitle}
                    onChange={(e) => setArrThemeTitle(e.target.value)}
                    placeholder="Ex: Por que esperar em Jeová?"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] cursor-pointer">
                <div className="min-w-0">
                  <span className="block text-xs sm:text-sm font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                    Possui imagens ou mídia para playlist do JW Library?
                  </span>
                  <span className="block text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                    {arrHasMedia
                      ? 'Sim — será indicado para Áudio e Vídeo.'
                      : 'Não possui imagens anexadas.'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={arrHasMedia}
                  onChange={(e) => setArrHasMedia(e.target.checked)}
                  className="sr-only peer"
                />
                <span className="block w-11 h-6 bg-zinc-300 dark:bg-zinc-700 rounded-full peer peer-checked:bg-[#2756CA] relative transition-colors shrink-0 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-5" />
              </label>

              {arrError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {arrError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setArrangementFormOpen(false)}
                  className="min-h-[40px] px-4 rounded-xl bg-white dark:bg-[#23222A] border border-[#18171C]/10 dark:border-transparent text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold"
                >
                  {editingArrangementId ? 'Salvar Alterações' : 'Salvar Arranjo'}
                </button>
              </div>
            </form>
          )}

          {/* Filtro por tipo de arranjo */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#18171C]/10 dark:border-white/[0.07]">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setArrangementFilter('all')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                  arrangementFilter === 'all'
                    ? 'bg-[#2756CA] text-white'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                }`}
              >
                Todos ({talkArrangements.length})
              </button>
              <button
                type="button"
                onClick={() => setArrangementFilter('incoming')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                  arrangementFilter === 'incoming'
                    ? 'bg-[#2756CA] text-white'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                }`}
              >
                De Fora
              </button>
              <button
                type="button"
                onClick={() => setArrangementFilter('local')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                  arrangementFilter === 'local'
                    ? 'bg-[#244437] text-white'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                }`}
              >
                Local
              </button>
            </div>
          </div>

          {filteredArrangements.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-3">
              <CalendarRange className="w-9 h-9 text-[#18171C]/30 dark:text-[#F4F4F6]/30 mx-auto" />
              <div className="space-y-1">
                <p className="font-display text-base font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                  Nenhum arranjo registrado
                </p>
                <p className="text-xs sm:text-sm text-[#18171C]/60 dark:text-[#F4F4F6]/60 max-w-md mx-auto">
                  Adicione discursos de oradores visitantes, envios de oradores locais ou importe o formulário PDF.
                </p>
              </div>
              {!arrangementFormOpen && (
                <button
                  type="button"
                  onClick={openNewArrangementForm}
                  className="min-h-[42px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>Registrar Primeiro Arranjo</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
              {filteredArrangements.map((item) => (
                <div
                  key={item.id}
                  className="py-4 first:pt-2 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    {/* Metadados em texto limpo sem pill boxes */}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          item.type === 'incoming'
                            ? 'text-[#2756CA] dark:text-[#7AA2FF]'
                            : 'text-[#244437] dark:text-[#5EC498]'
                        }`}
                      >
                        {item.type === 'incoming' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                        ) : item.type === 'outgoing' ? (
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Home className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {item.type === 'incoming'
                            ? 'De Fora'
                            : item.type === 'outgoing'
                              ? 'Local (Vai visitar)'
                              : 'Local (Na congregação)'}
                        </span>
                      </span>
                      <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                        ·
                      </span>
                      <span className="font-display font-semibold tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
                        {formatBrazilianDateWithWeekday(item.dateISO)}
                      </span>
                      <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                        ·
                      </span>
                      <span className="text-[#18171C]/70 dark:text-[#F4F4F6]/70">
                        {item.type === 'incoming'
                          ? 'Origem:'
                          : item.type === 'outgoing'
                            ? 'Destino:'
                            : 'Congregação:'}{' '}
                        {item.congregation}
                      </span>
                    </div>

                    <p className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6] break-words">
                      {item.speakerName}
                    </p>

                    <p className="text-xs sm:text-sm text-[#18171C]/85 dark:text-[#F4F4F6]/85 break-words">
                      {item.outlineNumber && (
                        <span className="font-display font-semibold tabular-nums text-[#2756CA] dark:text-[#7AA2FF] mr-1.5">
                          {item.themeTitle
                            ? `Nº ${item.outlineNumber} —`
                            : `Esboço nº ${item.outlineNumber}`}
                        </span>
                      )}
                      {item.themeTitle}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 pt-0.5">
                      {item.scheduleNote && (
                        <>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Horário: {item.scheduleNote}</span>
                          </span>
                          <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                            ·
                          </span>
                        </>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Music className="w-3.5 h-3.5" />
                        <span>
                          Cântico:{' '}
                          {item.openingSong || 'A definir'}
                        </span>
                      </span>
                      <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>
                          Imagens JW Library:{' '}
                          {item.hasMedia ? 'Sim' : 'Não'}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end lg:self-center">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedArrangementForAV(item.id);
                        setAvOverrides(null);
                        setSpeakersSubTab('audio_video');
                      }}
                      className="min-h-[38px] px-3 rounded-lg bg-[#244437]/12 hover:bg-[#244437]/20 dark:bg-[#244437]/35 dark:hover:bg-[#244437]/50 text-[#244437] dark:text-[#5EC498] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>Aviso A/V</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditArrangementForm(item)}
                      aria-label={`Editar arranjo de ${item.speakerName}`}
                      className="min-h-[38px] px-3 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                      <span>Editar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteTalkArrangement(item.id)}
                      aria-label={`Excluir arranjo de ${item.speakerName}`}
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
      </div>
    );
  }

  // ---------------- SEÇÃO 3: RESUMO PARA ÁUDIO E VÍDEO ----------------
  return (
    <div className="space-y-5 min-w-0">
      {playlistFolderBanner}
      <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#18171C]/10 dark:border-white/[0.07]">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
              <Radio className="w-5 h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
              <span>Resumo para Áudio e Vídeo</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
              Selecione um discurso da agenda ou preencha rapidamente para gerar a mensagem formatada.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Coluna Esquerda: Seletor + Campos editáveis */}
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="av-week-select"
                className="block text-xs font-semibold uppercase tracking-wider text-[#18171C]/70 dark:text-[#F4F4F6]/70"
              >
                Selecionar Discurso da Agenda
              </label>
              <select
                id="av-week-select"
                value={activeAVFields.sourceId}
                onChange={(e) => handleSelectArrangementForAV(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
              >
                {sortedArrangementsForAV.map((arr) => (
                  <option key={arr.id} value={arr.id}>
                    {formatShortDateBR(arr.dateISO)} — {arr.speakerName} (
                    {arr.type === 'incoming'
                      ? arr.congregation
                      : arr.type === 'outgoing'
                        ? 'Local · Fora'
                        : 'Local'}
                    )
                  </option>
                ))}
                <option value="manual">Preenchimento manual rápido</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="av-date"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Data
                </label>
                <input
                  id="av-date"
                  type="date"
                  value={activeAVFields.dateISO}
                  onChange={(e) => updateAVField({ dateISO: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm font-display tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="av-song"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Cântico Escolhido
                </label>
                <input
                  id="av-song"
                  type="text"
                  value={activeAVFields.openingSong}
                  onChange={(e) =>
                    updateAVField({ openingSong: e.target.value })
                  }
                  placeholder="Ex: 118"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="av-speaker"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Orador (Local ou Congregação de origem)
                </label>
                <input
                  id="av-speaker"
                  type="text"
                  value={activeAVFields.speakerLabel}
                  onChange={(e) =>
                    updateAVField({ speakerLabel: e.target.value })
                  }
                  placeholder="Ex: Marcos Ferreira (Congregação Central)"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="av-theme"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Tema (Número e Título)
                </label>
                <input
                  id="av-theme"
                  type="text"
                  value={activeAVFields.themeLabel}
                  onChange={(e) =>
                    updateAVField({ themeLabel: e.target.value })
                  }
                  placeholder="Ex: Nº 142 — Por que esperar em Jeová?"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                Mídia / Imagens no JW Library
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleSelectHasMediaYes}
                  disabled={searchingPlaylistFile}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    activeAVFields.hasMedia
                      ? 'bg-[#2756CA] text-white'
                      : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {searchingPlaylistFile && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  )}
                  <span>Sim (enviar arquivo de playlist)</span>
                </button>
                <button
                  type="button"
                  onClick={handleSelectHasMediaNo}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                    !activeAVFields.hasMedia
                      ? 'bg-[#18171C] dark:bg-[#2A2932] text-white'
                      : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  Não possui imagens
                </button>
              </div>

              {activeAVFields.hasMedia && (
                <div className="p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] space-y-2">
                  {playlistFiles.length === 0 ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <span className="text-[#18171C]/70 dark:text-[#F4F4F6]/70">
                        {playlistFolderName
                          ? `Nenhum arquivo .jwlplaylist encontrado em "${playlistFolderName}".`
                          : 'Escolha a pasta determinada acima para buscar o arquivo .jwlplaylist automaticamente.'}
                      </span>
                      <button
                        type="button"
                        onClick={handleChoosePlaylistFolder}
                        className="min-h-[36px] px-3 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] text-white font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>Escolher Pasta</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#244437] dark:text-[#5EC498] min-w-0">
                          <FileArchive className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            {resolvedPlaylistFile
                              ? resolvedPlaylistFile.name
                              : 'Selecionar arquivo .jwlplaylist'}
                          </span>
                        </span>
                        {resolvedPlaylistFile && (
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadPlaylistFile(resolvedPlaylistFile)
                            }
                            className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 text-[#18171C] dark:text-[#F4F4F6] font-medium inline-flex items-center gap-1 shrink-0"
                          >
                            <Download className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                            <span>Baixar</span>
                          </button>
                        )}
                      </div>

                      {playlistFiles.length > 1 && (
                        <div className="space-y-1">
                          <label
                            htmlFor="av-playlist-file-select"
                            className="block text-[11px] font-medium text-[#18171C]/65 dark:text-[#F4F4F6]/65"
                          >
                            Arquivo da pasta ({playlistFolderName})
                          </label>
                          <select
                            id="av-playlist-file-select"
                            value={resolvedPlaylistFile?.relativePath ?? ''}
                            onChange={(e) =>
                              setSelectedPlaylistPath(e.target.value)
                            }
                            className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                          >
                            {playlistFiles.map((pf) => (
                              <option
                                key={pf.relativePath}
                                value={pf.relativePath}
                              >
                                {pf.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Coluna Direita: Pré-visualização em tempo real + Ações */}
          <div className="space-y-3">
            <span className="block text-xs font-semibold uppercase tracking-wider text-[#18171C]/70 dark:text-[#F4F4F6]/70">
              Pré-visualização do Texto (WhatsApp)
            </span>

            <pre className="p-4 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] text-xs sm:text-sm font-sans whitespace-pre-wrap leading-relaxed text-[#18171C] dark:text-[#F4F4F6]">
              {avFormattedMessage}
            </pre>

            {sharePlaylistFeedback && (
              <p className="text-xs font-medium text-[#244437] dark:text-[#5EC498] bg-[#244437]/10 dark:bg-[#244437]/25 border border-[#244437]/20 dark:border-[#5EC498]/25 rounded-xl px-3 py-2">
                {sharePlaylistFeedback}
              </p>
            )}

            <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
              {activeAVFields.hasMedia && resolvedPlaylistFile ? (
                <>
                  <button
                    type="button"
                    onClick={handleSendTextAndPlaylist}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>Enviar Texto + Playlist</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyAVSummary}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {copiedAVSummary ? (
                      <>
                        <Check className="w-4 h-4 text-[#244437] dark:text-[#5EC498] shrink-0" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                        <span>Copiar Texto</span>
                      </>
                    )}
                  </button>

                  <a
                    href={whatsappShareHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>Abrir WhatsApp</span>
                  </a>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleCopyAVSummary}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {copiedAVSummary ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" />
                        <span>Texto Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 shrink-0" />
                        <span>Copiar Texto para Áudio e Vídeo</span>
                      </>
                    )}
                  </button>

                  <a
                    href={whatsappShareHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>Enviar no WhatsApp</span>
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
