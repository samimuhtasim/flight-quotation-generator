import { useApp } from '../../state/AppState';
import type { BoldStyle } from '../../types/quotation';
import { Segmented } from '../ui/controls';

const OPTIONS: { value: BoldStyle; label: string }[] = [
  { value: 'markdown', label: 'Markdown' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'none', label: 'No bold' },
];

export function BoldStyleControl() {
  const { settings, changeSettings } = useApp();
  return <Segmented label="Bold text style" value={settings.boldStyle} options={OPTIONS} onChange={(boldStyle) => changeSettings({ boldStyle })} />;
}
