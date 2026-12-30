import { apiFetch } from './client';
import {
    getDeviceIdSync,
    getDevicePlatformLabel,
    getStoredClaimedPerson,
} from '../utils/deviceIdentity';
import type {
    AdminBroadcastSummary,
    NotifyPaymentSentPayload,
    NotifyPaymentSentResponse,
    PingCreditorPayload,
    PingCreditorResponse,
    PushDeviceStatusResponse,
    PushPublicConfig,
    PushSubscribeResponse,
    RemindParticipantPayload,
    RemindParticipantResponse,
    SendAdminBroadcastPayload,
    SendAdminBroadcastResponse,
    TestPushResponse,
    WebPushSubscriptionPayload,
} from './types';

export async function getVapidPublicKeyApi(): Promise<PushPublicConfig> {
    return apiFetch<PushPublicConfig>('/notifications/vapid-public-key');
}

export async function getPushStatusApi(): Promise<PushDeviceStatusResponse> {
    return apiFetch<PushDeviceStatusResponse>('/notifications/status');
}

export async function subscribePushApi(params: {
    subscription: WebPushSubscriptionPayload;
    person?: string | null;
}): Promise<PushSubscribeResponse> {
    return apiFetch<PushSubscribeResponse>('/notifications/subscribe', {
        method: 'POST',
        body: JSON.stringify({
            subscription: params.subscription,
            deviceId: getDeviceIdSync(),
            person: params.person ?? getStoredClaimedPerson() ?? '',
            platform: getDevicePlatformLabel(),
        }),
    });
}

export async function unsubscribePushApi(
    endpoint?: string
): Promise<{ removedCount: number }> {
    return apiFetch<{ removedCount: number }>('/notifications/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({
            endpoint: endpoint || '',
            deviceId: getDeviceIdSync(),
        }),
    });
}

export async function sendTestPushApi(): Promise<TestPushResponse> {
    return apiFetch<TestPushResponse>('/notifications/test', {
        method: 'POST',
        body: JSON.stringify({}),
    });
}

export async function remindSplitDebtorApi(
    payload: RemindParticipantPayload
): Promise<RemindParticipantResponse> {
    return apiFetch<RemindParticipantResponse>(
        `/split/${encodeURIComponent(payload.splitId)}/remind`,
        {
            method: 'POST',
            body: JSON.stringify({
                from: payload.from,
                fromUserId: payload.fromUserId || null,
                to: payload.to,
                toUserId: payload.toUserId || null,
                requestedBy: payload.requestedBy,
                ...(payload.consolidatedAmount && payload.consolidatedAmount > 0
                    ? { consolidatedAmount: payload.consolidatedAmount }
                    : {}),
                ...(payload.consolidatedCount && payload.consolidatedCount > 1
                    ? { consolidatedCount: payload.consolidatedCount }
                    : {}),
            }),
        }
    );
}

export async function notifyPaymentSentApi(
    payload: NotifyPaymentSentPayload
): Promise<NotifyPaymentSentResponse> {
    const splitIdPath = payload.splitId
        ? `/splits/${encodeURIComponent(payload.splitId)}/notify-payment-sent`
        : '/splits/notify-payment-sent';
    return apiFetch<NotifyPaymentSentResponse>(splitIdPath, {
        method: 'POST',
        body: JSON.stringify({
            splitId: payload.splitId,
            splitIds: payload.splitIds,
            groupId: payload.groupId,
            from: payload.from,
            fromUserId: payload.fromUserId || null,
            to: payload.to,
            toUserId: payload.toUserId || null,
            amount: payload.amount,
            description: payload.description,
            requestedBy: payload.requestedBy,
            ...(payload.settledCurrency ? { settledCurrency: payload.settledCurrency } : {}),
        }),
    });
}

export async function pingCreditorApi(
    payload: PingCreditorPayload
): Promise<PingCreditorResponse> {
    const splitIdPath = payload.splitId
        ? `/splits/${encodeURIComponent(payload.splitId)}/ping-creditor`
        : '/splits/ping-creditor';
    return apiFetch<PingCreditorResponse>(splitIdPath, {
        method: 'POST',
        body: JSON.stringify({
            splitId: payload.splitId,
            splitIds: payload.splitIds,
            groupId: payload.groupId,
            from: payload.from,
            fromUserId: payload.fromUserId || null,
            to: payload.to,
            toUserId: payload.toUserId || null,
            amount: payload.amount,
            description: payload.description,
            requestedBy: payload.requestedBy,
            needsUpi: Boolean(payload.needsUpi),
            ...(payload.settledCurrency ? { settledCurrency: payload.settledCurrency } : {}),
        }),
    });
}

export async function getAdminBroadcastSummaryApi(params?: {
    groupId?: string | null;
    releaseVersion?: string;
    excludeSelf?: boolean;
}): Promise<AdminBroadcastSummary> {
    const query = new URLSearchParams();
    if (params?.groupId) query.set('groupId', params.groupId);
    if (params?.releaseVersion) query.set('releaseVersion', params.releaseVersion);
    if (params?.excludeSelf) query.set('excludeSelf', 'true');
    const qs = query.toString();
    return apiFetch<AdminBroadcastSummary>(
        `/admin/notifications/broadcast${qs ? `?${qs}` : ''}`
    );
}

export async function sendAdminBroadcastApi(
    payload: SendAdminBroadcastPayload
): Promise<SendAdminBroadcastResponse> {
    return apiFetch<SendAdminBroadcastResponse>('/admin/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

