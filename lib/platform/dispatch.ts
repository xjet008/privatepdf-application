import { toolById, matchesType } from './registry';
import { detectType } from '../engines/detection';
import {
  settingsFor,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from './types';
export async function executeEngine(
  id: string,
  inputs: EngineInput[],
  settings: Settings,
  context: EngineContext,
): Promise<EngineOutput[]> {
  const tool = toolById(id);
  if (!tool) throw new Error('Unknown tool.');
  settings = { ...settingsFor(tool), ...settings };
  if (!inputs.length && !tool.noInputRequired) throw new Error('Select compatible files first.');
  if (tool.singleFileOnly && inputs.length !== 1)
    throw new Error('Select exactly one PDF for this tool.');
  if (
    inputs.reduce((sum, f) => sum + f.bytes.length, 0) >
    (['pdf', 'pdf-plus'].includes(tool.engine) ? 100 : 200) * 1048576
  )
    throw new Error(
      'This operation exceeds its combined input memory budget. Select a smaller batch.',
    );
  for (const option of tool.optionsSchema) {
    const value = settings[option.key] ?? option.default;
    if (option.type === 'number' && option.integer && !Number.isInteger(Number(value)))
      throw new Error(`${option.label} must be a whole number.`);
    if (
      option.type === 'number' &&
      (!Number.isFinite(Number(value)) ||
        (option.min !== undefined && Number(value) < option.min) ||
        (option.max !== undefined && Number(value) > option.max))
    )
      throw new Error(
        `${option.label} must be between ${option.min ?? 0} and ${option.max ?? 'the supported limit'}.`,
      );
    if (option.type === 'select' && !option.choices?.some((c) => c.value === String(value)))
      throw new Error(`Choose a supported ${option.label.toLowerCase()}.`);
  }
  for (const f of inputs) {
    if (!f.bytes.length) throw new Error(`${f.name} is empty.`);
    if (f.bytes.length > tool.maxFileSize)
      throw new Error(
        `${f.name} exceeds this tool's ${Math.round(tool.maxFileSize / 1048576)} MB per-file limit.`,
      );
    const mime = detectType(f.bytes, f.name);
    if (!matchesType(mime, tool.inputTypes))
      throw new Error(`${f.name}: detected ${mime} is incompatible with ${tool.name}.`);
    f.mime = mime;
  }
  const operation = tool.operation;
  switch (tool.engine) {
    case 'pdf-plus':
      return (await import('../engines/pdf-plus')).processPdfPlus(
        operation,
        inputs,
        settings,
        context,
      );
    case 'data':
      return (await import('../engines/data')).processData(operation, inputs, settings, context);
    case 'file':
      return (await import('../engines/file')).processFiles(operation, inputs, settings, context);
    case 'metadata':
      return (await import('../engines/metadata')).processMetadata(
        operation,
        inputs,
        settings,
        context,
      );
    case 'image':
      return (await import('../engines/image')).processImages(operation, inputs, settings, context);
    case 'office':
      return (await import('../engines/office')).processOffice(
        operation,
        inputs,
        settings,
        context,
      );
    case 'media':
      return (await import('../engines/media')).processMedia(operation, inputs, settings, context);
    case 'ocr':
      return (await import('../engines/ocr')).processOCR(operation, inputs, settings, context);
    case 'pdf': {
      if (operation === 'reverse' || operation === 'interleave') {
        const { PDFDocument } = await import('pdf-lib');
        const result = await PDFDocument.create();
        const docs = await Promise.all(inputs.map((f) => PDFDocument.load(f.bytes)));
        if (operation === 'reverse') {
          const out = [];
          for (let i = 0; i < docs.length; i++) {
            const target = await PDFDocument.create();
            const pages = await target.copyPages(docs[i], docs[i].getPageIndices().reverse());
            pages.forEach((p) => target.addPage(p));
            out.push({
              name: inputs[i].name.replace(/\.pdf$/i, '') + '-reversed.pdf',
              bytes: await target.save(),
              mime: 'application/pdf',
            });
          }
          return out;
        }
        const max = Math.max(...docs.map((d) => d.getPageCount()));
        for (let i = 0; i < max; i++)
          for (const doc of docs)
            if (i < doc.getPageCount()) {
              const [p] = await result.copyPages(doc, [i]);
              result.addPage(p);
            }
        return [{ name: 'interleaved.pdf', bytes: await result.save(), mime: 'application/pdf' }];
      }
      const { processPdf, defaults } = await import('../pdf-engine');
      const options = { ...defaults, ...settings };
      for (const key of ['angle', 'scale', 'chunk', 'fontSize', 'opacity', 'start', 'padding'])
        if (settings[key] !== undefined)
          (options as unknown as Record<string, unknown>)[key] = Number(settings[key]);
      return processPdf(
        id as import('../catalog').ToolId,
        inputs,
        options as import('../pdf-engine').Options,
        (stage) => context.progress({ stage }),
      );
    }
    default:
      throw new Error('Engine is not enabled.');
  }
}
