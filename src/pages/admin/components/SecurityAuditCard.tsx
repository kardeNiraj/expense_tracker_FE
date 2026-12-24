import React, { useMemo } from 'react';
import type { AdminRecentEvent } from '../../../api/types';

interface SecurityAuditCardProps {
    events: AdminRecentEvent[];
}

function getActionBadgeClass(action: string): string {
    const upper = action.toUpperCase();
    if (upper.includes('BLOCKED') || upper.includes('REJECTED') || upper.includes('REVOKED')) {
        return 'bg-error-container text-negative';
    }
    if (upper.includes('REQUESTED') || upper.includes('UNCLAIMED')) {
        return 'bg-status-pending-bg text-status-pending-text';
    }
    if (upper.includes('APPROVED') || upper.includes('CLAIMED') || upper.includes('UNBLOCKED')) {
        return 'bg-status-settled-bg text-status-settled-text';
    }
    return 'bg-status-awaiting-bg text-status-awaiting-text';
}

export const SecurityAuditCard: React.FC<SecurityAuditCardProps> = ({ events }) => {
    const keyedEvents = useMemo(() => {
        const seen = new Map<string, number>();
        return events.map((ev) => {
            const baseKey =
                ev.id || `${ev.deviceId}-${ev.at}-${ev.action}-${ev.person || 'none'}`;
            const count = (seen.get(baseKey) || 0) + 1;
            seen.set(baseKey, count);
            const rowKey = count === 1 ? baseKey : `${baseKey}#${count}`;
            return { rowKey, ev };
        });
    }, [events]);

    return (
        <section className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="font-headline font-bold text-sm text-on-surface">
                    Security &amp; Claim Audit Log
                </h2>
                <span className="text-[11px] font-mono text-on-surface-variant">
                    {keyedEvents.length} events
                </span>
            </div>

            {keyedEvents.length === 0 ? (
                <div className="bg-surface-card border border-border-subtle rounded-2xl p-6 text-xs text-on-surface-variant text-center">
                    No security audit events recorded yet.
                </div>
            ) : (
                <div className="bg-surface-card border border-border-subtle rounded-2xl divide-y divide-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] max-h-96 overflow-y-auto">
                    {keyedEvents.map(({ rowKey, ev }) => (
                        <div
                            key={rowKey}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold font-mono ${getActionBadgeClass(
                                            ev.action
                                        )}`}
                                    >
                                        {ev.action}
                                    </span>
                                    {ev.person && (
                                        <span className="text-xs font-semibold text-on-surface">
                                            {ev.person}
                                        </span>
                                    )}
                                </div>
                                <span className="text-[11px] text-on-surface-variant block mt-0.5 truncate">
                                    {ev.label || ev.platform || 'Device'} (#{ev.deviceId.slice(-6)}) · by {ev.by}
                                </span>
                            </div>

                            <span className="text-[10px] font-mono tabular-nums text-on-surface-variant shrink-0">
                                {ev.at}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
};

export default SecurityAuditCard;
