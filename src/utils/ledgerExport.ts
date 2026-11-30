import type { Split } from '../api/types';
import type { PersonalPairwiseBalancesResult } from './pairwiseNetting';
import { triggerHaptic } from './haptics';

export interface ExportTransactionItem {
    id: string;
    description: string;
    category: string;
    amount: number;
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
        return Math.max(0, Math.round((split.totalAmount - othersOwe - otherContributions) * 100) / 100);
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

/**
 * Generates and downloads an RFC-4180 CSV ledger of transactions.
 */
export function exportToCsv({
    roomName,
    activePerson,
    items,
}: LedgerExportOptions): void {
    triggerHaptic('medium');
    const headers = [
        'Date & Time',
        'Type',
        'Description',
        'Category',
        'Paid By',
        'Total Bill (INR)',
        'Your Share (INR)',
    ];

    const rows = items.map((item) => [
        escapeCsv(item.timestamp || ''),
        escapeCsv(item.type === 'SPLIT' ? 'Group Split' : 'Personal Direct'),
        escapeCsv(item.description),
        escapeCsv(item.category || 'General'),
        escapeCsv(item.paidBy || activePerson),
        escapeCsv(item.totalBill !== undefined ? item.totalBill : item.amount),
        escapeCsv(item.amount),
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const dateSlug = new Date().toISOString().slice(0, 10);
    const cleanRoomSlug = roomName.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const filename = `splitnest_${cleanRoomSlug}_${dateSlug}.csv`;

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

/**
 * Generates an executive, printable PDF ledger statement for tax, reimbursement, or offline records.
 */
export function printLedgerStatement({
    roomName,
    activePerson,
    items,
    activeSplits = [],
    pairwiseBalances,
}: LedgerExportOptions): void {
    triggerHaptic('medium');

    const totalPersonalSpend = items.reduce((sum, item) => sum + item.amount, 0);
    const totalGroupSpend = activeSplits.reduce((sum, split) => sum + (split.totalAmount || 0), 0);
    const dateFormatted = new Intl.DateTimeFormat('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(new Date());

    const receivables = pairwiseBalances?.receivables || [];
    const payables = pairwiseBalances?.payables || [];
    const netBalance = pairwiseBalances?.netBalance ?? 0;

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>SplitNest Ledger Statement — ${roomName}</title>
    <style>
        @page {
            size: A4 portrait;
            margin: 14mm 12mm 14mm 12mm;
        }
        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #1e293b;
        }
        body {
            padding: 24px;
            background: #ffffff;
            font-size: 11pt;
            line-height: 1.4;
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #065f46;
            padding-bottom: 12px;
            margin-bottom: 20px;
        }
        .brand {
            font-size: 22pt;
            font-weight: 800;
            color: #065f46;
            letter-spacing: -0.5px;
        }
        .meta {
            text-align: right;
            font-size: 9pt;
            color: #64748b;
        }
        .meta strong {
            color: #1e293b;
        }
        .summary-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 12px;
            margin-bottom: 24px;
        }
        .summary-card {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 10px 12px;
        }
        .summary-card .label {
            font-size: 8pt;
            font-weight: 700;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .summary-card .value {
            font-size: 14pt;
            font-weight: 800;
            color: #0f172a;
            margin-top: 4px;
            font-variant-numeric: tabular-nums;
        }
        .section-title {
            font-size: 11pt;
            font-weight: 700;
            color: #065f46;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 8px;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 4px;
        }
        .settlement-box {
            background: #f0fdf4;
            border: 1px solid #bbf7d0;
            border-radius: 8px;
            padding: 12px;
            margin-bottom: 24px;
            font-size: 10pt;
        }
        .settlement-box ul {
            list-style: none;
            padding-left: 0;
            margin-top: 6px;
        }
        .settlement-box li {
            padding: 3px 0;
            display: flex;
            justify-content: space-between;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            font-size: 9.5pt;
            margin-bottom: 30px;
        }
        th {
            background: #f1f5f9;
            text-align: left;
            padding: 8px 10px;
            font-weight: 700;
            font-size: 8.5pt;
            color: #475569;
            border-bottom: 1px solid #cbd5e1;
            text-transform: uppercase;
        }
        td {
            padding: 7px 10px;
            border-bottom: 1px solid #f1f5f9;
            vertical-align: top;
        }
        tr:nth-child(even) td {
            background: #fafafa;
        }
        .amount-col {
            text-align: right;
            font-variant-numeric: tabular-nums;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        }
        .badge {
            display: inline-block;
            font-size: 7.5pt;
            font-weight: 700;
            padding: 2px 6px;
            border-radius: 4px;
            background: #e2e8f0;
            color: #475569;
        }
        .badge-split {
            background: #dbeafe;
            color: #1e40af;
        }
        .footer {
            margin-top: 40px;
            padding-top: 16px;
            border-top: 1px dashed #cbd5e1;
            display: flex;
            justify-content: space-between;
            font-size: 8.5pt;
            color: #94a3b8;
        }
        .signature-block {
            display: flex;
            justify-content: space-between;
            margin-top: 48px;
            padding: 0 10px;
        }
        .sign-line {
            width: 200px;
            border-top: 1px solid #94a3b8;
            text-align: center;
            padding-top: 6px;
            font-size: 9pt;
            color: #475569;
        }
        @media print {
            body { padding: 0; }
            .no-print { display: none; }
        }
    </style>
</head>
<body>
    <div class="header">
        <div>
            <div class="brand">SplitNest</div>
            <div style="font-size: 13pt; font-weight: 700; margin-top: 2px;">${roomName}</div>
            <div style="font-size: 9.5pt; color: #64748b;">Official Group Financial Ledger &amp; Reimbursement Statement</div>
        </div>
        <div class="meta">
            <div><strong>Statement For:</strong> ${activePerson}</div>
            <div><strong>Generated:</strong> ${dateFormatted}</div>
            <div><strong>Total Items:</strong> ${items.length}</div>
        </div>
    </div>

    <div class="summary-grid">
        <div class="summary-card">
            <div class="label">Your Total Spend</div>
            <div class="value">₹${Math.round(totalPersonalSpend).toLocaleString('en-IN')}</div>
        </div>
        <div class="summary-card">
            <div class="label">Total Group Spend</div>
            <div class="value">₹${Math.round(totalGroupSpend).toLocaleString('en-IN')}</div>
        </div>
        <div class="summary-card">
            <div class="label">You Owe Others</div>
            <div class="value" style="color: #e11d48;">₹${Math.round(pairwiseBalances?.totalYouOwe || 0).toLocaleString('en-IN')}</div>
        </div>
        <div class="summary-card">
            <div class="label">Net Standing</div>
            <div class="value" style="color: ${netBalance >= 0 ? '#059669' : '#e11d48'};">
                ${netBalance >= 0 ? '+' : ''}₹${Math.round(netBalance).toLocaleString('en-IN')}
            </div>
        </div>
    </div>

    ${
        receivables.length > 0 || payables.length > 0
            ? `
    <div class="section-title">Settlement Clearance Summary</div>
    <div class="settlement-box">
        ${
            payables.length > 0
                ? `<div style="font-weight: 700; color: #991b1b; margin-bottom: 4px;">You owe:</div>
                   <ul>
                       ${payables
                           .map(
                               (p) =>
                                   `<li><span>👉 Pay <strong>${p.to}</strong>:</span> <strong style="font-family: monospace;">₹${p.netAmount.toLocaleString('en-IN')}</strong></li>`
                           )
                           .join('')}
                   </ul>`
                : ''
        }
        ${
            receivables.length > 0
                ? `<div style="font-weight: 700; color: #166534; margin-top: 8px; margin-bottom: 4px;">Others owe you:</div>
                   <ul>
                       ${receivables
                           .map(
                               (r) =>
                                   `<li><span>👈 <strong>${r.from}</strong> pays you:</span> <strong style="font-family: monospace;">₹${r.netAmount.toLocaleString('en-IN')}</strong></li>`
                           )
                           .join('')}
                   </ul>`
                : ''
        }
    </div>
    `
            : ''
    }

    <div class="section-title">Itemized Transaction Ledger</div>
    <table>
        <thead>
            <tr>
                <th style="width: 14%;">Date</th>
                <th style="width: 12%;">Type</th>
                <th style="width: 38%;">Description</th>
                <th style="width: 18%;">Category</th>
                <th style="width: 18%; text-align: right;">Your Share</th>
            </tr>
        </thead>
        <tbody>
            ${items
                .map(
                    (it) => `
                <tr>
                    <td>${it.timestamp ? it.timestamp.slice(0, 10) : '-'}</td>
                    <td><span class="badge ${it.type === 'SPLIT' ? 'badge-split' : ''}">${it.type === 'SPLIT' ? 'SPLIT' : 'PERSONAL'}</span></td>
                    <td><strong>${it.description}</strong>${it.paidBy ? `<div style="font-size: 8pt; color: #64748b;">Paid by: ${it.paidBy}</div>` : ''}</td>
                    <td>${it.category || 'General'}</td>
                    <td class="amount-col">₹${Math.round(it.amount).toLocaleString('en-IN')}</td>
                </tr>
            `
                )
                .join('')}
        </tbody>
    </table>

    <div class="signature-block">
        <div class="sign-line">Member Signature (${activePerson})</div>
        <div class="sign-line">Trip / Group Administrator</div>
    </div>

    <div class="footer">
        <div>Generated by SplitNest — Production Group Financial Management System</div>
        <div>Page 1 of 1</div>
    </div>

    <script>
        window.addEventListener('load', () => {
            setTimeout(() => {
                window.print();
            }, 300);
        });
    </script>
</body>
</html>
    `;

    const printWindow = window.open('', '_blank', 'width=840,height=960');
    if (printWindow) {
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
    } else {
        // Fallback for popup blocker: write to hidden iframe and print
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);
        const doc = iframe.contentWindow?.document;
        if (doc) {
            doc.open();
            doc.write(html);
            doc.close();
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            setTimeout(() => {
                document.body.removeChild(iframe);
            }, 1000);
        }
    }
}
