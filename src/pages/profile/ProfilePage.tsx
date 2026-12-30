import React, { useState } from 'react';
import { m } from 'motion/react';
import { useExpense } from '../../context';
import { pushTabPath } from '../../context/expenseStorage';
import { usePeople, useUpdateProfileMutation } from '../../api';
import { AppIcon, Avatar, CurrencyPickerSheet } from '../../components';
import {
    getCurrencyMeta,
    getLocationConsent,
    normalizeCurrency,
    setLocationConsent,
} from '../../utils/currencyUtils';
import { ProfilePushControl } from '../../components/Header/ProfilePushControl';
import { SyncStatusModal } from '../../components/SyncModal/SyncStatusModal';
import { SpendHistoryModal } from '../../components/SpendHistory/SpendHistoryModal';
import { UPIAutomationModal } from '../../components/UPIAutomation';
import { SPRING_SNAPPY } from '../../components/Motion/motionPresets';
import { triggerHaptic } from '../../utils/haptics';
import { reloadApp } from '../../utils/pwaReload';
import { useOfflineSync } from '../../utils/useOfflineSync';
import { APP_VERSION } from '../../config/appInfo';

interface SettingsRowProps {
    icon: string;
    iconBgClass?: string;
    iconTextClass?: string;
    title: string;
    subtitle?: string;
    badge?: string;
    rightText?: string;
    onClick: () => void;
    testId?: string;
}

const SettingsRow: React.FC<SettingsRowProps> = ({
    icon,
    iconBgClass = 'bg-primary/10',
    iconTextClass = 'text-primary',
    title,
    subtitle,
    badge,
    rightText,
    onClick,
    testId,
}) => (
    <m.button
        whileTap={{ scale: 0.99 }}
        transition={SPRING_SNAPPY}
        type="button"
        data-testid={testId}
        onClick={() => {
            triggerHaptic('light');
            onClick();
        }}
        className="w-full px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-surface-container/60 transition-colors cursor-pointer text-left"
    >
        <div className="flex items-center gap-3 min-w-0">
            <div
                className={`w-9 h-9 rounded-xl ${iconBgClass} ${iconTextClass} flex items-center justify-center shrink-0`}
            >
                <AppIcon name={icon} className="text-[19px]" />
            </div>
            <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-semibold text-on-surface truncate">
                        {title}
                    </span>
                    {badge && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-primary/12 text-primary font-semibold shrink-0">
                            {badge}
                        </span>
                    )}
                </div>
                {subtitle && (
                    <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                        {subtitle}
                    </p>
                )}
            </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
            {rightText && (
                <span className="text-[11px] font-mono font-semibold text-on-surface-variant">
                    {rightText}
                </span>
            )}
            <AppIcon name="chevron_right" className="text-[18px] text-on-surface-variant/70" />
        </div>
    </m.button>
);

export const ProfilePage: React.FC = () => {
    const {
        user,
        isAuthenticated,
        groups,
        formerGroups,
        activeGroup,
        activePerson,
        setActivePerson,
        claimedPerson,
        isDeviceClaimed,
        isSwitcherUnlocked,
        isAdminConsoleUnlocked,
        claimProfile,
        unclaimDevice,
        lockSwitcher,
        logoutUser,
        setActiveTab,
        openTourGuide,
        openWhatsNewModal,
        showToast,
    } = useExpense();

    const { data: people = [] } = usePeople();
    const { isOnline, pendingCount, isSyncing } = useOfflineSync();
    const updateProfileMutation = useUpdateProfileMutation();

    const [isEditingProfile, setIsEditingProfile] = useState(false);
    const [nameDraft, setNameDraft] = useState('');
    const [upiDraft, setUpiDraft] = useState('');
    const [profileEditError, setProfileEditError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [reloadingType, setReloadingType] = useState<'reload' | 'hard' | null>(null);

    const [showSyncModal, setShowSyncModal] = useState(false);
    const [showSpendHistory, setShowSpendHistory] = useState(false);
    const [showUpiAutomationModal, setShowUpiAutomationModal] = useState(false);
    const [showNativeCurrencyPicker, setShowNativeCurrencyPicker] = useState(false);
    const [locationConsentState, setLocationConsentState] = useState<'granted' | 'denied' | 'unset'>(() =>
        getLocationConsent()
    );

    const nativeCurrency = normalizeCurrency(user?.nativeCurrency, 'INR');
    const nativeCurrencyMeta = getCurrencyMeta(nativeCurrency);

    const handleChangeNativeCurrency = async (nextCode: string) => {
        try {
            await updateProfileMutation.mutateAsync({ nativeCurrency: nextCode });
            triggerHaptic('success');
            showToast(`Native currency set to ${nextCode}`, 'currency_exchange');
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to update native currency', 'error');
        }
    };

    const handleToggleLocationConsent = () => {
        const next = locationConsentState === 'granted' ? 'denied' : 'granted';
        setLocationConsent(next);
        setLocationConsentState(next);
        triggerHaptic('light');
        showToast(
            next === 'granted'
                ? 'Travel GPS currency detection enabled'
                : 'GPS detection disabled (using IP/timezone fallback)',
            next === 'granted' ? 'my_location' : 'location_off'
        );
    };

    const groupsCount = groups.length + formerGroups.length;
    const canOpenAdminConsole =
        isAdminConsoleUnlocked ||
        isSwitcherUnlocked ||
        groups.some(
            (g) =>
                g.isOwner ||
                g.isRoomAdmin ||
                Boolean(user?.userId && g.createdByUserId === user.userId)
        );

    const handleBack = () => {
        triggerHaptic('light');
        setActiveTab('dashboard');
        pushTabPath('dashboard');
    };

    const handleStartEditProfile = () => {
        setNameDraft(user?.name || activePerson || '');
        setUpiDraft(user?.upiId || '');
        setProfileEditError(null);
        setIsEditingProfile(true);
    };

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        const cleanName = nameDraft.trim();
        if (cleanName.length < 2) {
            setProfileEditError('Display name must be at least 2 characters');
            return;
        }
        setProfileEditError(null);
        try {
            const result = await updateProfileMutation.mutateAsync({
                name: cleanName,
                upiId: upiDraft.trim() || null,
            });
            if (result?.user?.name) {
                setActivePerson(result.user.name);
            }
            setIsEditingProfile(false);
            triggerHaptic('success');
            showToast('Profile updated across your rooms!', 'check_circle');
        } catch (err) {
            setProfileEditError(
                err instanceof Error ? err.message : 'Failed to update profile'
            );
        }
    };

    const handleLogout = () => {
        triggerHaptic('medium');
        logoutUser();
        showToast('Signed out of your SplitNest account', 'lock');
    };

    const handleReloadAction = async (force: boolean) => {
        if (reloadingType !== null) return;
        triggerHaptic('medium');
        setReloadingType(force ? 'hard' : 'reload');
        try {
            await reloadApp(force);
        } catch {
            setReloadingType(null);
        }
    };

    const handleSwitchPerson = (person: string) => {
        triggerHaptic('light');
        setActivePerson(person);
        showToast(`Viewing as ${person}`, 'person');
    };

    const handleClaimAsDeviceOwner = async (person: string) => {
        setIsSubmitting(true);
        try {
            const result = await claimProfile(person);
            if (result.ok) {
                triggerHaptic('success');
                showToast(`Device bound to ${person}`, 'verified_user');
            } else {
                triggerHaptic('warning');
                showToast(result.message || 'Could not claim this profile', 'error');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleReleaseClaim = async () => {
        setIsSubmitting(true);
        try {
            const ok = await unclaimDevice();
            if (ok) {
                triggerHaptic('medium');
                showToast('Device claim released', 'lock_open');
            } else {
                triggerHaptic('warning');
                showToast('Failed to release device', 'error');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="flex flex-col w-full pb-12 space-y-5">
            {/* Page Header */}
            <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2.5 min-w-0">
                    <button
                        type="button"
                        onClick={handleBack}
                        aria-label="Back to Overview"
                        className="w-9 h-9 rounded-xl bg-surface-card border border-border-subtle hover:border-border-strong flex items-center justify-center text-on-surface cursor-pointer shrink-0 transition-colors"
                    >
                        <AppIcon name="arrow_back" className="text-[18px]" />
                    </button>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight font-headline truncate">
                            Profile &amp; Settings
                        </h1>
                        <p className="text-xs text-on-surface-variant truncate">
                            Account, preferences, sync &amp; app controls
                        </p>
                    </div>
                </div>

                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-[10px] font-mono font-bold shrink-0">
                    <img
                        src="/pwa-192x192.png"
                        alt="SplitNest"
                        className="w-4 h-4 rounded-sm object-cover"
                    />
                    <span>v{APP_VERSION}</span>
                </span>
            </div>

            {/* Section 1: Account Hero Card */}
            {isAuthenticated && user && !isSwitcherUnlocked && (
                <section className="p-4 rounded-2xl bg-surface-card border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-3">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                            <Avatar name={activePerson || user.name || 'Member'} size="lg" />
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <h2 className="text-base font-bold text-on-surface truncate font-headline">
                                        {user.name || activePerson || 'Account'}
                                    </h2>
                                    <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary text-[9px] font-bold uppercase font-mono">
                                        {user.authProvider || 'pin'}
                                    </span>
                                </div>
                                {user.email && (
                                    <p className="text-[11px] text-on-surface-variant truncate">
                                        {user.email}
                                    </p>
                                )}
                                <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                                    {activeGroup
                                        ? `In "${activeGroup.name}" as ${activeGroup.myMemberName || activePerson}${activeGroup.isOwner ? ' (Owner)' : activeGroup.isReadOnly ? ' (Read-Only)' : ''}`
                                        : 'Join or create a room to track splits'}
                                </p>
                                {user.upiId && !isEditingProfile && (
                                    <p className="text-[11px] text-primary font-mono flex items-center gap-1 mt-1">
                                        <AppIcon name="account_balance_wallet" className="text-[13px]" />
                                        <span className="truncate">{user.upiId}</span>
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>

                    {!isEditingProfile ? (
                        <div className="flex items-center gap-2 pt-1">
                            <button
                                type="button"
                                onClick={handleStartEditProfile}
                                className="flex-1 h-9 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                            >
                                <AppIcon name="edit" className="text-[15px] text-primary" />
                                <span>Edit Profile &amp; UPI</span>
                            </button>
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="h-9 px-3.5 rounded-xl bg-error/10 hover:bg-error/15 text-error text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
                            >
                                <AppIcon name="logout" className="text-[15px]" />
                                <span>Sign Out</span>
                            </button>
                        </div>
                    ) : (
                        <form
                            onSubmit={handleSaveProfile}
                            className="pt-3 border-t border-outline-variant/20 space-y-2.5"
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                                    <AppIcon name="badge" className="text-[15px] text-primary" />
                                    <span>Update Profile Info</span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setIsEditingProfile(false)}
                                    className="text-[11px] font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
                                >
                                    Cancel
                                </button>
                            </div>

                            <div>
                                <label className="block text-[10px] font-semibold text-on-surface-variant mb-1">
                                    Display Name
                                </label>
                                <input
                                    type="text"
                                    value={nameDraft}
                                    onChange={(e) => setNameDraft(e.target.value)}
                                    placeholder="Your name (supports emojis)"
                                    maxLength={40}
                                    required
                                    className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant/35 focus:border-primary text-xs text-on-surface outline-none"
                                />
                            </div>

                            <div>
                                <label className="block text-[10px] font-semibold text-on-surface-variant mb-1">
                                    Default UPI ID (optional)
                                </label>
                                <input
                                    type="text"
                                    value={upiDraft}
                                    onChange={(e) => setUpiDraft(e.target.value)}
                                    placeholder="e.g. yourname@okicici"
                                    maxLength={80}
                                    className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant/35 focus:border-primary text-xs font-mono text-on-surface outline-none"
                                />
                            </div>

                            {profileEditError && (
                                <p className="text-[11px] text-error font-medium">{profileEditError}</p>
                            )}

                            <button
                                type="submit"
                                disabled={updateProfileMutation.isPending}
                                className="w-full h-9 rounded-xl bg-primary hover:bg-primary/90 text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                                {updateProfileMutation.isPending ? (
                                    <>
                                        <AppIcon name="progress_activity" className="text-[14px] animate-spin" />
                                        <span>Saving...</span>
                                    </>
                                ) : (
                                    <>
                                        <AppIcon name="check" className="text-[15px]" />
                                        <span>Save Changes</span>
                                    </>
                                )}
                            </button>
                        </form>
                    )}
                </section>
            )}

            {/* Admin Profile Switcher / Legacy Unauthenticated Switcher */}
            {(isSwitcherUnlocked || !isAuthenticated) && (
                <section className="p-4 rounded-2xl bg-surface-card border border-primary/25 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
                                <AppIcon name="admin_panel_settings" className="text-[18px]" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs font-bold text-primary truncate">
                                    {isSwitcherUnlocked ? 'Admin Profile Switcher' : 'Member Profile Switcher'}
                                </p>
                                <p className="text-[11px] text-on-surface-variant truncate">
                                    Active viewer: {activePerson}
                                </p>
                            </div>
                        </div>
                        {isSwitcherUnlocked && (
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic('light');
                                    lockSwitcher();
                                    showToast('Admin mode locked', 'lock');
                                }}
                                className="h-8 px-2.5 rounded-xl bg-primary/12 text-primary text-[11px] font-bold cursor-pointer shrink-0"
                            >
                                Lock Admin
                            </button>
                        )}
                    </div>

                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                        {people.map((person) => {
                            const isSelected = person === activePerson;
                            const isClaimedTarget = claimedPerson === person;
                            return (
                                <div
                                    key={person}
                                    className={`flex items-center justify-between p-2 rounded-xl border transition-colors ${
                                        isSelected
                                            ? 'bg-primary/10 border-primary/35'
                                            : 'bg-surface-container-lowest border-outline-variant/25'
                                    }`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleSwitchPerson(person)}
                                        className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                                    >
                                        <Avatar name={person} size="sm" />
                                        <span className="text-xs font-semibold text-on-surface truncate">
                                            {person}
                                        </span>
                                        {isClaimedTarget && (
                                            <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-secondary/15 text-secondary font-bold">
                                                Bound
                                            </span>
                                        )}
                                    </button>
                                    {!isClaimedTarget && (
                                        <button
                                            type="button"
                                            disabled={isSubmitting}
                                            onClick={() => void handleClaimAsDeviceOwner(person)}
                                            className="px-2 py-1 rounded-lg bg-surface-container hover:bg-primary/15 text-[10px] font-semibold text-on-surface-variant hover:text-primary cursor-pointer disabled:opacity-50"
                                        >
                                            Bind Device
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {isDeviceClaimed && (
                        <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => void handleReleaseClaim()}
                            className="w-full h-9 rounded-xl bg-error/10 hover:bg-error/15 text-error text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                            Release Device Claim ({claimedPerson})
                        </button>
                    )}
                </section>
            )}

            {/* Section 2: Workspaces & Ledgers */}
            <div className="space-y-1.5">
                <h2 className="text-xs font-semibold text-on-surface-variant px-1">
                    Workspaces &amp; history
                </h2>
                <div className="rounded-2xl bg-surface-card border border-border-subtle overflow-hidden divide-y divide-outline-variant/15 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                    <SettingsRow
                        icon="account_balance_wallet"
                        title="Personal Ledger (All Rooms)"
                        subtitle="Cross-room spending, custom categories & keywords"
                        onClick={() => {
                            setActiveTab('personal');
                            pushTabPath('personal');
                        }}
                    />
                    <SettingsRow
                        icon="meeting_room"
                        iconBgClass="bg-secondary/10"
                        iconTextClass="text-secondary"
                        title="Rooms & Invites"
                        subtitle={
                            activeGroup
                                ? `Active: ${activeGroup.name}`
                                : 'Create or join a shared room'
                        }
                        rightText={`${groupsCount}`}
                        onClick={() => {
                            setActiveTab('groups');
                            pushTabPath('groups');
                        }}
                    />
                    <SettingsRow
                        icon="calendar_month"
                        title="Month-wise Spend History"
                        subtitle="Check monthly totals and category breakdowns"
                        onClick={() => setShowSpendHistory(true)}
                    />
                </div>
            </div>

            {/* Section 3: Alerts, Sync & Automation */}
            <div className="space-y-1.5">
                <h2 className="text-xs font-semibold text-on-surface-variant px-1">
                    Notifications &amp; automation
                </h2>
                <div className="rounded-2xl bg-surface-card border border-border-subtle overflow-hidden divide-y divide-outline-variant/15 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                    <div className="px-3.5 py-2.5">
                        <ProfilePushControl
                            claimedPerson={claimedPerson}
                            showToast={showToast}
                        />
                    </div>
                    <SettingsRow
                        icon="currency_exchange"
                        title="Native Currency"
                        subtitle="Home currency used for converted totals & pocket tracking"
                        rightText={`${nativeCurrencyMeta.flag} ${nativeCurrencyMeta.code}`}
                        onClick={() => setShowNativeCurrencyPicker(true)}
                    />
                    <SettingsRow
                        icon={locationConsentState === 'granted' ? 'my_location' : 'location_off'}
                        title="Travel Location Detection"
                        subtitle={
                            locationConsentState === 'granted'
                                ? 'GPS + IP country detection active when travelling'
                                : 'Tap to enable GPS currency detection (coordinates never stored)'
                        }
                        rightText={locationConsentState === 'granted' ? 'GPS On' : 'IP / TZ'}
                        onClick={handleToggleLocationConsent}
                    />
                    <SettingsRow
                        icon="bolt"
                        title="UPI & Shortcuts Automation"
                        subtitle="Auto-log payments from GPay, PhonePe, Paytm"
                        onClick={() => setShowUpiAutomationModal(true)}
                    />
                    <SettingsRow
                        icon={!isOnline ? 'cloud_off' : isSyncing ? 'sync' : 'cloud_done'}
                        iconBgClass={!isOnline ? 'bg-tertiary/15' : 'bg-primary/10'}
                        iconTextClass={!isOnline ? 'text-tertiary' : 'text-primary'}
                        title="Offline Sync Queue"
                        subtitle={
                            !isOnline
                                ? 'Currently offline — pending changes saved locally'
                                : pendingCount > 0
                                  ? `${pendingCount} item(s) waiting to sync`
                                  : 'All transactions synced with server'
                        }
                        rightText={pendingCount > 0 ? `${pendingCount}` : 'Synced'}
                        onClick={() => setShowSyncModal(true)}
                    />
                </div>
            </div>

            {/* Section 4: Guides, Admin & Legal */}
            <div className="space-y-1.5">
                <h2 className="text-xs font-semibold text-on-surface-variant px-1">
                    Guides &amp; app info
                </h2>
                <div className="rounded-2xl bg-surface-card border border-border-subtle overflow-hidden divide-y divide-outline-variant/15 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                    <SettingsRow
                        icon="auto_awesome"
                        title={`What's New in v${APP_VERSION}`}
                        subtitle="Paper-ledger UI highlights & 30s Overview tour"
                        onClick={openWhatsNewModal}
                    />
                    <SettingsRow
                        icon="explore"
                        title="App Guide & Section Tours"
                        subtitle="Interactive walkthroughs for every feature"
                        onClick={openTourGuide}
                    />
                    {canOpenAdminConsole && (
                        <SettingsRow
                            icon="shield_person"
                            title={
                                isAdminConsoleUnlocked || isSwitcherUnlocked
                                    ? 'Admin Console & Device Control'
                                    : 'Room Admin Console'
                            }
                            subtitle="Manage rooms, members, passcodes & devices"
                            onClick={() => {
                                setActiveTab('admin');
                                pushTabPath('admin');
                            }}
                        />
                    )}
                    <SettingsRow
                        icon="info"
                        title="About SplitNest"
                        subtitle={`Version v${APP_VERSION} · Capabilities & build details`}
                        onClick={() => {
                            setActiveTab('about');
                            pushTabPath('about');
                        }}
                    />
                    <SettingsRow
                        icon="policy"
                        title="Privacy Policy & Terms"
                        subtitle="Data handling and terms of service"
                        onClick={() => {
                            setActiveTab('privacy');
                            pushTabPath('privacy');
                        }}
                    />
                </div>
            </div>

            {/* Section 5: PWA Cache & Reload */}
            <div className="space-y-1.5">
                <h2 className="text-xs font-semibold text-on-surface-variant px-1">
                    App updates &amp; cache
                </h2>
                <div className="p-3.5 rounded-2xl bg-surface-card border border-border-subtle flex items-center justify-between gap-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                    <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface">
                            Refresh App Bundle
                        </p>
                        <p className="text-[10px] text-on-surface-variant truncate">
                            Claims &amp; offline queue stay preserved
                        </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            disabled={reloadingType !== null}
                            onClick={() => void handleReloadAction(false)}
                            className="h-8 px-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface border border-outline-variant/25 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Reload latest app bundle"
                        >
                            <AppIcon
                                name="refresh"
                                className={`text-[14px] text-secondary ${reloadingType === 'reload' ? 'animate-spin' : ''}`}
                            />
                            <span>Reload</span>
                        </button>
                        <button
                            type="button"
                            disabled={reloadingType !== null}
                            onClick={() => void handleReloadAction(true)}
                            className="h-8 px-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface border border-outline-variant/25 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Purge static cache and reload"
                        >
                            <AppIcon
                                name="restart_alt"
                                className={`text-[14px] text-secondary ${reloadingType === 'hard' ? 'animate-spin' : ''}`}
                            />
                            <span>Hard</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Modals */}
            <SyncStatusModal
                isOpen={showSyncModal}
                onClose={() => setShowSyncModal(false)}
            />
            <SpendHistoryModal
                isOpen={showSpendHistory}
                onClose={() => setShowSpendHistory(false)}
                initialPerson={activePerson}
                claimedPerson={claimedPerson}
            />
            <UPIAutomationModal
                isOpen={showUpiAutomationModal}
                onClose={() => setShowUpiAutomationModal(false)}
            />
            <CurrencyPickerSheet
                isOpen={showNativeCurrencyPicker}
                selectedCurrency={nativeCurrency}
                nativeCurrency={nativeCurrency}
                title="Choose Native Currency"
                onSelect={(code) => void handleChangeNativeCurrency(code)}
                onClose={() => setShowNativeCurrencyPicker(false)}
            />
        </div>
    );
};

export default ProfilePage;
