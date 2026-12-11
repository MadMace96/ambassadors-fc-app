# Split Large Module Workflow

Follow this incremental sequence whenever a module exceeds 500 LOC or `npm run check:arch` flags file growth:

1. **Map Responsibilities**: Identify types/contracts, pure stateless helpers, state/network actions, and DOM rendering inside the target file.
2. **Extract Types & Pure Logic First**: Move interfaces to `src/shared/contracts.ts` (or a local `*Types.ts`) and pure calculations/formatters to a focused helper file (< 250 LOC).
3. **Separate Side Effects & Secondary Modals**: Dynamically `import('./heavyModule.ts')` for large guides, print layouts, or secondary dialogs not needed on first render.
4. **Re-Export via Feature Barrel**: Keep public callers working through `src/features/<domain>/index.ts` (never re-export lazy data files from barrels).
5. **Tighten & Verify**: Update `LEGACY_MAX_LOC_CEILINGS` downward in `scripts/check-architecture.mjs` (or remove the file entry once <= 500 LOC) and run `npm run verify`.
