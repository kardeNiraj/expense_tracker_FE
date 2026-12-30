import React, { lazy, Suspense, useState } from 'react';
import { useExpense } from '../../context';
import { usePeopleDetails, useUpdateUpiMutation, usePeople } from '../../api';
import { AppIcon, Avatar, PeopleSkeleton, SpendHistoryModal } from '../../components';
import { triggerHaptic } from '../../utils/haptics';
import { useBodyScrollLock } from '../../utils/scrollLock';
import type { PersonDetail } from '../../api/types';
import type { ParsedUpiQr } from '../../utils/qr';

const QrScannerModal = lazy(() => import('../../components/QRScanner/QrScannerModal'));

export function PeoplePage() {
    const { activePerson, claimedPerson, isSwitcherUnlocked, isFormerActiveGroup, showToast } =
        useExpense();
    const { data: peopleDetails = [], isLoading, refetch } = usePeopleDetails();
    const { refetch: refetchPeople } = usePeople(true);
    const updateUpiMutation = useUpdateUpiMutation();

    const [editingPerson, setEditingPerson] = useState<PersonDetail | null>(null);
    useBodyScrollLock(Boolean(editingPerson));
    const [upiInput, setUpiInput] = useState('');
    const [showUpiScanner, setShowUpiScanner] = useState(false);
    const [selectedPersonForSpend, setSelectedPersonForSpend] = useState<string | null>(null);

    const handleCopy = (text: string) => {
        navigator.clipboard.writeText(text);
        triggerHaptic('success');
        showToast(`Copied UPI ID: ${text}`, 'content_copy');
    };

    const handleSaveUpi = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingPerson || !upiInput.trim()) return;

        try {
            await updateUpiMutation.mutateAsync({
                name: editingPerson.name,
                upiId: upiInput.trim(),
                requestedBy: isSwitcherUnlocked ? editingPerson.name : (claimedPerson || activePerson),
            });
            showToast(`Updated UPI ID for ${editingPerson.name}!`);
            setEditingPerson(null);
            setUpiInput('');
        } catch (err: unknown) {
            showToast(`Failed to update UPI: ${String(err)}`, 'error');
        }
    };

    const handleRefreshCache = () => {
        refetch();
        refetchPeople();
        showToast('Refreshed directory cache from server', 'sync');
    };

    return (
        <div className="flex flex-col w-full pb-12 space-y-4">
            {/* Header */}
            <div data-tour="people-header" className="flex items-center justify-between pt-1">
                <div>
                    <h1 className="text-2xl font-bold text-on-surface tracking-tight font-headline">
                        Trip Directory & UPI
                    </h1>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                        Manage members and payment settlement addresses
                    </p>
                </div>
                <button
                    type="button"
                    onClick={handleRefreshCache}
                    className="w-9 h-9 rounded-xl bg-surface-container flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer border border-outline-variant/30"
                    title="Refresh Cache from Server"
                >
                    <AppIcon name="sync" className="text-[18px]" />
                </button>
            </div>

            {/* People List */}
            {isLoading ? (
                <PeopleSkeleton />
            ) : (
                <div className="space-y-3">
                    {peopleDetails.map((person, index) => {
                        const isCurrent = person.name === activePerson;
                        const isOwner = claimedPerson
                            ? person.name.toLowerCase() === claimedPerson.toLowerCase()
                            : person.name.toLowerCase() === activePerson.toLowerCase();
                        const canEdit = isSwitcherUnlocked || isOwner;
                        const canEditUpi = !isFormerActiveGroup && canEdit;

                        const handleCardClick = () => {
                            if (person.upiId) {
                                handleCopy(person.upiId);
                            }
                        };

                        return (
                            <div
                                key={person.name}
                                data-tour={index === 0 ? 'people-first-card' : undefined}
                                onClick={handleCardClick}
                                role={person.upiId ? 'button' : undefined}
                                tabIndex={person.upiId ? 0 : undefined}
                                onKeyDown={(e) => {
                                    if ((e.key === 'Enter' || e.key === ' ') && person.upiId) {
                                        e.preventDefault();
                                        handleCopy(person.upiId);
                                    }
                                }}
                                className={`bg-surface-container-lowest p-4 rounded-2xl shadow-2xs border transition-colors ${
                                    person.upiId
                                        ? 'cursor-pointer hover:border-outline-variant/60 active:scale-[0.99]'
                                        : ''
                                } ${
                                    isCurrent
                                        ? 'border-primary/40 ring-1 ring-primary/20'
                                        : 'border-outline-variant/30'
                                }`}
                                title={person.upiId ? 'Tap to copy UPI ID' : undefined}
                            >
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                        <Avatar name={person.name} size="lg" />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2">
                                                <h3 className="font-semibold text-sm text-on-surface truncate">
                                                    {person.name}
                                                </h3>
                                                {isCurrent && (
                                                    <span className="text-[10px] bg-primary text-on-primary font-bold px-2 py-0.5 rounded-full shrink-0 shadow-2xs">
                                                        You
                                                    </span>
                                                )}
                                            </div>
                                            {person.upiId ? (
                                                <p className="text-xs text-on-surface-variant font-mono mt-0.5 truncate select-all">
                                                    {person.upiId}
                                                </p>
                                            ) : (
                                                <span className="text-xs text-tertiary font-medium block mt-0.5">
                                                    No UPI ID linked
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {person.upiId && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleCopy(person.upiId!);
                                            }}
                                            className="h-8 px-2.5 rounded-lg bg-surface-container/60 hover:bg-surface-container-high text-on-surface-variant hover:text-primary flex items-center gap-1 shrink-0 transition-colors border border-outline-variant/20 shadow-2xs text-xs font-medium cursor-pointer active:scale-95"
                                            title="Copy UPI ID"
                                            aria-label="Copy UPI ID"
                                        >
                                            <AppIcon name="content_copy" className="text-[14px]" />
                                            <span className="hidden sm:inline">Copy</span>
                                        </button>
                                    )}
                                </div>

                                {canEdit && (
                                    <div className="flex items-center gap-2 mt-3 pt-3 border-t border-outline-variant/20">
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                triggerHaptic('light');
                                                setSelectedPersonForSpend(person.name);
                                            }}
                                            className="flex-1 h-9 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface hover:text-primary text-xs font-semibold transition-colors cursor-pointer border border-outline-variant/30 flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98]"
                                            title="View your month-wise spend history"
                                        >
                                            <AppIcon name="calendar_month" className="text-[16px] text-primary" />
                                            <span>My Spends</span>
                                        </button>

                                        {canEditUpi && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setEditingPerson(person);
                                                    setUpiInput(person.upiId || '');
                                                }}
                                                className="flex-1 h-9 px-3 rounded-xl bg-primary/10 hover:bg-primary/15 text-primary text-xs font-semibold transition-colors cursor-pointer border border-primary/20 flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98]"
                                            >
                                                <AppIcon name={person.upiId ? 'edit' : 'add'} className="text-[16px]" />
                                                <span>{person.upiId ? 'Edit UPI' : 'Add UPI'}</span>
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Edit / Add UPI Modal */}
            {editingPerson && (
                <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
                    <div className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-outline-variant/30 space-y-4">
                        <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20">
                            <div>
                                <h3 className="font-bold text-base text-on-surface">
                                    {editingPerson.upiId ? 'Update' : 'Add'} UPI ID
                                </h3>
                                <p className="text-xs text-on-surface-variant">
                                    For {editingPerson.name}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowUpiScanner(false);
                                    setEditingPerson(null);
                                }}
                                aria-label="Close UPI modal"
                                className="w-7 h-7 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
                            >
                                <AppIcon name="close" className="text-[16px]" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveUpi} className="space-y-3.5">
                            <div>
                                <label
                                    htmlFor="people-upi-input"
                                    className="text-xs font-semibold text-on-surface-variant block mb-1"
                                >
                                    UPI Address (VPA)
                                </label>
                                <div className="flex items-center gap-2">
                                    <input
                                        id="people-upi-input"
                                        type="text"
                                        value={upiInput}
                                        onChange={(e) => setUpiInput(e.target.value)}
                                        placeholder="e.g. name@oksbi, phone@paytm"
                                        className="flex-1 h-11 px-3 rounded-xl bg-surface-container-low text-sm font-mono font-semibold text-on-surface border border-outline-variant/30 focus:outline-none focus:border-primary"
                                        autoCapitalize="none"
                                        autoCorrect="off"
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setShowUpiScanner(true);
                                        }}
                                        className="h-11 px-3 rounded-xl bg-surface-container hover:bg-primary/10 text-primary border border-outline-variant/30 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                                        title="Scan UPI QR code or screenshot to auto-fill"
                                    >
                                        <AppIcon name="qr_code_scanner" className="text-[18px]" />
                                        <span>Scan QR</span>
                                    </button>
                                </div>
                            </div>

                            <p className="text-[11px] text-on-surface-variant leading-relaxed">
                                Used automatically to generate scannable &amp; shareable UPI QR codes for group settlements.
                            </p>

                            <div className="flex items-center gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowUpiScanner(false);
                                        setEditingPerson(null);
                                    }}
                                    className="flex-1 h-10 rounded-xl bg-surface-container text-on-surface-variant text-xs font-semibold cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={updateUpiMutation.isPending}
                                    className="flex-1 h-10 rounded-xl bg-primary text-on-primary text-xs font-semibold shadow-xs hover:bg-primary-container cursor-pointer"
                                >
                                    {updateUpiMutation.isPending ? 'Saving...' : 'Save UPI ID'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {/* Lazy QR Scanner for auto-filling UPI VPA */}
            {showUpiScanner && (
                <Suspense fallback={null}>
                    <QrScannerModal
                        isOpen={showUpiScanner}
                        onClose={() => setShowUpiScanner(false)}
                        onScanUpi={(parsed: ParsedUpiQr) => {
                            setUpiInput(parsed.upiId);
                            setShowUpiScanner(false);
                            showToast(`Filled UPI ID: ${parsed.upiId}`, 'qr_code_scanner');
                        }}
                        title={`Scan ${editingPerson?.name || ''}'s UPI QR`}
                        subtitle="Point camera or upload a UPI QR screenshot"
                    />
                </Suspense>
            )}
            {/* Dedicated Month-wise Spend History Breakdown Modal */}
            <SpendHistoryModal
                isOpen={!!selectedPersonForSpend}
                onClose={() => setSelectedPersonForSpend(null)}
                initialPerson={selectedPersonForSpend || activePerson}
                claimedPerson={claimedPerson}
            />
        </div>
    );
}

export default PeoplePage;
