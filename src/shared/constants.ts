import type { ClubBrandingConfig, DrillRecord, FormationSlot, RubricRole } from './contracts.ts';
import { getRoleRubricCriteriaMap, POSITIONAL_RUBRIC_SECTIONS, type RubricSectionKey } from './positionalRubric.ts';
import { DRILL_QUICK_TAG_GROUPS_LIST } from './technicalTaxonomy.ts';

export const CLUB_ADMIN_EMAIL = 'mmaddox@ambassadorsfootball.org';
export const APP_VERSION = '4.9.1';
export const GOOGLE_SHEET_ID = '1gdpFb4qxZpsMU9gX80SfMsXdhd_doKlUPOTRy2NHe8w';
export const DRILLS_GOOGLE_SHEET_ID = '1MKB8hdLU_Vi_DBW4frUbDRec084x519yXw4IruDQhH4';
export const DRILLS_DEFAULT_GIDS = ['1745720320', '0'];
export const GITHUB_REPO_OWNER = 'MadMace96';
export const GITHUB_REPO_NAME = 'ambassadors-fc-app';
export const DEFAULT_DRILL_MEDIA_DRIVE_FOLDER_ID = '1e3IIoBc1i-ApSuHQkhnkEZFxemkqpifo';
export const DEFAULT_DRILL_MEDIA_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1e3IIoBc1i-ApSuHQkhnkEZFxemkqpifo?dmr=1&ec=wgc-drive-hero-goto';

export const DEFAULT_CLUB_BRANDING: ClubBrandingConfig = {
  clubName: 'Ambassadors FC',
  crestUrl: 'Logo-ambassadors.png',
  primaryColor: '#0A2647',
  primaryMidColor: '#1e4e8c',
  accentColor: '#059669',
  printHeaderMotto: 'Individual Development Plan & Seasonal Review'
};

export const RUBRIC_MATRIX: Record<
  RubricRole,
  Record<RubricSectionKey, Record<string, string>>
> = {
  CB: getRoleRubricCriteriaMap('CB'),
  FB: getRoleRubricCriteriaMap('FB'),
  CM: getRoleRubricCriteriaMap('CM'),
  AM: getRoleRubricCriteriaMap('AM'),
  ST: getRoleRubricCriteriaMap('ST'),
  GK: getRoleRubricCriteriaMap('GK')
};

export const EVAL_WINDOW_META = [
  { id: 'session_1', label: 'Session 1', shortLabel: 'Session 1' },
  { id: 'session_2', label: 'Session 2', shortLabel: 'Session 2' },
  { id: 'session_3', label: 'Session 3', shortLabel: 'Session 3' }
];

export const EVAL_RUBRIC_SECTIONS = POSITIONAL_RUBRIC_SECTIONS.CM;
export const GK_EVAL_RUBRIC_SECTIONS = POSITIONAL_RUBRIC_SECTIONS.GK;

export const DEFAULT_DRILLS: DrillRecord[] = [
  {
    id: 'drill_3player_give_go',
    title: '3-Player Give & Go Combination (4-Pole Line)',
    category: 'Technical',
    subCategory: 'Passing Types',
    duration: 15,
    tags: ['One-Two', 'Return Pass', 'movement'],
    gifUrl: 'drills/3-player-give-and-go-4-pole.gif',
    coachingPoints: '• Check shoulder before receiving\n• Firm 1-touch wall passes\n• Accelerate into pockets between poles',
    notes: '4 central poles spaced 6 yards apart with left and right passing lanes.'
  },
  {
    id: 'drill_5person_get_angle_triangle',
    title: '5-Person Get Angle Triangle',
    category: 'Technical',
    subCategory: 'Passing Types',
    duration: 15,
    tags: ['Split', 'Return Pass', 'angles'],
    gifUrl: 'drills/5-person get angle triangle.gif',
    coachingPoints: '• Create supporting passing angles immediately after the pass\n• Open hips to see both corners of the triangle\n• Crisp 1- and 2-touch ball circulation',
    notes: '5-player triangle passing and angle-support rotation.'
  }
];

export const DRILL_QUICK_TAG_GROUPS: Array<{ group: string; tags: string[] }> = DRILL_QUICK_TAG_GROUPS_LIST;

export const COMMON_DRILL_QUICK_TAGS = DRILL_QUICK_TAG_GROUPS.flatMap(g => g.tags);

export const GAME_NOTE_TOPIC_RULES = [
  { id: 'finishing', label: 'Finishing & Shooting', regex: /\b(finish(ing|es|ed)?|shoot(ing)?|shots?|scor(e|ing)|clinical|final\s*third|strike(s|r)?|volley(s)?|curling|chip|laces|instep)\b/i, drillKeywords: ['finishing', 'finish', 'shooting', 'shoot', 'shot', 'side foot finish', '1v1 w/keeper', 'curling', 'half volley', 'volley', 'header', 'chip', 'laces', 'instep', 'goal', 'final third', 'striker', 'combo to goal'] },
  { id: 'first_touch', label: 'Control & First Touch', regex: /\b(first\s*touch|1st\s*touch|touch(es)?|receiv(e|ing)|ball\s*control|trap(ping)?|turn(ing)?|open(ing)?(\s*up)?|aerial)\b/i, drillKeywords: ['first touch', '1st touch', 'control & first touch', 'opening', 'turning', 'aerial', 'touch', 'receiving', 'receive', 'control', 'turn', 'juggling'] },
  { id: 'passing', label: 'Passing Types & Final Third Passes', regex: /\b(pass(ing|es)?|combin(e|ing|ation)|combo|through\s*(ball|pass)|thru\s*ball|one[- ]?two|wall\s*pass|return\s*pass|cut\s*back|long\s*ball|set(\s*pass)?|split(s|ting)?|build\s*up|triangle)\b/i, drillKeywords: ['passing types', 'final third passes', 'passing', 'pass', 'one-two', 'return pass', 'split', 'long ball', 'set', 'through pass', 'cross', 'cut back', 'combination', 'combo', 'triangle', 'build up', 'through ball'] },
  { id: 'possession', label: 'Possession & Rondo', regex: /\b(possess(ion)?|rondo|keep\s*(away|ball)|tight\s*space(s)?|circulat(e|ion)|retain(ing)?)\b/i, drillKeywords: ['possession', 'rondo', '4v1', 'keep away', 'tight space', 'box', 'overload', 'support'] },
  { id: 'pressing', label: 'Pressing & Defending', regex: /\b(press(ing|ure|ed)?|defend(ing|s)?|defensive|tackl(e|ing)|1v1|cover|compact(ness)?|recover(y|ing)?|mark(ing)?|delay)\b/i, drillKeywords: ['defending', 'defend', 'defensive', 'pressing', 'press', 'pressure', 'tackling', 'tackle', '1v1', 'cover', 'compact', 'block'] },
  { id: 'transition', label: 'Transition & Counter-Attack', regex: /\b(transition(s|ing)?|counter[- ]?attack(ing)?|counter|win\s*ball|react(ion)?|switch(ing)?\s*play)\b/i, drillKeywords: ['transition', 'counter', 'switch', 'wave', 'recover', 'break', 'attacking'] },
  { id: 'crossing', label: 'Wide Play & Crossing', regex: /\b(cross(ing|es)?|cut\s*back|wing(s|er)?|wide\s*(play|area)?|overlap(s|ping)?|underlap(s|ping)?|flank|service)\b/i, drillKeywords: ['crossing', 'cross', 'cut back', 'wide', 'overlap', 'underlap', 'flank', 'service', 'wing'] },
  { id: 'dribbling', label: 'Dribbling & 1v1 Moves', regex: /\b(dribbl(e|ing)|moves|protect\s*ball|post\s*up|creating\s*space|running\s*w\/?\s*ball|beat\s*(a|the)?\s*man|feint(s)?|skill(s)?|ball\s*mastery|step[- ]?over)\b/i, drillKeywords: ['dribbling', 'dribble', 'protect ball', 'post up moves', '1v1 attacking moves', '1v1 creating space', 'running w/ball', 'moves', '1v1', 'feint', 'skill', 'ball mastery'] },
  { id: 'goalkeeping', label: 'Goalkeeping', regex: /\b(goalkeep(er|ing)|gk|keeper(s)?|save(s|ing)?|shot\s*stop(ping)?|distribut(e|ion)|box\s*command)\b/i, drillKeywords: ['gk', 'goalkeeper', 'goalkeeping', 'keeper', 'shot stop', 'handling', 'distribution', 'diving'] },
  { id: 'fitness', label: 'Fitness & Speed / Agility', regex: /\b(fitness|condition(ing)?|stamina|tired|fatigue|sprint(s|ing)?|speed|agility|saq|endurance)\b/i, drillKeywords: ['fitness', 'conditioning', 'sprint', 'speed', 'agility', 'saq', 'endurance', 'activation'] },
  { id: 'set_pieces', label: 'Set Pieces & Heading', regex: /\b(set\s*piece(s)?|corner(s)?|free\s*kick(s)?|throw[- ]?in(s)?|head(ing|er|ers))\b/i, drillKeywords: ['set piece', 'corner', 'free kick', 'heading', 'header'] }
];

export const GAME_NOTE_STOPWORDS = new Set([
  'about', 'after', 'again', 'against', 'almost', 'already', 'also', 'always', 'another', 'around',
  'because', 'before', 'being', 'better', 'between', 'coach', 'could', 'doing', 'during', 'every',
  'first', 'focus', 'front', 'games', 'going', 'gotta', 'great', 'halftime', 'having', 'issues',
  'match', 'more', 'much', 'needed', 'needs', 'next', 'notes', 'other', 'overall', 'people',
  'player', 'players', 'practice', 'really', 'second', 'session', 'should', 'since', 'some',
  'start', 'still', 'strong', 'team', 'their', 'there', 'these', 'they', 'thing', 'things',
  'think', 'this', 'those', 'today', 'tomorrow', 'training', 'under', 'very', 'want', 'week',
  'well', 'were', 'what', 'when', 'where', 'which', 'while', 'with', 'work', 'working', 'would'
]);

export const POSITION_COLUMNS = [
  { key: 'GK', label: 'GK' }, { key: 'CB', label: 'CB' }, { key: 'WB', label: 'WB' },
  { key: 'CM', label: 'CM' }, { key: 'AM', label: 'AM' }, { key: 'ST', label: 'ST' }
];

export const FORMATIONS: Record<string, FormationSlot[]> = {
  '4-3-2': [
    { pos: 'GK', x: 50, y: 92 },
    { pos: 'LB', x: 14, y: 76 }, { pos: 'CB', x: 38, y: 78 }, { pos: 'CB', x: 62, y: 78 }, { pos: 'RB', x: 86, y: 76 },
    { pos: 'CM', x: 28, y: 51 }, { pos: 'CM', x: 50, y: 54 }, { pos: 'CM', x: 72, y: 51 },
    { pos: 'ST', x: 36, y: 25 }, { pos: 'ST', x: 64, y: 25 }
  ],
  '4-2-3': [
    { pos: 'GK', x: 50, y: 92 },
    { pos: 'LB', x: 14, y: 76 }, { pos: 'CB', x: 38, y: 78 }, { pos: 'CB', x: 62, y: 78 }, { pos: 'RB', x: 86, y: 76 },
    { pos: 'CM', x: 35, y: 54 }, { pos: 'CM', x: 65, y: 54 },
    { pos: 'LW', x: 20, y: 27 }, { pos: 'ST', x: 50, y: 22 }, { pos: 'RW', x: 80, y: 27 }
  ],
  '4-4-1': [
    { pos: 'GK', x: 50, y: 92 },
    { pos: 'LB', x: 14, y: 76 }, { pos: 'CB', x: 38, y: 78 }, { pos: 'CB', x: 62, y: 78 }, { pos: 'RB', x: 86, y: 76 },
    { pos: 'LM', x: 14, y: 50 }, { pos: 'CM', x: 38, y: 53 }, { pos: 'CM', x: 62, y: 53 }, { pos: 'RM', x: 86, y: 50 },
    { pos: 'ST', x: 50, y: 24 }
  ],
  '3-4-2': [
    { pos: 'GK', x: 50, y: 92 },
    { pos: 'CB', x: 24, y: 77 }, { pos: 'CB', x: 50, y: 79 }, { pos: 'CB', x: 76, y: 77 },
    { pos: 'LM', x: 15, y: 52 }, { pos: 'CM', x: 38, y: 54 }, { pos: 'CM', x: 62, y: 54 }, { pos: 'RM', x: 85, y: 52 },
    { pos: 'ST', x: 36, y: 25 }, { pos: 'ST', x: 64, y: 25 }
  ],
  '4-2-2': [
    { pos: 'GK', x: 50, y: 92 },
    { pos: 'LB', x: 16, y: 74 }, { pos: 'LCB', x: 38, y: 77 }, { pos: 'RCB', x: 62, y: 77 }, { pos: 'RB', x: 84, y: 74 },
    { pos: 'LCM', x: 35, y: 53 }, { pos: 'RCM', x: 65, y: 53 },
    { pos: 'LS', x: 36, y: 27 }, { pos: 'RS', x: 64, y: 27 }
  ],
  '3-4-1': [
    { pos: 'GK', x: 50, y: 92 },
    { pos: 'LCB', x: 24, y: 76 }, { pos: 'CB', x: 50, y: 78 }, { pos: 'RCB', x: 76, y: 76 },
    { pos: 'LM', x: 15, y: 52 }, { pos: 'LCM', x: 38, y: 55 }, { pos: 'RCM', x: 62, y: 55 }, { pos: 'RM', x: 85, y: 52 },
    { pos: 'ST', x: 50, y: 25 }
  ],
  '3-3-1': [
    { pos: 'GK', x: 50, y: 92 },
    { pos: 'LB', x: 20, y: 75 }, { pos: 'CB', x: 50, y: 77 }, { pos: 'RB', x: 80, y: 75 },
    { pos: 'LM', x: 18, y: 51 }, { pos: 'CM', x: 50, y: 53 }, { pos: 'RM', x: 82, y: 51 },
    { pos: 'ST', x: 50, y: 24 }
  ],
  '3-2-2': [
    { pos: 'GK', x: 50, y: 92 },
    { pos: 'LB', x: 20, y: 75 }, { pos: 'CB', x: 50, y: 77 }, { pos: 'RB', x: 80, y: 75 },
    { pos: 'LCM', x: 36, y: 52 }, { pos: 'RCM', x: 64, y: 52 },
    { pos: 'LS', x: 36, y: 25 }, { pos: 'RS', x: 64, y: 25 }
  ],
  '3-2-1': [
    { pos: 'GK', x: 50, y: 91 },
    { pos: 'LB', x: 22, y: 73 }, { pos: 'CB', x: 50, y: 76 }, { pos: 'RB', x: 78, y: 73 },
    { pos: 'LCM', x: 35, y: 50 }, { pos: 'RCM', x: 65, y: 50 },
    { pos: 'ST', x: 50, y: 24 }
  ],
  '2-3-1': [
    { pos: 'GK', x: 50, y: 91 },
    { pos: 'LCB', x: 32, y: 75 }, { pos: 'RCB', x: 68, y: 75 },
    { pos: 'LM', x: 18, y: 50 }, { pos: 'CM', x: 50, y: 52 }, { pos: 'RM', x: 82, y: 50 },
    { pos: 'ST', x: 50, y: 24 }
  ],
  '2-2-1': [
    { pos: 'GK', x: 50, y: 91 },
    { pos: 'LCB', x: 32, y: 74 }, { pos: 'RCB', x: 68, y: 74 },
    { pos: 'LCM', x: 32, y: 49 }, { pos: 'RCM', x: 68, y: 49 },
    { pos: 'ST', x: 50, y: 24 }
  ],
  '4-4-2 Flat': [
    { pos: 'GK', x: 50, y: 93 },
    { pos: 'LB', x: 14, y: 76 }, { pos: 'LCB', x: 38, y: 78 }, { pos: 'RCB', x: 62, y: 78 }, { pos: 'RB', x: 86, y: 76 },
    { pos: 'LM', x: 14, y: 50 }, { pos: 'LCM', x: 38, y: 52 }, { pos: 'RCM', x: 62, y: 52 }, { pos: 'RM', x: 86, y: 50 },
    { pos: 'LS', x: 36, y: 24 }, { pos: 'RS', x: 64, y: 24 }
  ],
  '4-4-2 Diamond': [
    { pos: 'GK', x: 50, y: 93 },
    { pos: 'LB', x: 14, y: 76 }, { pos: 'LCB', x: 38, y: 78 }, { pos: 'RCB', x: 62, y: 78 }, { pos: 'RB', x: 86, y: 76 },
    { pos: 'CDM', x: 50, y: 63 }, { pos: 'LCM', x: 25, y: 50 }, { pos: 'RCM', x: 75, y: 50 }, { pos: 'CAM', x: 50, y: 38 },
    { pos: 'LS', x: 36, y: 22 }, { pos: 'RS', x: 64, y: 22 }
  ],
  '4-3-3': [
    { pos: 'GK', x: 50, y: 93 },
    { pos: 'LB', x: 14, y: 76 }, { pos: 'LCB', x: 38, y: 78 }, { pos: 'RCB', x: 62, y: 78 }, { pos: 'RB', x: 86, y: 76 },
    { pos: 'CDM', x: 50, y: 60 }, { pos: 'LCM', x: 30, y: 48 }, { pos: 'RCM', x: 70, y: 48 },
    { pos: 'LW', x: 18, y: 27 }, { pos: 'ST', x: 50, y: 22 }, { pos: 'RW', x: 82, y: 27 }
  ],
  '4-1-2-3': [
    { pos: 'GK', x: 50, y: 93 },
    { pos: 'LB', x: 14, y: 76 }, { pos: 'LCB', x: 38, y: 78 }, { pos: 'RCB', x: 62, y: 78 }, { pos: 'RB', x: 86, y: 76 },
    { pos: 'CDM', x: 50, y: 62 }, { pos: 'CAM', x: 32, y: 46 }, { pos: 'CAM', x: 68, y: 46 },
    { pos: 'LW', x: 18, y: 26 }, { pos: 'ST', x: 50, y: 21 }, { pos: 'RW', x: 82, y: 26 }
  ],
  '3-5-2': [
    { pos: 'GK', x: 50, y: 93 },
    { pos: 'LCB', x: 24, y: 78 }, { pos: 'CB', x: 50, y: 80 }, { pos: 'RCB', x: 76, y: 78 },
    { pos: 'LWB', x: 14, y: 53 }, { pos: 'LCM', x: 35, y: 55 }, { pos: 'CAM', x: 50, y: 42 }, { pos: 'RCM', x: 65, y: 55 }, { pos: 'RWB', x: 86, y: 53 },
    { pos: 'LS', x: 36, y: 23 }, { pos: 'RS', x: 64, y: 23 }
  ],
  '3-4-3': [
    { pos: 'GK', x: 50, y: 93 },
    { pos: 'LCB', x: 24, y: 78 }, { pos: 'CB', x: 50, y: 80 }, { pos: 'RCB', x: 76, y: 78 },
    { pos: 'LM', x: 15, y: 53 }, { pos: 'LCM', x: 38, y: 55 }, { pos: 'RCM', x: 62, y: 55 }, { pos: 'RM', x: 85, y: 53 },
    { pos: 'LW', x: 20, y: 27 }, { pos: 'ST', x: 50, y: 22 }, { pos: 'RW', x: 80, y: 27 }
  ]
};

export const SCRIMMAGE_FORMATIONS = [
  '4-3-2', '4-2-3', '4-4-1', '3-4-2',
  '4-2-2', '3-4-1', '3-3-1', '3-2-2', '3-2-1', '2-3-1', '2-2-1',
  '4-4-2 Flat', '4-4-2 Diamond', '4-3-3', '4-1-2-3', '3-5-2', '3-4-3'
];

export interface PinnyPaletteOption {
  key: 'navy' | 'white' | 'yellow' | 'orange' | 'blue' | 'red' | 'black';
  label: string;
  shortLabel: string;
  accentColor: string;
  headerBg: string;
  headerText: string;
  tokenClass: string;
}

export const SCRIMMAGE_PINNY_PALETTES: PinnyPaletteOption[] = [
  { key: 'navy', label: 'Navy', shortLabel: 'NAVY', accentColor: '#0A2647', headerBg: '#dbeafe', headerText: '#0A2647', tokenClass: 'pinny-navy' },
  { key: 'white', label: 'White', shortLabel: 'WHITE', accentColor: '#64748b', headerBg: '#e2e8f0', headerText: '#0f172a', tokenClass: 'pinny-white' },
  { key: 'yellow', label: 'Yellow', shortLabel: 'YELLOW', accentColor: '#eab308', headerBg: '#fef9c3', headerText: '#713f12', tokenClass: 'pinny-yellow' },
  { key: 'orange', label: 'Orange', shortLabel: 'ORANGE', accentColor: '#ea580c', headerBg: '#ffedd5', headerText: '#7c2d12', tokenClass: 'pinny-orange' },
  { key: 'blue', label: 'Royal Blue', shortLabel: 'BLUE', accentColor: '#2563eb', headerBg: '#dbeafe', headerText: '#1e3a8a', tokenClass: 'pinny-blue' },
  { key: 'red', label: 'Red', shortLabel: 'RED', accentColor: '#dc2626', headerBg: '#fee2e2', headerText: '#7f1d1d', tokenClass: 'pinny-red' },
  { key: 'black', label: 'Black', shortLabel: 'BLACK', accentColor: '#1e293b', headerBg: '#cbd5e1', headerText: '#0f172a', tokenClass: 'pinny-black' }
];

export const MATCH_STAT_TAG_CATEGORIES: Array<{
  key: string;
  label: string;
  highLeverage?: boolean;
}> = [
  { key: 'turnover_def', label: 'Turnover — Defensive Third', highLeverage: false },
  { key: 'turnover_mid', label: 'Turnover — Middle Third', highLeverage: false },
  { key: 'turnover_att', label: 'Turnover — Attacking Third', highLeverage: false },
  { key: 'shot_on_target', label: 'Shot on Target', highLeverage: true },
  { key: 'goal_kick', label: 'Goal Kick', highLeverage: false },
  { key: 'corner_kick', label: 'Corner Kick', highLeverage: false },
  { key: 'foul_committed', label: 'Foul Committed', highLeverage: false },
  { key: 'foul_won', label: 'Foul Won', highLeverage: false }
];
