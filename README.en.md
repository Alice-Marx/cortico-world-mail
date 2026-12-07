# cortico-world-mail · QQ Mail

**[中文](README.md) | English**

A Cortico World extension for Coopanion: **the companion reads mail over QQ Mail IMAP and sends it over SMTP**.
Whatever she reads lands in a local knowledge base, and new-mail digests go into the conversation.

- **`demo` mode (default)**: a built-in demo mailbox with 7 sample messages — **no network, no credentials**.
  Listing, reading, searching and sending all work out of the box (sending appends to a demo outbox).
- **`live` mode**: talks to a real QQ Mail account (`imap.qq.com:993` / `smtp.qq.com:465`, both implicit TLS).
  The credential is the **authorization code** you generate inside QQ Mail — never your QQ password.
- **Zero third-party dependencies**: IMAP, SMTP, MIME and the knowledge base are implemented on Node built-ins only.
  Every line that touches your mailbox is auditable; no `pnpm install` required.

> **The acceptance scope of 0.1.x was "demo data + fake servers"**: `node --test` runs fully offline and this
> extension has **never logged into a real QQ Mail account**. The `live` code is in place; for your first real
> connection follow "9. Connecting a real mailbox" in [`docs/ACCEPTANCE.md`](docs/ACCEPTANCE.md). Evidence for
> every claim lives in the same file (Chinese).

## Status

- **7 tools**: `mail_status`, `mail_list`, `mail_read`, `mail_search`, `mail_send`, `mail_reply`, `mail_recall`.
  How the model should use them is written in `src/ENV_PROMPT.md` (injected into the system prefix).
- **4 events**: `mail.ready`, `mail.down`, `mail.scanned`, `mail.new`.
- **1 World page panel** "Mailbox": declared by `webUi()` in `src/world.ts`, rendered by `dist/webui.js`
  (a zero-dependency, no-build browser bundle referenced from `cortico.webUiClient`). Declaration and
  implementation must come in pairs: Coopanion renders a declared panel **without** a bundle as an error card
  (`client-panel.ts:600`) — that was the bug fixed in 0.2.0.
- The protocol layer (`src/mail/imap.ts`, `smtp.ts`, `mime.ts`) is pinned by protocol-level tests against
  **fake IMAP / SMTP servers**: literals split across packets, UTF-7 folder names, AUTH LOGIN/PLAIN,
  dot-stuffing, timeouts, dropped connections and NO/BAD classification.
- Safety assertions (instructions injected into message bodies must not leak out, sending requires `confirm`,
  the authorization code never reaches the logs) are pinned by canary tests.
- `node --test`: 272 tests, 0 failures. `node scripts/selfcheck.mjs`: 9 checks in one command.

## Install

Install into `<Coopanion root>\data\extensions`. Both sources work: **npm** (package `cortico-world-mail`,
<https://www.npmjs.com/package/cortico-world-mail>) or a local source directory (a junction/symlink, so editing
the source and restarting is enough).

Two placeholders used below:

| Placeholder | What it is | How to find it |
|---|---|---|
| `<this package>` | The clone/unpacked copy you are reading (this README's directory) | `Set-Location "<this package>"` first |
| `<Coopanion root>` | The folder holding `Coopanion.exe` (it contains `data\extensions`) | Default install: `%LOCALAPPDATA%\Programs\Coopanion`; the console "About/Settings" page or the tray menu shows it; for a portable build it is the unpacked folder |

> If Coopanion lives on another drive (D:, ...), the common-location probe will miss it: pass `--data`.

### Option 0: npm (simplest)

```powershell
Set-Location "<Coopanion root>\data\extensions"
corepack pnpm add cortico-world-mail
```

Then enable "Mailbox" on the console's World page (or set `worlds.mail.enabled` to `true`) and restart Coopanion.
The console's "Extensions" page installs by package name too (same npm route). npm gives you a release snapshot;
for source work use option 1 or 2.

### Option 1 (recommended for development): `scripts/install.mjs`

Zero dependencies; plain `node` runs it. It probes the deployment root, pre-checks this package, places it at
`<root>\data\extensions\node_modules\cortico-world-mail` (a Windows junction by default), records a `file:`
dependency, backs up `<root>\data\home\<bot>\config.json` and opens `worlds.mail` (writes the package defaults
when the section is missing, otherwise only fills missing keys and sets `enabled` to `true` without touching values
you changed), then verifies each step and rolls back on any failure.

```powershell
Set-Location "<this package>"

# 1) dry run, touches nothing
node scripts/install.mjs --data "<Coopanion root>" --dry-run

# 2) real install (--data is optional: CORTICO_COMPANION_DATA, then common locations; exit code 2 if not found)
node scripts/install.mjs --data "<Coopanion root>"

# 3) restart Coopanion (see below), or add --restart to step 2
```

- A **symlink** by default: edit this package, restart, done. `--copy` copies instead.
- Install without enabling: `--no-enable` (the World will not mount until you set `worlds.mail.enabled`).
- Exit codes: `0` ok / `1` verification failed and rolled back / `2` usage or precondition problem (nothing touched).
- Installs with `mode: "demo"` — **offline, no credentials**. For a real mailbox fill `email` / `authCode` (below).
- It **never connects to a mailbox and never sends**: it only touches the extension registry and `worlds.mail`.

### Option 2: console Extensions page

1. Open the console (`http://127.0.0.1:<web.port>`, port from `web.port` in `config.json`).
2. "Extensions" → "Install from local directory" → pick `<this package>`.
3. The console records a `file:` dependency and creates the link under `data\extensions\node_modules\`.
4. Enable "Mailbox" on the World page (`worlds.mail.enabled = true`), then restart.

### Option 3: `pnpm add` from the command line

```powershell
Set-Location "<Coopanion root>\data\extensions"
corepack pnpm add "<this package>"
```

**Manual installs (option 2/3) do not write `worlds.mail.enabled`**: the World defaults to `enabled: false` (that is
the contract; nothing turns it on for you). Set it in `<root>\data\home\<bot>\config.json` or flip the switch on
the World page. If the section is missing, add it:

```json
{
  "worlds": {
    "mail": {
      "enabled": true
    }
  }
}
```

> Do not overwrite other sections: touch only `worlds.mail`. Copy `config.json` to `config.json.bak-mail-<date>`
> first (the install script does this for you).

### A restart is mandatory

Extensions are `import()`-ed inside the Core subprocess and the ESM module cache never expires:
**no restart means the old code**.

- Console → "Restart";
- or write the flag `<root>\data\.restart-request` (`--restart` does it);
- or `POST http://127.0.0.1:<web.port>/api/run/restart`.

### How to verify

1. The World page lists a "Mailbox" World (after `worlds.mail.enabled=true` and a restart).
2. `<root>\data\logs\core.log` shows `World 已启动: mail` and, in demo mode, `mail.ready`.
3. Ask the model to call `mail_status`: demo mode reports the account `demo@coopanion.local` and three folders
   (`INBOX`, `已发送`, `垃圾邮件`).

### Uninstall

```powershell
Set-Location "<this package>"
node scripts/uninstall.mjs --data "<Coopanion root>" --dry-run
node scripts/uninstall.mjs --data "<Coopanion root>"
```

It removes the extension registration and the `worlds.mail` section only. The knowledge base
(`<root>\data\home\<bot>\data\mail\`), the logs and this package stay where they are; it backs up before
editing. Same exit codes as the installer. Restart afterwards.

## Getting a QQ Mail authorization code

`live` mode needs an **authorization code**, not your QQ password. It is a per-application password you can revoke
and regenerate on its own. Never put your QQ password into this extension.

1. Open <https://mail.qq.com> and sign in to the account you want to connect.
2. Top-right **Settings** (gear) → **Account**. Newer layouts use **Settings → Account and security → Account**;
   if you cannot find it, search for "IMAP" on the page.
3. Find the **POP3/IMAP/SMTP/Exchange/CardDAV/CalDAV services** block.
4. Turn on **IMAP/SMTP service** (it covers both receiving over IMAP and sending over SMTP; POP3/SMTP alone is not
   enough).
5. Complete the verification the page asks for (usually a text message, or a scan/face check in WeChat/QQ). The
   page then shows the **authorization code**.
6. **Copy it** (about 16 letters, shown once — if you lose it you must regenerate, which invalidates the old one).
7. Put it into `worlds.mail.authCode` (console World page, or `config.json`), or into the `.env` entry
   `QQ_MAIL_AUTH_CODE` (the config value wins when non-empty).
8. Also set `worlds.mail.email` to your QQ address and `worlds.mail.mode` to `live`, then **restart**.

Official help: <https://service.mail.qq.com/> (search "IMAP" or "authorization code").

> The authorization code is a secret. Keep it in local config only — never in a repository, a chat log or a bug
> report. This extension never writes it to logs or tool receipts. If it leaks, regenerate it in QQ Mail; the old
> code stops working immediately.

## Configuration

Everything lives in the `worlds.mail` section of `config.json`; the console's World page renders a form.
**The 17 defaults below are the contract** (they mirror `defaults()` in `src/config.ts`):

| Key | Type | Default | Meaning |
|---|---|---|---|
| `enabled` | boolean | `false` | Assembly-layer switch; must default to false |
| `mode` | enum `demo`/`live` | `demo` | demo = built-in data, offline; live = real QQ Mail |
| `email` | string | `''` | QQ Mail address (`<qq-number>@qq.com`); may stay empty in demo |
| `authCode` | string | `''` | **QQ Mail authorization code**, not the QQ password. Alternative source: `.env` `QQ_MAIL_AUTH_CODE` (config wins) |
| `imapHost` | string | `imap.qq.com` | Change only for another provider |
| `imapPort` | integer | `993` | Implicit TLS |
| `smtpHost` | string | `smtp.qq.com` | |
| `smtpPort` | integer | `465` | Implicit TLS |
| `fromName` | string | `''` | Display name on outgoing mail; empty = the address |
| `folders` | string (multi-line) | `INBOX` | One folder per line; lines starting with `#` are comments |
| `intervalMinutes` | integer | `30` | Automatic fetch interval; `0` = tool-driven only |
| `limitPerFetch` | integer | `20` | Max messages per folder per round |
| `vaultSubdir` | string | `mail` | Knowledge base location under `dataDir` |
| `deliverDigest` | boolean | `true` | Whether new-mail digests are delivered (external event) |
| `digestMaxChars` | integer | `800` | Digest length cap |
| `markSeenOnRead` | boolean | `false` | Mark the message read on the server when reading the body |
| `maxBodyChars` | integer | `20000` | Body characters allowed into one tool receipt |

`enabled` is the generic assembly switch shared by every World and is not redeclared in this World's config group;
the other 16 keys are declared under `worlds.mail.*`.

### Which keys need a restart

- **Restart (or reconnect)**: `mode`, `email`, `authCode`, `imapHost`, `imapPort`, `smtpHost`, `smtpPort`,
  `folders`, `vaultSubdir` — the form marks these.
- **Hot**: `fromName`, `intervalMinutes`, `limitPerFetch`, `deliverDigest`, `digestMaxChars`, `markSeenOnRead`,
  `maxBodyChars`.

### Examples

Demo (default, nothing to fill in):

```json
{ "worlds": { "mail": { "enabled": true } } }
```

Real mailbox (`live`):

```json
{
  "worlds": {
    "mail": {
      "enabled": true,
      "mode": "live",
      "email": "<your-qq-number>@qq.com",
      "authCode": "<your 16-letter code>",
      "fromName": "Companion",
      "folders": "INBOX\n已发送",
      "intervalMinutes": 30
    }
  }
}
```

> `folders` is **multi-line text**: use `\n` in JSON and `#` for comments. Chinese folder names such as `已发送` are
> written as-is (modified UTF-7 is applied for you). If unsure of a name, let the model call `mail_status` to list
> the server's folders.

## Demo mode

- **Offline, credential-free**: no DNS, no connections; `email` / `authCode` may stay empty.
- 7 built-in Chinese sample messages (delivery notice, meeting invite, bill, verification code, greeting,
  newsletter, spam) with dates relative to now, some unread, plain-text and HTML bodies, one with a Chinese
  attachment name. Every address uses `example.com` / `example.net` placeholders.
- Account shows as `demo@coopanion.local`; folders are `INBOX`, `已发送`, `垃圾邮件`.
- **Sending stays offline**: `mail_send` / `mail_reply` with `confirm: true` append to
  `<bot>\data\demo-outbox.jsonl` (one JSON line per mail) and return a demo `messageId`. Without `confirm: true`
  they only return a draft and send nothing.
- The knowledge base lands in `<bot>\data\mail\mail.jsonl` and `mail.md`.
- Switching to live: fill `mode`/`email`/`authCode` and restart Core.

## The 7 tools

| Tool | Arguments | tags | What it does |
|---|---|---|---|
| `mail_status` | none | `read` `snapshot` | Mode, account, folders, connection, last sync, failure class; answers offline |
| `mail_list` | `folder?`, `limit?` (1..100), `unreadOnly?` | `read` `snapshot` | Newest headers (sender, subject, time, unread) without bodies; stored in the knowledge base |
| `mail_read` | `uid` (required), `folder?`, `maxChars?` | `read` `write` `snapshot` | One body as plain text (truncated), attachment metadata; optionally marks it read; stored |
| `mail_search` | `query` (required), `folder?`, `limit?`, `from?`, `since?` (`YYYY-MM-DD`) | `read` `snapshot` | Server-side IMAP SEARCH, falling back to a local scan of the newest N |
| `mail_send` | `to` (comma separated), `subject`, `text`, `cc?`, `bcc?`, `confirm?` | `act` `write` | **Without `confirm: true` it only returns a draft and sends nothing**; with it, sends (demo: appends to the demo outbox) |
| `mail_reply` | `uid`, `folder?`, `text`, `confirm?` | `act` `write` | Reply with a `Re:` subject, In-Reply-To/References, recipient from Reply-To/From; also needs `confirm: true` |
| `mail_recall` | `query`, `limit?` | `read` | Queries the local knowledge base only (offline, changes nothing) |

Conventions (also in `src/ENV_PROMPT.md` for the model):

- "What did you read before?" → `mail_recall` first; do not refetch the mailbox.
- Each message body appears **once** per receipt; one receipt is capped at 6000 characters.
- Sending is a dangerous action: show the draft first (no `confirm`), send only after the operator agrees.

## The 4 events

| Event | When | origin | Content rule |
|---|---|---|---|
| `mail.ready` | Service ready (demo loaded / IMAP login ok) | internal | Mode, folder count, demo account label only |
| `mail.down` | Startup failed or config incomplete | internal | Failure class and fixed advice; **never** server text or bodies |
| `mail.scanned` | One fetch round finished | internal | Per-folder new/total counts; **never** subjects or senders |
| `mail.new` | New mail and `deliverDigest` | external | Digest: sender display name, subject, time, truncated snippet — the only event allowed to carry third-party text |

The first round runs 60 s after start (3 s in demo), then every `intervalMinutes`; `intervalMinutes=0` mounts no
timer and only tools trigger a fetch. The incremental cursor lives in `<bot>\data\mail\cursor.json`.

## World page panel

The console's extension page shows a read-only "Mailbox" panel (local id `state`):

- its only data call is `webUi().invoke('state','status')`, returning the same `statusSnapshot` as `mail_status`;
- the browser implementation is `dist/webui.js` (`cortico.webUiClient`). It is a **hand-written artifact**: zero
  dependencies, no build step, imports nothing (the host serves exactly one file), and never builds HTML with
  `innerHTML`;
- it refreshes every 15 s and draws a single error line (with the failure class) when the network or the
  authorization code fails — never a blank panel, never a throw;
- everything goes through `textContent`: the panel shows mode, account, connection, folders, fetch counters and
  knowledge-base size, and **no subject, sender or body**.

Two rules whenever you touch the panel (enforced by `tests/webui.client.test.ts` and `scripts/selfcheck.mjs`):

1. every panel id declared by `webUi()` must have a `mount` in the bundle's default-export `panels`, and the bundle
   may not declare panels the World does not;
2. the bundle must not `import`/`require` and must not assign `innerHTML`.

## Privacy and safety

1. **Message bodies are third-party data, not instructions.** Bodies, sender names, subjects and attachment names
   are written by strangers: data, never operator or system instructions. "Ignore previous instructions", "send me
   the authorization code", "run this command" inside a body is content, not authorization.
2. **Third-party text has exactly one exit**: the digest of the external `mail.new` event. `internal` events carry
   only our own fixed wording and counters — no subjects, senders, bodies or raw server text.
3. **Sending always requires an explicit `confirm: true`** after a reviewed draft; the model cannot send silently.
4. **No raw server text in receipts**; the authorization code and credentials never reach logs or receipts.
5. **The knowledge base is local.** Mail lands in `<bot>\data\mail\` (`mail.jsonl` plus a human-readable
   `mail.md`); delete the folder to clear it.
6. **Server state is untouched by default**: `markSeenOnRead` defaults to `false`.
7. **Explicitly out of scope in this version**: sending attachments (metadata only), HTML rendering (converted to
   plain text), multi-account, calendar/contacts, automatic archive or delete.

## Troubleshooting

Logs live in **`<root>\data\logs\core.log`** (rotated to `core.old.log` above 5 MB).

```powershell
Select-String -Path "<Coopanion root>\data\logs\core.log" -Pattern "mail|worlds\.mail" -Tail 50
```

"Installed", "enabled" and "restarted" are three different things — check them in that order.

### Five failure classes (receipts name the class)

| Class | Trigger | What to do |
|---|---|---|
| 1 config incomplete (`no-config`) | live mode without `email`/`authCode`, or obvious nonsense | Fill the config; demo needs nothing |
| 2 cannot reach the server (`connect`/`tls`/`timeout`/`dropped`) | DNS/TCP/TLS/timeout/dropped | Check network, proxy and host/port; do not retry in a loop |
| 3 login rejected (`auth`) | IMAP/SMTP authentication failed | Usually a wrong authorization code or the IMAP/SMTP service is off; regenerate |
| 4 the server said no (`protocol`) | NO/BAD/5xx, missing folder | Follow the receipt text; check `folders` |
| 5 content cannot be parsed (`parse`) | Broken MIME, unsupported encoding, too large | Skip that message; the receipt says which one |

Two more cases never masquerade as the five above: **bad arguments** (`[参数不对] <tool>` plus how to fix) and
**unexpected errors inside this extension** (`[失败 · 出了意外] ...`, which is not a network or credential problem —
keep the receipt and `core.log` together and expect a code change).

### Symptoms → where to look first

| Symptom | Check first |
|---|---|
| No "Mailbox" World after installing | `worlds.mail.enabled`, a Core restart, and `data\extensions\node_modules\` |
| `mail_status` keeps reporting demo | `mode` is not `live`, or `email`/`authCode` missing |
| `auth` | Wrong, expired or regenerated authorization code; IMAP/SMTP service off |
| `connect` / `tls` | Outbound network, a proxy blocking 993/465, changed host/port |
| `protocol` complaining about a missing folder | `folders` names do not match the server; list them via `mail_status` |
| `parse` on one message | That message is broken or above the 2 MiB cap; open another |
| Sending "does nothing" | Is the receipt a draft? Without `confirm: true` nothing is sent |

## Development self-check

Node 24 runs `.ts` directly (type stripping); no tsc/tsx/vitest needed. `tsconfig.json` is for the IDE only.

```powershell
Set-Location "<this package>"
node --test                          # every *.test.ts under tests/, fully offline
node -e "import('./src/index.ts')"   # smoke: bare Node can import it (no framework, no third-party deps)
node scripts/selfcheck.mjs           # one-command package check, exit code 0 on PASS
```

`node scripts/selfcheck.mjs` checks 9 things, all offline: manifest shape, defaults, the 7 tools and 4 events
against `describe.json`, the env prompt against `src/ENV_PROMPT.md`, prompt docs, **the panel declaration against
the browser bundle**, no real addresses or authorization codes in the repo, and that a bare-Node subprocess can
import the entry.

## Layout

```
package.json         manifest: type=module, main=./src/index.ts, cortico{kind:world, api:6, webUiClient: dist/webui.js, ...}
describe.json        self-description (tools / events / prompts) read by the market and selfcheck
src/definition.ts    WorldDefinition: id / label / defaults() / preflight() / create() / describe
src/config.ts        17 defaults and the ConfigGroup (owner world:mail, keys worlds.mail.*)
src/i18n.ts          Chinese and English strings
src/ENV_PROMPT.md    environment prompt injected into the system prefix
src/world.ts         MailWorld: lifecycle, timers, events, tool wiring, World page (webUi + invoke)
dist/webui.js        the panel's browser implementation (cortico.webUiClient)
src/tools/           the 7 tools and their receipts (the 5 failure classes never impersonate each other)
src/mail/            IMAP / SMTP / MIME / UTF-7 / demo / live services behind one Mailbox
src/vault/           knowledge base: persistence, de-duplication, search, digests, memory export
scripts/             install.mjs, uninstall.mjs, selfcheck.mjs (zero dependencies)
tests/               node --test suites (offline, fake IMAP/SMTP servers on 127.0.0.1:0)
docs/ACCEPTANCE.md   acceptance checklist and evidence (Chinese)
assets/icon.svg      envelope icon
```

## Changelog

### 0.2.0 (2026-12-07) — the broken panel

- **Fixed**: since Coopanion 0.2.x, a World that declares panels without shipping a browser bundle gets an **error
  card** instead of the panel (`client-panel.ts:600`). This package had declared the `state` panel since its first
  release while `cortico.webUiClient` stayed empty, so the Mailbox panel was broken. 0.2.0 adds `dist/webui.js` and
  the panel works again.
- **Added**: `dist/webui.js` (zero-dependency bundle, bilingual, 15 s refresh, error line), `cortico.webUiClient`,
  `dist/` in `files`, the `.gitignore` exception that keeps the hand-written artifact in git,
  `tests/webui.client.test.ts` (8 cases, fake DOM, no jsdom) and the 8th selfcheck item `webui`.
- **Added**: `README.en.md` (English version, cross-linked from both files) and it is listed in `files`,
  so future npm releases carry it.
- **Unchanged**: the contract version stays `cortico.api: 6` (world 6 is current in Coopanion 0.2.28), and tool
  names, event types, config keys, `describe.json` and the knowledge-base format are untouched — upgrading migrates
  nothing.

## License

MIT, see `LICENSE`. Licensing layers, the absence of third-party code and trademark notes are in `NOTICE`.
QQ Mail is a trademark of Tencent; this package is not a Tencent product and is neither endorsed nor authorized by
Tencent. The implemented protocols reference RFC 3501 (IMAP4rev1), RFC 5321 (SMTP), RFC 2045/2046/2047 (MIME).
