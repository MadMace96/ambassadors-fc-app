import type { RubricRole } from './contracts.ts';

export type RubricSectionKey = 'technicalPrerequisite' | 'defendingPhase' | 'attackingPhase';

export interface RubricFieldDef {
  key: string;
  category: string;
  label: string;
  criterion: string;
  legacyKeys?: string[];
}

export interface RubricSectionDef {
  sectionKey: RubricSectionKey;
  title: string;
  shortTitle: string;
  fields: RubricFieldDef[];
}

const f = (
  key: string,
  category: string,
  criterion: string,
  legacyKeys?: string[]
): RubricFieldDef => ({
  key,
  category,
  label: category + ' — ' + criterion,
  criterion,
  legacyKeys
});

export const POSITIONAL_RUBRIC_SECTIONS: Record<RubricRole, RubricSectionDef[]> = {
  CB: [
    {
      sectionKey: 'technicalPrerequisite',
      title: '1. Technical Prerequisite',
      shortTitle: 'Technical',
      fields: [
        f('firstTouch', 'First Touch', 'Opening'),
        f('moves', 'Moves', 'Protect Ball'),
        f('passes_return_pass', 'Passes', 'Return Pass', ['passesAndImprovising']),
        f('improvizing_long_balls', 'Improvizing', 'Long Balls', ['passesAndImprovising'])
      ]
    },
    {
      sectionKey: 'defendingPhase',
      title: '2. Defending Phase',
      shortTitle: 'Defending',
      fields: [
        f('tackling', 'Tackling', '1v1'),
        f('defensiveStructure_pressure', 'Defensive Structure', 'Pressure', ['defensiveStructure']),
        f('defensiveStructure_cover', 'Defensive Structure', 'Cover', ['defensiveStructure']),
        f('pressure', 'Pressure', 'Marking')
      ]
    },
    {
      sectionKey: 'attackingPhase',
      title: '3. Attacking Phase',
      shortTitle: 'Attacking',
      fields: [
        f('movement', 'Movement', 'Available'),
        f('passing_returns', 'Passing', 'Returns', ['passing']),
        f('passing_splits', 'Passing', 'Splits', ['passing']),
        f('finalThirdTechnique_ss_ball', 'Final Third Technique', 'SS Ball', ['finalThirdTechnique']),
        f('finalThirdTechnique_heading_set_piece', 'Final Third Technique', 'Heading from set piece', ['finalThirdTechnique'])
      ]
    }
  ],
  FB: [
    {
      sectionKey: 'technicalPrerequisite',
      title: '1. Technical Prerequisite',
      shortTitle: 'Technical',
      fields: [
        f('firstTouch', 'First Touch', 'On outside'),
        f('moves', 'Moves', 'Step-Over'),
        f('passes_one_two', 'Passes', 'One-Two', ['passesAndImprovising']),
        f('improvizing_dribbling', 'Improvizing', 'Dribbling', ['passesAndImprovising'])
      ]
    },
    {
      sectionKey: 'defendingPhase',
      title: '2. Defending Phase',
      shortTitle: 'Defending',
      fields: [
        f('tackling', 'Tackling', '1v1'),
        f('defensiveStructure_pressure', 'Defensive Structure', 'Pressure', ['defensiveStructure']),
        f('defensiveStructure_cover', 'Defensive Structure', 'Cover', ['defensiveStructure']),
        f('pressure_marking', 'Pressure', 'Marking', ['pressure']),
        f('pressure_stepping', 'Pressure', 'Stepping', ['pressure'])
      ]
    },
    {
      sectionKey: 'attackingPhase',
      title: '3. Attacking Phase',
      shortTitle: 'Attacking',
      fields: [
        f('movement', 'Movement', 'Overlap'),
        f('passing', 'Passing', 'Types of Crosses'),
        f('finalThirdTechnique_crossing', 'Final Third Technique', 'Crossing', ['finalThirdTechnique']),
        f('finalThirdTechnique_ss_balls', 'Final Third Technique', 'SS Balls', ['finalThirdTechnique'])
      ]
    }
  ],
  CM: [
    {
      sectionKey: 'technicalPrerequisite',
      title: '1. Technical Prerequisite',
      shortTitle: 'Technical',
      fields: [
        f('firstTouch_turns', 'First Touch', 'Turns', ['firstTouch']),
        f('firstTouch_open', 'First Touch', 'Open', ['firstTouch']),
        f('moves', 'Moves', 'Protect Ball'),
        f('passes_return_pass', 'Passes', 'Return Pass', ['passesAndImprovising']),
        f('passes_thru_ball', 'Passes', 'Thru Ball', ['passesAndImprovising']),
        f('improvizing_post_up', 'Improvizing', 'Post Up', ['passesAndImprovising'])
      ]
    },
    {
      sectionKey: 'defendingPhase',
      title: '2. Defending Phase',
      shortTitle: 'Defending',
      fields: [
        f('tackling', 'Tackling', 'Group'),
        f('defensiveStructure_block_lanes', 'Defensive Structure', 'Block Lanes', ['defensiveStructure']),
        f('defensiveStructure_group', 'Defensive Structure', 'Group', ['defensiveStructure']),
        f('pressure_zonal', 'Pressure', 'Zonal', ['pressure']),
        f('pressure_marking', 'Pressure', 'Marking', ['pressure'])
      ]
    },
    {
      sectionKey: 'attackingPhase',
      title: '3. Attacking Phase',
      shortTitle: 'Attacking',
      fields: [
        f('movement', 'Movement', 'Available'),
        f('passing_underlaps', 'Passing', 'Underlaps', ['passing']),
        f('passing_thru_balls', 'Passing', 'Thru Balls', ['passing']),
        f('finalThirdTechnique_shooting', 'Final Third Technique', 'Shooting', ['finalThirdTechnique'])
      ]
    }
  ],
  AM: [
    {
      sectionKey: 'technicalPrerequisite',
      title: '1. Technical Prerequisite',
      shortTitle: 'Technical',
      fields: [
        f('firstTouch_turns', 'First Touch', 'Turns', ['firstTouch']),
        f('firstTouch_open', 'First Touch', 'Open', ['firstTouch']),
        f('moves', 'Moves', 'Step-Over'),
        f('passes_underlap', 'Passes', 'Underlap', ['passesAndImprovising']),
        f('passes_one_two', 'Passes', 'One-Two', ['passesAndImprovising']),
        f('improvizing_feints', 'Improvizing', 'Feints', ['passesAndImprovising']),
        f('improvizing_post_up', 'Improvizing', 'Post Up', ['passesAndImprovising'])
      ]
    },
    {
      sectionKey: 'defendingPhase',
      title: '2. Defending Phase',
      shortTitle: 'Defending',
      fields: [
        f('tackling', 'Tackling', 'Group'),
        f('defensiveStructure_group', 'Defensive Structure', 'Group', ['defensiveStructure']),
        f('defensiveStructure_press', 'Defensive Structure', 'Press', ['defensiveStructure']),
        f('pressure_shifting', 'Pressure', 'Shifting', ['pressure']),
        f('pressure_pressing', 'Pressure', 'Pressing', ['pressure'])
      ]
    },
    {
      sectionKey: 'attackingPhase',
      title: '3. Attacking Phase',
      shortTitle: 'Attacking',
      fields: [
        f('movement_gaps', 'Movement', 'Gaps', ['movement']),
        f('movement_feet', 'Movement', 'Feet', ['movement']),
        f('passing_underlaps', 'Passing', 'Underlaps', ['passing']),
        f('passing_thru_balls', 'Passing', 'Thru Balls', ['passing']),
        f('finalThirdTechnique_1v1s', 'Final Third Technique', "1v1's", ['finalThirdTechnique']),
        f('finalThirdTechnique_finishing', 'Final Third Technique', 'Finishing', ['finalThirdTechnique']),
        f('finalThirdTechnique_combo_to_goal', 'Final Third Technique', 'Combo to goal', ['finalThirdTechnique'])
      ]
    }
  ],
  ST: [
    {
      sectionKey: 'technicalPrerequisite',
      title: '1. Technical Prerequisite',
      shortTitle: 'Technical',
      fields: [
        f('firstTouch', 'First Touch', 'Turns'),
        f('moves', 'Moves', 'Step-Over'),
        f('passes_one_two', 'Passes', 'One-Two', ['passesAndImprovising']),
        f('passes_set', 'Passes', 'Set', ['passesAndImprovising']),
        f('improvizing_holding_ball_up', 'Improvizing', 'Holding Ball Up', ['passesAndImprovising'])
      ]
    },
    {
      sectionKey: 'defendingPhase',
      title: '2. Defending Phase',
      shortTitle: 'Defending',
      fields: [
        f('tackling', 'Tackling', 'Part of press'),
        f('defensiveStructure_group', 'Defensive Structure', 'Group', ['defensiveStructure']),
        f('defensiveStructure_press', 'Defensive Structure', 'Press', ['defensiveStructure']),
        f('pressure_angle', 'Pressure', 'Angle', ['pressure']),
        f('pressure_pressing', 'Pressure', 'Pressing', ['pressure'])
      ]
    },
    {
      sectionKey: 'attackingPhase',
      title: '3. Attacking Phase',
      shortTitle: 'Attacking',
      fields: [
        f('movement_runs_behind', 'Movement', 'Runs behind', ['movement']),
        f('movement_feet', 'Movement', 'Feet', ['movement']),
        f('passing_sets', 'Passing', 'Sets', ['passing']),
        f('passing_one_two', 'Passing', 'One-Two', ['passing']),
        f('finalThirdTechnique_1v1s', 'Final Third Technique', "1v1's", ['finalThirdTechnique']),
        f('finalThirdTechnique_finishing', 'Final Third Technique', 'Finishing', ['finalThirdTechnique']),
        f('finalThirdTechnique_combo_to_goal', 'Final Third Technique', 'Combo to goal', ['finalThirdTechnique'])
      ]
    }
  ],
  GK: [
    {
      sectionKey: 'technicalPrerequisite',
      title: '1. Goalkeeping Technical Prerequisite',
      shortTitle: 'GK Technical Base',
      fields: [
        { key: 'firstTouch', category: 'Handling', label: 'Handling & Catching', criterion: 'Contour / W-Grip, Basket Catch, Clean Parries' },
        { key: 'moves', category: 'Footwork', label: 'Footwork & Set Position', criterion: 'Balanced Set Position, Footwork & Recovery Steps' },
        { key: 'passesAndImprovising', category: 'Distribution', label: 'Ball at Feet & Distribution', criterion: 'Open Body First Touch, Clipped Distribution, Switches' }
      ]
    },
    {
      sectionKey: 'defendingPhase',
      title: '2. Shot Stopping & Box Defending',
      shortTitle: 'Shot Stopping & Box',
      fields: [
        { key: 'tackling', category: '1v1s', label: '1v1s & Breakaways', criterion: 'Timing to Close Space, Smothering, Staying Big' },
        { key: 'defensiveStructure', category: 'Box Command', label: 'Box Command & Communication', criterion: 'Back-Line Communication, Set-Piece Organization' },
        { key: 'pressure', category: 'Shot Stopping', label: 'Shot Stopping, Angles & Crosses', criterion: 'Narrowing Shooting Angles, Claiming Crosses, Dive Shape' }
      ]
    },
    {
      sectionKey: 'attackingPhase',
      title: '3. In-Possession & Attacking Transition',
      shortTitle: 'Distribution & Transition',
      fields: [
        { key: 'movement', category: 'Support', label: 'Support Angles & Sweeping', criterion: 'Connected Behind CBs, Sweeper-Keeper Depth' },
        { key: 'passing', category: 'Playing Out', label: 'Playing Out / Breaking Press', criterion: 'Breaking First Line to #6/#8 or Wide Targets' },
        { key: 'finalThirdTechnique', category: 'Restarts', label: 'Counter-Attack Restarts', criterion: 'Bowls, Side-Volleys & Counter-Attack Launches' }
      ]
    }
  ]
};

export function isValidRubricRole(role: unknown): role is RubricRole {
  return typeof role === 'string' && role in POSITIONAL_RUBRIC_SECTIONS;
}

export function getRoleRubricSections(rubricRole: unknown): RubricSectionDef[] {
  const role: RubricRole = isValidRubricRole(rubricRole) ? rubricRole : 'CM';
  return POSITIONAL_RUBRIC_SECTIONS[role];
}

export function getRoleRubricCriteriaMap(
  rubricRole: unknown
): Record<RubricSectionKey, Record<string, string>> {
  const sections = getRoleRubricSections(rubricRole);
  const out: Record<RubricSectionKey, Record<string, string>> = {
    technicalPrerequisite: {},
    defendingPhase: {},
    attackingPhase: {}
  };
  sections.forEach(sec => {
    sec.fields.forEach(field => {
      out[sec.sectionKey][field.key] = field.criterion;
    });
  });
  return out;
}

export function readRubricCellFromGroup(
  grp: Record<string, any> | null | undefined,
  field: RubricFieldDef
): Record<string, any> | undefined {
  if (!grp || typeof grp !== 'object') return undefined;
  if (grp[field.key] && typeof grp[field.key] === 'object') {
    return grp[field.key];
  }
  if (Array.isArray(field.legacyKeys)) {
    for (const legacyKey of field.legacyKeys) {
      if (grp[legacyKey] && typeof grp[legacyKey] === 'object') {
        return grp[legacyKey];
      }
    }
  }
  return undefined;
}
