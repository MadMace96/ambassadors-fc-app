import { escapeHtml } from '../../shared/utils/text.ts';

export interface BulletItem {
  text: string;
  level: 0 | 1;
}

export interface BulletRenderOptions {
  boxClass?: string;
}

export interface BulletEditorOptions {
  placeholderMain?: string;
  placeholderSub?: string;
  minHeight?: number;
  compact?: boolean;
  readOnly?: boolean;
  onChange?: (serialized: string) => void;
}

export interface RichTextareaOptions {
  placeholder?: string;
  minHeight?: number;
  compact?: boolean;
  readOnly?: boolean;
  onChange?: (serialized: string) => void;
}

const DROPPED_TAGS = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'LINK', 'META',
  'TEMPLATE', 'TEXTAREA', 'INPUT', 'BUTTON', 'SELECT', 'OPTION', 'FORM', 'NOSCRIPT'
]);

const HAS_HTML_TAG_RE = /<(?:b|strong|u|i|em|ul|ol|li|p|div|br|span)\b[^>]*>/i;

function isRichHtmlString(raw: unknown): boolean {
  return HAS_HTML_TAG_RE.test(String(raw || ''));
}

function getSelectedHtmlParserDoc(rawHtml: string): Document | null {
  if (typeof DOMParser === 'undefined') return null;
  try {
    return new DOMParser().parseFromString('<div>' + rawHtml + '</div>', 'text/html');
  } catch {
    return null;
  }
}

function wrapCleanNode(doc: Document, tagName: string, children: Node[]): HTMLElement {
  const el = doc.createElement(tagName);
  children.forEach(ch => el.appendChild(ch));
  return el;
}

function sanitizeDomNode(node: Node, outDoc: Document): Node[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const val = node.nodeValue || '';
    return val ? [outDoc.createTextNode(val)] : [];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];

  const el = node as HTMLElement;
  const rawTag = el.tagName.toUpperCase();
  if (DROPPED_TAGS.has(rawTag)) return [];

  const sanitizedChildren: Node[] = [];
  Array.from(el.childNodes).forEach(ch => {
    sanitizeDomNode(ch, outDoc).forEach(s => sanitizedChildren.push(s));
  });

  if (rawTag === 'BR') {
    return [outDoc.createElement('br')];
  }
  if (rawTag === 'B' || rawTag === 'STRONG') {
    return sanitizedChildren.length ? [wrapCleanNode(outDoc, 'b', sanitizedChildren)] : [];
  }
  if (rawTag === 'U') {
    return sanitizedChildren.length ? [wrapCleanNode(outDoc, 'u', sanitizedChildren)] : [];
  }
  if (rawTag === 'I' || rawTag === 'EM') {
    return sanitizedChildren.length ? [wrapCleanNode(outDoc, 'i', sanitizedChildren)] : [];
  }
  if (rawTag === 'UL' || rawTag === 'OL') {
    const listEl = outDoc.createElement('ul');
    sanitizedChildren.forEach(ch => {
      if (ch.nodeType === Node.ELEMENT_NODE) {
        const chTag = (ch as HTMLElement).tagName.toUpperCase();
        if (chTag === 'LI') {
          listEl.appendChild(ch);
          return;
        }
        if (chTag === 'UL') {
          const prevLi = listEl.lastElementChild;
          if (prevLi && prevLi.tagName.toUpperCase() === 'LI') {
            let nested = prevLi.querySelector(':scope > ul');
            if (!nested) {
              nested = outDoc.createElement('ul');
              prevLi.appendChild(nested);
            }
            Array.from(ch.childNodes).forEach(subCh => nested!.appendChild(subCh));
            return;
          }
          Array.from(ch.childNodes).forEach(subCh => {
            if (subCh.nodeType === Node.ELEMENT_NODE && (subCh as HTMLElement).tagName.toUpperCase() === 'LI') {
              listEl.appendChild(subCh);
            }
          });
          return;
        }
      }
      const txt = (ch.textContent || '').trim();
      if (txt) {
        const li = outDoc.createElement('li');
        li.appendChild(ch);
        listEl.appendChild(li);
      }
    });
    return listEl.childNodes.length ? [listEl] : [];
  }
  if (rawTag === 'LI') {
    const liEl = outDoc.createElement('li');
    sanitizedChildren.forEach(ch => {
      if (ch.nodeType === Node.ELEMENT_NODE && (ch as HTMLElement).tagName.toUpperCase() === 'P') {
        Array.from(ch.childNodes).forEach(pCh => liEl.appendChild(pCh));
      } else {
        liEl.appendChild(ch);
      }
    });
    return [liEl];
  }
  if (rawTag === 'BLOCKQUOTE') {
    // Convert browser-generated blockquotes from indent into clean nested bullet lists
    const hasUl = sanitizedChildren.some(
      ch => ch.nodeType === Node.ELEMENT_NODE && (ch as HTMLElement).tagName.toUpperCase() === 'UL'
    );
    if (hasUl) return sanitizedChildren;
    const ul = outDoc.createElement('ul');
    const li = outDoc.createElement('li');
    sanitizedChildren.forEach(ch => li.appendChild(ch));
    if ((li.textContent || '').trim()) {
      ul.appendChild(li);
      return [ul];
    }
    return [];
  }
  if (rawTag === 'P' || rawTag === 'DIV') {
    const hasBlock = sanitizedChildren.some(
      ch =>
        ch.nodeType === Node.ELEMENT_NODE &&
        ['UL', 'OL', 'P', 'DIV'].includes((ch as HTMLElement).tagName.toUpperCase())
    );
    if (hasBlock) return sanitizedChildren;
    const pEl = outDoc.createElement('p');
    sanitizedChildren.forEach(ch => pEl.appendChild(ch));
    return [pEl];
  }
  if (rawTag === 'SPAN' || rawTag === 'FONT') {
    const inlineStyle = (el.getAttribute('style') || '').toLowerCase();
    let wrapped: Node[] = sanitizedChildren;
    const isBold =
      /font-weight\s*:\s*(bold|bolder|[6-9]00)\b/.test(inlineStyle);
    const isUnderline =
      /text-decoration(?:-line)?\s*:[^;]*underline/.test(inlineStyle);
    const isItalic = /font-style\s*:\s*italic/.test(inlineStyle);
    if (isBold && wrapped.length) wrapped = [wrapCleanNode(outDoc, 'b', wrapped)];
    if (isUnderline && wrapped.length) wrapped = [wrapCleanNode(outDoc, 'u', wrapped)];
    if (isItalic && wrapped.length) wrapped = [wrapCleanNode(outDoc, 'i', wrapped)];
    return wrapped;
  }

  return sanitizedChildren;
}

function pruneEmptyTrailingNodes(container: HTMLElement): void {
  const removeEmptyNodes = (parent: Element) => {
    Array.from(parent.children).forEach(child => {
      const tag = child.tagName.toUpperCase();
      if (tag === 'UL') {
        removeEmptyNodes(child);
        if (child.children.length === 0) child.remove();
      } else if (tag === 'LI') {
        removeEmptyNodes(child);
        const clone = child.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('ul').forEach(u => u.remove());
        const hasText = Boolean((clone.textContent || '').replace(/\u200B/g, '').trim());
        const hasSub = Boolean(child.querySelector('ul > li'));
        if (!hasText && !hasSub) child.remove();
      } else if (tag === 'P') {
        const hasText = Boolean((child.textContent || '').replace(/\u200B/g, '').trim());
        if (!hasText) child.remove();
      }
    });
  };
  removeEmptyNodes(container);
  while (container.lastChild && container.lastChild.nodeType === Node.ELEMENT_NODE && (container.lastChild as HTMLElement).tagName.toUpperCase() === 'BR') {
    container.lastChild.remove();
  }
  while (container.firstChild && container.firstChild.nodeType === Node.ELEMENT_NODE && (container.firstChild as HTMLElement).tagName.toUpperCase() === 'BR') {
    container.firstChild.remove();
  }
}

export function sanitizeRichTextHtml(rawHtml: unknown): string {
  const rawStr = String(rawHtml || '');
  if (!rawStr.trim()) return '';
  if (!isRichHtmlString(rawStr)) {
    return escapeHtml(rawStr);
  }
  const parsed = getSelectedHtmlParserDoc(rawStr);
  if (!parsed || !parsed.body) {
    return escapeHtml(rawStr.replace(/<[^>]*>/g, ''));
  }
  const sourceWrap = parsed.body.firstElementChild || parsed.body;
  const outRoot = parsed.createElement('div');
  Array.from(sourceWrap.childNodes).forEach(node => {
    sanitizeDomNode(node, parsed).forEach(clean => outRoot.appendChild(clean));
  });
  pruneEmptyTrailingNodes(outRoot);

  const visibleText = (outRoot.textContent || '').replace(/\u200B/g, '').trim();
  if (!visibleText) return '';
  return outRoot.innerHTML;
}

export function richTextToPlainText(raw: unknown): string {
  const rawStr = String(raw || '');
  if (!rawStr.trim()) return '';
  if (!isRichHtmlString(rawStr)) {
    return rawStr.trim();
  }
  const sanitized = sanitizeRichTextHtml(rawStr);
  if (!sanitized) return '';
  const doc = getSelectedHtmlParserDoc(sanitized);
  if (!doc || !doc.body) {
    return sanitized.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const root = doc.body.firstElementChild || doc.body;
  const lines: string[] = [];

  const collectInlineText = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === 'BR') return '\n';
    if (tag === 'UL' || tag === 'OL') return '';
    return Array.from(el.childNodes).map(collectInlineText).join('');
  };

  const walkBlock = (container: Element, listDepth: number) => {
    let inlineBuf = '';
    const flushInline = () => {
      const cleaned = inlineBuf.replace(/\u200B/g, '').trim();
      if (cleaned) {
        cleaned.split(/\n+/).forEach(part => {
          const t = part.trim();
          if (t) lines.push(t);
        });
      }
      inlineBuf = '';
    };
    Array.from(container.childNodes).forEach(ch => {
      if (ch.nodeType === Node.TEXT_NODE) {
        inlineBuf += ch.nodeValue || '';
        return;
      }
      if (ch.nodeType !== Node.ELEMENT_NODE) return;
      const el = ch as HTMLElement;
      const tag = el.tagName.toUpperCase();
      if (tag === 'BR') {
        inlineBuf += '\n';
        return;
      }
      if (tag === 'P' || tag === 'DIV') {
        flushInline();
        walkBlock(el, listDepth);
        return;
      }
      if (tag === 'UL' || tag === 'OL') {
        flushInline();
        Array.from(el.children).forEach(child => {
          if (child.tagName.toUpperCase() !== 'LI') return;
          const ownText = Array.from(child.childNodes)
            .map(collectInlineText)
            .join('')
            .replace(/\u200B/g, '')
            .trim();
          if (ownText) {
            lines.push((listDepth >= 1 ? '  - ' : '- ') + ownText);
          }
          Array.from(child.children).forEach(sub => {
            const subTag = sub.tagName.toUpperCase();
            if (subTag === 'UL' || subTag === 'OL') {
              walkBlock(sub, Math.min(1, listDepth + 1));
            }
          });
        });
        return;
      }
      inlineBuf += collectInlineText(el);
    });
    flushInline();
  };

  walkBlock(root, 0);
  return lines.join('\n').trim();
}

export function parseBulletItems(rawText: unknown): BulletItem[] {
  const plain = isRichHtmlString(rawText) ? richTextToPlainText(rawText) : String(rawText || '');
  const rawLines = plain.split(/\r?\n/);
  const items: BulletItem[] = [];
  rawLines.forEach(line => {
    if (!line || !line.trim()) return;
    const isSub = /^(\s{2,}|\t+)[-*•]\s+/.test(line) || /^\s*(--|>>)\s*/.test(line);
    const clean = line
      .replace(/^\s*(--|>>)\s*/, '')
      .replace(/^\s*[-*•]\s*/, '')
      .trim();
    if (!clean) return;
    items.push({ text: clean, level: isSub && items.length > 0 ? 1 : 0 });
  });
  return items;
}

export function serializeBulletItems(items: BulletItem[]): string {
  if (!Array.isArray(items)) return '';
  const chunks: string[] = [];
  let inSub = false;
  items.forEach((item, idx) => {
    const clean = String((item && item.text) || '').trim();
    if (!clean) return;
    const isSub = item && item.level === 1 && chunks.length > 0 && idx > 0;
    if (isSub) {
      if (!inSub) {
        chunks.push('<ul>');
        inSub = true;
      }
      chunks.push('<li>' + escapeHtml(clean) + '</li>');
    } else {
      if (inSub) {
        chunks.push('</ul></li>');
        inSub = false;
      } else if (chunks.length > 0) {
        chunks.push('</li>');
      }
      chunks.push('<li>' + escapeHtml(clean));
    }
  });
  if (inSub) chunks.push('</ul></li>');
  else if (chunks.length > 0) chunks.push('</li>');
  if (chunks.length === 0) return '';
  return '<ul>' + chunks.join('') + '</ul>';
}

function legacyPlainTextToEditorHtml(rawStr: string): string {
  const lines = rawStr.split(/\r?\n/);
  const bulletLineRe = /^(\s{2,}|\t+)[-*•]\s+|^\s*(--|>>)\s*|^\s*[-*•]\s+/;
  const outChunks: string[] = [];
  let currentUl: string[] = [];
  let inSub = false;

  const flushUl = () => {
    if (currentUl.length === 0) return;
    if (inSub) {
      currentUl.push('</ul></li>');
      inSub = false;
    } else {
      currentUl.push('</li>');
    }
    outChunks.push('<ul>' + currentUl.join('') + '</ul>');
    currentUl = [];
  };

  lines.forEach(line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (bulletLineRe.test(line)) {
      const isSub = /^(\s{2,}|\t+)[-*•]\s+/.test(line) || /^\s*(--|>>)\s*/.test(line);
      const clean = line
        .replace(/^\s*(--|>>)\s*/, '')
        .replace(/^\s*[-*•]\s*/, '')
        .trim();
      if (!clean) return;
      if (isSub && currentUl.length > 0) {
        if (!inSub) {
          currentUl.push('<ul>');
          inSub = true;
        }
        currentUl.push('<li>' + escapeHtml(clean) + '</li>');
      } else {
        if (inSub) {
          currentUl.push('</ul></li>');
          inSub = false;
        } else if (currentUl.length > 0) {
          currentUl.push('</li>');
        }
        currentUl.push('<li>' + escapeHtml(clean));
      }
    } else {
      flushUl();
      outChunks.push('<p>' + escapeHtml(trimmed) + '</p>');
    }
  });
  flushUl();
  return outChunks.join('');
}

export function richTextToEditorHtml(raw: unknown): string {
  const rawStr = String(raw || '');
  if (!rawStr.trim()) return '';
  if (isRichHtmlString(rawStr)) {
    return sanitizeRichTextHtml(rawStr);
  }
  return legacyPlainTextToEditorHtml(rawStr);
}

export function appendRichBulletLines(rawExisting: unknown, newLines: string[]): { html: string; addedCount: number } {
  const existingPlainLines = new Set(
    richTextToPlainText(rawExisting)
      .split(/\r?\n/)
      .map(l => l.replace(/^\s*[-*•]\s*/, '').trim().toLowerCase())
      .filter(Boolean)
  );
  const toAdd = (Array.isArray(newLines) ? newLines : [])
    .map(l => String(l || '').replace(/^\s*[-*•]\s*/, '').trim())
    .filter(l => l && !existingPlainLines.has(l.toLowerCase()));
  if (toAdd.length === 0) {
    return { html: richTextToEditorHtml(rawExisting), addedCount: 0 };
  }

  const baseHtml = richTextToEditorHtml(rawExisting);
  const doc = getSelectedHtmlParserDoc(baseHtml);
  if (!doc || !doc.body) {
    const fallbackItems = [...parseBulletItems(rawExisting), ...toAdd.map(t => ({ text: t, level: 0 as const }))];
    return { html: serializeBulletItems(fallbackItems), addedCount: toAdd.length };
  }
  const root = doc.body.firstElementChild || doc.body;
  let targetUl = Array.from(root.children).reverse().find(el => el.tagName.toUpperCase() === 'UL') as HTMLUListElement | undefined;
  if (!targetUl) {
    targetUl = doc.createElement('ul');
    root.appendChild(targetUl);
  }
  toAdd.forEach(line => {
    const li = doc.createElement('li');
    li.textContent = line;
    targetUl!.appendChild(li);
  });
  return { html: sanitizeRichTextHtml(root.innerHTML), addedCount: toAdd.length };
}

export function renderBulletListHtml(rawText: unknown, options: BulletRenderOptions = {}): string {
  const html = richTextToEditorHtml(rawText);
  if (!html) return '';
  const cls = options.boxClass ? ' class="' + escapeHtml(options.boxClass) + '"' : '';
  return '<div' + cls + '><div class="readonly-rich-content">' + html + '</div></div>';
}

export function renderRichTextDisplayHtml(rawText: unknown, emptyFallback = ''): string {
  const html = richTextToEditorHtml(rawText);
  if (!html) {
    return emptyFallback ? '<span style="color:#64748b;">' + escapeHtml(emptyFallback) + '</span>' : '';
  }
  return '<div class="readonly-rich-content">' + html + '</div>';
}

function findAncestorTag(node: Node | null, tagName: string, stopEl: HTMLElement): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== stopEl) {
    if (cur.nodeType === Node.ELEMENT_NODE && (cur as HTMLElement).tagName.toUpperCase() === tagName) {
      return cur as HTMLElement;
    }
    cur = cur.parentNode;
  }
  return null;
}

function saveAndRestoreCaret(surfaceEl: HTMLElement, mutateFn: () => void): void {
  const sel = window.getSelection();
  const focusNode = sel && sel.rangeCount > 0 ? sel.focusNode : null;
  const focusOffset = sel && sel.rangeCount > 0 ? sel.focusOffset : 0;
  mutateFn();
  if (sel && focusNode && surfaceEl.contains(focusNode)) {
    try {
      const range = document.createRange();
      const maxOff = focusNode.nodeType === Node.TEXT_NODE
        ? (focusNode.nodeValue || '').length
        : focusNode.childNodes.length;
      range.setStart(focusNode, Math.max(0, Math.min(focusOffset, maxOff)));
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {
      // ignore caret restore issues
    }
  }
}

function getSelectionRangeInside(surfaceEl: HTMLElement): Range | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!surfaceEl.contains(range.commonAncestorContainer)) return null;
  return range;
}

function getElementListDepth(li: HTMLElement, surfaceEl: HTMLElement): number {
  let depth = 0;
  let cur: HTMLElement | null = li.parentElement;
  while (cur && cur !== surfaceEl) {
    if (cur.tagName.toUpperCase() === 'UL' || cur.tagName.toUpperCase() === 'OL') {
      depth++;
    }
    cur = cur.parentElement;
  }
  return depth;
}

function runEditorCmd(surfaceEl: HTMLElement, cmd: 'bold' | 'underline' | 'insertUnorderedList'): void {
  surfaceEl.focus();
  document.execCommand(cmd, false);
}

function indentToSubpointCommand(surfaceEl: HTMLElement): boolean {
  surfaceEl.focus();
  let range = getSelectionRangeInside(surfaceEl);
  if (!range) return false;

  let li = findAncestorTag(range.startContainer, 'LI', surfaceEl);
  if (!li) {
    document.execCommand('insertUnorderedList', false);
    range = getSelectionRangeInside(surfaceEl);
    li = range ? findAncestorTag(range.startContainer, 'LI', surfaceEl) : null;
  }
  if (!li) return false;

  const prevLi = li.previousElementSibling as HTMLElement | null;
  const depth = getElementListDepth(li, surfaceEl);
  if (!prevLi || prevLi.tagName.toUpperCase() !== 'LI' || depth >= 2) {
    return false;
  }

  saveAndRestoreCaret(surfaceEl, () => {
    let subUl = Array.from(prevLi.children).find(c => c.tagName.toUpperCase() === 'UL') as HTMLUListElement | undefined;
    if (!subUl) {
      subUl = document.createElement('ul');
      prevLi.appendChild(subUl);
    }
    const existingChildUl = Array.from(li.children).find(c => c.tagName.toUpperCase() === 'UL') as HTMLUListElement | undefined;
    subUl.appendChild(li);
    if (existingChildUl) {
      Array.from(existingChildUl.children).forEach(subChild => {
        if (subChild.tagName.toUpperCase() === 'LI') subUl!.appendChild(subChild);
      });
      existingChildUl.remove();
    }
  });
  return true;
}

function outdentSubpointCommand(surfaceEl: HTMLElement): boolean {
  surfaceEl.focus();
  const range = getSelectionRangeInside(surfaceEl);
  if (!range) return false;
  const li = findAncestorTag(range.startContainer, 'LI', surfaceEl);
  if (!li) return false;

  const parentUl = li.parentElement;
  if (!parentUl) return false;
  const parentLi = parentUl.parentElement && parentUl.parentElement.tagName.toUpperCase() === 'LI'
    ? parentUl.parentElement
    : null;
  const grandUl = parentLi ? parentLi.parentElement : null;

  if (parentLi && grandUl && (grandUl.tagName.toUpperCase() === 'UL' || grandUl.tagName.toUpperCase() === 'OL')) {
    saveAndRestoreCaret(surfaceEl, () => {
      // Collect siblings after `li` so they stay nested under `li` or stay organized
      const followingSibs: Element[] = [];
      let next = li.nextElementSibling;
      while (next) {
        followingSibs.push(next);
        next = next.nextElementSibling;
      }
      grandUl.insertBefore(li, parentLi.nextSibling);
      if (followingSibs.length > 0) {
        let liSub = Array.from(li.children).find(c => c.tagName.toUpperCase() === 'UL') as HTMLUListElement | undefined;
        if (!liSub) {
          liSub = document.createElement('ul');
          li.appendChild(liSub);
        }
        followingSibs.forEach(s => liSub!.appendChild(s));
      }
      if (parentUl.children.length === 0) parentUl.remove();
    });
    return true;
  }

  // Already a top-level bullet -> toggle back to normal line
  document.execCommand('insertUnorderedList', false);
  return true;
}

interface MountedRichController {
  setValue: (raw: unknown) => void;
  getValue: () => string;
  focus: () => void;
  setReadOnly: (readOnly: boolean) => void;
  setPlaceholder: (placeholder: string) => void;
}

const textareaControllerMap = new WeakMap<HTMLTextAreaElement, MountedRichController>();
const mountControllerMap = new WeakMap<HTMLElement, MountedRichController>();

function createRichEditorInstance(
  mountEl: HTMLElement,
  initialValue: unknown,
  opts: BulletEditorOptions = {}
): MountedRichController {
  let placeholderText = opts.placeholderMain || 'Type here...';
  const minHeightPx = Math.max(48, Number(opts.minHeight || 82));
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : () => {};

  mountEl.innerHTML =
    '<div class="rich-editor-wrap' + (opts.compact ? ' is-compact' : '') + '">' +
      '<div class="rich-editor-toolbar" role="toolbar" aria-label="Text formatting">' +
        '<button type="button" class="rich-tool-btn" data-cmd="bold" title="Bold (Ctrl+B)" aria-label="Bold"><strong>B</strong></button>' +
        '<button type="button" class="rich-tool-btn" data-cmd="underline" title="Underline (Ctrl+U)" aria-label="Underline"><span style="text-decoration:underline;font-weight:800;">U</span></button>' +
        '<span class="rich-tool-sep" aria-hidden="true"></span>' +
        '<button type="button" class="rich-tool-btn rich-tool-label-btn" data-cmd="bullet" title="Toggle Bullet List" aria-label="Bullet points">&bull; Bullets</button>' +
        '<button type="button" class="rich-tool-btn rich-tool-label-btn" data-cmd="subpoint" title="Indent as Subpoint (Tab inside list)" aria-label="Subpoint">&#8627; Subpoint</button>' +
        '<button type="button" class="rich-tool-btn rich-tool-label-btn" data-cmd="outdent" title="Outdent Subpoint (Shift+Tab)" aria-label="Outdent subpoint">&larr; Main</button>' +
        '<span class="rich-editor-shortcut-hint">Ctrl+B/U &bull; Tab: subpoint</span>' +
      '</div>' +
      '<div class="rich-editor-surface" contenteditable="true" role="textbox" aria-multiline="true" data-placeholder="' +
        escapeHtml(placeholderText) +
        '" style="min-height:' + minHeightPx + 'px;"></div>' +
    '</div>';

  const wrapEl = mountEl.querySelector('.rich-editor-wrap') as HTMLElement;
  const toolbarEl = mountEl.querySelector('.rich-editor-toolbar') as HTMLElement;
  const surfaceEl = mountEl.querySelector('.rich-editor-surface') as HTMLElement;
  const boldBtn = toolbarEl.querySelector('[data-cmd="bold"]') as HTMLButtonElement | null;
  const underlineBtn = toolbarEl.querySelector('[data-cmd="underline"]') as HTMLButtonElement | null;
  const bulletBtn = toolbarEl.querySelector('[data-cmd="bullet"]') as HTMLButtonElement | null;
  const subBtn = toolbarEl.querySelector('[data-cmd="subpoint"]') as HTMLButtonElement | null;
  const outdentBtn = toolbarEl.querySelector('[data-cmd="outdent"]') as HTMLButtonElement | null;

  let lastEmittedValue = '';
  let isReadOnly = Boolean(opts.readOnly);

  const applyReadOnly = (nextReadOnly: boolean) => {
    isReadOnly = Boolean(nextReadOnly);
    wrapEl.classList.toggle('is-readonly', isReadOnly);
    toolbarEl.style.display = isReadOnly ? 'none' : '';
    surfaceEl.setAttribute('contenteditable', isReadOnly ? 'false' : 'true');
    surfaceEl.setAttribute('aria-readonly', isReadOnly ? 'true' : 'false');
    surfaceEl.setAttribute('data-placeholder', isReadOnly ? 'No notes recorded.' : placeholderText);
  };
  const applyPlaceholder = (nextPlaceholder: string) => {
    placeholderText = nextPlaceholder || 'Type here...';
    surfaceEl.setAttribute('data-placeholder', isReadOnly ? 'No notes recorded.' : placeholderText);
  };

  const updateEmptyClass = () => {
    const txt = (surfaceEl.textContent || '').replace(/\u200B/g, '').trim();
    const hasListItem = Boolean(surfaceEl.querySelector('li'));
    surfaceEl.classList.toggle('is-empty', !txt && !hasListItem);
  };

  const updateToolbarActiveStates = () => {
    const sel = window.getSelection();
    const focusedInside =
      document.activeElement === surfaceEl ||
      (sel && sel.rangeCount > 0 && surfaceEl.contains(sel.anchorNode));
    if (!focusedInside) {
      if (boldBtn) boldBtn.classList.remove('is-active');
      if (underlineBtn) underlineBtn.classList.remove('is-active');
      if (bulletBtn) bulletBtn.classList.remove('is-active');
      if (subBtn) subBtn.classList.remove('is-active');
      return;
    }
    try {
      if (boldBtn) boldBtn.classList.toggle('is-active', document.queryCommandState('bold'));
      if (underlineBtn) underlineBtn.classList.toggle('is-active', document.queryCommandState('underline'));
      const inList = document.queryCommandState('insertUnorderedList');
      if (bulletBtn) bulletBtn.classList.toggle('is-active', inList);
      const range = getSelectionRangeInside(surfaceEl);
      const li = range ? findAncestorTag(range.startContainer, 'LI', surfaceEl) : null;
      const depth = li ? getElementListDepth(li, surfaceEl) : 0;
      if (subBtn) subBtn.classList.toggle('is-active', depth >= 2);
      if (outdentBtn) outdentBtn.disabled = !li;
    } catch {
      // ignore selection query errors
    }
  };

  const emitCurrent = () => {
    if (isReadOnly) return;
    updateEmptyClass();
    const clean = sanitizeRichTextHtml(surfaceEl.innerHTML);
    lastEmittedValue = clean;
    onChange(clean);
  };

  const applyInitialOrExternalValue = (rawVal: unknown) => {
    const nextSanitized = richTextToEditorHtml(rawVal);
    if (nextSanitized === lastEmittedValue && surfaceEl.innerHTML === nextSanitized) {
      updateEmptyClass();
      return;
    }
    surfaceEl.innerHTML = nextSanitized;
    lastEmittedValue = sanitizeRichTextHtml(surfaceEl.innerHTML);
    updateEmptyClass();
  };

  applyInitialOrExternalValue(initialValue);
  applyReadOnly(isReadOnly);

  const handleToolbarAction = (cmd: string) => {
    if (isReadOnly) return;
    if (cmd === 'bold') runEditorCmd(surfaceEl, 'bold');
    else if (cmd === 'underline') runEditorCmd(surfaceEl, 'underline');
    else if (cmd === 'bullet') runEditorCmd(surfaceEl, 'insertUnorderedList');
    else if (cmd === 'subpoint') indentToSubpointCommand(surfaceEl);
    else if (cmd === 'outdent') outdentSubpointCommand(surfaceEl);
    emitCurrent();
    updateToolbarActiveStates();
  };

  toolbarEl.querySelectorAll('.rich-tool-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.addEventListener('mousedown', e => e.preventDefault());
    btn.addEventListener('click', e => {
      e.preventDefault();
      if (isReadOnly) return;
      const cmd = btn.getAttribute('data-cmd') || '';
      if (cmd) handleToolbarAction(cmd);
    });
  });

  surfaceEl.addEventListener('input', () => {
    if (isReadOnly) return;
    emitCurrent();
    updateToolbarActiveStates();
  });

  surfaceEl.addEventListener('keyup', updateToolbarActiveStates);
  surfaceEl.addEventListener('mouseup', updateToolbarActiveStates);
  surfaceEl.addEventListener('focus', updateToolbarActiveStates);
  surfaceEl.addEventListener('blur', () => {
    if (!isReadOnly) {
      const cleaned = sanitizeRichTextHtml(surfaceEl.innerHTML);
      if (!cleaned && surfaceEl.innerHTML !== '') {
        surfaceEl.innerHTML = '';
      }
      updateEmptyClass();
    }
    setTimeout(updateToolbarActiveStates, 0);
  });

  surfaceEl.addEventListener('keydown', e => {
    if (isReadOnly) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b' || k === 'u') {
        e.preventDefault();
        runEditorCmd(surfaceEl, k === 'b' ? 'bold' : 'underline');
        emitCurrent();
        updateToolbarActiveStates();
        return;
      }
    }
    if (e.key === 'Tab') {
      const range = getSelectionRangeInside(surfaceEl);
      if (range && findAncestorTag(range.startContainer, 'LI', surfaceEl)) {
        e.preventDefault();
        if (e.shiftKey) outdentSubpointCommand(surfaceEl);
        else indentToSubpointCommand(surfaceEl);
        emitCurrent();
        updateToolbarActiveStates();
      }
    }
  });

  surfaceEl.addEventListener('paste', e => {
    if (isReadOnly) { e.preventDefault(); return; }
    const cd = e.clipboardData;
    if (!cd) return;
    e.preventDefault();
    const htmlData = cd.getData('text/html');
    const plainData = cd.getData('text/plain');
    const toInsert = htmlData && isRichHtmlString(htmlData)
      ? sanitizeRichTextHtml(htmlData)
      : plainData
        ? richTextToEditorHtml(plainData) || escapeHtml(plainData).replace(/\r?\n/g, '<br>')
        : '';
    if (toInsert) {
      document.execCommand('insertHTML', false, toInsert);
      emitCurrent();
      updateToolbarActiveStates();
    }
  });

  return {
    setValue: (raw: unknown) => applyInitialOrExternalValue(raw),
    getValue: () => sanitizeRichTextHtml(surfaceEl.innerHTML),
    focus: () => { if (!isReadOnly) surfaceEl.focus(); },
    setReadOnly: applyReadOnly,
    setPlaceholder: applyPlaceholder
  };
}

export function mountBulletEditor(
  mountEl: HTMLElement | null | undefined,
  initialValue: unknown,
  opts: BulletEditorOptions = {}
): void {
  if (!mountEl) return;
  const ctrl = createRichEditorInstance(mountEl, initialValue, opts);
  mountControllerMap.set(mountEl, ctrl);
}

export function mountRichTextTextarea(
  targetOrId: string | HTMLTextAreaElement | null | undefined,
  opts: RichTextareaOptions = {}
): HTMLTextAreaElement | null {
  if (typeof document === 'undefined' || !targetOrId) return null;
  const textarea =
    typeof targetOrId === 'string'
      ? (document.getElementById(targetOrId) as HTMLTextAreaElement | null)
      : targetOrId;
  if (!textarea || textarea.tagName.toUpperCase() !== 'TEXTAREA') return null;

  const existingCtrl = textareaControllerMap.get(textarea);
  const readOnly = Boolean(opts.readOnly);
  textarea.readOnly = readOnly;
  textarea.disabled = readOnly;
  if (existingCtrl && textarea.dataset.richEnhanced === 'true') {
    const nextPlaceholder = opts.placeholder || textarea.getAttribute('placeholder') || 'Type here...';
    existingCtrl.setPlaceholder(nextPlaceholder);
    existingCtrl.setReadOnly(readOnly);
    existingCtrl.setValue(textarea.value);
    return textarea;
  }

  let hostEl =
    textarea.nextElementSibling && textarea.nextElementSibling.classList.contains('rich-textarea-host')
      ? (textarea.nextElementSibling as HTMLElement)
      : null;
  if (!hostEl) {
    hostEl = document.createElement('div');
    hostEl.className = 'rich-textarea-host';
    textarea.insertAdjacentElement('afterend', hostEl);
  }

  const rowsAttr = parseInt(textarea.getAttribute('rows') || '3', 10) || 3;
  const derivedMinHeight = opts.minHeight || Math.max(58, rowsAttr * 24 + 14);
  const placeholderText = opts.placeholder || textarea.getAttribute('placeholder') || 'Type here...';

  textarea.style.display = 'none';
  textarea.dataset.richEnhanced = 'true';

  const protoDesc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  let isInternalSync = false;

  const ctrl = createRichEditorInstance(hostEl, textarea.value, {
    placeholderMain: placeholderText,
    minHeight: derivedMinHeight,
    compact: opts.compact,
    readOnly,
    onChange: serialized => {
      isInternalSync = true;
      try {
        if (protoDesc && protoDesc.set) protoDesc.set.call(textarea, serialized);
      } finally {
        isInternalSync = false;
      }
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      if (typeof opts.onChange === 'function') opts.onChange(serialized);
    }
  });

  if (protoDesc && protoDesc.get && protoDesc.set) {
    Object.defineProperty(textarea, 'value', {
      configurable: true,
      get() {
        return protoDesc.get!.call(this);
      },
      set(nextVal: string) {
        protoDesc.set!.call(this, nextVal);
        if (!isInternalSync) {
          ctrl.setValue(nextVal);
        }
      }
    });
  }

  textarea.focus = () => {
    ctrl.focus();
  };

  textareaControllerMap.set(textarea, ctrl);
  return textarea;
}
