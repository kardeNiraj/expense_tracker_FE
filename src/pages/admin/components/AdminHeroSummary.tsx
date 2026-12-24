import React, { useId } from 'react';
import type { AdminDashboardSummary, AdminRoomSummary } from '../../../api/types';
import { AppIcon } from '../../../components';
import { formatCurrency } from '../../../utils/formatters';

interface AdminHeroSummaryProps {
    summary: AdminDashboardSummary;
    rooms?: AdminRoomSummary[];
    selectedScope: string;
    onSelectScope: (scope: string) => void;
    isBusy: boolean;
    onRefresh: () => void;
    onBulkLock: (locked: boolean) => void;
    onExitAdmin: () => void;
}

export const AdminHeroSummary: React.FC<AdminHeroSummaryProps> = ({
    summary,
    rooms = [],
    selectedScope,
    onSelectScope,
    isBusy,
    onRefresh,
    onBulkLock,
    onExitAdmin,
}) => {
    const scopeSelectId = useId();
    const allLocked =
        summary.totalPeople > 0 && summary.lockedPeopleCount >= summary.totalPeople;

    const isGlobal = summary.scope?.isGlobal ?? (selectedScope === 'ALL');
    const isGlobalAdmin = summary.isGlobalAdmin ?? true;

    return (
        <section className="space-y-3">
            {/* Compact Command Header */}
            <div className="bg-primary text-on-primary rounded-2xl p-4 shadow-xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[10px] font-mono uppercase tracking-[0.06em] text-primary-light block">
                            {isGlobalAdmin
                                ? 'Platform Super-Admin'
                                : `Trip Admin · ${rooms.length} ${rooms.length === 1 ? 'Room' : 'Rooms'}`}
                        </span>
                        <h1 className="font-headline text-xl font-bold text-on-primary leading-tight">
                            Admin Control Center
                        </h1>
                        <p className="text-[11px] text-primary-light/85 mt-0.5 truncate">
                            Room fleets, identity locks &amp; device controls
                        </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={onRefresh}
                            disabled={isBusy}
                            className="w-8.5 h-8.5 rounded-xl bg-on-primary/15 hover:bg-on-primary/25 text-on-primary flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
                            title="Refresh admin data"
                            aria-label="Refresh admin data"
                        >
                            <AppIcon name="refresh" className="text-[17px]" />
                        </button>
                        <button
                            type="button"
                            onClick={onExitAdmin}
                            className="h-8.5 px-2.5 rounded-xl bg-on-primary/15 hover:bg-on-primary/25 text-on-primary text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                            title="Lock admin mode and return to app"
                        >
                            <AppIcon name="lock" className="text-[14px]" />
                            <span>Exit</span>
                        </button>
                    </div>
                </div>

                {/* Unified Scope + Bulk Lock Strip */}
                <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0 h-9 flex items-center gap-1.5 bg-black/25 px-2.5 rounded-xl border border-on-primary/15">
                        <AppIcon name="public" className="text-primary-light text-[16px] shrink-0" />
                        <label htmlFor={scopeSelectId} className="sr-only">
                            Scope
                        </label>
                        <select
                            id={scopeSelectId}
                            value={selectedScope}
                            onChange={(e) => onSelectScope(e.target.value)}
                            className="bg-transparent text-xs font-semibold text-on-primary focus:outline-none cursor-pointer w-full min-w-0 truncate"
                        >
                            <option value="ALL" className="bg-dark-slate text-white">
                                {isGlobalAdmin ? `All Rooms (${rooms.length})` : `My Managed Rooms (${rooms.length})`}
                            </option>
                            {rooms.map((r) => (
                                <option key={r.groupId} value={r.groupId} className="bg-dark-slate text-white">
                                    {r.name} · {r.status}
                                </option>
                            ))}
                        </select>
                    </div>

                    <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onBulkLock(!allLocked)}
                        className={`h-9 px-3 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap ${
                            allLocked
                                ? 'bg-on-primary text-primary hover:bg-primary-fixed'
                                : 'bg-primary-light text-on-primary-fixed hover:bg-primary-fixed'
                        }`}
                        title={`${summary.lockedPeopleCount} of ${summary.totalPeople} identities locked`}
                    >
                        <AppIcon name={allLocked ? 'lock_open' : 'lock'} className="text-[14px]" />
                        <span>{allLocked ? 'Unlock All' : 'Lock All IDs'}</span>
                    </button>
                </div>
            </div>

            {/* Clean 2x2 Admin KPI Bento Grid */}
            <div className="grid grid-cols-2 gap-2">
                <div className="bg-surface-card border border-border-subtle rounded-2xl p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-0.5">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.04em] text-on-surface-variant block">
                        {isGlobal ? 'Platform Spend' : `${summary.scope?.groupName || 'Room'} Spend`}
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-on-surface">
                        {formatCurrency(summary.totalPlatformSpend ?? 0)}
                    </div>
                    <span className="text-[11px] text-on-surface-variant block truncate">
                        {formatCurrency(summary.totalInFlightDebt ?? 0)} unsettled
                    </span>
                </div>

                <div className="bg-surface-card border border-border-subtle rounded-2xl p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-0.5">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.04em] text-on-surface-variant block">
                        {isGlobal ? 'Rooms Fleet' : 'Room Status'}
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-on-surface">
                        {isGlobal ? (
                            <>
                                {summary.activeRooms ?? (rooms.length > 0 ? rooms.filter((r) => r.status === 'ACTIVE').length : 0)}
                                <span className="text-xs font-normal text-on-surface-variant ml-1">
                                    / {summary.totalRooms ?? rooms.length} active
                                </span>
                            </>
                        ) : (
                            <span className="text-lg">
                                {summary.scope?.roomStatus || 'ACTIVE'}
                            </span>
                        )}
                    </div>
                    <span className="text-[11px] text-on-surface-variant block truncate">
                        {isGlobal
                            ? `${summary.archivedRooms ?? 0} archived · ${summary.closedRooms ?? 0} closed`
                            : `${summary.scope?.claimedMemberCount ?? 0}/${summary.scope?.memberCount ?? 0} claimed · ${summary.scope?.ownerName || 'Owner'}`}
                    </span>
                </div>

                <div className="bg-surface-card border border-border-subtle rounded-2xl p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-0.5">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.04em] text-on-surface-variant block">
                        {isGlobal ? 'Devices' : 'Room Devices'}
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-on-surface">
                        {summary.activeDevices}
                        <span className="text-xs font-normal text-on-surface-variant ml-1">
                            / {summary.totalDevices} active
                        </span>
                    </div>
                    <span className="text-[11px] text-on-surface-variant block truncate">
                        {summary.blockedDevices > 0
                            ? `${summary.idleDevices ?? 0} idle · ${summary.blockedDevices} blocked`
                            : `${summary.idleDevices ?? 0} idle · ${summary.dormantDevices ?? 0} dormant`}
                    </span>
                </div>

                <div className="bg-surface-card border border-border-subtle rounded-2xl p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-0.5">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.04em] text-on-surface-variant block">
                        Identity Locks
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-on-surface">
                        {summary.lockedPeopleCount}
                        <span className="text-xs font-normal text-on-surface-variant ml-1">
                            / {summary.totalPeople} locked
                        </span>
                    </div>
                    <span
                        className={`text-[11px] block truncate ${
                            summary.pendingApprovalsCount > 0
                                ? 'text-status-pending-text font-semibold'
                                : 'text-on-surface-variant'
                        }`}
                    >
                        {summary.pendingApprovalsCount > 0
                            ? `${summary.pendingApprovalsCount} approval${summary.pendingApprovalsCount === 1 ? '' : 's'} pending`
                            : `${summary.claimedDevices} claimed devices`}
                    </span>
                </div>
            </div>
        </section>
    );
};

export default AdminHeroSummary;

