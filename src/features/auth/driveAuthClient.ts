import {
  clearDriveAccessToken,
  connectGoogleDriveAccount,
  DRIVE_WORKSPACE_SCOPES,
  disconnectGoogleDriveAccount,
  getDriveAccessToken,
  getDriveConnectedEmail,
  hasDriveAccessToken
} from '../../core/driveOAuthClient.ts';

export {
  clearDriveAccessToken,
  DRIVE_WORKSPACE_SCOPES,
  disconnectGoogleDriveAccount,
  getDriveAccessToken,
  hasDriveAccessToken
};

export function getConnectedDriveAccountEmail(): string {
  return getDriveConnectedEmail();
}

export function hasConnectedDriveToken(): boolean {
  return hasDriveAccessToken();
}

export async function connectGoogleDriveWithOAuth(): Promise<{ accessToken: string; email: string }> {
  const res = await connectGoogleDriveAccount();
  if (!res.ok) {
    throw new Error(res.error || 'Google Drive connection failed.');
  }
  const accessToken = getDriveAccessToken();
  if (!accessToken) {
    throw new Error('Google Drive permission was not granted.');
  }
  return {
    accessToken,
    email: res.email || getDriveConnectedEmail()
  };
}
