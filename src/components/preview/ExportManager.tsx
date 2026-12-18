import { Copy, Download, Eraser, FileDown, FilePlus2, FileText, FileUp, Save } from 'lucide-react';
import { copyText, downloadText, fileName } from '../../lib/browser';
import { useApp } from '../../state/AppState';
import { useDraftActions } from '../drafts/DraftActions';
import { Button } from '../ui/controls';

/** Copies the finished text, and says so when something still needs fixing. */
export function useCopyQuotation() {
  const { output, issues, notify, rememberNames } = useApp();
  return async () => {
    if (!(await copyText(output))) {
      notify('error', 'Copying did not work here. Select the text in the preview and copy it by hand.');
      return;
    }
    rememberNames();
    const errors = issues.filter((issue) => issue.severity === 'error').length;
    if (errors > 0) notify('info', `Quotation copied, but ${errors} ${errors === 1 ? 'problem needs' : 'problems need'} fixing before you send it.`);
    else notify('success', 'Quotation copied.');
  };
}

export function ExportManager() {
  const { output, isEmpty, isDirty, draftId, draftName, suggestedName, currentDraft, clearForm, notify, rememberNames } = useApp();
  const { save, saveAsNew, startNew, importFile, exportDraft } = useDraftActions();
  const copy = useCopyQuotation();
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Button tone="primary" icon={Copy} disabled={isEmpty} onClick={() => void copy()}>Copy Quotation</Button>
        <Button icon={Save} disabled={isEmpty || (draftId !== null && !isDirty)} onClick={save}>
          {draftId !== null && !isDirty ? 'Saved' : 'Save Draft'}
        </Button>
      </div>
      <div className="flex flex-wrap gap-x-1 gap-y-0.5">
        <Button
          size="sm"
          tone="quiet"
          icon={FileText}
          disabled={isEmpty}
          onClick={() => {
            // Windows line endings, so the file also reads well in older Notepad versions.
            downloadText(output.replace(/\n/g, '\r\n'), fileName(draftName || suggestedName, 'txt'), 'text/plain');
            rememberNames();
            notify('success', 'Text file downloaded.');
          }}
        >
          Download as Text File
        </Button>
        <Button size="sm" tone="quiet" icon={Download} disabled={isEmpty} onClick={() => exportDraft(currentDraft())}>Save to File</Button>
        <Button size="sm" tone="quiet" icon={FileUp} onClick={() => void importFile()}>Open File</Button>
        {draftId !== null && <Button size="sm" tone="quiet" icon={FileDown} onClick={saveAsNew}>Save as New</Button>}
        <Button size="sm" tone="quiet" icon={FilePlus2} onClick={() => void startNew()}>New Quotation</Button>
        <Button size="sm" tone="quiet" icon={Eraser} disabled={isEmpty} onClick={clearForm}>Clear Form</Button>
      </div>
    </div>
  );
}
