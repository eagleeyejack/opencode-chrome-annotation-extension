# OpenCode Chrome Annotation

Companion Chrome extension for the [`opencode-annotate`](https://www.npmjs.com/package/opencode-annotate) package. Annotate any page in Chrome and send the screenshot, selected element metadata, and your instruction straight into your local [OpenCode](https://opencode.ai) or Claude Code session.

> Note: this project is not built by the OpenCode team or by Anthropic, and is not affiliated with either. It is a GPL-3.0 fork of [JodusNodus/opencode-chrome-annotation](https://github.com/JodusNodus/opencode-chrome-annotation) with the extension UI rebuilt as a Chrome side panel.

The plugin side (the OpenCode plugin, local HTTP server, and screenshot handling) lives in the main repo: https://github.com/eagleeyejack/opencode-chrome-annotation

## Install

### Paste this into your agent

Install the [Chrome extension](https://chromewebstore.google.com/detail/opencode-annotate/opcdjaoejpnkalealbpjabflbejpcmjh?hl=en), then paste this into OpenCode or Claude Code and it sets up its own side:

```text
Set up opencode-annotate so the opencode-annotate Chrome extension can send annotations to you.

If you are OpenCode:
1. Run `opencode --version` to see if this is OpenCode 1 or 2.
2. Add "opencode-annotate" to my global OpenCode config (~/.config/opencode/opencode.json, create it if missing). OpenCode 2 uses the "plugins" key, OpenCode 1 uses "plugin". Keep any entries already there.
3. Tell me to restart OpenCode.

If you are Claude Code:
The bridge must keep running after this chat closes. Do not start it from your own shell or as a background task in this chat: it stops when the chat ends. Set it up to start at login instead.
1. macOS: run `npx opencode-annotate@latest claude-bridge --install`. It starts the bridge now and at every login.
2. Windows (`--install` is macOS only):
   a. Run `npm install -g opencode-annotate@latest`. The bridge is `<npm root -g>/opencode-annotate/claude-bridge.mjs`.
   b. Get the full path to node.exe with `(Get-Command node).Source`.
   c. Create a Task Scheduler task for my user that runs at logon and restarts on failure, with the action `conhost.exe --headless "<node.exe path>" "<bridge path>"` so no console window stays open.
   d. Start the task now.
3. Linux: run `npm install -g opencode-annotate@latest`, then add a systemd user service that runs `<full node path> <npm root -g>/opencode-annotate/claude-bridge.mjs` with `Restart=on-failure` (pass `CLAUDE_CONFIG_DIR` if I have it set), and start it with `systemctl --user enable --now`.
4. Check the bridge answers `/status` on 127.0.0.1, on a port from 39240 to 39260, and that it runs from the login entry, not from this chat.

Then tell me to press Try again in the extension's side panel.
```

The extension's side panel has a **Copy setup prompt** button with the same text.

### Or set it up by hand

Add the plugin to your OpenCode config:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-annotate"]
}
```

On OpenCode 1, use the `"plugin"` key instead.

On OpenCode 2, sessions are closed in OpenCode itself, not from the extension.

For Claude Code (2.1.224 or later), the bridge has to run in the background, independent of any chat. On macOS this starts it now and at every login:

```bash
npx opencode-annotate@latest claude-bridge --install
```

On Windows and Linux, `--install` isn't available yet: the setup prompt above has your agent add a Task Scheduler task (Windows) or a systemd user service (Linux) instead.

Your running Claude Code chats then appear in the panel next to OpenCode ones.

Install the extension from the [Chrome Web Store](https://chromewebstore.google.com/detail/opencode-annotate/opcdjaoejpnkalealbpjabflbejpcmjh?hl=en).

<details>
<summary>Or load unpacked from source</summary>

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click **Load unpacked** and select this directory.

</details>

## How It Works

1. Start OpenCode in your project.
2. Click the extension icon. Chrome opens the OpenCode **side panel** docked beside the page, so the UI never covers the site you are annotating.
3. Pick your OpenCode session from the panel list to connect the current tab.
4. Click **Select element on page**, click any element, write your instruction, and add it to the queue.
5. Queue several annotations, then send them all at once with **Send all to OpenCode**.

The side panel is used on desktop Chrome 114+. On browsers without the Side Panel API (for example Chrome for Android), the extension falls back to the earlier in-page picker and floating pill.

### What Gets Sent

- Your written instruction.
- The current page URL and title.
- Selected element metadata such as selector, tag, text, role, aria label, and bounds.
- A cropped screenshot of the selected element.

The plugin runs a local HTTP server bound to `127.0.0.1` on ports `39240-39260`. The extension discovers active OpenCode instances over localhost and routes annotations to the session the tab is connected to. OpenCode and your Chromium browser need to be on the same localhost (not in separate containers).

## Files

- `manifest.json` - MV3 manifest, side panel registration, permissions.
- `icons/` - canonical extension icons (upstream O mark, restored 2026-09-26). Do not regenerate from promo art.
- `background.js` - service worker: session discovery, tab claims, queue store, selection sessions, messaging to the side panel and content scripts.
- `sidepanel.html` / `sidepanel.js` - the side panel UI: session picker, annotate form, and annotation queue.
- `injected/selection.js` - lightweight in-page element highlighting and selection while annotating.
- `injected/dom.js` - in-page helpers (dockable pill, picker, screenshot cropping) used by the fallback UI.

## Development

This fork develops the extension directly in this repo (the upstream plugin repo's `extension-src/` build no longer matches this fork's newer extension features).

To load it:

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click **Load unpacked** and select this directory.

After editing any file, click the reload icon on the extension card, then reload the tabs you are annotating.
