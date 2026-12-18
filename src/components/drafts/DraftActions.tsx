/**
 * Every way a quotation can be saved, replaced or brought in from a file.
 * Anything that replaces the open quotation goes through `guard` first.
 */
import { createContext, useContext, useState, type ReactNode } from 'react';
import { createSampleQuotation } from '../../data/sampleQuotation';
import { downloadText, fileName, pickFiles } from '../../lib/browser';
import { useApp } from '../../state/AppState';
import { draftToText, readDraftText, type Draft } from '../../state/draftSchema';
import { Button, Field, TextInput } from '../ui/controls';
import { Dialog, useAsk } from '../ui/Dialog';

interface DraftActions {
  /** Asks for a name the first time, then saves straight away. */
  save: () => void;
  saveAsNew: () => void;
  open: (draft: Draft) => Promise<boolean>;
  startNew: () => Promise<boolean>;
  importFile: () => Promise<boolean>;
  exportDraft: (draft: Draft) => void;
  loadSample: () => Promise<boolean>;
}

const Context = createContext<DraftActions | null>(null);

export function useDraftActions(): DraftActions {
  const actions = useContext(Context);
  if (!actions) throw new Error('useDraftActions must be used inside DraftActionsProvider');
  return actions;
}

export function DraftActionsProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const ask = useAsk();
  const [naming, setNaming] = useState<{ asCopy: boolean } | null>(null);
  const [problems, setProblems] = useState<string[] | null>(null);

  const store = async (options: { name?: string; asCopy?: boolean } = {}): Promise<boolean> => {
    const result = await app.saveDraft(options);
    if (result !== 'changed-elsewhere') return result === 'saved';
    const choice = await ask({
      title: 'This draft changed in another tab',
      message: `"${app.draftName}" was saved somewhere else after you opened it here. Keep both, or replace that version with this one?`,
      choices: [
        { label: 'Replace it', value: 'overwrite', tone: 'danger' },
        { label: 'Keep both', value: 'copy' },
      ],
    });
    if (choice === 'overwrite') return (await app.saveDraft({ ...options, overwrite: true })) === 'saved';
    if (choice === 'copy') return (await app.saveDraft({ name: `${app.draftName} (copy)`, asCopy: true })) === 'saved';
    return false;
  };

  /** True when it is safe to replace what is on screen. */
  const guard = async (): Promise<boolean> => {
    if (!app.isDirty) return true;
    const choice = await ask({
      title: 'Save this quotation first?',
      message: 'The open quotation has changes that are not saved.',
      choices: [
        { label: 'Continue without saving', value: 'discard', tone: 'secondary' },
        { label: 'Save and continue', value: 'save' },
      ],
    });
    if (choice === 'save') return store();
    return choice === 'discard';
  };

  const actions: DraftActions = {
    save: () => {
      if (app.draftId) void store();
      else setNaming({ asCopy: false });
    },
    saveAsNew: () => setNaming({ asCopy: true }),
    open: async (draft) => {
      if (!(await guard())) return false;
      app.openDraft(draft, true);
      app.notify('info', `Opened "${draft.name}".`);
      return true;
    },
    startNew: async () => {
      if (!(await guard())) return false;
      app.newQuotation();
      return true;
    },
    importFile: async () => {
      const [file] = await pickFiles('.json,application/json');
      if (!file) return false;
      const result = readDraftText(await file.text());
      if (!result.ok) {
        setProblems(result.problems);
        return false;
      }
      if (!(await guard())) return false;
      app.openDraft(result.draft, false);
      app.notify('success', `Opened "${result.draft.name}". Save it as a draft to keep it here.`);
      return true;
    },
    exportDraft: (draft) => {
      downloadText(draftToText(draft), fileName(draft.name, 'json'), 'application/json');
      app.notify('success', 'File saved to your downloads. A colleague can open it with Open File.');
    },
    loadSample: async () => {
      if (!(await guard())) return false;
      const now = new Date().toISOString();
      app.openDraft({
        id: '', name: '', createdAt: now, updatedAt: now, quotation: createSampleQuotation(new Date()), ocr: null, corrections: [],
      }, false);
      app.notify('info', 'Example quotation loaded.');
      return true;
    },
  };

  return (
    <Context.Provider value={actions}>
      {children}
      {naming && (
        <NameDialog
          title={naming.asCopy ? 'Save as a new draft' : 'Save draft'}
          initial={naming.asCopy && app.draftName ? `${app.draftName} (copy)` : app.draftName || app.suggestedName}
          onClose={() => setNaming(null)}
          onSave={(name) => {
            setNaming(null);
            void store({ name, asCopy: naming.asCopy });
          }}
        />
      )}
      {problems && (
        <Dialog size="sm" title="This file cannot be opened" onClose={() => setProblems(null)} footer={<Button tone="primary" onClick={() => setProblems(null)}>Close</Button>}>
          <ul className="list-disc space-y-1 pl-5">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
          <p className="mt-3 text-sm text-muted">Your open quotation was not changed.</p>
        </Dialog>
      )}
    </Context.Provider>
  );
}

export function NameDialog({ title, initial, onClose, onSave }: {
  title: string; initial: string; onClose: () => void; onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <Dialog
      size="sm"
      title={title}
      onClose={onClose}
      footer={(
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="primary" type="submit" form="name-form" disabled={!name.trim()}>Save</Button>
        </>
      )}
    >
      <form
        id="name-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) onSave(name.trim());
        }}
      >
        <Field label="Draft name">
          {({ id }) => <TextInput id={id} autoFocus onFocus={(event) => event.target.select()} value={name} onValue={setName} />}
        </Field>
      </form>
    </Dialog>
  );
}
