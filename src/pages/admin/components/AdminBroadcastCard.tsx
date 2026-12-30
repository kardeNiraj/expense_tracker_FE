import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    ApiError,
    getAdminBroadcastSummaryApi,
    sendAdminBroadcastApi,
    usePushConfig,
} from '../../../api';
import { APP_VERSION } from '../../../config/appInfo';
import { useExpense } from '../../../context';
import { triggerHaptic } from '../../../utils/haptics';
import { AppIcon } from '../../../components';

interface AdminBroadcastCardProps {
    selectedScope: string;
    scopeRoomName?: string;
    isGlobalAdmin: boolean;
}

export const AdminBroadcastCard: React.FC<AdminBroadcastCardProps> = ({
    selectedScope,
    scopeRoomName,
    isGlobalAdmin,
}) => {
    const { showToast } = useExpense();
    const queryClient = useQueryClient();
    const { data: pushConfig } = usePushConfig(true);

    const [isExpanded, setIsExpanded] = useState(false);
    const [title, setTitle] = useState(`SplitNest v${APP_VERSION} UI Update`);
    const [body, setBody] = useState(
        'Cleaner paper-ledger layout, updated Overview summary, and refreshed guides. Tap to see what changed.'
    );
    const [releaseVersion, setReleaseVersion] = useState(APP_VERSION);
    const [excludeSelf, setExcludeSelf] = useState(false);
    const [allowResend, setAllowResend] = useState(false);
    const [confirmStep, setConfirmStep] = useState(false);

    const isAllScope = !selectedScope || selectedScope.toUpperCase() === 'ALL';
    const isScopeForbidden = !isGlobalAdmin && isAllScope;

    const summaryQuery = useQuery({
        queryKey: [
            'admin',
            'broadcast-summary',
            selectedScope,
            releaseVersion.trim(),
            excludeSelf,
        ],
        queryFn: () =>
            getAdminBroadcastSummaryApi({
                groupId: selectedScope,
                releaseVersion: releaseVersion.trim() || undefined,
                excludeSelf,
            }),
        enabled: !isScopeForbidden,
        staleTime: 20_000,
    });

    const broadcastMutation = useMutation({
        mutationFn: sendAdminBroadcastApi,
        onSuccess: async (res) => {
            setConfirmStep(false);
            setAllowResend(false);
            await queryClient.invalidateQueries({ queryKey: ['admin', 'broadcast-summary'] });
            triggerHaptic(res.delivered > 0 ? 'success' : 'light');
            showToast(
                res.message,
                res.delivered > 0 ? 'notifications_active' : 'notifications_off'
            );
        },
        onError: (err: unknown) => {
            setConfirmStep(false);
            triggerHaptic('warning');
            const msg =
                err instanceof ApiError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : 'Failed to send broadcast';
            showToast(msg, 'error');
        },
    });

    const summary = summaryQuery.data;
    const isConfigured = summary?.configured ?? Boolean(pushConfig?.configured);
    const eligibleCount = summary?.eligibleSubscriptions ?? 0;
    const uniqueUsers = summary?.uniqueUsers ?? 0;
    const duplicate = summary?.duplicateForVersion || null;

    const scopeLabel = isAllScope
        ? isGlobalAdmin
            ? 'All users (Global)'
            : 'Select a managed room above'
        : scopeRoomName || summary?.groupName || selectedScope;

    const canSend =
        isConfigured &&
        !isScopeForbidden &&
        eligibleCount > 0 &&
        title.trim().length >= 3 &&
        body.trim().length >= 5 &&
        (!duplicate || allowResend) &&
        !broadcastMutation.isPending;

    const handleTriggerSend = () => {
        if (!canSend) return;
        if (!confirmStep) {
            triggerHaptic('light');
            setConfirmStep(true);
            return;
        }
        triggerHaptic('medium');
        broadcastMutation.mutate({
            title: title.trim(),
            body: body.trim(),
            releaseVersion: releaseVersion.trim() || undefined,
            groupId: selectedScope,
            excludeSelf,
            allowResend,
        });
    };

    return (
        <section className="bg-surface-card border border-border-subtle rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
            <button
                type="button"
                onClick={() => {
                    triggerHaptic('selection');
                    setIsExpanded((prev) => !prev);
                    setConfirmStep(false);
                }}
                aria-expanded={isExpanded}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-surface-card-subtle/60 transition-colors cursor-pointer"
            >
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <AppIcon name="campaign" className="text-[18px]" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-on-surface font-headline truncate">
                                Release Update Broadcast
                            </span>
                            {!isScopeForbidden && summary && (
                                <span className="px-1.5 py-0.5 rounded-md bg-surface-container-low border border-border-subtle text-[10px] font-mono text-on-surface-variant tabular-nums">
                                    {eligibleCount} {eligibleCount === 1 ? 'device' : 'devices'}
                                </span>
                            )}
                        </div>
                        <p className="text-[11px] text-on-surface-variant truncate">
                            {isScopeForbidden
                                ? 'Pick a managed room in the scope selector above to notify members'
                                : `Optional push pointing users to What’s New in v${APP_VERSION}`}
                        </p>
                    </div>
                </div>
                <AppIcon
                    name={isExpanded ? 'expand_less' : 'expand_more'}
                    className="text-[18px] text-on-surface-variant shrink-0"
                />
            </button>

            {isExpanded && (
                <div className="px-3.5 pb-3.5 pt-2.5 border-t border-border-subtle space-y-3">
                    {/* Target Scope Summary Row */}
                    <div className="p-2.5 rounded-xl bg-surface-container-low border border-border-subtle flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                            <span className="text-[11px] text-on-surface-variant block">
                                Target audience
                            </span>
                            <span className="font-semibold text-on-surface truncate block">
                                {scopeLabel}
                            </span>
                        </div>
                        <div className="text-right shrink-0">
                            {isScopeForbidden ? (
                                <span className="text-[11px] font-medium text-status-pending-text">
                                    Room scope required
                                </span>
                            ) : summaryQuery.isLoading ? (
                                <span className="text-[11px] font-mono text-on-surface-variant">
                                    Checking...
                                </span>
                            ) : (
                                <>
                                    <span className="text-xs font-semibold font-mono tabular-nums text-primary block">
                                        {eligibleCount} {eligibleCount === 1 ? 'device' : 'devices'}
                                    </span>
                                    <span className="text-[10px] font-mono text-on-surface-variant">
                                        {uniqueUsers} {uniqueUsers === 1 ? 'user' : 'users'}
                                    </span>
                                </>
                            )}
                        </div>
                    </div>

                    {!isConfigured && (
                        <div className="p-2.5 rounded-xl bg-status-pending-bg/70 border border-status-pending-text/20 text-[11px] text-status-pending-text">
                            Web Push VAPID keys are not configured on the backend yet.
                        </div>
                    )}

                    {/* Duplicate Safeguard Notice */}
                    {duplicate && (
                        <div className="p-2.5 rounded-xl bg-status-pending-bg/80 border border-status-pending-text/25 space-y-1.5">
                            <div className="flex items-start gap-2 text-[11px] text-status-pending-text">
                                <AppIcon name="warning" className="text-[15px] shrink-0 mt-0.5" />
                                <span>
                                    v{duplicate.releaseVersion} was already broadcast to this scope (
                                    {duplicate.delivered}/{duplicate.targeted} delivered ·{' '}
                                    {duplicate.sentAt || 'earlier'}).
                                </span>
                            </div>
                            <label className="flex items-center gap-2 text-[11px] font-medium text-on-surface cursor-pointer pl-5">
                                <input
                                    type="checkbox"
                                    checked={allowResend}
                                    onChange={(e) => {
                                        setAllowResend(e.target.checked);
                                        setConfirmStep(false);
                                    }}
                                    className="rounded accent-primary cursor-pointer"
                                />
                                <span>Allow re-sending this release announcement</span>
                            </label>
                        </div>
                    )}

                    {/* Form Fields */}
                    <div className="space-y-2.5">
                        <div className="grid grid-cols-3 gap-2">
                            <div className="col-span-2">
                                <label className="text-xs font-medium text-on-surface-variant block mb-1">
                                    Title
                                </label>
                                <input
                                    type="text"
                                    maxLength={80}
                                    value={title}
                                    onChange={(e) => {
                                        setTitle(e.target.value);
                                        setConfirmStep(false);
                                    }}
                                    placeholder="SplitNest UI Update"
                                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-border-subtle text-xs text-on-surface focus:outline-none focus:border-primary"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-medium text-on-surface-variant block mb-1">
                                    Release tag
                                </label>
                                <input
                                    type="text"
                                    maxLength={32}
                                    value={releaseVersion}
                                    onChange={(e) => {
                                        setReleaseVersion(e.target.value);
                                        setAllowResend(false);
                                        setConfirmStep(false);
                                    }}
                                    placeholder="2.1.0"
                                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-border-subtle text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-medium text-on-surface-variant block mb-1">
                                Message ({body.length}/240)
                            </label>
                            <textarea
                                rows={2}
                                maxLength={240}
                                value={body}
                                onChange={(e) => {
                                    setBody(e.target.value);
                                    setConfirmStep(false);
                                }}
                                placeholder="Describe what improved and invite users to view What's New..."
                                className="w-full p-2.5 rounded-xl bg-surface-container-low border border-border-subtle text-xs text-on-surface focus:outline-none focus:border-primary resize-none"
                            />
                        </div>

                        <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                            <input
                                type="checkbox"
                                checked={excludeSelf}
                                onChange={(e) => {
                                    setExcludeSelf(e.target.checked);
                                    setConfirmStep(false);
                                }}
                                className="rounded accent-primary cursor-pointer"
                            />
                            <span>Exclude this organizer device from receiving the broadcast</span>
                        </label>
                    </div>

                    {/* Action Bar */}
                    <div className="flex items-center gap-2 pt-0.5">
                        {confirmStep && (
                            <button
                                type="button"
                                disabled={broadcastMutation.isPending}
                                onClick={() => setConfirmStep(false)}
                                className="h-9 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container border border-border-subtle text-xs font-semibold text-on-surface cursor-pointer transition-colors"
                            >
                                Cancel
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={!canSend}
                            onClick={handleTriggerSend}
                            className={`flex-1 h-9 px-3.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                                confirmStep
                                    ? 'bg-[#065F46] hover:bg-[#004532] text-white'
                                    : 'bg-primary hover:bg-primary-dark text-on-primary'
                            }`}
                        >
                            <AppIcon
                                name={broadcastMutation.isPending ? 'sync' : 'send'}
                                className={`text-[15px] ${broadcastMutation.isPending ? 'animate-spin' : ''}`}
                            />
                            <span>
                                {broadcastMutation.isPending
                                    ? 'Sending...'
                                    : confirmStep
                                      ? `Confirm Send to ${eligibleCount} ${eligibleCount === 1 ? 'Device' : 'Devices'}`
                                      : 'Send Release Announcement'}
                            </span>
                        </button>
                    </div>

                    {/* Recent Broadcast Log */}
                    {summary && summary.recentBroadcasts.length > 0 && (
                        <div className="pt-2 border-t border-border-subtle space-y-1.5">
                            <span className="text-[11px] font-medium text-on-surface-variant block">
                                Recent broadcasts
                            </span>
                            {summary.recentBroadcasts.slice(0, 3).map((b) => (
                                <div
                                    key={b.broadcastId || `${b.scopeKey}-${b.sentAt}`}
                                    className="px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-border-subtle/70 flex items-center justify-between gap-2 text-[11px]"
                                >
                                    <div className="min-w-0">
                                        <span className="font-semibold text-on-surface truncate block">
                                            {b.title}
                                            {b.releaseVersion ? ` (v${b.releaseVersion})` : ''}
                                        </span>
                                        <span className="text-on-surface-variant truncate block">
                                            {b.groupName} · {b.sentAt || 'recently'}
                                        </span>
                                    </div>
                                    <span className="font-mono font-semibold text-primary shrink-0 tabular-nums">
                                        {b.delivered}/{b.targeted}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};

export default AdminBroadcastCard;
