// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsFit } from '../js/cards.mjs';

const TALL = 2 / 3;

test('images close to the card shape fill it', () => {
  assert.equal(needsFit(353, 500, TALL), false);
  assert.equal(needsFit(210, 295, TALL), false);
  assert.equal(needsFit(600, 900, TALL), false);
  assert.equal(needsFit(640, 640, 1), false);
});

test('images that would lose more than a fifth are shown whole', () => {
  assert.equal(needsFit(316, 316, TALL), true);
  assert.equal(needsFit(500, 281, TALL), true);
  assert.equal(needsFit(460, 215, TALL), true);
  assert.equal(needsFit(300, 900, TALL), true);
});

test('an image with no known size fills the card', () => {
  assert.equal(needsFit(0, 0, TALL), false);
});
