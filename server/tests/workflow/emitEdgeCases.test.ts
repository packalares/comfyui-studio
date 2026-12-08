// Edge-case emission tests — ported behaviours from SethRobinson's
// workflow_converter.py that close small gaps in our pipeline:
//   - Inline COMBO case normalisation ("True" -> "true")
//   - Dict-form widgets_values (rgthree Power LoRA Loader style)
//   - V3 sub-input schema-default backfill when widgets_values is short

import { describe, expect, it, beforeAll } from 'vitest';
import { workflowToApiPrompt } from '../../src/services/workflow/index.js';
import {
  resetObjectInfoCache,
  seedObjectInfoCache,
} from '../../src/services/workflow/objectInfo.js';

describe('emitter edge cases', () => {
  beforeAll(() => {
    resetObjectInfoCache();
  });

  it('case-normalises inline COMBO values against the allowed options', async () => {
    seedObjectInfoCache({
      MyComboNode: {
        input: {
          required: {
            mode: [['low', 'medium', 'high']],
          },
        },
      },
    });
    const wf = {
      nodes: [
        {
          id: 1,
          type: 'MyComboNode',
          widgets_values: ['HIGH'], // wrong case
          inputs: [],
        },
      ],
      links: [],
    };
    const out = await workflowToApiPrompt(wf, {});
    expect((out as Record<string, { inputs: { mode: string } }>)['1'].inputs.mode)
      .toBe('high');
  });

  it('leaves inline COMBO values unchanged when they match an allowed option exactly', async () => {
    seedObjectInfoCache({
      MyComboNode: {
        input: { required: { mode: [['low', 'medium', 'high']] } },
      },
    });
    const wf = {
      nodes: [{ id: 1, type: 'MyComboNode', widgets_values: ['medium'], inputs: [] }],
      links: [],
    };
    const out = await workflowToApiPrompt(wf, {});
    expect((out as Record<string, { inputs: { mode: string } }>)['1'].inputs.mode)
      .toBe('medium');
  });

  it('leaves unknown-case-but-no-match COMBO values as-is (ComfyUI will reject downstream)', async () => {
    seedObjectInfoCache({
      MyComboNode: {
        input: { required: { mode: [['low', 'medium', 'high']] } },
      },
    });
    const wf = {
      nodes: [{ id: 1, type: 'MyComboNode', widgets_values: ['extreme'], inputs: [] }],
      links: [],
    };
    const out = await workflowToApiPrompt(wf, {});
    expect((out as Record<string, { inputs: { mode: string } }>)['1'].inputs.mode)
      .toBe('extreme');
  });

  it('handles dict-form widgets_values (custom-node style)', async () => {
    // rgthree/Power-LoRA-Loader and a few other custom packs serialise
    // widgets_values as an object keyed by widget name. Our emitter looks
    // the value up by name in this case, identical to the list-form path.
    seedObjectInfoCache({
      DictWidgetsNode: {
        input: {
          required: {
            name: ['STRING', { default: '' }],
            strength: ['FLOAT', { default: 1 }],
          },
        },
      },
    });
    const wf = {
      nodes: [
        {
          id: 1,
          type: 'DictWidgetsNode',
          widgets_values: { name: 'hello', strength: 0.5 },
          inputs: [],
        },
      ],
      links: [],
    };
    const out = await workflowToApiPrompt(wf, {});
    const entry = (out as Record<string, { inputs: Record<string, unknown> }>)['1'];
    expect(entry.inputs.name).toBe('hello');
    expect(entry.inputs.strength).toBe(0.5);
  });

  it('skips a widget-converted-to-input slot so later widgets stay aligned', async () => {
    // Regression: the reworked WAS `Text Find and Replace` declares `text`
    // as a plain multiline STRING widget (no `forceInput`). Templates wire
    // `text` as an input socket ("Convert widget to input"), so ComfyUI drops
    // its slot from widgets_values. The emitter must NOT consume a slot for
    // the link-bound `text`, or `find`/`replace` shift by one — the replace
    // string lands in `find` and ComfyUI's regex compile throws
    // "bad character range Y-%".
    seedObjectInfoCache({
      'Text Find and Replace': {
        input: {
          required: {
            text: ['STRING', { multiline: true, default: '' }],
            find: ['STRING', { multiline: true, default: '' }],
            replace: ['STRING', { multiline: true, default: '' }],
          },
          optional: {
            find_2: ['STRING', { default: '' }],
            replace_2: ['STRING', { default: '' }],
          },
        },
      },
      PrimitiveStringMultiline: {
        input: { required: { value: ['STRING', { multiline: true }] } },
        output: ['STRING'],
      },
    });
    const wf = {
      nodes: [
        {
          id: 10,
          type: 'PrimitiveStringMultiline',
          widgets_values: ['t2i_flux_dev'],
          inputs: [],
          outputs: [{ name: 'STRING', type: 'STRING', links: [1], slot_index: 0 }],
        },
        {
          id: 1,
          type: 'Text Find and Replace',
          // Only find + replace survive in widgets_values — `text` is a link.
          widgets_values: ['^([^_]+)_([a-zA-Z]+).*$', '[time(%Y-%m-%d)]/\\1/\\2'],
          inputs: [{ name: 'text', type: 'STRING', link: 1 }],
        },
      ],
      links: [[1, 10, 0, 1, 0, 'STRING']],
    };
    const out = await workflowToApiPrompt(wf, {});
    const entry = (out as Record<string, { inputs: Record<string, unknown> }>)['1'];
    expect(entry.inputs.find).toBe('^([^_]+)_([a-zA-Z]+).*$');
    expect(entry.inputs.replace).toBe('[time(%Y-%m-%d)]/\\1/\\2');
    // `text` stays a wire reference, never consumes the first widget value.
    expect(Array.isArray(entry.inputs.text)).toBe(true);
  });

  it('backfills a missing widget from its schema default', async () => {
    seedObjectInfoCache({
      DefaultedNode: {
        input: {
          required: {
            width: ['INT', { default: 512 }],
            height: ['INT', { default: 768 }],
          },
        },
      },
    });
    const wf = {
      nodes: [
        {
          id: 1,
          type: 'DefaultedNode',
          widgets_values: [1024], // only one value; height should fall back to default
          inputs: [],
        },
      ],
      links: [],
    };
    const out = await workflowToApiPrompt(wf, {});
    const entry = (out as Record<string, { inputs: Record<string, unknown> }>)['1'];
    expect(entry.inputs.width).toBe(1024);
    expect(entry.inputs.height).toBe(768); // backfilled
  });
});
