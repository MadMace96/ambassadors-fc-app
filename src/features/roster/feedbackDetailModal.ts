import { escapeHtml } from '../../shared/utils/text.ts';
import { renderRichTextDisplayHtml, richTextToPlainText } from '../session-builder/bulletEditor.ts';

let activeModalEl: HTMLElement | null = null;
let keyListenerBound = false;

export function closeFeedbackDetailModal(): void {
  if (!activeModalEl) return;
  activeModalEl.remove();
  activeModalEl = null;
}

function parseReflectionMeta(rawNote: string): { confidence: string; sessionTitle: string; cleanedNote: string } {
  const plain = richTextToPlainText(rawNote || '');
  let confidence = '';
  let sessionTitle = '';
  let rest = rawNote || '';

  const confMatch = plain.match(/\[Confidence\s+(\d+\s*\/\s*\d+)\]/i);
  if (confMatch) {
    confidence = confMatch[1].replace(/\s+/g, '');
    rest = rest.replace(/\[Confidence\s+\d+\s*\/\s*\d+\]\s*/i, '');
  }
  const sessMatch = richTextToPlainText(rest).match(/^\[([^\]]+)\]\s*/);
  if (sessMatch) {
    sessionTitle = sessMatch[1].trim();
    rest = rest.replace(new RegExp('^\\s*\\[' + sessMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\]\\s*'), '');
  }
  return { confidence, sessionTitle, cleanedNote: rest };
}

export function openFeedbackDetailModal(
  fb: Record<string, any>,
  playerName: string
): void {
  if (typeof document === 'undefined' || !fb) return;
  closeFeedbackDetailModal();

  const category = String(fb.category || 'Training Note').trim();
  const isReflection = category.toLowerCase() === 'player reflection';
  const catBadge =
    category === 'Game Evaluation'
      ? 'badge-emerald'
      : category === '1-on-1 Check-In' || isReflection
        ? 'badge-amber'
        : 'badge-navy';
  const metaParts = [fb.date ? String(fb.date) : '', fb.author ? String(fb.author) : 'Coach'].filter(Boolean);
  const parsed = isReflection ? parseReflectionMeta(String(fb.note || '')) : null;
  const noteHtml = renderRichTextDisplayHtml(parsed ? parsed.cleanedNote : String(fb.note || ''), 'No note text recorded.');

  const backdrop = document.createElement('div');
  backdrop.className = 'fb-detail-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', category);
  backdrop.innerHTML =
    '<div class="fb-detail-card">' +
      '<div class="fb-detail-header">' +
        '<div>' +
          '<div class="fb-detail-kicker">' + escapeHtml(playerName || 'Player') + '</div>' +
          '<h3 class="fb-detail-title">' + escapeHtml(category) + '</h3>' +
        '</div>' +
        '<button type="button" class="fb-detail-close" aria-label="Close detail">&times;</button>' +
      '</div>' +
      '<div class="fb-detail-meta">' +
        '<span class="badge ' + catBadge + '">' + escapeHtml(category) + '</span>' +
        '<span class="fb-detail-meta-text">' + escapeHtml(metaParts.join(' · ')) + '</span>' +
      '</div>' +
      (parsed && (parsed.confidence || parsed.sessionTitle)
        ? '<div class="fb-detail-refl-meta">' +
            (parsed.confidence ? '<span><strong>Confidence:</strong> ' + escapeHtml(parsed.confidence) + '</span>' : '') +
            (parsed.sessionTitle ? '<span><strong>Session:</strong> ' + escapeHtml(parsed.sessionTitle) + '</span>' : '') +
          '</div>'
        : '') +
      '<div class="fb-detail-body">' + noteHtml + '</div>' +
      '<div class="fb-detail-footer">' +
        '<button type="button" class="btn btn-primary btn-sm fb-detail-done-btn">Done</button>' +
      '</div>' +
    '</div>';

  backdrop.addEventListener('click', e => {
    if (e.target === backdrop) closeFeedbackDetailModal();
  });
  backdrop.querySelector('.fb-detail-close')?.addEventListener('click', closeFeedbackDetailModal);
  backdrop.querySelector('.fb-detail-done-btn')?.addEventListener('click', closeFeedbackDetailModal);

  if (!keyListenerBound) {
    keyListenerBound = true;
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && activeModalEl) {
        e.stopPropagation();
        closeFeedbackDetailModal();
      }
    });
  }

  document.body.appendChild(backdrop);
  activeModalEl = backdrop;
  (backdrop.querySelector('.fb-detail-close') as HTMLButtonElement | null)?.focus();
}
