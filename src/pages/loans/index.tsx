import React, { useMemo, useState } from 'react';
import { useExpense } from '../../context';
import {
    useLoans,
    usePeople,
    useCreateLoanMutation,
    useUpdateLoanMutation,
    useAddLoanRepaymentMutation,
    useSettleLoanMutation,
    useDeleteLoanMutation,
} from '../../api';
import type { LoanDirection, LoanRecord } from '../../api/types';
import { AmountInputCard, AppIcon, Avatar, DualAmount, SlidingTabs, SplitsSkeleton } from '../../components';
import { triggerHaptic } from '../../utils/haptics';
import { useBodyScrollLock } from '../../utils/scrollLock';
import { useOfflineSync } from '../../utils/useOfflineSync';
import { formatAmountInCurrency, getCurrencyMeta } from '../../utils/currencyUtils';
import { formatCurrency } from '../../utils/formatters';

type LoanFilter = 'ACTIVE' | 'LENT' | 'BORROWED' | 'SETTLED';

function getTodayYMD(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function getDueBadge(dueDate?: string | null, status?: string): {
    label: string;
    tone: 'overdue' | 'soon' | 'normal';
} | null {
    if (!dueDate || status === 'SETTLED') return null;
    const today = getTodayYMD();
    if (dueDate < today) {
        const diffDays = Math.max(
            1,
            Math.round(
                (new Date(today).getTime() - new Date(dueDate).getTime()) / (1000 * 60 * 60 * 24)
            )
        );
        return {
            label: `${diffDays}d overdue (${dueDate})`,
            tone: 'overdue',
        };
    }
    if (dueDate === today) {
        return { label: 'Due today', tone: 'soon' };
    }
    return { label: `Due ${dueDate}`, tone: 'normal' };
}

export function LoansPage() {
    const { user, isAuthenticated, setActiveTab, showToast } = useExpense();
    const userNativeCurrency = user?.nativeCurrency || 'INR';
    const userNativeMeta = getCurrencyMeta(userNativeCurrency);
    const { isOnline } = useOfflineSync();
    const { data, isLoading, isFetching, refetch } = useLoans(user?.userId, isAuthenticated);
    const { data: roomPeople = [] } = usePeople();

    const createLoanMutation = useCreateLoanMutation();
    const updateLoanMutation = useUpdateLoanMutation();
    const addRepaymentMutation = useAddLoanRepaymentMutation();
    const settleLoanMutation = useSettleLoanMutation();
    const deleteLoanMutation = useDeleteLoanMutation();

    const [filter, setFilter] = useState<LoanFilter>('ACTIVE');
    const [selectedPerson, setSelectedPerson] = useState<string>('ALL');
    const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});

    // Create / Edit Loan Modal State
    const [showLoanFormModal, setShowLoanFormModal] = useState(false);
    const [editingLoan, setEditingLoan] = useState<LoanRecord | null>(null);
    const [formDirection, setFormDirection] = useState<LoanDirection>('LENT');
    const [formCounterparty, setFormCounterparty] = useState('');
    const [formAmount, setFormAmount] = useState('');
    const [formNote, setFormNote] = useState('');
    const [formDueDate, setFormDueDate] = useState('');
    const [formUpiId, setFormUpiId] = useState('');

    // Repayment Modal State
    const [repayingLoan, setRepayingLoan] = useState<LoanRecord | null>(null);
    const [repayAmount, setRepayAmount] = useState('');
    const [repayNote, setRepayNote] = useState('');

    // Confirm Settle / Delete Modals
    const [settlingLoanId, setSettlingLoanId] = useState<string | null>(null);
    const [deletingLoan, setDeletingLoan] = useState<LoanRecord | null>(null);
    useBodyScrollLock(Boolean(showLoanFormModal || repayingLoan || deletingLoan));

    const loans = useMemo(() => data?.loans || [], [data?.loans]);
    const summary = useMemo(
        () =>
            data?.summary || {
                totalLentOutstanding: 0,
                totalBorrowedOutstanding: 0,
                netStanding: 0,
                activeLentCount: 0,
                activeBorrowedCount: 0,
                overdueCount: 0,
                settledCount: 0,
                totalRecoveredAllTime: 0,
                byPerson: [],
            },
        [data?.summary]
    );

    const suggestedPeople = useMemo(() => {
        const set = new Set<string>();
        summary.byPerson.forEach((p) => {
            if (p.counterparty) set.add(p.counterparty);
        });
        loans.forEach((l) => {
            if (l.counterparty) set.add(l.counterparty);
        });
        roomPeople.forEach((p) => {
            if (p && p.toLowerCase() !== (user?.name || '').toLowerCase()) {
                set.add(p);
            }
        });
        return Array.from(set).slice(0, 10);
    }, [summary.byPerson, loans, roomPeople, user?.name]);

    const filteredLoans = useMemo(() => {
        return loans.filter((loan) => {
            if (
                selectedPerson !== 'ALL' &&
                loan.counterparty.toLowerCase() !== selectedPerson.toLowerCase()
            ) {
                return false;
            }
            if (filter === 'ACTIVE') return loan.status === 'ACTIVE';
            if (filter === 'LENT') return loan.direction === 'LENT' && loan.status === 'ACTIVE';
            if (filter === 'BORROWED')
                return loan.direction === 'BORROWED' && loan.status === 'ACTIVE';
            if (filter === 'SETTLED') return loan.status === 'SETTLED';
            return true;
        });
    }, [loans, selectedPerson, filter]);

    const openNewLoanModal = (defaultDirection: LoanDirection = 'LENT') => {
        triggerHaptic('light');
        setEditingLoan(null);
        setFormDirection(defaultDirection);
        setFormCounterparty(selectedPerson !== 'ALL' ? selectedPerson : '');
        setFormAmount('');
        setFormNote('');
        setFormDueDate('');
        setFormUpiId('');
        setShowLoanFormModal(true);
    };

    const openEditLoanModal = (loan: LoanRecord) => {
        triggerHaptic('light');
        setEditingLoan(loan);
        setFormDirection(loan.direction);
        setFormCounterparty(loan.counterparty);
        setFormAmount(String(loan.principalAmount));
        setFormNote(loan.note || '');
        setFormDueDate(loan.dueDate || '');
        setFormUpiId(loan.upiId || '');
        setShowLoanFormModal(true);
    };

    const handleSaveLoanForm = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isOnline) {
            showToast('Saving loan entries requires an internet connection', 'cloud_off');
            return;
        }
        const amt = parseFloat(formAmount);
        if (!formCounterparty.trim() || formCounterparty.trim().length < 2) {
            showToast('Enter the person name (at least 2 characters)', 'warning');
            return;
        }
        if (isNaN(amt) || amt <= 0) {
            showToast(`Enter a valid amount greater than ${formatCurrency(0, userNativeCurrency)}`, 'warning');
            return;
        }

        triggerHaptic('medium');
        try {
            if (editingLoan) {
                await updateLoanMutation.mutateAsync({
                    loanId: editingLoan.loanId,
                    direction: formDirection,
                    counterparty: formCounterparty.trim(),
                    amount: amt,
                    note: formNote.trim(),
                    dueDate: formDueDate.trim() || null,
                    upiId: formUpiId.trim() || null,
                });
                showToast('Loan record updated!', 'check_circle');
            } else {
                await createLoanMutation.mutateAsync({
                    direction: formDirection,
                    counterparty: formCounterparty.trim(),
                    amount: amt,
                    note: formNote.trim(),
                    dueDate: formDueDate.trim() || null,
                    upiId: formUpiId.trim() || null,
                });
                triggerHaptic('success');
                showToast(
                    formDirection === 'BORROWED'
                        ? `Recorded ${formatCurrency(amt, userNativeCurrency)} borrowed from ${formCounterparty.trim()}`
                        : `Recorded ${formatCurrency(amt, userNativeCurrency)} lent to ${formCounterparty.trim()}`,
                    'check_circle'
                );
            }
            setShowLoanFormModal(false);
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to save loan', 'error');
        }
    };

    const handleRecordRepayment = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!repayingLoan) return;
        if (!isOnline) {
            showToast('Recording repayments requires an internet connection', 'cloud_off');
            return;
        }
        const amt = parseFloat(repayAmount);
        if (isNaN(amt) || amt <= 0) {
            showToast('Enter a valid repayment amount', 'warning');
            return;
        }
        const repayCurrency = repayingLoan.nativeCurrency || repayingLoan.currency || userNativeCurrency;
        if (amt > repayingLoan.remainingAmount + 0.01) {
            showToast(
                `Cannot exceed remaining ${formatAmountInCurrency(repayingLoan.remainingAmount, repayCurrency)}`,
                'warning'
            );
            return;
        }

        triggerHaptic('medium');
        try {
            const updated = await addRepaymentMutation.mutateAsync({
                loanId: repayingLoan.loanId,
                amount: amt,
                note: repayNote.trim(),
            });
            triggerHaptic('success');
            showToast(
                updated.status === 'SETTLED'
                    ? `${updated.counterparty} settled in full!`
                    : `Recorded ${formatAmountInCurrency(amt, repayCurrency)} returned. Left: ${formatAmountInCurrency(updated.remainingAmount, repayCurrency)}`,
                'check_circle'
            );
            setRepayingLoan(null);
            setRepayAmount('');
            setRepayNote('');
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to record repayment', 'error');
        }
    };

    const handleQuickSettle = async (loan: LoanRecord) => {
        if (!isOnline) {
            showToast('Settling loans requires an internet connection', 'cloud_off');
            return;
        }
        setSettlingLoanId(loan.loanId);
        triggerHaptic('medium');
        const settleCurrency = loan.nativeCurrency || loan.currency || userNativeCurrency;
        try {
            await settleLoanMutation.mutateAsync(loan.loanId);
            triggerHaptic('success');
            showToast(
                `Marked ${formatAmountInCurrency(loan.remainingAmount, settleCurrency)} with ${loan.counterparty} as returned!`,
                'verified'
            );
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to settle loan', 'error');
        } finally {
            setSettlingLoanId(null);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deletingLoan) return;
        if (!isOnline) {
            showToast('Deleting loan entries requires an internet connection', 'cloud_off');
            return;
        }
        triggerHaptic('medium');
        try {
            await deleteLoanMutation.mutateAsync(deletingLoan.loanId);
            showToast('Loan entry deleted', 'delete');
            setDeletingLoan(null);
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to delete loan', 'error');
        }
    };

    const handleWhatsAppRemind = (loan: LoanRecord) => {
        triggerHaptic('light');
        const dateNote = loan.dateYMD ? ` from ${loan.dateYMD}` : '';
        const reasonNote = loan.note ? ` (${loan.note})` : '';
        const upiLine = user?.upiId ? `\n\nYou can UPI me at: ${user.upiId}` : '';
        const remindCurrency = loan.nativeCurrency || loan.currency || userNativeCurrency;
        const msg = `Hi ${loan.counterparty}, gentle reminder regarding ${formatAmountInCurrency(loan.remainingAmount, remindCurrency)} lent${dateNote}${reasonNote}.${upiLine}\n\nThanks!`;
        window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    };

    return (
        <div className="flex flex-col w-full pb-12 space-y-4">
            {/* Header */}
            <div data-tour="loans-header" className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2 min-w-0">
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setActiveTab('dashboard');
                        }}
                        className="w-9 h-9 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 flex items-center justify-center text-on-surface cursor-pointer shrink-0 transition-colors"
                        aria-label="Back to Overview"
                    >
                        <AppIcon name="arrow_back" className="text-[19px]" />
                    </button>
                    <div className="min-w-0">
                        <h1 className="text-xl font-bold text-on-surface tracking-tight font-headline truncate">
                            Lending &amp; IOUs
                        </h1>
                        <p className="text-[11px] text-on-surface-variant truncate">
                            Personal tracker across all your contacts
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    <button
                        type="button"
                        onClick={() => void refetch()}
                        disabled={isFetching}
                        className="w-9 h-9 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 flex items-center justify-center text-on-surface cursor-pointer disabled:opacity-50"
                        title="Refresh lending ledger"
                    >
                        <AppIcon
                            name="refresh"
                            className={`text-[18px] ${isFetching ? 'animate-spin text-primary' : ''}`}
                        />
                    </button>
                    <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => openNewLoanModal('LENT')}
                        className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center gap-1 shadow-2xs cursor-pointer active:scale-95 transition-[transform,colors] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <AppIcon name="add" className="text-[17px]" />
                        <span>Lend</span>
                    </button>
                </div>
            </div>

            {!isOnline && (
                <div className="p-2.5 rounded-2xl bg-surface-container border border-outline-variant/30 flex items-center gap-2 text-xs text-on-surface-variant">
                    <AppIcon name="cloud_off" className="text-[16px] text-error shrink-0" />
                    <span>Offline mode: viewing cached IOUs. Adding or settling requires internet.</span>
                </div>
            )}

            {/* Ledger Hero Summary Card */}
            <div data-tour="loans-hero" className="rounded-2xl p-5 bg-surface-card border border-border-subtle shadow-2xs">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <span className="text-xs font-medium text-on-surface-variant block">
                            Money lent out (to recover)
                        </span>
                        <div className="text-3xl font-semibold tracking-tight font-mono tabular-nums text-primary mt-1">
                            {formatCurrency(summary.totalLentOutstanding, userNativeCurrency)}
                        </div>
                        <p className="text-xs text-on-surface-variant mt-1">
                            {summary.activeLentCount}{' '}
                            {summary.activeLentCount === 1 ? 'active loan' : 'active loans'}
                            {summary.overdueCount > 0 ? ` · ${summary.overdueCount} overdue` : ''}
                        </p>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
                        <AppIcon name="handshake" className="text-[22px]" />
                    </div>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-4 pt-3.5 border-t border-border-subtle text-center">
                    <div className="bg-surface-container-low rounded-xl border border-border-subtle/70 py-2 px-2">
                        <span className="text-[11px] font-medium text-on-surface-variant block">
                            Borrowed
                        </span>
                        <span className="text-xs font-semibold font-mono tabular-nums text-on-surface mt-0.5 block">
                            {formatCurrency(summary.totalBorrowedOutstanding, userNativeCurrency)}
                        </span>
                    </div>
                    <div className="bg-surface-container-low rounded-xl border border-border-subtle/70 py-2 px-2">
                        <span className="text-[11px] font-medium text-on-surface-variant block">
                            Net standing
                        </span>
                        <span className="text-xs font-semibold font-mono tabular-nums text-primary mt-0.5 block">
                            {summary.netStanding >= 0 ? '+' : '-'}
                            {formatCurrency(Math.abs(summary.netStanding), userNativeCurrency)}
                        </span>
                    </div>
                    <div className="bg-surface-container-low rounded-xl border border-border-subtle/70 py-2 px-2">
                        <span className="text-[11px] font-medium text-on-surface-variant block">
                            Recovered
                        </span>
                        <span className="text-xs font-semibold font-mono tabular-nums text-on-surface mt-0.5 block">
                            {formatCurrency(summary.totalRecoveredAllTime, userNativeCurrency)}
                        </span>
                    </div>
                </div>
            </div>

            {/* Per-Person Rollup Strip */}
            {summary.byPerson.length > 0 && (
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-semibold text-on-surface-variant">
                            By person ({summary.byPerson.length})
                        </span>
                        {selectedPerson !== 'ALL' && (
                            <button
                                type="button"
                                onClick={() => setSelectedPerson('ALL')}
                                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                            >
                                Clear filter
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                        {summary.byPerson.map((person) => {
                            const isSelected =
                                selectedPerson.toLowerCase() === person.counterparty.toLowerCase();
                            return (
                                <button
                                    key={person.counterparty}
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('selection');
                                        setSelectedPerson(isSelected ? 'ALL' : person.counterparty);
                                    }}
                                    className={`px-3 py-2 rounded-2xl border flex items-center gap-2 shrink-0 cursor-pointer transition-colors ${
                                        isSelected
                                            ? 'bg-primary text-on-primary border-primary shadow-2xs'
                                            : 'bg-surface-container-lowest border-outline-variant/30 hover:border-primary/40 text-on-surface'
                                    }`}
                                >
                                    <Avatar name={person.counterparty} size="sm" />
                                    <div className="text-left">
                                        <span className="text-xs font-bold block leading-tight">
                                            {person.counterparty}
                                        </span>
                                        <span
                                            className={`text-[10px] font-mono font-bold block ${
                                                isSelected
                                                    ? 'text-on-primary/90'
                                                    : person.netOwedToYou >= 0
                                                      ? 'text-primary'
                                                      : 'text-error'
                                            }`}
                                        >
                                            {person.netOwedToYou >= 0 ? 'Owes ' : 'You owe '}
                                            {formatCurrency(Math.abs(person.netOwedToYou), userNativeCurrency)}
                                        </span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Filter Tabs */}
            <SlidingTabs
                ariaLabel="Filter loans and IOUs"
                size="sm"
                value={filter}
                onChange={(next) => setFilter(next)}
                options={[
                    { id: 'ACTIVE', label: 'Active' },
                    { id: 'LENT', label: 'Lent' },
                    { id: 'BORROWED', label: 'Borrowed' },
                    { id: 'SETTLED', label: 'Settled' },
                ]}
            />

            {/* Loans List */}
            {isLoading ? (
                <SplitsSkeleton />
            ) : filteredLoans.length === 0 ? (
                <div className="p-8 rounded-3xl bg-surface-container-lowest border border-dashed border-outline-variant/50 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                        <AppIcon name="handshake" className="text-[26px]" />
                    </div>
                    <div className="space-y-1">
                        <h3 className="text-sm font-bold text-on-surface font-headline">
                            {filter === 'SETTLED'
                                ? 'No settled loans yet'
                                : filter === 'BORROWED'
                                  ? 'No active borrowed entries'
                                  : 'No active IOUs recorded'}
                        </h3>
                        <p className="text-xs text-on-surface-variant max-w-xs mx-auto leading-relaxed">
                            Never lose track of money lent to friends or family. Log it in 5 seconds with optional return dates and reminders.
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => openNewLoanModal(filter === 'BORROWED' ? 'BORROWED' : 'LENT')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold shadow-xs cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                        <AppIcon name="add_circle" className="text-[17px]" />
                        <span>{filter === 'BORROWED' ? 'Record Borrowed' : 'Record Money Lent'}</span>
                    </button>
                </div>
            ) : (
                <div className="space-y-3">
                    {filteredLoans.map((loan) => {
                        const isLent = loan.direction === 'LENT';
                        const isSettled = loan.status === 'SETTLED';
                        const progressPct =
                            loan.principalAmount > 0
                                ? Math.min(
                                      100,
                                      Math.round((loan.repaidAmount / loan.principalAmount) * 100)
                                  )
                                : 0;
                        const dueBadge = getDueBadge(loan.dueDate, loan.status);
                        const hasRepayments = loan.repayments && loan.repayments.length > 0;
                        const isHistoryOpen = Boolean(expandedHistoryIds[loan.loanId]);

                        return (
                            <div
                                key={loan.loanId}
                                className={`bg-surface-container-lowest p-4 rounded-2xl border shadow-2xs space-y-3 transition-colors ${
                                    dueBadge?.tone === 'overdue' && !isSettled
                                        ? 'border-error/45'
                                        : 'border-outline-variant/30'
                                }`}
                            >
                                {/* Top Row */}
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-3 min-w-0 flex-1">
                                        <Avatar name={loan.counterparty} size="md" />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <h3 className="font-semibold text-sm text-on-surface truncate">
                                                    {loan.counterparty}
                                                </h3>
                                                <span
                                                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                                                        isSettled
                                                            ? 'bg-secondary/15 text-secondary'
                                                            : isLent
                                                              ? 'bg-primary/12 text-primary'
                                                              : 'bg-error/12 text-error'
                                                    }`}
                                                >
                                                    {isSettled
                                                        ? 'Settled'
                                                        : isLent
                                                          ? 'You lent'
                                                          : 'Borrowed'}
                                                </span>
                                            </div>
                                            {loan.note ? (
                                                <p className="text-xs text-on-surface-variant mt-0.5 line-clamp-2">
                                                    {loan.note}
                                                </p>
                                            ) : null}
                                            <div className="flex items-center gap-2 flex-wrap mt-1 text-[11px] text-on-surface-variant font-mono">
                                                <span>{loan.dateYMD}</span>
                                                {dueBadge && (
                                                    <span
                                                        className={`px-1.5 py-0.5 rounded-full font-medium ${
                                                            dueBadge.tone === 'overdue'
                                                                ? 'bg-error-container text-error'
                                                                : dueBadge.tone === 'soon'
                                                                  ? 'bg-tertiary-fixed text-tertiary'
                                                                  : 'bg-surface-container text-on-surface-variant'
                                                        }`}
                                                    >
                                                        {dueBadge.label}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="text-right shrink-0">
                                        <DualAmount
                                            nativeAmount={
                                                isSettled ? loan.principalAmount : loan.remainingAmount
                                            }
                                            originalAmount={
                                                loan.currency &&
                                                loan.nativeCurrency &&
                                                loan.currency !== loan.nativeCurrency &&
                                                loan.exchangeRate &&
                                                loan.exchangeRate > 0
                                                    ? isSettled
                                                        ? loan.originalPrincipalAmount
                                                        : Math.round(
                                                              (loan.remainingAmount / loan.exchangeRate) *
                                                                  100
                                                          ) / 100
                                                    : undefined
                                            }
                                            currency={loan.currency}
                                            nativeCurrency={loan.nativeCurrency}
                                            primaryClassName={`text-lg font-semibold font-mono tabular-nums leading-tight ${
                                                isSettled
                                                    ? 'text-secondary line-through opacity-70'
                                                    : isLent
                                                      ? 'text-primary'
                                                      : 'text-error'
                                            }`}
                                            secondaryClassName="text-[11px] font-mono text-on-surface-variant"
                                        />
                                        {loan.repaidAmount > 0 && !isSettled && (
                                            <span className="text-[11px] text-on-surface-variant font-mono block">
                                                of {formatAmountInCurrency(loan.principalAmount, loan.nativeCurrency || userNativeCurrency)}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Partial Repayment Progress Bar */}
                                {loan.repaidAmount > 0 && !isSettled && (
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between text-[11px] font-mono text-on-surface-variant">
                                            <span>
                                                {formatAmountInCurrency(loan.repaidAmount, loan.nativeCurrency || userNativeCurrency)} returned
                                            </span>
                                            <span className="font-semibold text-primary">{progressPct}%</span>
                                        </div>
                                        <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                                            <div
                                                className="h-full bg-primary rounded-full transition-[width] duration-200 ease-out"
                                                style={{ width: `${progressPct}%` }}
                                            />
                                        </div>
                                    </div>
                                )}

                                {/* Expandable Repayment History */}
                                {hasRepayments && (
                                    <div className="pt-1">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setExpandedHistoryIds((prev) => ({
                                                    ...prev,
                                                    [loan.loanId]: !isHistoryOpen,
                                                }))
                                            }
                                            className="text-[11px] font-semibold text-on-surface-variant hover:text-primary flex items-center gap-1 cursor-pointer"
                                        >
                                            <AppIcon
                                                name={isHistoryOpen ? 'expand_less' : 'expand_more'}
                                                className="text-[15px]"
                                            />
                                            <span>
                                                {loan.repayments.length}{' '}
                                                {loan.repayments.length === 1
                                                    ? 'repayment recorded'
                                                    : 'repayments recorded'}
                                            </span>
                                        </button>
                                        {isHistoryOpen && (
                                            <div className="mt-2 space-y-1.5 pl-2.5 border-l-2 border-primary/25">
                                                {loan.repayments.map((rep) => (
                                                    <div
                                                        key={rep.repaymentId}
                                                        className="flex items-center justify-between text-[11px] text-on-surface-variant"
                                                    >
                                                        <span className="truncate pr-2">
                                                            {rep.note || 'Repayment'} •{' '}
                                                            <span className="font-mono">
                                                                {rep.timestamp?.slice(0, 10)}
                                                            </span>
                                                        </span>
                                                        <span className="font-mono font-bold text-primary shrink-0">
                                                            +{formatAmountInCurrency(rep.amount, loan.nativeCurrency || userNativeCurrency)}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Action Row */}
                                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-outline-variant/20 flex-wrap">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        {!isSettled && (
                                            <>
                                                <button
                                                    type="button"
                                                    disabled={!isOnline}
                                                    onClick={() => {
                                                        triggerHaptic('light');
                                                        setRepayingLoan(loan);
                                                        setRepayAmount('');
                                                        setRepayNote('');
                                                    }}
                                                    className="h-8 px-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-[11px] font-bold border border-outline-variant/30 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                                >
                                                    <AppIcon name="payments" className="text-[14px] text-primary" />
                                                    <span>+ Repay</span>
                                                </button>

                                                <button
                                                    type="button"
                                                    disabled={!isOnline || settlingLoanId === loan.loanId}
                                                    onClick={() => void handleQuickSettle(loan)}
                                                    className="h-8 px-2.5 rounded-xl bg-primary/10 hover:bg-primary/15 text-primary text-[11px] font-bold border border-primary/20 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                                >
                                                    <AppIcon name="check_circle" className="text-[14px]" />
                                                    <span>
                                                        {settlingLoanId === loan.loanId
                                                            ? 'Settling...'
                                                            : 'Returned'}
                                                    </span>
                                                </button>

                                                {isLent && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleWhatsAppRemind(loan)}
                                                        className="h-8 px-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-[11px] font-semibold border border-outline-variant/30 flex items-center gap-1 cursor-pointer"
                                                        title="Send friendly WhatsApp reminder"
                                                    >
                                                        <AppIcon name="chat" className="text-[14px] text-[#25D366]" />
                                                        <span>Remind</span>
                                                    </button>
                                                )}
                                            </>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-1 ml-auto">
                                        <button
                                            type="button"
                                            disabled={!isOnline}
                                            onClick={() => openEditLoanModal(loan)}
                                            className="w-8 h-8 rounded-xl hover:bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-primary cursor-pointer disabled:opacity-40"
                                            title="Edit loan"
                                            aria-label="Edit loan"
                                        >
                                            <AppIcon name="edit" className="text-[15px]" />
                                        </button>
                                        <button
                                            type="button"
                                            disabled={!isOnline}
                                            onClick={() => {
                                                triggerHaptic('light');
                                                setDeletingLoan(loan);
                                            }}
                                            className="w-8 h-8 rounded-xl hover:bg-error/10 flex items-center justify-center text-on-surface-variant hover:text-error cursor-pointer disabled:opacity-40"
                                            title="Delete loan"
                                            aria-label="Delete loan"
                                        >
                                            <AppIcon name="delete" className="text-[15px]" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Create / Edit Loan Modal */}
            {showLoanFormModal && (
                <div
                    className="fixed inset-0 z-60 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs"
                    onClick={() => setShowLoanFormModal(false)}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-md bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl border border-outline-variant/30 max-h-[92vh] overflow-y-auto overscroll-contain p-5 shadow-2xl space-y-4 animate-card-enter pb-safe"
                    >
                        <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20">
                            <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                                    <AppIcon name="handshake" className="text-[18px]" />
                                </div>
                                <h3 className="font-bold text-base text-on-surface font-headline">
                                    {editingLoan ? 'Edit Loan Record' : 'Record Money Lent / Borrowed'}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowLoanFormModal(false)}
                                className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
                            >
                                <AppIcon name="close" className="text-[18px]" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveLoanForm} className="space-y-3.5">
                            {/* Direction Toggle */}
                            <SlidingTabs
                                ariaLabel="Loan direction"
                                size="md"
                                haptic="light"
                                value={formDirection}
                                onChange={(next) => setFormDirection(next)}
                                options={[
                                    { id: 'LENT', label: 'I Lent Money', icon: 'arrow_upward', tone: 'primary' },
                                    { id: 'BORROWED', label: 'I Borrowed', icon: 'arrow_downward', tone: 'negative' },
                                ]}
                            />

                            {/* Amount */}
                            <AmountInputCard
                                label={`Amount (${userNativeMeta.symbol}) *`}
                                currencyCode={userNativeCurrency}
                                value={formAmount}
                                onChangeValue={setFormAmount}
                                placeholder="2500"
                                compact
                                increments={[]}
                            />

                            {/* Person Name + Suggestions */}
                            <div>
                                <label className="text-xs font-medium text-on-surface-variant block mb-1">
                                    {formDirection === 'LENT' ? 'Lent to (name) *' : 'Borrowed from (name) *'}
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={formCounterparty}
                                    onChange={(e) => setFormCounterparty(e.target.value)}
                                    placeholder="e.g. Rohan Sharma"
                                    className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm text-on-surface focus:outline-none focus:border-primary"
                                />
                                {suggestedPeople.length > 0 && (
                                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar mt-2">
                                        {suggestedPeople.map((name) => (
                                            <button
                                                key={name}
                                                type="button"
                                                onClick={() => setFormCounterparty(name)}
                                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 cursor-pointer transition-colors ${
                                                    formCounterparty.toLowerCase() === name.toLowerCase()
                                                        ? 'bg-primary text-on-primary border-primary'
                                                        : 'bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-on-surface'
                                                }`}
                                            >
                                                {name}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Reason / Note */}
                            <div>
                                <label className="text-xs font-medium text-on-surface-variant block mb-1">
                                    Reason / note
                                </label>
                                <input
                                    type="text"
                                    value={formNote}
                                    onChange={(e) => setFormNote(e.target.value)}
                                    placeholder="e.g. Emergency cab, concert tickets..."
                                    className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none focus:border-primary"
                                />
                            </div>

                            {/* Due Date & Optional UPI */}
                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="text-xs font-medium text-on-surface-variant block mb-1">
                                        Return by (optional)
                                    </label>
                                    <input
                                        type="date"
                                        value={formDueDate}
                                        onChange={(e) => setFormDueDate(e.target.value)}
                                        className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none focus:border-primary"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-medium text-on-surface-variant block mb-1">
                                        Their UPI (optional)
                                    </label>
                                    <input
                                        type="text"
                                        value={formUpiId}
                                        onChange={(e) => setFormUpiId(e.target.value)}
                                        placeholder="name@bank"
                                        className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={
                                    createLoanMutation.isPending || updateLoanMutation.isPending
                                }
                                className="w-full h-11 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
                            >
                                {createLoanMutation.isPending || updateLoanMutation.isPending
                                    ? 'Saving...'
                                    : editingLoan
                                      ? 'Update Record'
                                      : formDirection === 'BORROWED'
                                        ? 'Save Borrowed Record'
                                        : 'Save Money Lent'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Partial Repayment Modal */}
            {repayingLoan && (
                <div
                    className="fixed inset-0 z-60 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs"
                    onClick={() => setRepayingLoan(null)}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-sm bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl border border-outline-variant/30 p-5 shadow-2xl space-y-4 animate-card-enter pb-safe"
                    >
                        <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20">
                            <div>
                                <h3 className="font-bold text-base text-on-surface font-headline">
                                    Record Repayment
                                </h3>
                                <p className="text-xs text-on-surface-variant">
                                    {repayingLoan.counterparty} • Balance:{' '}
                                    {formatAmountInCurrency(
                                        repayingLoan.remainingAmount,
                                        repayingLoan.nativeCurrency || userNativeCurrency
                                    )}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setRepayingLoan(null)}
                                className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
                            >
                                <AppIcon name="close" className="text-[18px]" />
                            </button>
                        </div>

                        <form onSubmit={handleRecordRepayment} className="space-y-3">
                            <div>
                                <AmountInputCard
                                    label={`Amount Returned (${getCurrencyMeta(repayingLoan.nativeCurrency || userNativeCurrency).symbol})`}
                                    currencyCode={repayingLoan.nativeCurrency || userNativeCurrency}
                                    value={repayAmount}
                                    onChangeValue={setRepayAmount}
                                    placeholder={`Up to ${formatAmountInCurrency(repayingLoan.remainingAmount, repayingLoan.nativeCurrency || userNativeCurrency)}`}
                                    compact
                                    increments={[]}
                                />
                                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                                    {[
                                        {
                                            label: '25%',
                                            val: Math.max(
                                                1,
                                                Math.round(repayingLoan.remainingAmount * 0.25)
                                            ),
                                        },
                                        {
                                            label: '50%',
                                            val: Math.max(
                                                1,
                                                Math.round(repayingLoan.remainingAmount * 0.5)
                                            ),
                                        },
                                        {
                                            label: 'Full Balance',
                                            val: repayingLoan.remainingAmount,
                                        },
                                    ].map((chip) => (
                                        <button
                                            key={chip.label}
                                            type="button"
                                            onClick={() => setRepayAmount(String(chip.val))}
                                            className="px-2.5 py-1 rounded-full bg-surface-container hover:bg-primary/10 text-[11px] font-semibold text-on-surface-variant hover:text-primary border border-outline-variant/30 cursor-pointer"
                                        >
                                            {chip.label} ({formatAmountInCurrency(chip.val, repayingLoan.nativeCurrency || userNativeCurrency)})
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-medium text-on-surface-variant block mb-1">
                                    Note (optional)
                                </label>
                                <input
                                    type="text"
                                    value={repayNote}
                                    onChange={(e) => setRepayNote(e.target.value)}
                                    placeholder="e.g. GPay / Cash"
                                    className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none focus:border-primary"
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={addRepaymentMutation.isPending}
                                className="w-full h-11 rounded-xl bg-primary text-on-primary text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
                            >
                                {addRepaymentMutation.isPending ? 'Recording...' : 'Save Repayment'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {deletingLoan && (
                <div
                    className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
                    onClick={() => setDeletingLoan(null)}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-sm bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-5 shadow-2xl space-y-4"
                    >
                        <div className="space-y-1">
                            <h3 className="font-bold text-base text-on-surface font-headline">
                                Delete Loan Entry?
                            </h3>
                            <p className="text-xs text-on-surface-variant leading-relaxed">
                                Remove the{' '}
                                {formatAmountInCurrency(
                                    deletingLoan.principalAmount,
                                    deletingLoan.nativeCurrency || userNativeCurrency
                                )}{' '}
                                {deletingLoan.direction === 'LENT' ? 'lent to' : 'borrowed from'}{' '}
                                <strong>{deletingLoan.counterparty}</strong>?
                            </p>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setDeletingLoan(null)}
                                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={deleteLoanMutation.isPending}
                                onClick={() => void handleConfirmDelete()}
                                className="px-4 py-2 rounded-xl bg-error text-on-error text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                                {deleteLoanMutation.isPending ? 'Deleting...' : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default LoansPage;
