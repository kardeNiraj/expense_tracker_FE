import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
    deleteAdminRoomApi,
    groupQueryKeys,
    setBulkPersonLocksApi,
    setPersonLockApi,
    updateAdminDeviceApi,
    useAdminDashboard,
    usePeople,
} from '../../api';
import type { AdminRoomSummary, AdminUpdateDevicePayload } from '../../api';
import { useExpense } from '../../context';
import { triggerHaptic } from '../../utils/haptics';
import { useBodyScrollLock } from '../../utils/scrollLock';
import { formatCurrency } from '../../utils/formatters';
import { AdminAccessGate } from './components/AdminAccessGate';
import { AdminHeroSummary } from './components/AdminHeroSummary';
import { AdminPushCard } from './components/AdminPushCard';
import { AdminBroadcastCard } from './components/AdminBroadcastCard';
import { PendingApprovalsCard } from './components/PendingApprovalsCard';
import { RoomRegistryCard } from './components/RoomRegistryCard';
import { PersonClaimsOverviewCard } from './components/PersonClaimsOverviewCard';
import { DeviceRegistryCard } from './components/DeviceRegistryCard';
import { SecurityAuditCard } from './components/SecurityAuditCard';
import { AdminSkeleton, AppIcon, SlidingTabs, type SlidingTabOption } from '../../components';

type AdminSectionTab = 'rooms' | 'members' | 'devices' | 'audit';

export const AdminPage: React.FC = () => {
    const {
        user,
        isAdminConsoleUnlocked,
        currentDeviceId,
        activeGroupId,
        setActiveGroupId,
        lockSwitcher,
        refreshDeviceStatus,
        refreshAuthAndGroups,
        showToast,
    } = useExpense();
    const queryClient = useQueryClient();

    const [selectedScope, setSelectedScope] = useState<string>('ALL');
    const [activeSection, setActiveSection] = useState<AdminSectionTab>('rooms');
    const [roomToDelete, setRoomToDelete] = useState<AdminRoomSummary | null>(null);
    const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
    const [isDeletingRoom, setIsDeletingRoom] = useState(false);
    useBodyScrollLock(Boolean(roomToDelete));

    const { data: people = [] } = usePeople(
        false,
        selectedScope === 'ALL' ? undefined : selectedScope
    );
    const {
        data: dashboard,
        isLoading,
        isFetching,
        isError,
        error,
        refetch,
    } = useAdminDashboard(isAdminConsoleUnlocked, false, selectedScope);

    const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);
    const [busyPerson, setBusyPerson] = useState<string | null>(null);
    const [isBulkBusy, setIsBulkBusy] = useState(false);

    if (!isAdminConsoleUnlocked) {
        return <AdminAccessGate />;
    }

    const invalidateAdminAndDevice = async () => {
        await Promise.allSettled([
            queryClient.invalidateQueries({ queryKey: ['admin'] }),
            refreshDeviceStatus(),
        ]);
        await refetch();
    };

    const handleRefresh = async () => {
        triggerHaptic('light');
        await refetch();
        showToast('Admin telemetry refreshed', 'sync');
    };

    const handleUpdateDevice = async (
        deviceId: string,
        updates: AdminUpdateDevicePayload
    ) => {
        setBusyDeviceId(deviceId);
        try {
            await updateAdminDeviceApi(deviceId, updates, selectedScope);
            triggerHaptic('success');
            await invalidateAdminAndDevice();
            showToast('Device rule updated', 'verified_user');
        } catch (err) {
            triggerHaptic('warning');
            showToast(
                err instanceof Error ? err.message : 'Failed to update device',
                'error'
            );
        } finally {
            setBusyDeviceId(null);
        }
    };

    const handleToggleLock = async (person: string, locked: boolean) => {
        setBusyPerson(person);
        try {
            await setPersonLockApi(person, locked, selectedScope);
            triggerHaptic('medium');
            await invalidateAdminAndDevice();
            showToast(
                `${person}'s identity ${locked ? 'locked' : 'unlocked'}`,
                locked ? 'lock' : 'lock_open'
            );
        } catch (err) {
            triggerHaptic('warning');
            showToast(
                err instanceof Error ? err.message : 'Failed to update claim lock',
                'error'
            );
        } finally {
            setBusyPerson(null);
        }
    };

    const handleBulkLock = async (locked: boolean) => {
        setIsBulkBusy(true);
        try {
            const scopedPeople =
                selectedScope === 'ALL'
                    ? (dashboard?.personDeviceStats || []).map((s) => s.person)
                    : Array.from(
                          new Set([
                              ...people,
                              ...(dashboard?.personDeviceStats || []).map((s) => s.person),
                          ])
                      );
            await setBulkPersonLocksApi(locked, scopedPeople, selectedScope);
            triggerHaptic('success');
            await invalidateAdminAndDevice();
            showToast(
                locked
                    ? 'All member identities locked for new devices'
                    : 'All member identities unlocked',
                locked ? 'lock' : 'lock_open'
            );
        } catch (err) {
            triggerHaptic('warning');
            showToast(
                err instanceof Error ? err.message : 'Failed to update bulk locks',
                'error'
            );
        } finally {
            setIsBulkBusy(false);
        }
    };

    const handleExitAdmin = () => {
        triggerHaptic('light');
        queryClient.removeQueries({ queryKey: ['admin'] });
        lockSwitcher();
        showToast('Exited Admin Console', 'lock');
    };

    const handleConfirmDeleteRoom = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!roomToDelete || isDeletingRoom) return;
        if (deleteConfirmInput.trim() !== roomToDelete.name.trim()) return;

        setIsDeletingRoom(true);
        try {
            const deletedId = roomToDelete.groupId;
            const deletedName = roomToDelete.name;
            await deleteAdminRoomApi(deletedId);
            triggerHaptic('success');

            if (selectedScope === deletedId) {
                setSelectedScope('ALL');
            }
            if (activeGroupId === deletedId) {
                setActiveGroupId(null);
            }

            setRoomToDelete(null);
            setDeleteConfirmInput('');

            await Promise.allSettled([
                queryClient.invalidateQueries({ queryKey: ['admin'] }),
                queryClient.invalidateQueries({ queryKey: groupQueryKeys.all() }),
                queryClient.invalidateQueries({ queryKey: ['splits'] }),
                queryClient.invalidateQueries({ queryKey: ['spendings'] }),
                queryClient.invalidateQueries({ queryKey: ['people'] }),
                queryClient.invalidateQueries({ queryKey: ['analytics'] }),
                queryClient.invalidateQueries({ queryKey: ['trip-info'] }),
                refreshAuthAndGroups(),
                refreshDeviceStatus(),
            ]);

            showToast(`Room "${deletedName}" permanently deleted`, 'delete_forever');
        } catch (err) {
            triggerHaptic('warning');
            showToast(
                err instanceof Error ? err.message : 'Failed to delete room permanently',
                'error'
            );
        } finally {
            setIsDeletingRoom(false);
        }
    };

    if (isLoading && !dashboard) {
        return <AdminSkeleton />;
    }

    if (isError && !dashboard) {
        return (
            <div className="pt-4">
                <div className="bg-surface-card border border-negative/30 rounded-3xl p-6 text-center space-y-3">
                    <AppIcon name="gpp_maybe" className="text-negative text-[36px]" />
                    <h2 className="headline-md text-on-surface">
                        Could not load Admin Console
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                        {error instanceof Error ? error.message : 'Unauthorized or network error'}
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={() => void refetch()}
                            className="h-10 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
                        >
                            Retry
                        </button>
                        <button
                            type="button"
                            onClick={handleExitAdmin}
                            className="h-10 px-4 rounded-xl bg-surface-card-subtle text-on-surface text-xs font-semibold cursor-pointer"
                        >
                            Exit Admin
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (!dashboard) return null;

    const allKnownPeople = Array.from(
        new Set([
            ...(selectedScope !== 'ALL' ? people : []),
            ...dashboard.personDeviceStats.map((s) => s.person),
        ])
    );
    const hasRooms = Boolean(dashboard.rooms && dashboard.rooms.length > 0);
    const effectiveSection: AdminSectionTab =
        !hasRooms && activeSection === 'rooms' ? 'members' : activeSection;

    const sectionTabs: SlidingTabOption<AdminSectionTab>[] = [
        ...(hasRooms
            ? [
                  {
                      id: 'rooms' as const,
                      label: 'Rooms',
                      badge: dashboard.rooms!.length,
                  },
              ]
            : []),
        {
            id: 'members',
            label: 'Members',
            badge: dashboard.personDeviceStats.length,
        },
        {
            id: 'devices',
            label: 'Devices',
            badge: dashboard.devices.length,
        },
        {
            id: 'audit',
            label: 'Audit',
            badge: dashboard.recentEvents.length,
        },
    ];

    return (
        <div className="space-y-3.5 pb-6">
            <AdminHeroSummary
                summary={dashboard.summary}
                rooms={dashboard.rooms}
                selectedScope={selectedScope}
                onSelectScope={(scope) => {
                    triggerHaptic('selection');
                    setSelectedScope(scope);
                }}
                isBusy={isFetching || isBulkBusy}
                onRefresh={() => void handleRefresh()}
                onBulkLock={(locked) => void handleBulkLock(locked)}
                onExitAdmin={handleExitAdmin}
            />

            {/* Urgent Pending Approvals (only when needed) */}
            <PendingApprovalsCard
                pendingApprovals={dashboard.pendingApprovals}
                busyDeviceId={busyDeviceId}
                onUpdateDevice={(id, updates) => void handleUpdateDevice(id, updates)}
            />

            <AdminPushCard />

            <AdminBroadcastCard
                selectedScope={selectedScope}
                scopeRoomName={
                    dashboard.rooms?.find((r) => r.groupId === selectedScope)?.name ||
                    dashboard.summary?.scope?.groupName ||
                    undefined
                }
                isGlobalAdmin={dashboard.summary?.isGlobalAdmin ?? true}
            />

            {/* Organized Admin Sections */}
            <SlidingTabs
                ariaLabel="Admin console sections"
                size="sm"
                rounded="2xl"
                options={sectionTabs}
                value={effectiveSection}
                onChange={setActiveSection}
            />

            {effectiveSection === 'rooms' && hasRooms && (
                <RoomRegistryCard
                    rooms={dashboard.rooms!}
                    selectedGroupId={selectedScope}
                    onSelectRoom={(groupId) => {
                        triggerHaptic('selection');
                        setSelectedScope(groupId);
                    }}
                    onDeleteRoom={(room) => {
                        triggerHaptic('medium');
                        setDeleteConfirmInput('');
                        setRoomToDelete(room);
                    }}
                />
            )}

            {effectiveSection === 'members' && (
                <PersonClaimsOverviewCard
                    stats={dashboard.personDeviceStats}
                    currentDeviceId={currentDeviceId}
                    busyPerson={busyPerson}
                    busyDeviceId={busyDeviceId}
                    nativeCurrency={user?.nativeCurrency || 'INR'}
                    onToggleLock={(person, locked) => void handleToggleLock(person, locked)}
                    onUpdateDevice={(id, updates) => void handleUpdateDevice(id, updates)}
                />
            )}

            {effectiveSection === 'devices' && (
                <DeviceRegistryCard
                    devices={dashboard.devices}
                    personStats={dashboard.personDeviceStats}
                    people={allKnownPeople}
                    currentDeviceId={currentDeviceId}
                    busyDeviceId={busyDeviceId}
                    onUpdateDevice={(id, updates) => void handleUpdateDevice(id, updates)}
                />
            )}

            {effectiveSection === 'audit' && (
                <SecurityAuditCard events={dashboard.recentEvents} />
            )}

            {/* Permanent Room Delete Confirmation Modal */}
            {roomToDelete && (
                <div
                    className="fixed inset-0 z-70 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
                    onClick={() => !isDeletingRoom && setRoomToDelete(null)}
                >
                    <form
                        onSubmit={(e) => void handleConfirmDeleteRoom(e)}
                        className="w-full max-w-sm bg-surface-card border-t sm:border border-negative/30 rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl space-y-4 text-on-surface"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start gap-3">
                            <div className="w-11 h-11 rounded-2xl bg-error-container text-negative flex items-center justify-center shrink-0">
                                <AppIcon name="delete_forever" className="text-[24px]" />
                            </div>
                            <div className="min-w-0">
                                <h3 className="font-headline font-bold text-base text-on-surface">
                                    Delete Room Permanently?
                                </h3>
                                <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                                    This permanently erases <strong className="text-on-surface">{roomToDelete.name}</strong> along with all its expenses, splits, invites, and locks. Your personal IOU ledger stays intact.
                                </p>
                            </div>
                        </div>

                        <div className="p-3 rounded-xl bg-error-container/35 border border-negative/25 text-[11px] font-mono text-on-surface space-y-0.5">
                            <div>Members: {roomToDelete.memberCount}</div>
                            <div>Total Spend: {formatCurrency(roomToDelete.totalSpend, user?.nativeCurrency || 'INR')}</div>
                            {roomToDelete.pendingSettlementsAmount > 0 && (
                                <div className="text-negative font-bold">
                                    Unsettled Debt: {formatCurrency(roomToDelete.pendingSettlementsAmount, user?.nativeCurrency || 'INR')}
                                </div>
                            )}
                        </div>

                        <div>
                            <label className="text-xs font-semibold text-on-surface-variant block mb-1.5">
                                Type <strong className="text-on-surface select-all">{roomToDelete.name}</strong> to confirm:
                            </label>
                            <input
                                type="text"
                                value={deleteConfirmInput}
                                onChange={(e) => setDeleteConfirmInput(e.target.value)}
                                placeholder={roomToDelete.name}
                                autoFocus
                                className="w-full h-10 px-3 rounded-xl bg-surface-card-subtle border border-border-strong text-sm text-on-surface focus:border-negative focus:outline-none"
                            />
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                            <button
                                type="button"
                                disabled={isDeletingRoom}
                                onClick={() => setRoomToDelete(null)}
                                className="flex-1 h-10 rounded-xl bg-surface-card-subtle hover:bg-surface-container text-on-surface font-semibold text-xs cursor-pointer disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={
                                    isDeletingRoom ||
                                    deleteConfirmInput.trim() !== roomToDelete.name.trim()
                                }
                                className="flex-1 h-10 rounded-xl bg-negative hover:bg-negative/90 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 transition-opacity"
                            >
                                <AppIcon name="delete_forever" className="text-[16px]" />
                                <span>{isDeletingRoom ? 'Deleting...' : 'Delete Room'}</span>
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default AdminPage;

