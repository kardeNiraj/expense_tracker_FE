import React from 'react';
import { AppIcon } from '../Icon/AppIcon';
import { triggerHaptic } from '../../utils/haptics';
import { toDateTimeLocalInput } from '../../utils/formatters';

export interface CompactDateTimePickerProps {
    value: string;
    onChange: (nextVal: string) => void;
    label?: string;
    className?: string;
}

function splitDateTimeParts(value: string): { datePart: string; timePart: string } {
    const safe = value && value.includes('T') ? value : toDateTimeLocalInput(new Date());
    const [rawDate, rawTime = '00:00'] = safe.split('T');
    return {
        datePart: rawDate.slice(0, 10),
        timePart: rawTime.slice(0, 5),
    };
}

function formatDateLabel(datePart: string): string {
    const parts = datePart.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return datePart;
    const [y, m, d] = parts;
    const target = new Date(y, m - 1, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const shortDate = target.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        ...(y !== now.getFullYear() ? { year: '2-digit' } : {}),
    });

    if (target.getTime() === today.getTime()) return `Today, ${shortDate}`;
    if (target.getTime() === yesterday.getTime()) return `Yesterday, ${shortDate}`;
    return target.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

function formatTimeLabel(timePart: string): string {
    const [hhRaw, mmRaw] = timePart.split(':');
    const hh = Number(hhRaw);
    const mm = Number(mmRaw);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return timePart;
    const period = hh >= 12 ? 'PM' : 'AM';
    const hour12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${String(hour12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${period}`;
}

export const CompactDateTimePicker: React.FC<CompactDateTimePickerProps> = ({
    value,
    onChange,
    label = 'Date & Time of Payment',
    className = '',
}) => {
    const { datePart, timePart } = splitDateTimeParts(value);

    const handleYesterday = () => {
        triggerHaptic('light');
        const d = new Date();
        d.setDate(d.getDate() - 1);
        const [oldH, oldM] = timePart.split(':').map(Number);
        if (!Number.isNaN(oldH) && !Number.isNaN(oldM)) {
            d.setHours(oldH, oldM, 0, 0);
        }
        onChange(toDateTimeLocalInput(d));
    };

    const handleNow = () => {
        triggerHaptic('light');
        onChange(toDateTimeLocalInput(new Date()));
    };

    const openNativePicker = (e: React.MouseEvent<HTMLInputElement>) => {
        const input = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
        if (typeof input.showPicker === 'function') {
            try {
                input.showPicker();
            } catch {
                // Fallback to native browser focus click
            }
        }
    };

    return (
        <div className={`space-y-1.5 ${className}`.trim()}>
            <div className="flex items-center justify-between gap-2">
                {label && (
                    <label className="text-xs font-medium text-on-surface-variant block truncate">
                        {label}
                    </label>
                )}
                <div className="flex items-center gap-1.5 shrink-0">
                    <button
                        type="button"
                        onClick={handleYesterday}
                        className="px-2 py-0.5 rounded-md bg-surface-card-subtle hover:bg-surface-container border border-border-subtle text-[11px] font-mono font-medium text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
                    >
                        Yesterday
                    </button>
                    <button
                        type="button"
                        onClick={handleNow}
                        className="px-2 py-0.5 rounded-md bg-primary/10 hover:bg-primary/15 border border-primary/20 text-[11px] font-mono font-medium text-primary transition-colors cursor-pointer"
                    >
                        Now
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-[1.2fr_0.8fr] gap-2">
                {/* Compact Date Pill */}
                <div className="relative h-10 px-3 rounded-lg bg-surface-canvas border border-border-strong hover:border-primary/60 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15 flex items-center gap-2 transition-[border-color,box-shadow] duration-150 overflow-hidden">
                    <AppIcon name="calendar_today" className="text-[14px] text-primary shrink-0 pointer-events-none" />
                    <span className="font-mono text-xs font-semibold text-on-surface truncate pointer-events-none">
                        {formatDateLabel(datePart)}
                    </span>
                    <input
                        type="date"
                        aria-label="Payment date"
                        value={datePart}
                        onClick={openNativePicker}
                        onChange={(e) => {
                            if (e.target.value) {
                                onChange(`${e.target.value}T${timePart}`);
                            }
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                </div>

                {/* Compact Time Pill */}
                <div className="relative h-10 px-3 rounded-lg bg-surface-canvas border border-border-strong hover:border-secondary/60 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15 flex items-center gap-2 transition-[border-color,box-shadow] duration-150 overflow-hidden">
                    <AppIcon name="schedule" className="text-[14px] text-secondary shrink-0 pointer-events-none" />
                    <span className="font-mono text-xs font-semibold text-on-surface truncate pointer-events-none">
                        {formatTimeLabel(timePart)}
                    </span>
                    <input
                        type="time"
                        aria-label="Payment time"
                        value={timePart}
                        onClick={openNativePicker}
                        onChange={(e) => {
                            if (e.target.value) {
                                onChange(`${datePart}T${e.target.value}`);
                            }
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                </div>
            </div>
        </div>
    );
};

export default CompactDateTimePicker;
