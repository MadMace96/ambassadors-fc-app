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
