import { useMemo, useState } from 'react';
import { useExpense } from '../../context';
import {
    useCategories,
    usePersonalOverview,
    useBulkRecategorizeMutation,
    useDeleteExpenseMutation,
} from '../../api';
import type {
    AnalyticsRange,
    BulkRecategorizeItem,
    PersonalOverviewItem,
} from '../../api/types';
import {
    AnalyticsSkeleton,
    AppIcon,
    CurrencyBreakdownStrip,
    DualAmount,
    EditExpenseModal,
    SlidingTabs,
    type EditExpenseItem,
} from '../../components';
import { DEFAULT_CATEGORIES } from '../../config';
import { formatCurrency, formatPurchaseTime, getCategoryMeta } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { CategoryPickerModal } from './components/CategoryPickerModal';

const RANGE_OPTIONS: { id: AnalyticsRange; label: string }[] = [
    { id: 'all', label: 'All Time' },
    { id: 'this_month', label: 'This Month' },
    { id: 'last_month', label: 'Last Month' },
    { id: '30d', label: '30D' },
    { id: '7d', label: '7D' },
];

const BAR_COLORS = [
    'bg-[#065f46]',
    'bg-[#0f766e]',
    'bg-[#d97706]',
    'bg-[#0369a1]',
    'bg-[#6b21a8]',
    'bg-[#be123c]',
    'bg-[#1e293b]',
];

export function PersonalPage() {
    const {
        user,
        activePerson,
        claimedPerson,
        setActiveTab,
        setActiveGroupId,
        setFocusedSplitId,
        showToast,
    } = useExpense();
    const userNativeCurrency = user?.nativeCurrency || 'INR';

    const [selectedRange, setSelectedRange] = useState<AnalyticsRange>('all');
    const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
    const [selectedRoomId, setSelectedRoomId] = useState<string>('ALL');
    const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
    const [breakdownTab, setBreakdownTab] = useState<'categories' | 'rooms'>('categories');
    const [typeFilter, setTypeFilter] = useState<'ALL' | 'DIRECT' | 'SPLIT'>('ALL');
    const [searchQuery, setSearchQuery] = useState('');

    // Bulk categorization selection
    const [isSelectMode, setIsSelectMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

    // Category Picker Modal state (single item or bulk batch)
    const [pickerTarget, setPickerTarget] = useState<
        | { mode: 'single'; item: PersonalOverviewItem }
        | { mode: 'bulk'; items: PersonalOverviewItem[] }
        | { mode: 'manage_categories' }
        | null
    >(null);

    // Edit & Delete Direct Expense state
    const [editingExpense, setEditingExpense] = useState<EditExpenseItem | null>(null);
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
    const [isManualRefreshing, setIsManualRefreshing] = useState(false);

    const { data: globalCategories = [] } = useCategories();
    const {
        data,
        isLoading,
        isFetching,
        isError,
        refetch,
    } = usePersonalOverview({
        userId: user?.userId,
        month: selectedMonth,
        range: selectedRange,
        roomId: selectedRoomId,
        category: selectedCategory,
        enabled: Boolean(user?.userId),
    });

    const bulkRecategorizeMutation = useBulkRecategorizeMutation();
    const deleteExpenseMutation = useDeleteExpenseMutation();

    const allCategories = useMemo(() => {
        const list = [...(data?.categories || []), ...globalCategories, ...DEFAULT_CATEGORIES];
        return Array.from(new Set(list.map((c) => c.trim()).filter(Boolean)));
    }, [data?.categories, globalCategories]);

    const handleRefresh = async () => {
        triggerHaptic('light');
        setIsManualRefreshing(true);
        try {
            await refetch();
        } finally {
            setIsManualRefreshing(false);
        }
    };

    const filteredItems = useMemo(() => {
        const raw = data?.items || [];
        const q = searchQuery.trim().toLowerCase();
        return raw.filter((item) => {
            if (typeFilter !== 'ALL' && item.kind !== typeFilter) return false;
            if (!q) return true;
            return (
                item.description.toLowerCase().includes(q) ||
                item.roomName.toLowerCase().includes(q) ||
                item.category.toLowerCase().includes(q) ||
                item.paidBy.toLowerCase().includes(q)
            );
        });
    }, [data?.items, searchQuery, typeFilter]);

    const selectedItemsList = useMemo(
        () => filteredItems.filter((item) => item.canCategorize && Boolean(selectedIds[item.id])),
        [filteredItems, selectedIds]
    );

    const toggleSelectItem = (item: PersonalOverviewItem) => {
        if (!item.canCategorize) {
            triggerHaptic('warning');
            showToast(
                item.isReadOnlyRoom
                    ? 'Archived/closed room entries are read-only'
                    : `Only ${item.paidBy} can recategorize this shared split`,
                'lock'
            );
            return;
        }
        triggerHaptic('selection');
        setSelectedIds((prev) => ({
            ...prev,
            [item.id]: !prev[item.id],
        }));
    };

    const handleSelectAllEditable = () => {
        const editable = filteredItems.filter((item) => item.canCategorize);
        if (editable.length === 0) return;
        const allSelected = editable.every((item) => selectedIds[item.id]);
        triggerHaptic('selection');
        if (allSelected) {
            setSelectedIds({});
        } else {
            const next: Record<string, boolean> = {};
            for (const item of editable) next[item.id] = true;
            setSelectedIds(next);
        }
    };

    const handleApplyCategory = async (categoryName: string) => {
        if (!pickerTarget) return;
        if (pickerTarget.mode === 'manage_categories') {
            setSelectedCategory(categoryName);
            setPickerTarget(null);
            return;
        }

        const sourceItems =
            pickerTarget.mode === 'single' ? [pickerTarget.item] : pickerTarget.items;

        const payloadItems: BulkRecategorizeItem[] = sourceItems
            .map((item) => {
                const targetId = item.kind === 'DIRECT' ? item.expenseId : item.splitId;
                if (!targetId) return null;
                return {
                    kind: item.kind,
                    id: targetId,
                    groupId: item.groupId,
                };
            })
            .filter((x): x is BulkRecategorizeItem => x !== null);

        if (payloadItems.length === 0) {
            showToast('No editable items selected', 'warning');
            return;
        }

        try {
            const res = await bulkRecategorizeMutation.mutateAsync({
                category: categoryName,
                items: payloadItems,
            });
            triggerHaptic('success');
            if (res.skippedCount > 0) {
                showToast(
                    `Updated ${res.updatedCount} to "${categoryName}" (${res.skippedCount} skipped)`,
                    'check_circle'
                );
            } else {
                showToast(
                    res.updatedCount === 1
                        ? `Categorized as "${categoryName}"`
                        : `Moved ${res.updatedCount} expenses to "${categoryName}"`,
                    'check_circle'
                );
            }
            setPickerTarget(null);
            if (pickerTarget.mode === 'bulk') {
                setSelectedIds({});
                setIsSelectMode(false);
            }
        } catch (err) {
            triggerHaptic('warning');
            showToast(err instanceof Error ? err.message : 'Failed to update category', 'error');
        }
    };

    const handleConfirmDeleteDirect = async (item: PersonalOverviewItem) => {
        if (!item.expenseId) return;
        try {
            await deleteExpenseMutation.mutateAsync({
                expenseId: item.expenseId,
                groupId: item.groupId,
                requestedBy: claimedPerson || activePerson || user?.name,
            });
            triggerHaptic('success');
            setPendingDeleteId(null);
            showToast('Personal expense deleted', 'delete');
        } catch (err) {
            triggerHaptic('warning');
            showToast(err instanceof Error ? err.message : 'Failed to delete expense', 'error');
        }
    };

    const handleOpenRoomOrSplit = (item: PersonalOverviewItem) => {
        triggerHaptic('light');
        setActiveGroupId(item.groupId);
        if (item.splitId) {
            setFocusedSplitId(item.splitId);
            setActiveTab('splits');
        } else {
            setActiveTab('dashboard');
        }
    };

    const summary = data?.summary;
    const momDelta = summary?.monthOverMonthDeltaPct ?? null;
    const isMomDown = momDelta !== null && momDelta <= 0;

    return (
        <div className="flex flex-col w-full pb-20 space-y-4">
            {/* Page Header */}
            <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2.5 min-w-0">
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setActiveTab('dashboard');
                        }}
                        aria-label="Back to Overview"
                        className="w-9 h-9 rounded-xl bg-surface-card border border-border-subtle hover:border-border-strong flex items-center justify-center text-on-surface cursor-pointer shrink-0 transition-colors"
                    >
                        <AppIcon name="arrow_back" className="text-[18px]" />
                    </button>
                    <div data-tour="personal-header" className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight font-headline truncate">
                            Personal Ledger
                        </h1>
                        <p className="text-xs text-on-surface-variant truncate">
                            Overall spend &amp; categories across {summary?.roomsCount ?? 0}{' '}
                            {(summary?.roomsCount ?? 0) === 1 ? 'room' : 'rooms'}
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={isManualRefreshing || isFetching}
                    aria-label="Refresh cross-room ledger"
                    className="w-9 h-9 rounded-xl bg-surface-card border border-border-subtle hover:border-border-strong flex items-center justify-center text-on-surface cursor-pointer shrink-0 transition-colors disabled:opacity-60"
                >
                    <AppIcon
                        name="sync"
                        className={`text-[18px] ${isManualRefreshing || isFetching ? 'animate-spin text-primary' : ''}`}
                    />
                </button>
            </div>

            {isLoading && !data ? (
                <AnalyticsSkeleton />
            ) : isError && !data ? (
                <div className="p-6 rounded-2xl bg-surface-card border border-negative/30 shadow-[0_1px_3px_rgba(15,23,42,0.05)] text-center space-y-3">
                    <AppIcon name="cloud_off" className="text-3xl text-negative" />
                    <div>
                        <p className="text-sm font-bold text-on-surface">
                            Unable to load your cross-room ledger
                        </p>
                        <p className="text-xs text-on-surface-variant mt-1">
                            Check your internet connection and try refreshing.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => void refetch()}
                        className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                    >
                        Retry
                    </button>
                </div>
            ) : (
                data &&
                summary && (
                    <>
                        {/* Hero Card */}
                        <div className="relative overflow-hidden rounded-3xl p-5 bg-gradient-to-br from-[#004532] via-[#065f46] to-[#0f766e] text-white shadow-md">
                            <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-white/10 blur-2xl pointer-events-none" />
                            <div className="absolute -left-8 -bottom-10 w-32 h-32 rounded-full bg-[#99efe5]/15 blur-2xl pointer-events-none" />

                            <div className="relative z-10 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="label-pill uppercase text-white/85">
                                        {selectedRoomId === 'ALL'
                                            ? 'Overall Personal Spend'
                                            : `${data.byRoom.find((r) => r.groupId === selectedRoomId)?.roomName || 'Room'} Spend`}
                                    </span>

                                    {momDelta !== null && (
                                        <span
                                            className={`px-2.5 py-0.5 rounded-full label-pill uppercase tabular-nums inline-flex items-center gap-1 ${
                                                isMomDown
                                                    ? 'bg-status-settled-bg text-status-settled-text'
                                                    : 'bg-status-pending-bg text-status-pending-text'
                                            }`}
                                        >
                                            <AppIcon
                                                name={isMomDown ? 'trending_down' : 'trending_up'}
                                                className="text-[12px]"
                                            />
                                            {Math.abs(momDelta)}% MoM
                                        </span>
                                    )}
                                </div>

                                <div className="flex items-baseline justify-between gap-2">
                                    <p className="display-currency-mobile sm:text-[36px] sm:leading-[44px] tracking-tight tabular-nums text-white font-mono">
                                        {formatCurrency(summary.totalSpend, userNativeCurrency)}
                                    </p>
                                    <span className="text-xs text-white/85 font-mono tabular-nums shrink-0">
                                        {summary.totalTransactions}{' '}
                                        {summary.totalTransactions === 1 ? 'entry' : 'entries'}
                                    </span>
                                </div>

                                <CurrencyBreakdownStrip
                                    byCurrency={data?.byCurrency}
                                    nativeCurrency={userNativeCurrency}
                                    tone="hero"
                                />

                                <div className="grid grid-cols-3 gap-2 pt-1">
                                    <div className="p-2.5 rounded-xl bg-white/10 backdrop-blur-xs">
                                        <span className="text-[10px] uppercase tracking-[0.05em] text-white/80 font-mono block">
                                            Direct
                                        </span>
                                        <span className="text-sm font-bold font-mono tabular-nums text-white block mt-0.5">
                                            {formatCurrency(summary.directSpend, userNativeCurrency)}
                                        </span>
                                        <span className="text-[10px] text-white/75">
                                            {summary.directCount} personal
                                        </span>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-white/10 backdrop-blur-xs">
                                        <span className="text-[10px] uppercase tracking-[0.05em] text-white/80 font-mono block">
                                            Split Share
                                        </span>
                                        <span className="text-sm font-bold font-mono tabular-nums text-white block mt-0.5">
                                            {formatCurrency(summary.splitShareSpend, userNativeCurrency)}
                                        </span>
                                        <span className="text-[10px] text-white/75">
                                            {summary.splitCount} splits
                                        </span>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-white/10 backdrop-blur-xs">
                                        <span className="text-[10px] uppercase tracking-[0.05em] text-white/80 font-mono block">
                                            Paid Out
                                        </span>
                                        <span className="text-sm font-bold font-mono tabular-nums text-white block mt-0.5">
                                            {formatCurrency(summary.outOfPocketPaid, userNativeCurrency)}
                                        </span>
                                        <span className="text-[10px] text-white/75">
                                            upfront cash
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Uncategorized Review Callout */}
                        {summary.uncategorizedCount > 0 && selectedCategory !== 'UNCATEGORIZED' && (
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic('selection');
                                    setSelectedCategory('UNCATEGORIZED');
                                    setIsSelectMode(true);
                                    setSelectedIds({});
                                }}
                                className="w-full p-3.5 rounded-2xl bg-status-pending-bg/70 border border-status-pending-text/25 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-status-pending-bg transition-colors"
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-xl bg-status-pending-text/15 text-status-pending-text flex items-center justify-center shrink-0">
                                        <AppIcon name="auto_awesome" className="text-[18px]" />
                                    </div>
                                    <div className="min-w-0">
                                        <span className="text-xs font-bold text-status-pending-text block">
                                            {summary.uncategorizedCount}{' '}
                                            {summary.uncategorizedCount === 1
                                                ? 'expense needs'
                                                : 'expenses need'}{' '}
                                            categorizing
                                        </span>
                                        <span className="text-[11px] text-status-pending-text/80 block truncate">
                                            Tap to filter General/Misc items &amp; batch-categorize them
                                        </span>
                                    </div>
                                </div>
                                <span className="px-2.5 py-1 rounded-lg bg-status-pending-text text-white text-[11px] font-bold shrink-0">
                                    Review
                                </span>
                            </button>
                        )}

                        {/* Timeframe Filter Strip */}
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                            {RANGE_OPTIONS.map((opt) => {
                                const isActive = selectedMonth === 'ALL' && selectedRange === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setSelectedMonth('ALL');
                                            setSelectedRange(opt.id);
                                        }}
                                        className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold font-mono uppercase tracking-[0.04em] border whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                                            isActive
                                                ? 'bg-secondary text-on-secondary border-secondary shadow-2xs'
                                                : 'bg-surface-card text-on-surface-variant border-border-subtle hover:border-border-strong'
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}

                            {data.scope.availableMonths.map((month) => {
                                const isActive =
                                    selectedMonth.toLowerCase() === month.toLowerCase();
                                return (
                                    <button
                                        key={month}
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setSelectedMonth(isActive ? 'ALL' : month);
                                        }}
                                        className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold font-mono border whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                                            isActive
                                                ? 'bg-primary text-on-primary border-primary shadow-2xs'
                                                : 'bg-surface-card text-on-surface-variant border-border-subtle hover:border-border-strong'
                                        }`}
                                    >
                                        {month}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Cross-Room Filter Pills */}
                        {data.byRoom.length > 0 && (
                            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('selection');
                                        setSelectedRoomId('ALL');
                                    }}
                                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 ${
                                        selectedRoomId === 'ALL'
                                            ? 'bg-primary text-on-primary border-primary shadow-xs'
                                            : 'bg-surface-card text-on-surface-variant border-border-subtle hover:border-border-strong'
                                    }`}
                                >
                                    <AppIcon name="groups" className="text-[15px]" />
                                    <span>All Rooms ({data.byRoom.length})</span>
                                </button>

                                {data.byRoom.map((room) => {
                                    const isActive = selectedRoomId === room.groupId;
                                    return (
                                        <button
                                            key={room.groupId}
                                            type="button"
                                            onClick={() => {
                                                triggerHaptic('selection');
                                                setSelectedRoomId(
                                                    isActive ? 'ALL' : room.groupId
                                                );
                                            }}
                                            className={`px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 ${
                                                isActive
                                                    ? 'bg-primary text-on-primary border-primary shadow-xs'
                                                    : 'bg-surface-card text-on-surface-variant border-border-subtle hover:border-border-strong'
                                            }`}
                                        >
                                            <AppIcon
                                                name={room.roomIcon || 'groups'}
                                                className="text-[14px]"
                                            />
                                            <span>{room.roomName}</span>
                                            <span
                                                className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
                                                    isActive
                                                        ? 'bg-white/20 text-white'
                                                        : 'bg-surface-card-subtle text-on-surface-variant'
                                                }`}
                                            >
                                                ₹{room.totalSpend.toLocaleString('en-IN')}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {/* Category & Room Breakdown Card */}
                        <section className="bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-3.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <SlidingTabs
                                    ariaLabel="Personal breakdown view"
                                    layout="fit"
                                    size="sm"
                                    value={breakdownTab}
                                    onChange={(next) => setBreakdownTab(next)}
                                    options={[
                                        {
                                            id: 'categories',
                                            label: 'By Category',
                                            badge: (
                                                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-primary/12 text-primary">
                                                    {data.byCategory.length}
                                                </span>
                                            ),
                                        },
                                        {
                                            id: 'rooms',
                                            label: 'By Room',
                                            badge: (
                                                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-primary/12 text-primary">
                                                    {data.byRoom.length}
                                                </span>
                                            ),
                                        },
                                    ]}
                                />

                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setPickerTarget({ mode: 'manage_categories' });
                                    }}
                                    className="h-8 px-2.5 rounded-lg bg-surface-card-subtle hover:bg-surface-container border border-border-subtle text-[11px] font-semibold text-primary flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                    <AppIcon name="add" className="text-[14px]" />
                                    <span>Custom Category</span>
                                </button>
                            </div>

                            {breakdownTab === 'categories' ? (
                                data.byCategory.length === 0 ? (
                                    <div className="py-6 text-center text-xs text-on-surface-variant bg-surface-card-subtle/60 rounded-xl border border-dashed border-border-strong">
                                        No expenses recorded in this filter yet.
                                    </div>
                                ) : (
                                    <div className="space-y-2.5">
                                        {/* Stacked Category Bar */}
                                        <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-surface-card-subtle">
                                            {data.byCategory.map((cat, idx) => (
                                                <div
                                                    key={cat.category}
                                                    style={{ width: `${Math.max(cat.percentage, 2)}%` }}
                                                    className={`${BAR_COLORS[idx % BAR_COLORS.length]} transition-all`}
                                                    title={`${cat.category}: ₹${cat.amount.toLocaleString('en-IN')} (${cat.percentage}%)`}
                                                />
                                            ))}
                                        </div>

                                        <div className="space-y-1.5">
                                            {data.byCategory.map((cat) => {
                                                const meta = getCategoryMeta(cat.category);
                                                const isActive =
                                                    selectedCategory.toLowerCase() ===
                                                    cat.category.toLowerCase();
                                                return (
                                                    <button
                                                        key={cat.category}
                                                        type="button"
                                                        onClick={() => {
                                                            triggerHaptic('selection');
                                                            setSelectedCategory(
                                                                isActive ? 'ALL' : cat.category
                                                            );
                                                        }}
                                                        className={`w-full p-2.5 rounded-xl border flex items-center justify-between gap-2.5 text-left transition-all cursor-pointer ${
                                                            isActive
                                                                ? 'bg-primary/8 border-primary/40 ring-1 ring-primary/20'
                                                                : 'bg-surface-card-subtle/50 hover:bg-surface-card-subtle border-border-subtle'
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                            <span
                                                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${meta.bgClass} ${meta.textClass}`}
                                                            >
                                                                <AppIcon
                                                                    name={meta.icon}
                                                                    className="text-[17px]"
                                                                />
                                                            </span>
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="text-xs font-bold text-on-surface truncate">
                                                                        {cat.category}
                                                                    </span>
                                                                    <span className="text-[10px] font-mono text-on-surface-variant shrink-0">
                                                                        {cat.percentage}%
                                                                    </span>
                                                                </div>
                                                                <span className="text-[11px] text-on-surface-variant block">
                                                                    {cat.count}{' '}
                                                                    {cat.count === 1 ? 'tx' : 'txs'} ·
                                                                    Direct ₹{cat.directAmount.toLocaleString('en-IN')} ·
                                                                    Split ₹{cat.splitAmount.toLocaleString('en-IN')}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        <span className="text-xs font-bold font-mono tabular-nums text-on-surface shrink-0">
                                                            ₹{cat.amount.toLocaleString('en-IN')}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )
                            ) : data.byRoom.length === 0 ? (
                                <div className="py-6 text-center text-xs text-on-surface-variant bg-surface-card-subtle/60 rounded-xl border border-dashed border-border-strong">
                                    No rooms found for this account yet.
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {data.byRoom.map((room) => {
                                        const isActive = selectedRoomId === room.groupId;
                                        return (
                                            <div
                                                key={room.groupId}
                                                className={`p-3 rounded-xl border transition-all space-y-2 ${
                                                    isActive
                                                        ? 'bg-primary/8 border-primary/40 ring-1 ring-primary/20'
                                                        : 'bg-surface-card-subtle/50 border-border-subtle'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            triggerHaptic('selection');
                                                            setSelectedRoomId(
                                                                isActive ? 'ALL' : room.groupId
                                                            );
                                                        }}
                                                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                                    >
                                                        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                                            <AppIcon
                                                                name={room.roomIcon || 'groups'}
                                                                className="text-[17px]"
                                                            />
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <span className="text-xs font-bold text-on-surface truncate">
                                                                    {room.roomName}
                                                                </span>
                                                                {room.isReadOnly && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-surface-container-high text-on-surface-variant text-[9px] font-mono uppercase">
                                                                        {room.membershipStatus === 'FORMER'
                                                                            ? 'Former'
                                                                            : room.roomStatus}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <span className="text-[11px] text-on-surface-variant block">
                                                                {room.count}{' '}
                                                                {room.count === 1 ? 'entry' : 'entries'} ·
                                                                Direct ₹{room.directSpend.toLocaleString('en-IN')} ·
                                                                Split ₹{room.splitShareSpend.toLocaleString('en-IN')}
                                                            </span>
                                                        </div>
                                                    </button>

                                                    <div className="text-right shrink-0">
                                                        <span className="text-xs font-bold font-mono tabular-nums text-primary block">
                                                            ₹{room.totalSpend.toLocaleString('en-IN')}
                                                        </span>
                                                        <span className="text-[10px] font-mono text-on-surface-variant">
                                                            {room.percentage}% of total
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="h-1.5 w-full rounded-full bg-surface-card overflow-hidden">
                                                    <div
                                                        className="h-full bg-primary rounded-full transition-all duration-300"
                                                        style={{
                                                            width: `${Math.min(100, Math.max(room.percentage, room.totalSpend > 0 ? 4 : 0))}%`,
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </section>

                        {/* Expense Management & Categorization List */}
                        <section className="space-y-3">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div>
                                    <h2 className="headline-md text-on-surface text-base font-bold">
                                        All Room Expenses ({filteredItems.length})
                                    </h2>
                                    <p className="text-[11px] text-on-surface-variant">
                                        Tap any category badge to recategorize, or batch-select multiple
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('selection');
                                        setIsSelectMode((v) => !v);
                                        setSelectedIds({});
                                    }}
                                    className={`h-8 px-3 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                                        isSelectMode
                                            ? 'bg-primary text-on-primary border-primary shadow-xs'
                                            : 'bg-surface-card border-border-subtle text-on-surface hover:border-border-strong'
                                    }`}
                                >
                                    <AppIcon name="select_all" className="text-[15px]" />
                                    <span>{isSelectMode ? 'Done' : 'Batch Categorize'}</span>
                                </button>
                            </div>

                            {/* Active Category Filter Pill + Search + Type Filter */}
                            <div className="space-y-2">
                                {selectedCategory !== 'ALL' && (
                                    <div className="flex items-center gap-2">
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/12 border border-primary/25 text-primary text-xs font-semibold">
                                            <span>
                                                Category:{' '}
                                                {selectedCategory === 'UNCATEGORIZED'
                                                    ? 'Needs Categorization'
                                                    : selectedCategory}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedCategory('ALL')}
                                                aria-label="Clear category filter"
                                                className="hover:text-negative cursor-pointer"
                                            >
                                                <AppIcon name="close" className="text-[14px]" />
                                            </button>
                                        </span>
                                    </div>
                                )}

                                <div className="flex items-center gap-2">
                                    <div className="flex-1 flex items-center gap-2 h-10 px-3 rounded-xl bg-surface-card border border-border-subtle focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                                        <AppIcon
                                            name="search"
                                            className="text-[17px] text-on-surface-variant shrink-0"
                                        />
                                        <input
                                            type="text"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            placeholder="Search description, room, or category..."
                                            className="w-full bg-transparent text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:outline-hidden"
                                        />
                                        {searchQuery && (
                                            <button
                                                type="button"
                                                onClick={() => setSearchQuery('')}
                                                aria-label="Clear search"
                                                className="text-on-surface-variant hover:text-on-surface cursor-pointer"
                                            >
                                                <AppIcon name="close" className="text-[15px]" />
                                            </button>
                                        )}
                                    </div>

                                    <SlidingTabs
                                        ariaLabel="Filter by entry type"
                                        layout="fit"
                                        size="sm"
                                        value={typeFilter}
                                        onChange={(next) => setTypeFilter(next)}
                                        options={[
                                            { id: 'ALL', label: 'All' },
                                            { id: 'DIRECT', label: 'Personal' },
                                            { id: 'SPLIT', label: 'Splits' },
                                        ]}
                                    />
                                </div>

                                {isSelectMode && filteredItems.some((i) => i.canCategorize) && (
                                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-primary/8 border border-primary/20 text-xs">
                                        <span className="font-semibold text-primary">
                                            {selectedItemsList.length} selected for batch categorization
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleSelectAllEditable}
                                            className="font-bold text-primary hover:underline cursor-pointer"
                                        >
                                            {filteredItems
                                                .filter((i) => i.canCategorize)
                                                .every((i) => selectedIds[i.id])
                                                ? 'Deselect All'
                                                : 'Select All Editable'}
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Transactions Feed */}
                            {filteredItems.length === 0 ? (
                                <div className="p-8 rounded-2xl bg-surface-card border border-dashed border-border-strong text-center space-y-2">
                                    <AppIcon
                                        name="receipt_long"
                                        className="text-3xl text-on-surface-variant/60 mx-auto"
                                    />
                                    <p className="text-sm font-bold text-on-surface">
                                        No matching expenses found
                                    </p>
                                    <p className="text-xs text-on-surface-variant">
                                        Try clearing filters or switching the timeframe above.
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {filteredItems.map((item) => {
                                        const catMeta = getCategoryMeta(item.category);
                                        const timeInfo = formatPurchaseTime(item.timestamp || undefined);
                                        const isChecked = Boolean(selectedIds[item.id]);
                                        const isPendingDelete = pendingDeleteId === item.id;

                                        return (
                                            <div
                                                key={item.id}
                                                onClick={() => {
                                                    if (isSelectMode) toggleSelectItem(item);
                                                }}
                                                className={`bg-surface-card rounded-2xl p-3.5 border transition-all space-y-2.5 ${
                                                    isSelectMode ? 'cursor-pointer' : ''
                                                } ${
                                                    isChecked
                                                        ? 'border-primary ring-2 ring-primary/20 bg-primary/4'
                                                        : 'border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.04)]'
                                                }`}
                                            >
                                                <div className="flex items-start justify-between gap-2.5">
                                                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                                        {isSelectMode && (
                                                            <div className="pt-1 shrink-0">
                                                                <AppIcon
                                                                    name={
                                                                        !item.canCategorize
                                                                            ? 'lock'
                                                                            : isChecked
                                                                              ? 'check_circle'
                                                                              : 'radio_button_unchecked'
                                                                    }
                                                                    className={`text-[19px] ${
                                                                        !item.canCategorize
                                                                            ? 'text-on-surface-variant/40'
                                                                            : isChecked
                                                                              ? 'text-primary'
                                                                              : 'text-on-surface-variant'
                                                                    }`}
                                                                />
                                                            </div>
                                                        )}

                                                        <div
                                                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${catMeta.bgClass} ${catMeta.textClass}`}
                                                        >
                                                            <AppIcon
                                                                name={catMeta.icon}
                                                                className="text-[18px]"
                                                            />
                                                        </div>

                                                        <div className="min-w-0 flex-1 space-y-1">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <span className="text-xs font-bold text-on-surface truncate max-w-full">
                                                                    {item.description}
                                                                </span>
                                                                <span
                                                                    className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-semibold uppercase shrink-0 ${
                                                                        item.kind === 'SPLIT'
                                                                            ? 'bg-secondary/12 text-secondary'
                                                                            : 'bg-primary/10 text-primary'
                                                                    }`}
                                                                >
                                                                    {item.kind === 'SPLIT'
                                                                        ? 'Split Share'
                                                                        : 'Personal'}
                                                                </span>
                                                            </div>

                                                            <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-on-surface-variant">
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md bg-surface-card-subtle border border-border-subtle text-on-surface font-medium">
                                                                    <AppIcon
                                                                        name={item.roomIcon || 'groups'}
                                                                        className="text-[12px] text-primary"
                                                                    />
                                                                    <span className="truncate max-w-[110px]">
                                                                        {item.roomName}
                                                                    </span>
                                                                </span>
                                                                {timeInfo.full && (
                                                                    <span>• {timeInfo.full}</span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="text-right shrink-0">
                                                        <DualAmount
                                                            nativeAmount={item.amount}
                                                            originalAmount={item.originalAmount}
                                                            currency={item.currency}
                                                            nativeCurrency={item.nativeCurrency}
                                                            primaryClassName="text-sm font-bold font-mono tabular-nums text-on-surface block"
                                                            secondaryClassName="text-[10px] font-mono text-on-surface-variant"
                                                        />
                                                        {item.kind === 'SPLIT' &&
                                                            item.totalBill > item.amount && (
                                                                <span className="text-[10px] font-mono text-on-surface-variant block">
                                                                    of ₹
                                                                    {item.totalBill.toLocaleString(
                                                                        'en-IN'
                                                                    )}
                                                                </span>
                                                            )}
                                                    </div>
                                                </div>

                                                {/* Action Row: 1-Tap Category + Edit / Open / Delete */}
                                                {!isSelectMode && (
                                                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle/70">
                                                        <button
                                                            type="button"
                                                            disabled={!item.canCategorize}
                                                            onClick={() => {
                                                                triggerHaptic('light');
                                                                setPickerTarget({
                                                                    mode: 'single',
                                                                    item,
                                                                });
                                                            }}
                                                            title={
                                                                item.canCategorize
                                                                    ? 'Tap to change category'
                                                                    : item.isReadOnlyRoom
                                                                      ? 'Archived/closed room is read-only'
                                                                      : `Created/paid by ${item.paidBy}`
                                                            }
                                                            className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                                                                item.canCategorize
                                                                    ? 'bg-surface-card-subtle hover:bg-primary/10 border-border-subtle hover:border-primary/30 text-on-surface cursor-pointer'
                                                                    : 'bg-surface-card-subtle/60 border-border-subtle text-on-surface-variant/75 cursor-not-allowed'
                                                            }`}
                                                        >
                                                            <span
                                                                className={`w-1.5 h-1.5 rounded-full ${
                                                                    item.canCategorize
                                                                        ? 'bg-primary'
                                                                        : 'bg-border-strong'
                                                                }`}
                                                            />
                                                            <span className="truncate max-w-[140px]">
                                                                {item.category}
                                                            </span>
                                                            {item.canCategorize ? (
                                                                <AppIcon
                                                                    name="expand_more"
                                                                    className="text-[14px] text-on-surface-variant"
                                                                />
                                                            ) : (
                                                                <AppIcon
                                                                    name="lock"
                                                                    className="text-[12px]"
                                                                />
                                                            )}
                                                        </button>

                                                        <div className="flex items-center gap-1 shrink-0">
                                                            {item.kind === 'DIRECT' &&
                                                                item.canEdit &&
                                                                item.expenseId && (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                triggerHaptic('light');
                                                                                setEditingExpense({
                                                                                    id: item.expenseId!,
                                                                                    groupId: item.groupId,
                                                                                    description:
                                                                                        item.description,
                                                                                    amount: item.amount,
                                                                                    currency: item.currency,
                                                                                    originalAmount:
                                                                                        item.originalAmount,
                                                                                    nativeCurrency:
                                                                                        item.nativeCurrency,
                                                                                    exchangeRate:
                                                                                        item.exchangeRate,
                                                                                    category:
                                                                                        item.category,
                                                                                    timestamp:
                                                                                        item.timestamp ||
                                                                                        undefined,
                                                                                    payee: item.paidBy,
                                                                                });
                                                                            }}
                                                                            className="h-7 px-2 rounded-lg bg-surface-card-subtle hover:bg-surface-container text-primary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                                                            title="Edit expense"
                                                                        >
                                                                            <AppIcon
                                                                                name="edit"
                                                                                className="text-[13px]"
                                                                            />
                                                                            <span>Edit</span>
                                                                        </button>

                                                                        {isPendingDelete ? (
                                                                            <button
                                                                                type="button"
                                                                                disabled={
                                                                                    deleteExpenseMutation.isPending
                                                                                }
                                                                                onClick={() =>
                                                                                    void handleConfirmDeleteDirect(
                                                                                        item
                                                                                    )
                                                                                }
                                                                                className="h-7 px-2 rounded-lg bg-negative text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                                                            >
                                                                                Confirm Delete
                                                                            </button>
                                                                        ) : (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    triggerHaptic(
                                                                                        'light'
                                                                                    );
                                                                                    setPendingDeleteId(
                                                                                        item.id
                                                                                    );
                                                                                }}
                                                                                aria-label="Delete personal expense"
                                                                                className="w-7 h-7 rounded-lg bg-surface-card-subtle hover:bg-error-container/50 text-negative flex items-center justify-center cursor-pointer transition-colors"
                                                                            >
                                                                                <AppIcon
                                                                                    name="delete"
                                                                                    className="text-[14px]"
                                                                                />
                                                                            </button>
                                                                        )}
                                                                    </>
                                                                )}

                                                            {item.kind === 'SPLIT' && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        handleOpenRoomOrSplit(item)
                                                                    }
                                                                    className="h-7 px-2 rounded-lg bg-surface-card-subtle hover:bg-surface-container text-secondary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                                                >
                                                                    <span>Open Split</span>
                                                                    <AppIcon
                                                                        name="arrow_forward"
                                                                        className="text-[13px]"
                                                                    />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    </>
                )
            )}

            {/* Floating Batch Categorize Action Bar */}
            {isSelectMode && selectedItemsList.length > 0 && (
                <div className="fixed bottom-20 inset-x-0 px-4 z-45 pointer-events-none">
                    <div className="max-w-md mx-auto pointer-events-auto bg-inverse-surface text-inverse-on-surface rounded-2xl p-3 shadow-2xl border border-white/15 flex items-center justify-between gap-3 animate-in slide-in-from-bottom-2 duration-150">
                        <div className="min-w-0">
                            <span className="text-xs font-bold block truncate">
                                {selectedItemsList.length}{' '}
                                {selectedItemsList.length === 1 ? 'expense' : 'expenses'} selected
                            </span>
                            <span className="text-[10px] opacity-80 font-mono block">
                                Total: ₹
                                {selectedItemsList
                                    .reduce((sum, i) => sum + i.amount, 0)
                                    .toLocaleString('en-IN')}
                            </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={() => setSelectedIds({})}
                                className="h-8 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer"
                            >
                                Clear
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic('light');
                                    setPickerTarget({
                                        mode: 'bulk',
                                        items: selectedItemsList,
                                    });
                                }}
                                className="h-8 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs"
                            >
                                <AppIcon name="auto_awesome" className="text-[14px]" />
                                <span>Set Category</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Category Picker / Custom Category Sheet */}
            <CategoryPickerModal
                isOpen={Boolean(pickerTarget)}
                onClose={() => setPickerTarget(null)}
                categories={allCategories}
                title={
                    pickerTarget?.mode === 'bulk'
                        ? `Recategorize ${pickerTarget.items.length} Items`
                        : pickerTarget?.mode === 'manage_categories'
                          ? 'Categories & Custom Tags'
                          : 'Change Expense Category'
                }
                subtitle={
                    pickerTarget?.mode === 'single'
                        ? `${pickerTarget.item.description} · ${pickerTarget.item.roomName} · ₹${pickerTarget.item.amount.toLocaleString('en-IN')}`
                        : pickerTarget?.mode === 'bulk'
                          ? `Across selected rooms`
                          : 'Tap a category to filter or add your own'
                }
                currentCategory={
                    pickerTarget?.mode === 'single'
                        ? pickerTarget.item.category
                        : pickerTarget?.mode === 'manage_categories'
                          ? selectedCategory !== 'ALL'
                              ? selectedCategory
                              : undefined
                          : undefined
                }
                isSaving={bulkRecategorizeMutation.isPending}
                onSelectCategory={handleApplyCategory}
                onCategoryRenamed={(oldName, newName) => {
                    if (selectedCategory.toLowerCase() === oldName.toLowerCase()) {
                        setSelectedCategory(newName);
                    }
                }}
                onCategoryDeleted={(deletedName) => {
                    if (selectedCategory.toLowerCase() === deletedName.toLowerCase()) {
                        setSelectedCategory('ALL');
                    }
                }}
            />

            {/* Direct Personal Expense Edit Modal (Cross-Room Aware) */}
            <EditExpenseModal
                isOpen={Boolean(editingExpense)}
                onClose={() => setEditingExpense(null)}
                expense={editingExpense}
            />
        </div>
    );
}

export default PersonalPage;
