import { isTrainOnlyPlayer, normalizePlayerAttendanceModel, resolveRubricRoleFromPositions } from '../../shared/utils/evaluation.ts';

export interface MasterRosterSyncContext {
  rosterPlayers: Array<Record<string, any>>;
  gameRosterPlayers: Array<Record<string, any>>;
  setGameRosterPlayers: (next: Array<Record<string, any>>) => void;
  gameLineups: Record<number, Array<Record<string, any>>>;
  gameSubLogs: Array<Record<string, any>>;
}

export function syncMasterRosterToGameDayTask(
  options: Record<string, any> | undefined,
  ctx: MasterRosterSyncContext
): void {
  const opts = options && typeof options === 'object' ? options : {};
  const existingList = Array.isArray(ctx.gameRosterPlayers) ? ctx.gameRosterPlayers : [];
  const existingById = new Map<string, Record<string, any>>();
  const existingByName = new Map<string, Record<string, any>>();

  existingList.forEach(gp => {
    if (!gp) return;
    normalizePlayerAttendanceModel(gp);
    if (gp.id) existingById.set(String(gp.id), gp);
    const nameKey = String(gp.name || '').trim().toLowerCase();
    if (nameKey) existingByName.set(nameKey, gp);
  });

  const renamedFromLower = opts.renamedFrom ? String(opts.renamedFrom).trim().toLowerCase() : '';
  const renamedToLower = opts.renamedTo ? String(opts.renamedTo).trim().toLowerCase() : '';
  const masterNameKeys = new Set<string>();

  const syncedList = (Array.isArray(ctx.rosterPlayers) ? ctx.rosterPlayers : [])
    .map((mp, idx) => {
      if (!mp) return null;
      if (!mp.id) mp.id = 'plr_' + Date.now() + '_' + idx;
      normalizePlayerAttendanceModel(mp);
      const mpNameKey = String(mp.name || '').trim().toLowerCase();
      if (mpNameKey) masterNameKeys.add(mpNameKey);

      let matchedGamePlayer = existingById.get(String(mp.id)) || existingByName.get(mpNameKey);
      if (!matchedGamePlayer && renamedFromLower && mpNameKey === renamedToLower) {
        matchedGamePlayer = existingByName.get(renamedFromLower);
      }

      const merged = matchedGamePlayer
        ? JSON.parse(JSON.stringify(matchedGamePlayer))
        : JSON.parse(JSON.stringify(mp));

      merged.id = mp.id;
      merged.name = mp.name;
      merged.positions = Array.isArray(mp.positions) ? [...mp.positions] : [];
      merged.jerseyNumber = mp.jerseyNumber || '';
      merged.nickname = String(mp.nickname || '').trim();
      merged.preferredFoot = mp.preferredFoot || '';
      merged.dob = mp.dob || '';
      merged.school = mp.school || '';
      merged.trainOnly = isTrainOnlyPlayer(mp);
      merged.fitnessStatus = mp.fitnessStatus || 'fit';
      merged.fitnessNote = mp.fitnessNote || '';
      merged.rubricRole = mp.rubricRole || resolveRubricRoleFromPositions(mp.positions);
      merged.attendanceHistory = Array.isArray(mp.attendanceHistory) ? JSON.parse(JSON.stringify(mp.attendanceHistory)) : [];
      merged.gameOnly = false;

      if (!matchedGamePlayer && opts.syncAttendanceFromMaster) {
        merged.attendanceStatus = mp.attendanceStatus || 'present';
        merged.present = mp.present !== false;
        merged.absenceReason = mp.absenceReason || '';
      }
      return normalizePlayerAttendanceModel(merged);
    })
    .filter(Boolean) as Array<Record<string, any>>;

  existingList.forEach(gp => {
    if (!gp || !gp.gameOnly) return;
    const nameKey = String(gp.name || '').trim().toLowerCase();
    if (nameKey && !masterNameKeys.has(nameKey)) {
      syncedList.push(normalizePlayerAttendanceModel(JSON.parse(JSON.stringify(gp))));
    }
  });

  ctx.setGameRosterPlayers(syncedList);

  if (opts.renamedFrom && opts.renamedTo && opts.renamedFrom !== opts.renamedTo) {
    [1, 2].forEach(h => {
      (ctx.gameLineups[h] || []).forEach(slot => {
        if (slot && slot.playerName === opts.renamedFrom) {
          slot.playerName = opts.renamedTo;
        }
      });
    });
    if (Array.isArray(ctx.gameSubLogs)) {
      ctx.gameSubLogs.forEach(sub => {
        if (sub.off === opts.renamedFrom) sub.off = opts.renamedTo;
        if (sub.on === opts.renamedFrom) sub.on = opts.renamedTo;
      });
    }
  }

  if (Array.isArray(opts.removedNames) && opts.removedNames.length > 0) {
    const removedSet = new Set(opts.removedNames.map((n: unknown) => String(n || '').trim().toLowerCase()).filter(Boolean));
    [1, 2].forEach(h => {
      (ctx.gameLineups[h] || []).forEach(slot => {
        if (slot && slot.playerName && removedSet.has(String(slot.playerName).trim().toLowerCase())) {
          slot.playerName = '';
        }
      });
    });
  }
}
