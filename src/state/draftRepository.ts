/**
 * Where drafts are kept.
 *
 * The interface is asynchronous on purpose: a shared database can replace the
 * browser version later by implementing DraftRepository, with no change to the
 * form, the OCR review or the quotation engine.
 */
import { readDraft, toDraftFile, type Draft } from './draftSchema';

export interface DraftRepository {
  list(): Promise<Draft[]>;
  get(id: string): Promise<Draft | null>;
  save(draft: Draft): Promise<void>;
  remove(id: string): Promise<void>;
}

export class StorageFullError extends Error {
  constructor() {
    super('There is no room left for drafts. Use Save to File on older drafts, delete them, then save again.');
    this.name = 'StorageFullError';
  }
}

/** Each draft has its own key, so two open tabs never rewrite each other's drafts. */
const PREFIX = 'fqg.draft.';

export class LocalDraftRepository implements DraftRepository {
  constructor(private readonly storage: Storage) {}

  async list(): Promise<Draft[]> {
    const drafts: Draft[] = [];
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (!key?.startsWith(PREFIX)) continue;
      const draft = this.read(key);
      if (draft) drafts.push(draft);
    }
    return drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Draft | null> {
    return this.read(PREFIX + id);
  }

  async save(draft: Draft): Promise<void> {
    try {
      this.storage.setItem(PREFIX + draft.id, JSON.stringify(toDraftFile(draft)));
    } catch {
      throw new StorageFullError();
    }
  }

  async remove(id: string): Promise<void> {
    this.storage.removeItem(PREFIX + id);
  }

  private read(key: string): Draft | null {
    const text = this.storage.getItem(key);
    if (!text) return null;
    try {
      const result = readDraft(JSON.parse(text));
      return result.ok ? result.draft : null;
    } catch {
      return null;
    }
  }
}
