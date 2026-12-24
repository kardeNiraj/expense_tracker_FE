import { apiFetch } from './client';
import { getDeviceIdSync, getDevicePlatformLabel } from '../utils/deviceIdentity';
import type {
    AdminDeleteRoomResponse,
    AdminLoginResponse,
    AdminUpdateDevicePayload,
    AdminVerifyResponse,
    DeviceStateResponse,
} from './types';

function getUserAgentSnippet(): string {
    if (typeof navigator === 'undefined') return '';
    return (navigator.userAgent || '').slice(0, 300);
}

export async function loginAdminApi(passcode: string): Promise<AdminLoginResponse> {
    return apiFetch<AdminLoginResponse>('/admin/login', {
        method: 'POST',
        body: JSON.stringify({
            passcode: passcode.trim(),
            deviceId: getDeviceIdSync(),
        }),
    });
}

export async function unlockRoomAdminApi(): Promise<AdminLoginResponse> {
    return apiFetch<AdminLoginResponse>('/admin/room-unlock', {
        method: 'POST',
        body: JSON.stringify({}),
    });
}

export async function verifyAdminTokenApi(): Promise<AdminVerifyResponse> {
    return apiFetch<AdminVerifyResponse>('/admin/verify', { method: 'GET' });
}

export async function deleteAdminRoomApi(groupId: string): Promise<AdminDeleteRoomResponse> {
    return apiFetch<AdminDeleteRoomResponse>(`/admin/rooms/${encodeURIComponent(groupId)}`, {
        method: 'DELETE',
    });
}

export async function heartbeatDeviceApi(params: {
    claimedPerson?: string | null;
    activePerson?: string | null;
}): Promise<DeviceStateResponse> {
    return apiFetch<DeviceStateResponse>('/devices/heartbeat', {
        method: 'POST',
        body: JSON.stringify({
            deviceId: getDeviceIdSync(),
            platform: getDevicePlatformLabel(),
            claimedPerson: params.claimedPerson ?? null,
            activePerson: params.activePerson ?? null,
        }),
    });
}

export async function claimDeviceApi(person: string): Promise<DeviceStateResponse> {
    return apiFetch<DeviceStateResponse>('/devices/claim', {
        method: 'POST',
        body: JSON.stringify({
            deviceId: getDeviceIdSync(),
            person: person.trim(),
            platform: getDevicePlatformLabel(),
            userAgent: getUserAgentSnippet(),
        }),
    });
}

export async function requestClaimApprovalApi(person: string): Promise<DeviceStateResponse> {
    return apiFetch<DeviceStateResponse>('/devices/request-approval', {
        method: 'POST',
        body: JSON.stringify({
            deviceId: getDeviceIdSync(),
            person: person.trim(),
            platform: getDevicePlatformLabel(),
            userAgent: getUserAgentSnippet(),
        }),
    });
}

export async function unclaimDeviceApi(passcode?: string): Promise<DeviceStateResponse> {
    return apiFetch<DeviceStateResponse>('/devices/unclaim', {
        method: 'POST',
        body: JSON.stringify({
            deviceId: getDeviceIdSync(),
            ...(passcode ? { passcode } : {}),
        }),
    });
}

function buildScopeHeaders(scopeGroupId?: string | null): Record<string, string> | undefined {
    if (scopeGroupId === undefined) return undefined;
    return { 'x-group-id': scopeGroupId || 'ALL' };
}

function buildScopeQuery(scopeGroupId?: string | null): string {
    if (scopeGroupId === undefined) return '';
    return `?groupId=${encodeURIComponent(scopeGroupId || 'ALL')}`;
}

export async function updateAdminDeviceApi(
    deviceId: string,
    updates: AdminUpdateDevicePayload,
    scopeGroupId?: string | null
): Promise<DeviceStateResponse> {
    return apiFetch<DeviceStateResponse>(
        `/admin/devices/${encodeURIComponent(deviceId)}${buildScopeQuery(scopeGroupId)}`,
        {
            method: 'PATCH',
            headers: buildScopeHeaders(scopeGroupId),
            body: JSON.stringify(updates),
        }
    );
}

export async function setPersonLockApi(
    person: string,
    locked: boolean,
    scopeGroupId?: string | null
): Promise<{ person: string; locked: boolean; updatedAt: string; updatedBy: string }> {
    return apiFetch(
        `/admin/locks/${encodeURIComponent(person)}${buildScopeQuery(scopeGroupId)}`,
        {
            method: 'PUT',
            headers: buildScopeHeaders(scopeGroupId),
            body: JSON.stringify({ locked }),
        }
    );
}

export async function setBulkPersonLocksApi(
    locked: boolean,
    people?: string[],
    scopeGroupId?: string | null
): Promise<Array<{ person: string; locked: boolean; updatedAt: string; updatedBy: string }>> {
    return apiFetch(`/admin/locks${buildScopeQuery(scopeGroupId)}`, {
        method: 'POST',
        headers: buildScopeHeaders(scopeGroupId),
        body: JSON.stringify({
            locked,
            ...(people && people.length > 0 ? { people } : {}),
        }),
    });
}

