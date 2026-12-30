import React, { lazy, Suspense, useState, useEffect } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useExpense } from '../../context';
import { SPRING_SNAPPY } from '../Motion/motionPresets';
import {
    useCategoryMeta,
    usePeopleDetails,
    useSplits,
    useTripInfo,
} from '../../api';
import { Avatar } from '../Avatar';
import { ENV } from '../../config';
import { JoinTripModal } from './JoinTripModal';
import { SyncStatusModal } from '../SyncModal/SyncStatusModal';
import { PaymentModal, type PaymentSettlementData } from '../PaymentModal/PaymentModal';
import { useOfflineSync } from '../../utils/useOfflineSync';
import { triggerHaptic } from '../../utils/haptics';
import { AppIcon } from '../Icon/AppIcon';
import { pushTabPath } from '../../context/expenseStorage';
import { computePersonalPairwiseBalances } from '../../utils/pairwiseNetting';
import { formatCurrency } from '../../utils/formatters';
import type { ParsedUpiQr } from '../../utils/qr';

const QrScannerModal = lazy(() => import('../QRScanner/QrScannerModal'));

export const Header: React.FC = () => {
    const {
        user,
        isAuthenticated,
        groups,
        formerGroups,
        activeGroup,
        setActiveGroupId,
        activePerson,
        claimedPerson,
        isDeviceClaimed,
        isSwitcherUnlocked,
        activeTab,
        setActiveTab,
        setPendingInviteCode,
        showToast,
    } = useExpense();

    useCategoryMeta(isAuthenticated);
    const { data: peopleDetails = [] } = usePeopleDetails();
    const { data: allSplits = [] } = useSplits();
    const {
        data: tripInfo,
        isFetching: isTripInfoFetching,
        isError: isTripInfoError,
    } = useTripInfo();
    const { isOnline, pendingCount, isSyncing, hasBackoff } = useOfflineSync();
    const [showRoomMenu, setShowRoomMenu] = useState(false);
    const [showJoinModal, setShowJoinModal] = useState(false);
    const [showSyncModal, setShowSyncModal] = useState(false);
    const [showQrScanner, setShowQrScanner] = useState(false);
    const [paymentSettlement, setPaymentSettlement] = useState<PaymentSettlementData | null>(null);

    const handleScannedQrUpi = (parsed: ParsedUpiQr) => {
        setShowQrScanner(false);
        const normalizedScannedUpi = parsed.upiId.trim().toLowerCase();

        if (typeof navigator !== 'undefined' && navigator.clipboard) {
            navigator.clipboard.writeText(parsed.upiId).catch(() => {});
        }

        const directoryMatch = peopleDetails.find(
            (p) => p.upiId?.trim().toLowerCase() === normalizedScannedUpi
        );
        const activeSplits = allSplits.filter(
            (s) => (s.status || 'ACTIVE').toUpperCase() !== 'SETTLED'
        );
        const { payables: groupedOwedList } = computePersonalPairwiseBalances(
            activeSplits,
            activePerson,
            peopleDetails
        );

        const matchedGroup =
            groupedOwedList.find((g) => g.toUpiId?.trim().toLowerCase() === normalizedScannedUpi) ||
            (directoryMatch
                ? groupedOwedList.find(
                      (g) => g.to.toLowerCase() === directoryMatch.name.toLowerCase()
                  )
                : undefined) ||
            (parsed.payeeName
                ? groupedOwedList.find((g) =>
                      parsed.payeeName!.toLowerCase().includes(g.to.toLowerCase())
                  )
                : undefined);

        if (matchedGroup) {
            const isMulti = matchedGroup.allSplits.length > 1;
            setPaymentSettlement({
                to: matchedGroup.to,
                from: activePerson,
                splitId: isMulti ? undefined : matchedGroup.youOweSplits[0]?.splitId,
                splitIds: isMulti ? matchedGroup.allSplits.map((s) => s.splitId) : undefined,
                amount: parsed.amount || matchedGroup.netAmount,
                toUpiId: parsed.upiId,
                nativeCurrency: user?.nativeCurrency || 'INR',
                isPaymentSent: matchedGroup.allPaymentSent,
                description: matchedGroup.hasMutualOffset
                    ? `Net after ${formatCurrency(matchedGroup.offsetAmount, user?.nativeCurrency || 'INR')} offset (${matchedGroup.allSplits.length} splits)`
                    : isMulti
                      ? `Consolidated payoff (${matchedGroup.allSplits.length} splits)`
                      : matchedGroup.youOweSplits[0]?.description || 'Split due',
            });
            showToast(`Matched pending due to ${matchedGroup.to} • Copied UPI ID`, 'qr_code_scanner');
            return;
        }

        setPaymentSettlement({
            to: directoryMatch?.name || parsed.payeeName || parsed.upiId,
            from: activePerson,
            amount: parsed.amount || 0,
            toUpiId: parsed.upiId,
            description: parsed.note || 'Scanned UPI QR',
        });
        showToast(`Scanned & copied UPI ID: ${parsed.upiId}`, 'qr_code_scanner');
    };

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        if (params.get('action') === 'scan') {
            const timer = window.setTimeout(() => setShowQrScanner(true), 0);
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('action');
            window.history.replaceState(
                {},
                '',
                cleanUrl.pathname +
                    (cleanUrl.searchParams.toString() ? `?${cleanUrl.searchParams.toString()}` : '')
            );
            return () => window.clearTimeout(timer);
        }
    }, []);

    useEffect(() => {
        if (!showRoomMenu) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowRoomMenu(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [showRoomMenu]);

    const isHealthy = isOnline && !isTripInfoError && (Boolean(tripInfo) || peopleDetails.length > 0);
    const matchingTripInfo =
        tripInfo && (!activeGroup || !tripInfo.groupId || tripInfo.groupId === activeGroup.groupId)
            ? tripInfo
            : undefined;
    const tripTitle = activeGroup?.name || matchingTripInfo?.title || ENV.DEFAULT_TRIP_TITLE;
    const tripSubtitle =
        activeGroup?.subtitle || matchingTripInfo?.subtitle || ENV.DEFAULT_TRIP_SUBTITLE;
    const tripIcon = activeGroup?.icon || matchingTripInfo?.icon || ENV.DEFAULT_TRIP_ICON;

    return (
        <>
            {showRoomMenu && (
                <div
                    className="fixed inset-0 z-35 bg-black/20 backdrop-blur-[1px] touch-none"
                    onClick={() => setShowRoomMenu(false)}
                    aria-hidden="true"
                />
            )}

            <header className="fixed top-0 inset-x-0 z-40 pt-safe bg-surface-card/95 backdrop-blur-md border-b border-border-subtle">
                <div className="max-w-md mx-auto h-16 px-4 flex items-center justify-between gap-2.5 relative">
                    {/* SplitNest Brand + Active Room Switcher */}
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                        <button
                            type="button"
                            data-tour="header-room-switcher"
                            onClick={() => {
                                triggerHaptic('light');
                                if (isAuthenticated && (groups.length > 0 || formerGroups.length > 0)) {
                                    setShowRoomMenu((v) => !v);
                                } else {
                                    setShowJoinModal(true);
                                }
                            }}
                            className="flex items-center gap-2.5 min-w-0 max-w-full text-left cursor-pointer group active:scale-[0.98] transition-transform rounded-xl pr-1.5 py-0.5 hover:bg-surface-container/60"
                            title={
                                isAuthenticated && (groups.length > 0 || formerGroups.length > 0)
                                    ? `SplitNest • ${tripTitle} — Tap to switch rooms or share QR`
                                    : `SplitNest • ${tripTitle} — Tap to invite members`
                            }
                            aria-expanded={
                                isAuthenticated && (groups.length > 0 || formerGroups.length > 0)
                                    ? showRoomMenu
                                    : undefined
                            }
                        >
                            <img
                                src="/pwa-192x192.png"
                                alt="SplitNest"
                                width={36}
                                height={36}
                                decoding="async"
                                className="w-9 h-9 rounded-xl object-cover shadow-2xs shrink-0 ring-1 ring-outline-variant/20"
                            />
                            <span className="sr-only">
                                {isAuthenticated && (groups.length > 0 || formerGroups.length > 0)
                                    ? 'Switch room: '
                                    : 'Invite trip members: '}
                            </span>
                            <div className="flex flex-col min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] font-medium text-primary font-mono leading-none">
                                        SplitNest
                                    </span>
                                    <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                            isTripInfoFetching || isHealthy
                                                ? 'bg-primary'
                                                : 'bg-tertiary'
                                        }`}
                                        title={
                                            !isOnline
                                                ? 'Offline • Cached mode'
                                                : isHealthy
                                                ? 'Connected to SplitNest API'
                                                : 'Checking API connection'
                                        }
                                    />
                                </div>
                                <div className="flex items-center gap-0.5 min-w-0 mt-0.5">
                                    <span
                                        className="font-bold text-[15px] text-on-surface tracking-tight font-headline truncate group-hover:text-primary transition-colors"
                                        title={tripTitle}
                                    >
                                        {tripTitle}
                                    </span>
                                    {isAuthenticated && (groups.length > 0 || formerGroups.length > 0) ? (
                                        <AppIcon
                                            name={showRoomMenu ? 'expand_less' : 'expand_more'}
                                            className="text-[17px] text-primary shrink-0 transition-transform"
                                        />
                                    ) : (
                                        <AppIcon name="qr_code_2" className="text-[15px] text-primary/70 group-hover:text-primary transition-colors shrink-0" />
                                    )}
                                </div>
                            </div>
                        </button>
                    </div>

                    {/* 1-Tap Room Switcher Dropdown Popover */}
                    <AnimatePresence>
                        {showRoomMenu && isAuthenticated && (groups.length > 0 || formerGroups.length > 0) && (
                            <m.div
                                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                transition={SPRING_SNAPPY}
                                style={{ transformOrigin: 'top left' }}
                                className="absolute left-4 top-[calc(100%-2px)] w-[min(320px,calc(100vw-2rem))] rounded-2xl bg-surface-card border border-border-strong shadow-lg overflow-hidden z-50"
                                role="menu"
                                aria-label="Room Switcher"
                            >
                            <div className="px-3.5 py-2.5 bg-surface-canvas border-b border-border-subtle flex items-center justify-between">
                                <span className="text-xs font-medium text-on-surface-variant font-mono">
                                    Your rooms ({groups.length})
                                </span>
                                <span className="text-[11px] text-primary font-medium">
                                    Tap to switch
                                </span>
                            </div>

                            <div className="max-h-72 overflow-y-auto overscroll-contain p-1.5 space-y-1">
                                {groups.map((g) => {
                                    const isActive = g.groupId === activeGroup?.groupId;
                                    return (
                                        <button
                                            key={g.groupId}
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                triggerHaptic('light');
                                                setShowRoomMenu(false);
                                                if (!isActive) {
                                                    setActiveGroupId(g.groupId);
                                                    showToast(`Switched to "${g.name}"`, g.icon || 'groups');
                                                }
                                            }}
                                            className={`w-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                                                isActive
                                                    ? 'bg-primary/10 text-on-surface'
                                                    : 'hover:bg-surface-container text-on-surface'
                                            }`}
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <div
                                                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                                        isActive
                                                            ? 'bg-primary text-on-primary'
                                                            : 'bg-surface-container text-primary'
                                                    }`}
                                                >
                                                    <AppIcon name={g.icon || 'groups'} className="text-[17px]" />
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="text-xs font-bold truncate">
                                                            {g.name}
                                                        </span>
                                                        <span
                                                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                                                g.isOwner
                                                                    ? 'bg-secondary-fixed text-on-secondary-fixed'
                                                                    : 'bg-surface-container-high text-on-surface-variant'
                                                            }`}
                                                        >
                                                            {g.isOwner ? 'Owner' : 'Member'}
                                                        </span>
                                                        {(g.status || 'ACTIVE').toUpperCase() !==
                                                            'ACTIVE' && (
                                                            <span
                                                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                                                    (
                                                                        g.status || ''
                                                                    ).toUpperCase() === 'ARCHIVED'
                                                                        ? 'bg-tertiary/10 text-tertiary border border-tertiary/25'
                                                                        : 'bg-surface-container-high text-on-surface-variant border border-outline-variant/30'
                                                                }`}
                                                            >
                                                                {(
                                                                    g.status || ''
                                                                ).toUpperCase() === 'ARCHIVED'
                                                                    ? 'Archived'
                                                                    : 'Closed'}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="text-[10px] text-on-surface-variant block truncate">
                                                        {g.memberCount} members • as {g.myMemberName || user?.name}
                                                    </span>
                                                </div>
                                            </div>
                                            {isActive && (
                                                <AppIcon
                                                    name="check_circle"
                                                    className="text-[17px] text-primary shrink-0"
                                                />
                                            )}
                                        </button>
                                    );
                                })}

                                {formerGroups.length > 0 && (
                                    <div className="pt-1.5 mt-1 border-t border-outline-variant/20 space-y-1">
                                        <span className="px-2 py-0.5 text-[11px] font-mono font-medium text-on-surface-variant block">
                                            Past rooms (read-only)
                                        </span>
                                        {formerGroups.map((g) => {
                                            const isActive = g.groupId === activeGroup?.groupId;
                                            return (
                                                <button
                                                    key={g.groupId}
                                                    type="button"
                                                    role="menuitem"
                                                    onClick={() => {
                                                        triggerHaptic('light');
                                                        setShowRoomMenu(false);
                                                        if (!isActive) {
                                                            setActiveGroupId(g.groupId);
                                                            showToast(
                                                                `Viewing archived history for "${g.name}"`,
                                                                'schedule'
                                                            );
                                                        }
                                                    }}
                                                    className={`w-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                                                        isActive
                                                            ? 'bg-primary/10 text-on-surface'
                                                            : 'hover:bg-surface-container text-on-surface'
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <div className="w-8 h-8 rounded-xl bg-surface-container text-on-surface-variant flex items-center justify-center shrink-0">
                                                            <AppIcon name={g.icon || 'groups'} className="text-[17px]" />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="text-xs font-bold truncate">
                                                                    {g.name}
                                                                </span>
                                                                <span className="px-1.5 py-0.5 rounded bg-surface-container-high text-on-surface-variant text-[10px] font-semibold shrink-0">
                                                                    Read-Only
                                                                </span>
                                                            </div>
                                                            <span className="text-[10px] text-on-surface-variant block truncate">
                                                                As {g.myMemberName || user?.name} •{' '}
                                                                {g.leftReason === 'REMOVED'
                                                                    ? 'Removed'
                                                                    : 'Left'}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    {isActive && (
                                                        <AppIcon
                                                            name="check_circle"
                                                            className="text-[17px] text-primary shrink-0"
                                                        />
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            <div className="p-2 border-t border-outline-variant/20 bg-surface-container-low/50 space-y-1.5">
                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setShowRoomMenu(false);
                                        setActiveTab('personal');
                                    }}
                                    className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest hover:bg-primary/8 border border-outline-variant/30 text-on-surface text-[11px] font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors"
                                >
                                    <span className="flex items-center gap-1.5 min-w-0">
                                        <AppIcon name="account_balance_wallet" className="text-[16px] text-primary shrink-0" />
                                        <span className="truncate">Personal Ledger (All Rooms)</span>
                                    </span>
                                    <AppIcon name="arrow_forward" className="text-[14px] text-primary shrink-0" />
                                </button>

                                <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setShowRoomMenu(false);
                                            setShowQrScanner(true);
                                        }}
                                        className="h-9 px-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <AppIcon name="qr_code_scanner" className="text-[15px] text-primary" />
                                        <span>Scan QR</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setShowRoomMenu(false);
                                            setActiveTab('groups');
                                        }}
                                        className="h-9 px-2.5 rounded-xl bg-primary/12 hover:bg-primary/20 text-primary text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <AppIcon name="groups" className="text-[15px]" />
                                        <span>Manage Rooms</span>
                                    </button>
                                </div>
                            </div>
                        </m.div>
                        )}
                    </AnimatePresence>

                    {/* Active Member Switcher / Claim Button & Offline Sync Status */}
                    <div className="flex items-center gap-1.5">
                        {/* Offline / Pending Queue Pill -> Tapping opens Sync Operations modal */}
                        {(!isOnline || pendingCount > 0) && (
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic('light');
                                    setShowSyncModal(true);
                                }}
                                className={`h-8 px-2.5 rounded-lg border text-[11px] font-mono font-medium flex items-center gap-1 cursor-pointer transition-colors active:scale-[0.98] ${
                                    !isOnline
                                        ? 'bg-tertiary/10 border-tertiary/30 text-tertiary'
                                        : isSyncing
                                        ? 'bg-primary/10 border-primary/30 text-primary'
                                        : hasBackoff
                                        ? 'bg-surface-card-subtle border-border-strong text-on-surface'
                                        : 'bg-primary/10 border-primary/30 text-primary'
                                }`}
                                title="Tap to view sync status & per-split queue"
                            >
                                <AppIcon
                                    name={!isOnline
                                        ? 'cloud_off'
                                        : isSyncing
                                        ? 'sync'
                                        : hasBackoff
                                        ? 'timer'
                                        : 'cloud_queue'}
                                    className={`text-[14px] ${isSyncing ? 'animate-spin' : ''}`}
                                />
                                <span>
                                    {!isOnline
                                        ? pendingCount > 0
                                            ? `${pendingCount} queued`
                                            : 'Offline'
                                        : isSyncing
                                        ? 'Syncing'
                                        : hasBackoff
                                        ? `${pendingCount} wait`
                                        : `${pendingCount} sync`}
                                </span>
                            </button>
                        )}

                        <m.button
                            whileTap={{ scale: 0.95 }}
                            transition={SPRING_SNAPPY}
                            type="button"
                            data-tour="header-profile-btn"
                            onClick={() => {
                                triggerHaptic('light');
                                setShowRoomMenu(false);
                                const nextTab = activeTab === 'profile' ? 'dashboard' : 'profile';
                                setActiveTab(nextTab);
                                pushTabPath(nextTab);
                            }}
                            className={`h-9 pl-1.5 pr-2.5 rounded-full flex items-center gap-1.5 text-on-surface transition-colors cursor-pointer border text-xs font-semibold shrink-0 ${
                                activeTab === 'profile'
                                    ? 'bg-primary/12 border-primary/40 text-primary shadow-xs'
                                    : isSwitcherUnlocked
                                    ? 'bg-primary-fixed/35 border-primary/40 text-on-primary-fixed shadow-xs'
                                    : isDeviceClaimed
                                    ? 'bg-surface-card-subtle hover:bg-border-subtle/50 border-border-subtle'
                                    : 'bg-primary/10 border-primary/30 text-primary'
                            }`}
                            title={
                                activeTab === 'profile'
                                    ? 'Back to Overview'
                                    : 'Profile, Settings & App Controls'
                            }
                        >
                            <div className="relative flex items-center">
                                <Avatar name={activePerson} size="sm" />
                                {isSwitcherUnlocked ? (
                                    <span
                                        className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-primary text-on-primary ring-2 ring-surface flex items-center justify-center shadow-2xs"
                                        title="Admin Mode Active"
                                    >
                                        <AppIcon name="admin_panel_settings" className="text-[8.5px] leading-none" />
                                    </span>
                                ) : isDeviceClaimed ? (
                                    <span
                                        className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-secondary text-on-secondary ring-2 ring-surface flex items-center justify-center shadow-2xs"
                                        title={`Device locked to ${claimedPerson}`}
                                    >
                                        <AppIcon name="lock" className="text-[8px] leading-none" />
                                    </span>
                                ) : null}
                            </div>
                            <span className="truncate max-w-[72px]">
                                {activePerson}
                            </span>
                            <span className="sr-only"> — Open Profile and Settings</span>
                            <AppIcon
                                name={activeTab === 'profile' ? 'close' : 'settings'}
                                className="text-on-surface-variant text-[14px]"
                            />
                        </m.button>
                    </div>
                </div>
            </header>

            {/* Join Trip / Invite Members QR Modal */}
            <JoinTripModal
                key={activeGroup?.groupId || 'default'}
                isOpen={showJoinModal}
                onClose={() => setShowJoinModal(false)}
                tripTitle={tripTitle}
                tripSubtitle={tripSubtitle}
                tripIcon={tripIcon}
            />

            {/* Offline Sync Operations & Queue Transparency Modal */}
            <SyncStatusModal
                isOpen={showSyncModal}
                onClose={() => setShowSyncModal(false)}
            />

            {/* Lazy Camera / Screenshot QR Scanner (UPI Pay & Room Invite) */}
            {showQrScanner && (
                <Suspense fallback={null}>
                    <QrScannerModal
                        isOpen={showQrScanner}
                        onClose={() => setShowQrScanner(false)}
                        mode="auto"
                        onScanUpi={handleScannedQrUpi}
                        onScanInvite={(code) => {
                            setShowQrScanner(false);
                            setPendingInviteCode(code);
                        }}
                        title="Scan QR Code"
                        subtitle="Scan creditor's UPI QR to settle or room QR to join"
                    />
                </Suspense>
            )}

            {/* Payment Modal triggered from Header UPI QR Scan */}
            <PaymentModal
                isOpen={Boolean(paymentSettlement)}
                onClose={() => setPaymentSettlement(null)}
                settlement={paymentSettlement}
            />
        </>
    );
};

export default Header;
