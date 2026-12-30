import React, { useState } from 'react';
import { triggerHaptic } from '../../utils/haptics';
import { AppIcon } from '../Icon/AppIcon';
import { getCurrencyMeta, formatAmountInCurrency } from '../../utils/currencyUtils';
import {
    evaluateAmountExpression,
    formatCalcNumber,
    hasMathExpression,
    sanitizeExpressionInput,
} from '../../utils/amountCalculator';

const DEFAULT_INCREMENTS = [50, 100, 200, 500];
const QUICK_ADJUST_CHIPS = [
    { label: '-5%', token: '-5%' },
    { label: '-10%', token: '-10%' },
    { label: '-15%', token: '-15%' },
    { label: '-20%', token: '-20%' },
    { label: '+5%', token: '+5%' },
    { label: '+18%', token: '+18%' },
];

export interface AmountInputCardProps {
    label: string;
    value: string;
    onChangeValue: (nextVal: string) => void;
    currencyCode?: string;
    footerNote?: React.ReactNode;
    disabled?: boolean;
    required?: boolean;
    compact?: boolean;
    placeholder?: string;
    rightBadge?: React.ReactNode;
    increments?: number[];
    onBeforeQuickAction?: () => void;
    className?: string;
}

export const AmountInputCard: React.FC<AmountInputCardProps> = ({
    label,
    value,
    onChangeValue,
    currencyCode = 'INR',
    footerNote,
    disabled = false,
    required = true,
    compact = false,
    placeholder = '0.00',
    rightBadge,
    increments = DEFAULT_INCREMENTS,
    onBeforeQuickAction,
    className = '',
}) => {
    const currencyMeta = getCurrencyMeta(currencyCode);
    const [isCalcOpen, setIsCalcOpen] = useState(false);
    // Keep expression draft bound to the value snapshot so external updates (Voice, OCR, chips) never get shadowed
    const [calcSession, setCalcSession] = useState<{
        draft: string;
        syncedValue: string;
    } | null>(null);

    const exprDraft =
        calcSession && calcSession.syncedValue === value ? calcSession.draft : null;
    const displayValue = exprDraft !== null ? exprDraft : value;
    const isExprActive = exprDraft !== null && hasMathExpression(exprDraft);
    const evaluatedPreview = isExprActive ? evaluateAmountExpression(exprDraft!) : null;

    const applyEvaluated = (nextExpr: string) => {
        if (!hasMathExpression(nextExpr)) {
            const cleaned = nextExpr.replace(/[^0-9.]/g, '');
            const parts = cleaned.split('.');
            if (parts.length > 2) return;
            if (parts[1] && parts[1].length > 2) return;
            setCalcSession(isCalcOpen ? { draft: cleaned, syncedValue: cleaned } : null);
            onChangeValue(cleaned);
            return;
        }
        const result = evaluateAmountExpression(nextExpr);
        if (result !== null) {
            const nextVal = formatCalcNumber(result);
            setCalcSession({ draft: nextExpr, syncedValue: nextVal });
            onChangeValue(nextVal);
        } else {
            setCalcSession({ draft: nextExpr, syncedValue: value });
        }
    };

    const handleTextChange = (raw: string) => {
        if (disabled) return;
        const sanitized = sanitizeExpressionInput(raw);
        onBeforeQuickAction?.();

        if (isCalcOpen || hasMathExpression(sanitized)) {
            applyEvaluated(sanitized);
            return;
        }

        const cleaned = sanitized.replace(/[^0-9.]/g, '');
        const parts = cleaned.split('.');
        if (parts.length > 2) return;
        if (parts[1] && parts[1].length > 2) return;
        setCalcSession(null);
        onChangeValue(cleaned);
    };

    const handleIncrement = (inc: number) => {
        if (disabled) return;
        triggerHaptic('light');
        onBeforeQuickAction?.();
        const base = evaluatedPreview !== null ? evaluatedPreview : parseFloat(value) || 0;
        const next = Math.round((base + inc) * 100) / 100;
        setCalcSession(null);
        onChangeValue(String(next));
    };

    const handleClear = () => {
        if (disabled) return;
        triggerHaptic('light');
        onBeforeQuickAction?.();
        setCalcSession(isCalcOpen ? { draft: '', syncedValue: '' } : null);
        onChangeValue('');
    };

    const handleToggleCalc = () => {
        if (disabled) return;
        triggerHaptic('selection');
        if (isCalcOpen) {
            if (evaluatedPreview !== null) {
                onChangeValue(formatCalcNumber(evaluatedPreview));
            }
            setCalcSession(null);
            setIsCalcOpen(false);
        } else {
            setCalcSession({ draft: value || '', syncedValue: value });
            setIsCalcOpen(true);
        }
    };

    const appendCalcToken = (token: string) => {
        if (disabled) return;
        triggerHaptic('light');
        onBeforeQuickAction?.();
        const current = exprDraft !== null ? exprDraft : value || '';
        const isBinaryOp = token === '+' || token === '-' || token === '*' || token === '/';

        if (!current && isBinaryOp && token !== '-') {
            return;
        }

        // Replace consecutive trailing binary operator instead of stacking "++" or "+*"
        let base = current;
        if (isBinaryOp && /[+\-*/]$/.test(base)) {
            base = base.slice(0, -1);
        }

        // Prevent duplicate decimal in active numeric segment
        if (token === '.') {
            const lastSeg = base.split(/[+\-*/()%]/).pop() || '';
            if (lastSeg.includes('.')) return;
            if (!lastSeg) base += '0';
        }

        // Guard % without preceding digit
        if (token === '%' && !/\d$/.test(base)) {
            return;
        }

        const nextExpr = `${base}${token}`;
        applyEvaluated(nextExpr);
    };

    const handleApplyPercentDiscountChip = (token: string) => {
        if (disabled) return;
        triggerHaptic('selection');
        onBeforeQuickAction?.();
        const currentExpr = exprDraft !== null ? exprDraft : value || '';
        const currentNumeric =
            evaluateAmountExpression(currentExpr) ?? (parseFloat(value) || 0);
        if (currentNumeric <= 0) return;

        // If user already typed another expression, anchor on evaluated numeric base
        const baseStr = formatCalcNumber(currentNumeric);
        const nextExpr = `${baseStr}${token}`;
        applyEvaluated(nextExpr);
    };

    const handleCalcBackspace = () => {
        if (disabled) return;
        triggerHaptic('light');
        const current = exprDraft !== null ? exprDraft : value || '';
        if (!current) return;
        const next = current.slice(0, -1);
        if (!next) {
            setCalcSession({ draft: '', syncedValue: '' });
            onChangeValue('');
            return;
        }
        applyEvaluated(next);
    };

    const handleCommitEquals = () => {
        if (disabled) return;
        triggerHaptic('success');
        const current = exprDraft !== null ? exprDraft : value || '';
        const result = evaluateAmountExpression(current);
        if (result !== null) {
            const formatted = formatCalcNumber(result);
            onBeforeQuickAction?.();
            onChangeValue(formatted);
            setCalcSession(null);
            setIsCalcOpen(false);
        } else if (current === '') {
            setCalcSession(null);
            setIsCalcOpen(false);
        }
    };

    return (
        <div
            className={`bg-surface-card rounded-2xl border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.05)] ${
                compact ? 'p-3 space-y-2' : 'p-4 space-y-3'
            } ${className}`.trim()}
        >
            {/* Header Label Row */}
            <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-on-surface-variant truncate">
                    {label}
                </label>
                <div className="flex items-center gap-2 shrink-0">
                    {evaluatedPreview !== null && (
                        <button
                            type="button"
                            onClick={handleCommitEquals}
                            className="px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/25 text-[11px] font-mono font-medium flex items-center gap-1 cursor-pointer hover:bg-primary hover:text-on-primary transition-colors"
                            title="Tap to apply calculated amount"
                        >
                            <span>= {formatAmountInCurrency(evaluatedPreview, currencyCode)}</span>
                        </button>
                    )}
                    {rightBadge ? (
                        rightBadge
                    ) : !disabled && (value || exprDraft) ? (
                        <button
                            type="button"
                            onClick={handleClear}
                            className="text-[11px] font-mono font-medium text-negative hover:underline cursor-pointer shrink-0"
                        >
                            Clear
                        </button>
                    ) : (
                        <span className="text-[11px] font-mono font-medium text-on-surface-variant shrink-0">
                            {currencyMeta.code}
                        </span>
                    )}
                </div>
            </div>

            {/* Anchored Currency Input Field (DESIGN.md Section 6.4) */}
            <div
                className={`${compact ? 'h-11 px-2.5 gap-2.5' : 'h-12 px-3 gap-3'} rounded-xl bg-surface-canvas border border-border-strong flex items-center transition-[border-color,box-shadow] duration-150 ${
                    disabled
                        ? 'opacity-65 cursor-not-allowed'
                        : 'focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20'
                }`}
            >
                <span
                    className={`${compact ? 'min-w-7 px-1 h-7 text-sm' : 'min-w-8 px-1.5 h-8 text-base'} rounded-lg bg-primary/10 text-primary border border-primary/15 font-mono font-bold flex items-center justify-center shrink-0`}
                >
                    {currencyMeta.symbol}
                </span>
                <input
                    type="text"
                    inputMode={isCalcOpen ? 'text' : 'decimal'}
                    value={displayValue}
                    disabled={disabled}
                    onChange={(e) => handleTextChange(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && isExprActive) {
                            e.preventDefault();
                            handleCommitEquals();
                        }
                    }}
                    placeholder={isCalcOpen ? 'e.g. 1250 - 15%' : placeholder}
                    className={`flex-1 min-w-0 bg-transparent ${
                        compact ? 'text-xl leading-7' : 'text-2xl leading-8'
                    } font-bold text-on-surface tracking-tight font-mono tabular-nums placeholder:text-on-surface-variant/35 focus:outline-hidden ${
                        disabled ? 'cursor-not-allowed' : ''
                    }`}
                    required={required}
                />
                {!disabled && (
                    <button
                        type="button"
                        onClick={handleToggleCalc}
                        aria-label={isCalcOpen ? 'Close calculator' : 'Open amount calculator'}
                        title={
                            isCalcOpen
                                ? 'Close calculator'
                                : 'Open in-built calculator (discounts, %, +, -, ×, ÷)'
                        }
                        className={`${
                            compact ? 'w-7 h-7' : 'w-8 h-8'
                        } rounded-lg flex items-center justify-center border transition-[background-color,color,border-color,transform] duration-150 cursor-pointer shrink-0 active:scale-95 ${
                            isCalcOpen
                                ? 'bg-primary text-on-primary border-primary'
                                : 'bg-surface-card-subtle hover:bg-surface-container text-on-surface-variant hover:text-primary border-border-subtle'
                        }`}
                    >
                        <AppIcon name="calculate" className={compact ? 'text-[17px]' : 'text-[19px]'} />
                    </button>
                )}
            </div>

            {/* Embedded Calculator Drawer */}
            {!disabled && isCalcOpen && (
                <div className="p-2.5 rounded-xl bg-surface-canvas border border-border-subtle space-y-2 animate-in fade-in duration-150">
                    {/* Quick Discount & Tax Presets */}
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                        <span className="text-[11px] font-mono font-medium text-on-surface-variant pr-1 shrink-0">
                            Quick %
                        </span>
                        {QUICK_ADJUST_CHIPS.map((chip) => (
                            <button
                                key={chip.label}
                                type="button"
                                onClick={() => handleApplyPercentDiscountChip(chip.token)}
                                className={`h-6 px-2 rounded-md font-mono text-[11px] font-medium border shrink-0 transition-colors active:scale-95 cursor-pointer ${
                                    chip.label.startsWith('-')
                                        ? 'bg-status-pending-bg/80 text-status-pending-text border-tertiary/25 hover:bg-status-pending-bg'
                                        : 'bg-primary/10 text-primary border-primary/25 hover:bg-primary/20'
                                }`}
                            >
                                {chip.label}
                            </button>
                        ))}
                    </div>

                    {/* 4-Column Tactile Calculator Pad */}
                    <div className="grid grid-cols-4 gap-1.5 font-mono">
                        <button
                            type="button"
                            onClick={handleClear}
                            className="h-9 rounded-lg bg-error-container/50 hover:bg-error-container text-negative border border-negative/20 text-xs font-bold cursor-pointer active:scale-95"
                        >
                            C
                        </button>
                        <button
                            type="button"
                            onClick={handleCalcBackspace}
                            aria-label="Backspace"
                            className="h-9 rounded-lg bg-surface-card-subtle hover:bg-surface-container border border-border-subtle text-on-surface flex items-center justify-center cursor-pointer active:scale-95"
                        >
                            <AppIcon name="backspace" className="text-[16px]" />
                        </button>
                        <button
                            type="button"
                            onClick={() => appendCalcToken('%')}
                            className="h-9 rounded-lg bg-surface-card-subtle hover:bg-surface-container border border-border-subtle text-primary text-sm font-bold cursor-pointer active:scale-95"
                        >
                            %
                        </button>
                        <button
                            type="button"
                            onClick={() => appendCalcToken('/')}
                            className="h-9 rounded-lg bg-primary/10 hover:bg-primary/20 border border-primary/20 text-primary text-base font-bold cursor-pointer active:scale-95"
                        >
                            ÷
                        </button>

                        {['7', '8', '9'].map((d) => (
                            <button
                                key={d}
                                type="button"
                                onClick={() => appendCalcToken(d)}
                                className="h-9 rounded-lg bg-surface-card hover:bg-surface-card-subtle border border-border-subtle text-on-surface text-sm font-bold cursor-pointer active:scale-95"
                            >
                                {d}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={() => appendCalcToken('*')}
                            className="h-9 rounded-lg bg-primary/10 hover:bg-primary/20 border border-primary/20 text-primary text-base font-bold cursor-pointer active:scale-95"
                        >
                            ×
                        </button>

                        {['4', '5', '6'].map((d) => (
                            <button
                                key={d}
                                type="button"
                                onClick={() => appendCalcToken(d)}
                                className="h-9 rounded-lg bg-surface-card hover:bg-surface-card-subtle border border-border-subtle text-on-surface text-sm font-bold cursor-pointer active:scale-95"
                            >
                                {d}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={() => appendCalcToken('-')}
                            className="h-9 rounded-lg bg-primary/10 hover:bg-primary/20 border border-primary/20 text-primary text-base font-bold cursor-pointer active:scale-95"
                        >
                            −
                        </button>

                        {['1', '2', '3'].map((d) => (
                            <button
                                key={d}
                                type="button"
                                onClick={() => appendCalcToken(d)}
                                className="h-9 rounded-lg bg-surface-card hover:bg-surface-card-subtle border border-border-subtle text-on-surface text-sm font-bold cursor-pointer active:scale-95"
                            >
                                {d}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={() => appendCalcToken('+')}
                            className="h-9 rounded-lg bg-primary/10 hover:bg-primary/20 border border-primary/20 text-primary text-base font-bold cursor-pointer active:scale-95"
                        >
                            +
                        </button>

                        <button
                            type="button"
                            onClick={() => appendCalcToken('00')}
                            className="h-9 rounded-lg bg-surface-card hover:bg-surface-card-subtle border border-border-subtle text-on-surface text-xs font-bold cursor-pointer active:scale-95"
                        >
                            00
                        </button>
                        <button
                            type="button"
                            onClick={() => appendCalcToken('0')}
                            className="h-9 rounded-lg bg-surface-card hover:bg-surface-card-subtle border border-border-subtle text-on-surface text-sm font-bold cursor-pointer active:scale-95"
                        >
                            0
                        </button>
                        <button
                            type="button"
                            onClick={() => appendCalcToken('.')}
                            className="h-9 rounded-lg bg-surface-card hover:bg-surface-card-subtle border border-border-subtle text-on-surface text-base font-bold cursor-pointer active:scale-95"
                        >
                            .
                        </button>
                        <button
                            type="button"
                            onClick={handleCommitEquals}
                            className="h-9 rounded-lg bg-primary hover:bg-primary/90 text-on-primary text-xs font-bold shadow-2xs cursor-pointer active:scale-95"
                        >
                            = Done
                        </button>
                    </div>
                </div>
            )}

            {/* Even 4-Column Quick-Increment Row */}
            {!disabled && !isCalcOpen && increments.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5">
                    {increments.map((inc) => (
                        <button
                            key={inc}
                            type="button"
                            onClick={() => handleIncrement(inc)}
                            className="h-8 rounded-lg bg-surface-card-subtle hover:bg-surface-container border border-border-subtle hover:border-border-strong text-on-surface font-mono text-[11px] font-medium transition-colors active:scale-95 cursor-pointer"
                        >
                            +{currencyMeta.symbol}{inc}
                        </button>
                    ))}
                </div>
            )}
            {footerNote}
        </div>
    );
};

export default AmountInputCard;
