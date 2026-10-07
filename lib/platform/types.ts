export type EngineId =
  'pdf' | 'pdf-plus' | 'image' | 'metadata' | 'data' | 'file' | 'office' | 'media' | 'ocr';
export type Value = string | number | boolean;
export type Settings = Record<string, Value>;
export type OptionDefinition = {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'checkbox' | 'textarea';
  default: Value;
  min?: number;
  max?: number;
  step?: number;
  choices?: { value: string; label: string }[];
  hint?: string;
  advanced?: boolean;
  integer?: boolean;
};
export type ToolDefinition = {
  id: string;
  slug: string;
  name: string;
  description: string;
  longDescription: string;
  category: string;
  subcategory: string;
  icon: string;
  keywords: string[];
  aliases: string[];
  inputTypes: string[];
  outputTypes: string[];
  engine: EngineId;
  operation: string;
  optionsSchema: OptionDefinition[];
  batchSupported: boolean;
  offlineSupported: boolean;
  workerSupported: boolean;
  mobileSupported: boolean;
  status: 'Production' | 'Planned';
  estimatedMemory: string;
  maxFileSize: number;
  featured?: boolean;
  pipelineSupported: boolean;
  noInputRequired?: boolean;
  singleFileOnly?: boolean;
};
export type EngineInput = { name: string; bytes: Uint8Array; mime?: string };
export type EngineOutput = { name: string; bytes: Uint8Array; mime: string; summary?: string };
export type Progress = { stage: string; completed?: number; total?: number };
export type EngineContext = { progress: (progress: Progress) => void; signal?: AbortSignal };
export type WorkspaceFile = {
  id: string;
  file: File;
  selected: boolean;
  source: 'local' | 'output' | 'url' | 'clipboard';
  parentIds: string[];
};
export type WorkflowStep = { id: string; toolId: string; settings: Settings };
export type SavedWorkflow = { id: string; name: string; steps: WorkflowStep[] };
export const settingsFor = (tool: ToolDefinition): Settings =>
  Object.fromEntries(tool.optionsSchema.map((o) => [o.key, o.default]));
export function checkCancelled(context: EngineContext) {
  if (context.signal?.aborted) throw new DOMException('Job cancelled.', 'AbortError');
}
export const outputName = (name: string, operation: string, extension: string) =>
  `${
    name
      .replace(/\.[^.]+$/, '')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .slice(0, 150) || 'file'
  }-${operation}.${extension}`;
export const encode = (value: string) => new TextEncoder().encode(value);
