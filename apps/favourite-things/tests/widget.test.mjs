// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { renderWidget, renderWidgetMessage } from '../js/widget.mjs';
import { installFakeDom } from './fakeDom.mjs';

const item = (kind, id, title, note = '') => ({ kind, id, title, sub: '', img: '', bg: '', note });
const items = [item('movie', '1', 'Dune', 'Loud'), item('movie', '2', 'Second'), item('game', '620', 'Portal 2'), item('book', '/works/OL1W', 'Emma')];

/** Renders the compact view on fake timers. @created Claude (claude-opus-5-6) — 2026-12-23 */
function start(options = {}, list = items) {
  // Stops the last test's view while its own fake timers are still in place.
  if (globalThis.document) renderWidgetMessage(document.createElement('main'), '');
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  installFakeDom(options);
  globalThis.location = { origin: 'https://example.com', pathname: '/f/', hash: '#v1=abc' };
  const root = document.createElement('main');
  document.body.append(root);
  renderWidget(root, { v: 1, name: 'Alex', year: 2026, title: '', intro: '', ranked: false, items: list });
  const shown = () => root.querySelectorAll('.widget-text').find((text) => text.classList.contains('is-on')).querySelector('h2').textContent;
  return { root, shown, node: root.querySelector('.widget'), wait: () => mock.timers.tick(5000) };
}

test('it steps through the first item of each category', () => {
  const { shown, wait } = start();
  const seen = [shown()];
  for (let i = 0; i < 3; i += 1) { wait(); seen.push(shown()); }
  assert.deepEqual(seen, ['Dune', 'Portal 2', 'Emma', 'Dune']);
});

test('pointing at it holds it, and leaving lets it move on', () => {
  const { node, shown, wait } = start();
  node.fire('pointerenter', { pointerType: 'mouse' });
  wait();
  assert.equal(shown(), 'Dune');
  node.fire('pointerleave');
  wait();
  assert.equal(shown(), 'Portal 2');
});

test('picking a cover shows it and stops the motion for good', () => {
  const { root, node, shown, wait } = start();
  root.querySelectorAll('.widget-thumb')[2].click();
  node.fire('pointerleave');
  wait();
  assert.equal(shown(), 'Emma');
});

test('it stays still for people who ask for less motion', () => {
  const { shown, wait } = start({ reducedMotion: true });
  wait();
  assert.equal(shown(), 'Dune');
});

test('the full list opens in a new tab without the embed setting', () => {
  const { root } = start();
  const link = root.querySelector('.widget-link');
  assert.equal(link.href, '/f/#v1=abc');
  assert.equal(link.target, '_blank');
});

test('a list with one category has no covers to switch between', () => {
  const { root } = start({}, [items[0]]);
  assert.equal(root.querySelectorAll('.widget-thumb').length, 0);
});
