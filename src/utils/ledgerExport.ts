import type { Split } from '../api/types';
import type { PersonalPairwiseBalancesResult } from './pairwiseNetting';
import { triggerHaptic } from './haptics';
import { formatCurrency } from './formatters';

export interface ExportTransactionItem {
    id: string;
    description: string;
    category: string;
    amount: number;
    originalAmount?: number;
    currency?: string;
    nativeCurrency?: string;
    timestamp?: string;
    type?: 'PERSONAL' | 'SPLIT' | string;
    paidBy?: string;
    totalBill?: number;
}

export interface LedgerExportOptions {
    roomName: string;
    activePerson: string;
    items: ExportTransactionItem[];
    activeSplits?: Split[];
    pairwiseBalances?: PersonalPairwiseBalancesResult | null;
    nativeCurrency?: string;
}

/**
 * Accurately calculates a person's individual consumption share in a split.
 */
export function getPersonShareInSplit(split: Split, person: string): number {
    if (!person || !split) return 0;
    const lowerPerson = person.toLowerCase().trim();
    const isParticipant = split.participants?.some((p) => p.toLowerCase() === lowerPerson);
    const isPayer = split.paidBy?.toLowerCase() === lowerPerson;

    if (!isParticipant && !isPayer) return 0;

    // Check if there is an explicit settlement where person owes money for this split
    const mySettlement = split.settlements?.find((s) => s.from.toLowerCase() === lowerPerson);
    if (mySettlement) {
        return mySettlement.amount;
    }

    if (isPayer && split.settlements && split.settlements.length > 0) {
        const othersOwe = split.settlements
            .filter((s) => s.to.toLowerCase() === lowerPerson)
            .reduce((sum, s) => sum + s.amount, 0);
        const otherContributions = split.contributions
            ? split.contributions
                  .filter((c) => c.person.toLowerCase() !== lowerPerson)
                  .reduce((sum, c) => sum + c.amount, 0)
            : 0;
        return Math.max(
            0,
            Math.round((split.totalAmount - othersOwe - otherContributions) * 100) / 100
        );
    }

    const count = split.participants?.length || 1;
    return Math.round((split.totalAmount / count) * 100) / 100;
}

/**
 * Escapes text for RFC-4180 compliant CSV.
 */
function escapeCsv(val: unknown): string {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

function buildExportFilename(roomName: string, extension: 'csv' | 'pdf'): string {
    const dateSlug = new Date().toISOString().slice(0, 10);
    const cleanRoomSlug = (roomName || 'trip')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return `splitnest_${cleanRoomSlug || 'trip'}_${dateSlug}.${extension}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 10000);
}

/**
 * Generates and downloads an RFC-4180 CSV ledger of transactions.
 */
export function exportToCsv({
    roomName,
    activePerson,
    items,
    nativeCurrency = 'INR',
}: LedgerExportOptions): void {
    triggerHaptic('medium');
    const headers = [
        'Date & Time',
        'Type',
        'Description',
        'Category',
        'Paid By',
        'Logged Currency',
        'Original Amount',
        `Total Bill (${nativeCurrency})`,
        `Your Share (${nativeCurrency})`,
    ];

    const rows = items.map((item) => {
        const loggedCurr = item.currency || item.nativeCurrency || nativeCurrency;
        const origAmt =
            item.originalAmount !== undefined ? item.originalAmount : item.amount;
        return [
            escapeCsv(item.timestamp || ''),
            escapeCsv(item.type === 'SPLIT' ? 'Group Split' : 'Personal Direct'),
            escapeCsv(item.description),
            escapeCsv(item.category || 'General'),
            escapeCsv(item.paidBy || activePerson),
            escapeCsv(loggedCurr),
            escapeCsv(origAmt),
            escapeCsv(item.totalBill !== undefined ? item.totalBill : item.amount),
            escapeCsv(item.amount),
        ];
    });

    const csvContent = ['\uFEFF' + headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, buildExportFilename(roomName, 'csv'));
}

// ============================================================================
// Direct Client-Side A4 PDF Generator (Canvas -> JPEG Pages -> PDF 1.4 Binary)
// ============================================================================

const PDF_PAGE_W = 1240; // A4 @ 150 DPI
const PDF_PAGE_H = 1754;
const PDF_MARGIN_X = 64;
const PDF_CONTENT_W = PDF_PAGE_W - PDF_MARGIN_X * 2;
const PDF_TOP_Y = 64;
const PDF_BOTTOM_Y = 1656;
const PDF_FONT_SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const PDF_FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fillStyle?: string,
    strokeStyle?: string,
    lineWidth = 1.5
): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();

    if (fillStyle) {
        ctx.fillStyle = fillStyle;
        ctx.fill();
    }
    if (strokeStyle) {
        ctx.lineWidth = lineWidth;
        ctx.strokeStyle = strokeStyle;
        ctx.stroke();
    }
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 4): string[] {
    const clean = (text || '').trim();
    if (!clean) return [];
    const words = clean.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
        } else if (!current) {
            // Single oversized token: clamp with ellipsis
            let truncated = word;
            while (truncated.length > 1 && ctx.measureText(`${truncated}…`).width > maxWidth) {
                truncated = truncated.slice(0, -1);
            }
            lines.push(truncated.length < word.length ? `${truncated}…` : word);
            current = '';
        } else {
            lines.push(current);
            current = word;
        }
        if (lines.length >= maxLines) break;
    }

    if (current && lines.length < maxLines) {
        lines.push(current);
    } else if (current && lines.length === maxLines) {
        const lastIdx = lines.length - 1;
        let last = lines[lastIdx];
        while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
            last = last.slice(0, -1);
        }
        lines[lastIdx] = `${last}…`;
    }

    return lines;
}

function createPageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    const canvas = document.createElement('canvas');
    canvas.width = PDF_PAGE_W;
    canvas.height = PDF_PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('Canvas 2D context unavailable');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PDF_PAGE_W, PDF_PAGE_H);
    ctx.textBaseline = 'top';
    return { canvas, ctx };
}

function decodeBase64ToBytes(base64: string): Uint8Array {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

/**
 * Encodes high-resolution A4 JPEG canvas pages into a standards-compliant PDF 1.4 binary Uint8Array.
 */
function buildPdfFromJpegPages(
    jpegPages: { bytes: Uint8Array; width: number; height: number }[]
): Uint8Array {
    const encoder = new TextEncoder();
    const chunks: Uint8Array[] = [];
    let currentOffset = 0;

    const pushBytes = (bytes: Uint8Array) => {
        chunks.push(bytes);
        currentOffset += bytes.length;
    };

    const pushAscii = (str: string) => {
        pushBytes(encoder.encode(str));
    };

    const pageCount = jpegPages.length;
    const totalObjects = 2 + pageCount * 3;
    const offsets: number[] = new Array(totalObjects + 1).fill(0);

    // PDF Header + binary comment bytes
    pushAscii('%PDF-1.4\n');
    pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    // Object 1: Catalog
    offsets[1] = currentOffset;
    pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Object 2: Pages tree
    const kidRefs: string[] = [];
    for (let i = 0; i < pageCount; i++) {
        kidRefs.push(`${3 + i * 3} 0 R`);
    }
    offsets[2] = currentOffset;
    pushAscii(`2 0 obj\n<< /Type /Pages /Kids [${kidRefs.join(' ')}] /Count ${pageCount} >>\nendobj\n`);

    // Objects 3..N: Page + Content Stream + JPEG Image XObject
    for (let i = 0; i < pageCount; i++) {
        const pageObjId = 3 + i * 3;
        const contentObjId = 4 + i * 3;
        const imageObjId = 5 + i * 3;
        const { bytes, width, height } = jpegPages[i];

        offsets[pageObjId] = currentOffset;
        pushAscii(
            `${pageObjId} 0 obj\n` +
                `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] ` +
                `/Resources << /XObject << /Im0 ${imageObjId} 0 R >> >> ` +
                `/Contents ${contentObjId} 0 R >>\nendobj\n`
        );

        const streamCmd = 'q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n';
        offsets[contentObjId] = currentOffset;
        pushAscii(
            `${contentObjId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`
        );

        offsets[imageObjId] = currentOffset;
        pushAscii(
            `${imageObjId} 0 obj\n` +
                `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
                `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\n` +
                `stream\n`
        );
        pushBytes(bytes);
        pushAscii('\nendstream\nendobj\n');
    }

    // XREF table (every entry strictly 20 bytes)
    const xrefStart = currentOffset;
    pushAscii(`xref\n0 ${totalObjects + 1}\n`);
    pushAscii('0000000000 65535 f \n');
    for (let id = 1; id <= totalObjects; id++) {
        const paddedOffset = String(offsets[id]).padStart(10, '0');
        pushAscii(`${paddedOffset} 00000 n \n`);
    }

    pushAscii(
        `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
    );

    const output = new Uint8Array(currentOffset);
    let pos = 0;
    for (const chunk of chunks) {
        output.set(chunk, pos);
        pos += chunk.length;
    }
    return output;
}

function drawTableHeader(ctx: CanvasRenderingContext2D, y: number): number {
    const h = 44;
    drawRoundedRect(ctx, PDF_MARGIN_X, y, PDF_CONTENT_W, h, 8, '#f1f5f9');
    ctx.beginPath();
    ctx.moveTo(PDF_MARGIN_X, y + h);
    ctx.lineTo(PDF_MARGIN_X + PDF_CONTENT_W, y + h);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = `700 15px ${PDF_FONT_SANS}`;
    const textY = y + 14;
    ctx.textAlign = 'left';
    ctx.fillText('DATE', PDF_MARGIN_X + 16, textY);
    ctx.fillText('TYPE', PDF_MARGIN_X + 168, textY);
    ctx.fillText('DESCRIPTION', PDF_MARGIN_X + 298, textY);
    ctx.fillText('CATEGORY', PDF_MARGIN_X + 748, textY);
    ctx.textAlign = 'right';
    ctx.fillText('YOUR SHARE', PDF_MARGIN_X + PDF_CONTENT_W - 16, textY);
    ctx.textAlign = 'left';

    return y + h;
}

/**
 * Directly generates and downloads an executive A4 PDF ledger statement without opening an external preview window.
 */
export function exportToPdf({
    roomName,
    activePerson,
    items,
    activeSplits = [],
    pairwiseBalances,
    nativeCurrency = 'INR',
}: LedgerExportOptions): void {
    triggerHaptic('medium');

    const totalPersonalSpend = items.reduce((sum, item) => sum + item.amount, 0);
    const totalGroupSpend = activeSplits.reduce((sum, split) => sum + (split.totalAmount || 0), 0);
    const dateFormatted = new Intl.DateTimeFormat(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(new Date());

    const receivables = pairwiseBalances?.receivables || [];
    const payables = pairwiseBalances?.payables || [];
    const netBalance = pairwiseBalances?.netBalance ?? 0;

    const pages: HTMLCanvasElement[] = [];
    let current = createPageCanvas();
    pages.push(current.canvas);

    const startNextPage = (withTableHeader = false): number => {
        current = createPageCanvas();
        pages.push(current.canvas);
        const { ctx } = current;

        // Compact running header on continuation pages
        ctx.fillStyle = '#065f46';
        ctx.font = `800 20px ${PDF_FONT_SANS}`;
        ctx.textAlign = 'left';
        ctx.fillText('SplitNest', PDF_MARGIN_X, PDF_TOP_Y);

        ctx.fillStyle = '#64748b';
        ctx.font = `600 16px ${PDF_FONT_SANS}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${roomName}  •  Statement for ${activePerson}`, PDF_MARGIN_X + PDF_CONTENT_W, PDF_TOP_Y + 3);
        ctx.textAlign = 'left';

        ctx.beginPath();
        ctx.moveTo(PDF_MARGIN_X, PDF_TOP_Y + 34);
        ctx.lineTo(PDF_MARGIN_X + PDF_CONTENT_W, PDF_TOP_Y + 34);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const nextY = PDF_TOP_Y + 52;
        return withTableHeader ? drawTableHeader(ctx, nextY) : nextY;
    };

    let y = PDF_TOP_Y;

    // 1. Page 1 Header
    {
        const { ctx } = current;
        ctx.fillStyle = '#065f46';
        ctx.font = `800 42px ${PDF_FONT_SANS}`;
        ctx.fillText('SplitNest', PDF_MARGIN_X, y);

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 24px ${PDF_FONT_SANS}`;
        ctx.fillText(roomName || 'Trip Ledger', PDF_MARGIN_X, y + 48);

        ctx.fillStyle = '#64748b';
        ctx.font = `500 17px ${PDF_FONT_SANS}`;
        ctx.fillText('Official Group Financial Ledger & Reimbursement Statement', PDF_MARGIN_X, y + 80);

        // Right metadata block
        ctx.textAlign = 'right';
        ctx.fillStyle = '#1e293b';
        ctx.font = `600 16px ${PDF_FONT_SANS}`;
        ctx.fillText(`Statement For: ${activePerson}`, PDF_MARGIN_X + PDF_CONTENT_W, y + 8);
        ctx.fillStyle = '#64748b';
        ctx.font = `500 15px ${PDF_FONT_SANS}`;
        ctx.fillText(`Generated: ${dateFormatted}`, PDF_MARGIN_X + PDF_CONTENT_W, y + 34);
        ctx.fillText(`Total Items: ${items.length}`, PDF_MARGIN_X + PDF_CONTENT_W, y + 58);
        ctx.textAlign = 'left';

        y += 116;
        ctx.beginPath();
        ctx.moveTo(PDF_MARGIN_X, y);
        ctx.lineTo(PDF_MARGIN_X + PDF_CONTENT_W, y);
        ctx.strokeStyle = '#065f46';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        y += 28;
    }

    // 2. 4-Column Summary KPI Grid
    {
        const { ctx } = current;
        const gap = 18;
        const cardW = (PDF_CONTENT_W - gap * 3) / 4;
        const cardH = 92;
        const pdfCurr = nativeCurrency;

        const cards = [
            {
                label: 'YOUR TOTAL SPEND',
                value: formatCurrency(Math.round(totalPersonalSpend), pdfCurr),
                color: '#0f172a',
            },
            {
                label: 'TOTAL GROUP SPEND',
                value: formatCurrency(Math.round(totalGroupSpend), pdfCurr),
                color: '#0f172a',
            },
            {
                label: 'YOU OWE OTHERS',
                value: formatCurrency(Math.round(pairwiseBalances?.totalYouOwe || 0), pdfCurr),
                color: '#e11d48',
            },
            {
                label: 'NET STANDING',
                value: `${netBalance >= 0 ? '+' : '-'}${formatCurrency(Math.round(Math.abs(netBalance)), pdfCurr)}`,
                color: netBalance >= 0 ? '#059669' : '#e11d48',
            },
        ];

        cards.forEach((card, idx) => {
            const cx = PDF_MARGIN_X + idx * (cardW + gap);
            drawRoundedRect(ctx, cx, y, cardW, cardH, 12, '#f8fafc', '#cbd5e1', 1.5);
            ctx.fillStyle = '#64748b';
            ctx.font = `700 13px ${PDF_FONT_SANS}`;
            ctx.fillText(card.label, cx + 18, y + 18);

            ctx.fillStyle = card.color;
            ctx.font = `800 26px ${PDF_FONT_MONO}`;
            ctx.fillText(card.value, cx + 18, y + 44);
        });

        y += cardH + 34;
    }

    // 3. Settlement Clearance Summary
    if (receivables.length > 0 || payables.length > 0) {
        const { ctx } = current;
        ctx.fillStyle = '#065f46';
        ctx.font = `700 19px ${PDF_FONT_SANS}`;
        ctx.fillText('SETTLEMENT CLEARANCE SUMMARY', PDF_MARGIN_X, y);
        y += 30;
        ctx.beginPath();
        ctx.moveTo(PDF_MARGIN_X, y);
        ctx.lineTo(PDF_MARGIN_X + PDF_CONTENT_W, y);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        y += 14;

        const rowH = 30;
        const headerOffset = (payables.length > 0 ? 32 : 0) + (receivables.length > 0 ? 36 : 0);
        const boxH = 28 + headerOffset + (payables.length + receivables.length) * rowH;

        if (y + boxH > PDF_BOTTOM_Y) {
            y = startNextPage(false);
        }

        drawRoundedRect(current.ctx, PDF_MARGIN_X, y, PDF_CONTENT_W, boxH, 12, '#f0fdf4', '#bbf7d0', 1.5);
        let sy = y + 18;

        if (payables.length > 0) {
            current.ctx.fillStyle = '#991b1b';
            current.ctx.font = `700 17px ${PDF_FONT_SANS}`;
            current.ctx.fillText('You owe:', PDF_MARGIN_X + 22, sy);
            sy += 28;
            for (const p of payables) {
                current.ctx.fillStyle = '#1e293b';
                current.ctx.font = `500 16px ${PDF_FONT_SANS}`;
                current.ctx.fillText(`• Pay ${p.to}`, PDF_MARGIN_X + 32, sy);
                current.ctx.textAlign = 'right';
                current.ctx.font = `700 16px ${PDF_FONT_MONO}`;
                current.ctx.fillText(
                    formatCurrency(p.netAmount, nativeCurrency),
                    PDF_MARGIN_X + PDF_CONTENT_W - 22,
                    sy
                );
                current.ctx.textAlign = 'left';
                sy += rowH;
            }
            if (receivables.length > 0) sy += 8;
        }

        if (receivables.length > 0) {
            current.ctx.fillStyle = '#166534';
            current.ctx.font = `700 17px ${PDF_FONT_SANS}`;
            current.ctx.fillText('Others owe you:', PDF_MARGIN_X + 22, sy);
            sy += 28;
            for (const r of receivables) {
                current.ctx.fillStyle = '#1e293b';
                current.ctx.font = `500 16px ${PDF_FONT_SANS}`;
                current.ctx.fillText(`• ${r.from} pays you`, PDF_MARGIN_X + 32, sy);
                current.ctx.textAlign = 'right';
                current.ctx.font = `700 16px ${PDF_FONT_MONO}`;
                current.ctx.fillText(
                    formatCurrency(r.netAmount, nativeCurrency),
                    PDF_MARGIN_X + PDF_CONTENT_W - 22,
                    sy
                );
                current.ctx.textAlign = 'left';
                sy += rowH;
            }
        }

        y += boxH + 34;
    }

    // 4. Itemized Transaction Ledger Section
    {
        if (y + 120 > PDF_BOTTOM_Y) {
            y = startNextPage(false);
        }

        const { ctx } = current;
        ctx.fillStyle = '#065f46';
        ctx.font = `700 19px ${PDF_FONT_SANS}`;
        ctx.fillText('ITEMIZED TRANSACTION LEDGER', PDF_MARGIN_X, y);
        y += 30;
        ctx.beginPath();
        ctx.moveTo(PDF_MARGIN_X, y);
        ctx.lineTo(PDF_MARGIN_X + PDF_CONTENT_W, y);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        y += 14;

        y = drawTableHeader(ctx, y);

        if (items.length === 0) {
            current.ctx.fillStyle = '#64748b';
            current.ctx.font = `500 16px ${PDF_FONT_SANS}`;
            current.ctx.fillText('No transactions matched the current filter.', PDF_MARGIN_X + 16, y + 20);
            y += 64;
        } else {
            items.forEach((it, idx) => {
                // Measure row height cleanly before rendering
                current.ctx.font = `700 16px ${PDF_FONT_SANS}`;
                const descLines = wrapLines(current.ctx, it.description || 'Expense', 430, 3);
                const hasPaidBy = Boolean(it.paidBy);
                const rowHeight = Math.max(54, 24 + descLines.length * 22 + (hasPaidBy ? 20 : 0));

                if (y + rowHeight > PDF_BOTTOM_Y) {
                    y = startNextPage(true);
                }

                const ctx = current.ctx;
                if (idx % 2 === 1) {
                    ctx.fillStyle = '#f8fafc';
                    ctx.fillRect(PDF_MARGIN_X, y, PDF_CONTENT_W, rowHeight);
                }

                // Row separator
                ctx.beginPath();
                ctx.moveTo(PDF_MARGIN_X, y + rowHeight);
                ctx.lineTo(PDF_MARGIN_X + PDF_CONTENT_W, y + rowHeight);
                ctx.strokeStyle = '#f1f5f9';
                ctx.lineWidth = 1;
                ctx.stroke();

                const cellTop = y + 14;

                // Date
                ctx.fillStyle = '#475569';
                ctx.font = `500 15px ${PDF_FONT_MONO}`;
                ctx.fillText(it.timestamp ? it.timestamp.slice(0, 10) : '-', PDF_MARGIN_X + 16, cellTop + 2);

                // Type badge
                const isSplit = it.type === 'SPLIT';
                drawRoundedRect(
                    ctx,
                    PDF_MARGIN_X + 168,
                    cellTop - 1,
                    102,
                    26,
                    6,
                    isSplit ? '#e0f2fe' : '#dcfce7'
                );
                ctx.fillStyle = isSplit ? '#0369a1' : '#166534';
                ctx.font = `700 12px ${PDF_FONT_SANS}`;
                ctx.fillText(isSplit ? 'SPLIT' : 'PERSONAL', PDF_MARGIN_X + 180, cellTop + 6);

                // Description & Paid By
                ctx.fillStyle = '#0f172a';
                ctx.font = `700 16px ${PDF_FONT_SANS}`;
                let dy = cellTop;
                for (const line of descLines) {
                    ctx.fillText(line, PDF_MARGIN_X + 298, dy);
                    dy += 22;
                }
                if (hasPaidBy) {
                    ctx.fillStyle = '#64748b';
                    ctx.font = `500 14px ${PDF_FONT_SANS}`;
                    ctx.fillText(`Paid by: ${it.paidBy}`, PDF_MARGIN_X + 298, dy);
                }

                // Category
                ctx.fillStyle = '#334155';
                ctx.font = `500 15px ${PDF_FONT_SANS}`;
                const catLines = wrapLines(ctx, it.category || 'General', 195, 2);
                catLines.forEach((cLine, cIdx) => {
                    ctx.fillText(cLine, PDF_MARGIN_X + 748, cellTop + cIdx * 20);
                });

                // Your Share
                ctx.fillStyle = '#0f172a';
                ctx.font = `700 17px ${PDF_FONT_MONO}`;
                ctx.textAlign = 'right';
                ctx.fillText(
                    formatCurrency(Math.round(it.amount), it.nativeCurrency || nativeCurrency),
                    PDF_MARGIN_X + PDF_CONTENT_W - 16,
                    cellTop
                );
                ctx.textAlign = 'left';

                y += rowHeight;
            });
        }
    }

    // 5. Signature Block
    {
        if (y + 130 > PDF_BOTTOM_Y) {
            y = startNextPage(false);
        }
        const { ctx } = current;
        const sigY = y + 72;
        const sigW = 360;

        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.5;

        ctx.beginPath();
        ctx.moveTo(PDF_MARGIN_X, sigY);
        ctx.lineTo(PDF_MARGIN_X + sigW, sigY);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(PDF_MARGIN_X + PDF_CONTENT_W - sigW, sigY);
        ctx.lineTo(PDF_MARGIN_X + PDF_CONTENT_W, sigY);
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.font = `600 15px ${PDF_FONT_SANS}`;
        ctx.textAlign = 'center';
        ctx.fillText(`Member Signature (${activePerson})`, PDF_MARGIN_X + sigW / 2, sigY + 12);
        ctx.fillText(
            'Trip / Group Administrator',
            PDF_MARGIN_X + PDF_CONTENT_W - sigW / 2,
            sigY + 12
        );
        ctx.textAlign = 'left';
    }

    // 6. Add running footer + Page X of Y onto every page, then encode as JPEG
    const totalPages = pages.length;
    const jpegPages = pages.map((pageCanvas, idx) => {
        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
            const footerY = PDF_PAGE_H - 68;
            ctx.beginPath();
            ctx.moveTo(PDF_MARGIN_X, footerY);
            ctx.lineTo(PDF_MARGIN_X + PDF_CONTENT_W, footerY);
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.fillStyle = '#94a3b8';
            ctx.font = `500 14px ${PDF_FONT_SANS}`;
            ctx.textAlign = 'left';
            ctx.fillText(
                'Generated by SplitNest — Group Financial Management System',
                PDF_MARGIN_X,
                footerY + 14
            );
            ctx.textAlign = 'right';
            ctx.fillText(`Page ${idx + 1} of ${totalPages}`, PDF_MARGIN_X + PDF_CONTENT_W, footerY + 14);
            ctx.textAlign = 'left';
        }

        const dataUrl = pageCanvas.toDataURL('image/jpeg', 0.92);
        const base64 = dataUrl.split(',')[1] || '';
        return {
            bytes: decodeBase64ToBytes(base64),
            width: pageCanvas.width,
            height: pageCanvas.height,
        };
    });

    const pdfBytes = buildPdfFromJpegPages(jpegPages);
    const filename = buildExportFilename(roomName, 'pdf');
    const pdfBuffer = pdfBytes.buffer.slice(
        pdfBytes.byteOffset,
        pdfBytes.byteOffset + pdfBytes.byteLength
    ) as ArrayBuffer;
    const pdfBlob = new Blob([pdfBuffer], { type: 'application/pdf' });

    // On iOS standalone Home Screen PWAs, an <a download> blob link may hijack the webview without
    // a close button; using the native OS Share sheet lets the user "Save to Files" and cancel cleanly.
    const isIos =
        typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent || '');
    const isStandalone =
        typeof window !== 'undefined' &&
        (window.matchMedia?.('(display-mode: standalone)').matches ||
            (navigator as unknown as { standalone?: boolean }).standalone === true);

    if (isIos && isStandalone && typeof File !== 'undefined') {
        const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
            navigator
                .share({
                    files: [pdfFile],
                    title: `SplitNest Statement — ${roomName}`,
                })
                .catch((err: unknown) => {
                    if (err instanceof DOMException && err.name === 'AbortError') return;
                    triggerBlobDownload(pdfBlob, filename);
                });
            return;
        }
    }

    // Android Chrome, Android PWA, Desktop & Safari browsers: direct .pdf file download
    triggerBlobDownload(pdfBlob, filename);
}
