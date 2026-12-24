import React, { useState } from 'react';
import type { AdminDeviceRecord, AdminUpdateDevicePayload } from '../../../api/types';
import { DeviceLabelEditor } from './DeviceLabelEditor';
import { DeviceActionsFooter } from './DeviceActionsFooter';
import { AppIcon } from '../../../components';

interface DeviceRegistryItemProps {
    device: AdminDeviceRecord;
    people: string[];
    isCurrentDevice: boolean;
    isBusy: boolean;
    onUpdateDevice: (deviceId: string, updates: AdminUpdateDevicePayload) => void;
}

export const DeviceRegistryItem: React.FC<DeviceRegistryItemProps> = ({
    device,
    people,
    isCurrentDevice,
    isBusy,
    onUpdateDevice,
}) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const [isEditingLabel, setIsEditingLabel] = useState(false);

    const isBlocked = device.status === 'BLOCKED';
    const shortId = device.deviceId.slice(-8);

    const handleSaveLabel = (nextLabel: string) => {
        onUpdateDevice(device.deviceId, { label: nextLabel });
        setIsEditingLabel(false);
    };

    const statusBadgeClass = (() => {
        switch (device.status) {
            case 'ACTIVE':
                return 'bg-status-settled-bg text-status-settled-text';
            case 'IDLE':
                return 'bg-status-pending-bg text-status-pending-text';
            case 'BLOCKED':
                return 'bg-error-container text-negative';
            default:
                return 'bg-surface-card-subtle text-on-surface-variant';
        }
    })();

    const compactMeta = [
        device.claimedPerson ? `Claimed: ${device.claimedPerson}` : 'Unclaimed',
        `#${shortId}`,
        device.lastSeenAt || null,
        device.blockedPeople.length > 0 ? `${device.blockedPeople.length} ID blocked` : null,
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <div
            className={`rounded-2xl border p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-colors ${
                isBlocked
                    ? 'bg-error-container/15 border-negative/30'
                    : 'bg-surface-card border-border-subtle hover:border-border-strong'
            }`}
        >
            {/* Compact Summary Row (Tap to Manage) */}
            <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                className="w-full text-left flex items-center justify-between gap-2 cursor-pointer"
            >
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-[14px] text-on-surface truncate">
                            {device.label || device.platform || 'Unlabeled Device'}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold shrink-0 ${statusBadgeClass}`}>
                            {device.status}
                        </span>
                        {isCurrentDevice && (
                            <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-mono font-bold shrink-0">
                                YOU
                            </span>
                        )}
                    </div>
                    <p className="text-[11px] text-on-surface-variant font-mono truncate mt-0.5">
                        {compactMeta}
                    </p>
                </div>

                <AppIcon
                    name={isExpanded ? 'expand_less' : 'expand_more'}
                    className="text-[19px] text-on-surface-variant shrink-0"
                />
            </button>

            {/* Progressive Details & Management Controls */}
            {isExpanded && (
                <div className="mt-2.5 pt-2.5 border-t border-border-subtle space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-variant">
                        <span className="font-mono truncate">
                            {device.platform || 'Unknown OS'} · First: {device.firstSeenAt || '—'} · Claims: {device.claimCount}
                        </span>
                        <button
                            type="button"
                            onClick={() => setIsEditingLabel((prev) => !prev)}
                            className="h-7 px-2 rounded-lg bg-surface-card-subtle hover:bg-surface-container border border-border-subtle text-[11px] font-semibold text-on-surface cursor-pointer shrink-0 transition-colors flex items-center gap-1"
                        >
                            <AppIcon name={isEditingLabel ? 'close' : 'edit'} className="text-[12px]" />
                            <span>{isEditingLabel ? 'Cancel' : 'Label'}</span>
                        </button>
                    </div>

                    {isEditingLabel && (
                        <DeviceLabelEditor
                            initialLabel={device.label || ''}
                            isBusy={isBusy}
                            onSave={handleSaveLabel}
                        />
                    )}

                    {device.blockedPeople.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {device.blockedPeople.map((blockedPerson) => (
                                <button
                                    key={blockedPerson}
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                        onUpdateDevice(device.deviceId, { unblockPerson: blockedPerson })
                                    }
                                    className="px-2 py-0.5 rounded-lg bg-error-container text-negative text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    title={`Click to unblock ${blockedPerson} on this device`}
                                >
                                    <span>Blocked: {blockedPerson}</span>
                                    <AppIcon name="close" className="text-[13px]" />
                                </button>
                            ))}
                        </div>
                    )}

                    <DeviceActionsFooter
                        device={device}
                        people={people}
                        isCurrentDevice={isCurrentDevice}
                        isBusy={isBusy}
                        onUpdateDevice={onUpdateDevice}
                    />
                </div>
            )}
        </div>
    );
};

export default DeviceRegistryItem;
