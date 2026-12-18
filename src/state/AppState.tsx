import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { today } from '../lib/browser';
import { createId, createQuotation } from '../lib/quotationFactory';
import { formatQuotation } from '../lib/quotationFormatter';
import { buildRouteHeading } from '../lib/routeBuilder';
import { hasContent, validateQuotation } from '../lib/validationEngine';
import { listCorrections } from '../ocr/applyReview';
import type { OcrRecord } from '../types/ocr';
import type { AppSettings, Quotation, ValidationIssue } from '../types/quotation';
import { LocalDraftRepository, type DraftRepository } from './draftRepository';
import { readDraft, toDraftFile, type Draft } from './draftSchema';
import { collectRecents, loadRecents, loadSettings, saveRecents, saveSettings, type Recents } from './preferences';
import type { Updater } from './quotationActions';

/** What is open on screen. `draftId` is null until the quotation is saved. */
interface Workspace {
  draftId: string | null;
  draftName: string;
  createdAt: string;
  /** `updatedAt` of the stored draft when it was opened, to notice edits from another tab. */
  storedVersion: string | null;
  quotation: Quotation;
  ocr: OcrRecord | null;
}

export interface Toast {
  id: number;
  tone: 'success' | 'error' | 'info';
  message: string;
  action?: { label: string; run: () => void };
}

export type SaveResult = 'saved' | 'changed-elsewhere' | 'failed';

interface AppState {
  quotation: Quotation;
  update: (updater: Updater) => void;
  settings: AppSettings;
  changeSettings: (values: Partial<AppSettings>) => void;
  recents: Recents;
  clearRecents: () => void;
  /** The text that is copied and downloaded: the hand edited text when there is one. */
  output: string;
  /** The text the form produces, before any hand editing. */
  generated: string;
  issues: ValidationIssue[];
  draftId: string | null;
  draftName: string;
  suggestedName: string;
  ocr: OcrRecord | null;
  isDirty: boolean;
  isEmpty: boolean;
  drafts: Draft[];
  refreshDrafts: () => Promise<void>;
  saveDraft: (options?: { name?: string; asCopy?: boolean; overwrite?: boolean }) => Promise<SaveResult>;
  currentDraft: () => Draft;
  openDraft: (draft: Draft, stored: boolean) => void;
  renameDraft: (draft: Draft, name: string) => Promise<void>;
  duplicateDraft: (draft: Draft) => Promise<void>;
  deleteDraft: (draft: Draft) => Promise<void>;
  /** Suggests the airlines and airports on this quotation next time. Called when it is saved, copied or downloaded. */
  rememberNames: () => void;
  newQuotation: () => void;
  clearForm: () => void;
  /** `asNew` leaves the saved draft that was open untouched. */
  populateFromScan: (quotation: Quotation, record: Omit<OcrRecord, 'populated'>, asNew: boolean) => void;
  toasts: Toast[];
  notify: (tone: Toast['tone'], message: string, action?: Toast['action']) => void;
  dismissToast: (id: number) => void;
  recovery: Draft | null;
  restoreRecovery: () => void;
  discardRecovery: () => void;
}

const Context = createContext<AppState | null>(null);

export function useApp(): AppState {
  const state = useContext(Context);
  if (!state) throw new Error('useApp must be used inside AppProvider');
  return state;
}

/** Survives a refresh of this tab. */
const SESSION_KEY = 'fqg.session';
/** Survives the tab being closed. Offered back the next time the app opens. */
const RECOVERY_KEY = 'fqg.recovery';

const blank = (settings: AppSettings): Workspace => ({
  draftId: null, draftName: '', createdAt: new Date().toISOString(), storedVersion: null, quotation: createQuotation(settings), ocr: null,
});

function toDraft(workspace: Workspace, name: string): Draft {
  return {
    id: workspace.draftId ?? createId('draft'),
    name,
    createdAt: workspace.createdAt,
    updatedAt: new Date().toISOString(),
    quotation: workspace.quotation,
    ocr: workspace.ocr,
    corrections: workspace.ocr ? listCorrections(workspace.ocr.populated, workspace.quotation) : [],
  };
}

function readStored(storage: Storage, key: string): { draft: Draft; meta: Partial<Workspace> } | null {
  try {
    const value = JSON.parse(storage.getItem(key) ?? 'null') as { draft?: unknown; meta?: Partial<Workspace> } | null;
    const result = value && readDraft(value.draft);
    return result && result.ok ? { draft: result.draft, meta: value.meta ?? {} } : null;
  } catch {
    return null;
  }
}

function initialWorkspace(settings: AppSettings): Workspace {
  const session = readStored(sessionStorage, SESSION_KEY);
  if (!session) return blank(settings);
  return {
    draftId: session.meta.draftId ?? null,
    draftName: session.meta.draftName ?? '',
    storedVersion: session.meta.storedVersion ?? null,
    createdAt: session.draft.createdAt,
    quotation: session.draft.quotation,
    ocr: session.draft.ocr,
  };
}

export function AppProvider({ children, repository }: { children: ReactNode; repository?: DraftRepository }) {
  const [store] = useState(() => repository ?? new LocalDraftRepository(localStorage));
  const [settings, setSettings] = useState(loadSettings);
  const [recents, setRecents] = useState(loadRecents);
  const [workspace, setWorkspace] = useState(() => initialWorkspace(settings));
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [recovery, setRecovery] = useState<Draft | null>(() =>
    (sessionStorage.getItem(SESSION_KEY) ? null : readStored(localStorage, RECOVERY_KEY)?.draft ?? null));
  const nextToast = useRef(1);
  const { quotation } = workspace;
  const latest = useRef(workspace);
  useEffect(() => { latest.current = workspace; }, [workspace]);

  const dismissToast = useCallback((id: number) => setToasts((list) => list.filter((toast) => toast.id !== id)), []);
  const notify = useCallback<AppState['notify']>((tone, message, action) => {
    const id = nextToast.current;
    nextToast.current += 1;
    setToasts((list) => [...list.slice(-2), { id, tone, message, action }]);
    window.setTimeout(() => dismissToast(id), action ? 9000 : tone === 'error' ? 7000 : 3500);
  }, [dismissToast]);

  const refreshDrafts = useCallback(async () => setDrafts(await store.list()), [store]);
  useEffect(() => {
    void refreshDrafts();
    const onStorage = () => void refreshDrafts();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshDrafts]);

  const generated = useMemo(() => formatQuotation(quotation, settings.boldStyle), [quotation, settings.boldStyle]);
  const output = quotation.customText?.text ?? generated;
  const issues = useMemo(() => validateQuotation(quotation, output, today()), [quotation, output]);
  const isEmpty = !hasContent(quotation);
  const stored = drafts.find((draft) => draft.id === workspace.draftId);
  const isDirty = useMemo(
    () => !isEmpty && (!stored || JSON.stringify(stored.quotation) !== JSON.stringify(quotation)),
    [isEmpty, stored, quotation],
  );
  const suggestedName = [buildRouteHeading(quotation), quotation.segments[0]?.departureDate].filter(Boolean).join(', ') || 'Untitled quotation';

  // Keep unsaved work safe from a refresh or a closed tab.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const { draftId, draftName, storedVersion } = workspace;
      const text = JSON.stringify({ draft: toDraftFile(toDraft(workspace, draftName || suggestedName)), meta: { draftId, draftName, storedVersion } });
      try {
        sessionStorage.setItem(SESSION_KEY, text);
        if (isDirty) localStorage.setItem(RECOVERY_KEY, text);
        else if (!recovery) localStorage.removeItem(RECOVERY_KEY);
      } catch {
        // Saving a draft reports a full store. Background copies stay quiet.
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [workspace, isDirty, suggestedName, recovery]);

  const update = useCallback((updater: Updater) => {
    setWorkspace((current) => ({ ...current, quotation: updater(current.quotation) }));
  }, []);

  const changeSettings = useCallback((values: Partial<AppSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...values };
      saveSettings(next);
      return next;
    });
  }, []);

  const remember = (used: Quotation) => {
    const next = collectRecents(used, recents);
    setRecents(next);
    saveRecents(next);
  };

  const attempt = async (work: () => Promise<void>): Promise<boolean> => {
    try {
      await work();
      await refreshDrafts();
      return true;
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'The draft could not be saved.');
      return false;
    }
  };

  const saveDraft: AppState['saveDraft'] = async ({ name, asCopy = false, overwrite = false } = {}) => {
    const isNew = asCopy || workspace.draftId === null;
    if (!isNew && !overwrite) {
      const latest = await store.get(workspace.draftId!);
      if (latest && latest.updatedAt !== workspace.storedVersion) return 'changed-elsewhere';
    }
    const finalName = (name ?? workspace.draftName).trim() || suggestedName;
    const draft = toDraft(isNew ? { ...workspace, draftId: null, createdAt: new Date().toISOString() } : workspace, finalName);
    if (!(await attempt(() => store.save(draft)))) return 'failed';
    setWorkspace((current) => ({
      ...current, draftId: draft.id, draftName: finalName, createdAt: draft.createdAt, storedVersion: draft.updatedAt,
    }));
    remember(workspace.quotation);
    notify('success', `Saved as "${finalName}".`);
    return 'saved';
  };

  const openDraft: AppState['openDraft'] = (draft, isStored) => {
    setWorkspace({
      draftId: isStored ? draft.id : null,
      draftName: draft.name,
      createdAt: draft.createdAt,
      storedVersion: isStored ? draft.updatedAt : null,
      quotation: structuredClone(draft.quotation),
      ocr: draft.ocr,
    });
  };

  const renameDraft: AppState['renameDraft'] = async (draft, name) => {
    const renamed = { ...draft, name: name.trim() || draft.name, updatedAt: new Date().toISOString() };
    if (!(await attempt(() => store.save(renamed)))) return;
    setWorkspace((current) => (current.draftId === draft.id
      ? { ...current, draftName: renamed.name, storedVersion: current.storedVersion === draft.updatedAt ? renamed.updatedAt : current.storedVersion }
      : current));
  };

  const duplicateDraft: AppState['duplicateDraft'] = async (draft) => {
    const now = new Date().toISOString();
    const copy = { ...structuredClone(draft), id: createId('draft'), name: `${draft.name} (copy)`, createdAt: now, updatedAt: now };
    if (await attempt(() => store.save(copy))) notify('success', `Created "${copy.name}".`);
  };

  const deleteDraft: AppState['deleteDraft'] = async (draft) => {
    if (!(await attempt(() => store.remove(draft.id)))) return;
    // The open form stays as it is, it just no longer belongs to a saved draft.
    setWorkspace((current) => (current.draftId === draft.id ? { ...current, draftId: null, storedVersion: null } : current));
    notify('success', `Deleted "${draft.name}".`);
  };

  /** Swaps the whole form. Undo swaps it back, and can itself be undone, so typing in between is never lost. */
  const replaceWorkspace = (next: Workspace, message: string) => {
    const previous = latest.current;
    setWorkspace(next);
    setToasts((list) => list.filter((toast) => toast.action?.label !== 'Undo'));
    notify('info', message, hasContent(previous.quotation)
      ? { label: 'Undo', run: () => replaceWorkspace(previous, 'Brought back the earlier quotation.') } : undefined);
  };

  const value: AppState = {
    quotation, update, settings, changeSettings, recents,
    clearRecents: () => {
      setRecents({ airlines: [], airports: [] });
      saveRecents({ airlines: [], airports: [] });
    },
    output, generated, issues,
    draftId: workspace.draftId, draftName: workspace.draftName, suggestedName, ocr: workspace.ocr,
    isDirty, isEmpty, drafts, refreshDrafts, saveDraft,
    currentDraft: () => toDraft(workspace, workspace.draftName || suggestedName),
    openDraft, renameDraft, duplicateDraft, deleteDraft,
    rememberNames: () => remember(workspace.quotation),
    newQuotation: () => replaceWorkspace(blank(settings), 'Started a new quotation.'),
    clearForm: () => replaceWorkspace(blank(settings), workspace.draftId ? 'Form cleared. The saved draft is unchanged.' : 'Form cleared.'),
    populateFromScan: (next, record, asNew) => {
      const ocr: OcrRecord = { ...record, populated: structuredClone(next) };
      replaceWorkspace(
        asNew ? { ...blank(settings), quotation: next, ocr } : { ...workspace, quotation: next, ocr },
        'The quotation was filled in from your screenshots.',
      );
    },
    toasts, notify, dismissToast,
    recovery,
    restoreRecovery: () => {
      if (recovery) openDraft(recovery, false);
      setRecovery(null);
    },
    discardRecovery: () => {
      localStorage.removeItem(RECOVERY_KEY);
      setRecovery(null);
    },
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
