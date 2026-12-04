export function fastClone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (typeof globalThis.structuredClone === 'function') {
    try {
      return globalThis.structuredClone(value);
    } catch {
      // Fall back to JSON clone when encountering DOM refs or unsupported values
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export function computeFastHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36) + '_' + input.length;
}

export function computeDataSignature(value: unknown): string {
  try {
    return computeFastHash(JSON.stringify(value) || '');
  } catch {
    return String(Date.now());
  }
}

export interface DebouncedScheduler {
  schedule: () => void;
  flush: () => Promise<void>;
  cancel: () => void;
  hasPending: () => boolean;
}

export function createDebouncedScheduler(
  task: () => void | Promise<void>,
  delayMs = 550
): DebouncedScheduler {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending = false;

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pending = false;
  };

  const flush = async () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pending = false;
    await task();
  };

  const schedule = () => {
    pending = true;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      pending = false;
      void task();
    }, delayMs);
  };

  return {
    schedule,
    flush,
    cancel,
    hasPending: () => pending
  };
}

export function createDirtyTabTracker(initialTab = 'calendar') {
  let activeTab = initialTab;
  const dirtyTabs = new Set<string>();

  return {
    getActiveTab: () => activeTab,
    setActiveTab: (tabKey: string) => {
      activeTab = tabKey;
    },
    markDirty: (tabKey: string) => {
      if (tabKey) dirtyTabs.add(tabKey);
    },
    markAllDirty: (tabs: string[]) => {
      tabs.forEach(t => dirtyTabs.add(t));
    },
    consumeDirty: (tabKey: string): boolean => {
      if (!dirtyTabs.has(tabKey)) return false;
      dirtyTabs.delete(tabKey);
      return true;
    },
    isDirty: (tabKey: string): boolean => dirtyTabs.has(tabKey)
  };
}

export function onDomReady(callback: () => void) {
  if (typeof document === 'undefined') return;
  if (document.readyState !== 'loading') {
    callback();
  } else {
    document.addEventListener('DOMContentLoaded', callback);
  }
}
