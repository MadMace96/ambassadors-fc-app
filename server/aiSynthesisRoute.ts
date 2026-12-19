import type { Express } from 'express';
import { GoogleGenAI, Type } from '@google/genai';

interface DrillCatalogPromptItem {
  id: string;
  title: string;
  category: string;
  subCategory: string;
  duration: number;
  tags: string[];
  coachingPoints: string;
}

export function registerAiSynthesisRoutes(app: Express) {
  app.post('/api/synthesize-session', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const mode = body.mode === 'idp' ? 'idp' : 'session';
    const rawCatalog = Array.isArray(body.drillCatalog)
      ? body.drillCatalog
      : Array.isArray(body.drills)
        ? body.drills
        : [];
    const drillCatalog: DrillCatalogPromptItem[] = rawCatalog
      .slice(0, 80)
      .map(d => {
        const obj = d && typeof d === 'object' ? (d as Record<string, unknown>) : {};
        return {
          id: String(obj.id || '').slice(0, 80),
          title: String(obj.title || '').slice(0, 120),
          category: String(obj.category || '').slice(0, 60),
          subCategory: String(obj.subCategory || '').slice(0, 60),
          duration: Number(obj.duration) > 0 ? Math.min(90, Number(obj.duration)) : 15,
          tags: Array.isArray(obj.tags) ? obj.tags.slice(0, 8).map(t => String(t).slice(0, 40)) : [],
          coachingPoints: String(obj.coachingPoints || '').slice(0, 220)
        };
      })
      .filter(d => d.id && d.title);

    const tacticalThemeInput = String(body.tacticalTheme || body.theme || '').trim();
    const docMonthlyFocusInput = String(body.docMonthlyFocus || body.docFocus || '').trim();

    if (mode === 'session' && !tacticalThemeInput) {
      res.status(400).json({ ok: false, error: 'Please provide a Tactical or Technical Theme to synthesize a session.' });
      return;
    }
    if (mode === 'idp' && !String(body.playerName || '').trim()) {
      res.status(400).json({ ok: false, error: 'Player name is required to synthesize an IDP drill plan.' });
      return;
    }

    const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        error: 'Server GEMINI_API_KEY is not configured. Configure GEMINI_API_KEY on the backend to enable AI session synthesis.'
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });

    const generateWithRetry = async (params: {
      contents: string;
      systemInstruction: string;
      responseSchema: Record<string, unknown>;
    }) => {
      const modelsToTry = ['gemini-4-hydrogen', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < modelsToTry.length; attempt++) {
        const model = modelsToTry[attempt];
        try {
          return await ai.models.generateContent({
            model,
            contents: params.contents,
            config: {
              systemInstruction: params.systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: params.responseSchema
            }
          });
        } catch (err) {
          lastErr = err;
          const rawMsg = err instanceof Error ? err.message : String(err || '');
          const isTransient = /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|timeout|ECONNRESET/i.test(rawMsg);
          if (!isTransient || attempt === modelsToTry.length - 1) {
            throw err;
          }
          await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
        }
      }
      throw lastErr;
    };

    try {
      if (mode === 'idp') {
        const playerName = String(body.playerName || '').slice(0, 80);
        const rubricRole = String(body.rubricRole || 'CM').slice(0, 20);
        const positions = Array.isArray(body.positions) ? body.positions.slice(0, 6).map(String).join(', ') : '';
        const nextLevelFocus = String(body.nextLevelFocus || '').slice(0, 400);
        const belowStandardCriteria = Array.isArray(body.belowStandardCriteria)
          ? body.belowStandardCriteria.slice(0, 12).map(String)
          : [];

        const promptText = [
          `Player: ${playerName}`,
          `Positions: ${positions || 'Unspecified'} (Rubric Role: ${rubricRole})`,
          `Below-Standard Rubric Criteria: ${belowStandardCriteria.length ? belowStandardCriteria.join('; ') : 'None flagged yet'}`,
          `Coach Next-Level Focus: ${nextLevelFocus || 'General technical consistency & awareness'}`,
          `Available Drill Library (${drillCatalog.length} drills):`,
          JSON.stringify(drillCatalog)
        ].join('\n');

        const response = await generateWithRetry({
          contents: promptText,
          systemInstruction:
            'You are an expert youth soccer Director of Coaching. Recommend up to 4 specific drills from the provided Available Drill Library (using their exact drillId and title) that directly address the player evaluation rubric gaps and next-level focus. Keep coaching cues concise and actionable.',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              playerPlanSummary: { type: Type.STRING },
              weeklyMicroFocus: { type: Type.STRING },
              recommendedDrills: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    drillId: { type: Type.STRING },
                    title: { type: Type.STRING },
                    whyItHelps: { type: Type.STRING },
                    soloOrTeamCue: { type: Type.STRING }
                  },
                  required: ['drillId', 'title', 'whyItHelps', 'soloOrTeamCue']
                }
              }
            },
            required: ['playerPlanSummary', 'weeklyMicroFocus', 'recommendedDrills']
          }
        });

        const parsed = JSON.parse(response.text || '{}');
        res.json({ ok: true, mode: 'idp', plan: parsed });
        return;
      }

      const teamName = String(body.teamName || 'Ambassadors FC').slice(0, 80);
      const tacticalTheme = tacticalThemeInput.slice(0, 200);
      const expectedAttendance = Math.max(1, Math.min(40, Number(body.expectedAttendance) || 12));
      const totalDurationMins = Math.max(30, Math.min(150, Number(body.totalDurationMins || body.targetDurationMins) || 75));
      const docMonthlyFocus = docMonthlyFocusInput.slice(0, 200);
      const rawRubricGaps = Array.isArray(body.rubricGaps)
        ? body.rubricGaps
        : Array.isArray(body.squadGaps)
          ? body.squadGaps
          : [];
      const rubricGaps = rawRubricGaps.slice(0, 12).map(String);
      const playerGoals = (Array.isArray(body.playerGoals) ? body.playerGoals : [])
        .slice(0, 8)
        .map((g: any) => {
          const who = Array.isArray(g?.players) ? g.players.slice(0, 3).join(', ') : '';
          return g?.text ? `${String(g.text).slice(0, 140)}${who ? ` (${who})` : ''}` : '';
        })
        .filter(Boolean);
      const watchedFilm = (Array.isArray(body.watchedFilm) ? body.watchedFilm : [])
        .slice(0, 6)
        .map((f: any) => (f?.title ? `${String(f.title).slice(0, 100)}${f?.cue ? ` — ${String(f.cue).slice(0, 120)}` : ''}` : ''))
        .filter(Boolean);
      const matchNotesRaw = Array.isArray(body.matchNotes) ? body.matchNotes : [];
      const matchNotes = matchNotesRaw
        .slice(0, 14)
        .map((n: any) => {
          const text = String(n?.text || '').trim().slice(0, 180);
          if (!text) return '';
          const who = String(n?.playerName || 'Whole Team').trim().slice(0, 50);
          const halfTag = n?.half ? `H${Number(n.half) === 2 ? 2 : 1}` : '';
          const minTag = n?.minute ? String(n.minute).slice(0, 10) : '';
          const prefix = [halfTag, minTag, who].filter(Boolean).join(' ');
          return `[${prefix}] ${text}`;
        })
        .filter(Boolean);
      const matchStatsSummary = String(body.matchStatsSummary || '').trim().slice(0, 320);

      const promptText = [
        `Team: ${teamName}`,
        `Tactical Theme: ${tacticalTheme}`,
        ...(docMonthlyFocus ? [`Optional DOC Monthly Curriculum Context: ${docMonthlyFocus}`] : []),
        `Expected Attendance: ${expectedAttendance} players`,
        `Target Session Duration: ${totalDurationMins} minutes`,
        `Squad Rubric Gaps: ${rubricGaps.length ? rubricGaps.join('; ') : 'General ball mastery & decision speed'}`,
        ...(matchStatsSummary ? [`Recent Match Result & Stats (incl. Fouls/Turnovers/Shots): ${matchStatsSummary}`] : []),
        ...(matchNotes.length ? [`Recent Match Coaching Notes (primary priority for next session): ${matchNotes.join(' | ')}`] : []),
        ...(playerGoals.length ? [`Active Player & Team Goals: ${playerGoals.join('; ')}`] : []),
        ...(watchedFilm.length ? [`Recent Watched & Attached Film: ${watchedFilm.join('; ')}`] : []),
        `Available Master Drill Library (${drillCatalog.length} drills):`,
        JSON.stringify(drillCatalog)
      ].join('\n');

      const response = await generateWithRetry({
        contents: promptText,
        systemInstruction:
          'You are an expert Ambassadors FC coaching director creating the next training session directly informed by recent match performance. Select drills from Available Master Drill Library using their exact drillId for warmup, technical, tactical, or fitness blocks (empty drillId only for teamtalk, scrimmage, or devotional). Prioritize Recent Match Coaching Notes and Recent Match Result & Stats (such as fouls committed, turnovers by third, or finishing), then align teamTalkFocus and coachingCues with Active Player & Team Goals, Recent Watched & Attached Film, and Squad Rubric Gaps, sizing blocks to fit expectedAttendance and totalDurationMins.',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sessionTitle: { type: Type.STRING },
            sessionFocusSummary: { type: Type.STRING },
            teamTalkFocus: { type: Type.STRING },
            coachingCues: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            recommendedParts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  partType: { type: Type.STRING },
                  drillId: { type: Type.STRING },
                  title: { type: Type.STRING },
                  duration: { type: Type.NUMBER },
                  rationale: { type: Type.STRING },
                  attendanceAdaptation: { type: Type.STRING }
                },
                required: ['partType', 'drillId', 'title', 'duration', 'rationale', 'attendanceAdaptation']
              }
            }
          },
          required: ['sessionTitle', 'sessionFocusSummary', 'teamTalkFocus', 'coachingCues', 'recommendedParts']
        }
      });

      const parsed = JSON.parse(response.text || '{}');
      res.json({ ok: true, mode: 'session', plan: parsed });
    } catch (err) {
      let message = err instanceof Error ? err.message : 'Unable to synthesize training session.';
      try {
        const inner = JSON.parse(message);
        if (inner?.error?.message) message = inner.error.message;
      } catch {}
      res.status(502).json({ ok: false, error: message });
    }
  });
}
