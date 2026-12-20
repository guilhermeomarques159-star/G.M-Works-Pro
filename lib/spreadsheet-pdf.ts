import { jsPDF } from 'jspdf';
import {
  SpeakerPerformanceRating,
  SpeakerSpreadsheetRow,
  TalkArrangementType,
} from './types';
import { formatBrazilianPhoneDisplay } from './phone-utils';

export type SpreadsheetPdfEntry =
  | { kindType: 'real'; dateISO: string; row: SpeakerSpreadsheetRow }
  | {
      kindType: 'skipped';
      dateISO: string;
      placeholder: { id: string; dateISO: string; year: number };
    };

export interface SpreadsheetPdfMonthBlock {
  monthIdx: number;
  monthLabel: string;
  entries: SpreadsheetPdfEntry[];
}

export interface ExportSpreadsheetPdfParams {
  year: number;
  scope: 'incoming_or_local' | 'outgoing';
  blocks: SpreadsheetPdfMonthBlock[];
  formatShortDate: (dateISO: string, customDisplay?: string) => string;
  resolveRowType: (row: SpeakerSpreadsheetRow) => TalkArrangementType;
}

const RATING_LABEL: Record<SpeakerPerformanceRating, string> = {
  acima_media: 'Acima da Média',
  bom: 'Bom',
  medio: 'Médio',
  ruim: 'Ruim',
};

const ARRANGEMENT_TYPE_SHORT: Record<TalkArrangementType, string> = {
  incoming: 'De Fora',
  outgoing: 'Saindo',
  local_home: 'Local',
};

function getThemeText(
  outlineNumber: string,
  themeTitle: string,
  fallbackDash = true
): string {
  const num = outlineNumber.trim();
  const title = themeTitle.trim();
  if (num && title) return `${num}. ${title}`;
  if (num) return `${num}.`;
  if (title) return title;
  return fallbackDash ? '—' : '';
}

function getCoordinatorFillRgb(
  rating?: SpeakerPerformanceRating
): { fill: [number, number, number]; text: [number, number, number] } | null {
  switch (rating) {
    case 'acima_media':
    case 'bom':
      return { fill: [0, 176, 80], text: [8, 28, 16] };
    case 'medio':
      return { fill: [255, 242, 0], text: [24, 23, 28] };
    case 'ruim':
      return { fill: [255, 45, 45], text: [255, 255, 255] };
    default:
      return null;
  }
}

export function exportSpreadsheetToPdf({
  year,
  scope,
  blocks,
  formatShortDate,
  resolveRowType,
}: ExportSpreadsheetPdfParams): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const contentWidth = pageWidth - margin * 2; // 277mm
  const bottomLimit = pageHeight - 12;
  const isOutgoingScope = scope === 'outgoing';

  // 6 colunas somando 277mm
  const colWidths = [22, 54, 42, 82, 30, 47] as const;
  const colStarts: number[] = [];
  let accX = margin;
  for (const w of colWidths) {
    colStarts.push(accX);
    accX += w;
  }

  const scopeLabel = isOutgoingScope
    ? 'Oradores Saindo'
    : 'Oradores de Fora / Local';

  // Banner principal do topo da primeira página
  let y = 10;
  const bannerHeight = 14;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(190, 198, 210);
  doc.rect(margin, y, contentWidth, bannerHeight, 'FD');

  const splitX = margin + contentWidth * (8 / 12);
  doc.line(splitX, y, splitX, y + bannerHeight);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(43, 87, 154);
  doc.text('Arranjo de Oradores', margin + (splitX - margin) / 2, y + 6.8, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 92, 110);
  doc.text(scopeLabel, margin + (splitX - margin) / 2, y + 11.4, {
    align: 'center',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(43, 87, 154);
  doc.text(String(year), splitX + (margin + contentWidth - splitX) / 2, y + 9.2, {
    align: 'center',
  });

  y += bannerHeight;

  const drawMonthHeader = (monthLabel: string, topY: number): number => {
    const headerHeight = 7.5;
    doc.setFillColor(35, 39, 48);
    doc.rect(margin, topY, contentWidth, headerHeight, 'F');

    doc.setDrawColor(95, 102, 118);
    for (let i = 1; i < colStarts.length; i++) {
      doc.line(colStarts[i], topY, colStarts[i], topY + headerHeight);
    }

    const headers = [
      monthLabel,
      'Congregação e Cidade',
      'Orador',
      'Tema do Discurso',
      'Oratória',
      isOutgoingScope ? '' : 'Coordenador e Arranjo',
    ];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    headers.forEach((label, idx) => {
      if (!label) return;
      doc.text(label, colStarts[idx] + colWidths[idx] / 2, topY + 5, {
        align: 'center',
      });
    });

    return topY + headerHeight;
  };

  const drawRowBorders = (topY: number, height: number, mergeAfterDate = false) => {
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, topY, contentWidth, height, 'S');
    if (mergeAfterDate) {
      doc.line(colStarts[1], topY, colStarts[1], topY + height);
    } else {
      for (let i = 1; i < colStarts.length; i++) {
        doc.line(colStarts[i], topY, colStarts[i], topY + height);
      }
    }
  };

  for (const block of blocks) {
    if (y + 16 > bottomLimit) {
      doc.addPage();
      y = 10;
    }

    y = drawMonthHeader(block.monthLabel, y);

    for (const entry of block.entries) {
      if (entry.kindType === 'skipped') {
        const rowHeight = 6.5;
        if (y + rowHeight > bottomLimit) {
          doc.addPage();
          y = drawMonthHeader(block.monthLabel, 10);
        }

        doc.setFillColor(255, 255, 255);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
        drawRowBorders(y, rowHeight, false);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(24, 23, 28);
        doc.text(
          formatShortDate(entry.placeholder.dateISO),
          colStarts[0] + colWidths[0] / 2,
          y + 4.4,
          { align: 'center' }
        );
        y += rowHeight;
        continue;
      }

      const { row } = entry;

      if (row.kind === 'event') {
        const eventText = row.talkNotes
          ? `${row.congregationCity} · ${row.talkNotes}`
          : row.congregationCity;
        const eventLines = doc.splitTextToSize(
          eventText || 'Evento',
          contentWidth - colWidths[0] - 6
        ) as string[];
        const rowHeight = Math.max(7.5, eventLines.length * 3.6 + 3.5);

        if (y + rowHeight > bottomLimit) {
          doc.addPage();
          y = drawMonthHeader(block.monthLabel, 10);
        }

        doc.setFillColor(234, 241, 255);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
        drawRowBorders(y, rowHeight, true);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(30, 63, 150);
        doc.text(
          formatShortDate(row.dateISO, row.dateDisplay),
          colStarts[0] + colWidths[0] / 2,
          y + rowHeight / 2 + 1.2,
          { align: 'center' }
        );

        const mergedCenterX = colStarts[1] + (contentWidth - colWidths[0]) / 2;
        const textStartY = y + (rowHeight - eventLines.length * 3.6) / 2 + 2.7;
        eventLines.forEach((line, idx) => {
          doc.text(line, mergedCenterX, textStartY + idx * 3.6, {
            align: 'center',
          });
        });

        y += rowHeight;
        continue;
      }

      // Talk row
      const shortDate = formatShortDate(row.dateISO, row.dateDisplay);
      const congLines = doc.splitTextToSize(
        row.congregationCity || '—',
        colWidths[1] - 3
      ) as string[];

      const rowType = resolveRowType(row);
      const speakerNameTrimmed = row.speakerName.trim();
      const speakerLines: string[] =
        !speakerNameTrimmed && rowType === 'outgoing'
          ? []
          : [
              ...(doc.splitTextToSize(
                speakerNameTrimmed || '—',
                colWidths[2] - 3
              ) as string[]),
              ARRANGEMENT_TYPE_SHORT[rowType],
            ];

      const isSpecial = row.specialTalkType
        ? row.specialTalkType !== 'public'
        : Boolean(row.highlightRow);
      const themePrefix = !isSpecial
        ? ''
        : row.specialTalkType === 'special_meeting'
          ? '[Reunião Especial] '
          : row.specialTalkType === 'convention_assembly'
            ? '[Congresso e Assembleia] '
            : row.specialTalkType === 'circuit_overseer_visit'
              ? '[Visita do Superintendente] '
              : '[Discurso Especial] ';
      const rawThemeText = getThemeText(
        row.outlineNumber,
        row.themeTitle,
        !row.talkNotes && !isSpecial
      );
      const themeMain = `${themePrefix}${rawThemeText}`.trim();
      const themeLines = themeMain
        ? (doc.splitTextToSize(themeMain, colWidths[3] - 4) as string[])
        : [];
      const talkNoteLines = row.talkNotes
        ? (doc.splitTextToSize(
            `Obs: ${row.talkNotes}`,
            colWidths[3] - 4
          ) as string[])
        : [];
      const totalThemeLines = themeLines.length + talkNoteLines.length;

      const isOutgoingLocalArrangement =
        !speakerNameTrimmed &&
        (row.talkNotes ?? '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .includes('feito arranjo local');
      const hideOratoriaCell =
        isOutgoingScope && (isSpecial || isOutgoingLocalArrangement);
      const oratoriaLabel = hideOratoriaCell
        ? ''
        : row.speakerRating
          ? RATING_LABEL[row.speakerRating]
          : 'Avaliar';

      const coordLines: { text: string; bold?: boolean }[] = [];
      if (!isOutgoingScope) {
        if (row.coordinatorName) {
          const wrapped = doc.splitTextToSize(
            row.coordinatorName,
            colWidths[5] - 3
          ) as string[];
          wrapped.forEach((l) => coordLines.push({ text: l, bold: true }));
        }
        if (row.coordinatorPhone) {
          const formatted = formatBrazilianPhoneDisplay(row.coordinatorPhone);
          const wrapped = doc.splitTextToSize(
            formatted,
            colWidths[5] - 3
          ) as string[];
          wrapped.forEach((l) => coordLines.push({ text: l }));
        }
        if (row.coordinatorArrangementText) {
          const wrapped = doc.splitTextToSize(
            row.coordinatorArrangementText,
            colWidths[5] - 3
          ) as string[];
          wrapped.forEach((l) => coordLines.push({ text: l }));
        }
        if (row.coordinatorNotes) {
          const wrapped = doc.splitTextToSize(
            row.coordinatorNotes,
            colWidths[5] - 3
          ) as string[];
          wrapped.forEach((l) => coordLines.push({ text: l }));
        }
      }

      const maxLines = Math.max(
        1,
        congLines.length,
        speakerLines.length,
        totalThemeLines,
        coordLines.length
      );
      const rowHeight = Math.max(7.5, maxLines * 3.55 + 3.2);

      if (y + rowHeight > bottomLimit) {
        doc.addPage();
        y = drawMonthHeader(block.monthLabel, 10);
      }

      // Row base fill (green highlight if special talk/meeting, else white)
      if (isSpecial) {
        doc.setFillColor(230, 244, 234);
      } else {
        doc.setFillColor(255, 255, 255);
      }
      doc.rect(margin, y, contentWidth, rowHeight, 'F');

      // Coordinator cell fill color (if not outgoing)
      const coordFill = !isOutgoingScope
        ? getCoordinatorFillRgb(row.coordinatorRating)
        : null;
      if (coordFill) {
        doc.setFillColor(coordFill.fill[0], coordFill.fill[1], coordFill.fill[2]);
        doc.rect(colStarts[5], y, colWidths[5], rowHeight, 'F');
      }

      drawRowBorders(y, rowHeight, false);

      // Col 1: Data
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(24, 23, 28);
      doc.text(shortDate, colStarts[0] + colWidths[0] / 2, y + rowHeight / 2 + 1.2, {
        align: 'center',
      });

      // Col 2: Congregação e Cidade
      const congStartY = y + (rowHeight - congLines.length * 3.55) / 2 + 2.6;
      congLines.forEach((line, idx) => {
        doc.text(line, colStarts[1] + colWidths[1] / 2, congStartY + idx * 3.55, {
          align: 'center',
        });
      });

      // Col 3: Orador + tipo
      const speakerStartY =
        y + (rowHeight - speakerLines.length * 3.55) / 2 + 2.6;
      speakerLines.forEach((line, idx) => {
        const isTypeTag = idx === speakerLines.length - 1;
        doc.setFont('helvetica', isTypeTag ? 'normal' : 'bold');
        doc.setFontSize(isTypeTag ? 6.8 : 7.8);
        doc.setTextColor(isTypeTag ? 105 : 24, isTypeTag ? 110 : 23, isTypeTag ? 120 : 28);
        doc.text(
          line,
          colStarts[2] + colWidths[2] / 2,
          speakerStartY + idx * 3.55,
          { align: 'center' }
        );
      });

      // Col 4: Tema do Discurso + notas
      const themeStartY =
        y + (rowHeight - totalThemeLines * 3.55) / 2 + 2.6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(24, 23, 28);
      themeLines.forEach((line, idx) => {
        doc.text(line, colStarts[3] + 2, themeStartY + idx * 3.55);
      });
      if (talkNoteLines.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.1);
        doc.setTextColor(39, 86, 202);
        talkNoteLines.forEach((line, idx) => {
          doc.text(
            line,
            colStarts[3] + 2,
            themeStartY + (themeLines.length + idx) * 3.55
          );
        });
      }

      // Col 5: Oratória
      if (oratoriaLabel) {
        doc.setFont('helvetica', row.speakerRating ? 'bold' : 'normal');
        doc.setFontSize(7.6);
        if (row.speakerRating === 'acima_media') {
          doc.setTextColor(26, 93, 58);
        } else if (row.speakerRating === 'bom') {
          doc.setTextColor(39, 86, 202);
        } else if (row.speakerRating === 'medio') {
          doc.setTextColor(139, 94, 26);
        } else if (row.speakerRating === 'ruim') {
          doc.setTextColor(185, 28, 28);
        } else {
          doc.setTextColor(130, 130, 140);
        }
        doc.text(
          oratoriaLabel,
          colStarts[4] + colWidths[4] / 2,
          y + rowHeight / 2 + 1.2,
          { align: 'center' }
        );
      }

      // Col 6: Coordenador e Arranjo
      if (!isOutgoingScope && coordLines.length > 0) {
        const coordStartY =
          y + (rowHeight - coordLines.length * 3.55) / 2 + 2.6;
        const textColor = coordFill ? coordFill.text : ([24, 23, 28] as const);
        doc.setTextColor(textColor[0], textColor[1], textColor[2]);
        coordLines.forEach((lineObj, idx) => {
          doc.setFont('helvetica', lineObj.bold ? 'bold' : 'normal');
          doc.setFontSize(lineObj.bold ? 7.6 : 7.1);
          doc.text(
            lineObj.text,
            colStarts[5] + colWidths[5] / 2,
            coordStartY + idx * 3.55,
            { align: 'center' }
          );
        });
      }

      y += rowHeight;
    }
  }

  // Rodapé com paginação em todas as páginas
  const totalPages = doc.getNumberOfPages();
  const generatedLabel = `Gerado em ${new Date().toLocaleDateString('pt-BR')}`;
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(130, 138, 150);
    doc.text(generatedLabel, margin, pageHeight - 5.5);
    doc.text(
      `Página ${page} de ${totalPages}`,
      pageWidth - margin,
      pageHeight - 5.5,
      { align: 'right' }
    );
  }

  const scopeSlug = isOutgoingScope ? 'saindo' : 'fora-local';
  doc.save(`planilha-oradores-${year}-${scopeSlug}.pdf`);
}
