export type AttendanceStatus = 'present' | 'absent';
export type FitnessStatus = 'fit' | 'limited' | 'injured' | 'out_of_town';
export type RubricRole = 'CB' | 'FB' | 'CM' | 'AM' | 'ST' | 'GK';
export type EvalNumericRating = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type EvalTierKey = 'below_standard' | 'standard' | 'exceeding';
export type EvalRating = EvalNumericRating | EvalTierKey | 'not_observed' | null;
export type EvalStreamKey = 'training' | 'matchday';
export type ScoreGateState = 'draft_gated' | 'released_to_player';

export interface UserAccessProfileRecord {
  email?: string;
  name?: string;
  role?: string;
  teams?: string[];
  teamCodes?: string[];
  avatarUrl?: string;
  dob?: string;
  school?: string;
  grade?: string;
  preferredFoot?: string;
  bio?: string;
  status?: string;
  profileUpdatedAt?: number;
  updatedAt?: number;
}

export interface PlayerReflectionEntry {
  id: string;
  sessionId?: string;
  sessionTitle?: string;
  teamName: string;
  playerName: string;
  playerEmail?: string;
  note: string;
  confidence?: number;
  createdAt: number;
}

export interface ClubBrandingConfig {
  clubName: string;
  crestUrl: string;
  primaryColor: string;
  primaryMidColor: string;
  accentColor: string;
  accentDarkColor?: string;
  printHeaderMotto: string;
  printMotto?: string;
  updatedAt?: number;
}

export interface RubricCriterionCell {
  criterion: string;
  rating: EvalRating;
  notes?: string;
}

export interface PlayerEvaluationWindow {
  rubricRole: RubricRole;
  stream?: EvalStreamKey;
  scoreGateState?: ScoreGateState;
  evaluatedAt?: string;
  evaluator?: string;
  summaryNote?: string;
  technicalPrerequisite: Record<string, RubricCriterionCell>;
  defendingPhase: Record<string, RubricCriterionCell>;
  attackingPhase: Record<string, RubricCriterionCell>;
}

export interface DevelopmentGoal {
  id: string;
  text: string;
  achieved: boolean;
}

export interface FeedbackLogEntry {
  id: string;
  date: string;
  author: string;
  category: string;
  note: string;
  visibility?: 'private' | 'public';
  sourceGameId?: string;
}

export interface AttendanceHistoryEntry {
  date: string;
  status: AttendanceStatus;
  reason?: string;
  eventTitle?: string;
}

export interface PlayerRecord {
  id: string;
  playerIdentityId?: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  dob?: string;
  school?: string;
  grade?: string;
  jerseyNumber?: string;
  nickname?: string;
  preferredFoot?: string;
  positions: string[];
  depthRankings?: Record<string, number>;
  fitnessStatus?: FitnessStatus;
  rubricRole?: RubricRole;
  present?: boolean;
  attendanceStatus?: AttendanceStatus;
  absenceReason?: string;
  attendanceHistory?: AttendanceHistoryEntry[];
  superpowers?: string;
  nextLevelFocus?: string;
  developmentGoals?: DevelopmentGoal[];
  feedbackLog?: FeedbackLogEntry[];
  evaluations?: Record<string, PlayerEvaluationWindow>;
  veoClips?: Array<Record<string, unknown>>;
  isCallUp?: boolean;
  gameOnly?: boolean;
  trainOnly?: boolean;
  sourceTeam?: string;
  updatedAt?: number;
}

export interface FormationSlot {
  id?: string;
  pos: string;
  x: number;
  y: number;
  playerName?: string;
}

export interface SessionEditorPresence {
  userId: string;
  deviceId: string;
  displayName: string;
  lastHeartbeatAt: number;
}

export interface SessionPart {
  id?: string;
  type: string;
  title: string;
  duration: number;
  position?: number;
  sortOrder?: number;
  version?: number;
  lastEditedByUserId?: string;
  lastEditedByDeviceId?: string;
  lastEditedAt?: number;
  updatedAt?: number;
  builderTabId?: string;
  builderTabLabel?: string;
  category?: string;
  subCategory?: string;
  gifUrl?: string;
  driveFileId?: string;
  driveFolderId?: string;
  driveFileName?: string;
  youtubeUrl?: string;
  videoUrl?: string;
  defaultMuted?: boolean;
  videoVariations?: DrillVideoVariation[];
  coachingPoints?: string;
  notes?: string;
  assignedCoaches?: string[];
  tags?: string[];
  referenceLinks?: string[];
  comments?: DrillComment[];
  scrimmageNavy?: string[];
  scrimmageWhite?: string[];
  scrimmageNavyColor?: string;
  scrimmageWhiteColor?: string;
  scrimmageNavyFormation?: string;
  scrimmageWhiteFormation?: string;
  scrimmageNavySlots?: FormationSlot[];
  scrimmageWhiteSlots?: FormationSlot[];
  scrimmageGuests?: Array<Record<string, unknown>>;
}

export interface SessionRecord {
  id: string;
  team?: string;
  title: string;
  date: string;
  time?: string;
  coach?: string;
  createdByName?: string;
  createdByEmail?: string;
  sessionCoachingPoints?: string;
  parts: SessionPart[];
  hiddenPhaseTabs?: string[];
  tabOrder?: string[];
  attendanceSnapshot?: Array<{ name: string; status: AttendanceStatus; reason?: string }>;
  isDemoSeed?: boolean;
  isPlaceholder?: boolean;
  version?: number;
  lastEditedByUserId?: string;
  lastEditedByDeviceId?: string;
  lastEditedAt?: number;
  clientMutationId?: string;
  duplicatedFromSessionId?: string | null;
  activeEditors?: SessionEditorPresence[];
  archived?: boolean;
  deletedAt?: number;
  deletedByUserId?: string;
  updatedAt?: number;
}

export interface SetPiecePin {
  x: number;
  y: number;
  label: string;
}

export interface SetPieceScenario {
  primaryTaker: string;
  backupTaker: string;
  targetRoles: string;
  notes: string;
  pins: SetPiecePin[];
}

export type SetPieceMap = Record<'att_corner' | 'def_corner' | 'free_kick' | 'throw_in', SetPieceScenario>;

export interface MatchStatTag {
  id: string;
  playerName: string;
  assistPlayerName?: string;
  category: string;
  quality: 'positive' | 'neutral' | 'negative';
  minute: string;
  half?: number;
  x?: number;
  y?: number;
  pitchZone?: string;
  note?: string;
  veoUrl?: string;
  syncedTo360?: boolean;
  createdAt: number;
}

export type MatchNoteCategory = 'team' | 'work_on' | 'positive' | 'tactical' | 'wellness' | string;

export interface MatchCoachingNote {
  id: string;
  createdAt: number;
  half: number;
  minute: string;
  playerName: string;
  playerNames?: string[];
  position?: string;
  category: MatchNoteCategory;
  text: string;
  authorName?: string;
  audioDataUrl?: string;
  audioMimeType?: string;
  audioDurationMs?: number;
  needsTranscript?: boolean;
}

export interface GameRecord {
  id: string;
  opponent: string;
  date: string;
  time?: string;
  location?: string;
  competition?: string;
  matchType?: 'league' | 'cup' | 'friendly' | 'tournament' | 'scrimmage' | string;
  goalsFor?: number;
  goalsAgainst?: number;
  halfDurationMins?: number;
  halfDurationsSeconds?: Record<number, number>;
  completedHalves?: number[];
  formation?: string;
  opponentFormation?: string;
  showOpponentOverlay?: boolean;
  setPieces?: SetPieceMap;
  halftimeTalk?: string;
  postGameNotes?: string;
  lineups?: Record<number, FormationSlot[]>;
  subLogs?: Array<{ minute: string; off: string; on: string; half?: number }>;
  matchStatTags?: MatchStatTag[];
  matchNotes?: MatchCoachingNote[];
  deletedSyncEntryIds?: string[];
  includeTrainOnlyOverride?: boolean;
  updatedAt?: number;
}

export interface DrillComment {
  id: string;
  authorName: string;
  authorEmail?: string;
  authorRole?: string;
  text: string;
  addressed?: boolean;
  addressedBy?: string;
  addressedAt?: number;
  replyText?: string;
  replyBy?: string;
  replyAt?: number;
  createdAt: number;
}

export interface DrillVideoVariation {
  id?: string;
  label?: string;
  url: string;
  defaultMuted?: boolean;
  channelName?: string;
  channelUrl?: string;
}

export interface DrillRecord {
  id: string;
  title: string;
  category: string;
  subCategory?: string;
  duration?: number;
  tags?: string[];
  gifUrl?: string;
  driveFileId?: string;
  driveFolderId?: string;
  driveFileName?: string;
  youtubeUrl?: string;
  videoUrl?: string;
  vimeoUrl?: string;
  thumbUrl?: string;
  defaultMuted?: boolean;
  videoVariations?: DrillVideoVariation[];
  channelName?: string;
  channelUrl?: string;
  extraLinks?: string;
  coachingPoints?: string;
  notes?: string;
  comments?: DrillComment[];
  customEdited?: boolean;
  isCustomAdded?: boolean;
  deleted?: boolean;
  sortOrder?: number;
  updatedAt?: number;
}

export interface VideoRecord {
  id?: string;
  title: string;
  url: string;
  category?: string;
  subCategory?: string;
  tags?: string[];
  defaultMuted?: boolean;
  channelName?: string;
  channelUrl?: string;
  customEdited?: boolean;
  updatedAt?: number;
}

export interface TeamFilmLinkRecord {
  id: string;
  teamName?: string;
  title: string;
  url: string;
  playerName?: string;
  category?: string;
  libraryVideoId?: string;
  sourceCategory?: string;
  eventDate?: string;
  notes?: string;
  createdByName?: string;
  createdByEmail?: string;
  createdAt: number;
  updatedAt: number;
}

export interface DocCurriculumTheme {
  monthKey: string;
  title: string;
  keywords: string[];
  focusSummary?: string;
  updatedBy?: string;
  updatedAt?: number;
}

export interface SeasonRegistryState {
  activeSeasonId: string;
  seasons: Array<{ id: string; label: string; createdAt?: number }>;
}

export interface TeamSnapshot {
  teamName: string;
  teamSlug: string;
  sessions: SessionRecord[];
  games: GameRecord[];
  roster: PlayerRecord[];
  gameRoster: PlayerRecord[];
  teamFilmLinks?: TeamFilmLinkRecord[];
  deletedSessionIds: Record<string, number>;
  deletedGameIds: Record<string, number>;
  deletedPlayerIds: Record<string, number>;
  deletedTeamFilmIds?: Record<string, number>;
  updatedAt: number;
}

export type ClubNotificationKind =
  | 'training_scheduled'
  | 'session_plan_posted'
  | 'game_scheduled'
  | 'drill_comment_added'
  | 'player_goals_updated'
  | 'video_posted'
  | 'video_watched'
  | 'drill_posted'
  | 'player_review_added'
  | 'player_film_posted';

export type ClubNotificationEntityType = 'session' | 'game' | 'drill' | 'player' | 'video' | 'player_film';

export interface PublishNotificationInput {
  kind: ClubNotificationKind;
  teamName: string;
  entityId: string;
  entityType: ClubNotificationEntityType;
  title: string;
  eventDate: string;
  eventTime?: string;
  location?: string;
  targetRoles?: string[];
  targetEmails?: string[];
  targetPlayerId?: string;
  targetPlayerName?: string;
  requiredLibraryAccess?: 'videos' | 'drills';
  dedupeId?: string;
}

export interface ClubActivityNotification {
  id: string;
  kind: ClubNotificationKind;
  teamName: string;
  entityId: string;
  entityType: ClubNotificationEntityType;
  title: string;
  eventDate: string;
  eventTime?: string;
  location?: string;
  targetRoles?: string[];
  targetEmails?: string[];
  targetPlayerId?: string;
  targetPlayerName?: string;
  requiredLibraryAccess?: 'videos' | 'drills';
  actorName: string;
  actorEmail?: string;
  createdAt: number;
}

export type TaxonomySectionKey = 'categories' | 'subCategories' | 'tags';

export interface ClubTaxonomyConfig {
  categories: string[];
  subCategories: string[];
  tags: string[];
  updatedAt?: number;
}
