import { describe, expect, it } from 'vitest';
import { collectNodeOutputFiles, detectMediaType } from '../../src/lib/mediaType.js';

describe('collectNodeOutputFiles', () => {
  it('collects standard ComfyUI { images: [{filename, subfolder, type}] }', () => {
    const files = collectNodeOutputFiles({
      images: [{ filename: 'ComfyUI_0001.png', subfolder: '', type: 'output' }],
    });
    expect(files).toEqual([{ filename: 'ComfyUI_0001.png', subfolder: '', type: 'output' }]);
  });

  it('parses WAS "Image Save" was_gallery items (nested items + label with subfolder/type)', () => {
    // Shape returned by the reworked WAS Node Suite fork on the pod.
    const files = collectNodeOutputFiles({
      was_gallery: [
        {
          workflow: '',
          history: false,
          total: 1,
          items: [
            { name: 'img_0005.png', caption: '', label: '2026-12-09/img_0005.png [output]', stamp: 1796847890 },
          ],
        },
      ],
    });
    expect(files).toEqual([{ filename: 'img_0005.png', subfolder: '2026-12-09', type: 'output' }]);
    expect(detectMediaType(files[0].filename)).toBe('image');
  });

  it('handles a was_gallery label with no subfolder', () => {
    const files = collectNodeOutputFiles({
      was_gallery: [{ items: [{ name: 'img_0001.png', label: 'img_0001.png [output]' }] }],
    });
    expect(files).toEqual([{ filename: 'img_0001.png', subfolder: '', type: 'output' }]);
  });

  it('falls back to type=output when the label is missing', () => {
    const files = collectNodeOutputFiles({
      was_gallery: [{ items: [{ name: 'img_0002.png' }] }],
    });
    expect(files).toEqual([{ filename: 'img_0002.png', subfolder: '', type: 'output' }]);
  });

  it('ignores gallery items with no usable name', () => {
    const files = collectNodeOutputFiles({
      was_gallery: [{ items: [{ caption: 'no name here' }, { name: '' }] }],
    });
    expect(files).toEqual([]);
  });
});
