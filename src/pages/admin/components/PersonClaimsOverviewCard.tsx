import React, { useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { AppIcon } from '../../../components';
import { formatCurrency } from '../../../utils/formatters';
import type { AdminPersonStat, AdminUpdateDevicePayload } from '../../../api/types';

interface PersonClaimsOverviewCardProps {
    stats: AdminPersonStat[];
    currentDeviceId: string;
    busyPerson: string | null;
    busyDeviceId: string | null;
    nativeCurrency?: string;
    onToggleLock: (person: string, locked: boolean) => void;
    onUpdateDevice: (deviceId: string, updates: AdminUpdateDevicePayload) => void;
}

export const PersonClaimsOverviewCard: React.FC<PersonClaimsOverviewCardProps> = ({
    stats,
    currentDeviceId,
    busyPerson,
    busyDeviceId,
    nativeCurrency = 'INR',
    onToggleLock,
    onUpdateDevice,
}) => {
    const [expandedPerson, setExpandedPerson] = useState<string | null>(null);

    return (
        <section className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="font-headline font-bold text-sm text-on-surface">
                    Member Claims &amp; Locks
                </h2>
                <span className="text-[11px] font-mono text-on-surface-variant">
                    {stats.length} members
                </span>
            </div>

            <div className="space-y-2">
                {stats.map((stat) => {
                    const isExpanded = expandedPerson === stat.person;
                    const isLockBusy = busyPerson === stat.person;

                    const summaryMeta = [
                        `${stat.activeDeviceCount} ${stat.activeDeviceCount === 1 ? 'device' : 'devices'}`,
                        formatCurrency(Math.round(stat.trueSpend), nativeCurrency),
                        stat.blockedForPersonCount > 0 ? `${stat.blockedForPersonCount} blocked` : null,
                    ]
                        .filter(Boolean)
                        .join(' · ');

                    return (
                        <div
                            key={stat.person}
                            className={`rounded-2xl border p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-colors ${
                                stat.isMultiDevice
                                    ? 'bg-status-pending-bg/15 border-tertiary/40'
                                    : 'bg-surface-card border-border-subtle'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setExpandedPerson(isExpanded ? null : stat.person)
                                    }
                                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                    <Avatar name={stat.person} size="sm" />
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                            <span className="font-semibold text-[14px] text-on-surface truncate">
                                                {stat.person}
                                            </span>
                                            {stat.isMultiDevice && (
                                                <span className="px-1.5 py-0.5 rounded-md bg-error-container text-negative text-[10px] font-mono font-bold shrink-0">
                                                    Multi
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-[11px] text-on-surface-variant font-mono tabular-nums block truncate">
                                            {summaryMeta}
                                        </span>
                                    </div>
                                </button>

                                <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        disabled={isLockBusy}
                                        onClick={() => onToggleLock(stat.person, !stat.isLocked)}
                                        className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                                            stat.isLocked
                                                ? 'bg-primary text-on-primary'
                                                : 'bg-surface-card-subtle border border-border-subtle text-on-surface-variant hover:text-on-surface'
                                        }`}
                                        title={
                                            stat.isLocked
                                                ? 'Unlock new claims for this person'
                                                : 'Lock new claims for this person'
                                        }
                                    >
                                        <AppIcon name={stat.isLocked ? 'lock' : 'lock_open'} className="text-[14px]" />
                                        <span>{stat.isLocked ? 'Locked' : 'Open'}</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() =>
                                            setExpandedPerson(isExpanded ? null : stat.person)
                                        }
                                        className="w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-card-subtle flex items-center justify-center cursor-pointer transition-colors"
                                        aria-label={`Inspect devices for ${stat.person}`}
                                    >
                                        <AppIcon name={isExpanded ? 'expand_less' : 'expand_more'} className="text-[18px]" />
                                    </button>
                                </div>
                            </div>

                            {isExpanded && (
                                <div className="mt-2.5 pt-2.5 border-t border-border-subtle space-y-2">
                                    {stat.devices.length === 0 ? (
                                        <p className="text-[11px] text-on-surface-variant px-1">
                                            No devices claiming {stat.person}.
                                        </p>
                                    ) : (
                                        stat.devices.map((dev) => {
                                            const isSelf = dev.deviceId === currentDeviceId;
                                            const isDevBusy = busyDeviceId === dev.deviceId;
                                            const shortId = dev.deviceId.slice(-8);

                                            return (
                                                <div
                                                    key={dev.deviceId}
                                                    className="p-2.5 rounded-xl bg-surface-canvas border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="text-xs font-semibold text-on-surface truncate">
                                                                {dev.label || dev.platform || 'Device'}
                                                            </span>
                                                            <span className="text-[10px] font-mono text-on-surface-variant">
                                                                #{shortId}
                                                            </span>
                                                            {isSelf && (
                                                                <span className="px-1.5 py-0.5 rounded bg-status-settled-bg text-status-settled-text text-[9px] font-mono font-bold">
                                                                    YOU
                                                                </span>
                                                            )}
                                                            <span className="text-[10px] font-mono text-on-surface-variant uppercase">
                                                                · {dev.status}
                                                            </span>
                                                        </div>
                                                        <span className="text-[10px] text-on-surface-variant block mt-0.5">
                                                            {dev.platform || 'Unknown OS'} · {dev.lastSeenAt || 'N/A'}
                                                        </span>
                                                    </div>

                                                    {!isSelf && (
                                                        <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                                                            <button
                                                                type="button"
                                                                disabled={isDevBusy}
                                                                onClick={() =>
                                                                    onUpdateDevice(dev.deviceId, {
                                                                        revokeClaim: true,
                                                                    })
                                                                }
                                                                className="h-7 px-2.5 rounded-lg bg-surface-card text-[11px] font-semibold text-on-surface-variant hover:text-on-surface border border-border-subtle cursor-pointer disabled:opacity-50 transition-colors"
                                                            >
                                                                Revoke
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={isDevBusy}
                                                                onClick={() =>
                                                                    onUpdateDevice(dev.deviceId, {
                                                                        blockPerson: stat.person,
                                                                    })
                                                                }
                                                                className="h-7 px-2.5 rounded-lg bg-error-container text-negative text-[11px] font-bold hover:bg-error-container/80 cursor-pointer disabled:opacity-50 transition-colors"
                                                                title={`Block this device from using ${stat.person}'s ID`}
                                                            >
                                                                Block ID
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

export default PersonClaimsOverviewCard;

