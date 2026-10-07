import { toolById } from './registry';
import { settingsFor, type Settings, type WorkflowStep } from './types';
export const workflowPresets: {
  id: string;
  name: string;
  description: string;
  steps: { toolId: string; settings: Settings }[];
}[] = [
  {
    id: 'share-pdf',
    name: 'Prepare PDF for sharing',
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
    description: 'Impose paired pages with blank padding. Check your printer’s duplex settings.',
    steps: [{ toolId: 'pdf-booklet', settings: {} }],
  },
  {
    id: 'csv-report',
    name: 'Clean CSV and make a report',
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
