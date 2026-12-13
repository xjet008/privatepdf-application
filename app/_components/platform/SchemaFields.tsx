'use client';
import { useId, useState } from 'react';
import type { OptionDefinition, Settings } from '@/lib/platform/types';

const COLOR_PRESETS = [
  { label: 'Forest', value: '#214f40' },
  { label: 'Deep Ink', value: '#1f3a33' },
  { label: 'Crimson', value: '#9e2a2b' },
  { label: 'Navy', value: '#1d3557' },
  { label: 'Brass', value: '#80643c' },
  { label: 'Slate', value: '#4a5568' },
  { label: 'Highlight', value: '#ffdc4a' },
];

const ANGLE_PRESETS = [-45, -12, 0, 30, 45, 90];

function isColorField(o: OptionDefinition): boolean {
  if (o.type !== 'text') return false;
  if (/color/i.test(o.key)) return true;
  return typeof o.default === 'string' && /^#[0-9a-f]{3,6}$/i.test(o.default);
}

function isSliderField(o: OptionDefinition): boolean {
  if (o.type !== 'number') return false;
  return (
    ['opacity', 'logoOpacity', 'angle', 'quality', 'logoSize', 'logoOffsetX', 'logoOffsetY'].includes(
      o.key,
    ) ||
    (o.max !== undefined && o.max <= 1 && o.min !== undefined && o.min >= 0)
  );
}

function formatSliderValue(o: OptionDefinition, num: number): string {
  if (o.key === 'opacity' || o.key === 'logoOpacity' || (o.max !== undefined && o.max <= 1)) {
    return `${Math.round(num * 100)}%`;
  }
  if (o.key === 'angle') return `${Math.round(num)}°`;
  if (o.key === 'quality') return `${Math.round(num)}%`;
  if (o.key === 'logoSize' || o.key === 'logoOffsetX' || o.key === 'logoOffsetY') {
    return `${Math.round(num)} pt`;
  }
  return String(num);
}

export function SchemaFields({
  schema,
  value,
  onChange,
}: {
  schema: OptionDefinition[];
  value: Settings;
  onChange: (value: Settings) => void;
}) {
  const prefix = useId();
  const [advanced, setAdvanced] = useState(false);

  const visibleSchema = schema.filter(
    (o) => o.key !== 'logoDataUrl' && (advanced || !o.advanced),
  );

  return (
    <div className="schema-fields">
      {visibleSchema.map((o) => {
        const id = `${prefix}-${o.key}`,
          hint = `${id}-hint`;
        if (o.type === 'checkbox') {
          return (
            <div className="field field-checkbox-wrap" key={o.key}>
              <label className="field-checkbox" htmlFor={id}>
                <input
                  id={id}
                  type="checkbox"
                  checked={!!(value[o.key] ?? o.default)}
                  aria-describedby={o.hint ? hint : undefined}
                  onChange={(e) => onChange({ ...value, [o.key]: e.target.checked })}
                />
                <span>{o.label}</span>
              </label>
              {o.hint && <small id={hint}>{o.hint}</small>}
            </div>
          );
        }

        if (isColorField(o)) {
          const currentHex = String(value[o.key] ?? o.default ?? '#214f40');
          return (
            <div className="field" key={o.key}>
              <label htmlFor={id}>{o.label}</label>
              <div className="wm-color-row">
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`wm-swatch${currentHex.toLowerCase() === c.value ? ' active' : ''}`}
                    style={{ backgroundColor: c.value }}
                    title={`${c.label} (${c.value})`}
                    aria-label={`${c.label} ${c.value}`}
                    onClick={() => onChange({ ...value, [o.key]: c.value })}
                  />
                ))}
                <input
                  id={id}
                  type="color"
                  className="wm-color-picker"
                  value={/^#[0-9a-f]{6}$/i.test(currentHex) ? currentHex : '#214f40'}
                  onChange={(e) => onChange({ ...value, [o.key]: e.target.value })}
                  aria-label={`${o.label} custom color`}
                />
                <span className="schema-color-hex">{currentHex.toUpperCase()}</span>
              </div>
              {o.hint && <small id={hint}>{o.hint}</small>}
            </div>
          );
        }

        if (isSliderField(o)) {
          const raw = Number(value[o.key] ?? o.default ?? 0);
          const num = Number.isFinite(raw) ? raw : Number(o.default ?? 0);
          const min = o.min ?? 0;
          const max = o.max ?? 100;
          const step = o.step ?? (max <= 1 ? 0.05 : 1);
          return (
            <div className="field" key={o.key}>
              <div className="schema-slider-head">
                <label htmlFor={id}>{o.label}</label>
                <span className="schema-slider-val tabular-nums">{formatSliderValue(o, num)}</span>
              </div>
              <input
                id={id}
                type="range"
                min={min}
                max={max}
                step={step}
                value={num}
                aria-describedby={o.hint ? hint : undefined}
                onChange={(e) => onChange({ ...value, [o.key]: e.target.valueAsNumber })}
              />
              {o.key === 'angle' && (
                <div className="wm-chip-row">
                  {ANGLE_PRESETS.map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      className={`wm-chip${Math.round(num) === deg ? ' active' : ''}`}
                      onClick={() => onChange({ ...value, [o.key]: deg })}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              )}
              {o.hint && <small id={hint}>{o.hint}</small>}
            </div>
          );
        }

        return (
          <div className={o.type === 'textarea' ? 'field field-full' : 'field'} key={o.key}>
            <label htmlFor={id}>{o.label}</label>
            {o.type === 'select' ? (
              <select
                id={id}
                value={String(value[o.key] ?? o.default)}
                aria-describedby={o.hint ? hint : undefined}
                onChange={(e) => onChange({ ...value, [o.key]: e.target.value })}
              >
                {o.choices?.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            ) : o.type === 'textarea' ? (
              <textarea
                id={id}
                value={String(value[o.key] ?? o.default)}
                aria-describedby={o.hint ? hint : undefined}
                onChange={(e) => onChange({ ...value, [o.key]: e.target.value })}
              />
            ) : (
              <input
                id={id}
                type={o.type === 'number' ? 'number' : 'text'}
                value={String(value[o.key] ?? o.default)}
                min={o.min}
                max={o.max}
                step={o.step}
                aria-describedby={o.hint ? hint : undefined}
                onChange={(e) =>
                  onChange({
                    ...value,
                    [o.key]: o.type === 'number' ? e.target.valueAsNumber : e.target.value,
                  })
                }
              />
            )}{' '}
            {o.hint && <small id={hint}>{o.hint}</small>}
          </div>
        );
      })}
      {schema.some((o) => o.advanced) && (
        <button
          type="button"
          className="text-button field-full"
          onClick={() => setAdvanced(!advanced)}
        >
          {advanced ? 'Hide advanced options' : 'Advanced options'}
        </button>
      )}
    </div>
  );
}
