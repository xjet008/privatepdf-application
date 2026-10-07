'use client';
import { useId, useState } from 'react';
import type { OptionDefinition, Settings } from '@/lib/platform/types';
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
  return (
    <div className="schema-fields">
      {schema
        .filter((o) => advanced || !o.advanced)
        .map((o) => {
          const id = `${prefix}-${o.key}`,
            hint = `${id}-hint`;
          return (
            <div className="field" key={o.key}>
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
              ) : o.type === 'checkbox' ? (
                <input
                  id={id}
                  type="checkbox"
                  checked={!!(value[o.key] ?? o.default)}
                  onChange={(e) => onChange({ ...value, [o.key]: e.target.checked })}
                />
              ) : o.type === 'textarea' ? (
                <textarea
                  id={id}
                  value={String(value[o.key] ?? o.default)}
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
        <button type="button" className="text-button" onClick={() => setAdvanced(!advanced)}>
          {advanced ? 'Basic' : 'Advanced'} options
        </button>
      )}
    </div>
  );
}
