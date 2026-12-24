import React from 'react';
import type { AdminDeviceRecord, AdminUpdateDevicePayload } from '../../../api/types';
import { AppIcon } from '../../../components';

interface PendingApprovalsCardProps {
    pendingApprovals: AdminDeviceRecord[];
    busyDeviceId: string | null;
    onUpdateDevice: (deviceId: string, updates: AdminUpdateDevicePayload) => void;
}

export const PendingApprovalsCard: React.FC<PendingApprovalsCardProps> = ({
    pendingApprovals,
    busyDeviceId,
    onUpdateDevice,
}) => {
    if (pendingApprovals.length === 0) return null;

    return (
        <section className="bg-surface-card border border-status-pending-text/40 rounded-2xl p-3.5 space-y-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-tertiary shrink-0" />
                    <h2 className="font-headline font-bold text-sm text-on-surface truncate">
                        Pending Device Approvals
                    </h2>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-status-pending-bg text-status-pending-text text-[10px] font-mono font-bold shrink-0">
                    {pendingApprovals.length} pending
                </span>
            </div>

            <div className="space-y-2">
                {pendingApprovals.map((dev) => {
                    const isBusy = busyDeviceId === dev.deviceId;
                    const shortId = dev.deviceId.slice(-8);

                    return (
                        <div
                            key={dev.deviceId}
                            className="p-3 rounded-xl bg-status-pending-bg/20 border border-status-pending-text/25 space-y-2.5"
                        >
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-semibold text-sm text-on-surface">
                                            {dev.pendingPerson}
                                        </span>
                                        <span className="text-[11px] font-mono text-on-surface-variant">
                                            #{shortId}
                                        </span>
                                        {dev.pendingGroupName && (
                                            <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-semibold">
                                                {dev.pendingGroupName}
                                            </span>
                                        )}
                                    </div>
                                    <span className="text-[11px] text-on-surface-variant block mt-0.5 truncate">
                                        {dev.platform || 'Unknown OS'} · {dev.lastSeenAt || 'recently'}
                                    </span>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                        onUpdateDevice(dev.deviceId, { approvePending: true })
                                    }
                                    className="flex-1 h-8.5 px-3 rounded-lg bg-primary text-on-primary text-xs font-bold hover:bg-primary-dark cursor-pointer transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
                                >
                                    <AppIcon name="check" className="text-[15px]" />
                                    <span>Approve</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                        onUpdateDevice(dev.deviceId, { rejectPending: true })
                                    }
                                    className="h-8.5 px-3 rounded-lg bg-surface-card text-on-surface-variant hover:text-on-surface text-xs font-semibold border border-border-subtle cursor-pointer transition-colors disabled:opacity-50"
                                >
                                    Reject
                                </button>
                                <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                        onUpdateDevice(dev.deviceId, {
                                            status: 'BLOCKED',
                                            rejectPending: true,
                                        })
                                    }
                                    className="w-8.5 h-8.5 rounded-lg bg-error-container text-negative hover:bg-error-container/80 cursor-pointer transition-colors disabled:opacity-50 flex items-center justify-center shrink-0"
                                    title={`Block device #${shortId}`}
                                    aria-label={`Block device #${shortId}`}
                                >
                                    <AppIcon name="block" className="text-[16px]" />
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

export default PendingApprovalsCard;

