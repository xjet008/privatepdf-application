export type PageEdit = { page: number; rotation: number };
export type FormFieldEdit = {
  name: string;
  type: 'text' | 'checkbox' | 'dropdown';
  page: number;
  left: number;
  top: number;
  width: number;
  height: number;
  value: string;
  options: string;
  required: boolean;
};
export function readPageEdits(value: string, count: number): PageEdit[] {
  const items: unknown = JSON.parse(value || '[]');
  if (!Array.isArray(items) || !items.length || items.length > 1000)
    throw new Error('Keep between 1 and 1,000 pages in the organizer.');
  return items.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid page layout.');
    const { page, rotation } = item as PageEdit;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > count ||
      ![0, 90, 180, 270].includes(rotation)
    )
      throw new Error('The page layout contains an invalid page or rotation.');
    return { page, rotation };
  });
}
export function readFormFields(value: string): FormFieldEdit[] {
  const items: unknown = JSON.parse(value || '[]');
  if (!Array.isArray(items) || !items.length || items.length > 50)
    throw new Error('Add between 1 and 50 form fields.');
  const names = new Set<string>();
  return items.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid form field.');
    const f = item as FormFieldEdit;
    if (
      typeof f.name !== 'string' ||
      !f.name.trim() ||
      f.name.length > 100 ||
      names.has(f.name.trim())
    )
      throw new Error('Give every field a unique name, up to 100 characters.');
    names.add(f.name.trim());
    if (
      !['text', 'checkbox', 'dropdown'].includes(f.type) ||
      !Number.isInteger(f.page) ||
      f.page < 1
    )
      throw new Error('Choose a supported field type and page.');
    for (const key of ['left', 'top', 'width', 'height'] as const)
      if (!Number.isFinite(f[key]) || f[key] < 0 || f[key] > 14400)
        throw new Error('Field positions must be finite values within the page.');
    if (
      f.width < 8 ||
      f.height < 8 ||
      typeof f.value !== 'string' ||
      typeof f.options !== 'string' ||
      f.value.length > 2000 ||
      f.options.length > 5000 ||
      typeof f.required !== 'boolean'
    )
      throw new Error('Field sizes or values exceed the supported limits.');
    return { ...f, name: f.name.trim() };
  });
}
