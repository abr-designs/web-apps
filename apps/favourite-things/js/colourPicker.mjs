// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// The colour choice shared by the Embed and Picture dialogs.

import { EMBED_COLOURS } from './embed.mjs';
import { el } from './cards.mjs';

/** Builds radio buttons for some of the embed colours, with the first one chosen. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function colourPicker(names, onPick) {
  const picker = el('fieldset', 'embed-colours');
  picker.append(el('legend', 'field-label', 'Colours'), ...names.map((name, i) => {
    const option = el('label', 'toggle');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'embed-colours';
    radio.checked = i === 0;
    radio.addEventListener('change', () => onPick(name));
    option.append(radio, el('span', '', EMBED_COLOURS[name].label));
    return option;
  }));
  return picker;
}
