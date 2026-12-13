import { toolById } from './registry';
import { settingsFor, type Settings, type WorkflowStep } from './types';

export type WorkflowPreset = {
  id: string;
  name: string;
  category: 'Business' | 'Documents' | 'Data' | 'Media';
  description: string;
  steps: { toolId: string; settings: Settings }[];
};

export const workflowPresets: WorkflowPreset[] = [
  {
    id: 'client-delivery',
    name: 'Client delivery packet',
    category: 'Business',
    description:
      'Add repeating footers, apply a Final stamp, clear document metadata, and package into a ZIP.',
    steps: [
      {
        toolId: 'pdf-header-footer',
        settings: { footerCenter: 'Confidential · Page {page} of {pages}' },
      },
      { toolId: 'pdf-stamp', settings: { label: 'FINAL' } },
      { toolId: 'metadata', settings: { clearMetadata: true } },
      { toolId: 'zip-create', settings: {} },
    ],
  },
  {
    id: 'legal-discovery',
    name: 'Audit & discovery bundle',
    category: 'Business',
    description: 'Apply continuous Bates numbering and generate a SHA-256 document report.',
    steps: [
      { toolId: 'bates', settings: { prefix: 'EXH-', start: 1, padding: 6 } },
      { toolId: 'info', settings: {} },
    ],
  },
  {
    id: 'signed-archive',
    name: 'Signed form archival',
    category: 'Business',
    description:
      'Flatten completed AcroForm fields, strip Info/XMP metadata, and rename with date tokens.',
    steps: [
      { toolId: 'flatten', settings: {} },
      { toolId: 'metadata', settings: { clearMetadata: true } },
      { toolId: 'rename', settings: { pattern: '{date}_{name}' } },
    ],
  },
  {
    id: 'finance-summary',
    name: 'Clean & publish CSV report',
    category: 'Data',
    description: 'Trim cells, deduplicate records, and export a paginated executive PDF table.',
    steps: [
      { toolId: 'csv-clean', settings: {} },
      { toolId: 'csv-deduplicate', settings: {} },
      { toolId: 'csv-pdf', settings: {} },
    ],
  },
  {
    id: 'share-pdf',
    name: 'Prepare PDF for sharing',
    category: 'Documents',
    description: 'Add page footers, clear document metadata, and package the result.',
    steps: [
      { toolId: 'pdf-header-footer', settings: {} },
      { toolId: 'metadata', settings: { clearMetadata: true } },
      { toolId: 'zip-create', settings: {} },
    ],
  },
  {
    id: 'booklet',
    name: 'Print a folded booklet',
    category: 'Documents',
    description: 'Impose paired pages with blank padding. Check your printer’s duplex settings.',
    steps: [{ toolId: 'pdf-booklet', settings: {} }],
  },
  {
    id: 'csv-report',
    name: 'Clean CSV and make a report',
    category: 'Data',
    description: 'Trim cells, remove duplicate rows, then create a paginated PDF table.',
    steps: [
      { toolId: 'csv-clean', settings: {} },
      { toolId: 'csv-deduplicate', settings: {} },
      { toolId: 'csv-pdf', settings: {} },
    ],
  },
  {
    id: 'small-photos',
    name: 'Prepare photos for sharing',
    category: 'Media',
    description: 'Fit photos inside 1600 × 1600 pixels and strip metadata.',
    steps: [
      {
        toolId: 'image-resize',
        settings: { width: 1600, height: 1600, mode: 'contain', noUpscale: true, format: 'jpeg' },
      },
      { toolId: 'metadata-clean', settings: {} },
    ],
  },
];

export function presetSteps(id: string): WorkflowStep[] {
  const preset = workflowPresets.find((p) => p.id === id);
  if (!preset) throw new Error('Unknown workflow preset.');
  return preset.steps.map((s) => {
    const tool = toolById(s.toolId);
    if (!tool?.pipelineSupported) throw new Error('This preset includes an unavailable operation.');
    return {
      id: crypto.randomUUID(),
      toolId: tool.id,
      settings: { ...settingsFor(tool), ...s.settings },
    };
  });
}
