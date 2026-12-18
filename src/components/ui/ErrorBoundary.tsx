import { Component, type ReactNode } from 'react';
import { Button } from './controls';

/** Replaces a blank page if something breaks. The open quotation is saved as you type, so a reload brings it back. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto max-w-lg px-6 py-24 text-center">
        <h1 className="text-xl font-semibold">This screen stopped working</h1>
        <p className="mb-5 mt-2 text-muted">Your quotation and drafts are still in this browser. Reload the page to carry on.</p>
        <Button tone="primary" onClick={() => window.location.reload()}>Reload the page</Button>
      </main>
    );
  }
}
