export interface InvoiceHistoryRow {
  date: string;
  description: string;
  method: string;
  transactionRef: string;
  amountFormatted: string;
}

export interface InvoicePdfInput {
  invoiceNumber: string;
  issuedAt: string;
  bookingReference: string;
  customerName: string;
  customerEmail: string;
  retreatTitle: string;
  departureDate: string;
  paymentTypeLabel: string;
  amountPaidFormatted: string;
  paymentMethod: string;
  transactionReference: string;
  totalBookingFormatted: string;
  totalPaidToDateFormatted: string;
  remainingBalanceFormatted: string;
  paymentHistory: InvoiceHistoryRow[];
}

function sanitizePdfText(text: string): string {
  // Replace Euro sign with EUR for Type1 Helvetica ASCII compatibility
  return text
    .replace(/\u20AC/g, 'EUR ')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapLines(lines: string[], maxChars = 90): string[] {
  const result: string[] = [];
  for (const rawLine of lines) {
    if (!rawLine) {
      result.push('');
      continue;
    }
    const safe = sanitizePdfText(rawLine);
    const words = safe.split(' ');
    let current = '';
    for (const word of words) {
      if (current && `${current} ${word}`.length > maxChars) {
        result.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    result.push(current);
  }
  return result;
}

function buildInvoicePdfBuffer(lines: string[]): Buffer {
  const normalized = wrapLines(lines, 90);
  const pages: string[][] = [];
  for (let i = 0; i < normalized.length; i += 52) {
    pages.push(normalized.slice(i, i + 52));
  }
  if (pages.length === 0) pages.push(['']);

  const objects: string[] = [''];
  const pageIds = pages.map((_, index) => 5 + index * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';

  pages.forEach((page, index) => {
    const pageId = pageIds[index];
    const streamId = pageId + 1;
    const stream = page
      .map((line, row) => {
        const isHeader =
          line.startsWith('JUSTPREM') ||
          line.startsWith('PAYMENT DETAILS') ||
          line.startsWith('FINANCIAL SUMMARY') ||
          line.startsWith('PAYMENT HISTORY') ||
          line.startsWith('BILL TO');
        const font = isHeader ? '/F2 10 Tf' : '/F1 9.5 Tf';
        const escaped = line.replace(/([\\()])/g, '\\$1');
        return `BT ${font} 48 ${785 - row * 13.5} Td (${escaped}) Tj ET`;
      })
      .join('\n');
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`;
    objects[streamId] = `<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}\nendstream`;
  });

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = Buffer.byteLength(pdf, 'ascii');
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'ascii');
}

export function createInvoicePdf(input: InvoicePdfInput): Buffer {
  const divider = '------------------------------------------------------------------------------------------';
  const lines: string[] = [
    'JUSTPREM PILGRIMAGES & RETREATS | OFFICIAL PAYMENT INVOICE',
    'Vitthal Prem Travels LLP | connect@justprem.com | https://justprem.com',
    divider,
    `Invoice Number: ${input.invoiceNumber}`,
    `Issue Date (UTC): ${input.issuedAt}`,
    `Booking Reference: ${input.bookingReference}`,
    '',
    'BILL TO',
    `Customer Name: ${input.customerName}`,
    `Customer Email: ${input.customerEmail}`,
    `Retreat: ${input.retreatTitle}`,
    `Departure Date: ${input.departureDate}`,
    '',
    'PAYMENT DETAILS',
    `Payment Type: ${input.paymentTypeLabel}`,
    `Amount Paid: ${input.amountPaidFormatted}`,
    `Payment Method: ${input.paymentMethod}`,
    `Transaction Reference: ${input.transactionReference || 'Verified'}`,
    '',
    'FINANCIAL SUMMARY',
    `Total Booking Amount: ${input.totalBookingFormatted}`,
    `Total Paid to Date: ${input.totalPaidToDateFormatted}`,
    `Remaining Outstanding Balance: ${input.remainingBalanceFormatted}`,
    '',
  ];

  if (input.paymentHistory.length > 0) {
    lines.push('PAYMENT HISTORY');
    lines.push(divider);
    for (const item of input.paymentHistory) {
      lines.push(
        `${item.date} | ${item.description} | ${item.method} | Ref: ${item.transactionRef} | ${item.amountFormatted}`
      );
    }
    lines.push(divider);
  }

  lines.push('');
  lines.push('This is an electronically generated receipt for a verified payment.');
  lines.push('Thank you for travelling with JustPrem Pilgrimages & Retreats.');

  return buildInvoicePdfBuffer(lines);
}
