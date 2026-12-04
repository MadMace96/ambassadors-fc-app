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
  onChange?: (serialized: string) => void;
}

export function parseBulletItems(rawText: unknown): BulletItem[] {
  const rawLines = String(rawText || '').split(/\r?\n/);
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
  const out: string[] = [];
  items.forEach(item => {
    const clean = String((item && item.text) || '').trim();
    if (!clean) return;
    const level = item && item.level === 1 && out.length > 0 ? 1 : 0;
    out.push((level === 1 ? '  - ' : '- ') + clean);
  });
  return out.join('\n');
}

export function renderBulletListHtml(rawText: unknown, options: BulletRenderOptions = {}): string {
  const items = parseBulletItems(rawText);
  if (items.length === 0) return '';
  const chunks: string[] = [];
  let inSubList = false;
  items.forEach((it, idx) => {
    if (it.level === 1 && idx > 0) {
      if (!inSubList) {
        chunks.push('<ul>');
        inSubList = true;
      }
      chunks.push('<li>' + escapeHtml(it.text) + '</li>');
    } else {
      if (inSubList) {
        chunks.push('</ul></li>');
        inSubList = false;
      } else if (chunks.length > 0) {
        chunks.push('</li>');
      }
      chunks.push('<li>' + escapeHtml(it.text));
    }
  });
  if (inSubList) chunks.push('</ul></li>');
  else if (chunks.length > 0) chunks.push('</li>');
  const cls = options.boxClass ? ' class="' + escapeHtml(options.boxClass) + '"' : '';
  return '<div' + cls + '><ul class="readonly-bullet-list">' + chunks.join('') + '</ul></div>';
}

export function mountBulletEditor(
  mountEl: HTMLElement | null | undefined,
  initialValue: unknown,
  opts: BulletEditorOptions = {}
): void {
  if (!mountEl) return;
  const placeholderMain = opts.placeholderMain || 'Add coaching point...';
  const placeholderSub = opts.placeholderSub || 'Add subpoint detail...';
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : () => {};
  let items = parseBulletItems(initialValue);
  if (items.length === 0) items = [{ text: '', level: 0 }];

  const emitValue = () => {
    const serialized = serializeBulletItems(items);
    onChange(serialized);
  };

  const renderRows = (focusIdx = -1) => {
    mountEl.innerHTML =
      '<div class="bullet-editor-wrap">' +
        '<div class="bullet-editor-list">' +
          items.map((it, rIdx) => {
            const isSub = it.level === 1 && rIdx > 0;
            return '<div class="bullet-editor-row' + (isSub ? ' is-subpoint' : '') + '" data-row-idx="' + rIdx + '">' +
              '<span class="bullet-dot-glyph">' + (isSub ? '&#9702;' : '&bull;') + '</span>' +
              '<input type="text" class="bullet-item-input" data-row-idx="' + rIdx + '" value="' + escapeHtml(it.text) + '" placeholder="' + escapeHtml(isSub ? placeholderSub : placeholderMain) + '">' +
              '<div class="bullet-row-actions">' +
                (rIdx > 0
                  ? '<button type="button" class="bullet-row-btn toggle-indent-btn" data-row-idx="' + rIdx + '" title="' + (isSub ? 'Outdent to main bullet (Shift+Tab)' : 'Make subpoint (Tab)') + '">' + (isSub ? '&larr;' : '&#8627;') + '</button>'
                  : '') +
                (!isSub
                  ? '<button type="button" class="bullet-row-btn add-sub-after-btn" data-row-idx="' + rIdx + '" title="Add subpoint below">+Sub</button>'
                  : '') +
                '<button type="button" class="bullet-row-btn danger remove-bullet-row-btn" data-row-idx="' + rIdx + '" title="Remove bullet">&times;</button>' +
              '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="bullet-editor-footer">' +
          '<button type="button" class="bullet-row-btn add-main-bullet-btn">+ Add Bullet</button>' +
          '<button type="button" class="bullet-row-btn add-sub-bullet-btn">+ Add Subpoint</button>' +
          '<span style="font-size:0.65rem;color:#64748b;margin-left:auto;">Enter: next &bull; Tab: subpoint</span>' +
        '</div>' +
      '</div>';

    const inputs = Array.from(mountEl.querySelectorAll('.bullet-item-input')) as HTMLInputElement[];
    inputs.forEach(inp => {
      const rIdx = parseInt(inp.getAttribute('data-row-idx') || '0', 10);
      inp.oninput = () => {
        if (items[rIdx]) items[rIdx].text = inp.value;
        emitValue();
      };
      inp.onkeydown = e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const curLevel: 0 | 1 = items[rIdx] && items[rIdx].level === 1 && rIdx >= 0 ? 1 : 0;
          items.splice(rIdx + 1, 0, { text: '', level: curLevel });
          emitValue();
          renderRows(rIdx + 1);
        } else if (e.key === 'Tab') {
          if (rIdx > 0 && items[rIdx]) {
            e.preventDefault();
            items[rIdx].level = e.shiftKey ? 0 : 1;
            emitValue();
            renderRows(rIdx);
          }
        } else if (e.key === 'Backspace' && inp.value === '' && items.length > 1) {
          e.preventDefault();
          items.splice(rIdx, 1);
          if (items[0]) items[0].level = 0;
          emitValue();
          renderRows(Math.max(0, rIdx - 1));
        }
      };
    });

    mountEl.querySelectorAll('.toggle-indent-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const rIdx = parseInt(btn.getAttribute('data-row-idx') || '0', 10);
        if (rIdx > 0 && items[rIdx]) {
          items[rIdx].level = items[rIdx].level === 1 ? 0 : 1;
          emitValue();
          renderRows(rIdx);
        }
      };
    });
    mountEl.querySelectorAll('.add-sub-after-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const rIdx = parseInt(btn.getAttribute('data-row-idx') || '0', 10);
        items.splice(rIdx + 1, 0, { text: '', level: 1 });
        emitValue();
        renderRows(rIdx + 1);
      };
    });
    mountEl.querySelectorAll('.remove-bullet-row-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const rIdx = parseInt(btn.getAttribute('data-row-idx') || '0', 10);
        if (items.length <= 1) {
          items = [{ text: '', level: 0 }];
          emitValue();
          renderRows(0);
        } else {
          items.splice(rIdx, 1);
          if (items[0]) items[0].level = 0;
          emitValue();
          renderRows(Math.max(0, rIdx - 1));
        }
      };
    });
    const addMainBtn = mountEl.querySelector('.add-main-bullet-btn') as HTMLButtonElement | null;
    if (addMainBtn) {
      addMainBtn.onclick = () => {
        items.push({ text: '', level: 0 });
        emitValue();
        renderRows(items.length - 1);
      };
    }
    const addSubBtn = mountEl.querySelector('.add-sub-bullet-btn') as HTMLButtonElement | null;
    if (addSubBtn) {
      addSubBtn.onclick = () => {
        const hasFirst = items.some((_it, i) => i === 0);
        items.push({ text: '', level: hasFirst ? 1 : 0 });
        emitValue();
        renderRows(items.length - 1);
      };
    }

    if (focusIdx >= 0) {
      const targetInp = mountEl.querySelector('.bullet-item-input[data-row-idx="' + focusIdx + '"]') as HTMLInputElement | null;
      if (targetInp) {
        targetInp.focus();
        const len = targetInp.value.length;
        try {
          targetInp.setSelectionRange(len, len);
        } catch {
          // ignore selection range errors on detached nodes
        }
      }
    }
  };

  renderRows(-1);
}
