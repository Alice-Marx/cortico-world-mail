/**
 * 面板浏览器包的守门测试：服务端声明与浏览器实现必须成对。
 *
 * 依据（Coopanion 资源包里的框架源码，路径按部署根写成相对的说法）：
 * - build/cortico/src/web/shared/client-panel.ts:600 ——「服务端已声明但扩展未提供的面板显示错误」；
 * - build/cortico/src/extensions/manifest.ts:130-140 —— cortico.webUiClient 必须是包内 .m?js 安全路径。
 *
 * 不装 jsdom：假 DOM 只实现这个包真正用到的 appendChild / textContent / className，
 * 用来证明 mount() 能跑通、能渲染、出错时画错误行而不是抛。全部离线。
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

import { makeWorld } from './world.support.ts';

const ROOT = resolve(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const CLIENT = String(pkg.cortico.webUiClient);
const CLIENT_FILE = join(ROOT, CLIENT);

// ───────────────────────── 假 DOM ─────────────────────────

class FakeNode {
  tagName: string;
  className = '';
  children: FakeNode[] = [];
  text = '';

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  set textContent(value: string) {
    this.text = value;
    this.children = [];
  }

  get textContent(): string {
    return this.text + this.children.map((child) => child.textContent).join('');
  }

  appendChild(node: FakeNode): FakeNode {
    this.children.push(node);
    return node;
  }

  /** 深度优先找第一个 tagName 命中的节点。 */
  find(tagName: string): FakeNode | null {
    if (this.tagName === tagName) return this;
    for (const child of this.children) {
      const hit = child.find(tagName);
      if (hit !== null) return hit;
    }
    return null;
  }

  count(tagName: string): number {
    let total = this.tagName === tagName ? 1 : 0;
    for (const child of this.children) total += child.count(tagName);
    return total;
  }
}

class FakeDocument {
  createElement(tagName: string): FakeNode {
    return new FakeNode(tagName);
  }
}

interface FakeCtx {
  root: FakeNode;
  language: string;
  calls: Array<{ method: string; args: unknown[] }>;
  intervals: number[];
  invoke: (method: string, args?: unknown[]) => Promise<unknown>;
  interval: (fn: () => void, ms: number) => { dispose: () => void };
  ui?: Record<string, unknown>;
}

/** 假 ctx：root 自带 ownerDocument，invoke 由用例给。 */
function makeCtx(options: {
  language?: string;
  status?: unknown;
  error?: Error;
  ui?: Record<string, unknown>;
} = {}): FakeCtx {
  const doc = new FakeDocument();
  const root = new FakeNode('div');
  Object.defineProperty(root, 'ownerDocument', { value: doc, enumerable: false });
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const intervals: number[] = [];
  return {
    root,
    language: options.language ?? 'zh',
    calls,
    intervals,
    invoke: async (method: string, args: unknown[] = []) => {
      calls.push({ method, args });
      if (options.error !== undefined) throw options.error;
      return options.status;
    },
    interval: (_fn: () => void, ms: number) => {
      intervals.push(ms);
      return { dispose: () => undefined };
    },
    ...(options.ui === undefined ? {} : { ui: options.ui }),
  };
}

const SNAPSHOT = {
  mode: 'demo',
  connected: true,
  account: 'demo@coopanion.local',
  folders: ['INBOX'],
  configFolders: ['INBOX'],
  lastSyncAt: '2026-11-10T08:00:00.000Z',
  vault: { items: 7, bytes: 2048, folders: { INBOX: 7 } },
  lastScanAt: '2026-11-10T08:00:00.000Z',
  lastScanAdded: 7,
  scans: 1,
  intervalMinutes: 30,
  nextScanAt: null,
  vaultDir: 'F:/tmp/data/mail',
  mounted: true,
  cold: false,
  ready: true,
};

async function loadBundle(): Promise<{ panels: Record<string, { mount: (ctx: FakeCtx) => unknown }> }> {
  const module = (await import(pathToFileURL(CLIENT_FILE).href)) as {
    default?: { panels?: Record<string, { mount: (ctx: FakeCtx) => unknown }> };
  };
  assert.ok(module.default !== undefined, CLIENT + ' 必须有默认导出');
  assert.ok(module.default.panels !== undefined && typeof module.default.panels === 'object', '默认导出要有 panels 对象');
  return module.default as { panels: Record<string, { mount: (ctx: FakeCtx) => unknown }> };
}

// ───────────────────────── 包形状 ─────────────────────────

test('package.json：webUiClient 是包内 .js 安全路径，且 dist/ 进发布清单', () => {
  assert.equal(CLIENT, 'dist/webui.js');
  assert.match(CLIENT, /\.m?js$/, '浏览器端只认 .js / .mjs（manifest.ts:130-140）');
  assert.ok(!CLIENT.startsWith('/') && !CLIENT.includes('..'), '必须是包内相对路径');
  assert.ok(existsSync(CLIENT_FILE), 'webUiClient 指向的文件必须真的在：' + CLIENT);
  assert.ok(pkg.files.includes('dist/'), 'files 少了 dist/，npm 包里就没有面板');
});

test('浏览器包：零 import、不拼 innerHTML（宿主只发这一个文件）', () => {
  const source = readFileSync(CLIENT_FILE, 'utf8');
  assert.doesNotMatch(source, /(^|\n)\s*import\s/, '不能用 import');
  assert.doesNotMatch(source, /require\s*\(/, '不能用 require');
  assert.doesNotMatch(source, /\.innerHTML\s*=/, '第三方内容不走 innerHTML');
  assert.match(source, /export default/, '宿主按默认导出取面板');
});

test('声明与实现成对：webUi() 的每块面板都有 mount，浏览器包不多也不少', async () => {
  const bundle = await loadBundle();
  const built = await makeWorld({ cfg: { mode: 'demo' } });
  try {
    for (const language of ['zh', 'en'] as const) {
      const declared = (built.world.webUi(language).panels ?? []).map((panel) => panel.id);
      assert.deepEqual(declared, ['state'], language + ' 声明的面板 id');
      assert.deepEqual(
        Object.keys(bundle.panels).sort(),
        [...declared].sort(),
        '浏览器包的面板键必须与 webUi() 声明一一对应（client-panel.ts:600：声明了没实现就是错误卡）',
      );
      for (const id of declared) assert.equal(typeof bundle.panels[id].mount, 'function', id + ' 缺 mount');
    }
  } finally {
    await built.cleanup();
  }
});

// ───────────────────────── 渲染 ─────────────────────────

test("mount：拿 ctx.invoke('status') 的快照渲染模式/账号/连接/知识库", async () => {
  const bundle = await loadBundle();
  const ctx = makeCtx({ status: SNAPSHOT });
  await bundle.panels.state.mount(ctx);

  assert.deepEqual(ctx.calls, [{ method: 'status', args: [] }], '只读：只调 status');
  const text = ctx.root.textContent;
  assert.match(text, /邮箱/, '面板标题');
  assert.match(text, /演示邮箱（不联网）/, 'demo 模式要说清不联网');
  assert.match(text, /demo@coopanion\.local/, '账号');
  assert.match(text, /已连接/, '连接状态');
  assert.match(text, /INBOX/, '文件夹');
  assert.match(text, /7 · 2\.0 KB/, '知识库条数与体积');
  assert.match(text, /F:\/tmp\/data\/mail/, '目录照原样给');
  assert.deepEqual(ctx.intervals, [15000], '注册了一个自己刷新的定时器');
});

test('mount：英文浏览器（en）走英文表，zh-Hant 读中文', async () => {
  const bundle = await loadBundle();
  const en = makeCtx({ status: SNAPSHOT, language: 'en' });
  await bundle.panels.state.mount(en);
  assert.match(en.root.textContent, /Mailbox/);
  assert.match(en.root.textContent, /Demo mailbox \(offline\)/);
  assert.match(en.root.textContent, /Connected/);
  assert.doesNotMatch(en.root.textContent, /未连接|演示邮箱/);

  const hant = makeCtx({ status: SNAPSHOT, language: 'zh-Hant' });
  await bundle.panels.state.mount(hant);
  assert.match(hant.root.textContent, /演示邮箱（不联网）/, 'zh-Hant 读中文');
});

test('mount：给了 ctx.ui 就走宿主原语（h / pill / msgline）', async () => {
  const bundle = await loadBundle();
  const used: string[] = [];
  const doc = new FakeDocument();
  const ui = {
    h: (tag: string, cls: string | null, text: string | null) => {
      used.push('h:' + tag);
      const node = doc.createElement(tag);
      if (cls) node.className = cls;
      if (text !== null) node.textContent = text;
      return node;
    },
    pill: (text: string, tone: string) => {
      used.push('pill:' + tone);
      const node = doc.createElement('span');
      node.className = 'pill';
      node.textContent = text;
      return node;
    },
    msgline: (text: string) => {
      used.push('msgline');
      const node = doc.createElement('div');
      node.textContent = text;
      return node;
    },
  };
  const ctx = makeCtx({ status: SNAPSHOT, ui });
  await bundle.panels.state.mount(ctx);

  assert.ok(used.includes('pill:on'), '连接状态用宿主的状态标签');
  assert.ok(used.filter((entry) => entry === 'h:div').length > 0, '结构走宿主 h()');
  assert.match(ctx.root.textContent, /已连接/);
});

test('mount：invoke 失败时画一行错误，不抛也不白屏', async () => {
  const bundle = await loadBundle();
  const ctx = makeCtx({ error: new Error('IMAP 连接超时') });
  await bundle.panels.state.mount(ctx);
  const text = ctx.root.textContent;
  assert.match(text, /读不到状态/);
  assert.match(text, /IMAP 连接超时/);
});

test('mount：快照缺字段/为空也只是少几行，不抛', async () => {
  const bundle = await loadBundle();
  for (const status of [{}, null, undefined, { mode: 'live', lastError: { code: 'auth', message: '授权码不对' } }]) {
    const ctx = makeCtx({ status });
    await bundle.panels.state.mount(ctx);
    assert.match(ctx.root.textContent, /邮箱/);
  }
  const live = makeCtx({ status: { mode: 'live', lastError: { code: 'auth', message: '授权码不对' } } });
  await bundle.panels.state.mount(live);
  assert.match(live.root.textContent, /真实邮箱/);
  assert.match(live.root.textContent, /auth · 授权码不对/, '失败要说清哪一类');
});
