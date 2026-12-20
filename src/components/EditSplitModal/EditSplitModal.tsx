import React, { useState } from 'react';
import type { Split } from '../../api/types';
import { useCategories, usePeople, usePeopleDetails, useUpdateSplitMutation, useAddContributionMutation, useSplits } from '../../api';
import { useExpense } from '../../context';
import { triggerHaptic } from '../../utils/haptics';
import { toDateTimeLocalInput, fromDateTimeLocalInput } from '../../utils/formatters';
import { DEFAULT_CATEGORIES } from '../../config';
import { AmountInputCard } from '../AmountInput/AmountInputCard';
import { AppIcon } from '../Icon/AppIcon';
import { CompactDateTimePicker } from '../DateTimePicker/CompactDateTimePicker';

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

    const [amount, setAmount] = useState(String(split.totalAmount));
    const [description, setDescription] = useState(split.description);
    const [category, setCategory] = useState(split.category);
    const [paidBy, setPaidBy] = useState(split.paidBy);
    const [dateTime, setDateTime] = useState(() => toDateTimeLocalInput(split.timestamp));
    const [participants, setParticipants] = useState<string[]>(split.participants || []);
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

        const totalBill = parseFloat(amount) || split.totalAmount;
        if (totalContributed + amtNum > totalBill) {
            triggerHaptic('warning');
            showToast(
                `Total contributions (₹${totalContributed + amtNum}) cannot exceed total bill amount (₹${totalBill})`,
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
            showToast(`Added contribution of ₹${amtNum} by ${effectiveContribPerson}!`, 'payments');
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

        if (participants.length === 0) {
            triggerHaptic('warning');
            showToast('Please select at least 1 participant', 'warning');
            return;
        }

        const resolvedPaidBy = paidBy.trim() || split.paidBy;
        const matchedPayer = peopleDetails.find(
            (p) => p.name.trim().toLowerCase() === resolvedPaidBy.toLowerCase()
        );
        const resolvedTimestamp = fromDateTimeLocalInput(dateTime);

        setIsSaving(true);
        try {
            await updateMutation.mutateAsync({
                splitId: split.splitId,
                amount: amtNum,
                description: description.trim(),
                category: category || split.category,
                paidBy: resolvedPaidBy,
                paidByUserId:
                    matchedPayer?.userId ??
                    (resolvedPaidBy.toLowerCase() === (split.paidBy || '').trim().toLowerCase()
                        ? split.paidByUserId
                        : null),
                timestamp: resolvedTimestamp,
                participants,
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
                        value={amount}
                        onChangeValue={setAmount}
                        disabled={hasSettled}
                        rightBadge={hasSettled ? <LockedFieldBadge /> : undefined}
                    />

                    {/* Description & Date/Time Card */}
                    <div className="bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-3.5">
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-[0.05em] font-mono block">
                                Description
                            </label>
                            <input
                                type="text"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="e.g. Dinner at Johnson's Cafe"
                                className="w-full h-11 px-3.5 rounded-lg bg-surface-canvas border border-border-strong text-sm text-on-surface focus:outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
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
                            <label className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-[0.05em] font-mono block">
                                Paid Upfront By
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
                                            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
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
                        <label className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-[0.05em] font-mono block">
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
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer active:scale-97 ${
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

                    {/* Participants Checklist Card */}
                    <div className="bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-2.5">
                        <div className="flex items-center justify-between">
                            <label className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-[0.05em] font-mono block">
                                Participants ({participants.length} people)
                            </label>
                            {hasSettled && <LockedFieldBadge />}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            {people.map((person) => {
                                const isChecked = participants.includes(person);
                                return (
                                    <button
                                        key={person}
                                        type="button"
                                        disabled={hasSettled}
                                        onClick={() => toggleParticipant(person)}
                                        className={`p-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all border ${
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
                    </div>

                    {/* Upfront Contributions Section */}
                    <div className="bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <AppIcon name="payments" className="text-[18px] text-primary" />
                                <span className="text-[11px] font-semibold font-mono uppercase tracking-[0.05em] text-on-surface-variant">
                                    Upfront Contributions
                                </span>
                                {currentContributions.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-status-settled-bg text-status-settled-text">
                                        ₹{totalContributed.toLocaleString('en-IN')}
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
                                            ₹{Number(c.amount).toLocaleString('en-IN')}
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
                                    <span className="text-[11px] font-semibold text-primary uppercase tracking-[0.05em] font-mono">
                                        New Contribution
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
                                        Amount (₹)
                                    </label>
                                    <div className="flex items-center gap-1.5">
                                        <div className="flex-1 flex items-center h-9 px-3 rounded-lg bg-surface-card border border-border-strong focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 transition-all">
                                            <span className="text-xs font-bold text-primary font-mono mr-1">₹</span>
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
                                                +₹{inc}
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
                                        className="flex-1 h-8.5 rounded-lg bg-surface-card-subtle border border-border-subtle text-on-surface-variant text-xs font-semibold hover:bg-surface-container cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSavingContrib || !contribAmount}
                                        onClick={handleAddContribution}
                                        className="flex-1 h-8.5 rounded-lg bg-primary hover:bg-primary-dark text-on-primary text-xs font-bold shadow-xs flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 active:scale-[0.98] transition-all"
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
                        className="flex-1 h-11 rounded-xl bg-surface-card-subtle border border-border-strong text-xs font-semibold text-on-surface hover:bg-surface-container transition-all active:scale-[0.98] cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        form="edit-split-form"
                        disabled={isSaving}
                        className="flex-1 h-11 rounded-xl bg-primary hover:bg-primary-dark text-on-primary text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-[0.98]"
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
    if (!isOpen || !split) return null;

    return (
        <EditSplitContent
            key={split.splitId}
            split={split}
            onClose={onClose}
        />
    );
};

