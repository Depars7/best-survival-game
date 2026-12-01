// Minimal CDP driver over the Node 22+ global WebSocket (stdlib only).
// Launches the Playwright headless shell, attaches to a page target, and
// exposes evaluate / key / click / screenshot helpers for the playtest.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell`;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch(url, port = 9223) {
  const chrome = spawn(CHROME, [
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    '--window-size=1280,800',
    '--hide-scrollbars',
    url,
  ], { stdio: 'ignore' });
  // Wait for the DevTools HTTP endpoint.
  let targets = null;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      targets = await res.json();
      break;
    } catch {
      await sleep(250);
    }
  }
  if (!targets) throw new Error('chromium did not start its DevTools endpoint');
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('no page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const cdp = new CDP(ws);
  cdp.chrome = chrome;
  return cdp;
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.consoleErrors = [];
    this.requests = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(`${msg.error.message}`));
          else p.resolve(msg.result);
        }
      } else if (msg.method) {
        const cbs = this.listeners.get(msg.method) ?? [];
        for (const cb of cbs) cb(msg.params);
        if (msg.method === 'Runtime.exceptionThrown') {
          this.consoleErrors.push(`EXCEPTION: ${JSON.stringify(msg.params.exceptionDetails).slice(0, 500)}`);
        }
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
          this.consoleErrors.push(`CONSOLE: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
        }
        if (msg.method === 'Network.requestWillBeSent') {
          this.requests.push(msg.params.request.url);
        }
      }
    };
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(cb);
  }

  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`evaluate failed: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
    return r.result.value;
  }

  async key(code, key, vk, type = 'keyDown') {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });
  }

  async tapKey(code, key, vk) {
    await this.key(code, key, vk, 'keyDown');
    await sleep(60);
    await this.key(code, key, vk, 'keyUp');
  }

  async holdKey(code, key, vk, ms) {
    await this.key(code, key, vk, 'keyDown');
    await sleep(ms);
    await this.key(code, key, vk, 'keyUp');
  }

  async mouseMove(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  }

  async click(x, y, button = 'left') {
    await this.mouseMove(x, y);
    await sleep(40);
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1 });
    await sleep(50);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount: 1 });
  }

  async screenshot(path, quality = 85) {
    const r = await this.send('Page.captureScreenshot', { format: 'jpeg', quality });
    writeFileSync(path, Buffer.from(r.data, 'base64'));
  }

  async close() {
    try { this.ws.close(); } catch { /* already closed */ }
    try { this.chrome.kill('SIGKILL'); } catch { /* already dead */ }
  }
}
