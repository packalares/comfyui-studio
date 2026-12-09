// Media-type detection + node-output collection.
//
// ComfyUI's history schema is inconsistent about where media lands:
//   - SaveImage   -> nodeOutput.images = [{filename: "foo.png", ...}]
//   - SaveVideo   -> nodeOutput.images = [{filename: "foo.mp4", ...}] with `animated: true`
//   - SaveAudio   -> nodeOutput.audio  = [{filename: "foo.mp3", ...}]
//   - Some older nodes use .videos directly.
//   - WAS Node Suite (reworked fork) "Image Save" -> nodeOutput.was_gallery =
//       [{items: [{name: "img.png", label: "<subfolder>/img.png [output]"}]}]
//     i.e. NO top-level `filename`; the ref is nested under `items[]` and the
//     subfolder/type live inside the `label` string.
//
// We walk every array-valued key and infer mediaType from the file extension.

// MediaType is defined in contracts/generation.contract.ts (the canonical
// source) so UI-side tsc can resolve it without server-internal deps.
// Re-exported here for back-compat — all server-side importers keep working.
export type { MediaType } from '../contracts/generation.contract.js';
import type { MediaType } from '../contracts/generation.contract.js';

const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v']);
const AUDIO_EXTS = new Set(['wav', 'mp3', 'ogg', 'flac', 'm4a', 'opus', 'aac']);

export function detectMediaType(filename: string): MediaType {
  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  return 'image';
}

export interface OutputFile {
  filename: string;
  subfolder?: string;
  type?: string;
}

/** Collect every file-shaped entry from one node's output bag, regardless of which key holds it. */
export function collectNodeOutputFiles(nodeOutput: Record<string, unknown>): OutputFile[] {
  const files: OutputFile[] = [];
  for (const value of Object.values(nodeOutput)) {
    if (!Array.isArray(value)) continue;
    for (const item of value) {
      if (!item || typeof item !== 'object') continue;
      // Standard ComfyUI output: { filename, subfolder?, type? }.
      if (typeof (item as OutputFile).filename === 'string') {
        files.push(item as OutputFile);
        continue;
      }
      // WAS "Image Save" (reworked fork): { items: [{ name, label }] }.
      const galleryItems = (item as { items?: unknown }).items;
      if (Array.isArray(galleryItems)) {
        for (const g of galleryItems) {
          const f = wasGalleryItemToFile(g);
          if (f) files.push(f);
        }
      }
    }
  }
  return files;
}

/**
 * Map one WAS `was_gallery` item to an OutputFile. `name` is the bare filename;
 * `label` ("<subfolder>/<filename> [<type>]", subfolder optional) carries the
 * subfolder and ComfyUI type. Returns null when there is no usable filename.
 */
function wasGalleryItemToFile(item: unknown): OutputFile | null {
  if (!item || typeof item !== 'object') return null;
  const name = (item as { name?: unknown }).name;
  if (typeof name !== 'string' || name.length === 0) return null;
  let subfolder = '';
  let type = 'output';
  const label = (item as { label?: unknown }).label;
  if (typeof label === 'string') {
    const m = label.match(/^(.*?)\s*\[(\w+)\]\s*$/);
    const pathPart = m ? m[1] : label;
    if (m) type = m[2];
    const slash = pathPart.lastIndexOf('/');
    if (slash >= 0) subfolder = pathPart.slice(0, slash);
  }
  return { filename: name, subfolder, type };
}
