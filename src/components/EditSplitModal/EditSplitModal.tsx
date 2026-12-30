import React, { useMemo, useState } from 'react';
import type { Split } from '../../api/types';
import { useCategories, usePeople, usePeopleDetails, useUpdateSplitMutation, useAddContributionMutation, useSplits } from '../../api';
import { useExpense } from '../../context';
import { triggerHaptic } from '../../utils/haptics';
import { useBodyScrollLock } from '../../utils/scrollLock';
import { toDateTimeLocalInput, fromDateTimeLocalInput } from '../../utils/formatters';
import { DEFAULT_CATEGORIES } from '../../config';
import { AmountInputCard } from '../AmountInput/AmountInputCard';
import { AppIcon } from '../Icon/AppIcon';
import { Avatar } from '../Avatar';
import { SlidingTabs } from '../Tabs/SlidingTabs';
import { CompactDateTimePicker } from '../DateTimePicker/CompactDateTimePicker';
import { formatAmountInCurrency, getCurrencyMeta, normalizeCurrency } from '../../utils/currencyUtils';

export interface EditSplitModalProps {
    isOpen: boolean;
    onClose: () => void;
    split: Split | null;
}

interface EditSplitContentProps {
    split: Split;
    onClose: () => void;
}

const LockedFieldBadge: React.FC = () => (
    <span className="px-2 py-0.5 rounded-full bg-status-pending-bg text-status-pending-text text-[10px] font-mono font-semibold flex items-center gap-1">
        <AppIcon name="lock" className="text-[11px]" />
        <span>Locked</span>
    </span>
);

function inferInitialSplitDistribution(split: Split): {
    initialMode: 'EQUAL' | 'SHARES';
    initialShares: Record<string, number>;
} {
    const splitParticipants = split.participants || [];
    if (splitParticipants.length === 0) {
        return { initialMode: 'EQUAL', initialShares: {} };
    }

    const shareByPersonLower = new Map<string, number>();

    if (split.customShares && split.customShares.length > 0) {
        for (const cs of split.customShares) {
            shareByPersonLower.set(cs.person.trim().toLowerCase(), Number(cs.share) || 0);
        }
    } else if (
        split.settlements &&
        split.settlements.length > 0 &&
        (split.contributions?.length || 0) === 0
    ) {
        let debtorSum = 0;
        for (const st of split.settlements) {
            const amt = Number(st.amount) || 0;
            const fromLower = st.from.trim().toLowerCase();
            shareByPersonLower.set(fromLower, (shareByPersonLower.get(fromLower) || 0) + amt);
            debtorSum += amt;
        }
        const payerShare = Math.max(0, Math.round((split.totalAmount - debtorSum) * 100) / 100);
        shareByPersonLower.set(split.paidBy.trim().toLowerCase(), payerShare);
    }

    const equalShare = split.totalAmount / splitParticipants.length;
    const isCustom =
        split.splitMode === 'CUSTOM' ||
        (shareByPersonLower.size > 0 &&
            splitParticipants.some((p) => {
                const amt = shareByPersonLower.get(p.trim().toLowerCase());
                return amt !== undefined && Math.abs(amt - equalShare) > 0.05;
            }));

    if (!isCustom) {
        return { initialMode: 'EQUAL', initialShares: {} };
    }

    const positiveAmounts = splitParticipants
        .map((p) => shareByPersonLower.get(p.trim().toLowerCase()) || 0)
        .filter((v) => v > 0);
    const minPositive = positiveAmounts.length > 0 ? Math.min(...positiveAmounts) : 0;

    const initialShares: Record<string, number> = {};
    for (const p of splitParticipants) {
        const amt = shareByPersonLower.get(p.trim().toLowerCase()) ?? equalShare;
        if (amt <= 0 || minPositive <= 0) {
            initialShares[p] = 1;
        } else {
            initialShares[p] = Math.max(1, Math.min(10, Math.round(amt / minPositive)));
        }
    }

    return { initialMode: 'SHARES', initialShares };
}

const EditSplitContent: React.FC<EditSplitContentProps> = ({ split, onClose }) => {
    const { activePerson, showToast } = useExpense();
    const { data: rawCategories = [] } = useCategories();
    const categories = rawCategories.length > 0 ? rawCategories : DEFAULT_CATEGORIES;
    const { data: people = [] } = usePeople();
    const { data: peopleDetails = [] } = usePeopleDetails();
    const { data: splits = [] } = useSplits();
    const liveSplit = splits.find((s) => s.splitId === split.splitId) || split;

    const updateMutation = useUpdateSplitMutation();
    const contributeMutation = useAddContributionMutation();

    const splitNativeCurrency = normalizeCurrency(split.nativeCurrency, 'INR');
    const splitCurrency = normalizeCurrency(split.currency, splitNativeCurrency);
    const isForeignEditSplit = splitCurrency !== splitNativeCurrency;
    const editExchangeRate =
        split.exchangeRate && split.exchangeRate > 0 ? split.exchangeRate : 1;

    const [amount, setAmount] = useState(() =>
        isForeignEditSplit && split.originalTotalAmount
            ? String(split.originalTotalAmount)
            : String(split.totalAmount)
    );
    const [description, setDescription] = useState(split.description);
    const [category, setCategory] = useState(split.category);
    const [paidBy, setPaidBy] = useState(split.paidBy);
    const [dateTime, setDateTime] = useState(() => toDateTimeLocalInput(split.timestamp));
    const [participants, setParticipants] = useState<string[]>(split.participants || []);
    const [{ initialMode, initialShares }] = useState(() => inferInitialSplitDistribution(split));
    const [distributionMode, setDistributionMode] = useState<'EQUAL' | 'SHARES'>(initialMode);
    const [shares, setShares] = useState<Record<string, number>>(initialShares);
    const [isSaving, setIsSaving] = useState(false);

    // Contribution form state
    const [isAddingContrib, setIsAddingContrib] = useState(false);
    const [contribPerson, setContribPerson] = useState<string>(() => {
        const nonPayer = (split.participants || []).find((p) => p.toLowerCase() !== split.paidBy.toLowerCase());
        return nonPayer || split.participants?.[0] || '';
    });
    const [contribAmount, setContribAmount] = useState('');
    const [isSavingContrib, setIsSavingContrib] = useState(false);

    const currentContributions = liveSplit.contributions || [];
    const totalContributed = currentContributions.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

    const settledCount = (split.settlements || []).filter((s) => s.status === 'SETTLED').length;
    const hasSettled = settledCount > 0;

    const effectiveContribPerson = participants.includes(contribPerson)
        ? contribPerson
        : (participants[0] || '');

    const handleAddContribution = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const amtNum = parseFloat(contribAmount);
        if (!amtNum || amtNum <= 0) {
            triggerHaptic('warning');
            showToast('Please enter a valid contribution amount', 'warning');
            return;
        }

        if (!effectiveContribPerson) {
            triggerHaptic('warning');
            showToast('Please select a contributing person', 'warning');
            return;
        }

        const totalBill = split.totalAmount;
        if (totalContributed + amtNum > totalBill) {
            triggerHaptic('warning');
            showToast(
                `Total contributions (${formatAmountInCurrency(totalContributed + amtNum, splitNativeCurrency)}) cannot exceed total bill amount (${formatAmountInCurrency(totalBill, splitNativeCurrency)})`,
                'warning'
            );
            return;
        }

        setIsSavingContrib(true);
        try {
            await contributeMutation.mutateAsync({
                splitId: split.splitId,
                person: effectiveContribPerson,
                amount: amtNum,
            });
            triggerHaptic('success');
            showToast(
                `Added contribution of ${formatAmountInCurrency(amtNum, splitNativeCurrency)} by ${effectiveContribPerson}!`,
                'payments'
            );
            setContribAmount('');
            setIsAddingContrib(false);
        } catch (err: unknown) {
            triggerHaptic('warning');
            showToast(`Failed to add contribution: ${String(err)}`, 'error');
        } finally {
            setIsSavingContrib(false);
        }
    };

    const toggleParticipant = (person: string) => {
        if (hasSettled) return;
        triggerHaptic('light');
        if (participants.includes(person)) {
            if (participants.length > 1) {
                setParticipants(participants.filter((p) => p !== person));
            } else {
                showToast('At least 1 participant is required', 'warning');
            }
        } else {
            setParticipants([...participants, person]);
        }
    };


    const getPersonWeight = (person: string): number => {
        if (shares[person] !== undefined) return shares[person];
        return participants.includes(person) ? 1 : 0;
    };

    const adjustShare = (person: string, delta: number) => {
        if (hasSettled) return;
        triggerHaptic('light');
        setShares((prev) => {
            const current =
                prev[person] !== undefined
                    ? prev[person]
                    : participants.includes(person)
                      ? 1
                      : 0;
            const next = Math.max(0, Math.min(10, current + delta));
            return { ...prev, [person]: next };
        });
    };

    const editLoggedAmountNum = parseFloat(amount) || 0;
    const editAmountNum = isForeignEditSplit
        ? Math.round(editLoggedAmountNum * editExchangeRate * 100) / 100
        : editLoggedAmountNum;
    const allPeopleList = useMemo(() => {
        const merged = [...people];
        for (const p of participants) {
            if (!merged.includes(p)) merged.push(p);
        }
        return merged;
    }, [people, participants]);

    const totalShares = useMemo(
        () =>
            allPeopleList.reduce(
                (sum, p) =>
                    sum +
                    (shares[p] !== undefined
                        ? shares[p]
                        : participants.includes(p)
                          ? 1
                          : 0),
                0
            ),
        [allPeopleList, participants, shares]
    );

    const computedShares: Record<string, number> = useMemo(() => {
        const res: Record<string, number> = {};
        if (totalShares > 0 && editAmountNum > 0) {
            let distributedSum = 0;
            const participating = allPeopleList.filter(
                (p) =>
                    (shares[p] !== undefined
                        ? shares[p]
                        : participants.includes(p)
                          ? 1
                          : 0) > 0
            );
            participating.forEach((p, idx) => {
                const weight =
                    shares[p] !== undefined
                        ? shares[p]
                        : participants.includes(p)
                          ? 1
                          : 0;
                if (idx === participating.length - 1) {
                    res[p] = Math.max(0, Math.round((editAmountNum - distributedSum) * 100) / 100);
                } else {
                    const shareAmt = Math.round(((weight / totalShares) * editAmountNum) * 100) / 100;
                    res[p] = shareAmt;
                    distributedSum += shareAmt;
                }
            });
        }
        return res;
    }, [allPeopleList, editAmountNum, participants, shares, totalShares]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const amtNum = parseFloat(amount);
        if (!amtNum || amtNum <= 0) {
            triggerHaptic('warning');
            showToast('Please enter a valid amount', 'warning');
            return;
        }

        if (!description.trim()) {
            triggerHaptic('warning');
            showToast('Please enter a description', 'warning');
            return;
        }

        const isSharesMode = distributionMode === 'SHARES';
        const effectiveParticipants = isSharesMode
            ? allPeopleList.filter(
                  (p) =>
                      (shares[p] !== undefined
                          ? shares[p]
                          : participants.includes(p)
                            ? 1
                            : 0) > 0
              )
            : participants;

        if (effectiveParticipants.length === 0) {
            triggerHaptic('warning');
            showToast(
                isSharesMode
                    ? 'Please set at least 1 participant with a share > 0'
                    : 'Please select at least 1 participant',
                'warning'
            );
            return;
        }

        const resolvedPaidBy = paidBy.trim() || split.paidBy;
        const matchedPayer = peopleDetails.find(
            (p) => p.name.trim().toLowerCase() === resolvedPaidBy.toLowerCase()
        );
        const resolvedTimestamp = fromDateTimeLocalInput(dateTime);
        const rawEditCustomShares = isSharesMode
            ? effectiveParticipants.map((p) => ({
                  person: p,
                  share: computedShares[p] || 0,
              }))
            : [];

        const customSharesPayload =
            isSharesMode && isForeignEditSplit && rawEditCustomShares.length > 0
                ? (() => {
                      let convertedSum = 0;
                      return rawEditCustomShares.map((cs, idx) => {
                          if (idx === rawEditCustomShares.length - 1) {
                              return {
                                  ...cs,
                                  share: Math.max(
                                      0.01,
                                      Math.round((editAmountNum - convertedSum) * 100) / 100
                                  ),
                              };
                          }
                          const conv = Math.round(cs.share * editExchangeRate * 100) / 100;
                          convertedSum += conv;
                          return { ...cs, share: conv };
                      });
                  })()
                : rawEditCustomShares;

        setIsSaving(true);
        try {
            await updateMutation.mutateAsync({
                splitId: split.splitId,
                amount: editAmountNum,
                ...(isForeignEditSplit
                    ? {
                          originalAmount: editLoggedAmountNum,
                          currency: splitCurrency,
                          nativeCurrency: splitNativeCurrency,
                          exchangeRate: editExchangeRate,
                      }
                    : {}),
                description: description.trim(),
                category: category || split.category,
                paidBy: resolvedPaidBy,
                paidByUserId:
                    matchedPayer?.userId ??
                    (resolvedPaidBy.toLowerCase() === (split.paidBy || '').trim().toLowerCase()
                        ? split.paidByUserId
                        : null),
                timestamp: resolvedTimestamp,
                participants: effectiveParticipants,
                splitMode: isSharesMode ? 'CUSTOM' : 'EQUAL',
                customShares: customSharesPayload,
                requestedBy: activePerson,
            });
            triggerHaptic('success');
            showToast('Split updated successfully!', 'check_circle');
            onClose();
        } catch (err: unknown) {
            triggerHaptic('warning');
            showToast(`Failed to update split: ${String(err)}`, 'error');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            data-no-pull-refresh="true"
            className="fixed inset-0 z-60 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200"
            onClick={onClose}
        >
            <div
                className="w-full max-w-md bg-surface-card rounded-t-3xl sm:rounded-2xl border border-border-subtle shadow-[0_-4px_16px_rgba(15,23,42,0.12)] overflow-hidden max-h-[92vh] flex flex-col animate-in slide-in-from-bottom duration-200"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Drag Handle (Mobile) */}
                <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0 bg-surface-card">
                    <div className="w-10 h-1 rounded-full bg-border-strong" />
                </div>

                {/* Header */}
                <div className="px-4 py-3.5 border-b border-border-subtle bg-surface-card flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 border border-primary/15">
                            <AppIcon name="edit" className="text-[19px]" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="font-headline font-semibold text-[20px] leading-[28px] text-on-surface truncate">
                                Edit Split
                            </h3>
                            <p className="text-xs text-on-surface-variant truncate">
                                Paid by <span className="font-semibold text-on-surface">{paidBy}</span> &middot; Created by {split.createdBy || split.paidBy}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close edit split modal"
                        className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-card-subtle transition-colors cursor-pointer shrink-0"
                    >
                        <AppIcon name="close" className="text-[19px]" />
                    </button>
                </div>

                {/* Scrollable Form Body */}
                <form
                    id="edit-split-form"
                    onSubmit={handleSubmit}
                    className="p-4 overflow-y-auto overscroll-contain flex-1 min-h-0 space-y-4 bg-surface-canvas"
                >
                    {/* Guard Alert if partial dues are settled */}
                    {hasSettled && (
                        <div className="p-3.5 rounded-xl bg-status-pending-bg border border-tertiary/30 flex items-start gap-2.5 text-xs text-status-pending-text shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                            <AppIcon name="lock" className="text-tertiary text-[18px] shrink-0 mt-0.5" />
                            <div className="space-y-0.5">
                                <span className="font-bold block">Amount, Payer &amp; Participants Locked</span>
                                <p className="text-[11px] opacity-90 leading-relaxed">
                                    {settledCount} member(s) have already settled their dues. To protect accounting integrity, you can only edit description, category, and payment date/time.
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Amount Input */}
                    <AmountInputCard
                        label="Total Bill Amount"
                        currencyCode={splitCurrency}
                        value={amount}
                        onChangeValue={setAmount}
                        disabled={hasSettled}
                        rightBadge={hasSettled ? <LockedFieldBadge /> : undefined}
                        footerNote={
                            isForeignEditSplit && editLoggedAmountNum > 0 ? (
                                <div className="pt-1 flex items-center justify-between text-[11px] text-on-surface-variant font-mono">
                                    <span>
                                        1 {splitCurrency} = {formatAmountInCurrency(editExchangeRate, splitNativeCurrency)}
                                    </span>
                                    <span className="font-bold text-secondary">
                                        ≈ {formatAmountInCurrency(editAmountNum, splitNativeCurrency)}
                                    </span>
                                </div>
                            ) : undefined
                        }
                    />

                    {/* Description & Date/Time Card */}
                    <div className="bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-3.5">
                        <div className="space-y-1.5">
                            <label className="text-xs font-medium text-on-surface-variant block">
                                Description
                            </label>
                            <input
                                type="text"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="e.g. Dinner at Johnson's Cafe"
                                className="w-full h-11 px-3.5 rounded-lg bg-surface-canvas border border-border-strong text-sm text-on-surface focus:outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                                required
                            />
                        </div>

                        <CompactDateTimePicker
                            value={dateTime}
                            onChange={setDateTime}
                        />
                    </div>

                    {/* Paid Upfront By Card (Section 6.1 Active Context Pill Style) */}
                    <div className="bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2.5">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-medium text-on-surface-variant block">
                                Paid upfront by
                            </label>
                            {hasSettled && <LockedFieldBadge />}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                            {(people.length > 0 ? people : Array.from(new Set([split.paidBy, ...participants]))).map(
                                (person) => {
                                    const isSelected = paidBy.trim().toLowerCase() === person.trim().toLowerCase();
                                    return (
                                        <button
                                            key={person}
                                            type="button"
                                            disabled={hasSettled}
                                            onClick={() => {
                                                triggerHaptic('light');
                                                setPaidBy(person);
                                            }}
                                            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                                                hasSettled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer active:scale-97'
                                            } ${
                                                isSelected
                                                    ? 'bg-primary text-on-primary border-primary ring-2 ring-primary/20 shadow-xs'
                                                    : 'bg-surface-card-subtle text-on-surface-variant border-border-subtle hover:border-border-strong'
                                            }`}
                                        >
                                            {person === activePerson ? `${person} (You)` : person}
                                        </button>
                                    );
                                }
                            )}
                        </div>
                    </div>

                    {/* Category Selector Card */}
                    <div className="bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2.5">
                        <label className="text-xs font-medium text-on-surface-variant block">
                            Category
                        </label>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {categories.map((cat) => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setCategory(cat);
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer active:scale-97 ${
                                        category.toLowerCase() === cat.toLowerCase()
                                            ? 'bg-secondary text-on-secondary border-secondary shadow-xs'
                                            : 'bg-surface-card-subtle text-on-surface-variant border-border-subtle hover:border-border-strong'
                                    }`}
                                >
                                    {cat}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Participants / Shares Card */}
                    <div className="bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2.5">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-medium text-on-surface-variant block">
                                {distributionMode === 'SHARES'
                                    ? `Shares / weights (${totalShares} shares)`
                                    : `Participants (${participants.length} people)`}
                            </label>
                            {hasSettled && <LockedFieldBadge />}
                        </div>

                        <SlidingTabs
                            ariaLabel="Edit split distribution mode"
                            size="sm"
                            haptic="light"
                            value={distributionMode}
                            onChange={(next) => {
                                if (hasSettled) return;
                                setDistributionMode(next);
                            }}
                            options={[
                                { id: 'EQUAL', label: 'Equal Split', icon: 'equal', tone: 'neutral' },
                                { id: 'SHARES', label: 'Shares / Weights', icon: 'pie_chart', tone: 'primary' },
                            ]}
                        />

                        {distributionMode === 'EQUAL' ? (
                            <div className="grid grid-cols-2 gap-2">
                                {allPeopleList.map((person) => {
                                    const isChecked = participants.includes(person);
                                    return (
                                        <button
                                            key={person}
                                            type="button"
                                            disabled={hasSettled}
                                            onClick={() => toggleParticipant(person)}
                                            className={`p-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors border ${
                                                hasSettled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer active:scale-[0.98]'
                                            } ${
                                                isChecked
                                                    ? 'bg-status-settled-bg/60 border-primary/40 text-on-surface'
                                                    : 'bg-surface-card-subtle border-border-subtle text-on-surface-variant hover:border-border-strong'
                                            }`}
                                        >
                                            <span className="truncate">{person}</span>
                                            {isChecked && (
                                                <AppIcon name="check" className="text-primary text-[17px] shrink-0" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {editLoggedAmountNum > 0 && totalShares > 0 && (
                                    <div className="px-3 py-2 rounded-xl bg-secondary-fixed/20 border border-secondary/20 flex items-center justify-between text-xs text-on-secondary-fixed font-medium">
                                        <span>Total: {totalShares} shares</span>
                                        <span className="font-mono font-bold">
                                            {formatAmountInCurrency(editLoggedAmountNum / totalShares, splitCurrency)} / share
                                        </span>
                                    </div>
                                )}

                                {allPeopleList.map((person) => {
                                    const weight = getPersonWeight(person);
                                    const isExcluded = weight === 0;
                                    const amountForPerson =
                                        totalShares > 0 && editLoggedAmountNum > 0
                                            ? Math.round(((weight / totalShares) * editLoggedAmountNum) * 100) / 100
                                            : 0;

                                    return (
                                        <div
                                            key={person}
                                            className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                                                isExcluded
                                                    ? 'bg-surface-card-subtle/60 border-border-subtle opacity-60'
                                                    : 'bg-surface-card-subtle border-border-subtle'
                                            }`}
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <Avatar name={person} size="sm" />
                                                <div className="min-w-0">
                                                    <span className="font-semibold text-xs text-on-surface block truncate">
                                                        {person}
                                                    </span>
                                                    <span className="text-[11px] text-on-surface-variant font-mono">
                                                        {isExcluded
                                                            ? '0 shares (Excluded)'
                                                            : formatAmountInCurrency(amountForPerson, splitCurrency)}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-1 shrink-0">
                                                <button
                                                    type="button"
                                                    disabled={hasSettled || weight <= 0}
                                                    onClick={() => adjustShare(person, -1)}
                                                    aria-label={`Decrease share for ${person}`}
                                                    className="w-8 h-8 rounded-lg bg-surface-container-highest text-on-surface hover:bg-surface-container flex items-center justify-center transition-colors disabled:opacity-30 cursor-pointer"
                                                >
                                                    <AppIcon name="remove" className="text-[16px]" />
                                                </button>
                                                <span className="w-8 text-center font-mono font-bold text-xs text-on-surface">
                                                    {weight}x
                                                </span>
                                                <button
                                                    type="button"
                                                    disabled={hasSettled || weight >= 10}
                                                    onClick={() => adjustShare(person, 1)}
                                                    aria-label={`Increase share for ${person}`}
                                                    className="w-8 h-8 rounded-lg bg-primary-fixed text-on-primary-fixed hover:bg-primary hover:text-on-primary flex items-center justify-center transition-colors disabled:opacity-30 cursor-pointer"
                                                >
                                                    <AppIcon name="add" className="text-[16px]" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Upfront Contributions Section */}
                    <div className="bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <AppIcon name="payments" className="text-[18px] text-primary" />
                                <span className="text-xs font-medium text-on-surface-variant">
                                    Upfront contributions
                                </span>
                                {currentContributions.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-status-settled-bg text-status-settled-text">
                                        {formatAmountInCurrency(totalContributed, splitNativeCurrency)}
                                    </span>
                                )}
                            </div>
                            {!isAddingContrib && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setIsAddingContrib(true);
                                    }}
                                    className="text-xs font-semibold text-secondary hover:underline flex items-center gap-1 cursor-pointer"
                                >
                                    <AppIcon name="add" className="text-[15px]" />
                                    <span>Add</span>
                                </button>
                            )}
                        </div>

                        {/* List of existing contributions */}
                        {currentContributions.length > 0 ? (
                            <div className="space-y-1.5">
                                {currentContributions.map((c, idx) => (
                                    <div
                                        key={`${c.person}-${c.amount}-${idx}`}
                                        className="flex items-center justify-between p-2.5 rounded-xl bg-surface-card-subtle border border-border-subtle text-xs"
                                    >
                                        <div className="flex items-center gap-2">
                                            <div className="w-6 h-6 rounded-full bg-primary/10 text-primary font-bold text-[10px] flex items-center justify-center">
                                                {c.person.charAt(0).toUpperCase()}
                                            </div>
                                            <span className="font-semibold text-on-surface">{c.person}</span>
                                            <span className="text-[11px] text-on-surface-variant">(Paid upfront)</span>
                                        </div>
                                        <span className="font-mono font-semibold text-primary">
                                            {formatAmountInCurrency(Number(c.amount), splitNativeCurrency)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            !isAddingContrib && (
                                <p className="text-xs text-on-surface-variant">
                                    No upfront contributions recorded for this split yet.
                                </p>
                            )
                        )}

                        {/* Inline Add Contribution Form */}
                        {isAddingContrib && (
                            <div className="p-3 rounded-xl bg-surface-canvas border border-border-strong space-y-3 animate-in fade-in duration-150">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-medium text-primary">
                                        New contribution
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setIsAddingContrib(false);
                                            setContribAmount('');
                                        }}
                                        aria-label="Cancel adding contribution"
                                        className="w-6 h-6 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-card-subtle cursor-pointer"
                                    >
                                        <AppIcon name="close" className="text-[16px]" />
                                    </button>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-on-surface-variant block">
                                        Contributing Person
                                    </label>
                                    <select
                                        value={effectiveContribPerson}
                                        onChange={(e) => setContribPerson(e.target.value)}
                                        className="w-full h-9 px-3 rounded-lg bg-surface-card text-xs font-semibold text-on-surface border border-border-strong focus:outline-hidden focus:border-primary"
                                    >
                                        {participants.map((p) => (
                                            <option key={p} value={p}>
                                                {p} {p.toLowerCase() === paidBy.toLowerCase() ? '(Primary Payer)' : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-on-surface-variant block">
                                        Amount ({getCurrencyMeta(splitNativeCurrency).symbol})
                                    </label>
                                    <div className="flex items-center gap-1.5">
                                        <div className="flex-1 flex items-center h-9 px-3 rounded-lg bg-surface-card border border-border-strong focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 transition-[border-color,box-shadow] duration-150">
                                            <span className="text-xs font-bold text-primary font-mono mr-1">
                                                {getCurrencyMeta(splitNativeCurrency).symbol}
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={contribAmount}
                                                onChange={(e) => {
                                                    const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                                                    const parts = cleaned.split('.');
                                                    if (parts.length > 2) return;
                                                    if (parts[1] && parts[1].length > 2) return;
                                                    setContribAmount(cleaned);
                                                }}
                                                placeholder="0"
                                                className="w-full bg-transparent text-xs font-mono font-semibold text-on-surface focus:outline-hidden"
                                            />
                                        </div>
                                    </div>

                                    {/* Quick Increment buttons */}
                                    <div className="flex items-center gap-1 pt-1 flex-wrap">
                                        {[50, 100, 200, 500].map((inc) => (
                                            <button
                                                key={inc}
                                                type="button"
                                                onClick={() => {
                                                    triggerHaptic('light');
                                                    const curr = parseFloat(contribAmount) || 0;
                                                    setContribAmount(String(curr + inc));
                                                }}
                                                className="px-2 py-0.5 rounded-md bg-surface-card-subtle hover:bg-surface-container text-on-surface font-mono text-[10px] font-semibold border border-border-subtle cursor-pointer"
                                            >
                                                +{getCurrencyMeta(splitNativeCurrency).symbol}{inc}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setIsAddingContrib(false);
                                            setContribAmount('');
                                        }}
                                        className="flex-1 h-9 rounded-lg bg-surface-card-subtle border border-border-subtle text-on-surface-variant text-xs font-semibold hover:bg-surface-container cursor-pointer transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSavingContrib || !contribAmount}
                                        onClick={handleAddContribution}
                                        className="flex-1 h-9 rounded-lg bg-primary hover:bg-primary-dark text-on-primary text-xs font-semibold shadow-xs flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 active:scale-[0.98] transition-colors"
                                    >
                                        <AppIcon name={isSavingContrib ? 'hourglass_top' : 'check'} className="text-[14px]" />
                                        <span>{isSavingContrib ? 'Adding...' : 'Add Contribution'}</span>
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </form>

                {/* Footer Buttons */}
                <div className="p-4 pb-safe border-t border-border-subtle bg-surface-card shrink-0 flex items-center gap-2.5">
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex-1 h-11 rounded-xl bg-surface-card-subtle border border-border-strong text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors active:scale-[0.98] cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        form="edit-split-form"
                        disabled={isSaving}
                        className="flex-1 h-11 rounded-xl bg-primary hover:bg-primary-dark text-on-primary text-xs font-semibold shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-[0.98]"
                    >
                        <AppIcon name={isSaving ? 'hourglass_top' : 'check'} className="text-[16px]" />
                        <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                    </button>
                </div>
            </div>
        </div>
    );
};

export const EditSplitModal: React.FC<EditSplitModalProps> = ({ isOpen, onClose, split }) => {
    useBodyScrollLock(Boolean(isOpen && split));
    if (!isOpen || !split) return null;

    return (
        <EditSplitContent
            key={split.splitId}
            split={split}
            onClose={onClose}
        />
    );
};

