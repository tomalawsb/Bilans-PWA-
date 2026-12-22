import { CALENDAR_MONTHS_PL, buildMonthKey, entriesForDate, entriesForYear, getHeatLevel, getHeatTone, getHeatValueForTone, splitMonthKey, summarizeDayActivity } from './calendar.js?v=3.0-2212261725';
import { formatScope } from './config.js?v=3.0-2212261725';
import { el } from './dom.js?v=3.0-2212261725';
import { formatMoney } from './money.js?v=3.0-2212261725';
import { summarize, summarizePayout } from './reports.js?v=3.0-2212261725';
import { state } from './state.js?v=3.0-2212261725';
import { downloadBlob, escapeHtml, reportError, showMessage } from './ui-common.js?v=3.0-2212261725';
import { getWeekday, todayISO } from './years.js?v=3.0-2212261725';

function canvasToBlob(canvas) {
  return new Promise(resolve => canvas.toBlob(blob => resolve(blob), 'image/png'));
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawText(ctx, text, x, y, options = {}) {
  const { size = 24, weight = 400, color = '#1f2933', align = 'left', baseline = 'top' } = options;
  ctx.font = `${weight} ${size}px system-ui, Segoe UI, Arial, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(String(text ?? ''), x, y);
}

function makeCalendarCanvas(mode = 'month') {
  const width = mode === 'year' ? 1800 : 1400;
  const height = mode === 'year' ? 2200 : 1100;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fbf8ef';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, 32, 32, width - 64, height - 64, 28);
  ctx.fill();

  if (mode === 'year') drawYearCalendarCanvas(ctx, width, height);
  else drawMonthCalendarCanvas(ctx, width, height);
  return canvas;
}

function drawMonthCalendarCanvas(ctx, width, height) {
  const { year, monthIndex } = splitMonthKey(state.calendarMonth);
  const monthPrefix = buildMonthKey(year, monthIndex);
  const monthEntries = state.allEntries.filter(entry => entry.entryDate?.startsWith(monthPrefix));
  const monthSummary = summarize(monthEntries);
  const title = `${CALENDAR_MONTHS_PL[monthIndex]} ${year}`;

  drawText(ctx, 'Portfel PRO — kalendarz miesięczny', 70, 70, { size: 30, weight: 800, color: '#7c4d00' });
  drawText(ctx, title, 70, 115, { size: 42, weight: 900 });
  drawText(ctx, `Wpisy: ${monthEntries.length} · Przychody ${formatMoney(monthSummary.income)} · Wydatki ${formatMoney(monthSummary.expense)} · Bilans ${formatMoney(monthSummary.balance)} · Wypłata ${formatMoney(summarizePayout(monthEntries).balance)}`, 70, 175, { size: 24, color: '#667085' });

  const weekdays = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Nd'];
  const gridX = 70;
  const gridY = 245;
  const gap = 12;
  const cellW = (width - 140 - gap * 6) / 7;
  const cellH = 112;

  weekdays.forEach((day, index) => drawText(ctx, day, gridX + index * (cellW + gap) + cellW / 2, gridY - 38, { size: 22, weight: 800, align: 'center', color: '#667085' }));

  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0);
  const leadingBlanks = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0).getDate();
  const today = todayISO();

  for (let day = 1; day <= daysInMonth; day += 1) {
    const index = leadingBlanks + day - 1;
    const col = index % 7;
    const row = Math.floor(index / 7);
    const x = gridX + col * (cellW + gap);
    const y = gridY + row * (cellH + gap);
    const dateISO = `${monthPrefix}-${String(day).padStart(2, '0')}`;
    const dayEntries = entriesForDate(dateISO);
    const daySummary = summarize(dayEntries);
    const hasEntries = dayEntries.length > 0;

    ctx.fillStyle = dateISO === today ? '#fff1c2' : hasEntries ? '#fff8e6' : '#ffffff';
    ctx.strokeStyle = dateISO === state.selectedCalendarDate ? '#7c4d00' : '#e6ddcc';
    ctx.lineWidth = dateISO === state.selectedCalendarDate ? 4 : 2;
    drawRoundedRect(ctx, x, y, cellW, cellH, 16);
    ctx.fill();
    ctx.stroke();

    drawText(ctx, day, x + 16, y + 14, { size: 28, weight: 900 });
    if (hasEntries) {
      drawText(ctx, `${dayEntries.length} wpis${dayEntries.length === 1 ? '' : 'y'}`, x + 16, y + 50, { size: 18, color: '#667085' });
      drawText(ctx, formatMoney(daySummary.balance), x + 16, y + 76, { size: 18, weight: 800, color: daySummary.balance >= 0 ? '#067647' : '#b42318' });
    } else {
      drawText(ctx, '—', x + 16, y + 58, { size: 22, color: '#98a2b3' });
    }
  }

  const generated = `Wygenerowano: ${new Date().toLocaleString('pl-PL')}`;
  drawText(ctx, generated, 70, height - 88, { size: 18, color: '#667085' });
}

function drawYearCalendarCanvas(ctx, width, height) {
  const year = Number(state.calendarYear) || Number(todayISO().slice(0, 4));
  const yearEntries = entriesForYear(year);
  const yearSummary = summarize(yearEntries);
  const entriesByDate = new Map();

  yearEntries.forEach(entry => {
    if (!entriesByDate.has(entry.entryDate)) entriesByDate.set(entry.entryDate, []);
    entriesByDate.get(entry.entryDate).push(entry);
  });

  let maxActivity = 0;
  let maxIncome = 0;
  let maxExpense = 0;
  const activityByDate = new Map();
  entriesByDate.forEach((items, dateKey) => {
    const data = summarizeDayActivity(items);
    activityByDate.set(dateKey, data);
    if (data.activity > maxActivity) maxActivity = data.activity;
    if (data.income > maxIncome) maxIncome = data.income;
    if (data.expense > maxExpense) maxExpense = data.expense;
  });

  drawText(ctx, 'Portfel PRO — kalendarz roczny', 70, 70, { size: 30, weight: 800, color: '#7c4d00' });
  drawText(ctx, `Rok ${year}`, 70, 115, { size: 42, weight: 900 });
  drawText(ctx, `Wpisy: ${yearEntries.length} · Przychody ${formatMoney(yearSummary.income)} · Wydatki ${formatMoney(yearSummary.expense)} · Bilans ${formatMoney(yearSummary.balance)} · Wypłata ${formatMoney(summarizePayout(yearEntries).balance)}`, 70, 175, { size: 24, color: '#667085' });

  const startX = 70;
  const startY = 255;
  const cardW = (width - 140 - 2 * 28) / 3;
  const cardH = 430;
  const gapX = 28;
  const gapY = 36;
  const heatColorsIncome = ['#ffffff', '#edf7ef', '#cfe9d4', '#9fd0ab', '#69ad7b', '#34794a'];
  const heatColorsExpense = ['#ffffff', '#fff1f0', '#ffd8d2', '#fda29b', '#f97066', '#b42318'];

  for (let monthIndex = 0; monthIndex < 12; monthIndex += 1) {
    const col = monthIndex % 3;
    const row = Math.floor(monthIndex / 3);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);
    const monthPrefix = buildMonthKey(year, monthIndex);
    const monthEntries = yearEntries.filter(entry => entry.entryDate?.startsWith(monthPrefix));
    const monthSummary = summarize(monthEntries);

    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = '#e6ddcc';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, x, y, cardW, cardH, 18);
    ctx.fill();
    ctx.stroke();

    drawText(ctx, CALENDAR_MONTHS_PL[monthIndex], x + 20, y + 18, { size: 26, weight: 900 });
    drawText(ctx, `Wpisy: ${monthEntries.length} · ${formatMoney(monthSummary.balance)}`, x + 20, y + 55, { size: 16, color: monthSummary.balance >= 0 ? '#067647' : '#b42318' });

    const daySize = 38;
    const dayGap = 6;
    const daysStartX = x + 20;
    const daysStartY = y + 100;
    ['P','W','Ś','C','P','S','N'].forEach((label, i) => drawText(ctx, label, daysStartX + i * (daySize + dayGap) + daySize / 2, daysStartY - 28, { size: 14, weight: 800, align: 'center', color: '#667085' }));

    const firstDay = new Date(year, monthIndex, 1, 12, 0, 0);
    const leadingBlanks = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0).getDate();

    for (let day = 1; day <= daysInMonth; day += 1) {
      const index = leadingBlanks + day - 1;
      const dCol = index % 7;
      const dRow = Math.floor(index / 7);
      const dx = daysStartX + dCol * (daySize + dayGap);
      const dy = daysStartY + dRow * (daySize + dayGap);
      const dateISO = `${monthPrefix}-${String(day).padStart(2, '0')}`;
      const data = activityByDate.get(dateISO) || { income: 0, expense: 0, balance: 0, activity: 0, count: 0 };
      const tone = getHeatTone(data);
      const value = getHeatValueForTone(data, tone);
      const maxValue = tone === 'income' ? maxIncome : tone === 'expense' ? maxExpense : maxActivity;
      const level = getHeatLevel(value, maxValue);
      const palette = tone === 'expense' ? heatColorsExpense : heatColorsIncome;

      ctx.fillStyle = palette[level] || palette[0];
      ctx.strokeStyle = dateISO === todayISO() ? '#7c4d00' : '#e6ddcc';
      ctx.lineWidth = dateISO === todayISO() ? 3 : 1;
      drawRoundedRect(ctx, dx, dy, daySize, daySize, 9);
      ctx.fill();
      ctx.stroke();
      drawText(ctx, day, dx + daySize / 2, dy + daySize / 2, { size: 15, weight: data.count ? 900 : 500, align: 'center', baseline: 'middle', color: '#1f2933' });
    }
  }

  drawText(ctx, `Wygenerowano: ${new Date().toLocaleString('pl-PL')}`, 70, height - 80, { size: 18, color: '#667085' });
}

export async function exportCalendarPng(mode) {
  const canvas = makeCalendarCanvas(mode);
  const blob = await canvasToBlob(canvas);
  if (!blob) throw new Error('Nie udało się utworzyć pliku PNG.');
  const namePart = mode === 'year' ? `rok-${state.calendarYear}` : `miesiac-${state.calendarMonth}`;
  const fileName = `bilans-kalendarz-${namePart}.png`;
  const saved = await downloadBlob(blob, fileName);
  showMessage(saved.method === 'share'
    ? `Kalendarz zapisany/udostępniony: ${fileName}.`
    : `Przygotowano kalendarz ${fileName} — sprawdź powiadomienie o pobraniu, plik w folderze Pobrane.`);
}

function getCalendarPrintEntries(mode = 'month') {
  const isYear = mode === 'year';
  const entries = isYear
    ? entriesForYear(state.calendarYear)
    : state.allEntries.filter(entry => entry.entryDate?.startsWith(state.calendarMonth));
  return [...entries].sort((a, b) => {
    const dateCompare = String(a.entryDate || '').localeCompare(String(b.entryDate || ''));
    if (dateCompare) return dateCompare;
    const typeCompare = String(b.entryType || '').localeCompare(String(a.entryType || ''));
    if (typeCompare) return typeCompare;
    return String(a.description || '').localeCompare(String(b.description || ''), 'pl');
  });
}

function buildPrintableEntriesTable(entries) {
  if (!entries.length) return '<section class="print-details"><h2>Szczegółowe wpisy</h2><p>Brak wpisów w wybranym zakresie.</p></section>';

  const rows = entries.map(entry => {
    const amountClass = entry.entryType === 'przychód' ? 'amount-income' : 'amount-expense';
    const sign = entry.entryType === 'przychód' ? '+' : '-';
    const amount = `${sign}${formatMoney(Math.abs(Number(entry.amount || 0)))}`;
    return `
      <tr>
        <td>${escapeHtml(entry.entryDate || '')}</td>
        <td>${escapeHtml(getWeekday(entry.entryDate || '') || '')}</td>
        <td>${escapeHtml(entry.entryType || '')}</td>
        <td>${escapeHtml(formatScope(entry.scope || ''))}</td>
        <td>${escapeHtml(entry.category || '')}</td>
        <td>${escapeHtml(entry.description || '')}</td>
        <td class="${amountClass}">${escapeHtml(amount)}</td>
        <td>${escapeHtml(entry.paymentMethod || '')}</td>
        <td>${escapeHtml(Array.isArray(entry.tags) ? entry.tags.join(', ') : String(entry.tags || ''))}</td>
      </tr>`;
  }).join('');

  return `
    <section class="print-details">
      <h2>Szczegółowe wpisy</h2>
      <table>
        <thead>
          <tr>
            <th>Data</th><th>Dzień</th><th>Typ</th><th>Rodzaj</th><th>Kategoria</th><th>Opis</th><th>Kwota</th><th>Płatność</th><th>Tagi</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`;
}

function buildPrintableCalendarHtml(mode = 'month') {
  const isYear = mode === 'year';
  const title = isYear ? `Kalendarz roczny ${state.calendarYear}` : `Kalendarz miesięczny ${state.calendarMonth}`;
  const printEntries = getCalendarPrintEntries(mode);
  const summary = summarize(printEntries);
  const payout = summarizePayout(printEntries);
  const body = isYear ? el.yearCalendarGrid.innerHTML : el.calendarGrid.innerHTML;
  const extra = isYear ? el.yearTopDays.innerHTML : el.calendarDayDetails.innerHTML;
  const detailsTable = buildPrintableEntriesTable(printEntries);

  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    body{font-family:Arial,sans-serif;color:#1f2933;margin:24px;background:#fff;font-size:12px} h1{margin:0 0 8px;font-size:28px} h2{margin:22px 0 10px;font-size:20px}.meta{color:#667085;margin-bottom:18px}.calendar-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:8px}.calendar-day,.year-day{border:1px solid #ddd;border-radius:8px;background:#fff;padding:8px;min-height:82px;text-align:left}.calendar-day-number{font-weight:700}.calendar-weekdays{display:grid;grid-template-columns:repeat(7,1fr);gap:8px;font-weight:700;color:#667085;margin-bottom:8px}.year-calendar-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.year-month-card{border:1px solid #ddd;border-radius:12px;padding:10px;break-inside:avoid}.year-month-days,.mini-weekdays{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}.year-day{min-height:26px;padding:4px;text-align:center}.heat-level-0{background:#fff}.heat-tone-income.heat-level-1{background:#edf7ef}.heat-tone-income.heat-level-2{background:#cfe9d4}.heat-tone-income.heat-level-3{background:#9fd0ab}.heat-tone-income.heat-level-4{background:#69ad7b}.heat-tone-income.heat-level-5{background:#34794a;color:#fff}.heat-tone-expense.heat-level-1{background:#fff1f0}.heat-tone-expense.heat-level-2{background:#ffd8d2}.heat-tone-expense.heat-level-3{background:#fda29b}.heat-tone-expense.heat-level-4{background:#f97066}.heat-tone-expense.heat-level-5{background:#b42318;color:#fff}.amount-income{color:#067647;font-weight:700}.amount-expense{color:#b42318;font-weight:700}button{font:inherit;color:inherit}.is-empty{visibility:hidden}.print-details{margin-top:20px;break-before:auto}.print-details table{width:100%;border-collapse:collapse}.print-details th,.print-details td{border:1px solid #ddd;padding:5px 6px;vertical-align:top}.print-details th{background:#f8fafc;text-align:left}.print-details td:nth-child(6){min-width:160px}.no-print{margin-top:18px;padding:10px 14px;border:1px solid #999;border-radius:8px;background:#fff;cursor:pointer}@page{size:${isYear ? 'A4 landscape' : 'A4 portrait'};margin:10mm}@media print{body{margin:0}.no-print{display:none!important}.print-details{break-before:page}.year-month-card,.calendar-day,tr{break-inside:avoid}}
  </style></head><body><h1>${escapeHtml(title)}</h1><div class="meta">Wpisy: ${printEntries.length} · Przychody ${formatMoney(summary.income)} · Wydatki ${formatMoney(summary.expense)} · Bilans ${formatMoney(summary.balance)} · Wypłata ${formatMoney(payout.balance)} · wygenerowano ${new Date().toLocaleString('pl-PL')}</div>${isYear ? '' : '<div class="calendar-weekdays"><span>Pon</span><span>Wt</span><span>Śr</span><span>Czw</span><span>Pt</span><span>Sob</span><span>Nd</span></div>'}<main class="${isYear ? 'year-calendar-grid' : 'calendar-grid'}">${body}</main><section>${extra}</section>${detailsTable}<button class="no-print" onclick="window.print()">Drukuj / Zapisz jako PDF</button><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),500));<\/script></body></html>`;
}

function printCalendarHtmlInIframe(html) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const frameWindow = iframe.contentWindow;
  const frameDocument = frameWindow?.document;
  if (!frameWindow || !frameDocument) throw new Error('Nie udało się utworzyć awaryjnego widoku PDF.');
  frameDocument.open();
  frameDocument.write(html);
  frameDocument.close();
  window.setTimeout(() => {
    try {
      frameWindow.focus();
      frameWindow.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 1500);
    }
  }, 500);
}

export function printCalendarPdf(mode) {
  const html = buildPrintableCalendarHtml(mode);
  const printWindow = window.open('', '_blank', 'width=1200,height=900');
  if (!printWindow) {
    try {
      printCalendarHtmlInIframe(html);
      showMessage('Otworzono awaryjny widok PDF. Wybierz „Zapisz jako PDF”.');
    } catch (error) {
      showMessage(error.message || 'Przeglądarka zablokowała eksport PDF. Zezwól na wyskakujące okna dla tej aplikacji.', 'error');
    }
    return;
  }

  try {
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    showMessage('Otworzono szczegółowy widok PDF/drukowania. Wybierz „Zapisz jako PDF”.');
  } catch (error) {
    try {
      printWindow.close();
    } catch (error) { reportError('print:printCalendarPdf', error, { silent: true }); }
    try {
      printCalendarHtmlInIframe(html);
      showMessage('Otworzono awaryjny widok PDF. Wybierz „Zapisz jako PDF”.');
    } catch (fallbackError) {
      showMessage(fallbackError.message || error.message || 'Nie udało się otworzyć eksportu PDF.', 'error');
    }
  }
}