import { jsPDF } from 'jspdf';
import { CompletedMeetingReport } from './types';
import { formatCountdown, formatElapsedForward } from './timer-utils';

function sanitizeFileSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function drawReportSection(
  doc: jsPDF,
  report: CompletedMeetingReport,
  startOnNewPage: boolean
): void {
  if (startOnNewPage) {
    doc.addPage();
  }

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Header Banner
  doc.setFillColor(18, 22, 26);
  doc.rect(0, 0, pageWidth, 30, 'F');

  doc.setFillColor(16, 185, 129);
  doc.rect(0, 29, pageWidth, 1.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('G.M Works Pro', margin, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text('Relatório de Cronometragem da Reunião', margin, 21);

  const generatedDate = new Date(report.completedAt).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  doc.setFontSize(9);
  doc.text(`Finalizada em ${generatedDate}`, pageWidth - margin, 21, {
    align: 'right',
  });

  // Meeting Title & Date Label
  let y = 40;
  const typeLabel =
    report.type === 'midweek'
      ? 'Reunião do Meio de Semana'
      : 'Reunião do Fim de Semana';

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(typeLabel, margin, y);

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(75, 85, 99);
  const dateLines = doc.splitTextToSize(report.dateLabel, contentWidth);
  doc.text(dateLines, margin, y);
  y += dateLines.length * 5;

  if (report.meetingDay || report.meetingStartTime) {
    const scheduleParts = [
      report.meetingDay,
      report.meetingStartTime ? `às ${report.meetingStartTime}` : '',
    ].filter(Boolean);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(39, 86, 202);
    doc.text(`Dia e Horário da Reunião: ${scheduleParts.join(' ')}`, margin, y + 1);
    y += 5;
  }

  y += 4;

  // Summary Cards Row
  const totalDiff = report.totalActualSeconds - report.totalPlannedSeconds;
  const diffPrefix = totalDiff > 0 ? '+' : '';
  const totalClockText = formatElapsedForward(
    report.totalMeetingClockSeconds ?? report.totalActualSeconds,
    true
  );
  const plannedText = formatCountdown(report.totalPlannedSeconds);
  const actualPartsText = formatCountdown(report.totalActualSeconds);
  const balanceText = `${diffPrefix}${formatCountdown(totalDiff)}`;

  const cardGap = 3;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  const cardHeight = 17;

  const summaryCards = [
    { label: 'Duração Total', value: totalClockText, accent: false },
    { label: 'Tempo Previsto', value: plannedText, accent: false },
    { label: 'Real das Partes', value: actualPartsText, accent: false },
    {
      label: 'Saldo Final',
      value: balanceText,
      accent: true,
      overtime: totalDiff > 60,
    },
  ];

  summaryCards.forEach((card, idx) => {
    const x = margin + idx * (cardWidth + cardGap);
    doc.setFillColor(245, 247, 250);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, cardWidth, cardHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 3, y + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    if (card.accent) {
      if (card.overtime) {
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setTextColor(5, 150, 105);
      }
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(card.value, x + 3, y + 13);
  });

  y += cardHeight + 9;

  // Table Header
  const colParteX = margin + 2;
  const colDesignadoX = margin + 82;
  const colPrevistoX = pageWidth - margin - 46;
  const colRealX = pageWidth - margin - 24;
  const colSaldoX = pageWidth - margin - 2;

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(24, 24, 27);
    doc.rect(margin, topY, contentWidth, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Parte', colParteX, topY + 5.5);
    doc.text('Designado', colDesignadoX, topY + 5.5);
    doc.text('Previsto', colPrevistoX, topY + 5.5, { align: 'right' });
    doc.text('Real', colRealX, topY + 5.5, { align: 'right' });
    doc.text('Saldo', colSaldoX, topY + 5.5, { align: 'right' });
    return topY + 8;
  };

  y = drawTableHeader(y);

  // Table Rows
  report.parts.forEach((part, index) => {
    const titleLines = doc.splitTextToSize(part.title, 76);
    const assigneeFull = part.assistant
      ? `${part.assignee} · ${part.assistant}`
      : part.assignee;
    const assigneeLines = doc.splitTextToSize(assigneeFull, 48);

    const lineCount = Math.max(titleLines.length, assigneeLines.length);
    const rowHeight = Math.max(8.5, lineCount * 4.4 + 4);

    if (y + rowHeight > pageHeight - 16) {
      doc.addPage();
      y = drawTableHeader(16);
    }

    if (index % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, rowHeight, 'F');
    }

    doc.setDrawColor(229, 231, 235);
    doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);

    const textY = y + 5.2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(17, 24, 39);
    doc.text(titleLines, colParteX, textY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(75, 85, 99);
    doc.text(assigneeLines, colDesignadoX, textY);

    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(55, 65, 81);
    doc.text(formatCountdown(part.plannedSeconds), colPrevistoX, textY, {
      align: 'right',
    });

    doc.setFont('courier', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text(formatCountdown(part.actualSeconds), colRealX, textY, {
      align: 'right',
    });

    const diff = part.actualSeconds - part.plannedSeconds;
    const sign = diff > 0 ? '+' : '';
    if (diff > 15) {
      doc.setTextColor(220, 38, 38);
    } else {
      doc.setTextColor(5, 150, 105);
    }
    doc.text(`${sign}${formatCountdown(diff)}`, colSaldoX, textY, {
      align: 'right',
    });

    y += rowHeight;
  });

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Gerado por G.M Works Pro',
    margin,
    pageHeight - 8
  );
}

export function exportReportToPdf(report: CompletedMeetingReport): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  drawReportSection(doc, report, false);

  const typeSlug =
    report.type === 'midweek' ? 'meio-de-semana' : 'fim-de-semana';
  const dateSlug = sanitizeFileSlug(report.dateLabel) || 'reuniao';
  doc.save(`relatorio-${typeSlug}-${dateSlug}.pdf`);
}

export function exportAllReportsToPdf(reports: CompletedMeetingReport[]): void {
  if (reports.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  reports.forEach((rep, idx) => {
    drawReportSection(doc, rep, idx > 0);
  });

  const dateStr = new Date().toISOString().slice(0, 10);
  doc.save(`historico-relatorios-gm-works-pro-${dateStr}.pdf`);
}
