import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useExpense } from '../../context';
import {
    ApiError,
    remindSplitDebtorApi,
    useSplits,
    useSplitDetails,
    useTripInfo,
    useSettleParticipantMutation,
    useMarkPaymentSentMutation,
    useAddContributionMutation,
    useDeleteSplitMutation,
    usePeopleDetails,
} from '../../api';
import {
    AmountInputCard,
    AppIcon,
    AvatarStack,
    SplitsSkeleton,
    PaymentModal,
    type PaymentSettlementData,
    CollectQrModal,
    type CollectQrModalData,
    DualAmount,
    GroupCollectQrModal,
    type GroupCollectQrModalData,
    EditSplitModal,
    SlidingTabs,
} from '../../components';
import { formatAmountInCurrency, normalizeCurrency } from '../../utils/currencyUtils';
import type { Split } from '../../api/types';
import { triggerHaptic } from '../../utils/haptics';
import { useBodyScrollLock } from '../../utils/scrollLock';
import { getCategoryMeta } from '../../utils/formatters';
import {
    computePersonalPairwiseBalances,
    type MutualZeroOffsetPair,
} from '../../utils/pairwiseNetting';
import { shouldAnimateCard, resetAnimationSanityRegistry } from '../../utils/animationSanity';
import { shareOrCopySettlementReport } from '../../utils/settlementReport';
import {
    openDebtorWhatsAppMessage,
    triggerMarkPaymentSent,
    triggerPingCreditor,
} from '../../utils/paymentSentAction';
import { exportToCsv, exportToPdf, getPersonShareInSplit } from '../../utils/ledgerExport';

export function SplitsPage() {
    const {
        user,
        activePerson,
        claimedPerson,
        setActivePerson,
        activeGroup,
        isFormerActiveGroup,
        isRoomArchived,
        isRoomClosed,
        focusedSplitId,
        setFocusedSplitId,
        setActiveTab,
        showToast,
    } = useExpense();

    const canSettle = !isFormerActiveGroup && !isRoomClosed;
    const userNativeCurrency = user?.nativeCurrency || 'INR';

    // Reset animation sanity registry on context switch (switching room or active person)
    useEffect(() => {
        resetAnimationSanityRegistry();
    }, [activeGroup?.groupId, activePerson]);
    const canEditSplit = !isFormerActiveGroup && !isRoomArchived && !isRoomClosed;
    const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SETTLED'>('ALL');
    const [paymentSettlement, setPaymentSettlement] = useState<PaymentSettlementData | null>(null);
    const [collectSettlement, setCollectSettlement] = useState<CollectQrModalData | null>(null);
    const [groupCollectData, setGroupCollectData] = useState<GroupCollectQrModalData | null>(null);
    const [selectedSplitForContribution, setSelectedSplitForContribution] = useState<Split | null>(null);
    const [splitToDelete, setSplitToDelete] = useState<Split | null>(null);
    const [splitToEdit, setSplitToEdit] = useState<Split | null>(null);
    useBodyScrollLock(Boolean(selectedSplitForContribution || splitToDelete));
    const [contributionAmount, setContributionAmount] = useState('');
    const [contributionPerson, setContributionPerson] = useState('');
    const [expandedSplits, setExpandedSplits] = useState<Record<string, boolean>>({});
    const [settlingKey, setSettlingKey] = useState<string | null>(null);
    const [remindingKey, setRemindingKey] = useState<string | null>(null);
    const [markingPaidKey, setMarkingPaidKey] = useState<string | null>(null);
    const [pingingKey, setPingingKey] = useState<string | null>(null);
    const lastScrolledSplitRef = useRef<string | null>(null);
    const { data: peopleDetails = [] } = usePeopleDetails();

    const activePersonRef = useRef(activePerson);
    const peopleDetailsRef = useRef(peopleDetails);

    useEffect(() => {
        activePersonRef.current = activePerson;
    }, [activePerson]);

    useEffect(() => {
        peopleDetailsRef.current = peopleDetails;
    }, [peopleDetails]);

    useEffect(() => {
        const handleConfirmReceivedParam = () => {
            if (typeof window === 'undefined' || !window.location.search.includes('confirm-received')) return;
            const params = new URLSearchParams(window.location.search);
            const action = params.get('action');
            if (action === 'confirm-received') {
                const from = params.get('from')?.trim() || '';
                const to = params.get('to')?.trim() || '';
                const amount = Number(params.get('amount') || 0);
                const splitId = params.get('splitId')?.trim() || '';
                const splitIdsParam = params.get('splitIds')?.trim() || '';
                const description = params.get('description')?.trim() || '';

                if (from && amount > 0) {
                    const currentActive = activePersonRef.current;
                    if (to && currentActive.toLowerCase() !== to.toLowerCase()) {
                        const matchedPerson = peopleDetailsRef.current.find(
                            (p) => p.name.toLowerCase() === to.toLowerCase()
                        );
                        if (matchedPerson) {
                            setActivePerson(matchedPerson.name);
                        }
                    }

                    const splitIds = splitIdsParam ? splitIdsParam.split(',').filter(Boolean) : undefined;
                    setCollectSettlement({
                        debtorName: from,
                        amount,
                        currency: userNativeCurrency,
                        splitId: splitId || undefined,
                        splitIds,
                        description: description || undefined,
                        isPaymentVerification: true,
                    });

                    const cleanUrl = new URL(window.location.href);
                    cleanUrl.searchParams.delete('action');
                    cleanUrl.searchParams.delete('from');
                    cleanUrl.searchParams.delete('to');
                    cleanUrl.searchParams.delete('amount');
                    cleanUrl.searchParams.delete('splitId');
                    cleanUrl.searchParams.delete('splitIds');
                    cleanUrl.searchParams.delete('description');
                    window.history.replaceState(
                        {},
                        '',
                        cleanUrl.pathname + (cleanUrl.searchParams.toString() ? `?${cleanUrl.searchParams.toString()}` : '')
                    );
                }
            }
        };

        handleConfirmReceivedParam();
        window.addEventListener('popstate', handleConfirmReceivedParam);
        return () => {
            window.removeEventListener('popstate', handleConfirmReceivedParam);
        };
    }, [setActivePerson, userNativeCurrency]);

    const { data: focusedSplitDetail } = useSplitDetails(focusedSplitId || undefined);
    const focusedStatus =
        focusedSplitDetail?.status === 'ACTIVE' || focusedSplitDetail?.status === 'SETTLED'
            ? focusedSplitDetail.status
            : null;
    const effectiveStatusFilter: 'ALL' | 'ACTIVE' | 'SETTLED' =
        focusedSplitId &&
        focusedStatus &&
        statusFilter !== 'ALL' &&
        statusFilter !== focusedStatus
            ? focusedStatus
            : statusFilter;

    // Share canonical all-splits query across tabs so counts & settled history stay in sync
    const { data: rawSplits = [], isLoading } = useSplits();

    const visibleSplits = useMemo(
        () => rawSplits.filter((s) => (s.status || 'ACTIVE').toUpperCase() !== 'DELETED'),
        [rawSplits]
    );
    const activeSplits = useMemo(
        () => visibleSplits.filter((s) => (s.status || 'ACTIVE').toUpperCase() !== 'SETTLED'),
        [visibleSplits]
    );
    const settledSplits = useMemo(
        () => visibleSplits.filter((s) => (s.status || 'ACTIVE').toUpperCase() === 'SETTLED'),
        [visibleSplits]
    );
    const splits = useMemo(() => {
        if (effectiveStatusFilter === 'ACTIVE') return activeSplits;
        if (effectiveStatusFilter === 'SETTLED') return settledSplits;
        return visibleSplits;
    }, [effectiveStatusFilter, activeSplits, settledSplits, visibleSplits]);
    const { data: tripInfo } = useTripInfo();
    const settleMutation = useSettleParticipantMutation();
    const markPaymentSentMutation = useMarkPaymentSentMutation();
    const contributeMutation = useAddContributionMutation();
    const deleteMutation = useDeleteSplitMutation();

    useEffect(() => {
        if (!focusedSplitId) {
            lastScrolledSplitRef.current = null;
            return;
        }
        if (lastScrolledSplitRef.current === focusedSplitId) {
            return;
        }
        const targetEl = document.getElementById(`split-card-${focusedSplitId}`);
        if (targetEl) {
            lastScrolledSplitRef.current = focusedSplitId;
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [focusedSplitId, splits.length, effectiveStatusFilter]);

    const isExpanded = (splitId: string, index: number) => {
        if (expandedSplits[splitId] !== undefined) {
            return expandedSplits[splitId];
        }
        if (focusedSplitId && splitId === focusedSplitId) {
            return true;
        }
        // By default expand the first split for quick context, keep the rest shrunk
        return index === 0;
    };

    const toggleSplit = (splitId: string, index: number) => {
        const current = isExpanded(splitId, index);
        setExpandedSplits((prev) => ({
            ...prev,
            [splitId]: !current,
        }));
    };

    const areAllExpanded =
        splits.length > 0 && splits.every((s, idx) => isExpanded(s.splitId, idx));

    const toggleAll = (expand: boolean) => {
        const next: Record<string, boolean> = {};
        splits.forEach((s) => {
            next[s.splitId] = expand;
        });
        setExpandedSplits(next);
    };

    const resolveSplitId = (splitId: string): string => {
        if (!splitId.startsWith('offline_')) return splitId;
        const currentSplit = visibleSplits.find((s) => s.splitId === splitId);
        if (currentSplit) {
            const matchedServerSplit = visibleSplits.find(
                (s) =>
                    !s.splitId.startsWith('offline_') &&
                    s.description === currentSplit.description &&
                    s.totalAmount === currentSplit.totalAmount &&
                    s.paidBy.toLowerCase() === currentSplit.paidBy.toLowerCase()
            );
            if (matchedServerSplit) {
                return matchedServerSplit.splitId;
            }
        }
        return splitId;
    };

    const userMap = useMemo(() => {
        const map = new Map<string, string>();
        for (const p of peopleDetails) {
            if (p.name && p.userId) {
                map.set(p.name.trim().toLowerCase(), p.userId);
            }
        }
        return map;
    }, [peopleDetails]);

    const resolveUserId = (name?: string | null): string | null => {
        if (!name) return null;
        const lower = name.trim().toLowerCase();
        if (
            user?.userId &&
            ((user.name && user.name.trim().toLowerCase() === lower) ||
                (activePerson && activePerson.trim().toLowerCase() === lower))
        ) {
            return user.userId;
        }
        return userMap.get(lower) || null;
    };

    const handleClearMutualOffset = async (pair: MutualZeroOffsetPair) => {
        const key = `offset_${pair.counterparty}`;
        setSettlingKey(key);
        try {
            await Promise.all(
                pair.allSplits.map((ref) =>
                    settleMutation.mutateAsync({
                        splitId: resolveSplitId(ref.splitId),
                        from: ref.from,
                        fromUserId: ref.fromUserId || resolveUserId(ref.from),
                        to: ref.to,
                        toUserId: ref.toUserId || resolveUserId(ref.to),
                        confirmedBy: activePerson,
                    })
                )
            );
            triggerHaptic('success');
            showToast(
                `Cleared ${pair.allSplits.length} mutual offset splits with ${pair.counterparty}!`,
                'check_circle'
            );
        } catch (err: unknown) {
            triggerHaptic('warning');
            showToast(`Failed to clear offset splits: ${String(err)}`, 'error');
        } finally {
            setSettlingKey(null);
        }
    };

    const handleSettle = async (
        splitId: string,
        fromPerson: string,
        toPerson?: string,
        fromUserId?: string | null,
        toUserId?: string | null,
        settled = true,
        settledCurrency?: string,
        settlementMode?: 'UPI' | 'CASH' | 'TRANSFER'
    ) => {
        const targetSplitId = resolveSplitId(splitId);

        const key = `${splitId}_${fromPerson}`;
        setSettlingKey(key);
        try {
            await settleMutation.mutateAsync({
                splitId: targetSplitId,
                from: fromPerson,
                fromUserId: fromUserId || resolveUserId(fromPerson),
                to: toPerson,
                toUserId: toUserId || (toPerson ? resolveUserId(toPerson) : null),
                confirmedBy: activePerson,
                settled,
                ...(settledCurrency ? { settledCurrency } : {}),
                ...(settlementMode ? { settlementMode } : {}),
            });
            triggerHaptic(settled ? 'success' : 'light');
            showToast(
                settled
                    ? `Payment from ${fromPerson} confirmed settled!`
                    : `Reset ${fromPerson}'s status back to Pending.`,
                settled ? 'check_circle' : 'undo'
            );
        } catch (err: unknown) {
            triggerHaptic('warning');
            showToast(`Failed to settle: ${String(err)}`, 'error');
        } finally {
            setSettlingKey(null);
        }
    };

    const handleMarkPaid = async ({
        splitId,
        fromPerson,
        toPerson,
        fromUserId,
        toUserId,
        amount,
        description,
    }: {
        splitId: string;
        fromPerson: string;
        toPerson: string;
        fromUserId?: string | null;
        toUserId?: string | null;
        amount: number;
        description?: string;
    }) => {
        if (markingPaidKey) return;
        const key = `${splitId}_${fromPerson}`;
        setMarkingPaidKey(key);
        try {
            await triggerMarkPaymentSent({
                mutateAsync: markPaymentSentMutation.mutateAsync,
                showToast,
                from: fromPerson,
                to: toPerson,
                amount,
                description,
                splitId,
                fromUserId,
                toUserId,
                requestedBy: claimedPerson || fromPerson,
                peopleDetails,
                resolveSplitId,
                resolveUserId,
            });
        } finally {
            setMarkingPaidKey(null);
        }
    };

    const handlePingCreditor = async ({
        splitId,
        fromPerson,
        toPerson,
        fromUserId,
        toUserId,
        amount,
        description,
        needsUpi,
    }: {
        splitId: string;
        fromPerson: string;
        toPerson: string;
        fromUserId?: string | null;
        toUserId?: string | null;
        amount: number;
        description?: string;
        needsUpi?: boolean;
    }) => {
        if (pingingKey) return;
        const key = `${splitId}_${fromPerson}`;
        setPingingKey(key);
        try {
            await triggerPingCreditor({
                showToast,
                from: fromPerson,
                to: toPerson,
                amount,
                description,
                splitIds: [splitId],
                fromUserId,
                toUserId,
                requestedBy: claimedPerson || fromPerson,
                needsUpi,
                peopleDetails,
                resolveSplitId,
                resolveUserId,
            });
        } finally {
            setPingingKey(null);
        }
    };

    const handleRemind = async (splitId: string, fromPerson: string, toPerson: string) => {
        const key = `${splitId}_${fromPerson}`;
        if (remindingKey === key) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            triggerHaptic('warning');
            showToast('Internet connection required to send reminders.', 'cloud_off');
            return;
        }

        let targetSplitId = splitId;
        if (targetSplitId.startsWith('offline_')) {
            const currentSplit = visibleSplits.find((s) => s.splitId === splitId);
            if (currentSplit) {
                const matchedServerSplit = visibleSplits.find(
                    (s) =>
                        !s.splitId.startsWith('offline_') &&
                        s.description === currentSplit.description &&
                        s.totalAmount === currentSplit.totalAmount &&
                        s.paidBy.toLowerCase() === currentSplit.paidBy.toLowerCase()
                );
                if (matchedServerSplit) {
                    targetSplitId = matchedServerSplit.splitId;
                }
            }
        }

        if (targetSplitId.startsWith('offline_')) {
            triggerHaptic('warning');
            showToast('Split is still syncing offline. Retry in a moment.', 'hourglass_top');
            return;
        }

        setRemindingKey(key);
        try {
            const res = await remindSplitDebtorApi({
                splitId: targetSplitId,
                from: fromPerson,
                to: toPerson,
                requestedBy: activePerson,
            });
            if (res.delivered > 0) {
                triggerHaptic('success');
                showToast(res.message, 'notifications_active');
            } else {
                triggerHaptic('light');
                showToast(res.message, 'notifications_off');
            }
        } catch (err: unknown) {
            triggerHaptic('warning');
            if (err instanceof ApiError) {
                showToast(err.message, err.status === 429 ? 'schedule' : 'error');
            } else {
                showToast('Failed to send reminder.', 'error');
            }
        } finally {
            setRemindingKey(null);
        }
    };

    const handleAddContribution = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedSplitForContribution || contributeMutation.isPending) return;
        const amt = parseFloat(contributionAmount);
        if (!amt || !contributionPerson) return;

        try {
            await contributeMutation.mutateAsync({
                splitId: selectedSplitForContribution.splitId,
                person: contributionPerson,
                userId: resolveUserId(contributionPerson),
                amount: amt,
            });
            triggerHaptic('success');
            const contribCurr = selectedSplitForContribution.nativeCurrency || userNativeCurrency;
            showToast(`Added contribution of ${formatAmountInCurrency(amt, contribCurr)} by ${contributionPerson}!`);
            setSelectedSplitForContribution(null);
            setContributionAmount('');
            setContributionPerson('');
        } catch (err: unknown) {
            triggerHaptic('warning');
            showToast(`Failed to add contribution: ${String(err)}`, 'error');
        }
    };

    const handleShareWhatsapp = (text?: string) => {
        if (!text) return;
        triggerHaptic('light');
        const encoded = encodeURIComponent(text);
        window.open(`https://api.whatsapp.com/send?text=${encoded}`, '_blank');
    };

    const handleShareGroupTripSummary = () => {
        const groupName = activeGroup?.name || tripInfo?.title || 'Trip';
        void shareOrCopySettlementReport(
            {
                groupName,
                activeSplits,
                peopleDetails,
            },
            showToast
        );
    };

    const handleExportCsv = () => {
        const roomName = activeGroup?.name || tripInfo?.title || 'Trip';
        const items = activeSplits.map((s) => ({
            id: s.splitId,
            description: s.description,
            category: s.category || 'General',
            amount: getPersonShareInSplit(s, activePerson),
            timestamp: s.timestamp,
            type: 'SPLIT',
            paidBy: s.paidBy,
            totalBill: s.totalAmount,
        }));
        exportToCsv({
            roomName,
            activePerson,
            items,
        });
        showToast('Splits CSV downloaded!', 'download');
    };

    const handlePrintStatement = () => {
        const roomName = activeGroup?.name || tripInfo?.title || 'Trip';
        const items = activeSplits.map((s) => ({
            id: s.splitId,
            description: s.description,
            category: s.category || 'General',
            amount: getPersonShareInSplit(s, activePerson),
            timestamp: s.timestamp,
            type: 'SPLIT',
            paidBy: s.paidBy,
            totalBill: s.totalAmount,
        }));
        exportToPdf({
            roomName,
            activePerson,
            items,
            activeSplits,
            pairwiseBalances,
        });
        showToast('Splits PDF downloaded!', 'download');
    };

    const handleCopyText = (text?: string, message = 'Summary copied to clipboard!') => {
        if (!text) return;
        triggerHaptic('light');
        navigator.clipboard.writeText(text);
        showToast(message, 'content_copy');
    };

    const formatDisplayDate = (dateStr?: string) => {
        if (!dateStr) return '';
        try {
            const d = new Date(dateStr.replace(' ', 'T'));
            if (!isNaN(d.getTime())) {
                const today = new Date();
                const isToday =
                    d.getDate() === today.getDate() &&
                    d.getMonth() === today.getMonth() &&
                    d.getFullYear() === today.getFullYear();

                if (isToday) return 'Today';

                const yesterday = new Date(today);
                yesterday.setDate(yesterday.getDate() - 1);
                const isYesterday =
                    d.getDate() === yesterday.getDate() &&
                    d.getMonth() === yesterday.getMonth() &&
                    d.getFullYear() === yesterday.getFullYear();

                if (isYesterday) return 'Yesterday';

                return d.toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                });
            }
        } catch {
            // fallback to raw date prefix
        }
        return dateStr.split(' ')[0] || dateStr;
    };

    const getUserSplitStake = (split: Split, activeUser: string) => {
        if (!activeUser) return null;
        const isPayer = split.paidBy.toLowerCase() === activeUser.toLowerCase();
        const isParticipant = split.participants?.some(
            (p) => p.toLowerCase() === activeUser.toLowerCase()
        );

        const splitNativeCurr = split.nativeCurrency || userNativeCurrency;
        if (isPayer) {
            const unpaidToMe =
                split.settlements?.filter(
                    (s) =>
                        s.to.toLowerCase() === activeUser.toLowerCase() &&
                        s.status !== 'SETTLED'
                ) || [];
            const awaitingReceivable = unpaidToMe
                .filter((s) => s.status === 'PAYMENT_SENT')
                .reduce((sum, s) => sum + s.amount, 0);
            const pendingReceivable = unpaidToMe.reduce((sum, s) => sum + s.amount, 0);

            if (awaitingReceivable > 0 && awaitingReceivable === pendingReceivable) {
                return {
                    text: `Verify ${formatAmountInCurrency(awaitingReceivable, splitNativeCurr)} paid`,
                    badgeClass:
                        'bg-status-awaiting-bg text-status-awaiting-text border border-status-awaiting-text/25 font-mono text-[11px] font-bold',
                    icon: 'verified_user',
                };
            }
            if (pendingReceivable > 0) {
                return {
                    text: `You get ${formatAmountInCurrency(pendingReceivable, splitNativeCurr)}`,
                    badgeClass: 'bg-status-settled-bg text-status-settled-text border border-status-settled-text/20 font-mono text-[11px] font-semibold',
                    icon: 'call_received',
                };
            } else if (split.settlements && split.settlements.length > 0) {
                return {
                    text: 'All dues received ✓',
                    badgeClass: 'bg-status-settled-bg text-status-settled-text font-mono text-[11px] font-semibold',
                    icon: 'task_alt',
                };
            }
            return {
                text: 'You paid',
                badgeClass: 'bg-surface-container text-on-surface font-semibold',
                icon: 'check',
            };
        }

        const mySettlement = split.settlements?.find(
            (s) => s.from.toLowerCase() === activeUser.toLowerCase()
        );

        if (mySettlement) {
            if (mySettlement.status === 'PAYMENT_SENT') {
                return {
                    text: 'Paid · Awaiting Confirm',
                    subtext: `for ${mySettlement.to}`,
                    badgeClass:
                        'bg-status-awaiting-bg text-status-awaiting-text font-mono text-[11px] font-bold border border-status-awaiting-text/25',
                    icon: 'hourglass_top',
                };
            }
            if (mySettlement.status === 'PENDING') {
                return {
                    text: `You owe ${formatAmountInCurrency(mySettlement.amount, splitNativeCurr)}`,
                    subtext: `to ${mySettlement.to}`,
                    badgeClass: 'bg-status-pending-bg text-status-pending-text font-mono text-[11px] font-bold border border-status-pending-text/20',
                    icon: 'priority_high',
                };
            } else {
                return {
                    text: 'You settled ✓',
                    badgeClass: 'bg-status-settled-bg text-status-settled-text font-mono text-[11px] font-semibold',
                    icon: 'check_circle',
                };
            }
        }

        if (!isParticipant) {
            return null;
        }

        return null;
    };

    const pairwiseBalances = computePersonalPairwiseBalances(
        activeSplits,
        activePerson,
        peopleDetails
    );

    const activeReceivableDebtors = pairwiseBalances.receivables.map((item) => ({
        debtorName: item.from,
        amount: item.netAmount,
        description: item.hasMutualOffset
            ? `Net after ${formatAmountInCurrency(item.offsetAmount, userNativeCurrency)} offset (${item.allSplits.length} splits)`
            : item.owedToMeSplits.length > 1
              ? `${item.owedToMeSplits.length} splits (${item.owedToMeSplits.map((s) => s.description).join(', ')})`
              : item.owedToMeSplits[0]?.description || 'Split due',
        splitCount: item.allSplits.length,
    }));

    return (
        <div className="flex flex-col w-full pb-12 space-y-4">
            {/* Page Header */}
            <div data-tour="splits-header" className="flex items-start justify-between gap-2 pt-1">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold text-on-surface tracking-tight font-headline">
                        Money Splitter
                    </h1>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                        Group splits, settlement links, and contributions
                    </p>
                </div>
                {activeGroup && (
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setActiveTab('groups');
                        }}
                        className="mt-0.5 h-7 px-2.5 rounded-full bg-primary/10 hover:bg-primary/15 border border-primary/25 text-primary text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 max-w-[140px]"
                        title={`Viewing splits in ${activeGroup.name} • Tap to switch room`}
                    >
                        <AppIcon name={activeGroup.icon || 'groups'} className="text-[13px] shrink-0" />
                        <span className="truncate">{activeGroup.name}</span>
                    </button>
                )}
            </div>

            {/* Filter Toggle: ALL vs ACTIVE vs SETTLED */}
            <div data-tour="splits-filter-tabs">
                <SlidingTabs
                ariaLabel="Filter splits by status"
                value={effectiveStatusFilter}
                onChange={(next) => {
                    setFocusedSplitId(null);
                    setStatusFilter(next);
                }}
                options={(
                    [
                        { id: 'ALL', label: 'All', count: visibleSplits.length },
                        { id: 'ACTIVE', label: 'Active', count: activeSplits.length },
                        { id: 'SETTLED', label: 'Settled', count: settledSplits.length },
                    ] as const
                ).map((tab) => {
                    const isSelected = effectiveStatusFilter === tab.id;
                    return {
                        id: tab.id,
                        label: tab.label,
                        badge: (
                            <span
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full transition-colors duration-200 ${
                                    isSelected
                                        ? 'bg-primary/15 text-primary'
                                        : 'bg-outline-variant/25 text-on-surface-variant'
                                }`}
                            >
                                {tab.count}
                            </span>
                        ),
                    };
                })}
            />
            </div>

            {/* 1-Tap Group WhatsApp Summary & Multi-Debtor QR Share */}
            {(effectiveStatusFilter === 'ALL' || effectiveStatusFilter === 'ACTIVE') && activeSplits.length > 0 && (
                activeReceivableDebtors.length > 0 ? (
                    <div data-tour="splits-share-bar" className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            onClick={handleShareGroupTripSummary}
                            className="h-11 px-3 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 hover:bg-surface-container transition-colors active:scale-[0.99] cursor-pointer shadow-xs"
                        >
                            <AppIcon name="chat" className="text-[#25D366] text-[17px] shrink-0" />
                            <span className="truncate">Debt Summary</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('medium');
                                setGroupCollectData({
                                    title: 'Share Collect QRs to WhatsApp',
                                    subtitle: (activeGroup?.name || tripInfo?.title)
                                        ? `${activeGroup?.name || tripInfo?.title} • Pay ${activePerson}`
                                        : `Pay ${activePerson}`,
                                    currency: userNativeCurrency,
                                    debtors: activeReceivableDebtors,
                                });
                            }}
                            className="h-11 px-3 rounded-xl bg-[#25D366]/12 border border-[#25D366]/35 hover:border-[#25D366]/60 text-xs font-bold text-[#15803d] flex items-center justify-center gap-1.5 transition-colors active:scale-[0.99] cursor-pointer shadow-xs"
                        >
                            <AppIcon name="qr_code_2" className="text-[17px] shrink-0" />
                            <span className="truncate">
                                Share {activeReceivableDebtors.length}{' '}
                                {activeReceivableDebtors.length === 1 ? 'Collect QR' : 'Collect QRs'}
                            </span>
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        data-tour="splits-share-bar"
                        onClick={handleShareGroupTripSummary}
                        className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold text-on-surface flex items-center justify-between hover:bg-surface-container transition-colors active:scale-[0.99] cursor-pointer shadow-2xs"
                    >
                        <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-[#25D366]/15 flex items-center justify-center shrink-0">
                                <AppIcon name="chat" className="text-[#25D366] text-[16px]" />
                            </span>
                            <span className="truncate">Share Group Debt Summary to WhatsApp</span>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] font-bold text-primary shrink-0">
                            <span>Send</span>
                            <AppIcon name="arrow_forward" className="text-[16px]" />
                        </div>
                    </button>
                )
            )}

            {/* Quick Export Actions */}
            {activeSplits.length > 0 && (
                <div className="flex items-center justify-end gap-2 px-1">
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-on-surface-variant hover:text-on-surface bg-surface-container hover:bg-surface-container-high rounded-xl transition-colors cursor-pointer shadow-2xs"
                        title="Download Splits CSV"
                    >
                        <AppIcon name="table_view" className="text-sm text-emerald-600" />
                        <span>Export CSV</span>
                    </button>
                    <button
                        type="button"
                        onClick={handlePrintStatement}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-on-surface-variant hover:text-on-surface bg-surface-container hover:bg-surface-container-high rounded-xl transition-colors cursor-pointer shadow-2xs"
                        title="Download Trip Statement PDF"
                    >
                        <AppIcon name="download" className="text-sm text-primary" />
                        <span>Download PDF</span>
                    </button>
                </div>
            )}

            {/* Zero-Net Cancelled Mutual Offset Banner */}
            {(effectiveStatusFilter === 'ALL' || effectiveStatusFilter === 'ACTIVE') && pairwiseBalances.mutualZeroOffsets.length > 0 && (
                <div className="space-y-2">
                    {pairwiseBalances.mutualZeroOffsets.map((pair, idx) => {
                        const isClearing = settlingKey === `offset_${pair.counterparty}`;
                        const shouldAnimate = shouldAnimateCard(`split-offset-${pair.counterparty}`);
                        return (
                            <div
                                key={`splits-offset-${pair.counterparty}`}
                                style={{ animationDelay: shouldAnimate ? `${Math.min(idx * 35, 240)}ms` : undefined }}
                                className={`px-3.5 py-2.5 rounded-2xl bg-status-settled-bg/45 border border-primary/25 flex items-center justify-between gap-2.5 shadow-2xs ${shouldAnimate ? 'animate-card-enter' : ''}`}
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                        <AppIcon name="swap_horiz" className="text-[18px]" />
                                    </div>
                                    <div className="min-w-0">
                                        <span className="text-xs font-bold text-on-surface block truncate">
                                            {activePerson} ↔ {pair.counterparty} • Net {formatAmountInCurrency(0, userNativeCurrency)}
                                        </span>
                                        <span className="text-[11px] text-on-surface-variant block truncate">
                                            {formatAmountInCurrency(pair.offsetAmount, userNativeCurrency)} cancelled across {pair.allSplits.length} mutual splits
                                        </span>
                                    </div>
                                </div>
                                {canSettle && (
                                    <button
                                        type="button"
                                        disabled={isClearing}
                                        onClick={() => void handleClearMutualOffset(pair)}
                                        className="h-8 px-2.5 rounded-xl bg-primary text-on-primary text-[11px] font-bold flex items-center gap-1 shadow-2xs hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                                        title={`Mark both directions (${pair.allSplits.length} splits) as settled`}
                                    >
                                        <AppIcon
                                            name={isClearing ? 'hourglass_top' : 'done_all'}
                                            className="text-[14px]"
                                        />
                                        <span>{isClearing ? 'Clearing...' : 'Clear Splits'}</span>
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Splits List */}
            {isLoading ? (
                <SplitsSkeleton />
            ) : splits.length === 0 ? (
                <div className="bg-surface-container-lowest p-8 rounded-2xl text-center text-xs text-on-surface-variant border border-outline-variant/30 space-y-2.5">
                    <AppIcon
                        name={
                            effectiveStatusFilter === 'ACTIVE' && settledSplits.length > 0
                                ? 'task_alt'
                                : 'receipt_long'
                        }
                        className={`text-4xl ${
                            effectiveStatusFilter === 'ACTIVE' && settledSplits.length > 0
                                ? 'text-primary'
                                : 'text-outline-variant'
                        }`}
                    />
                    <p className="font-semibold text-sm text-on-surface">
                        {effectiveStatusFilter === 'ACTIVE' && settledSplits.length > 0
                            ? 'All splits are settled!'
                            : effectiveStatusFilter === 'SETTLED'
                              ? 'No settled splits yet'
                              : 'No splits recorded yet'}
                    </p>
                    <p>
                        {effectiveStatusFilter === 'ACTIVE' && settledSplits.length > 0
                            ? `${settledSplits.length} completed ${settledSplits.length === 1 ? 'split is' : 'splits are'} saved in your split history.`
                            : effectiveStatusFilter === 'SETTLED' && activeSplits.length > 0
                              ? `${activeSplits.length} active ${activeSplits.length === 1 ? 'split is' : 'splits are'} still waiting to be settled.`
                              : 'Create a new split anytime from the Add tab.'}
                    </p>
                    {effectiveStatusFilter === 'ACTIVE' && settledSplits.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setFocusedSplitId(null);
                                setStatusFilter('SETTLED');
                            }}
                            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-primary/10 hover:bg-primary/15 text-primary text-xs font-bold transition-colors cursor-pointer"
                        >
                            <span>
                                View {settledSplits.length} Settled{' '}
                                {settledSplits.length === 1 ? 'Split' : 'Splits'}
                            </span>
                            <AppIcon name="arrow_forward" className="text-[15px]" />
                        </button>
                    )}
                    {effectiveStatusFilter === 'SETTLED' && activeSplits.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setFocusedSplitId(null);
                                setStatusFilter('ACTIVE');
                            }}
                            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-primary/10 hover:bg-primary/15 text-primary text-xs font-bold transition-colors cursor-pointer"
                        >
                            <span>View {activeSplits.length} Active Splits</span>
                            <AppIcon name="arrow_forward" className="text-[15px]" />
                        </button>
                    )}
                </div>
            ) : (
                <div className="space-y-3">
                    {/* Accordion Control Bar */}
                    <div className="flex items-center justify-between px-1">
                        <span className="text-xs text-on-surface-variant font-medium">
                            {splits.length} {splits.length === 1 ? 'split' : 'splits'} • Tap card to expand/shrink
                        </span>
                        <button
                            type="button"
                            onClick={() => toggleAll(!areAllExpanded)}
                            className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                            <AppIcon
                                name={areAllExpanded ? 'unfold_less' : 'unfold_more'}
                                className="text-[16px]"
                            />
                            <span>{areAllExpanded ? 'Collapse All' : 'Expand All'}</span>
                        </button>
                    </div>

                    {splits.map((split, index) => {
                        const totalSettlements = split.settlements?.length || 0;
                        const awaitingSettlements =
                            split.settlements?.filter((s) => s.status === 'PAYMENT_SENT').length || 0;
                        const pendingOnlySettlements =
                            split.settlements?.filter((s) => s.status === 'PENDING').length || 0;
                        const openSettlements = awaitingSettlements + pendingOnlySettlements;
                        const expanded = isExpanded(split.splitId, index);
                        const userStake = getUserSplitStake(split, activePerson);
                        const isOwner =
                            split.createdBy?.toLowerCase() === activePerson.toLowerCase() ||
                            split.paidBy?.toLowerCase() === activePerson.toLowerCase();
                        const catMeta = getCategoryMeta(split.category);
                        const splitCreditorDebtors = (split.settlements || [])
                            .filter(
                                (st) =>
                                    st.status !== 'SETTLED' &&
                                    st.to.toLowerCase() === activePerson.toLowerCase()
                            )
                            .map((st) => ({
                                debtorName: st.from,
                                amount: Math.round(st.amount * 100) / 100,
                                description: split.description,
                                splitCount: 1,
                            }));

                        const shouldAnimate = shouldAnimateCard(`split-${split.splitId}`);

                        return (
                            <div
                                key={split.splitId}
                                id={`split-card-${split.splitId}`}
                                style={{ animationDelay: shouldAnimate ? `${Math.min(index * 35, 240)}ms` : undefined }}
                                className={`bg-surface-container-lowest rounded-2xl border transition-colors ${shouldAnimate ? 'animate-card-enter' : ''} ${expanded
                                        ? 'p-4 border-outline-variant/40 space-y-3.5 shadow-sm'
                                        : 'p-3.5 border-outline-variant/30 hover:border-primary/40 hover:bg-surface-container-lowest/80 shadow-2xs'
                                    } ${focusedSplitId === split.splitId ? 'ring-2 ring-primary/40 border-primary/50' : ''}`}
                            >
                                {/* Split Header / Accordion Trigger */}
                                <div
                                    onClick={() => toggleSplit(split.splitId, index)}
                                    className={`flex flex-col gap-2 cursor-pointer select-none transition-colors ${expanded ? 'pb-3 border-b border-outline-variant/20' : ''
                                        }`}
                                    role="button"
                                    aria-expanded={expanded}
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            toggleSplit(split.splitId, index);
                                        }
                                    }}
                                >
                                    {/* Top Row: Category + Status (Left) & Total Amount + Chevron (Right) */}
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                            <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${catMeta.bgClass} ${catMeta.textClass}`}>
                                                <AppIcon name={catMeta.icon} className="text-[13px]" />
                                                <span className="truncate max-w-[120px]">{split.category}</span>
                                            </span>

                                            {/* Overall Split Status Badge */}
                                            {split.status === 'SETTLED' ? (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-status-settled-bg text-status-settled-text">
                                                    <AppIcon name="done_all" className="text-[13px]" />
                                                    <span>Settled</span>
                                                </span>
                                            ) : openSettlements === 0 ? (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-status-settled-bg text-status-settled-text">
                                                    <AppIcon name="check" className="text-[13px]" />
                                                    <span>All paid</span>
                                                </span>
                                            ) : pendingOnlySettlements === 0 && awaitingSettlements > 0 ? (
                                                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-status-awaiting-bg text-status-awaiting-text">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-status-awaiting-text" />
                                                    <span>{awaitingSettlements} awaiting confirm</span>
                                                </span>
                                            ) : awaitingSettlements > 0 ? (
                                                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-status-awaiting-bg text-status-awaiting-text">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-status-awaiting-text" />
                                                    <span>{awaitingSettlements} sent · {pendingOnlySettlements} due</span>
                                                </span>
                                            ) : openSettlements < totalSettlements ? (
                                                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-status-partial-bg text-status-partial-text">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-[#9333ea]" />
                                                    <span>{openSettlements} of {totalSettlements} due</span>
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-status-pending-bg text-status-pending-text">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-[#d97706]" />
                                                    <span>{openSettlements} due</span>
                                                </span>
                                            )}
                                        </div>

                                        {/* Total Amount & Edit & Chevron */}
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <DualAmount
                                                nativeAmount={split.totalAmount}
                                                originalAmount={split.originalTotalAmount}
                                                currency={split.currency}
                                                nativeCurrency={split.nativeCurrency}
                                                primaryClassName="text-lg sm:text-xl font-bold text-primary font-mono tracking-tight"
                                                secondaryClassName="text-[10px] font-mono text-on-surface-variant"
                                            />
                                            {isOwner && canEditSplit && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setSplitToEdit(split);
                                                    }}
                                                    className="w-7 h-7 rounded-full bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-primary transition-colors cursor-pointer shrink-0"
                                                    title="Edit split details"
                                                    aria-label="Edit split"
                                                >
                                                    <AppIcon name="edit" className="text-[15px]" />
                                                </button>
                                            )}
                                            <div className="w-7 h-7 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant hover:text-primary transition-colors shrink-0">
                                                <AppIcon
                                                    name="keyboard_arrow_down"
                                                    className={`text-[18px] transition-transform duration-200 ${expanded ? 'rotate-180 text-primary' : ''}`}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Middle Row: Description */}
                                    <h3 className="font-bold text-base text-on-surface leading-snug break-words">
                                        {split.description}
                                    </h3>

                                    {/* Bottom Row: Metadata (Payer, participant count, date) & User Stake */}
                                    <div className="flex items-center justify-between gap-2 text-xs text-on-surface-variant flex-wrap pt-0.5">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span>
                                                Paid by <strong className="text-on-surface font-semibold">{split.paidBy}</strong>
                                            </span>
                                            {split.participants && (
                                                <>
                                                    <span className="opacity-40">•</span>
                                                    <span>{split.participants.length} {split.participants.length === 1 ? 'person' : 'people'}</span>
                                                    {(split.splitMode === 'CUSTOM' ||
                                                        ((split.contributions?.length || 0) === 0 &&
                                                            split.participants.length > 1 &&
                                                            split.settlements?.some(
                                                                (s) =>
                                                                    Math.abs(
                                                                        s.amount -
                                                                            split.totalAmount /
                                                                                split.participants.length
                                                                    ) > 0.05
                                                            ))) && (
                                                        <span className="px-1.5 py-0.5 rounded-md bg-secondary/12 text-secondary text-[10px] font-semibold">
                                                            Custom shares
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                            {split.timestamp && (
                                                <>
                                                    <span className="opacity-40">•</span>
                                                    <span title={split.timestamp}>{formatDisplayDate(split.timestamp)}</span>
                                                </>
                                            )}
                                        </div>

                                        {/* User Stake at-a-glance */}
                                        {userStake && (
                                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${userStake.badgeClass}`}>
                                                <AppIcon name={userStake.icon} className="text-[13px]" />
                                                <span>{userStake.text}</span>
                                                {userStake.subtext && <span className="opacity-75 font-normal ml-0.5">{userStake.subtext}</span>}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Accordion Collapsible Content */}
                                {expanded && (
                                    <div className="space-y-3.5 pt-1">
                                        {/* Split ID & Reference Bar (Only displayed in expanded view) */}
                                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/20 text-xs gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <AppIcon name="tag" className="text-primary text-[16px] shrink-0" />
                                                <div className="min-w-0">
                                                    <span className="text-[11px] text-on-surface-variant font-medium block leading-none mb-0.5">
                                                        Split reference ID
                                                    </span>
                                                    <code className="text-xs font-mono font-bold text-on-surface truncate block">
                                                        {split.splitId}
                                                    </code>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleCopyText(split.splitId, 'Split ID copied!');
                                                }}
                                                className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary hover:text-primary-container text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors shrink-0 border border-outline-variant/20"
                                                title="Copy Split ID"
                                            >
                                                <AppIcon name="content_copy" className="text-[14px]" />
                                                <span>Copy ID</span>
                                            </button>
                                        </div>

                                        {/* Participants Avatar Stack */}
                                        <div className="flex items-center justify-between gap-2.5 flex-wrap">
                                            <span className="text-xs text-on-surface-variant font-medium shrink-0">
                                                Participants:
                                            </span>
                                            <AvatarStack
                                                participants={split.participants}
                                                maxVisible={5}
                                                autoCollapseMs={5000}
                                                size="sm"
                                            />
                                        </div>

                                        {/* Contributions (if any) */}
                                        {split.contributions && split.contributions.length > 0 && (
                                            <div className="bg-surface-container-low/50 rounded-xl p-2.5 space-y-1.5 border border-outline-variant/20">
                                                <span className="text-xs font-medium text-on-surface-variant block">
                                                    Recorded partial contributions
                                                </span>
                                                <div className="flex flex-wrap gap-2">
                                                    {split.contributions.map((c, i) => (
                                                        <span
                                                            key={i}
                                                            className="inline-flex items-center gap-1 text-xs bg-surface-container-lowest px-2 py-1 rounded-lg border border-outline-variant/20"
                                                        >
                                                            <span className="font-semibold text-on-surface">
                                                                {c.person}:
                                                            </span>
                                                            <span className="font-mono text-primary font-bold">
                                                                {formatAmountInCurrency(c.amount, split.nativeCurrency || userNativeCurrency)}
                                                            </span>
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Settlements Table */}
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-semibold text-on-surface font-headline">
                                                    Settlements breakdown
                                                </span>
                                                {split.status === 'ACTIVE' && canSettle && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSelectedSplitForContribution(split);
                                                            setContributionPerson(split.participants[0] || '');
                                                        }}
                                                        className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                                                    >
                                                        <AppIcon name="add" className="text-[15px]" />
                                                        <span>Add Contribution</span>
                                                    </button>
                                                )}
                                            </div>

                                            <div className="space-y-2">
                                                {split.settlements?.map((s) => {
                                                    const isPaymentSent = s.status === 'PAYMENT_SENT';
                                                    const isPending = s.status === 'PENDING';
                                                    const isOpen = s.status !== 'SETTLED';
                                                    const isCreditor = s.to.toLowerCase() === activePerson.toLowerCase();
                                                    const isDebtor = s.from.toLowerCase() === activePerson.toLowerCase();

                                                    return (
                                                        <div
                                                            key={`${split.splitId}-settle-${s.from}-${s.to}-${s.amount}`}
                                                            className="p-3 rounded-2xl bg-surface-container-low border border-outline-variant/25 space-y-2.5"
                                                        >
                                                            {/* Row 1: Who owes who + status tag + amount */}
                                                            <div className="flex items-center justify-between gap-2">
                                                                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                                                    <span className="font-semibold text-xs sm:text-sm text-on-surface truncate">
                                                                        {s.from} owes {s.to}
                                                                    </span>
                                                                    <span
                                                                        className={`text-[11px] font-semibold font-mono tracking-wide px-2.5 py-0.5 rounded-full shrink-0 ${
                                                                            isPaymentSent
                                                                                ? 'bg-status-awaiting-bg text-status-awaiting-text border border-status-awaiting-text/25'
                                                                                : isPending
                                                                                  ? 'bg-status-pending-bg text-status-pending-text'
                                                                                  : 'bg-status-settled-bg text-status-settled-text'
                                                                        }`}
                                                                    >
                                                                        {isPaymentSent
                                                                            ? `AWAITING CONFIRM${s.settledCurrency ? ` (${s.settledCurrency})` : ''}`
                                                                            : s.status === 'SETTLED' && s.settledCurrency
                                                                              ? `SETTLED (${s.settledCurrency})`
                                                                              : s.status}
                                                                    </span>
                                                                </div>
                                                                <DualAmount
                                                                    nativeAmount={s.amount}
                                                                    originalAmount={s.originalAmount}
                                                                    currency={split.currency}
                                                                    nativeCurrency={split.nativeCurrency}
                                                                    primaryClassName="font-bold text-sm sm:text-base text-primary font-mono shrink-0"
                                                                    secondaryClassName="text-[10px] font-mono text-on-surface-variant"
                                                                />
                                                            </div>

                                                            {/* Row 2: UPI & Payment Details Trigger */}
                                                            {(() => {
                                                                const resolvedUpiId =
                                                                    s.toUpiId ||
                                                                    peopleDetails.find(
                                                                        (p) => p.name.toLowerCase() === s.to.toLowerCase()
                                                                    )?.upiId;
                                                                if (isDebtor) {
                                                                    return (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setPaymentSettlement({
                                                                                    to: s.to,
                                                                                    from: s.from,
                                                                                    amount: s.amount,
                                                                                    originalAmount: s.originalAmount,
                                                                                    currency: split.currency,
                                                                                    nativeCurrency: split.nativeCurrency,
                                                                                    toUpiId: resolvedUpiId,
                                                                                    upiIntent: s.upiIntent,
                                                                                    description: split.description,
                                                                                    splitId: split.splitId,
                                                                                    isPaymentSent,
                                                                                })
                                                                            }
                                                                            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
                                                                        >
                                                                            <span className="font-mono">
                                                                                {resolvedUpiId
                                                                                    ? `UPI: ${resolvedUpiId} · Details`
                                                                                    : 'View payment details'}
                                                                            </span>
                                                                            <AppIcon name="chevron_right" className="text-[14px]" />
                                                                        </button>
                                                                    );
                                                                }
                                                                return resolvedUpiId ? (
                                                                    <div className="text-[11px] text-on-surface-variant font-mono">
                                                                        UPI: {resolvedUpiId}
                                                                    </div>
                                                                ) : null;
                                                            })()}

                                                            {/* Pairwise Net Context Hint (when mutual offset applies) */}
                                                            {isOpen &&
                                                                (isCreditor || isDebtor) &&
                                                                (() => {
                                                                    const otherKey = (isCreditor ? s.from : s.to)
                                                                        .trim()
                                                                        .toLowerCase();
                                                                    const netMeta =
                                                                        pairwiseBalances.counterpartyLookup[otherKey];
                                                                    if (!netMeta || !netMeta.hasMutualOffset) {
                                                                        return null;
                                                                    }
                                                                    const netCurr = split.nativeCurrency || userNativeCurrency;
                                                                    const hintText =
                                                                        netMeta.netSigned === 0
                                                                            ? `Overall pairwise net with ${netMeta.counterparty}: ${formatAmountInCurrency(0, netCurr)} (${formatAmountInCurrency(netMeta.offsetAmount, netCurr)} offset)`
                                                                            : netMeta.netSigned > 0
                                                                              ? `Overall pairwise net: ${netMeta.counterparty} owes ${formatAmountInCurrency(netMeta.netSigned, netCurr)} (after ${formatAmountInCurrency(netMeta.offsetAmount, netCurr)} offset)`
                                                                              : `Overall pairwise net: You owe ${netMeta.counterparty} ${formatAmountInCurrency(Math.abs(netMeta.netSigned), netCurr)} (after ${formatAmountInCurrency(netMeta.offsetAmount, netCurr)} offset)`;
                                                                    return (
                                                                        <div className="px-2 py-1 rounded-lg bg-primary/8 border border-primary/20 text-[11px] font-medium text-primary flex items-center gap-1.5">
                                                                            <AppIcon name="swap_horiz" className="text-[14px] shrink-0" />
                                                                            <span className="truncate">{hintText}</span>
                                                                        </div>
                                                                    );
                                                                })()}

                                                            {/* Intermediate Status Info Banner */}
                                                            {isPaymentSent && (
                                                                <div className="px-2.5 py-1.5 rounded-xl bg-status-awaiting-bg/70 border border-status-awaiting-text/20 text-[11px] font-medium text-status-awaiting-text flex items-center gap-1.5">
                                                                    <AppIcon name={isCreditor ? 'verified_user' : 'hourglass_top'} className="text-[14px] shrink-0" />
                                                                    <span>
                                                                        {isCreditor
                                                                            ? `${s.from} marked ${formatAmountInCurrency(s.amount, split.nativeCurrency || userNativeCurrency)} as paid — verify & confirm.`
                                                                            : isDebtor
                                                                              ? `You marked ${formatAmountInCurrency(s.amount, split.nativeCurrency || userNativeCurrency)} paid — waiting for ${s.to} to validate & confirm.`
                                                                              : `${s.from} marked paid — awaiting confirmation from ${s.to}.`}
                                                                    </span>
                                                                </div>
                                                            )}

                                                            {/* Row 3: Action Buttons (Dedicated Line Below Details) */}
                                                            {isOpen && canSettle && (
                                                                <>
                                                                    {/* Creditor: Collect via QR, Remind/Undo & Verify/Confirm */}
                                                                    {isCreditor && (() => {
                                                                        const spNative = normalizeCurrency(split.nativeCurrency, 'INR');
                                                                        const spLogged = normalizeCurrency(split.currency, spNative);
                                                                        const isForeignSplit = spLogged !== spNative && s.originalAmount !== undefined;
                                                                        return (
                                                                            <div className="pt-2 border-t border-outline-variant/15 flex flex-wrap items-center gap-1.5">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        setCollectSettlement({
                                                                                            debtorName: s.from,
                                                                                            amount: s.amount,
                                                                                            currency: split.nativeCurrency || userNativeCurrency,
                                                                                            splitId: split.splitId,
                                                                                            description: split.description,
                                                                                        })
                                                                                    }
                                                                                    className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-semibold flex items-center justify-center gap-1 transition-colors border border-outline-variant/30 cursor-pointer active:scale-[0.99] whitespace-nowrap"
                                                                                    title={`Show QR code to collect ${formatAmountInCurrency(s.amount, spNative)} from ${s.from}`}
                                                                                >
                                                                                    <AppIcon name="qr_code_2" className="text-[16px] text-primary shrink-0" />
                                                                                    <span>Show QR</span>
                                                                                </button>
                                                                                {isPaymentSent ? (
                                                                                    <button
                                                                                        type="button"
                                                                                        disabled={
                                                                                            settlingKey === `${split.splitId}_${s.from}` ||
                                                                                            settlingKey === `offset_${s.from}` ||
                                                                                            settlingKey === `offset_${s.to}`
                                                                                        }
                                                                                        onClick={() => handleSettle(split.splitId, s.from, s.to, s.fromUserId, s.toUserId, false)}
                                                                                        className="h-9 px-2.5 rounded-xl bg-surface-container hover:bg-error-container/40 text-on-surface-variant hover:text-error border border-outline-variant/30 text-xs font-semibold flex items-center justify-center gap-1 transition-colors disabled:opacity-50 cursor-pointer active:scale-[0.99] shrink-0 whitespace-nowrap"
                                                                                        title={`Payment not received yet — reset ${s.from} to Pending`}
                                                                                    >
                                                                                        <AppIcon name="undo" className="text-[15px]" />
                                                                                        <span>Unpaid</span>
                                                                                    </button>
                                                                                ) : (
                                                                                    <button
                                                                                        type="button"
                                                                                        disabled={
                                                                                            remindingKey === `${split.splitId}_${s.from}` ||
                                                                                            settlingKey === `${split.splitId}_${s.from}` ||
                                                                                            settlingKey === `offset_${s.from}` ||
                                                                                            settlingKey === `offset_${s.to}`
                                                                                        }
                                                                                        onClick={() => void handleRemind(split.splitId, s.from, s.to)}
                                                                                        className="h-9 px-2.5 rounded-xl bg-status-awaiting-bg/85 hover:bg-status-awaiting-bg text-status-awaiting-text border border-status-awaiting-text/25 text-xs font-bold flex items-center justify-center gap-1 transition-colors disabled:opacity-50 cursor-pointer active:scale-[0.99] shrink-0 whitespace-nowrap"
                                                                                        title={`Send push payment reminder to ${s.from}`}
                                                                                        aria-label={`Remind ${s.from}`}
                                                                                    >
                                                                                        <AppIcon
                                                                                            name={
                                                                                                remindingKey === `${split.splitId}_${s.from}`
                                                                                                    ? 'hourglass_top'
                                                                                                    : 'notifications_active'
                                                                                            }
                                                                                            className="text-[15px]"
                                                                                        />
                                                                                        <span>
                                                                                            {remindingKey === `${split.splitId}_${s.from}`
                                                                                                ? 'Sending'
                                                                                                : 'Remind'}
                                                                                        </span>
                                                                                    </button>
                                                                                )}
                                                                                {!isForeignSplit ? (
                                                                                    <button
                                                                                        type="button"
                                                                                        disabled={
                                                                                            settlingKey === `${split.splitId}_${s.from}` ||
                                                                                            settlingKey === `offset_${s.from}` ||
                                                                                            settlingKey === `offset_${s.to}`
                                                                                        }
                                                                                        onClick={() => handleSettle(split.splitId, s.from, s.to, s.fromUserId, s.toUserId)}
                                                                                        className={`flex-1 min-w-0 h-9 px-2.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1 shadow-2xs disabled:opacity-50 cursor-pointer active:scale-[0.99] whitespace-nowrap ${
                                                                                            isPaymentSent
                                                                                                ? 'bg-primary text-on-primary hover:bg-primary/90'
                                                                                                : 'bg-primary-fixed hover:bg-primary text-on-primary-fixed hover:text-on-primary'
                                                                                        }`}
                                                                                        title={`Confirm you have received ${formatAmountInCurrency(s.amount, spNative)} from ${s.from}`}
                                                                                        aria-label={`Confirm receipt of ${formatAmountInCurrency(s.amount, spNative)} from ${s.from}`}
                                                                                    >
                                                                                        <AppIcon name="done_all" className="text-[15px]" />
                                                                                        <span>{isPaymentSent ? 'Verify & Confirm' : 'Confirm'}</span>
                                                                                    </button>
                                                                                ) : (
                                                                                    <div className="basis-full grid grid-cols-2 gap-1.5">
                                                                                        <button
                                                                                            type="button"
                                                                                            disabled={settlingKey === `${split.splitId}_${s.from}`}
                                                                                            onClick={() =>
                                                                                                handleSettle(
                                                                                                    split.splitId,
                                                                                                    s.from,
                                                                                                    s.to,
                                                                                                    s.fromUserId,
                                                                                                    s.toUserId,
                                                                                                    true,
                                                                                                    spNative,
                                                                                                    spNative === 'INR' ? 'UPI' : 'TRANSFER'
                                                                                                )
                                                                                            }
                                                                                            className="min-w-0 h-9 px-2.5 rounded-xl bg-primary text-on-primary hover:bg-primary/90 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                                                                                            title={`Confirm settled in ${spNative}`}
                                                                                        >
                                                                                            <AppIcon name="done_all" className="text-[14px] shrink-0" />
                                                                                            <span className="truncate font-mono">
                                                                                                {formatAmountInCurrency(s.amount, spNative)}
                                                                                            </span>
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            disabled={settlingKey === `${split.splitId}_${s.from}`}
                                                                                            onClick={() =>
                                                                                                handleSettle(
                                                                                                    split.splitId,
                                                                                                    s.from,
                                                                                                    s.to,
                                                                                                    s.fromUserId,
                                                                                                    s.toUserId,
                                                                                                    true,
                                                                                                    spLogged,
                                                                                                    'CASH'
                                                                                                )
                                                                                            }
                                                                                            className="min-w-0 h-9 px-2.5 rounded-xl bg-secondary/15 hover:bg-secondary hover:text-on-secondary text-secondary text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                                                                                            title={`Confirm settled in ${spLogged}`}
                                                                                        >
                                                                                            <AppIcon name="payments" className="text-[14px] shrink-0" />
                                                                                            <span className="truncate font-mono">
                                                                                                {formatAmountInCurrency(s.originalAmount!, spLogged)}
                                                                                            </span>
                                                                                        </button>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        );
                                                                    })()}

                                                                    {/* Debtor: WhatsApp / Notify Creditor / Mark Paid / View Status */}
                                                                    {isDebtor && (() => {
                                                                        const resolvedUpiId =
                                                                            s.toUpiId ||
                                                                            peopleDetails.find(
                                                                                (p) => p.name.toLowerCase() === s.to.toLowerCase()
                                                                            )?.upiId;
                                                                        const rowKey = `${split.splitId}_${s.from}`;
                                                                        const isMarkingThis = markingPaidKey === rowKey;
                                                                        const isPingingThis = pingingKey === rowKey;

                                                                        return (
                                                                            <div className="pt-2 border-t border-outline-variant/15 flex items-center gap-2">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        openDebtorWhatsAppMessage({
                                                                                            from: s.from,
                                                                                            to: s.to,
                                                                                            amount: s.amount,
                                                                                            currency: split.nativeCurrency || userNativeCurrency,
                                                                                            description: split.description,
                                                                                            toUpiId: resolvedUpiId,
                                                                                            isPaymentSent,
                                                                                        })
                                                                                    }
                                                                                    className="w-9 h-9 rounded-xl bg-surface-container-high hover:bg-[#25D366]/10 border border-outline-variant/30 flex items-center justify-center transition-colors cursor-pointer active:scale-95 shrink-0"
                                                                                    title={`Message ${s.to} on WhatsApp`}
                                                                                    aria-label={`Message ${s.to} on WhatsApp`}
                                                                                >
                                                                                    <AppIcon name="chat" className="text-[16px] text-[#25D366]" />
                                                                                </button>

                                                                                {isPaymentSent ? (
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() =>
                                                                                            setPaymentSettlement({
                                                                                                to: s.to,
                                                                                                from: s.from,
                                                                                                amount: s.amount,
                                                                                                toUpiId: resolvedUpiId,
                                                                                                upiIntent: s.upiIntent,
                                                                                                description: split.description,
                                                                                                splitId: split.splitId,
                                                                                                currency: split.currency,
                                                                                                originalAmount: s.originalAmount,
                                                                                                nativeCurrency: split.nativeCurrency,
                                                                                                isPaymentSent: true,
                                                                                            })
                                                                                        }
                                                                                        className="flex-1 h-9 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-[0.99] bg-status-awaiting-bg text-status-awaiting-text border border-status-awaiting-text/30 hover:opacity-90"
                                                                                    >
                                                                                        <AppIcon name="hourglass_top" className="text-[16px]" />
                                                                                        <span>Awaiting {s.to}&apos;s Confirm · Details</span>
                                                                                    </button>
                                                                                ) : (
                                                                                    <>
                                                                                        <button
                                                                                            type="button"
                                                                                            disabled={pingingKey !== null}
                                                                                            onClick={() =>
                                                                                                void handlePingCreditor({
                                                                                                    splitId: split.splitId,
                                                                                                    fromPerson: s.from,
                                                                                                    toPerson: s.to,
                                                                                                    fromUserId: s.fromUserId,
                                                                                                    toUserId: s.toUserId,
                                                                                                    amount: s.amount,
                                                                                                    description: split.description,
                                                                                                    needsUpi: !resolvedUpiId,
                                                                                                })
                                                                                            }
                                                                                            className="w-9 h-9 rounded-xl bg-surface-container-high hover:bg-status-pending-bg text-tertiary border border-outline-variant/30 flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
                                                                                            title={`Send push notification to ${s.to} about this payment`}
                                                                                            aria-label={`Notify ${s.to} in SplitNest`}
                                                                                        >
                                                                                            <AppIcon
                                                                                                name={isPingingThis ? 'hourglass_top' : 'notifications_active'}
                                                                                                className="text-[16px]"
                                                                                            />
                                                                                        </button>

                                                                                        <button
                                                                                            type="button"
                                                                                            disabled={markingPaidKey !== null}
                                                                                            onClick={() =>
                                                                                                void handleMarkPaid({
                                                                                                    splitId: split.splitId,
                                                                                                    fromPerson: s.from,
                                                                                                    toPerson: s.to,
                                                                                                    fromUserId: s.fromUserId,
                                                                                                    toUserId: s.toUserId,
                                                                                                    amount: s.amount,
                                                                                                    description: split.description,
                                                                                                })
                                                                                            }
                                                                                            className="flex-1 h-9 px-3 rounded-xl bg-primary-fixed hover:bg-primary text-on-primary-fixed hover:text-on-primary border border-primary/20 text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer active:scale-[0.99] whitespace-nowrap disabled:opacity-50"
                                                                                            title={`Already paid ${formatAmountInCurrency(s.amount, split.nativeCurrency || 'INR')}? Notify ${s.to} to confirm`}
                                                                                        >
                                                                                            <AppIcon
                                                                                                name={isMarkingThis ? 'hourglass_top' : 'check_circle'}
                                                                                                className="text-[15px]"
                                                                                            />
                                                                                            <span>{isMarkingThis ? 'Marking...' : 'Mark Paid'}</span>
                                                                                        </button>
                                                                                    </>
                                                                                )}
                                                                            </div>
                                                                        );
                                                                    })()}

                                                                    {/* Third Party Viewing */}
                                                                    {!isDebtor && !isCreditor && (
                                                                        <div className="pt-1.5 border-t border-outline-variant/15 flex items-center justify-center text-[11px] text-on-surface-variant/80 italic">
                                                                            <span>
                                                                                {isPaymentSent
                                                                                    ? `${s.from} marked paid — awaiting confirmation from ${s.to}`
                                                                                    : `Settlement pending between ${s.from} and ${s.to}`}
                                                                            </span>
                                                                        </div>
                                                                    )}
                                                                </>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Multi-Debtor Named QR Share + WhatsApp Group Summary */}
                                        {(splitCreditorDebtors.length > 0 || split.notifications?.groupSummary) && (
                                            <div className="pt-2 space-y-2 border-t border-outline-variant/20">
                                                {splitCreditorDebtors.length > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            triggerHaptic('medium');
                                                            setGroupCollectData({
                                                                title: `Share QRs — ${split.description}`,
                                                                subtitle: `Split total ${formatAmountInCurrency(split.totalAmount, split.nativeCurrency || userNativeCurrency)}`,
                                                                currency: split.nativeCurrency || userNativeCurrency,
                                                                debtors: splitCreditorDebtors,
                                                            });
                                                        }}
                                                        className="w-full h-9 px-3 rounded-xl bg-[#25D366]/12 border border-[#25D366]/35 hover:border-[#25D366]/60 text-[#15803d] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                                                    >
                                                        <AppIcon name="qr_code_2" className="text-[16px]" />
                                                        <span>
                                                            Share {splitCreditorDebtors.length} Named{' '}
                                                            {splitCreditorDebtors.length === 1 ? 'QR' : 'QRs'} to WhatsApp
                                                        </span>
                                                    </button>
                                                )}

                                                {split.notifications?.groupSummary && (
                                                    <div className="flex items-center justify-between gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleShareWhatsapp(split.notifications?.groupSummary)
                                                            }
                                                            className="flex-1 h-9 rounded-xl bg-surface-container text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-surface-container-high transition-colors cursor-pointer border border-outline-variant/20"
                                                        >
                                                            <AppIcon name="chat" className="text-[#25D366] text-[18px]" />
                                                            <span>Share on WhatsApp</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleCopyText(split.notifications?.groupSummary)
                                                            }
                                                            className="h-9 px-3 rounded-xl bg-surface-container-low text-on-surface-variant hover:text-on-surface text-xs font-semibold flex items-center gap-1 cursor-pointer border border-outline-variant/20"
                                                            title="Copy Summary"
                                                        >
                                                            <AppIcon name="content_copy" className="text-[16px]" />
                                                            <span>Copy</span>
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* Owner Management: Edit & Delete Split */}
                                        {(() => {
                                            const canDelete =
                                                isOwner &&
                                                !isRoomClosed &&
                                                (split.settlements?.every((s) => s.status === 'PENDING') ?? true);

                                            if (!isOwner || isFormerActiveGroup) return null;
                                            if (isRoomClosed) {
                                                return (
                                                    <div className="pt-2 border-t border-outline-variant/15 flex items-center justify-between text-[11px] text-on-surface-variant/70 italic">
                                                        <span className="flex items-center gap-1">
                                                            <AppIcon name="lock" className="text-[13px]" />
                                                            <span>Room closed (read-only)</span>
                                                        </span>
                                                        <span className="text-[10px] text-on-surface-variant font-mono">
                                                            By {split.createdBy || split.paidBy}
                                                        </span>
                                                    </div>
                                                );
                                            }

                                            return (
                                                <div className="pt-2 border-t border-outline-variant/15 flex items-center justify-between">
                                                    <div className="flex items-center gap-2">
                                                        {canEditSplit && (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setSplitToEdit(split);
                                                                }}
                                                                className="text-xs text-primary hover:text-primary/80 flex items-center gap-1 font-semibold p-1 rounded-lg hover:bg-primary/10 transition-colors cursor-pointer"
                                                            >
                                                                <AppIcon name="edit" className="text-[16px]" />
                                                                <span>Edit Split</span>
                                                            </button>
                                                        )}
                                                        {canDelete ? (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setSplitToDelete(split);
                                                                }}
                                                                className="text-xs text-error hover:text-error/80 flex items-center gap-1 font-semibold p-1 rounded-lg hover:bg-error/10 transition-colors cursor-pointer"
                                                            >
                                                                <AppIcon name="delete" className="text-[16px]" />
                                                                <span>Delete Split</span>
                                                            </button>
                                                        ) : (
                                                            <span className="text-[11px] text-on-surface-variant/70 italic flex items-center gap-1">
                                                                <AppIcon name="lock" className="text-[13px]" />
                                                                <span>Cannot delete (dues settled)</span>
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="text-[10px] text-on-surface-variant font-mono">
                                                        By {split.createdBy || split.paidBy}
                                                    </span>
                                                </div>
                                            );
                                        })()}

                                        {/* Bottom Shrink Button */}
                                        <button
                                            type="button"
                                            onClick={() => toggleSplit(split.splitId, index)}
                                            className="w-full py-1 text-[11px] font-semibold text-on-surface-variant hover:text-primary flex items-center justify-center gap-1 cursor-pointer transition-colors border-t border-outline-variant/15 pt-1.5"
                                        >
                                            <AppIcon name="keyboard_arrow_up" className="text-[15px]" />
                                            <span>Collapse card</span>
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Add Contribution Modal */}
            {selectedSplitForContribution && (
                <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
                    <div className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-outline-variant/30 space-y-4">
                        <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20">
                            <div>
                                <h3 className="font-bold text-base text-on-surface">
                                    Add Contribution
                                </h3>
                                <p className="text-xs text-on-surface-variant">
                                    {selectedSplitForContribution.description}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedSplitForContribution(null)}
                                aria-label="Close contribution modal"
                                className="w-7 h-7 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
                            >
                                <AppIcon name="close" className="text-[16px]" />
                            </button>
                        </div>

                        <form onSubmit={handleAddContribution} className="space-y-3.5">
                            <div>
                                <label htmlFor="contribute-person-select" className="text-xs font-semibold text-on-surface-variant block mb-1">
                                    Contributing Person
                                </label>
                                <select
                                    id="contribute-person-select"
                                    value={contributionPerson}
                                    onChange={(e) => setContributionPerson(e.target.value)}
                                    className="w-full h-10 px-3 rounded-xl bg-surface-container-low text-sm font-semibold text-on-surface border border-outline-variant/30 focus:outline-none"
                                >
                                    {selectedSplitForContribution.participants.map((p) => (
                                        <option key={p} value={p}>
                                            {p}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <AmountInputCard
                                label="Contribution Amount"
                                currencyCode={selectedSplitForContribution.nativeCurrency || userNativeCurrency}
                                value={contributionAmount}
                                onChangeValue={setContributionAmount}
                                placeholder="0"
                                compact
                                increments={[]}
                            />

                            <div className="flex items-center gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setSelectedSplitForContribution(null)}
                                    className="flex-1 h-10 rounded-xl bg-surface-container text-on-surface-variant text-xs font-semibold cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={contributeMutation.isPending}
                                    className="flex-1 h-10 rounded-xl bg-primary text-on-primary text-xs font-semibold shadow-xs hover:bg-primary-container cursor-pointer"
                                >
                                    {contributeMutation.isPending ? 'Saving...' : 'Submit'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {/* Payment App / UPI Intent Modal */}
            <PaymentModal
                isOpen={!!paymentSettlement}
                onClose={() => setPaymentSettlement(null)}
                settlement={paymentSettlement}
            />

            {/* Creditor's Collect via QR Modal */}
            <CollectQrModal
                isOpen={!!collectSettlement}
                onClose={() => setCollectSettlement(null)}
                data={collectSettlement}
            />

            {/* Batch Multi-Debtor Named QR WhatsApp Share Modal */}
            <GroupCollectQrModal
                isOpen={!!groupCollectData}
                onClose={() => setGroupCollectData(null)}
                data={groupCollectData}
            />

            {/* Edit Split Modal */}
            <EditSplitModal
                isOpen={!!splitToEdit}
                onClose={() => setSplitToEdit(null)}
                split={splitToEdit}
            />

            {/* Delete Confirmation Modal (Step 5) */}
            {splitToDelete && (
                <div
                    className="fixed inset-0 z-60 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
                    onClick={() => setSplitToDelete(null)}
                >
                    <div
                        className="w-full max-w-sm bg-surface-container-lowest rounded-t-3xl sm:rounded-2xl border border-outline-variant/30 p-5 pb-safe shadow-2xl space-y-4 animate-in slide-in-from-bottom duration-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center gap-3 text-error">
                            <div className="w-10 h-10 rounded-full bg-error/10 flex items-center justify-center shrink-0">
                                <AppIcon name="delete_forever" className="text-[22px]" />
                            </div>
                            <div>
                                <h3 className="font-bold text-base text-on-surface">Delete Split?</h3>
                                <p className="text-xs text-on-surface-variant">This action cannot be undone.</p>
                            </div>
                        </div>

                        <div className="p-3 rounded-xl bg-surface-container-low text-xs space-y-1">
                            <div className="font-semibold text-on-surface">{splitToDelete.description}</div>
                            <div className="text-on-surface-variant">
                                Total: <span className="font-mono font-bold text-on-surface">{formatAmountInCurrency(splitToDelete.totalAmount, splitToDelete.nativeCurrency || userNativeCurrency)}</span> • Paid by {splitToDelete.paidBy}
                            </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setSplitToDelete(null)}
                                className="flex-1 h-11 rounded-xl border border-outline-variant/40 text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={deleteMutation.isPending}
                                onClick={async () => {
                                    try {
                                        await deleteMutation.mutateAsync({
                                            splitId: splitToDelete.splitId,
                                            requestedBy: activePerson,
                                        });
                                        triggerHaptic('success');
                                        showToast('Split deleted successfully!', 'delete');
                                        setSplitToDelete(null);
                                    } catch (err: unknown) {
                                        triggerHaptic('warning');
                                        showToast(`Failed to delete split: ${String(err)}`, 'error');
                                    }
                                }}
                                className="flex-1 h-11 rounded-xl bg-error text-on-error text-xs font-bold shadow-xs hover:bg-error/90 transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                                <AppIcon
                                    name={deleteMutation.isPending ? 'hourglass_top' : 'delete'}
                                    className="text-[16px]"
                                />
                                <span>{deleteMutation.isPending ? 'Deleting...' : 'Delete'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default SplitsPage;
