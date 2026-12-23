// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// A labelled row of radio buttons, used by the Share, Embed and Picture dialogs.

import { el } from './cards.mjs';

/** Builds radio buttons from a map of value to label, with the first one chosen. `group` must be unique in the dialog. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function choicePicker(legend, group, labels, onPick) {
  const picker = el('fieldset', 'choices');
  picker.append(el('legend', 'field-label', legend), ...Object.entries(labels).map(([value, label], i) => {
    const option = el('label', 'toggle');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = group;
    radio.checked = i === 0;
    radio.addEventListener('change', () => onPick(value));
    option.append(radio, el('span', '', label));
    return option;
  }));
  return picker;
}
