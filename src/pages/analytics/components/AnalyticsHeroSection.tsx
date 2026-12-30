import React from 'react';
import { AppIcon } from '../../../components';
import { formatCurrency } from '../../../utils/formatters';
import type { AnalyticsSummary } from '../../../api/types';

interface AnalyticsHeroSectionProps {
    summary: AnalyticsSummary;
    isGroupView: boolean;
    nativeCurrency?: string;
}

export const AnalyticsHeroSection: React.FC<AnalyticsHeroSectionProps> = ({
    summary,
    isGroupView,
    nativeCurrency = 'INR',
}) => {
    const momDelta = summary.monthOverMonthDeltaPct;
    const isMomDown = momDelta !== null && momDelta <= 0;

    return (
        <div className="space-y-4">
            {/* 1. Hero Spend Card */}
            <div className="rounded-2xl p-5 bg-surface-card border border-border-subtle shadow-2xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-on-surface-variant">
                        {isGroupView ? 'Total group spend' : 'True personal spend'}
                    </span>

                    {momDelta !== null && (
                        <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium tabular-nums inline-flex items-center gap-1 ${
                                isMomDown
                                    ? 'bg-status-settled-bg text-status-settled-text'
                                    : 'bg-status-pending-bg text-status-pending-text'
                            }`}
                        >
                            <AppIcon
                                name={isMomDown ? 'trending_down' : 'trending_up'}
                                className="text-[12px]"
                            />
                            {Math.abs(momDelta)}% MoM
                        </span>
                    )}
                </div>

                <div className="flex items-baseline justify-between gap-2">
                    <p className="display-currency-mobile sm:text-[36px] sm:leading-[44px] tracking-tight tabular-nums text-primary font-mono">
                        {formatCurrency(summary.trueSpend, nativeCurrency)}
                    </p>
                    <span className="text-xs text-on-surface-variant font-mono tabular-nums shrink-0">
                        {summary.totalTransactions}{' '}
                        {summary.totalTransactions === 1 ? 'expense' : 'expenses'}
                    </span>
                </div>

                {/* Direct / Split / Upfront Breakdown Pills */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border-subtle">
                    <div className="p-2.5 rounded-xl bg-surface-container-low border border-border-subtle/70">
                        <span className="text-[11px] font-medium text-on-surface-variant block">
                            Direct
                        </span>
                        <span className="text-xs sm:text-sm font-semibold font-mono tabular-nums text-on-surface mt-0.5 block">
                            {formatCurrency(Math.round(summary.directSpend), nativeCurrency)}
                        </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-surface-container-low border border-border-subtle/70">
                        <span className="text-[11px] font-medium text-on-surface-variant block">
                            Split share
                        </span>
                        <span className="text-xs sm:text-sm font-semibold font-mono tabular-nums text-on-surface mt-0.5 block">
                            {formatCurrency(Math.round(summary.splitShareSpend), nativeCurrency)}
                        </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-surface-container-low border border-border-subtle/70">
                        <span className="text-[11px] font-medium text-on-surface-variant block">
                            Paid upfront
                        </span>
                        <span className="text-xs sm:text-sm font-semibold font-mono tabular-nums text-on-surface mt-0.5 block">
                            {formatCurrency(Math.round(summary.outOfPocketPaid), nativeCurrency)}
                        </span>
                    </div>
                </div>
            </div>

            {/* 2. 2x2 KPI Bento Grid (Level 1 Surface Cards) */}
            <div className="grid grid-cols-2 gap-3">
                <div className="bg-surface-card p-3.5 rounded-2xl border border-border-subtle shadow-2xs">
                    <span className="text-xs font-medium text-on-surface-variant block">
                        Daily burn avg
                    </span>
                    <p className="text-lg font-semibold text-on-surface font-mono tabular-nums mt-1">
                        {formatCurrency(Math.round(summary.avgDailySpend), nativeCurrency)}
                    </p>
                    <span className="text-xs text-on-surface-variant block mt-0.5 tabular-nums">
                        Across {summary.activeDaysCount} active{' '}
                        {summary.activeDaysCount === 1 ? 'day' : 'days'}
                    </span>
                </div>

                <div className="bg-surface-card p-3.5 rounded-2xl border border-border-subtle shadow-2xs">
                    <span className="text-xs font-medium text-on-surface-variant block">
                        Avg per expense
                    </span>
                    <p className="text-lg font-semibold text-on-surface font-mono tabular-nums mt-1">
                        {formatCurrency(Math.round(summary.avgTransaction), nativeCurrency)}
                    </p>
                    <span className="text-xs text-on-surface-variant block mt-0.5 tabular-nums">
                        {summary.directCount} direct · {summary.splitCount} splits
                    </span>
                </div>

                <div className="bg-surface-card p-3.5 rounded-2xl border border-border-subtle shadow-2xs">
                    <span className="text-xs font-medium text-on-surface-variant block">
                        This month pace
                    </span>
                    <p className="text-lg font-semibold text-primary font-mono tabular-nums mt-1">
                        {formatCurrency(Math.round(summary.currentMonthSpend), nativeCurrency)}
                    </p>
                    <span className="text-xs text-on-surface-variant block mt-0.5 truncate tabular-nums">
                        {summary.projectedMonthEndSpend > 0
                            ? `Est. ${formatCurrency(
                                  Math.round(summary.projectedMonthEndSpend),
                                  nativeCurrency
                              )} / mo`
                            : `Today: ${formatCurrency(summary.todaySpend, nativeCurrency)}`}
                    </span>
                </div>

                <div className="bg-surface-card p-3.5 rounded-2xl border border-border-subtle shadow-2xs">
                    <span className="text-xs font-medium text-on-surface-variant block">
                        Biggest expense
                    </span>
                    <p className="text-lg font-semibold text-tertiary font-mono tabular-nums mt-1">
                        {summary.largestExpense
                            ? formatCurrency(Math.round(summary.largestExpense.amount), nativeCurrency)
                            : formatCurrency(0, nativeCurrency)}
                    </p>
                    <span className="text-xs text-on-surface-variant block mt-0.5 truncate">
                        {summary.largestExpense
                            ? summary.largestExpense.description
                            : 'No expenses yet'}
                    </span>
                </div>
            </div>
        </div>
    );
};

export default AnalyticsHeroSection;

