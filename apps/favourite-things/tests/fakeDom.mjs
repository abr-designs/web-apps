// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// A tiny stand-in for the browser, so the editor and dialogs can run under node:test.
// It covers only what this app uses.

const CARD_STEP = 236;
const BOX = { left: 100, right: 300, top: 100, bottom: 300, height: 200 };

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
class FakeNode {
  constructor(tag, text = '') {
    Object.assign(this, { tag, text, children: [], parent: null, className: '', dataset: {}, attributes: {}, listeners: {}, value: '', open: false, scrollLeft: 0 });
    this.style = { setProperty(name, value) { this[name] = value; } };
  }

  get classList() {
    const names = () => this.className.split(' ').filter(Boolean);
    return {
      contains: (name) => names().includes(name),
      add: (name) => { this.className = [...new Set([...names(), name])].join(' '); },
      toggle: (name, on) => { if (on) this.classList.add(name); else this.classList.remove(name); },
      remove: (name) => { this.className = names().filter((n) => n !== name).join(' '); },
    };
  }

  get textContent() { return this.text + this.children.map((child) => child.textContent).join(''); }
  set textContent(text) { this.replaceChildren(); this.text = text; }
  get parentElement() { return this.parent; }
  get isConnected() { return this === document.body || Boolean(this.parent?.isConnected); }

  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  append(...nodes) { for (const node of nodes) { node.remove(); node.parent = this; this.children.push(node); } }
  prepend(node) { this.append(node); this.children.unshift(this.children.pop()); }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }
  replaceChildren(...nodes) { for (const child of [...this.children]) child.remove(); this.text = ''; this.append(...nodes); }
  replaceWith(node) {
    const { parent } = this;
    if (!parent) return;
    node.remove();
    node.parent = parent;
    parent.children[parent.children.indexOf(this)] = node;
    this.parent = null;
  }

  /** Finds descendants by ".class" or tag name. */
  querySelectorAll(selector) {
    return this.children.flatMap((child) => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }

  closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector) ?? null; }
  matches(selector) { return selector[0] === '.' ? this.classList.contains(selector.slice(1)) : this.tag === selector; }

  addEventListener(type, run) { (this.listeners[type] ??= []).push(run); }
  /** Runs an element's listeners, then its ancestors', as a bubbling event does. */
  fire(type, detail = {}) {
    const event = { target: this, preventDefault() {}, ...detail };
    for (let node = this; node; node = node.parent) for (const run of node.listeners[type] ?? []) run(event);
  }
  click(detail) { this.fire('click', detail); }
  enter(text) { this.value = text; this.fire('input'); }

  /** Lays siblings out in a row of equal cards. */
  get offsetLeft() { return (this.parent?.children.indexOf(this) ?? 0) * CARD_STEP; }
  setPointerCapture() {}
  contains(node) { return node === this || Boolean(node?.parent && this.contains(node.parent)); }
  get offsetTop() { return this.offsetLeft; }
  get offsetWidth() { return CARD_STEP; }
  get clientWidth() { return CARD_STEP; }
  get scrollWidth() { return CARD_STEP * this.children.length; }
  scrollTo({ left }) { this.scrollLeft = left; this.glides = (this.glides ?? 0) + 1; }
  scrollIntoView() { this.scrolledTo = true; }
  removeEventListener(type, run) { this.listeners[type] = (this.listeners[type] ?? []).filter((other) => other !== run); }
  getBoundingClientRect() { return BOX; }
  showModal() { this.open = true; }
  close() { this.open = false; this.fire('close'); }
  focus() { document.activeElement = this; }
  select() {}
}

/** Installs a fresh fake browser. `loads(url)` says, or promises, whether an image opens. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function installFakeDom({ loads = () => true, fetchImpl, draft = null, reducedMotion = false, phone = false } = {}) {
  const body = new FakeNode('body');
  const toast = new FakeNode('div');
  body.append(toast);
  globalThis.requestAnimationFrame = () => 0;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.getComputedStyle = () => ({ backgroundColor: 'white', color: 'black' });
  globalThis.matchMedia = (query) => ({ matches: query.includes('max-width') ? phone : reducedMotion, addEventListener() {} });
  let watched = () => {};
  globalThis.IntersectionObserver = class {
    constructor(callback) { watched = callback; }
    observe() {}
    disconnect() {}
  };
  const page = new FakeNode('document');
  globalThis.document = {
    body,
    documentElement: { clientWidth: 1000 },
    scrollingElement: { scrollTop: 0 },
    addEventListener: (type, run) => page.addEventListener(type, run),
    removeEventListener: (type, run) => page.removeEventListener(type, run),
    fire: (type, detail) => page.fire(type, detail),
    createElement: (tag) => new FakeNode(tag),
    createTextNode: (text) => new FakeNode('#text', text),
    getElementById: () => toast,
  };
  globalThis.Image = class extends FakeNode {
    constructor() { super('img'); }
    set src(url) { Promise.resolve(loads(url)).then((ok) => this.fire(ok ? 'load' : 'error')); }
  };
  const view = new FakeNode('window');
  globalThis.window = { innerHeight: 800, addEventListener: (type, run) => view.addEventListener(type, run), fire: (type) => view.fire(type) };
  globalThis.location = { origin: 'https://example.com', pathname: '/' };
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async () => {} } }, configurable: true });
  const stored = new Map(draft ? [['favourite-things:draft', JSON.stringify(draft)]] : []);
  globalThis.localStorage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: (key) => stored.delete(key),
  };
  globalThis.fetch = fetchImpl ?? (async () => { throw new TypeError('offline'); });
  const scrollTo = (target) => watched([{ target, isIntersecting: true }]);
  return { body, toast, scrollTo, saved: () => JSON.parse(stored.get('favourite-things:draft')) };
}

/** Lets pending promises finish. @created Claude (claude-opus-5-6) — 2026-12-22 */
export async function settle() {
  for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

/** A promise that the test finishes itself. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}
