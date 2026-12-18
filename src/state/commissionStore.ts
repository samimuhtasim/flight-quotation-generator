/**
 * The airline commission list. It ships locked in src/data/commissions.locked.json.
 * Once someone types the team password, the opened list is kept in this browser only,
 * until the published list changes or they lock it again.
 */
import { useSyncExternalStore } from 'react';
import type { CommissionList, CommissionRow } from '../lib/commission';
import { isLockedData, unlock, type LockedData } from '../lib/lockbox';

// Optional on purpose: a copy of the code without the locked file still builds and runs.
const found = import.meta.glob('../data/commissions.locked.json', { eager: true, import: 'default' });
const candidate = Object.values(found)[0];
export const LOCKED_LIST: LockedData | null = isLockedData(candidate) ? candidate : null;

const STORAGE_KEY = 'fqg.commissions';
/** Changes whenever a new list is locked, so an old opened copy is not used by mistake. */
const lockId = LOCKED_LIST ? `${LOCKED_LIST.salt}:${LOCKED_LIST.data.length}` : '';

function isCommissionList(value: unknown): value is CommissionList {
  const list = value as Partial<CommissionList> | null;
  return typeof list === 'object' && list !== null && Array.isArray(list.rows)
    && list.rows.every((row: Partial<CommissionRow>) => typeof row?.airline === 'string' && typeof row.commission === 'object');
}

function read(): CommissionList | null {
  if (!lockId) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { lockId?: string; list?: unknown } | null;
    return saved?.lockId === lockId && isCommissionList(saved.list) ? saved.list : null;
  } catch {
    return null;
  }
}

let current: CommissionList | null | undefined;
const listeners = new Set<() => void>();
const snapshot = () => {
  if (current === undefined) current = read();
  return current;
};
const publish = (list: CommissionList | null) => {
  current = list;
  listeners.forEach((listener) => listener());
};

/** True when the password opened the list. */
export async function unlockCommissions(password: string): Promise<boolean> {
  if (!LOCKED_LIST) return false;
  const list = await unlock(LOCKED_LIST, password);
  if (!isCommissionList(list)) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ lockId, list }));
  } catch {
    // Still open until the page is closed.
  }
  publish(list);
  return true;
}

export function lockCommissions() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
  publish(null);
}

/** The opened list, or null while it is locked. */
export function useCommissionList(): CommissionList | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === STORAGE_KEY) publish(read());
      };
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', onStorage);
      };
    },
    snapshot,
    () => null,
  );
}
