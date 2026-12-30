import { ApiError } from '../api/client';
import { pingCreditorApi } from '../api/pushApi';
import type {
    NotifyPaymentSentPayload,
    NotifyPaymentSentResponse,
    PersonDetail,
} from '../api/types';
import { triggerHaptic } from './haptics';
import { formatAmountInCurrency } from './currencyUtils';

export interface TriggerMarkPaymentSentOptions {
    mutateAsync: (payload: NotifyPaymentSentPayload) => Promise<NotifyPaymentSentResponse>;
    showToast: (message: string, icon?: string) => void;
    from: string;
    to: string;
    amount: number;
    description?: string;
    splitId?: string;
    splitIds?: string[];
    fromUserId?: string | null;
    toUserId?: string | null;
    requestedBy?: string | null;
    settledCurrency?: string;
    peopleDetails?: PersonDetail[];
    resolveSplitId?: (id: string) => string;
    resolveUserId?: (name?: string | null) => string | null;
}

/**
 * Shared debtor "Mark Paid" action that handles online/offline checks, split ID resolution,
 * optimistic PAYMENT_SENT mutation, haptic feedback, and status toasts.
 */
export async function triggerMarkPaymentSent({
    mutateAsync,
    showToast,
    from,
    to,
    amount,
    description,
    splitId,
    splitIds,
    fromUserId,
    toUserId,
    requestedBy,
    settledCurrency,
    peopleDetails = [],
    resolveSplitId,
    resolveUserId,
}: TriggerMarkPaymentSentOptions): Promise<boolean> {
    if (!from || !to) return false;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
        triggerHaptic('warning');
        showToast('Internet connection required to mark payment as sent.', 'cloud_off');
        return false;
    }

    const rawIds = [
        ...(splitId ? [splitId] : []),
        ...(Array.isArray(splitIds) ? splitIds : []),
    ].filter(Boolean);

    let resolvedSingleId: string | undefined;
    let resolvedMultiIds: string[] | undefined;

    if (rawIds.length > 0) {
        const mappedIds = Array.from(
            new Set(
                rawIds
                    .map((id) => (resolveSplitId ? resolveSplitId(id) : id))
                    .filter((id) => Boolean(id) && !id.startsWith('offline_'))
            )
        );

        if (mappedIds.length === 0) {
            triggerHaptic('warning');
            showToast('Split is still syncing offline. Retry in a moment.', 'hourglass_top');
            return false;
        }

        if (mappedIds.length === 1) {
            resolvedSingleId = mappedIds[0];
        } else {
            resolvedMultiIds = mappedIds;
        }
    }

    const payerDetail = peopleDetails.find(
        (p) => p.name.trim().toLowerCase() === from.trim().toLowerCase()
    );
    const payeeDetail = peopleDetails.find(
        (p) => p.name.trim().toLowerCase() === to.trim().toLowerCase()
    );

    const resolvedFromUserId =
        fromUserId ||
        payerDetail?.userId ||
        (resolveUserId ? resolveUserId(from) : null) ||
        null;
    const resolvedToUserId =
        toUserId ||
        payeeDetail?.userId ||
        (resolveUserId ? resolveUserId(to) : null) ||
        null;

    try {
        triggerHaptic('medium');
        const res = await mutateAsync({
            splitId: resolvedSingleId,
            splitIds: resolvedMultiIds,
            from,
            fromUserId: resolvedFromUserId,
            to,
            toUserId: resolvedToUserId,
            amount,
            description,
            requestedBy: requestedBy || from,
            ...(settledCurrency ? { settledCurrency } : {}),
        });

        triggerHaptic('success');
        showToast(
            res.delivered > 0
                ? `Marked paid & notified ${to}! Waiting for confirmation.`
                : res.message || `Payment marked as sent. Waiting for ${to} to confirm.`,
            'check_circle'
        );
        return true;
    } catch (err: unknown) {
        triggerHaptic('warning');
        const msg = err instanceof ApiError ? err.message : String(err);
        showToast(msg || 'Failed to mark payment as sent', 'error');
        return false;
    }
}

export interface TriggerPingCreditorOptions {
    showToast: (message: string, icon?: string) => void;
    from: string;
    to: string;
    amount: number;
    description?: string;
    splitIds: string[];
    fromUserId?: string | null;
    toUserId?: string | null;
    requestedBy?: string | null;
    needsUpi?: boolean;
    peopleDetails?: PersonDetail[];
    resolveSplitId?: (id: string) => string;
    resolveUserId?: (name?: string | null) => string | null;
}

/**
 * Sends a non-destructive push ping from debtor to creditor (e.g., asking for UPI or heads-up)
 * without changing split settlement status.
 */
export async function triggerPingCreditor({
    showToast,
    from,
    to,
    amount,
    description,
    splitIds,
    fromUserId,
    toUserId,
    requestedBy,
    needsUpi = false,
    peopleDetails = [],
    resolveSplitId,
    resolveUserId,
}: TriggerPingCreditorOptions): Promise<boolean> {
    if (!from || !to) return false;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
        triggerHaptic('warning');
        showToast('Internet connection required to notify.', 'cloud_off');
        return false;
    }

    const mappedIds = Array.from(
        new Set(
            splitIds
                .map((id) => (resolveSplitId ? resolveSplitId(id) : id))
                .filter((id) => Boolean(id) && !id.startsWith('offline_'))
        )
    );

    if (mappedIds.length === 0) {
        triggerHaptic('warning');
        showToast('Split is still syncing offline. Retry in a moment.', 'hourglass_top');
        return false;
    }

    const payerDetail = peopleDetails.find(
        (p) => p.name.trim().toLowerCase() === from.trim().toLowerCase()
    );
    const payeeDetail = peopleDetails.find(
        (p) => p.name.trim().toLowerCase() === to.trim().toLowerCase()
    );

    const resolvedFromUserId =
        fromUserId ||
        payerDetail?.userId ||
        (resolveUserId ? resolveUserId(from) : null) ||
        null;
    const resolvedToUserId =
        toUserId ||
        payeeDetail?.userId ||
        (resolveUserId ? resolveUserId(to) : null) ||
        null;

    try {
        triggerHaptic('light');
        const res = await pingCreditorApi({
            splitId: mappedIds.length === 1 ? mappedIds[0] : undefined,
            splitIds: mappedIds.length > 1 ? mappedIds : undefined,
            from,
            fromUserId: resolvedFromUserId,
            to,
            toUserId: resolvedToUserId,
            amount,
            description,
            requestedBy: requestedBy || from,
            needsUpi,
        });

        if (res.delivered > 0) {
            triggerHaptic('success');
            showToast(res.message, 'notifications_active');
            return true;
        }
        triggerHaptic('light');
        showToast(res.message, 'notifications_off');
        return false;
    } catch (err: unknown) {
        triggerHaptic('warning');
        const msg = err instanceof ApiError ? err.message : String(err);
        showToast(msg || `Failed to notify ${to}.`, 'error');
        return false;
    }
}

export function openDebtorWhatsAppMessage({
    from,
    to,
    amount,
    currency = 'INR',
    description,
    toUpiId,
    isPaymentSent = false,
}: {
    from: string;
    to: string;
    amount: number;
    currency?: string;
    description?: string;
    toUpiId?: string | null;
    isPaymentSent?: boolean;
}) {
    triggerHaptic('light');
    const cleanAmt = formatAmountInCurrency(amount, currency);
    const descPart = description ? ` for "${description}"` : '';
    const text = isPaymentSent
        ? `Hey ${to}, I (${from}) paid ${cleanAmt}${descPart}. Please confirm receipt in SplitNest!`
        : toUpiId
          ? `Hey ${to}, I owe ${cleanAmt}${descPart} on SplitNest — paying to your UPI (${toUpiId}) shortly!`
          : `Hey ${to}, I owe ${cleanAmt}${descPart} on SplitNest. Could you share your UPI ID or QR?`;
    window.open(
        `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`,
        '_blank',
        'noopener,noreferrer'
    );
}
