import { Copy, Download, FileUp, FolderOpen, Pencil, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { fold } from '../../lib/airportLookup';
import { buildPassengerLine, resolveAirlines } from '../../lib/quotationFormatter';
import { buildRouteHeading } from '../../lib/routeBuilder';
import { useApp } from '../../state/AppState';
import type { Draft } from '../../state/draftSchema';
import { Button, IconButton, Notice, TextInput } from '../ui/controls';
import { Dialog, useAsk } from '../ui/Dialog';
import { NameDialog, useDraftActions } from './DraftActions';

const savedAt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });

function describe(draft: Draft): string {
  const { quotation } = draft;
  const route = buildRouteHeading(quotation);
  return [
    route === draft.name || draft.name.startsWith(route) ? '' : route,
    resolveAirlines(quotation).join(', '),
    buildPassengerLine(quotation.passengers, quotation.cabinClass),
  ].filter(Boolean).join(' | ');
}

export function DraftManager({ onClose, onOpened }: { onClose: () => void; onOpened: () => void }) {
  const { drafts, draftId, duplicateDraft, deleteDraft, renameDraft } = useApp();
  const { open, importFile, exportDraft } = useDraftActions();
  const ask = useAsk();
  const [query, setQuery] = useState('');
  const [renaming, setRenaming] = useState<Draft | null>(null);

  const shown = drafts.filter((draft) => fold(`${draft.name} ${describe(draft)}`).includes(fold(query)));

  const opened = () => {
    onClose();
    onOpened();
  };

  const remove = async (draft: Draft) => {
    const answer = await ask({
      title: 'Delete this draft?',
      message: `"${draft.name}" will be deleted from this browser. This cannot be undone.`,
      choices: [{ label: 'Delete draft', value: 'delete', tone: 'danger' }],
    });
    if (answer) await deleteDraft(draft);
  };

  return (
    <Dialog
      title="Saved drafts"
      onClose={onClose}
      footer={<Button icon={FileUp} onClick={async () => { if (await importFile()) opened(); }}>Import Draft</Button>}
    >
      <Notice tone="info">
        Drafts are saved in this browser on this computer only. Colleagues using the same link do not see them.
        To hand one over, export it and send the file.
      </Notice>

      {drafts.length > 5 && (
        <div className="relative mt-4">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-3 size-4 text-muted" />
          <TextInput aria-label="Search drafts" placeholder="Search by name, route or airline" className="pl-9" value={query} onValue={setQuery} />
        </div>
      )}

      {drafts.length === 0 && (
        <p className="py-10 text-center text-muted">No drafts yet. Save a quotation and it appears here.</p>
      )}
      {drafts.length > 0 && shown.length === 0 && <p className="py-8 text-center text-muted">No draft matches "{query}".</p>}

      <ul className="mt-2 divide-y divide-line">
        {shown.map((draft) => (
          <li key={draft.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="truncate font-semibold">
                {draft.name}
                {draft.id === draftId && <span className="ml-2 rounded-md bg-brand-100 px-1.5 py-0.5 text-xs font-medium text-brand-800">Open now</span>}
              </p>
              {describe(draft) && <p className="truncate text-sm">{describe(draft)}</p>}
              <p className="text-[13px] text-muted">Saved {savedAt.format(new Date(draft.updatedAt))}</p>
            </div>
            <div className="flex items-center gap-0.5">
              <Button size="sm" icon={FolderOpen} className="mr-1" onClick={async () => { if (await open(draft)) opened(); }}>Open</Button>
              <IconButton icon={Pencil} label={`Rename ${draft.name}`} onClick={() => setRenaming(draft)} />
              <IconButton icon={Copy} label={`Duplicate ${draft.name}`} onClick={() => void duplicateDraft(draft)} />
              <IconButton icon={Download} label={`Export ${draft.name}`} onClick={() => exportDraft(draft)} />
              <IconButton danger icon={Trash2} label={`Delete ${draft.name}`} onClick={() => void remove(draft)} />
            </div>
          </li>
        ))}
      </ul>

      {renaming && (
        <NameDialog
          title="Rename draft"
          initial={renaming.name}
          onClose={() => setRenaming(null)}
          onSave={(name) => {
            void renameDraft(renaming, name);
            setRenaming(null);
          }}
        />
      )}
    </Dialog>
  );
}
