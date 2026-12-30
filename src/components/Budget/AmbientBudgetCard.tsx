import React from 'react';
import { AppIcon } from '../Icon/AppIcon';
import { triggerHaptic } from '../../utils/haptics';
import { formatCurrency } from '../../utils/formatters';

export interface AmbientBudgetCardProps {
    targetBudget?: number | null;
    totalSpend: number;
    roomName?: string;
    isOwner?: boolean;
    onSetBudget?: () => void;
    nativeCurrency?: string;
}

export const AmbientBudgetCard: React.FC<AmbientBudgetCardProps> = ({
    targetBudget,
    totalSpend,
    roomName = 'Room',
    isOwner = false,
    onSetBudget,
    nativeCurrency = 'INR',
}) => {
    // Calendar days left in the current month
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);

    if (!targetBudget || targetBudget <= 0) {
        return (
            <div className="bg-surface-container-lowest p-4 rounded-2xl border border-dashed border-outline-variant/60 flex items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <AppIcon name="savings" className="text-[20px]" />
                    </div>
                    <div className="min-w-0">
                        <h4 className="text-xs font-bold text-on-surface truncate">
                            Target Budget Pacing
                        </h4>
                        <p className="text-[11px] text-on-surface-variant leading-snug">
                            Set a room budget to monitor your burn-rate &amp; spending pace.
                        </p>
                    </div>
                </div>
                {onSetBudget && (
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            onSetBudget();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/15 text-primary text-xs font-bold shrink-0 transition-colors cursor-pointer active:scale-95"
                    >
                        Set Budget
                    </button>
                )}
            </div>
        );
    }

    const safeTotalSpend = Math.max(0, isNaN(Number(totalSpend)) ? 0 : Number(totalSpend));
    const actualPercent = Math.round((safeTotalSpend / targetBudget) * 100);
    const gaugePercent = Math.min(100, Math.max(0, actualPercent));
    const isOverBudget = safeTotalSpend > targetBudget;
    const remaining = Math.max(0, targetBudget - safeTotalSpend);
    const overAmount = isOverBudget ? safeTotalSpend - targetBudget : 0;
    const dailyBurnRate = Math.round(remaining / daysLeft);

    // SVG Circular Gauge parameters
    const size = 76;
    const strokeWidth = 6.5;
    const center = size / 2;
    const radius = center - strokeWidth - 1;
    const circumference = 2 * Math.PI * radius;
    const dashoffset = circumference - (circumference * gaugePercent) / 100;

    // Theme color based on consumption threshold aligned with DESIGN.md
    let colorClass = 'text-primary';
    let ringStroke = 'stroke-primary';
    let statusBadgeBg = 'bg-primary/10 text-primary border-primary/25';
    let statusLabel = 'On Track';

    if (isOverBudget) {
        colorClass = 'text-error';
        ringStroke = 'stroke-error';
        statusBadgeBg = 'bg-error/10 text-error border-error/25';
        statusLabel = 'Budget Exceeded';
    } else if (actualPercent >= 85) {
        colorClass = 'text-amber-600 dark:text-amber-400';
        ringStroke = 'stroke-amber-500';
        statusBadgeBg = 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25';
        statusLabel = 'Warning Threshold';
    } else if (actualPercent >= 65) {
        colorClass = 'text-secondary';
        ringStroke = 'stroke-secondary';
        statusBadgeBg = 'bg-secondary-container/50 text-secondary border-secondary/25';
        statusLabel = 'Moderate Spend';
    }

    return (
        <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/30 shadow-xs space-y-3 relative overflow-hidden">
            <div className="flex items-center justify-between gap-3">
                {/* Left: Circular Ambient Ring */}
                <div className="relative shrink-0 flex items-center justify-center">
                    <svg
                        width={size}
                        height={size}
                        viewBox={`0 0 ${size} ${size}`}
                        className="transform -rotate-90"
                    >
                        {/* Background Track */}
                        <circle
                            cx={center}
                            cy={center}
                            r={radius}
                            fill="none"
                            className="stroke-outline-variant/25"
                            strokeWidth={strokeWidth}
                        />
                        {/* Progress Fill */}
                        <circle
                            cx={center}
                            cy={center}
                            r={radius}
                            fill="none"
                            className={`${ringStroke} transition-[stroke-dashoffset,stroke] duration-500 ease-out`}
                            strokeWidth={strokeWidth}
                            strokeDasharray={circumference}
                            strokeDashoffset={dashoffset}
                            strokeLinecap="round"
                        />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className={`text-xs font-mono font-semibold tabular-nums ${colorClass}`}>
                            {actualPercent}%
                        </span>
                        <span className="text-[10px] font-medium text-on-surface-variant">
                            used
                        </span>
                    </div>
                </div>

                {/* Right: Key Figures & Threshold */}
                <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-medium text-on-surface-variant font-mono truncate">
                                {roomName} budget
                            </span>
                            {isOwner && onSetBudget && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        onSetBudget();
                                    }}
                                    className="text-on-surface-variant hover:text-primary cursor-pointer p-0.5"
                                    title="Edit target budget"
                                >
                                    <AppIcon name="edit" className="text-[12px]" />
                                </button>
                            )}
                        </div>
                        <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeBg} shrink-0`}
                        >
                            {statusLabel}
                        </span>
                    </div>

                    <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-lg font-bold font-mono text-on-surface">
                            {formatCurrency(Math.round(totalSpend), nativeCurrency)}
                        </span>
                        <span className="text-xs font-mono text-on-surface-variant">
                            / {formatCurrency(targetBudget, nativeCurrency)}
                        </span>
                    </div>

                    <p className="text-[11px] text-on-surface-variant truncate">
                        {isOverBudget ? (
                            <span className="text-error font-semibold">
                                Exceeded by {formatCurrency(Math.round(overAmount), nativeCurrency)}
                            </span>
                        ) : (
                            <span>
                                <strong className="text-on-surface font-semibold font-mono">
                                    {formatCurrency(Math.round(remaining), nativeCurrency)}
                                </strong>{' '}
                                remaining
                            </span>
                        )}
                    </p>
                </div>
            </div>

            {/* Bottom Burn-Rate Pacing Bar */}
            <div className="pt-2 border-t border-outline-variant/20 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm">🔥</span>
                    <span className="text-[11px] text-on-surface-variant truncate">
                        {isOverBudget ? (
                            <span className="text-error font-semibold">
                                Budget depleted for this month
                            </span>
                        ) : (
                            <>
                                Safe pace:{' '}
                                <strong className="text-on-surface font-mono font-bold">
                                    {formatCurrency(dailyBurnRate, nativeCurrency)}/day
                                </strong>
                            </>
                        )}
                    </span>
                </div>
                <span className="text-[10px] font-mono text-on-surface-variant/80 shrink-0">
                    {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
                </span>
            </div>
        </div>
    );
};
