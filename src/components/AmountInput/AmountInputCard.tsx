import React from 'react';
import { triggerHaptic } from '../../utils/haptics';

const DEFAULT_INCREMENTS = [50, 100, 200, 500];

export interface AmountInputCardProps {
    label: string;
    value: string;
    onChangeValue: (nextVal: string) => void;
    disabled?: boolean;
    rightBadge?: React.ReactNode;
    increments?: number[];
    onBeforeQuickAction?: () => void;
    className?: string;
}

export const AmountInputCard: React.FC<AmountInputCardProps> = ({
    label,
    value,
    onChangeValue,
    disabled = false,
    rightBadge,
    increments = DEFAULT_INCREMENTS,
    onBeforeQuickAction,
    className = '',
}) => {
    const handleTextChange = (raw: string) => {
        const cleaned = raw.replace(/[^0-9.]/g, '');
        const parts = cleaned.split('.');
        if (parts.length > 2) return;
        if (parts[1] && parts[1].length > 2) return;
        onBeforeQuickAction?.();
        onChangeValue(cleaned);
    };

    const handleIncrement = (inc: number) => {
        if (disabled) return;
        triggerHaptic('light');
        onBeforeQuickAction?.();
        const curr = parseFloat(value) || 0;
        const next = Math.round((curr + inc) * 100) / 100;
        onChangeValue(String(next));
    };

    const handleClear = () => {
        if (disabled) return;
        triggerHaptic('light');
        onBeforeQuickAction?.();
        onChangeValue('');
    };

    return (
        <div
            className={`bg-surface-card rounded-2xl p-4 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-3 ${className}`.trim()}
        >
            {/* Header Label Row */}
            <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-[0.05em] font-mono truncate">
                    {label}
                </label>
                {rightBadge ? (
                    rightBadge
                ) : !disabled && value ? (
                    <button
                        type="button"
                        onClick={handleClear}
                        className="text-[11px] font-mono font-semibold text-negative hover:underline cursor-pointer shrink-0"
                    >
                        Clear
                    </button>
                ) : (
                    <span className="text-[10px] font-mono font-semibold text-on-surface-variant/60 uppercase tracking-wider shrink-0">
                        INR
                    </span>
                )}
            </div>

            {/* Anchored Currency Input Field (DESIGN.md Section 6.4) */}
            <div
                className={`h-13 px-3 rounded-xl bg-surface-canvas border border-border-strong flex items-center gap-3 transition-all ${
                    disabled
                        ? 'opacity-65 cursor-not-allowed'
                        : 'focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20'
                }`}
            >
                <span className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/15 font-mono font-bold text-lg flex items-center justify-center shrink-0">
                    ₹
                </span>
                <input
                    type="text"
                    inputMode="decimal"
                    value={value}
                    disabled={disabled}
                    onChange={(e) => handleTextChange(e.target.value)}
                    placeholder="0.00"
                    className={`flex-1 min-w-0 bg-transparent text-[26px] leading-8 font-bold text-on-surface tracking-tight font-mono tabular-nums placeholder:text-on-surface-variant/35 focus:outline-hidden ${
                        disabled ? 'cursor-not-allowed' : ''
                    }`}
                    required
                />
            </div>

            {/* Even 4-Column Quick-Increment Row */}
            {!disabled && increments.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5">
                    {increments.map((inc) => (
                        <button
                            key={inc}
                            type="button"
                            onClick={() => handleIncrement(inc)}
                            className="h-8 rounded-lg bg-surface-card-subtle hover:bg-surface-container border border-border-subtle hover:border-border-strong text-on-surface font-mono text-[11px] font-semibold transition-all active:scale-95 cursor-pointer"
                        >
                            +₹{inc}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default AmountInputCard;
