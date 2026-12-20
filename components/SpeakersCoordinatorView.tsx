'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Radio,
  ArrowDownLeft,
  Image as ImageIcon,
  Music,
  Send,
  X,
  Loader2,
  Home,
  Clock,
  FolderOpen,
  FileArchive,
  Download,
  Save,
  RotateCcw,
  BookOpen,
  Search,
} from 'lucide-react';
import { useMeeting } from './MeetingProvider';
import SpeakersSpreadsheetView from './SpeakersSpreadsheetView';
import { OutlinesListPanel, SongsListPanel } from './OutlinesAndSongsViews';
import CatalogLookupInput, { searchCatalogEntries } from './CatalogLookupInput';
import { TalkArrangement } from '@/lib/types';
import {
  getWeekBoundsMondayToSunday,
  isDateWithinWeek,
  parseLocalISODate,
} from '@/lib/week-utils';
import { extractTextFromPdf } from '@/lib/pdf-extractor';
import {
  isWeekendEventAlreadyCreated,
  parseHourglassWeekendPdfText,
} from '@/lib/hourglass-weekend-parser';
import {
  isS99CatalogPdfText,
  loadStoredS99Overrides,
  parseS99PdfText,
  saveStoredS99Overrides,
} from '@/lib/s99-talk-themes';
import { getMergedSongsCatalog } from '@/lib/songs-catalog';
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

function formatLongDateBRWithWeekday(dateISO: string): string {
  if (!dateISO) return '';
  const dt = parseLocalISODate(dateISO);
  if (!dt) return dateISO;
  const day = String(dt.getDate()).padStart(2, '0');
  const month = dt
    .toLocaleDateString('pt-BR', { month: 'long' })
    .toLocaleLowerCase('pt-BR');
  const year = dt.getFullYear();
  const weekday = dt.toLocaleDateString('pt-BR', { weekday: 'long' });
  const capitalizedWeekday =
    weekday.charAt(0).toLocaleUpperCase('pt-BR') + weekday.slice(1);
  return `${day}/${month}/${year} (${capitalizedWeekday})`;
}

function getGreetingByHour(baseMs?: number): string {
  const now = baseMs && baseMs > 0 ? new Date(baseMs) : new Date();
  const hour = now.getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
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

interface WeeklySpeakerEntry {
  id: string;
  dateISO: string;
  type: 'incoming' | 'local_home';
  speakerName: string;
  congregation: string;
  outlineNumber: string;
  themeTitle: string;
  openingSong?: string;
  scheduleNote?: string;
  hasMedia: boolean;
  isFromArrangement: boolean;
}

export default function SpeakersCoordinatorView() {
  const {
    speakersSubTab,
    selectedArrangementForAV,
    setSelectedArrangementForAV,
    talkArrangements,
    updateTalkArrangement,
    importWeekendCoordinatorData,
    speakerSpreadsheetRows,
    refreshTalkThemesFromS99,
    songsOverrides,
    avCustomTexts: savedCustomAVTexts,
    setAvCustomTexts,
    avMeetingTime: savedAVMeetingTime,
    settings,
    nowMs,
  } = useMeeting();

  const songsCatalog = useMemo(
    () => getMergedSongsCatalog(songsOverrides),
    [songsOverrides]
  );

  const [avPageTab, setAvPageTab] = useState<'esbocos' | 'canticos'>(
    'esbocos'
  );
  const [avPreviewArrangementId, setAvPreviewArrangementId] = useState<
    string | null
  >(null);
  const [avSongPickerOpen, setAvSongPickerOpen] = useState(false);
  const [avSongSearch, setAvSongSearch] = useState('');
  const [importingPdf, setImportingPdf] = useState(false);

  const filteredAVSongs = useMemo(() => {
    const query = avSongSearch.trim();
    if (query) {
      return searchCatalogEntries(songsCatalog, query, 60);
    }
    return Object.entries(songsCatalog)
      .map(([num, title]) => ({ num, title }))
      .sort((a, b) => Number(a.num) - Number(b.num));
  }, [songsCatalog, avSongSearch]);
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

      if (isS99CatalogPdfText(text)) {
        const parsedCatalog = parseS99PdfText(text);
        const count = Object.keys(parsedCatalog).length;
        if (count === 0) {
          setPdfFeedback({
            kind: 'error',
            message: 'Não foi possível identificar os números e temas neste S-99.',
          });
          return;
        }
        const mergedCatalog = {
          ...loadStoredS99Overrides(),
          ...parsedCatalog,
        };
        saveStoredS99Overrides(mergedCatalog);
        refreshTalkThemesFromS99(mergedCatalog);
        setPdfFeedback({
          kind: 'success',
          message: `Catálogo S-99 atualizado: ${count} temas carregados no banco de dados.`,
          detail:
            'Todos os números de esboço e temas existentes foram sincronizados automaticamente.',
        });
        return;
      }

      const parsed = parseHourglassWeekendPdfText(
        text,
        loadStoredS99Overrides()
      );

      if (
        parsed.arrangements.length === 0 &&
        parsed.localSpeakers.length === 0 &&
        parsed.events.length === 0
      ) {
        setPdfFeedback({
          kind: 'error',
          message:
            'Nenhum discurso ou orador foi identificado neste PDF. Verifique se é o formulário "Reunião do fim de semana" do Hourglass.',
        });
        return;
      }

      let addedEventsCount = 0;
      let existingEventsCount = 0;
      for (const evt of parsed.events) {
        if (isWeekendEventAlreadyCreated(speakerSpreadsheetRows, evt)) {
          existingEventsCount++;
        } else {
          addedEventsCount++;
        }
      }

      importWeekendCoordinatorData({
        homeCongregation: parsed.homeCongregation,
        localSpeakers: parsed.localSpeakers,
        arrangements: parsed.arrangements,
        events: parsed.events,
      });

      const congInfo = parsed.homeCongregation
        ? ` (${parsed.homeCongregation})`
        : '';
      const eventParts: string[] = [];
      if (addedEventsCount > 0) {
        eventParts.push(
          `${addedEventsCount} evento(s) de Visita do Superintendente criado(s) na planilha.`
        );
      }
      if (existingEventsCount > 0) {
        eventParts.push(
          `${existingEventsCount} evento(s) de Visita do Superintendente já existente(s) não foi(ram) repetido(s).`
        );
      }
      const eventsText =
        eventParts.length > 0 ? ` ${eventParts.join(' ')}` : '';
      const skippedText =
        parsed.skippedEvents.length > 0
          ? ` Eventos ignorados: ${parsed.skippedEvents.join(', ')}.`
          : '';

      setPdfFeedback({
        kind: 'success',
        message: `Formulário importado${congInfo}: ${parsed.arrangements.length} discursos/arranjos e ${parsed.localSpeakers.length} oradores locais preenchidos.${eventsText}`,
        detail: `Temas e números do S-99 aplicados automaticamente. Presidente, Dirigente de A Sentinela, Leitor de A Sentinela e Oração Final não foram copiados.${skippedText}`,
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
  const [playlistFolderName, setPlaylistFolderName] = useState<string>('');
  const [playlistFiles, setPlaylistFiles] = useState<StoredPlaylistFile[]>([]);
  const [selectedPlaylistPath, setSelectedPlaylistPath] = useState<string | null>(
    null
  );
  const [selectingPlaylistFolder, setSelectingPlaylistFolder] = useState(false);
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


  // ---------------- SEÇÃO 2: ÁUDIO E VÍDEO (APENAS SEMANA ATUAL: SEGUNDA A DOMINGO) ----------------
  const currentWeek = useMemo(
    () =>
      getWeekBoundsMondayToSunday(
        nowMs > 0 ? new Date(nowMs) : new Date()
      ),
    [nowMs]
  );

  const currentWeekRangeLabel = useMemo(() => {
    const fmt = (d: Date) =>
      d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    return `Segunda ${fmt(currentWeek.monday)} a Domingo ${fmt(currentWeek.sunday)}`;
  }, [currentWeek]);

  const [editingSongId, setEditingSongId] = useState<string | null>(null);
  const [inlineSongValue, setInlineSongValue] = useState('');

  const saveInlineSong = (arrangementId: string) => {
    updateTalkArrangement(arrangementId, {
      openingSong: inlineSongValue.trim() || undefined,
    });
    if (arrangementId in savedCustomAVTexts) {
      const next = { ...savedCustomAVTexts };
      delete next[arrangementId];
      persistCustomAVTexts(next);
    }
    setAvDraftEdit((prev) => (prev?.sourceId === arrangementId ? null : prev));
    setEditingSongId(null);
  };

  const currentWeekSpeakers = useMemo<WeeklySpeakerEntry[]>(() => {
    const entries: WeeklySpeakerEntry[] = [];
    const coveredIds = new Set<string>();
    const coveredDateSpeaker = new Set<string>();

    const weekArrangements = talkArrangements
      .filter(
        (item) =>
          (item.type === 'incoming' || item.type === 'local_home') &&
          isDateWithinWeek(item.dateISO, currentWeek)
      )
      .sort((a, b) => a.dateISO.localeCompare(b.dateISO));

    for (const item of weekArrangements) {
      coveredIds.add(item.id);
      const key = `${item.dateISO.slice(0, 10)}|${item.speakerName.trim().toLowerCase()}`;
      coveredDateSpeaker.add(key);
      entries.push({
        id: item.id,
        dateISO: item.dateISO,
        type: item.type === 'incoming' ? 'incoming' : 'local_home',
        speakerName: item.speakerName,
        congregation: item.congregation,
        outlineNumber: item.outlineNumber,
        themeTitle: item.themeTitle,
        openingSong: item.openingSong,
        scheduleNote: item.scheduleNote,
        hasMedia: item.hasMedia,
        isFromArrangement: true,
      });
    }

    const weekSpreadsheetTalks = speakerSpreadsheetRows
      .filter(
        (row) =>
          row.kind === 'talk' &&
          row.arrangementType !== 'outgoing' &&
          isDateWithinWeek(row.dateISO, currentWeek)
      )
      .sort((a, b) => a.dateISO.localeCompare(b.dateISO));

    for (const row of weekSpreadsheetTalks) {
      if (row.linkedArrangementId && coveredIds.has(row.linkedArrangementId)) {
        continue;
      }
      const key = `${row.dateISO.slice(0, 10)}|${row.speakerName.trim().toLowerCase()}`;
      if (row.speakerName.trim() && coveredDateSpeaker.has(key)) {
        continue;
      }
      entries.push({
        id: row.id,
        dateISO: row.dateISO,
        type: row.arrangementType === 'local_home' ? 'local_home' : 'incoming',
        speakerName: row.speakerName,
        congregation: row.congregationCity,
        outlineNumber: row.outlineNumber,
        themeTitle: row.themeTitle,
        scheduleNote: row.talkNotes,
        hasMedia: false,
        isFromArrangement: false,
      });
    }

    return entries.sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  }, [talkArrangements, speakerSpreadsheetRows, currentWeek]);

  const currentWeekEvents = useMemo(
    () =>
      speakerSpreadsheetRows
        .filter(
          (row) =>
            row.kind === 'event' && isDateWithinWeek(row.dateISO, currentWeek)
        )
        .sort((a, b) => a.dateISO.localeCompare(b.dateISO)),
    [speakerSpreadsheetRows, currentWeek]
  );

  // ---------------- SEÇÃO 3: RESUMO PARA ÁUDIO E VÍDEO ----------------
  const sortedArrangementsForAV = useMemo(
    () =>
      [...talkArrangements].sort((a, b) => a.dateISO.localeCompare(b.dateISO)),
    [talkArrangements]
  );

  const defaultWeekendISO = useMemo(
    () => (nowMs > 0 ? getDefaultWeekendISODate(nowMs) : ''),
    [nowMs]
  );

  const [avDraftEdit, setAvDraftEdit] = useState<{
    sourceId: string;
    text: string;
  } | null>(null);
  const [justSavedAVText, setJustSavedAVText] = useState(false);

  const persistCustomAVTexts = (next: Record<string, string>) => {
    setAvCustomTexts(next);
  };

  const activeAVFields = useMemo(() => {
    const targetId = avPreviewArrangementId ?? selectedArrangementForAV ?? 'manual';
    const matched =
      sortedArrangementsForAV.find((a) => a.id === targetId) ??
      currentWeekSpeakers.find((a) => a.id === targetId);
    if (matched) {
      const originLabel =
        matched.type === 'incoming' ? 'Orador de Fora' : 'Orador Local';
      const themeParts = [
        matched.outlineNumber ? `Nº ${matched.outlineNumber}` : '',
        matched.themeTitle,
      ]
        .filter(Boolean)
        .join(' — ');

      return {
        sourceId: matched.id,
        dateISO: matched.dateISO,
        meetingTime:
          savedAVMeetingTime !== null
            ? savedAVMeetingTime
            : matched.scheduleNote?.trim() || settings.weekendStartTime || '',
        speakerLabel: `${matched.speakerName} (${originLabel})`,
        themeLabel: themeParts,
        openingSong: matched.openingSong ?? '',
        hasMedia: matched.hasMedia,
      };
    }

    return {
      sourceId: 'manual',
      dateISO: defaultWeekendISO,
      meetingTime:
        savedAVMeetingTime !== null
          ? savedAVMeetingTime
          : settings.weekendStartTime || '',
      speakerLabel: '',
      themeLabel: '',
      openingSong: '',
      hasMedia: false,
    };
  }, [
    avPreviewArrangementId,
    selectedArrangementForAV,
    sortedArrangementsForAV,
    currentWeekSpeakers,
    defaultWeekendISO,
    settings.weekendStartTime,
    savedAVMeetingTime,
  ]);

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

    setSelectedPlaylistPath(best.match ? best.match.relativePath : null);

    setPlaylistFolderFeedback({
      kind: 'success',
      message:
        fromMediaButton && best.match
          ? `Arquivo .jwlplaylist carregado da pasta "${folderName}": ${best.match.name}`
          : files.length === 1
            ? `Pasta "${folderName}" selecionada · Arquivo carregado automaticamente: ${files[0].name}`
            : `Pasta "${folderName}" carregada com ${files.length} arquivos .jwlplaylist.`,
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
        applyScannedPlaylistFolder(
          result.folderName,
          result.files,
          activeAVFields.hasMedia
        );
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

  const handleOpenAVPreviewForItem = async (
    item: WeeklySpeakerEntry | TalkArrangement
  ) => {
    if (avPreviewArrangementId === item.id) {
      setAvPreviewArrangementId(null);
      return;
    }
    setSelectedArrangementForAV(item.id);
    setAvPreviewArrangementId(item.id);
    setAvSongPickerOpen(false);
    setAvSongSearch('');
    setAvDraftEdit(null);
    setJustSavedAVText(false);
    setSelectedPlaylistPath(null);
    setSharePlaylistFeedback(null);
    setPlaylistFolderFeedback(null);

    if (item.hasMedia && playlistFiles.length === 0) {
      const found = await searchSavedPlaylistFolderOnDemand();
      if (found && found.files.length > 0) {
        setPlaylistFolderName(found.folderName);
        setPlaylistFiles(found.files);
        const best = findBestMatchingPlaylist(found.files, {
          dateISO: item.dateISO,
          speakerLabel: item.speakerName,
          themeLabel: item.themeTitle,
        });
        setSelectedPlaylistPath(best.match ? best.match.relativePath : null);
      }
    }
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
    const greeting = getGreetingByHour(nowMs);
    const dateDisplay = activeAVFields.dateISO
      ? formatLongDateBRWithWeekday(activeAVFields.dateISO)
      : 'A definir';
    const timeDisplay = activeAVFields.meetingTime.trim() || 'A definir';
    const speakerDisplay = activeAVFields.speakerLabel.trim() || 'A definir';
    const themeDisplay = activeAVFields.themeLabel.trim() || 'A definir';
    const songDisplay = activeAVFields.openingSong.trim() || 'A definir';
    const mediaDisplay = activeAVFields.hasMedia ? 'Sim' : 'Não';

    const lines = [
      '*EQUIPE DE ÁUDIO E VÍDEO*',
      '',
      `${greeting}, meus irmãos!`,
      '',
      '✅ Segue algumas informações do discurso público desse fim de semana',
      '',
      `*Orador:* ${speakerDisplay}`,
      `*Tema:* ${themeDisplay}`,
      `📆 ${dateDisplay}`,
      `🕘 ${timeDisplay}`,
      '_____',
      `🎶 *Cântico:* ${songDisplay}`,
      '',
      '⚠️ *Lembrete para o Presidente*',
      '- O cântico escolhido pelo orador e as informações da congregação dele, já estão no aplicativo Hourglass.',
      '_____',
      `📁 *Mídia/Imagens (JW Library):* ${mediaDisplay}`,
    ];

    if (activeAVFields.hasMedia) {
      lines.push(
        '',
        '⚠️ *Lembrete para o Áudio e Vídeo*',
        '- Verifique com o orador o momento em que as imagens ou vídeo devem aparecer na tv e por quanto tempo.'
      );
    }

    lines.push(
      '_____',
      'Desde já, muito obrigado pelo bom trabalho de todos.'
    );

    return lines.join('\n');
  }, [activeAVFields, nowMs]);

  const currentSavedCustomText =
    savedCustomAVTexts[activeAVFields.sourceId] ?? null;
  const activeDraftForSource =
    avDraftEdit && avDraftEdit.sourceId === activeAVFields.sourceId
      ? avDraftEdit.text
      : null;

  const displayedAVText =
    activeDraftForSource !== null
      ? activeDraftForSource
      : currentSavedCustomText !== null
        ? currentSavedCustomText
        : avFormattedMessage;

  const hasUnsavedAVChanges =
    activeDraftForSource !== null &&
    activeDraftForSource !== (currentSavedCustomText ?? avFormattedMessage);
  const canRestoreAVText =
    currentSavedCustomText !== null ||
    (activeDraftForSource !== null &&
      activeDraftForSource !== avFormattedMessage);

  const handleSaveCustomAVText = () => {
    const next = {
      ...savedCustomAVTexts,
      [activeAVFields.sourceId]: displayedAVText,
    };
    persistCustomAVTexts(next);
    setAvDraftEdit(null);
    setJustSavedAVText(true);
    setTimeout(() => setJustSavedAVText(false), 2400);
  };

  const handleRestoreAVText = () => {
    if (activeAVFields.sourceId in savedCustomAVTexts) {
      const next = { ...savedCustomAVTexts };
      delete next[activeAVFields.sourceId];
      persistCustomAVTexts(next);
    }
    setAvDraftEdit(null);
    setJustSavedAVText(false);
  };

  const openWhatsAppWithText = () => {
    const link = document.createElement('a');
    link.href = `https://wa.me/?text=${encodeURIComponent(displayedAVText)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSendTextAndPlaylist = async () => {
    setSharePlaylistFeedback(null);

    if (!resolvedPlaylistFile) {
      setSharePlaylistFeedback(
        'Selecione a pasta com o arquivo .jwlplaylist em "Escolher Pasta" para enviar o texto junto com o arquivo.'
      );
      return;
    }

    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };

    if (
      typeof nav.share === 'function' &&
      (!nav.canShare || nav.canShare({ files: [resolvedPlaylistFile.file] }))
    ) {
      try {
        await nav.share({
          title: 'Equipe de Áudio e Vídeo',
          text: displayedAVText,
          files: [resolvedPlaylistFile.file],
        });
        setSharePlaylistFeedback(
          `Texto e arquivo "${resolvedPlaylistFile.name}" enviados para compartilhamento no WhatsApp.`
        );
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    // Fallback para desktop/iframe sem Web Share com arquivos: copia texto, baixa .jwlplaylist e abre WhatsApp
    try {
      await navigator.clipboard.writeText(displayedAVText);
    } catch {
      // ignora erro de clipboard
    }
    handleDownloadPlaylistFile(resolvedPlaylistFile);
    openWhatsAppWithText();
    setSharePlaylistFeedback(
      `WhatsApp aberto com o texto e arquivo "${resolvedPlaylistFile.name}" baixado para anexar na conversa.`
    );
  };

  const whatsappShareHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(displayedAVText)}`,
    [displayedAVText]
  );

  // ---------------- RENDERIZAÇÃO POR SEÇÃO ----------------
  if (speakersSubTab === 'planilha') {
    return (
      <SpeakersSpreadsheetView
        importingPdf={importingPdf}
        pdfFeedback={pdfFeedback}
        onImportPdf={handleImportWeekendPdf}
        onDismissPdfFeedback={() => setPdfFeedback(null)}
      />
    );
  }

  if (speakersSubTab === 'agenda') {
    const renderAVPreviewWindow = (item: WeeklySpeakerEntry) => (
      <div className="p-4 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#2756CA]/35 dark:border-[#7AA2FF]/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#18171C]/10 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <label
              htmlFor={`av-preview-editor-${item.id}`}
              className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6] cursor-pointer"
            >
              Pré-visualização do Texto
            </label>
            {justSavedAVText ? (
              <span className="text-[11px] font-semibold text-[#244437] dark:text-[#5EC498]">
                · Salvo
              </span>
            ) : hasUnsavedAVChanges ? (
              <span className="text-[11px] font-semibold text-[#765528] dark:text-[#E2B475]">
                · Alterações não salvas
              </span>
            ) : currentSavedCustomText !== null ? (
              <span className="text-[11px] font-medium text-[#2756CA] dark:text-[#7AA2FF]">
                · Texto personalizado salvo
              </span>
            ) : null}
            {playlistFolderName && (
              <span className="text-[11px] font-medium text-[#18171C]/60 dark:text-[#F4F4F6]/60 truncate">
                · Pasta: {playlistFolderName}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleChoosePlaylistFolder}
              disabled={selectingPlaylistFolder}
              className="min-h-[44px] px-3 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] disabled:opacity-70 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {selectingPlaylistFolder ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Abrindo...</span>
                </>
              ) : (
                <>
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Escolher Pasta</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setAvSongPickerOpen((prev) => {
                  const next = !prev;
                  if (!next) setAvSongSearch('');
                  return next;
                });
              }}
              aria-expanded={avSongPickerOpen}
              aria-label="Selecionar cântico cadastrado em Configurações"
              className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap border ${
                avSongPickerOpen
                  ? 'bg-[#2756CA]/12 dark:bg-[#7AA2FF]/20 border-[#2756CA]/40 dark:border-[#7AA2FF]/40 text-[#2756CA] dark:text-[#7AA2FF]'
                  : 'bg-white hover:bg-[#E7E9F0] dark:bg-[#18171C] dark:hover:bg-[#23222A] border-[#18171C]/10 dark:border-white/[0.08] text-[#18171C] dark:text-[#F4F4F6]'
              }`}
            >
              <Music className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
              <span>Cântico</span>
            </button>

            <button
              type="button"
              onClick={handleSaveCustomAVText}
              disabled={!hasUnsavedAVChanges}
              className="min-h-[44px] px-3 rounded-lg bg-[#244437] hover:bg-[#1D372C] disabled:opacity-45 disabled:pointer-events-none text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>Salvar</span>
            </button>

            <button
              type="button"
              onClick={handleRestoreAVText}
              disabled={!canRestoreAVText}
              className="min-h-[44px] px-3 rounded-lg bg-white hover:bg-[#E7E9F0] dark:bg-[#18171C] dark:hover:bg-[#23222A] border border-[#18171C]/10 dark:border-white/[0.08] disabled:opacity-45 disabled:pointer-events-none text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
              <span>Restaurar</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAvSongPickerOpen(false);
                setAvSongSearch('');
                setAvPreviewArrangementId(null);
              }}
              aria-label="Fechar pré-visualização do texto"
              className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {avSongPickerOpen && (
          <div className="rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/12 dark:border-white/[0.1] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Music className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                <span className="font-display text-xs sm:text-sm font-bold text-[#18171C] dark:text-[#F4F4F6] truncate">
                  Selecionar cântico
                </span>
                <span className="text-[11px] font-medium tabular-nums text-[#18171C]/55 dark:text-[#F4F4F6]/55 shrink-0">
                  ({filteredAVSongs.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAvSongPickerOpen(false);
                  setAvSongSearch('');
                }}
                aria-label="Fechar lista de cânticos"
                className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/[0.06] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#18171C]/45 dark:text-[#F4F4F6]/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={avSongSearch}
                onChange={(e) => setAvSongSearch(e.target.value)}
                placeholder="Buscar por número ou tema..."
                aria-label="Buscar cântico por número ou tema"
                autoFocus
                className="w-full h-[44px] pl-9 pr-3 rounded-lg bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/12 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#2756CA]/40 text-base text-[#18171C] dark:text-[#F4F4F6]"
              />
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-[#18171C]/8 dark:divide-white/[0.06] rounded-lg border border-[#18171C]/8 dark:border-white/[0.06]">
              {filteredAVSongs.length === 0 ? (
                <p className="py-5 px-3 text-center text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                  Nenhum cântico encontrado.
                </p>
              ) : (
                filteredAVSongs.map(({ num, title }) => {
                  const formattedSong = `${num} — ${title}`;
                  const isCurrentSong =
                    activeAVFields.openingSong.trim() === formattedSong ||
                    activeAVFields.openingSong.trim().startsWith(`${num} —`);
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => {
                        if (item.isFromArrangement) {
                          updateTalkArrangement(item.id, {
                            openingSong: formattedSong,
                          });
                        }
                        if (
                          activeDraftForSource !== null ||
                          currentSavedCustomText !== null ||
                          !item.isFromArrangement
                        ) {
                          const baseText =
                            activeDraftForSource ??
                            currentSavedCustomText ??
                            avFormattedMessage;
                          const songLineRegex = /^(🎶 \*Cântico:\* ).*$/m;
                          const nextText = songLineRegex.test(baseText)
                            ? baseText.replace(
                                songLineRegex,
                                `$1${formattedSong}`
                              )
                            : baseText;
                          setAvDraftEdit({
                            sourceId: activeAVFields.sourceId,
                            text: nextText,
                          });
                        }
                        setJustSavedAVText(false);
                        setAvSongPickerOpen(false);
                        setAvSongSearch('');
                      }}
                      className={`w-full min-h-[44px] px-3 py-2 text-left flex items-center gap-2.5 transition-colors ${
                        isCurrentSong
                          ? 'bg-[#2756CA]/10 dark:bg-[#7AA2FF]/15 text-[#2756CA] dark:text-[#7AA2FF]'
                          : 'hover:bg-[#F4F4F6] dark:hover:bg-white/[0.05] text-[#18171C] dark:text-[#F4F4F6]'
                      }`}
                    >
                      <span className="font-display text-xs font-bold tabular-nums min-w-[34px] text-[#2756CA] dark:text-[#7AA2FF] shrink-0">
                        {num}
                      </span>
                      <span className="text-xs sm:text-sm truncate flex-1">
                        {title}
                      </span>
                      {isCurrentSong && (
                        <Check className="w-4 h-4 shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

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
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <textarea
          id={`av-preview-editor-${item.id}`}
          rows={14}
          value={displayedAVText}
          onChange={(e) => {
            setJustSavedAVText(false);
            setAvDraftEdit({
              sourceId: activeAVFields.sourceId,
              text: e.target.value,
            });
          }}
          aria-label="Texto editável para Áudio e Vídeo"
          className="w-full p-4 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#2756CA]/40 text-base font-sans leading-relaxed text-[#18171C] dark:text-[#F4F4F6] resize-y"
        />

        {item.hasMedia && playlistFiles.length > 0 && (
          <div className="p-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] space-y-2">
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
                  className="min-h-[44px] px-3 rounded-lg bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/10 text-[#18171C] dark:text-[#F4F4F6] font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                  <span>Baixar</span>
                </button>
              )}
            </div>

            {playlistFiles.length > 1 && (
              <div className="space-y-1">
                <label
                  htmlFor={`av-playlist-file-select-${item.id}`}
                  className="block text-[11px] font-medium text-[#18171C]/65 dark:text-[#F4F4F6]/65"
                >
                  Arquivo da pasta ({playlistFolderName})
                </label>
                <select
                  id={`av-playlist-file-select-${item.id}`}
                  value={resolvedPlaylistFile?.relativePath ?? ''}
                  onChange={(e) => setSelectedPlaylistPath(e.target.value)}
                  className="w-full min-w-0 h-[44px] px-3 rounded-lg bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                >
                  {playlistFiles.map((pf) => (
                    <option key={pf.relativePath} value={pf.relativePath}>
                      {pf.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {sharePlaylistFeedback && (
          <p className="text-xs font-medium text-[#244437] dark:text-[#5EC498] bg-[#244437]/10 dark:bg-[#244437]/25 border border-[#244437]/20 dark:border-[#5EC498]/25 rounded-xl px-3 py-2">
            {sharePlaylistFeedback}
          </p>
        )}

        <div className="flex">
          {item.hasMedia ? (
            <button
              type="button"
              onClick={handleSendTextAndPlaylist}
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Enviar no WhatsApp</span>
            </button>
          ) : (
            <a
              href={whatsappShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Enviar no WhatsApp</span>
            </a>
          )}
        </div>
      </div>
    );

    const renderWeeklySpeakerRow = (item: WeeklySpeakerEntry) => {
      if (avPreviewArrangementId === item.id) {
        return (
          <div key={item.id} className="py-3.5">
            {renderAVPreviewWindow(item)}
          </div>
        );
      }

      return (
        <div
          key={item.id}
          className="py-3.5 flex flex-col md:landscape:flex-row md:landscape:items-center lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-4 items-start">
            <div className="sm:col-span-4 lg:col-span-3 min-w-0 space-y-0.5">
              <p className="font-display text-xs sm:text-sm font-bold tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
                {formatBrazilianDateWithWeekday(item.dateISO)}
              </p>
              <p
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  item.type === 'incoming'
                    ? 'text-[#2756CA] dark:text-[#7AA2FF]'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70'
                }`}
              >
                {item.type === 'incoming' ? (
                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Home className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {item.type === 'incoming'
                    ? 'Orador Visitante'
                    : 'Orador Local'}
                </span>
              </p>
            </div>

            <div className="sm:col-span-8 lg:col-span-9 min-w-0 space-y-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6] break-words">
                  {item.speakerName || 'Orador a definir'}
                </p>
                {item.congregation && (
                  <>
                    <span className="text-xs text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                      ·
                    </span>
                    <p className="text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70 break-words">
                      {item.congregation}
                    </p>
                  </>
                )}
              </div>

              {(item.outlineNumber || item.themeTitle) && (
                <p className="text-xs sm:text-sm text-[#18171C]/90 dark:text-[#F4F4F6]/90 break-words">
                  {item.outlineNumber && (
                    <span className="font-display font-semibold tabular-nums text-[#2756CA] dark:text-[#7AA2FF] mr-1.5">
                      {item.themeTitle
                        ? `Nº ${item.outlineNumber} —`
                        : `Esboço nº ${item.outlineNumber}`}
                    </span>
                  )}
                  {item.themeTitle}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 pt-0.5">
                {item.scheduleNote && (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Horário: {item.scheduleNote}</span>
                    </span>
                    <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                      ·
                    </span>
                  </>
                )}

                <div className="inline-flex items-center gap-1 flex-wrap">
                  <Music className="w-3.5 h-3.5 shrink-0" />
                  {item.isFromArrangement ? (
                    editingSongId === item.id ? (
                      <div className="inline-flex items-center gap-1 flex-wrap">
                        <span>Cântico:</span>
                        <CatalogLookupInput
                          value={inlineSongValue}
                          onChange={(nextVal) => setInlineSongValue(nextVal)}
                          onSelectEntry={(num, title) =>
                            setInlineSongValue(`${num} — ${title}`)
                          }
                          catalog={songsCatalog}
                          kindLabel="Cânticos"
                          autoFocus
                          ariaLabel="Definir cântico manualmente"
                          placeholder="Ex: 118 ou tema"
                          onEscape={() => setEditingSongId(null)}
                          onCustomEnter={() => saveInlineSong(item.id)}
                          className="w-44 sm:w-56 h-[44px] px-2.5 rounded-lg bg-[#F4F4F6] dark:bg-[#111015] border border-[#2756CA]/40 text-base text-[#18171C] dark:text-[#F4F4F6]"
                        />
                        <button
                          type="button"
                          onClick={() => saveInlineSong(item.id)}
                          aria-label="Salvar cântico"
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#244437] dark:text-[#5EC498] hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingSongId(null)}
                          aria-label="Cancelar edição do cântico"
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#18171C]/50 dark:text-[#F4F4F6]/50 hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setEditingSongId(item.id);
                          setInlineSongValue(item.openingSong ?? '');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setEditingSongId(item.id);
                            setInlineSongValue(item.openingSong ?? '');
                          }
                        }}
                        title="Clique para definir ou editar o cântico manualmente"
                        className="min-h-[44px] inline-flex items-center cursor-pointer hover:text-[#2756CA] dark:hover:text-[#7AA2FF] transition-colors"
                      >
                        Cântico: {item.openingSong || 'A definir'}
                      </span>
                    )
                  ) : (
                    <span>Cântico: {item.openingSong || 'A definir'}</span>
                  )}
                </div>

                <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                  ·
                </span>
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Imagens JW Library: {item.hasMedia ? 'Sim' : 'Não'}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end md:landscape:self-center lg:self-center">
            <button
              type="button"
              onClick={() => void handleOpenAVPreviewForItem(item)}
              className="min-h-[44px] px-3.5 rounded-lg bg-[#2756CA]/10 hover:bg-[#2756CA]/18 dark:bg-[#7AA2FF]/15 dark:hover:bg-[#7AA2FF]/25 text-[#2756CA] dark:text-[#7AA2FF] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span>Aviso A/V</span>
            </button>
          </div>
        </div>
      );
    };

    return (
      <div className="space-y-5 min-w-0">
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

        <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#18171C]/10 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2 min-w-0">
              <Radio className="w-5 h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
              <span className="truncate">Áudio e Vídeo</span>
            </h2>
            {currentWeekRangeLabel && (
              <span className="text-xs sm:text-sm font-medium tabular-nums text-[#18171C]/65 dark:text-[#F4F4F6]/65 whitespace-nowrap">
                {currentWeekRangeLabel}
              </span>
            )}
          </div>

          <div className="p-4 sm:p-5">
            {currentWeekSpeakers.length === 0 &&
            currentWeekEvents.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2.5">
                <Radio className="w-9 h-9 text-[#18171C]/30 dark:text-[#F4F4F6]/30 mx-auto" />
                <div className="space-y-1">
                  <p className="font-display text-base font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                    Nenhum orador registrado para esta semana
                  </p>
                  {currentWeekRangeLabel && (
                    <p className="text-xs sm:text-sm text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                      Período exibido: {currentWeekRangeLabel}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {currentWeekEvents.length > 0 && (
                  <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.08]">
                    {currentWeekEvents.map((evt) => (
                      <div
                        key={evt.id}
                        className="py-3 first:pt-0 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start"
                      >
                        <div className="sm:col-span-4 lg:col-span-3 min-w-0 space-y-0.5">
                          <p className="font-display text-xs sm:text-sm font-bold tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
                            {evt.dateDisplay?.trim() ||
                              formatBrazilianDateWithWeekday(evt.dateISO)}
                          </p>
                          <p className="text-xs font-semibold text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                            Evento Especial
                          </p>
                        </div>
                        <div className="sm:col-span-8 lg:col-span-9 min-w-0 space-y-0.5">
                          <p className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6] break-words">
                            {evt.congregationCity}
                          </p>
                          {evt.talkNotes && (
                            <p className="text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70 break-words">
                              {evt.talkNotes}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {currentWeekSpeakers.length > 0 && (
                  <div
                    className={`divide-y divide-[#18171C]/10 dark:divide-white/[0.08] ${
                      currentWeekEvents.length > 0
                        ? 'pt-2 border-t border-[#18171C]/10 dark:border-white/[0.08]'
                        : ''
                    }`}
                  >
                    {currentWeekSpeakers.map((item) =>
                      renderWeeklySpeakerRow(item)
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  // ---------------- SEÇÃO 3: CONFIGURAÇÕES (ESBOÇOS E CÂNTICOS) ----------------
  return (
    <div className="space-y-5 min-w-0">
      <div className="flex justify-end w-full min-w-0">
        <div className="inline-flex flex-nowrap items-center gap-1 sm:gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none max-w-full overflow-x-auto">
          {(
            [
              { id: 'esbocos', label: 'Esboços', icon: BookOpen },
              { id: 'canticos', label: 'Cânticos', icon: Music },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = avPageTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAvPageTab(tab.id)}
                className={`min-h-[44px] px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors text-center whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#2756CA] text-white shadow-xs'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-white'
                      : 'text-[#2756CA] dark:text-[#7AA2FF]'
                  }`}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {avPageTab === 'esbocos' ? <OutlinesListPanel /> : <SongsListPanel />}
    </div>
  );
}
