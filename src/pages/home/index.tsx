import { useState, useMemo, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useExpense } from '../../context';
import {
    ApiError,
    queryKeys,
    remindSplitDebtorApi,
    useSpendings,
    useSplits,
    useSettleParticipantMutation,
    useMarkPaymentSentMutation,
    useDeleteExpenseMutation,
    useTripInfo,
    usePeopleDetails,
    usePushConfig,
    usePushStatus,
    useLoans,
} from '../../api';
import {
    AppIcon,
    Avatar,
    DashboardPendingSkeleton,
    RecentExpensesSkeleton,
    PaymentModal,
    type PaymentSettlementData,
    CollectQrModal,
    type CollectQrModalData,
    GroupCollectQrModal,
    type GroupCollectQrModalData,
    SpendHistoryModal,
    SwipeableRow,
    DualAmount,
    IOSActionSheet,
    type ActionSheetItemData,
    EditExpenseModal,
    type EditExpenseItem,
    AmbientBudgetCard,
} from '../../components';
import { triggerHaptic } from '../../utils/haptics';
import { parseCustomDate, formatPurchaseTime, getCategoryMeta } from '../../utils/formatters';
import {
    computePersonalPairwiseBalances,
    type PairwiseSettlementRef,
} from '../../utils/pairwiseNetting';
import { shouldAnimateCard, resetAnimationSanityRegistry } from '../../utils/animationSanity';
import { shareOrCopySettlementReport } from '../../utils/settlementReport';
import {
    openDebtorWhatsAppMessage,
    triggerMarkPaymentSent,
    triggerPingCreditor,
} from '../../utils/paymentSentAction';
import {
    dismissPushPrompt,
    enablePushNotifications,
    getNotificationPermissionState,
    isIosSafariNotStandalone,
    isPushPausedLocally,
    isPushPromptDismissed,
    isPushSupported,
} from '../../utils/pushNotifications';

export function Dashboard() {
    const {
        user,
        isAuthenticated,
        activeGroup,
        isFormerActiveGroup,
        isRoomArchived,
        isRoomClosed,
        activePerson,
        setActivePerson,
        claimedPerson,
        isDeviceClaimed,
        setActiveTab,
        openAddWithIntent,
        showToast,
    } = useExpense();
    const queryClient = useQueryClient();
    const { data: spendings, isLoading: isSpendingsLoading } = useSpendings(activePerson);
    const { data: allSplits = [], isLoading: isSplitsLoading } = useSplits();
    const { data: tripInfo } = useTripInfo();
    const { data: peopleDetails = [] } = usePeopleDetails();
    const { data: loansData } = useLoans(user?.userId, isAuthenticated);
    const { data: pushConfig } = usePushConfig(isDeviceClaimed);
    const { data: pushStatus } = usePushStatus(isDeviceClaimed);
    const [showSpendHistory, setShowSpendHistory] = useState(false);

    const canAddExpense = !isFormerActiveGroup && !isRoomArchived && !isRoomClosed;
    const canSettle = !isFormerActiveGroup && !isRoomClosed;

    const settleMutation = useSettleParticipantMutation();
    const markPaymentSentMutation = useMarkPaymentSentMutation();
    const deleteExpenseMutation = useDeleteExpenseMutation();
    const [expenseToDelete, setExpenseToDelete] = useState<{
        id: string;
        description: string;
        amount: number;
        category: string;
        timestamp?: string;
    } | null>(null);
    const [actionSheetItem, setActionSheetItem] = useState<ActionSheetItemData | null>(null);
    const [expenseToEdit, setExpenseToEdit] = useState<EditExpenseItem | null>(null);
    const [paymentSettlement, setPaymentSettlement] = useState<PaymentSettlementData | null>(null);
    const [collectSettlement, setCollectSettlement] = useState<CollectQrModalData | null>(null);
    const [groupCollectData, setGroupCollectData] = useState<GroupCollectQrModalData | null>(null);
    const [settlingKey, setSettlingKey] = useState<string | null>(null);
    const [remindingKey, setRemindingKey] = useState<string | null>(null);
    const [markingPaidKey, setMarkingPaidKey] = useState<string | null>(null);
    const [pingingKey, setPingingKey] = useState<string | null>(null);
    const [expandedOwed, setExpandedOwed] = useState<Record<string, boolean>>({});
    const [expandedOwedToMe, setExpandedOwedToMe] = useState<Record<string, boolean>>({});
    const [expandedOffsets, setExpandedOffsets] = useState<Record<string, boolean>>({});
    const [isPushPromptDismissedState, setIsPushPromptDismissedState] = useState(() =>
        isPushPromptDismissed()
    );
    const [isEnablingPush, setIsEnablingPush] = useState(false);
    const [showIosPushGuide, setShowIosPushGuide] = useState(false);
    const [pushEnabledLocally, setPushEnabledLocally] = useState(false);

    const activePersonRef = useRef(activePerson);
    const peopleDetailsRef = useRef(peopleDetails);

    useEffect(() => {
        activePersonRef.current = activePerson;
    }, [activePerson]);

    useEffect(() => {
        peopleDetailsRef.current = peopleDetails;
    }, [peopleDetails]);

    useEffect(() => {
        const handleUrlActionParams = () => {
            if (typeof window === 'undefined') return;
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

        handleUrlActionParams();
        window.addEventListener('popstate', handleUrlActionParams);
        return () => {
            window.removeEventListener('popstate', handleUrlActionParams);
        };
    }, [setActivePerson]);

    // Reset animation sanity registry on context switch (switching room or active person)
    useEffect(() => {
        resetAnimationSanityRegistry();
    }, [activeGroup?.groupId, activePerson]);

    const visibleSplits = useMemo(
        () => allSplits.filter((s) => (s.status || 'ACTIVE').toUpperCase() !== 'DELETED'),
        [allSplits]
    );
    const activeSplits = useMemo(
        () => visibleSplits.filter((s) => (s.status || 'ACTIVE').toUpperCase() === 'ACTIVE'),
        [visibleSplits]
    );

    // Date checker for today
    const isTodayDate = (dateStr?: string) => {
        const d = parseCustomDate(dateStr);
        if (!d) return false;
        const now = new Date();
        return (
            d.getDate() === now.getDate() &&
            d.getMonth() === now.getMonth() &&
            d.getFullYear() === now.getFullYear()
        );
    };

    // 1. Direct personal expenses logged by activePerson (excluding auto-recorded split rows)
    const { personalDirectExpenses, recordedSplitsSum, recordedSplitsTodaySum } = useMemo(() => {
        const directExpenseList = spendings?.allExpenses || spendings?.recentExpenses || [];
        const personal = directExpenseList.filter(
            (exp) => !exp.description?.toLowerCase().includes('(split:')
        );
        const recorded = directExpenseList.filter((exp) =>
            exp.description?.toLowerCase().includes('(split:')
        );
        const sum = recorded.reduce((t, e) => t + (e.amount || 0), 0);
        const todaySum = recorded
            .filter((e) => isTodayDate(e.timestamp))
            .reduce((t, e) => t + (e.amount || 0), 0);
        return {
            personalDirectExpenses: personal,
            recordedSplitsSum: sum,
            recordedSplitsTodaySum: todaySum,
        };
    }, [spendings]);

    // 2. Split expenses where activePerson participated or paid upfront (excluding deleted splits)
    const userSplitItems = useMemo(() => {
        const lowerActive = activePerson.toLowerCase();
        return allSplits
            .filter((split) =>
                split.status?.toUpperCase() !== 'DELETED' &&
                (split.participants?.some(
                    (p) => p.toLowerCase() === lowerActive
                ) ||
                split.paidBy?.toLowerCase() === lowerActive)
            )
            .map((split) => {
                const isParticipant = split.participants?.some(
                    (p) => p.toLowerCase() === lowerActive
                );
                const count = split.participants?.length || 1;
                // Check if there is an explicit settlement for activePerson (e.g. custom shares or pairwise dues)
                const mySettlement = split.settlements?.find(
                    (s) => s.from.toLowerCase() === lowerActive
                );
                let myShare = 0;
                if (mySettlement) {
                    myShare = mySettlement.amount;
                } else if (isParticipant) {
                    if (split.paidBy?.toLowerCase() === lowerActive && split.settlements && split.settlements.length > 0) {
                        const othersOwe = split.settlements.reduce((sum, s) => sum + s.amount, 0);
                        myShare = Math.max(0, Math.round((split.totalAmount - othersOwe) * 100) / 100);
                    } else {
                        myShare = Math.round((split.totalAmount / count) * 100) / 100;
                    }
                }

                const rate = split.exchangeRate && split.exchangeRate > 0 ? split.exchangeRate : 1;
                const nativeCurr = split.nativeCurrency || 'INR';
                const loggedCurr = split.currency || nativeCurr;
                const origShare =
                    loggedCurr !== nativeCurr
                        ? Math.round((myShare / rate) * 100) / 100
                        : myShare;

                return {
                    id: split.splitId,
                    timestamp: split.timestamp,
                    description: split.description,
                    category: split.category,
                    totalAmount: split.totalAmount,
                    originalTotalAmount: split.originalTotalAmount,
                    currency: loggedCurr,
                    nativeCurrency: nativeCurr,
                    paidBy: split.paidBy,
                    myShare,
                    originalShare: origShare,
                    isToday: isTodayDate(split.timestamp),
                };
            });
    }, [allSplits, activePerson]);

    // 3. User's Personal Spend Totals
    // Deduct any auto-recorded split rows from spendings.total to isolate pure personal direct expenses
    const {
        splitsTotal,
        userTotalSpend,
        userTodaySpend,
        userMonthSpend,
        totalUserExpensesCount,
        upfrontPaidByActiveUser,
    } = useMemo(() => {
        const dTotal = typeof spendings?.directTotal === 'number'
            ? spendings.directTotal
            : typeof spendings?.total === 'number'
            ? Math.max(0, Math.round((spendings.total - recordedSplitsSum) * 100) / 100)
            : personalDirectExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);

        const sTotal = userSplitItems.reduce((sum, s) => sum + s.myShare, 0);
        const uTotalSpend = Math.round((dTotal + sTotal) * 100) / 100;

        const dToday = typeof spendings?.directToday === 'number'
            ? spendings.directToday
            : typeof spendings?.today === 'number'
            ? Math.max(0, Math.round((spendings.today - recordedSplitsTodaySum) * 100) / 100)
            : personalDirectExpenses
                .filter((e) => isTodayDate(e.timestamp))
                .reduce((sum, e) => sum + (e.amount || 0), 0);

        const sToday = userSplitItems
            .filter((s) => s.isToday)
            .reduce((sum, s) => sum + s.myShare, 0);
        const uTodaySpend = Math.round((dToday + sToday) * 100) / 100;

        const uMonthSpend = uTotalSpend;
        const tDirectCount = typeof spendings?.directExpensesCount === 'number'
            ? spendings.directExpensesCount
            : personalDirectExpenses.length;
        const tUserExpensesCount = tDirectCount + userSplitItems.length;

        const upfrontPaid = allSplits
            .filter((s) => s.status?.toUpperCase() !== 'DELETED' && s.paidBy?.toLowerCase() === activePerson.toLowerCase())
            .reduce((sum, s) => sum + s.totalAmount, 0);

        return {
            splitsTotal: sTotal,
            userTotalSpend: uTotalSpend,
            userTodaySpend: uTodaySpend,
            userMonthSpend: uMonthSpend,
            totalUserExpensesCount: tUserExpensesCount,
            upfrontPaidByActiveUser: upfrontPaid,
        };
    }, [spendings, recordedSplitsSum, recordedSplitsTodaySum, personalDirectExpenses, userSplitItems, allSplits, activePerson]);

    const totalGroupSpend = useMemo(
        () => activeSplits.reduce((sum, s) => sum + (s.totalAmount || 0), 0),
        [activeSplits]
    );

    // Combined activity items for activePerson
    const allPersonalItems = useMemo(() => {
        return [
            ...personalDirectExpenses.map((e, idx) => {
                const expId = e.expenseId || e.id || e._id;
                return {
                    id: expId || `direct-${e.payee || ''}-${e.timestamp || ''}-${e.amount || ''}-${idx}`,
                    expenseId: expId,
                    userId: e.userId,
                    description: e.description,
                    category: e.category,
                    amount: e.amount,
                    originalAmount: e.originalAmount,
                    currency: e.currency,
                    nativeCurrency: e.nativeCurrency,
                    exchangeRate: e.exchangeRate,
                    timestamp: e.timestamp,
                    isSplitShare: false,
                    paidBy: e.payee || activePerson,
                    totalBill: e.amount,
                    originalTotalBill: e.originalAmount,
                };
            }),
            ...userSplitItems.map((s) => ({
                id: s.id,
                expenseId: undefined as string | undefined,
                userId: undefined as string | null | undefined,
                description: s.description,
                category: s.category,
                amount: s.myShare,
                originalAmount: s.originalShare,
                currency: s.currency,
                nativeCurrency: s.nativeCurrency,
                timestamp: s.timestamp,
                isSplitShare: true,
                paidBy: s.paidBy,
                totalBill: s.totalAmount,
                originalTotalBill: s.originalTotalAmount,
            })),
        ].sort((a, b) => {
            const timeA = parseCustomDate(a.timestamp)?.getTime() || 0;
            const timeB = parseCustomDate(b.timestamp)?.getTime() || 0;
            return timeB - timeA;
        });
    }, [personalDirectExpenses, userSplitItems, activePerson]);

    // State for instant category filtering on Dashboard
    const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

    // Reset category filter when switching person or room to avoid stranded empty lists
    useEffect(() => {
        setSelectedCategory('ALL');
    }, [activePerson, activeGroup?.groupId]);

    const availableCategories = useMemo(() => {
        const counts = new Map<string, number>();
        allPersonalItems.forEach((item) => {
            const cat = item.category?.trim() || 'General';
            counts.set(cat, (counts.get(cat) || 0) + 1);
        });
        return Array.from(counts.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([category, count]) => ({ category, count }));
    }, [allPersonalItems]);

    const filteredPersonalItems = useMemo(() => {
        if (selectedCategory === 'ALL') return allPersonalItems;
        const target = selectedCategory.toLowerCase();
        return allPersonalItems.filter(
            (item) => (item.category?.trim() || 'General').toLowerCase() === target
        );
    }, [allPersonalItems, selectedCategory]);

    // Recent 10 items for the home overview dashboard
    const combinedRecentItems = useMemo(
        () => filteredPersonalItems.slice(0, 10),
        [filteredPersonalItems]
    );

    // Calculate pairwise-netted personal settlements across active splits
    const pairwiseBalances = useMemo(
        () => computePersonalPairwiseBalances(activeSplits, activePerson, peopleDetails),
        [activeSplits, activePerson, peopleDetails]
    );
    const {
        receivables: groupedOwedToMeList,
        payables: groupedOwedList,
        mutualZeroOffsets,
        totalOwedToYou,
        totalYouOwe,
        netBalance,
        totalOffsetAmount,
    } = pairwiseBalances;

    const receivablesAwaitingVerifyCount = useMemo(
        () => groupedOwedToMeList.filter((g) => g.paymentSentCount > 0).length,
        [groupedOwedToMeList]
    );
    const payablesAwaitingConfirmCount = useMemo(
        () => groupedOwedList.filter((g) => g.paymentSentCount > 0).length,
        [groupedOwedList]
    );

    const resolveSplitId = (splitId: string): string => {
        if (!splitId.startsWith('offline_')) return splitId;
        const currentSplit = allSplits.find((s) => s.splitId === splitId);
        if (currentSplit) {
            const matchedServerSplit = allSplits.find(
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

    const handleSettle = async (
        splitId: string,
        fromPerson: string,
        toPerson: string,
        fromUserId?: string | null,
        toUserId?: string | null,
        settled = true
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
                toUserId: toUserId || resolveUserId(toPerson),
                confirmedBy: activePerson,
                settled,
            });
            triggerHaptic(settled ? 'success' : 'light');
            showToast(
                settled
                    ? `Confirmed receipt of payment from ${fromPerson}!`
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
        key,
        splitIds,
        toPerson,
        toUserId,
        amount,
        description,
    }: {
        key: string;
        splitIds: string[];
        toPerson: string;
        toUserId?: string | null;
        amount: number;
        description?: string;
    }) => {
        if (markingPaidKey) return;
        setMarkingPaidKey(key);
        try {
            await triggerMarkPaymentSent({
                mutateAsync: markPaymentSentMutation.mutateAsync,
                showToast,
                from: activePerson,
                to: toPerson,
                amount,
                description,
                splitIds,
                toUserId,
                requestedBy: claimedPerson || activePerson,
                peopleDetails,
                resolveSplitId,
                resolveUserId,
            });
        } finally {
            setMarkingPaidKey(null);
        }
    };

    const handlePingCreditor = async ({
        key,
        splitIds,
        toPerson,
        toUserId,
        amount,
        description,
        needsUpi,
    }: {
        key: string;
        splitIds: string[];
        toPerson: string;
        toUserId?: string | null;
        amount: number;
        description?: string;
        needsUpi?: boolean;
    }) => {
        if (pingingKey) return;
        setPingingKey(key);
        try {
            await triggerPingCreditor({
                showToast,
                from: activePerson,
                to: toPerson,
                amount,
                description,
                splitIds,
                toUserId,
                requestedBy: claimedPerson || activePerson,
                needsUpi,
                peopleDetails,
                resolveSplitId,
                resolveUserId,
            });
        } finally {
            setPingingKey(null);
        }
    };

    const handleSettleSettlementRefs = async (
        refs: PairwiseSettlementRef[],
        lockKey: string,
        successMessage: string,
        settled = true
    ) => {
        setSettlingKey(lockKey);
        try {
            await Promise.all(
                refs.map((ref) =>
                    settleMutation.mutateAsync({
                        splitId: resolveSplitId(ref.splitId),
                        from: ref.from,
                        fromUserId: ref.fromUserId || resolveUserId(ref.from),
                        to: ref.to,
                        toUserId: ref.toUserId || resolveUserId(ref.to),
                        confirmedBy: activePerson,
                        settled,
                    })
                )
            );
            triggerHaptic(settled ? 'success' : 'light');
            showToast(successMessage, settled ? 'check_circle' : 'undo');
        } catch (err: unknown) {
            triggerHaptic('warning');
            showToast(`Failed to settle: ${String(err)}`, 'error');
        } finally {
            setSettlingKey(null);
        }
    };

    const handleShareSettlementReport = () => {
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

    const handleRemindDebtor = async ({
        key,
        splitIds,
        fromPerson,
        toPerson,
        consolidatedAmount,
        consolidatedCount,
    }: {
        key: string;
        splitIds: string[];
        fromPerson: string;
        toPerson: string;
        consolidatedAmount?: number;
        consolidatedCount?: number;
    }) => {
        if (remindingKey === key) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            triggerHaptic('warning');
            showToast('Internet connection required to send reminders.', 'cloud_off');
            return;
        }

        const resolvedIds = splitIds
            .map((id) => resolveSplitId(id))
            .filter((id) => !id.startsWith('offline_'));

        if (resolvedIds.length === 0) {
            triggerHaptic('warning');
            showToast('Split is still syncing offline. Retry in a moment.', 'hourglass_top');
            return;
        }

        setRemindingKey(key);
        try {
            const res = await remindSplitDebtorApi({
                splitId: resolvedIds[0],
                from: fromPerson,
                to: toPerson,
                requestedBy: activePerson,
                ...(consolidatedCount && consolidatedCount > 1
                    ? { consolidatedAmount, consolidatedCount }
                    : {}),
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
                showToast('Failed to send payment reminder.', 'error');
            }
        } finally {
            setRemindingKey(null);
        }
    };

    const pushSupported = isPushSupported();
    const iosNeedsInstall = isIosSafariNotStandalone();
    const permissionState = getNotificationPermissionState();
    const showPushOptInCard =
        isDeviceClaimed &&
        !isPushPromptDismissedState &&
        !pushEnabledLocally &&
        !isPushPausedLocally() &&
        Boolean(pushConfig?.configured) &&
        (iosNeedsInstall ||
            (pushSupported &&
                permissionState === 'default' &&
                !pushStatus?.subscribed));

    const handleEnableDashboardPush = async () => {
        if (isEnablingPush) return;
        if (iosNeedsInstall) {
            setShowIosPushGuide((prev) => !prev);
            return;
        }
        triggerHaptic('light');
        setIsEnablingPush(true);
        try {
            const res = await enablePushNotifications({
                person: claimedPerson,
                config: pushConfig,
            });
            if (res.ok) {
                setPushEnabledLocally(true);
                triggerHaptic('success');
                await queryClient.invalidateQueries({ queryKey: queryKeys.pushStatus() });
                showToast(res.message || 'Push alerts enabled!', 'notifications_active');
            } else {
                triggerHaptic('warning');
                showToast(res.message || 'Could not enable push alerts', 'notifications_off');
            }
        } finally {
            setIsEnablingPush(false);
        }
    };

    const isDataLoading = isSpendingsLoading || isSplitsLoading;

    return (
        <div className="flex flex-col w-full pb-8 space-y-5">
            {/* Greeting Header & Group Context */}
            <div className="flex items-center justify-between pt-1">
                <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1.5">
                        <h1 className="text-2xl font-bold text-on-surface tracking-tight font-headline">
                            Hi {activePerson}
                        </h1>
                        <span className="text-xl select-none transform transition-transform hover:rotate-12 cursor-pointer">
                            👋
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                        <p className="text-xs text-on-surface-variant truncate font-medium">
                            {activeGroup?.name || tripInfo?.title || 'Trip'} • Shared Tracker
                        </p>
                    </div>
                </div>

                {/* Net Standing Pill */}
                <div
                    data-tour="home-net-standing"
                    className={`px-3 py-1.5 rounded-full flex items-center gap-1.5 shadow-2xs shrink-0 border ${
                        isSplitsLoading
                            ? 'bg-surface-container border-outline-variant/30 text-on-surface-variant'
                            : netBalance > 0
                              ? 'bg-primary-fixed/60 border-primary/20 text-on-primary-fixed'
                              : netBalance < 0
                                ? 'bg-error-container/40 border-error/30 text-error'
                                : 'bg-surface-container border-outline-variant/30 text-on-surface-variant'
                    }`}
                    title={
                        isSplitsLoading
                            ? 'Calculating net standing...'
                            : netBalance > 0
                              ? `You are to receive ₹${netBalance.toLocaleString('en-IN')} net after all settlements`
                              : netBalance < 0
                                ? `You owe ₹${Math.abs(netBalance).toLocaleString('en-IN')} net after all settlements`
                                : 'All your settlements are cleared'
                    }
                >
                    {isSplitsLoading ? (
                        <span className="inline-block w-24 h-3.5 rounded-full bg-outline-variant/30 animate-pulse" />
                    ) : (
                        <>
                            <AppIcon
                                name={netBalance > 0 ? 'trending_up' : netBalance < 0 ? 'trending_down' : 'check_circle'}
                                className="text-[16px]"
                            />
                            <span className="text-xs font-bold font-mono">
                                {netBalance > 0
                                    ? `+₹${netBalance.toLocaleString('en-IN')} to receive`
                                    : netBalance < 0
                                        ? `-₹${Math.abs(netBalance).toLocaleString('en-IN')} to pay`
                                        : '₹0 all settled'}
                            </span>
                        </>
                    )}
                </div>
            </div>

            {/* Room Status Banner (if archived or closed) */}
            {isRoomClosed ? (
                <div className="rounded-2xl border border-outline-variant/30 bg-surface-container-low p-3.5 text-xs text-on-surface flex items-start gap-3 shadow-xs">
                    <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center shrink-0 text-on-surface-variant">
                        <AppIcon name="lock" className="text-base" />
                    </div>
                    <div className="space-y-0.5">
                        <div className="font-semibold text-on-surface font-headline">Room Finalized &amp; Closed</div>
                        <p className="text-[11px] text-on-surface-variant leading-relaxed">
                            This room is permanently closed. All historical financial records are preserved as read-only.
                        </p>
                    </div>
                </div>
            ) : isRoomArchived ? (
                <div className="rounded-2xl border border-tertiary/25 bg-tertiary/10 p-3.5 text-xs flex items-start gap-3 shadow-xs">
                    <div className="w-8 h-8 rounded-lg bg-tertiary/15 text-tertiary flex items-center justify-center shrink-0">
                        <AppIcon name="inventory_2" className="text-base" />
                    </div>
                    <div className="space-y-0.5">
                        <div className="font-bold text-tertiary font-headline">Room is Archived</div>
                        <p className="text-[11px] text-on-surface-variant leading-relaxed">
                            Adding new expenses is disabled. You can still settle remaining debts below or under the Splits tab.
                        </p>
                    </div>
                </div>
            ) : null}

            {/* Settlement Balance Cards: Expect from others vs You owe */}
            <div className="grid grid-cols-2 gap-3">
                {/* Money to Receive / Expect from others */}
                <div className="bg-surface-container-lowest p-3.5 rounded-2xl border border-outline-variant/30 flex flex-col justify-between shadow-xs relative overflow-hidden">
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider font-mono">
                            EXPECT FROM OTHERS
                        </span>
                        <div className="w-6 h-6 rounded-full bg-primary-fixed flex items-center justify-center text-primary">
                            <AppIcon name="arrow_downward" className="text-[15px]" />
                        </div>
                    </div>
                    {isSplitsLoading ? (
                        <div className="space-y-1.5 py-0.5">
                            <div className="h-6 w-20 rounded-md bg-outline-variant/25 animate-pulse" />
                            <div className="h-3 w-24 rounded bg-outline-variant/20 animate-pulse" />
                        </div>
                    ) : (
                        <div>
                            <p className="text-xl font-bold text-primary tracking-tight font-mono">
                                ₹{totalOwedToYou.toLocaleString('en-IN')}
                            </p>
                            <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                                {groupedOwedToMeList.length > 0 ? (
                                    <>
                                        From {groupedOwedToMeList.length}{' '}
                                        {groupedOwedToMeList.length === 1 ? 'person' : 'people'}
                                        {receivablesAwaitingVerifyCount > 0 && (
                                            <span className="text-status-awaiting-text font-semibold">
                                                {' '}
                                                • {receivablesAwaitingVerifyCount} to verify
                                            </span>
                                        )}
                                    </>
                                ) : totalOffsetAmount > 0 ? (
                                    `Nothing due (₹${totalOffsetAmount.toLocaleString('en-IN')} offset)`
                                ) : (
                                    'Nothing pending'
                                )}
                            </p>
                        </div>
                    )}
                </div>

                {/* Money You Owe */}
                <div className="bg-surface-container-lowest p-3.5 rounded-2xl border border-outline-variant/30 flex flex-col justify-between shadow-xs relative overflow-hidden">
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider font-mono">
                            YOU OWE
                        </span>
                        <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center ${
                                !isSplitsLoading && totalYouOwe > 0
                                    ? 'bg-error-container text-error'
                                    : 'bg-surface-container text-on-surface-variant'
                            }`}
                        >
                            <AppIcon name="arrow_upward" className="text-[15px]" />
                        </div>
                    </div>
                    {isSplitsLoading ? (
                        <div className="space-y-1.5 py-0.5">
                            <div className="h-6 w-20 rounded-md bg-outline-variant/25 animate-pulse" />
                            <div className="h-3 w-20 rounded bg-outline-variant/20 animate-pulse" />
                        </div>
                    ) : (
                        <div>
                            <p
                                className={`text-xl font-bold tracking-tight font-mono ${totalYouOwe > 0 ? 'text-error' : 'text-on-surface'
                                    }`}
                            >
                                ₹{totalYouOwe.toLocaleString('en-IN')}
                            </p>
                            <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                                {groupedOwedList.length > 0 ? (
                                    <>
                                        To {groupedOwedList.length}{' '}
                                        {groupedOwedList.length === 1 ? 'person' : 'people'}
                                        {payablesAwaitingConfirmCount > 0 && (
                                            <span className="text-status-awaiting-text font-semibold">
                                                {' '}
                                                • {payablesAwaitingConfirmCount} sent
                                            </span>
                                        )}
                                    </>
                                ) : totalOffsetAmount > 0 ? (
                                    `All cleared (₹${totalOffsetAmount.toLocaleString('en-IN')} offset)`
                                ) : (
                                    'All cleared'
                                )}
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {/* Spendings Bento Summary Cards for Active User */}
            <div className="space-y-2">
                <div className="grid grid-cols-2 gap-3">
                    {/* Total Spend by Active Person */}
                    <div
                        onClick={() => {
                            triggerHaptic('light');
                            setShowSpendHistory(true);
                        }}
                        className="bg-surface-container-lowest p-4 rounded-2xl shadow-xs border border-outline-variant/30 hover:border-primary/40 flex flex-col justify-between relative overflow-hidden cursor-pointer active:scale-[0.98] transition-all group"
                        title="Tap to view month-wise spend breakdown"
                        role="button"
                        tabIndex={0}
                    >
                        <div className="absolute -right-4 -bottom-4 w-16 h-16 rounded-full bg-primary-fixed/20 pointer-events-none group-hover:scale-110 transition-transform" />
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] font-bold text-outline tracking-wider font-mono flex items-center gap-1">
                                <span>YOUR SPEND</span>
                                <AppIcon name="arrow_forward" className="text-[12px] text-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                            </span>
                            <div className="w-6 h-6 rounded-full bg-primary-fixed flex items-center justify-center text-primary shadow-2xs">
                                <AppIcon name="wallet" className="text-[16px]" />
                            </div>
                        </div>
                        {isDataLoading ? (
                            <div className="space-y-1.5 py-0.5">
                                <div className="h-7 w-24 rounded-md bg-outline-variant/25 animate-pulse" />
                                <div className="h-3 w-28 rounded bg-outline-variant/20 animate-pulse" />
                            </div>
                        ) : (
                            <div>
                                <p className="text-2xl font-bold text-primary tracking-tight font-mono">
                                    {`₹${userTotalSpend.toLocaleString('en-IN')}`}
                                </p>
                                <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                                    {totalUserExpensesCount} {totalUserExpensesCount === 1 ? 'item' : 'items'} • ₹{splitsTotal.toLocaleString('en-IN')} in splits
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Today's Spend by Active Person */}
                    <div className="bg-surface-container-lowest p-4 rounded-2xl shadow-xs border border-outline-variant/30 flex flex-col justify-between relative overflow-hidden">
                        <div className="absolute -right-4 -bottom-4 w-16 h-16 rounded-full bg-secondary-fixed/25 pointer-events-none" />
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] font-bold text-outline tracking-wider font-mono">
                                TODAY ({activePerson})
                            </span>
                            <div className="w-6 h-6 rounded-full bg-secondary-container flex items-center justify-center text-secondary">
                                <AppIcon name="today" className="text-[16px]" />
                            </div>
                        </div>
                        {isDataLoading ? (
                            <div className="space-y-1.5 py-0.5">
                                <div className="h-7 w-20 rounded-md bg-outline-variant/25 animate-pulse" />
                                <div className="h-3 w-24 rounded bg-outline-variant/20 animate-pulse" />
                            </div>
                        ) : (
                            <div>
                                <p className="text-2xl font-bold text-on-surface tracking-tight font-mono">
                                    {`₹${userTodaySpend.toLocaleString('en-IN')}`}
                                </p>
                                <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                                    Month: ₹{userMonthSpend.toLocaleString('en-IN')}
                                </p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Upfront bill coverage banner if user paid group bills */}
                {upfrontPaidByActiveUser > 0 && (
                    <div className="bg-surface-container-low/70 px-3.5 py-2 rounded-xl border border-outline-variant/20 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 text-on-surface-variant">
                            <AppIcon name="paid" className="text-primary text-[16px]" />
                            <span>Paid upfront on group bills:</span>
                        </div>
                        <span className="font-bold text-on-surface font-mono">
                            ₹{upfrontPaidByActiveUser.toLocaleString('en-IN')}
                        </span>
                    </div>
                )}
            </div>

            {/* Ambient Room Target Budget & Daily Burn-Rate Indicator */}
            <AmbientBudgetCard
                targetBudget={activeGroup?.targetBudget}
                totalSpend={totalGroupSpend}
                roomName={activeGroup?.name || tripInfo?.title || 'Room'}
                isOwner={activeGroup?.isOwner}
                onSetBudget={() => {
                    setActiveTab('groups');
                }}
            />

            {/* Personal Money Lent / IOUs Tracker Card (User-scoped across rooms) */}
            {isAuthenticated && (
                <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/30 shadow-xs space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                <AppIcon name="handshake" className="text-[20px]" />
                            </div>
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <h3 className="text-xs font-bold text-on-surface font-headline">
                                        Money Lent &amp; IOUs
                                    </h3>
                                    {(loansData?.summary?.overdueCount || 0) > 0 && (
                                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-error-container text-error uppercase tracking-wider">
                                            {loansData?.summary?.overdueCount} overdue
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] text-on-surface-variant truncate">
                                    {(loansData?.summary?.activeLentCount || 0) > 0
                                        ? `Owed by ${loansData?.summary?.byPerson?.slice(0, 2).map((p) => p.counterparty).join(', ')}${(loansData?.summary?.byPerson?.length || 0) > 2 ? ` +${(loansData?.summary?.byPerson?.length || 0) - 2} more` : ''}`
                                        : 'Track money lent to anyone so you never forget'}
                                </p>
                            </div>
                        </div>

                        <div className="text-right shrink-0">
                            <span className="text-base font-extrabold font-mono text-primary block leading-tight">
                                ₹{(loansData?.summary?.totalLentOutstanding || 0).toLocaleString('en-IN')}
                            </span>
                            {(loansData?.summary?.totalBorrowedOutstanding || 0) > 0 && (
                                <span className="text-[10px] font-mono text-error block">
                                    Borrowed: ₹{(loansData?.summary?.totalBorrowedOutstanding || 0).toLocaleString('en-IN')}
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setActiveTab('loans');
                            }}
                            className="flex-1 h-9 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                            <span>View Ledger</span>
                            <AppIcon name="arrow_forward" className="text-[14px]" />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                if (canAddExpense) {
                                    openAddWithIntent('lend');
                                } else {
                                    setActiveTab('loans');
                                }
                            }}
                            className="h-9 px-3.5 rounded-xl bg-primary/10 hover:bg-primary/15 border border-primary/20 text-xs font-bold text-primary flex items-center justify-center gap-1 cursor-pointer transition-colors"
                        >
                            <AppIcon name="add" className="text-[15px]" />
                            <span>Lend</span>
                        </button>
                    </div>
                </div>
            )}

            {/* Quick Action Buttons */}
            <div className="flex items-center gap-2.5">
                {canAddExpense && (
                    <button
                        type="button"
                        onClick={() => setActiveTab('add')}
                        className="flex-1 bg-primary text-on-primary h-12 rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition-all cursor-pointer font-semibold text-sm hover:bg-primary-container"
                    >
                        <AppIcon name="add_circle" className="text-[20px]" />
                        <span>Add Expense</span>
                    </button>
                )}

                <button
                    type="button"
                    onClick={() => setActiveTab('splits')}
                    className="flex-1 bg-surface-container-high text-on-surface h-12 rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition-all cursor-pointer font-semibold text-sm hover:bg-surface-container border border-outline-variant/30"
                >
                    <AppIcon name="call_split" className="text-secondary text-[20px]" />
                    <span>View Splits</span>
                </button>
            </div>

            {/* Compact Web Push Opt-In Banner */}
            {showPushOptInCard && (
                <div className="bg-surface-card border border-border-subtle rounded-2xl p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2">
                    <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                <AppIcon name="notifications_active" className="text-[18px]" />
                            </div>
                            <div className="min-w-0">
                                <span className="text-xs font-bold text-on-surface block truncate">
                                    Enable Split &amp; Settle-Up Alerts
                                </span>
                                <span className="text-[11px] text-on-surface-variant block truncate">
                                    {iosNeedsInstall
                                        ? 'Add to Home Screen on iOS to receive alerts'
                                        : 'Get notified on new splits, reminders & confirmations'}
                                </span>
                            </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                            <button
                                type="button"
                                disabled={isEnablingPush}
                                onClick={() => void handleEnableDashboardPush()}
                                className="h-8 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-dark transition-colors cursor-pointer disabled:opacity-50"
                            >
                                {isEnablingPush
                                    ? '...'
                                    : iosNeedsInstall
                                    ? showIosPushGuide
                                        ? 'Hide'
                                        : 'How?'
                                    : 'Enable'}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    dismissPushPrompt();
                                    setIsPushPromptDismissedState(true);
                                }}
                                className="w-7 h-7 rounded-lg text-on-surface-variant hover:bg-surface-container flex items-center justify-center cursor-pointer transition-colors"
                                aria-label="Dismiss push notifications prompt"
                                title="Dismiss"
                            >
                                <AppIcon name="close" className="text-[16px]" />
                            </button>
                        </div>
                    </div>

                    {iosNeedsInstall && showIosPushGuide && (
                        <p className="text-[11px] text-on-surface-variant bg-surface-container-low rounded-xl px-3 py-2 border border-outline-variant/20">
                            Tap <strong className="text-on-surface">Share → Add to Home Screen</strong> in Safari, open SplitNest from your Home Screen, then tap <strong className="text-on-surface">Enable</strong> in Profile or this card.
                        </p>
                    )}
                </div>
            )}

            {/* Pending Settlements Skeleton / Content */}
            {isSplitsLoading && <DashboardPendingSkeleton />}

            {/* Pending Settlements for Active Person (Pairwise Netted) */}
            {(groupedOwedList.length > 0 || groupedOwedToMeList.length > 0 || mutualZeroOffsets.length > 0) && (
                <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-1">
                        <h2 className="text-base font-bold text-on-surface font-headline">
                            {groupedOwedList.length + groupedOwedToMeList.length > 0
                                ? 'Action Required on Splits'
                                : 'Mutual Split Offsets'}
                        </h2>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleShareSettlementReport}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-primary bg-primary/10 hover:bg-primary/15 border border-primary/20 rounded-xl transition-colors shadow-2xs cursor-pointer active:scale-95"
                                title="Share group settlement report to WhatsApp or clipboard"
                            >
                                <AppIcon name="share" className="text-sm text-primary" />
                                <span>Report</span>
                            </button>
                            <span className="text-xs text-primary font-semibold">
                                {groupedOwedList.length + groupedOwedToMeList.length > 0
                                    ? `${groupedOwedList.length + groupedOwedToMeList.length} ${
                                          groupedOwedList.length + groupedOwedToMeList.length === 1
                                              ? 'Balance'
                                              : 'Balances'
                                      }`
                                    : `${mutualZeroOffsets.length} Cancelled ₹0`}
                            </span>
                        </div>
                    </div>

                    {/* What you owe (Pairwise Netted - DESIGN.md Clean FinTech Card) */}
                    {groupedOwedList.map((group, idx) => {
                        const isMulti = group.allSplits.length > 1;
                        const isExpanded = !!expandedOwed[group.to];
                        const shouldAnimate = shouldAnimateCard(`owe-${group.to}`);
                        const primaryDesc =
                            group.youOweSplits.length > 1
                                ? `${group.youOweSplits[0]?.description || 'Split'} +${group.youOweSplits.length - 1} more`
                                : group.youOweSplits[0]?.description || 'Split due';
                        const metaChips = [
                            isMulti ? `${group.allSplits.length} splits` : null,
                            group.hasMutualOffset
                                ? `₹${group.offsetAmount.toLocaleString('en-IN')} offset`
                                : null,
                        ]
                            .filter(Boolean)
                            .join(' · ');

                        return (
                            <div
                                key={`owe-group-${group.to}-${idx}`}
                                style={{ animationDelay: shouldAnimate ? `${Math.min(idx * 38, 240)}ms` : undefined }}
                                className={`bg-surface-card p-3.5 rounded-2xl border shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2.5 ${
                                    group.paymentSentCount > 0
                                        ? 'border-status-awaiting-text/40'
                                        : 'border-border-subtle'
                                } ${shouldAnimate ? 'animate-card-enter' : ''}`}
                            >
                                {/* Row 1: Single Status Pill + Subtle Context + Expand */}
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        {group.paymentSentCount > 0 ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-awaiting-bg text-status-awaiting-text text-[10px] leading-none font-mono font-semibold uppercase tracking-[0.04em] shrink-0">
                                                <span className="w-1.5 h-1.5 rounded-full bg-status-awaiting-text animate-pulse" />
                                                <span>
                                                    {group.allPaymentSent
                                                        ? 'Awaiting Confirm'
                                                        : `${group.paymentSentCount}/${group.youOweSplits.length} Sent`}
                                                </span>
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-pending-bg text-status-pending-text text-[10px] leading-none font-mono font-semibold uppercase tracking-[0.04em] shrink-0">
                                                <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
                                                <span>You Owe</span>
                                            </span>
                                        )}
                                        {metaChips && (
                                            <span className="text-[11px] font-mono text-on-surface-variant truncate">
                                                {metaChips}
                                            </span>
                                        )}
                                    </div>
                                    {isMulti && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setExpandedOwed((prev) => ({
                                                    ...prev,
                                                    [group.to]: !prev[group.to],
                                                }))
                                            }
                                            className="w-6 h-6 rounded-md text-on-surface-variant hover:bg-surface-card-subtle flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                            title={isExpanded ? 'Hide breakdown' : 'View splits'}
                                            aria-label={isExpanded ? 'Hide breakdown' : 'View splits'}
                                        >
                                            <AppIcon
                                                name={isExpanded ? 'expand_less' : 'expand_more'}
                                                className="text-[18px]"
                                            />
                                        </button>
                                    )}
                                </div>

                                {/* Row 2: Counterparty Identity & Tabular Net Amount (Tap for Payment Details Sheet) */}
                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setPaymentSettlement({
                                            to: group.to,
                                            from: activePerson,
                                            splitId: isMulti ? undefined : group.youOweSplits[0]?.splitId,
                                            splitIds: isMulti ? group.allSplits.map((s) => s.splitId) : undefined,
                                            amount: group.netAmount,
                                            toUpiId: group.toUpiId,
                                            upiIntent: group.upiIntent,
                                            isPaymentSent: group.allPaymentSent,
                                            description: group.hasMutualOffset
                                                ? `Net after ₹${group.offsetAmount.toLocaleString('en-IN')} offset (${group.allSplits.length} splits)`
                                                : isMulti
                                                  ? `Consolidated payoff (${group.allSplits.length} splits)`
                                                  : group.youOweSplits[0]?.description || 'Split due',
                                        });
                                    }}
                                    className="w-full text-left flex items-center justify-between gap-3 rounded-xl -mx-1.5 px-1.5 py-1 hover:bg-surface-card-subtle/80 transition-colors cursor-pointer group/row"
                                    title={`View payment details & UPI info for ${group.to}`}
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <Avatar name={group.to} size="md" />
                                        <div className="min-w-0">
                                            <h4 className="font-semibold text-[15px] text-on-surface truncate leading-snug">
                                                {group.to}
                                            </h4>
                                            <p className="text-xs text-on-surface-variant truncate">
                                                {primaryDesc}
                                            </p>
                                            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-primary/90 mt-0.5">
                                                <span className="truncate max-w-[190px]">
                                                    {group.toUpiId
                                                        ? `UPI: ${group.toUpiId} · Details`
                                                        : 'Tap for payment details'}
                                                </span>
                                                <AppIcon
                                                    name="chevron_right"
                                                    className="text-[14px] shrink-0 opacity-70 group-hover/row:translate-x-0.5 transition-transform"
                                                />
                                            </span>
                                        </div>
                                    </div>
                                    <span className="text-[18px] font-bold text-negative font-mono tabular-nums tracking-tight shrink-0">
                                        -₹{group.netAmount.toLocaleString('en-IN')}
                                    </span>
                                </button>

                                {/* Optional Expanded Breakdown */}
                                {isMulti && isExpanded && (
                                    <div className="pt-2 border-t border-border-subtle space-y-1.5">
                                        {group.youOweSplits.map((s, subIdx) => (
                                            <div
                                                key={`owed-sub-${s.splitId}-${subIdx}`}
                                                className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-surface-canvas border border-border-subtle"
                                            >
                                                <div className="flex items-center gap-1.5 min-w-0 pr-2">
                                                    <span
                                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                                            s.status === 'PAYMENT_SENT'
                                                                ? 'bg-status-awaiting-text'
                                                                : 'bg-tertiary'
                                                        }`}
                                                    />
                                                    <span className="text-on-surface truncate font-medium">
                                                        {s.description}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <span className="font-mono tabular-nums text-negative font-semibold">
                                                        ₹{s.amount.toLocaleString('en-IN')}
                                                    </span>
                                                    {!group.hasMutualOffset && canSettle && (
                                                        <div className="flex items-center gap-1.5">
                                                            {s.status !== 'PAYMENT_SENT' && (
                                                                <button
                                                                    type="button"
                                                                    disabled={markingPaidKey !== null}
                                                                    onClick={() =>
                                                                        void handleMarkPaid({
                                                                            key: `owe_sub_${s.splitId}`,
                                                                            splitIds: [s.splitId],
                                                                            toPerson: group.to,
                                                                            toUserId: s.toUserId,
                                                                            amount: s.amount,
                                                                            description: s.description,
                                                                        })
                                                                    }
                                                                    className="px-2 py-0.5 rounded-md bg-primary-fixed hover:bg-primary text-on-primary-fixed hover:text-on-primary border border-primary/20 text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-50"
                                                                    title={`Mark ₹${s.amount} as paid to ${group.to}`}
                                                                >
                                                                    {markingPaidKey === `owe_sub_${s.splitId}`
                                                                        ? '...'
                                                                        : 'Mark Paid'}
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setPaymentSettlement({
                                                                        to: group.to,
                                                                        from: activePerson,
                                                                        splitId: s.splitId,
                                                                        amount: s.amount,
                                                                        toUpiId: s.toUpiId ?? group.toUpiId,
                                                                        upiIntent: s.upiIntent,
                                                                        description: s.description,
                                                                        isPaymentSent: s.status === 'PAYMENT_SENT',
                                                                    });
                                                                }}
                                                                className="px-2 py-0.5 rounded-md bg-surface-card border border-border-subtle text-secondary hover:border-secondary text-[11px] font-semibold cursor-pointer transition-colors"
                                                            >
                                                                {s.status === 'PAYMENT_SENT' ? 'Sent' : 'Details'}
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                        {group.counterSplits.map((s, subIdx) => (
                                            <div
                                                key={`owed-offset-sub-${s.splitId}-${subIdx}`}
                                                className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-status-settled-bg/35 border border-primary/15"
                                            >
                                                <span className="text-on-surface truncate font-medium pr-2">
                                                    Offset: {s.description}
                                                </span>
                                                <span className="font-mono tabular-nums text-primary font-semibold shrink-0">
                                                    -₹{s.amount.toLocaleString('en-IN')}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Row 3: Primary Action Bar (DESIGN.md Section 6.2) */}
                                <div className="pt-2.5 border-t border-border-subtle">
                                    {canSettle ? (
                                        (() => {
                                            const detailDesc = group.hasMutualOffset
                                                ? `Net after ₹${group.offsetAmount.toLocaleString('en-IN')} offset (${group.allSplits.length} splits)`
                                                : isMulti
                                                  ? `Consolidated payoff (${group.allSplits.length} splits)`
                                                  : group.youOweSplits[0]?.description || 'Split due';
                                            const pingKey = `ping_owe_${group.to}`;
                                            const isPinging = pingingKey === pingKey;

                                            return group.allPaymentSent ? (
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            openDebtorWhatsAppMessage({
                                                                from: activePerson,
                                                                to: group.to,
                                                                amount: group.netAmount,
                                                                description: detailDesc,
                                                                toUpiId: group.toUpiId,
                                                                isPaymentSent: true,
                                                            })
                                                        }
                                                        className="w-9 h-9 rounded-lg bg-surface-card-subtle hover:bg-[#25D366]/10 border border-border-subtle flex items-center justify-center transition-colors cursor-pointer active:scale-95 shrink-0"
                                                        title={`Message ${group.to} on WhatsApp`}
                                                        aria-label={`Message ${group.to} on WhatsApp`}
                                                    >
                                                        <AppIcon name="chat" className="text-[17px] text-[#25D366]" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setPaymentSettlement({
                                                                to: group.to,
                                                                from: activePerson,
                                                                splitId: isMulti ? undefined : group.youOweSplits[0]?.splitId,
                                                                splitIds: isMulti ? group.allSplits.map((s) => s.splitId) : undefined,
                                                                amount: group.netAmount,
                                                                toUpiId: group.toUpiId,
                                                                upiIntent: group.upiIntent,
                                                                isPaymentSent: true,
                                                                description: detailDesc,
                                                            });
                                                        }}
                                                        className="flex-1 h-9 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] bg-status-awaiting-bg text-status-awaiting-text border border-status-awaiting-text/25"
                                                    >
                                                        <AppIcon name="hourglass_top" className="text-[16px]" />
                                                        <span>Awaiting Confirm · Details</span>
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            openDebtorWhatsAppMessage({
                                                                from: activePerson,
                                                                to: group.to,
                                                                amount: group.netAmount,
                                                                description: detailDesc,
                                                                toUpiId: group.toUpiId,
                                                                isPaymentSent: false,
                                                            })
                                                        }
                                                        className="w-9 h-9 rounded-lg bg-surface-card-subtle hover:bg-[#25D366]/10 border border-border-subtle flex items-center justify-center transition-colors cursor-pointer active:scale-95 shrink-0"
                                                        title={`Message ${group.to} on WhatsApp`}
                                                        aria-label={`Message ${group.to} on WhatsApp`}
                                                    >
                                                        <AppIcon name="chat" className="text-[17px] text-[#25D366]" />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={pingingKey !== null}
                                                        onClick={() => {
                                                            const pendingYouOwe = group.youOweSplits.filter(
                                                                (s) => s.status !== 'PAYMENT_SENT'
                                                            );
                                                            const firstToUserId = pendingYouOwe.find((s) => s.toUserId)?.toUserId;
                                                            void handlePingCreditor({
                                                                key: pingKey,
                                                                splitIds: pendingYouOwe.map((s) => s.splitId),
                                                                toPerson: group.to,
                                                                toUserId: firstToUserId,
                                                                amount: group.netAmount,
                                                                description: detailDesc,
                                                                needsUpi: !group.toUpiId,
                                                            });
                                                        }}
                                                        className="w-9 h-9 rounded-lg bg-surface-card-subtle hover:bg-status-pending-bg text-tertiary border border-border-subtle flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 active:scale-95 shrink-0"
                                                        title={`Send push notification to ${group.to} about this payment`}
                                                        aria-label={`Notify ${group.to} in SplitNest`}
                                                    >
                                                        <AppIcon
                                                            name={isPinging ? 'hourglass_top' : 'notifications_active'}
                                                            className="text-[17px]"
                                                        />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={markingPaidKey !== null}
                                                        onClick={() => {
                                                            const pendingYouOwe = group.youOweSplits.filter(
                                                                (s) => s.status !== 'PAYMENT_SENT'
                                                            );
                                                            const firstToUserId = pendingYouOwe.find((s) => s.toUserId)?.toUserId;
                                                            void handleMarkPaid({
                                                                key: `owe_group_${group.to}`,
                                                                splitIds: pendingYouOwe.map((s) => s.splitId),
                                                                toPerson: group.to,
                                                                toUserId: firstToUserId,
                                                                amount: group.netAmount,
                                                                description: detailDesc,
                                                            });
                                                        }}
                                                        className="flex-1 h-9 px-3 rounded-lg bg-primary-fixed hover:bg-primary text-on-primary-fixed hover:text-on-primary border border-primary/20 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] whitespace-nowrap disabled:opacity-50"
                                                        title={`Already paid ₹${group.netAmount.toLocaleString('en-IN')}? Notify ${group.to} to confirm`}
                                                    >
                                                        <AppIcon
                                                            name={
                                                                markingPaidKey === `owe_group_${group.to}`
                                                                    ? 'hourglass_top'
                                                                    : 'check_circle'
                                                            }
                                                            className="text-[16px]"
                                                        />
                                                        <span>
                                                            {markingPaidKey === `owe_group_${group.to}`
                                                                ? 'Marking...'
                                                                : 'Mark Paid'}
                                                        </span>
                                                    </button>
                                                </div>
                                            );
                                        })()
                                    ) : (
                                        <span className="text-[11px] font-mono text-on-surface-variant block text-center">
                                            Archived (Read-Only)
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })}

                    {/* Batch Share Named QR Cards to WhatsApp Group */}
                    {groupedOwedToMeList.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('medium');
                                setGroupCollectData({
                                    title: 'Share Collect QRs to WhatsApp',
                                    subtitle: tripInfo?.title
                                        ? `${tripInfo.title} • Pay ${activePerson}`
                                        : `Pay ${activePerson}`,
                                    debtors: groupedOwedToMeList.map((g) => ({
                                        debtorName: g.from,
                                        amount: g.netAmount,
                                        description: g.hasMutualOffset
                                            ? `Net after ₹${g.offsetAmount.toLocaleString('en-IN')} offset (${g.allSplits.length} splits)`
                                            : g.owedToMeSplits.length > 1
                                              ? `${g.owedToMeSplits.length} splits (${g.owedToMeSplits.map((s) => s.description).join(', ')})`
                                              : g.owedToMeSplits[0]?.description || 'Split share',
                                        splitCount: g.allSplits.length,
                                    })),
                                });
                            }}
                            className="w-full px-3.5 py-2.5 rounded-2xl bg-[#25D366]/10 border border-[#25D366]/35 hover:border-[#25D366]/60 flex items-center justify-between gap-2.5 active:scale-[0.99] transition-colors cursor-pointer group"
                        >
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-xl bg-[#25D366]/20 text-[#15803d] flex items-center justify-center shrink-0">
                                    <AppIcon name="qr_code_2" className="text-[18px]" />
                                </div>
                                <div className="text-left min-w-0">
                                    <span className="text-xs font-bold text-on-surface block truncate">
                                        Share {groupedOwedToMeList.length} Named Collect{' '}
                                        {groupedOwedToMeList.length === 1 ? 'QR' : 'QRs'} to WhatsApp
                                    </span>
                                    <span className="text-[11px] text-on-surface-variant block truncate">
                                        Send individual UPI QR cards ({groupedOwedToMeList.map((g) => g.from).join(', ')}) in group chat
                                    </span>
                                </div>
                            </div>
                            <AppIcon name="ios_share" className="text-[18px] text-[#15803d] shrink-0" />
                        </button>
                    )}

                    {/* What others owe you (Creditor: Pairwise Netted - DESIGN.md Clean FinTech Card) */}
                    {groupedOwedToMeList.map((group, idx) => {
                        const isMulti = group.allSplits.length > 1;
                        const isExpanded = !!expandedOwedToMe[group.from];
                        const shouldAnimate = shouldAnimateCard(`owed-to-me-${group.from}`);
                        const primaryDesc =
                            group.owedToMeSplits.length > 1
                                ? `${group.owedToMeSplits[0]?.description || 'Split'} +${group.owedToMeSplits.length - 1} more`
                                : group.owedToMeSplits[0]?.description || 'Split due';
                        const metaChips = [
                            isMulti ? `${group.allSplits.length} splits` : null,
                            group.hasMutualOffset
                                ? `₹${group.offsetAmount.toLocaleString('en-IN')} offset`
                                : null,
                        ]
                            .filter(Boolean)
                            .join(' · ');
                        const resolvedRefs = group.allSplits.map((s) => ({
                            splitId: resolveSplitId(s.splitId),
                            from: s.from,
                            to: s.to,
                        }));

                        return (
                            <div
                                key={`owed-to-me-group-${group.from}-${idx}`}
                                style={{ animationDelay: shouldAnimate ? `${Math.min(idx * 38, 240)}ms` : undefined }}
                                className={`bg-surface-card p-3.5 rounded-2xl border shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2.5 ${
                                    group.paymentSentCount > 0
                                        ? 'border-status-awaiting-text/45 ring-1 ring-status-awaiting-text/15'
                                        : 'border-border-subtle'
                                } ${shouldAnimate ? 'animate-card-enter' : ''}`}
                            >
                                {/* Row 1: Single Status Pill + Subtle Meta + Expand */}
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        {group.paymentSentCount > 0 ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-awaiting-bg text-status-awaiting-text text-[10px] leading-none font-mono font-semibold uppercase tracking-[0.04em] shrink-0">
                                                <span className="w-1.5 h-1.5 rounded-full bg-status-awaiting-text animate-pulse" />
                                                <span>
                                                    {group.allPaymentSent
                                                        ? 'Paid · Verify'
                                                        : `${group.paymentSentCount}/${group.owedToMeSplits.length} Paid`}
                                                </span>
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-pending-bg text-status-pending-text text-[10px] leading-none font-mono font-semibold uppercase tracking-[0.04em] shrink-0">
                                                <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
                                                <span>Not Paid</span>
                                            </span>
                                        )}
                                        {metaChips && (
                                            <span className="text-[11px] font-mono text-on-surface-variant truncate">
                                                {metaChips}
                                            </span>
                                        )}
                                    </div>
                                    {isMulti && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setExpandedOwedToMe((prev) => ({
                                                    ...prev,
                                                    [group.from]: !prev[group.from],
                                                }))
                                            }
                                            className="w-6 h-6 rounded-md text-on-surface-variant hover:bg-surface-card-subtle flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                            title={isExpanded ? 'Hide breakdown' : 'View splits'}
                                            aria-label={isExpanded ? 'Hide breakdown' : 'View splits'}
                                        >
                                            <AppIcon
                                                name={isExpanded ? 'expand_less' : 'expand_more'}
                                                className="text-[18px]"
                                            />
                                        </button>
                                    )}
                                </div>

                                {/* Row 2: Debtor Identity & Tabular Net Amount */}
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <Avatar name={group.from} size="md" />
                                        <div className="min-w-0">
                                            <h4 className="font-semibold text-[15px] text-on-surface truncate leading-snug">
                                                {group.from} owes you
                                            </h4>
                                            <p className="text-xs text-on-surface-variant truncate">
                                                {primaryDesc}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="text-[18px] font-bold text-primary font-mono tabular-nums tracking-tight shrink-0">
                                        +₹{group.netAmount.toLocaleString('en-IN')}
                                    </span>
                                </div>

                                {/* Optional Expanded Breakdown */}
                                {isMulti && isExpanded && (
                                    <div className="pt-2 border-t border-border-subtle space-y-1.5">
                                        {group.owedToMeSplits.map((s, subIdx) => (
                                            <div
                                                key={`owed-to-me-sub-${s.splitId}-${subIdx}`}
                                                className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-surface-canvas border border-border-subtle"
                                            >
                                                <div className="flex items-center gap-1.5 min-w-0 pr-2">
                                                    <span
                                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                                            s.status === 'PAYMENT_SENT'
                                                                ? 'bg-status-awaiting-text'
                                                                : 'bg-tertiary'
                                                        }`}
                                                    />
                                                    <span className="text-on-surface truncate font-medium">
                                                        {s.description}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    <span className="font-mono tabular-nums text-primary font-semibold">
                                                        ₹{s.amount.toLocaleString('en-IN')}
                                                    </span>
                                                    {!group.hasMutualOffset && canSettle && (
                                                        <>
                                                            {s.status === 'PAYMENT_SENT' && (
                                                                <button
                                                                    type="button"
                                                                    disabled={
                                                                        settlingKey === `${s.splitId}_${group.from}` ||
                                                                        settlingKey === `multi_${group.from}`
                                                                    }
                                                                    onClick={() =>
                                                                        handleSettle(
                                                                            s.splitId,
                                                                            group.from,
                                                                            activePerson,
                                                                            s.fromUserId,
                                                                            s.toUserId,
                                                                            false
                                                                        )
                                                                    }
                                                                    className="p-1 rounded-md text-on-surface-variant hover:text-negative hover:bg-error-container/40 transition-colors cursor-pointer disabled:opacity-50"
                                                                    title={`Not received yet — reset ${s.description}`}
                                                                >
                                                                    <AppIcon name="undo" className="text-[14px]" />
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                disabled={settlingKey === `${s.splitId}_${group.from}` || settlingKey === `multi_${group.from}`}
                                                                onClick={() =>
                                                                    handleSettle(s.splitId, group.from, activePerson, s.fromUserId, s.toUserId)
                                                                }
                                                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer disabled:opacity-50 transition-colors ${
                                                                    s.status === 'PAYMENT_SENT'
                                                                        ? 'bg-primary text-on-primary'
                                                                        : 'bg-primary-fixed text-on-primary-fixed hover:bg-primary hover:text-on-primary'
                                                                }`}
                                                            >
                                                                {s.status === 'PAYMENT_SENT' ? 'Verify' : 'Confirm'}
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                        {group.counterSplits.map((s, subIdx) => (
                                            <div
                                                key={`owed-to-me-offset-sub-${s.splitId}-${subIdx}`}
                                                className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-error-container/25 border border-negative/15"
                                            >
                                                <span className="text-on-surface truncate font-medium pr-2">
                                                    Offset: {s.description}
                                                </span>
                                                <span className="font-mono tabular-nums text-negative font-semibold shrink-0">
                                                    -₹{s.amount.toLocaleString('en-IN')}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Row 3: Clean Utility Icons + Spacious Primary Confirm CTA */}
                                {canSettle ? (
                                    <div className="pt-2.5 border-t border-border-subtle flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setCollectSettlement({
                                                    debtorName: group.from,
                                                    amount: group.netAmount,
                                                    splitId: isMulti ? undefined : resolvedRefs[0]?.splitId,
                                                    splitIds: isMulti ? resolvedRefs.map((r) => r.splitId) : undefined,
                                                    settlementRefs: resolvedRefs,
                                                    description: group.hasMutualOffset
                                                        ? `Net after ₹${group.offsetAmount.toLocaleString('en-IN')} offset (${group.allSplits.length} splits)`
                                                        : isMulti
                                                          ? `${group.allSplits.length} splits combined`
                                                          : group.owedToMeSplits[0]?.description || 'Split due',
                                                });
                                            }}
                                            className="w-9 h-9 rounded-lg bg-surface-card-subtle hover:bg-surface-container text-on-surface border border-border-subtle flex items-center justify-center transition-colors cursor-pointer active:scale-95 shrink-0"
                                            title={`Show collect QR (₹${group.netAmount})`}
                                            aria-label={`Show QR to collect from ${group.from}`}
                                        >
                                            <AppIcon name="qr_code_2" className="text-[18px] text-primary" />
                                        </button>

                                        {group.paymentSentCount > 0 ? (
                                            <button
                                                type="button"
                                                disabled={
                                                    settlingKey === `multi_${group.from}` ||
                                                    settlingKey === `undo_${group.from}` ||
                                                    (group.allSplits.length === 1 &&
                                                        settlingKey === `${group.allSplits[0].splitId}_${group.from}`)
                                                }
                                                onClick={() =>
                                                    group.allSplits.length > 1
                                                        ? void handleSettleSettlementRefs(
                                                              group.allSplits,
                                                              `undo_${group.from}`,
                                                              `Reset payment status with ${group.from} to Pending.`,
                                                              false
                                                          )
                                                        : void handleSettle(
                                                              group.allSplits[0].splitId,
                                                              group.from,
                                                              activePerson,
                                                              group.allSplits[0].fromUserId,
                                                              group.allSplits[0].toUserId,
                                                              false
                                                          )
                                                }
                                                className="w-9 h-9 rounded-lg bg-surface-card-subtle hover:bg-error-container/50 text-on-surface-variant hover:text-negative border border-border-subtle flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 active:scale-95 shrink-0"
                                                title={`Not received yet — reset ${group.from} to Unpaid`}
                                                aria-label={`Reset ${group.from} to Unpaid`}
                                            >
                                                <AppIcon name="undo" className="text-[17px]" />
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={remindingKey === `group_${group.from}`}
                                                onClick={() =>
                                                    void handleRemindDebtor({
                                                        key: `group_${group.from}`,
                                                        splitIds: group.owedToMeSplits.map((s) => s.splitId),
                                                        fromPerson: group.from,
                                                        toPerson: activePerson,
                                                        consolidatedAmount: isMulti ? group.netAmount : undefined,
                                                        consolidatedCount: isMulti ? group.allSplits.length : undefined,
                                                    })
                                                }
                                                className="w-9 h-9 rounded-lg bg-surface-card-subtle hover:bg-status-pending-bg text-tertiary border border-border-subtle flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 active:scale-95 shrink-0"
                                                title={`Send payment reminder to ${group.from}`}
                                                aria-label={`Remind ${group.from}`}
                                            >
                                                <AppIcon
                                                    name={
                                                        remindingKey === `group_${group.from}`
                                                            ? 'hourglass_top'
                                                            : 'notifications_active'
                                                    }
                                                    className="text-[17px]"
                                                />
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            disabled={
                                                settlingKey === `multi_${group.from}` ||
                                                settlingKey === `offset_${group.from}` ||
                                                (group.allSplits.length === 1 &&
                                                    settlingKey === `${group.allSplits[0].splitId}_${group.from}`)
                                            }
                                            onClick={() =>
                                                group.allSplits.length > 1
                                                    ? void handleSettleSettlementRefs(
                                                          group.allSplits,
                                                          `multi_${group.from}`,
                                                          `Confirmed net ₹${group.netAmount.toLocaleString('en-IN')} settlement with ${group.from}!`
                                                      )
                                                    : void handleSettle(
                                                          group.allSplits[0].splitId,
                                                          group.from,
                                                          activePerson,
                                                          group.allSplits[0].fromUserId,
                                                          group.allSplits[0].toUserId
                                                      )
                                            }
                                            className={`flex-1 h-9 px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer active:scale-[0.98] whitespace-nowrap ${
                                                group.paymentSentCount > 0
                                                    ? 'bg-primary text-on-primary hover:bg-primary-dark shadow-2xs'
                                                    : 'bg-primary-fixed hover:bg-primary text-on-primary-fixed hover:text-on-primary'
                                            }`}
                                            title={`Confirm receipt of ₹${group.netAmount} from ${group.from}`}
                                        >
                                            <AppIcon name="done_all" className="text-[16px]" />
                                            <span>
                                                {group.paymentSentCount > 0
                                                    ? isMulti
                                                        ? 'Verify & Confirm All'
                                                        : 'Verify & Confirm'
                                                    : isMulti
                                                      ? 'Confirm All'
                                                      : 'Confirm Receipt'}
                                            </span>
                                        </button>
                                    </div>
                                ) : (
                                    <div className="pt-2 border-t border-outline-variant/15 flex items-center justify-between text-[11px] text-on-surface-variant">
                                        <span>Historical balance snapshot prior to departure</span>
                                        <span className="font-mono font-semibold">Read-Only</span>
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {/* Cancelled Mutual Offsets (Zero-Net Pairs, e.g. +50 and -50 = ₹0) */}
                    {mutualZeroOffsets.map((pair, idx) => {
                        const isExpanded = !!expandedOffsets[pair.counterparty];
                        const lockKey = `offset_${pair.counterparty}`;
                        const isClearing = settlingKey === lockKey;
                        const shouldAnimate = shouldAnimateCard(`offset-${pair.counterparty}`);

                        return (
                            <div
                                key={`mutual-offset-${pair.counterparty}`}
                                style={{ animationDelay: shouldAnimate ? `${Math.min(idx * 38, 240)}ms` : undefined }}
                                className={`bg-status-settled-bg/45 p-3.5 rounded-2xl border border-primary/25 space-y-2.5 shadow-xs ${shouldAnimate ? 'animate-card-enter' : ''}`}
                            >
                                <div className="flex items-center justify-between gap-2.5">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                            <AppIcon name="swap_horiz" className="text-[20px]" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <h4 className="font-bold text-sm text-on-surface truncate">
                                                    {activePerson} ↔ {pair.counterparty}
                                                </h4>
                                                <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold font-mono shrink-0">
                                                    Net ₹0
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                                                ₹{pair.offsetAmount.toLocaleString('en-IN')} cancelled across {pair.allSplits.length} mutual splits
                                            </p>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() =>
                                            setExpandedOffsets((prev) => ({
                                                ...prev,
                                                [pair.counterparty]: !prev[pair.counterparty],
                                            }))
                                        }
                                        className="w-7 h-7 rounded-lg text-on-surface-variant hover:bg-primary/10 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                        title={isExpanded ? 'Collapse offset details' : 'View offset splits'}
                                    >
                                        <AppIcon
                                            name={isExpanded ? 'expand_less' : 'expand_more'}
                                            className="text-[20px]"
                                        />
                                    </button>
                                </div>

                                {isExpanded && (
                                    <div className="pt-2 border-t border-primary/15 space-y-1.5">
                                        {pair.owedToMeSplits.map((s, subIdx) => (
                                            <div
                                                key={`zero-in-${s.splitId}-${subIdx}`}
                                                className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/20"
                                            >
                                                <span className="text-on-surface truncate pr-2">
                                                    {s.from} owes you: <strong>{s.description}</strong>
                                                </span>
                                                <span className="font-mono font-bold text-primary shrink-0">
                                                    +₹{s.amount.toLocaleString('en-IN')}
                                                </span>
                                            </div>
                                        ))}
                                        {pair.youOweSplits.map((s, subIdx) => (
                                            <div
                                                key={`zero-out-${s.splitId}-${subIdx}`}
                                                className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/20"
                                            >
                                                <span className="text-on-surface truncate pr-2">
                                                    You owe {s.to}: <strong>{s.description}</strong>
                                                </span>
                                                <span className="font-mono font-bold text-error shrink-0">
                                                    -₹{s.amount.toLocaleString('en-IN')}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                <div className="pt-1.5 border-t border-primary/15 flex items-center justify-between gap-2">
                                    <span className="text-[11px] text-status-settled-text font-medium truncate">
                                        Both sides cancel out — no payment needed
                                    </span>
                                    {canSettle && (
                                        <button
                                            type="button"
                                            disabled={isClearing}
                                            onClick={() =>
                                                void handleSettleSettlementRefs(
                                                    pair.allSplits,
                                                    lockKey,
                                                    `Cleared ${pair.allSplits.length} mutual offset splits with ${pair.counterparty}!`
                                                )
                                            }
                                            className="h-8 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 shadow-2xs hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer shrink-0 active:scale-[0.98]"
                                            title={`Mark all ${pair.allSplits.length} cancelled splits as settled`}
                                        >
                                            <AppIcon
                                                name={isClearing ? 'hourglass_top' : 'done_all'}
                                                className="text-[15px]"
                                            />
                                            <span>{isClearing ? 'Clearing...' : 'Clear Offset Splits'}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Settled Splits History Shortcut when all balances are settled */}
            {!isSplitsLoading &&
                groupedOwedList.length === 0 &&
                groupedOwedToMeList.length === 0 &&
                mutualZeroOffsets.length === 0 &&
                visibleSplits.length > 0 && (
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setActiveTab('splits');
                        }}
                        className="w-full px-3.5 py-2.5 rounded-2xl bg-status-settled-bg/45 border border-primary/25 hover:border-primary/45 shadow-2xs flex items-center justify-between gap-2.5 active:scale-[0.99] transition-colors cursor-pointer group"
                    >
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                <AppIcon name="done_all" className="text-[18px]" />
                            </div>
                            <div className="text-left min-w-0">
                                <span className="text-xs font-bold text-on-surface block truncate">
                                    All Splits Settled
                                </span>
                                <span className="text-[11px] text-on-surface-variant block truncate">
                                    {visibleSplits.length}{' '}
                                    {visibleSplits.length === 1 ? 'split' : 'splits'} saved in split history
                                </span>
                            </div>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] font-bold text-primary shrink-0">
                            <span>View History</span>
                            <AppIcon
                                name="arrow_forward"
                                className="text-[16px] group-hover:translate-x-0.5 transition-transform"
                            />
                        </div>
                    </button>
                )}

            {/* Recent Expenses List for Active Person (DESIGN.md Section 6.3) */}
            <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 px-1">
                    <div className="flex items-baseline gap-2 min-w-0">
                        <h2 className="text-base font-bold text-on-surface font-headline truncate">
                            Recent Spendings
                        </h2>
                        {isDataLoading ? (
                            <span className="inline-block h-3 w-16 rounded bg-outline-variant/25 animate-pulse" />
                        ) : (
                            <span className="text-[11px] text-on-surface-variant font-mono shrink-0">
                                {filteredPersonalItems.length > combinedRecentItems.length
                                    ? `${combinedRecentItems.length}/${filteredPersonalItems.length}`
                                    : `${filteredPersonalItems.length}`}{' '}
                                {selectedCategory !== 'ALL' ? `in ${selectedCategory}` : 'entries'}
                            </span>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setShowSpendHistory(true);
                        }}
                        className="shrink-0 whitespace-nowrap text-xs font-semibold text-primary hover:text-primary-container active:opacity-70 transition-opacity flex items-center gap-0.5 cursor-pointer py-1 pl-2 -mr-1"
                        title="View all transactions month-wise"
                    >
                        <span>View all</span>
                        <AppIcon name="chevron_right" className="text-[15px] translate-y-[0.5px]" />
                    </button>
                </div>

                {/* Instant Category Filter Pills */}
                {!isDataLoading && availableCategories.length > 1 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-1 px-1">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('selection');
                                setSelectedCategory('ALL');
                            }}
                            className={`h-7.5 px-3 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                                selectedCategory === 'ALL'
                                    ? 'bg-primary text-on-primary border-primary font-bold shadow-2xs'
                                    : 'bg-surface-card hover:bg-surface-card-subtle text-on-surface-variant border-border-subtle'
                            }`}
                        >
                            All ({allPersonalItems.length})
                        </button>
                        {availableCategories.map(({ category, count }) => {
                            const isSelected = selectedCategory.toLowerCase() === category.toLowerCase();
                            const meta = getCategoryMeta(category);
                            return (
                                <button
                                    key={category}
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('selection');
                                        setSelectedCategory(isSelected ? 'ALL' : category);
                                    }}
                                    className={`h-7.5 px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 border ${
                                        isSelected
                                            ? 'bg-primary text-on-primary border-primary font-bold shadow-2xs'
                                            : 'bg-surface-card hover:bg-surface-card-subtle text-on-surface-variant border-border-subtle'
                                    }`}
                                >
                                    <AppIcon name={meta.icon} className="text-[13px]" />
                                    <span>{category}</span>
                                    <span
                                        className={`text-[10px] font-mono ${
                                            isSelected ? 'text-on-primary/80 font-bold' : 'text-on-surface-variant/75'
                                        }`}
                                    >
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {isDataLoading ? (
                    <RecentExpensesSkeleton />
                ) : !allPersonalItems.length ? (
                    <div className="bg-surface-card p-6 rounded-2xl text-center text-xs text-on-surface-variant border border-border-subtle">
                        No expenses or split shares recorded for {activePerson} yet.
                    </div>
                ) : !combinedRecentItems.length ? (
                    <div className="bg-surface-card p-6 rounded-2xl text-center text-xs text-on-surface-variant border border-border-subtle space-y-2">
                        <p>No expenses found in &ldquo;{selectedCategory}&rdquo;.</p>
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setSelectedCategory('ALL');
                            }}
                            className="text-xs font-semibold text-primary underline cursor-pointer"
                        >
                            Show all categories
                        </button>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {combinedRecentItems.map((item, idx) => {
                            const catMeta = getCategoryMeta(item.category);
                            const timeInfo = formatPurchaseTime(item.timestamp);
                            const isPaidByMe = item.paidBy?.toLowerCase() === activePerson.toLowerCase();
                            const isDeletable = !item.isSplitShare && Boolean(item.expenseId) && canAddExpense;
                            const metaLine = [
                                item.category,
                                item.isSplitShare && item.paidBy
                                    ? isPaidByMe
                                        ? 'You paid'
                                        : `Paid by ${item.paidBy}`
                                    : null,
                                timeInfo.full || null,
                            ]
                                .filter(Boolean)
                                .join(' · ');

                            return (
                                <SwipeableRow
                                    key={item.id}
                                    id={item.id}
                                    index={idx}
                                    canDelete={isDeletable}
                                    onDelete={() => {
                                        triggerHaptic('light');
                                        setExpenseToDelete({
                                            id: item.expenseId!,
                                            description: item.description,
                                            amount: item.amount,
                                            category: item.category,
                                            timestamp: item.timestamp,
                                        });
                                    }}
                                    onLongPress={() => {
                                        setActionSheetItem({
                                            id: item.expenseId || item.id,
                                            description: item.description,
                                            amount: item.amount,
                                            currency: item.currency,
                                            originalAmount: item.originalAmount,
                                            nativeCurrency: item.nativeCurrency,
                                            exchangeRate:
                                                'exchangeRate' in item ? item.exchangeRate : undefined,
                                            category: item.category,
                                            timestamp: item.timestamp,
                                            paidBy: item.paidBy,
                                            isSplitShare: item.isSplitShare,
                                            totalBill: item.totalBill,
                                            canDelete: isDeletable,
                                        });
                                    }}
                                >
                                    <div
                                        className="bg-surface-card p-3.5 rounded-2xl border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] hover:border-border-strong transition-colors flex items-center justify-between gap-3"
                                        title={timeInfo.raw ? `Recorded: ${timeInfo.raw}` : undefined}
                                    >
                                        {/* Left: Category Icon + Clean 2-Line Description & Meta */}
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                            <div
                                                className={`w-10 h-10 rounded-xl ${catMeta.bgClass} flex items-center justify-center shrink-0`}
                                            >
                                                <AppIcon
                                                    name={catMeta.icon}
                                                    className={`text-[20px] ${catMeta.textClass}`}
                                                />
                                            </div>

                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <h4 className="font-semibold text-[14px] text-on-surface truncate leading-snug">
                                                        {item.description}
                                                    </h4>
                                                    {item.isSplitShare && (
                                                        <span className="px-1.5 py-0.5 rounded-md bg-primary-fixed/75 text-on-primary-fixed text-[10px] leading-none font-mono font-semibold uppercase tracking-[0.03em] shrink-0">
                                                            Split
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                                                    {metaLine}
                                                </p>
                                            </div>
                                        </div>

                                        {/* Right: Tabular Currency Share & Desktop Delete */}
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <div className="text-right">
                                                <DualAmount
                                                    nativeAmount={item.amount}
                                                    originalAmount={item.originalAmount}
                                                    currency={item.currency}
                                                    nativeCurrency={item.nativeCurrency}
                                                    primaryClassName="font-bold text-[15px] font-mono tabular-nums text-on-surface tracking-tight leading-snug"
                                                    secondaryClassName="text-[10px] font-mono text-on-surface-variant"
                                                />
                                                {item.isSplitShare && item.totalBill && item.totalBill !== item.amount && (
                                                    <span className="text-[10px] text-on-surface-variant font-mono tabular-nums block leading-none mt-0.5">
                                                        of ₹{item.totalBill.toLocaleString('en-IN')}
                                                    </span>
                                                )}
                                            </div>

                                            {isDeletable && (
                                                <button
                                                    type="button"
                                                    title="Delete personal expense"
                                                    aria-label="Delete personal expense"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        triggerHaptic('light');
                                                        setExpenseToDelete({
                                                            id: item.expenseId!,
                                                            description: item.description,
                                                            amount: item.amount,
                                                            category: item.category,
                                                            timestamp: item.timestamp,
                                                        });
                                                    }}
                                                    className="hidden sm:inline-flex p-1.5 -mr-1 text-on-surface-variant/55 hover:text-negative hover:bg-negative/10 rounded-lg transition-colors cursor-pointer"
                                                >
                                                    <AppIcon name="delete" className="text-[17px]" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </SwipeableRow>
                            );
                        })}

                        {allPersonalItems.length > 10 && (
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic('light');
                                    setShowSpendHistory(true);
                                }}
                                className="w-full h-10 px-4 rounded-xl bg-surface-card hover:bg-surface-card-subtle text-primary font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-border-subtle active:scale-[0.99]"
                            >
                                <AppIcon name="calendar_month" className="text-[16px]" />
                                <span>View all {allPersonalItems.length} transactions</span>
                                <AppIcon name="chevron_right" className="text-[16px]" />
                            </button>
                        )}
                    </div>
                )}
            </div>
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

            {/* Delete Personal Expense Confirmation Modal */}
            {expenseToDelete && (
                <div
                    className="fixed inset-0 z-70 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
                    onClick={() => setExpenseToDelete(null)}
                >
                    <div
                        className="w-full max-w-sm bg-surface-container-lowest rounded-t-3xl sm:rounded-2xl border border-outline-variant/30 p-5 pb-5 pb-safe shadow-2xl space-y-4 animate-in slide-in-from-bottom duration-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center gap-3 text-error">
                            <div className="w-10 h-10 rounded-full bg-error/10 flex items-center justify-center shrink-0">
                                <AppIcon name="delete_forever" className="text-[22px]" />
                            </div>
                            <div>
                                <h3 className="font-bold text-base text-on-surface">Delete Expense?</h3>
                                <p className="text-xs text-on-surface-variant">This action cannot be undone.</p>
                            </div>
                        </div>

                        <div className="p-3 rounded-xl bg-surface-container-low text-xs space-y-1">
                            <div className="font-semibold text-on-surface truncate">{expenseToDelete.description}</div>
                            <div className="text-on-surface-variant">
                                Amount: <span className="font-mono font-bold text-on-surface">₹{expenseToDelete.amount.toLocaleString('en-IN')}</span> • {expenseToDelete.category}
                            </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setExpenseToDelete(null)}
                                className="flex-1 h-11 rounded-xl border border-outline-variant/40 text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={deleteExpenseMutation.isPending}
                                onClick={async () => {
                                    try {
                                        await deleteExpenseMutation.mutateAsync({
                                            expenseId: expenseToDelete.id,
                                            requestedBy: activePerson,
                                        });
                                        triggerHaptic('success');
                                        showToast('Expense deleted successfully!', 'delete');
                                        setExpenseToDelete(null);
                                    } catch (err: unknown) {
                                        triggerHaptic('warning');
                                        showToast(`Failed to delete expense: ${String(err)}`, 'error');
                                    }
                                }}
                                className="flex-1 h-11 rounded-xl bg-error text-on-error text-xs font-bold shadow-xs hover:bg-error/90 transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                                <AppIcon
                                    name={deleteExpenseMutation.isPending ? 'hourglass_top' : 'delete'}
                                    className="text-[16px]"
                                />
                                <span>{deleteExpenseMutation.isPending ? 'Deleting...' : 'Delete'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* iOS Action Sheet Context Menu */}
            <IOSActionSheet
                isOpen={Boolean(actionSheetItem)}
                onClose={() => setActionSheetItem(null)}
                item={actionSheetItem}
                onEdit={() => {
                    if (actionSheetItem?.canDelete && actionSheetItem.id) {
                        setExpenseToEdit({
                            id: actionSheetItem.id,
                            description: actionSheetItem.description,
                            amount: actionSheetItem.amount,
                            currency: actionSheetItem.currency,
                            originalAmount: actionSheetItem.originalAmount,
                            nativeCurrency: actionSheetItem.nativeCurrency,
                            exchangeRate: actionSheetItem.exchangeRate,
                            category: actionSheetItem.category,
                            timestamp: actionSheetItem.timestamp,
                            payee: actionSheetItem.paidBy,
                        });
                    }
                }}
                onDelete={() => {
                    if (actionSheetItem?.canDelete && actionSheetItem.id) {
                        setExpenseToDelete({
                            id: actionSheetItem.id,
                            description: actionSheetItem.description,
                            amount: actionSheetItem.amount,
                            category: actionSheetItem.category || 'General',
                            timestamp: actionSheetItem.timestamp,
                        });
                    }
                }}
                onCopySuccess={(msg) => showToast(msg, 'content_copy')}
            />

            {/* Edit Expense Modal */}
            <EditExpenseModal
                isOpen={Boolean(expenseToEdit)}
                onClose={() => setExpenseToEdit(null)}
                expense={expenseToEdit}
            />

            {/* Dedicated Month-wise Spend History Breakdown Modal */}
            <SpendHistoryModal
                isOpen={showSpendHistory}
                onClose={() => setShowSpendHistory(false)}
                initialPerson={activePerson}
                claimedPerson={claimedPerson}
            />
        </div>
    );
}

export default Dashboard;
