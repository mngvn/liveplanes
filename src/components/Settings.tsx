import { useEffect, useRef, useState } from 'react';
import type { ThemeChoice } from '../lib/theme.ts';
import type { UnitSystem } from '../lib/units.ts';
import type { BasemapId } from './basemaps.ts';

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div className="choice__options">
        {options.map(([option, text]) => (
          <label key={option}>
            <input type="radio" name={label} checked={value === option} onChange={() => onChange(option)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Units, theme and map, behind one button. */
export function Settings({
  units,
  onUnits,
  theme,
  onTheme,
  basemap,
  onBasemap,
  labels,
  onLabels,
}: {
  units: UnitSystem;
  onUnits: (units: UnitSystem) => void;
  theme: ThemeChoice;
  onTheme: (theme: ThemeChoice) => void;
  basemap: BasemapId;
  onBasemap: (basemap: BasemapId) => void;
  labels: boolean;
  onLabels: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      root.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  return (
    <div className="settings" ref={root}>
      <button type="button" className="map-button" aria-expanded={open} aria-label="Settings" title="Settings" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M4 7h10m4 0h2M4 17h2m4 0h10M14 4v6m0 0v0M8 14v6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div className="settings__menu" role="dialog" aria-label="Settings">
          <Choice label="Units" value={units} options={[['aviation', 'ft · kt · nm'], ['us', 'ft · mph · mi'], ['metric', 'm · km/h']]} onChange={onUnits} />
          <Choice label="Theme" value={theme} options={[['dark', 'Dark'], ['light', 'Light'], ['auto', 'By the sun']]} onChange={onTheme} />
          <Choice label="Map" value={basemap} options={[['streets', 'Drawn'], ['satellite', 'Satellite']]} onChange={onBasemap} />
          <label className="check">
            <input type="checkbox" checked={labels} onChange={onLabels} /> Name aircraft on the map
          </label>
        </div>
      )}
    </div>
  );
}
