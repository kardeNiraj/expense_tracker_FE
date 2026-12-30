import type { PersonDetail, Split } from '../api/types';
import { computeGroupPairwiseNetBalances } from './pairwiseNetting';
import { triggerHaptic } from './haptics';
import { formatCurrency } from './formatters';

export interface SettlementReportData {
    groupName: string;
    activeSplits: Split[];
    peopleDetails: PersonDetail[];
    nativeCurrency?: string;
}

export function generateSettlementReportText({
    groupName,
    activeSplits,
    peopleDetails,
    nativeCurrency = 'INR',
}: SettlementReportData): string {
    const reportCurrency =
        activeSplits.find((s) => s.nativeCurrency)?.nativeCurrency || nativeCurrency || 'INR';
    const fmt = (val: number) => formatCurrency(val, reportCurrency);
    const { pairs, cancelledPairs, rawPendingCount } = computeGroupPairwiseNetBalances(
        activeSplits,
        peopleDetails
    );

    const totalTripSpend = activeSplits.reduce((sum, s) => sum + (s.totalAmount || 0), 0);

    // Calculate top spenders (who paid upfront)
    const paidByTotals = new Map<string, number>();
    for (const split of activeSplits) {
        if (!split.paidBy || !split.totalAmount) continue;
        const payer = split.paidBy.trim();
        paidByTotals.set(payer, (paidByTotals.get(payer) || 0) + split.totalAmount);
    }

    const sortedSpenders = Array.from(paidByTotals.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3);

    const medals = ['🥇', '🥈', '🥉'];
    const topSpendersLines = sortedSpenders.map(
        ([name, amount], idx) =>
            `${medals[idx] || '•'} *${name}*: ${fmt(Math.round(amount))}`
    );

    const dateStr = new Intl.DateTimeFormat(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    }).format(new Date());

    const header = `🏕️ *${groupName || 'Trip'} — Settlement Report* 🏕️\n📅 _${dateStr}_\n\n` +
        `📊 *Total Group Spend:* ${fmt(Math.round(totalTripSpend))} (${activeSplits.length} splits)`;

    const spendersSection =
        topSpendersLines.length > 0
            ? `\n\n👑 *Top Spenders (Paid Upfront):*\n${topSpendersLines.join('\n')}`
            : '';

    let duesSection: string;
    if (rawPendingCount === 0 || activeSplits.length === 0) {
        duesSection = `\n\n🎉 *All balances settled!* No pending dues in this room.`;
    } else if (pairs.length === 0) {
        duesSection = `\n\n✨ *All pending balances perfectly cancel out to ${fmt(0)} pairwise!* No money needs to change hands.`;
    } else {
        const lines = pairs.map((item) => {
            const upiInfo = item.toUpiId ? `\n   💳 *UPI:* \`${item.toUpiId}\`` : '';
            const offsetInfo = item.hasMutualOffset
                ? ` _(netted from ${fmt(item.grossFromTo)})_`
                : '';
            return `👉 *${item.from}* ➔ *${item.to}*: *${fmt(item.amount)}*${offsetInfo}${upiInfo}`;
        });
        duesSection = `\n\n⚖️ *Clear-Up Settlements (${pairs.length}):*\n${lines.join('\n\n')}`;
    }

    const cancelledSection =
        cancelledPairs.length > 0
            ? `\n\n🔄 *Auto-Offset to ${fmt(0)} (Mutual debts cleared):*\n` +
              cancelledPairs
                  .map(
                      (c) =>
                          `• *${c.personA}* ↔ *${c.personB}* (${fmt(c.offsetAmount)} offset)`
                  )
                  .join('\n')
            : '';

    const appOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://splitnest.app';
    const footer = `\n\n📲 *View & confirm in SplitNest:* ${appOrigin}`;

    return `${header}${spendersSection}${duesSection}${cancelledSection}${footer}`;
}

export async function shareOrCopySettlementReport(
    data: SettlementReportData,
    showToast: (msg: string, icon?: string) => void
): Promise<void> {
    triggerHaptic('medium');
    const text = generateSettlementReportText(data);

    // Always copy to clipboard for convenience
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text).catch(() => {});
    }

    // Attempt native share if supported (mobile WhatsApp, Telegram, iMessage, etc.)
    if (typeof navigator !== 'undefined' && navigator.share) {
        try {
            await navigator.share({
                title: `${data.groupName || 'SplitNest'} - Settlement Summary`,
                text,
            });
            showToast('Report shared successfully!', 'share');
            return;
        } catch (err: unknown) {
            // User cancelled share dialog or not permitted — proceed to fallback
            if (err instanceof Error && err.name === 'AbortError') {
                return;
            }
        }
    }

    // Fallback: Open WhatsApp directly
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    if (typeof window !== 'undefined') {
        window.open(waUrl, '_blank', 'noopener,noreferrer');
        showToast('Settlement report copied & opened in WhatsApp!', 'chat');
    }
}

export function copySettlementReport(
    data: SettlementReportData,
    showToast: (msg: string, icon?: string) => void
): void {
    triggerHaptic('light');
    const text = generateSettlementReportText(data);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(text).then(
            () => showToast('Settlement report copied to clipboard!', 'content_copy'),
            () => showToast('Failed to copy to clipboard', 'error')
        );
    } else {
        showToast('Clipboard not available', 'error');
    }
}
