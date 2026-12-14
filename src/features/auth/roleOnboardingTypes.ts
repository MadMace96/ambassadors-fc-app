export type RoleOnboardingKey =
  | 'Head Coach'
  | 'Assistant Coach'
  | 'Team Manager'
  | 'Club Admin'
  | 'Player';

export type OnboardingPreviewTab =
  | 'calendar'
  | 'builder'
  | 'gameday'
  | 'drills'
  | 'videos'
  | 'roster'
  | 'profile'
  | 'settings';

export type OnboardingActionTarget = OnboardingPreviewTab | 'learning-suite';
