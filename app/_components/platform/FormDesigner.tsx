'use client';
import { useId, useState } from 'react';
import type { FormFieldEdit } from '@/lib/platform/pdf-edit-model';
import type { Settings } from '@/lib/platform/types';
export function FormDesigner({
  value,
  onChange,
}: {
  value: Settings;
  onChange: (value: Settings) => void;
}) {
  const prefix = useId(),
    [type, setType] = useState<FormFieldEdit['type']>('text');
  let fields: FormFieldEdit[] = [];
  try {
    const parsed = JSON.parse(String(value.fields));
    if (Array.isArray(parsed)) fields = parsed;
  } catch {}
  const update = (next: FormFieldEdit[]) => onChange({ ...value, fields: JSON.stringify(next) });
  const edit = (i: number, patch: Partial<FormFieldEdit>) =>
    update(fields.map((f, j) => (i === j ? { ...f, ...patch } : f)));
  return (
    <div className="form-designer">
      <p>
        Place fields using points from the visible page’s top-left corner (72 points = 1 inch).
        Pages must be upright. Review the exported form before sharing.
      </p>
      <div className="workflow-toolbar">
        <label className="field">
          New field type
          <select value={type} onChange={(e) => setType(e.target.value as FormFieldEdit['type'])}>
            <option value="text">Text</option>
            <option value="checkbox">Checkbox</option>
            <option value="dropdown">Dropdown</option>
          </select>
        </label>
        <button
          className="secondary"
          disabled={fields.length >= 50}
          onClick={() => {
            let n = fields.length + 1;
            while (fields.some((f) => f.name === `Field${n}`)) n++;
            update([
              ...fields,
              {
                name: `Field${n}`,
                type,
                page: 1,
                left: 36,
                top: 80 + fields.length * 40,
                width: type === 'checkbox' ? 20 : 200,
                height: type === 'checkbox' ? 20 : 28,
                value: type === 'checkbox' ? 'false' : '',
                options: 'Choice 1\nChoice 2',
                required: false,
              },
            ]);
          }}
        >
          Add form field
        </button>
      </div>
      {fields.map((f, i) => (
        <fieldset className="form-field-card" key={i}>
          <legend>
            Field {i + 1} · {f.type}
          </legend>
          <div className="schema-fields">
            <label className="field">
              Field name
              <input
                aria-label={`Field ${i + 1} name`}
                maxLength={100}
                value={f.name}
                onChange={(e) => edit(i, { name: e.target.value })}
              />
            </label>
            {(['page', 'left', 'top', 'width', 'height'] as const).map((key) => (
              <label className="field" key={key} htmlFor={`${prefix}-${i}-${key}`}>
                {key === 'page' ? 'Page' : `${key[0].toUpperCase() + key.slice(1)} (points)`}
                <input
                  id={`${prefix}-${i}-${key}`}
                  aria-label={`Field ${i + 1} ${key}`}
                  type="number"
                  min={key === 'page' ? 1 : key === 'width' || key === 'height' ? 8 : 0}
                  step={key === 'page' ? 1 : 0.5}
                  value={f[key]}
                  onChange={(e) => edit(i, { [key]: e.target.valueAsNumber })}
                />
              </label>
            ))}
            {f.type === 'checkbox' ? (
              <label className="field">
                Checked by default
                <input
                  type="checkbox"
                  checked={f.value === 'true'}
                  onChange={(e) => edit(i, { value: String(e.target.checked) })}
                />
              </label>
            ) : (
              <label className="field">
                Default value
                <input
                  aria-label={`Field ${i + 1} default value`}
                  maxLength={2000}
                  value={f.value}
                  onChange={(e) => edit(i, { value: e.target.value })}
                />
              </label>
            )}
            {f.type === 'dropdown' && (
              <label className="field">
                Choices (one per line)
                <textarea
                  aria-label={`Field ${i + 1} choices`}
                  maxLength={5000}
                  value={f.options}
                  onChange={(e) => edit(i, { options: e.target.value })}
                />
              </label>
            )}
            <label className="field">
              Required
              <input
                type="checkbox"
                aria-label={`Field ${i + 1} required`}
                checked={f.required}
                onChange={(e) => edit(i, { required: e.target.checked })}
              />
            </label>
          </div>
          <button
            className="text-button"
            aria-label={`Remove field ${i + 1}`}
            onClick={() => update(fields.filter((_, j) => i !== j))}
          >
            Remove field
          </button>
        </fieldset>
      ))}
    </div>
  );
}
