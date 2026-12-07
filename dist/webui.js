/**
 * 邮箱面板的浏览器端实现 —— package.json 里 cortico.webUiClient 指向本文件。
 *
 * 宿主按 WebUiClientBundle 取默认导出：panels 以 webUi() 声明的局部 panel id 为键，每块实现
 * mount(ctx)：void | Disposable。声明了面板却不提供实现时，宿主把它渲染成错误卡
 * （build/cortico/src/web/shared/client-panel.ts:600），所以两边必须成对出现。
 *
 * 本文件是手写产物：零第三方依赖、无构建步骤、不 import 任何东西（宿主只发这一个文件，
 * 相对 import 会被当成资源路径）。数据面只有 ctx.invoke('status')，与 mail_status 工具
 * 共用同一份 statusSnapshot；面板只读，不改配置、不碰第三方内容——快照里只有模式、计数与
 * 我们自己的文件夹名，全部经 textContent 落 DOM，不拼 innerHTML。
 *
 * 界面语言按 ctx.language 选表：宿主不翻译，zh 与 zh-Hant 读中文，其余读英文。
 */

const TITLES = { zh: '邮箱', en: 'Mailbox' };

const TEXT = {
  zh: {
    mode: '模式',
    demo: '演示邮箱（不联网）',
    live: '真实邮箱',
    account: '账号',
    connection: '连接',
    on: '已连接',
    off: '未连接',
    folders: '文件夹',
    lastScan: '上次收信',
    nextScan: '下次收信',
    scans: '收信轮次',
    added: '本轮新增',
    vault: '知识库',
    vaultDir: '目录',
    never: '还没收过',
    manual: '按需手动',
    error: '最近一次失败',
    failed: '读不到状态',
    sep: '、',
  },
  en: {
    mode: 'Mode',
    demo: 'Demo mailbox (offline)',
    live: 'Live mailbox',
    account: 'Account',
    connection: 'Connection',
    on: 'Connected',
    off: 'Disconnected',
    folders: 'Folders',
    lastScan: 'Last fetch',
    nextScan: 'Next fetch',
    scans: 'Fetch rounds',
    added: 'Added this round',
    vault: 'Knowledge base',
    vaultDir: 'Directory',
    never: 'never yet',
    manual: 'on demand',
    error: 'Last failure',
    failed: 'Cannot read status',
    sep: ', ',
  },
};

/** 面板自己刷新的节奏：收信是定时器驱动的，状态页跟着走一遍就够。 */
const REFRESH_MS = 15000;

/** ctx.language 是 BCP-47 的一支；zh 与 zh-Hant 读中文，其余读英文。 */
function pick(language) {
  return typeof language === 'string' && language.toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
}

function sizeText(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}

function timeText(iso, language) {
  if (typeof iso !== 'string' || iso === '') return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US');
}

function failureText(failure) {
  if (typeof failure === 'string') return failure;
  if (!failure || typeof failure !== 'object') return null;
  const code = typeof failure.code === 'string' ? failure.code : '';
  const message = typeof failure.message === 'string' ? failure.message : '';
  return [code, message].filter((part) => part !== '').join(' · ') || null;
}

/** 把 statusSnapshot 摊成面板的行；值可以是字符串、数字或已经建好的节点。 */
function rowsOf(snapshot, language) {
  const t = TEXT[language];
  const state = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const vault = state.vault && typeof state.vault === 'object' ? state.vault : {};
  const folders = Array.isArray(state.folders) && state.folders.length > 0
    ? state.folders
    : Array.isArray(state.configFolders) ? state.configFolders : [];
  const items = Number(vault.items);
  const connected = state.connected === true;
  return [
    [t.mode, state.mode === 'live' ? t.live : t.demo],
    [t.account, typeof state.account === 'string' ? state.account : null],
    [t.connection, connected ? { pill: t.on, tone: 'on' } : { pill: t.off, tone: 'off' }],
    [t.folders, folders.filter((name) => typeof name === 'string').join(t.sep)],
    [t.lastScan, timeText(state.lastScanAt, language) || t.never],
    [t.nextScan, timeText(state.nextScanAt, language) || t.manual],
    [t.scans, String(Number(state.scans) || 0)],
    [t.added, String(Number(state.lastScanAdded) || 0)],
    [t.vault, (Number.isFinite(items) ? items : 0) + ' · ' + (sizeText(vault.bytes) || '0 B')],
    [t.vaultDir, typeof state.vaultDir === 'string' ? state.vaultDir : null],
    [t.error, failureText(state.lastError)],
  ];
}

/**
 * 一块面板的 mount。优先用宿主的 UI 原语（ctx.ui）好跟主题走；老宿主没给时退回裸 DOM，
 * 结构一样、只是没有样式类。
 */
function mountState(ctx) {
  const language = pick(ctx && ctx.language);
  const t = TEXT[language];
  const root = ctx && ctx.root;
  const ui = ctx && ctx.ui ? ctx.ui : null;
  const doc = (root && root.ownerDocument) || (typeof document === 'undefined' ? null : document);

  const make = (tag, cls, text) => {
    if (ui && typeof ui.h === 'function') return ui.h(tag, cls || null, text === undefined ? null : text);
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  };
  const pill = (text, tone) => (ui && typeof ui.pill === 'function' ? ui.pill(text, tone) : make('span', 'mail-pill', text));

  const draw = (rows) => {
    root.textContent = '';
    const card = make('div', 'mail-panel');
    card.appendChild(make('div', 'mail-title', TITLES[language]));
    for (const row of rows) {
      const label = row[0];
      const value = row[1];
      if (value === null || value === undefined || value === '') continue;
      const line = make('div', 'mail-row');
      line.appendChild(make('span', 'mail-row-label', label));
      if (value && typeof value === 'object' && typeof value.pill === 'string') {
        line.appendChild(pill(value.pill, value.tone));
      } else if (value && typeof value === 'object') {
        line.appendChild(value);
      } else {
        line.appendChild(make('span', 'mail-row-value', String(value)));
      }
      card.appendChild(line);
    }
    root.appendChild(card);
  };

  const drawFailure = (text) => {
    root.textContent = '';
    const card = make('div', 'mail-panel');
    card.appendChild(make('div', 'mail-title', TITLES[language]));
    const message = t.failed + (language === 'zh' ? '：' : ': ') + text;
    if (ui && typeof ui.msgline === 'function') card.appendChild(ui.msgline(message, true));
    else card.appendChild(make('div', 'mail-msg bad', message));
    root.appendChild(card);
  };

  let busy = false;
  const refresh = async () => {
    if (busy) return;
    busy = true;
    try {
      draw(rowsOf(await ctx.invoke('status'), language));
    } catch (error) {
      drawFailure(error && error.message ? error.message : String(error));
    } finally {
      busy = false;
    }
  };

  if (typeof ctx.interval === 'function') ctx.interval(() => { void refresh(); }, REFRESH_MS);
  return refresh();
}

export default { panels: { state: { mount: mountState } } };
