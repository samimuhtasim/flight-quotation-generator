import { useState } from 'react';
import { DraftActionsProvider, useDraftActions } from './components/drafts/DraftActions';
import { DraftManager } from './components/drafts/DraftManager';
import { Header } from './components/Header';
import { HelpGuide } from './components/HelpGuide';
import { ScanFlow } from './components/ocr/ScanFlow';
import { useScan } from './components/ocr/useScan';
import { QuotationWorkspace } from './components/QuotationWorkspace';
import { Settings } from './components/Settings';
import { AskProvider } from './components/ui/Dialog';
import { Toasts } from './components/ui/Toasts';
import { AppProvider } from './state/AppState';

function Shell() {
  const [view, setView] = useState<'form' | 'scan'>('form');
  const [panel, setPanel] = useState<'drafts' | 'settings' | 'help' | null>(null);
  const scan = useScan();
  const { startNew } = useDraftActions();
  const showForm = () => {
    if (scan.progress) return;
    setView('form');
    window.scrollTo(0, 0);
  };
  return (
    <>
      <Header
        onHome={showForm}
        onNew={async () => { if (await startNew()) showForm(); }}
        onDrafts={() => setPanel('drafts')}
        onSettings={() => setPanel('settings')}
        onHelp={() => setPanel('help')}
      />
      <main>
        {view === 'form'
          ? <QuotationWorkspace onScan={() => { setView('scan'); window.scrollTo(0, 0); }} onHelp={() => setPanel('help')} />
          : <ScanFlow scan={scan} onClose={showForm} />}
      </main>
      {panel === 'drafts' && <DraftManager onClose={() => setPanel(null)} onOpened={showForm} />}
      {panel === 'settings' && <Settings onClose={() => setPanel(null)} />}
      {panel === 'help' && <HelpGuide onClose={() => setPanel(null)} />}
    </>
  );
}

export function App() {
  return (
    <AppProvider>
      <AskProvider>
        <DraftActionsProvider>
          <Shell />
        </DraftActionsProvider>
      </AskProvider>
      <Toasts />
    </AppProvider>
  );
}
