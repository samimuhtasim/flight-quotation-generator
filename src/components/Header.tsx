import { CircleHelp, FilePlus2, FolderOpen, Moon, PlaneTakeoff, Settings as SettingsIcon, Sun, type LucideIcon } from 'lucide-react';
import { useTheme } from '../lib/theme';
import { useApp } from '../state/AppState';

function NavButton({ icon: Icon, label, badge, iconOnly, onClick }: {
  icon: LucideIcon; label: string; badge?: number; iconOnly?: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={badge ? `${label}, ${badge}` : label}
      title={label}
      className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-ink transition-colors hover:bg-brand-50 hover:text-brand-700 sm:px-3"
      onClick={onClick}
    >
      <Icon aria-hidden className="size-4" />
      {!iconOnly && <span className="hidden md:inline">{label}</span>}
      {Boolean(badge) && <span className="rounded-md bg-brand-100 px-1.5 text-xs font-semibold leading-5 text-brand-800">{badge}</span>}
    </button>
  );
}

export function Header({ onHome, onNew, onDrafts, onSettings, onHelp }: {
  onHome: () => void; onNew: () => void; onDrafts: () => void; onSettings: () => void; onHelp: () => void;
}) {
  const { drafts } = useApp();
  const [theme, toggleTheme] = useTheme();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface">
      <div className="mx-auto flex h-14 max-w-[88rem] items-center justify-between gap-3 px-4 sm:px-6">
        <button type="button" className="flex min-w-0 items-center gap-2.5 rounded-lg" onClick={onHome}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white"><PlaneTakeoff aria-hidden className="size-[18px]" /></span>
          <span className="text-left text-[15px] font-semibold leading-tight sm:text-base">
            Flight Quotation<span className="hidden sm:inline"> Generator</span>
          </span>
        </button>
        <nav aria-label="Main" className="flex shrink-0 items-center gap-0.5">
          <NavButton icon={FilePlus2} label="New Quotation" onClick={onNew} />
          <NavButton icon={FolderOpen} label="Saved Drafts" badge={drafts.length} onClick={onDrafts} />
          <NavButton icon={SettingsIcon} label="Settings" onClick={onSettings} />
          <NavButton icon={CircleHelp} label="Help" onClick={onHelp} />
          <NavButton icon={theme === 'dark' ? Sun : Moon} label={theme === 'dark' ? 'Light Mode' : 'Dark Mode'} iconOnly onClick={toggleTheme} />
        </nav>
      </div>
    </header>
  );
}
