import { GITHUB_REPO_NAME, GITHUB_REPO_OWNER } from '../../shared/constants.ts';

let hasCheckedGitHubRepoThisSession = false;

export async function syncDrillsFromGitHubRepoTask(ctx: {
  drillLibrary: Array<Record<string, any>>;
  persistCurrentTeamState: () => unknown;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  updateWorkspaceBadges: () => void;
}): Promise<void> {
  if (hasCheckedGitHubRepoThisSession) return;
  hasCheckedGitHubRepoThisSession = true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const discoveredPaths = new Set<string>();
  let defaultBranch = 'main';

  try {
    const repoMetaResp = await fetch('https://api.github.com/repos/' + GITHUB_REPO_OWNER + '/' + GITHUB_REPO_NAME);
    if (repoMetaResp.ok) {
      const repoMeta = await repoMetaResp.json();
      if (repoMeta && repoMeta.default_branch) {
        defaultBranch = String(repoMeta.default_branch);
      }
    }
  } catch {
    // ignore errors
  }

  try {
    const treeUrl =
      'https://api.github.com/repos/' +
      GITHUB_REPO_OWNER +
      '/' +
      GITHUB_REPO_NAME +
      '/git/trees/' +
      encodeURIComponent(defaultBranch) +
      '?recursive=1';
    const treeResp = await fetch(treeUrl);
    if (treeResp.ok) {
      const treeData = await treeResp.json();
      const nodes = Array.isArray(treeData.tree) ? treeData.tree : [];
      nodes.forEach((node: any) => {
        if (!node || node.type !== 'blob') return;
        const p = String(node.path || '');
        if (/\.(gif|png|jpg|jpeg|webp)$/i.test(p) && !/^Logo-ambassadors/i.test(p)) {
          if (/drill/i.test(p)) {
            discoveredPaths.add(p);
          }
        }
      });
    }
  } catch {
    // ignore errors
  }

  if (discoveredPaths.size > 0) {
    const existingNormalized = new Set(
      ctx.drillLibrary.map(d => {
        const raw = String(d.gifUrl || '')
          .replace(/^https?:\/\/(?:raw\.githubusercontent\.com|github\.com)\/[^/]+\/[^/]+\/(?:blob\/)?[^/]+\//i, '')
          .replace(/^\.?\//, '');
        try {
          return decodeURIComponent(raw).toLowerCase();
        } catch {
          return raw.toLowerCase();
        }
      })
    );
    let added = 0;
    discoveredPaths.forEach(relPath => {
      const cleanPath = String(relPath || '').replace(/^\.?\//, '');
      const normKey = cleanPath.toLowerCase();
      if (!existingNormalized.has(normKey)) {
        existingNormalized.add(normKey);
        const fileName = cleanPath.split('/').pop() || cleanPath;
        const pathParts = cleanPath.split('/');
        const subFolderCat = pathParts.length >= 3 ? pathParts[pathParts.length - 2] : '';
        const mappedCategory = /warm/i.test(subFolderCat) ? 'Warm-Up' : /fit/i.test(subFolderCat) ? 'Fitness' : 'Technical';

        ctx.drillLibrary.push({
          id: 'gh_drill_' + cleanPath.replace(/[^a-z0-9]/gi, '_'),
          title: fileName
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, ch => ch.toUpperCase()),
          category: mappedCategory,
          subCategory: subFolderCat || 'Passing',
          duration: 15,
          tags: ['github-sync', 'gif'].concat(subFolderCat ? [subFolderCat] : []),
          gifUrl: cleanPath,
          coachingPoints: '• Observe movement timing and body shape\n• Execute crisp 1- and 2-touch combinations',
          notes: 'Synced automatically from GitHub (' + cleanPath + ')'
        });
        added++;
      }
    });
    if (added > 0) {
      ctx.persistCurrentTeamState();
      ctx.renderDrillLibrary();
      ctx.renderInBuilderDrillDrawerList();
      ctx.updateWorkspaceBadges();
    }
  }
}
