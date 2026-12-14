// sidepanel-picker.js - chat picker: session list, search, agent filter and
// project chips. Shares state, h() and render() with sidepanel.js (classic
// scripts share one global scope); loaded before it in sidepanel.html.

async function fetchSessions() {
  state.fetchingSessions = true;
  state.fetchingSessionsStarted = true;
  disarmBulkConfirm();
  render();
  try {
    const response = await sendPanelMessage({ type: "refresh_sessions" });
    if (response?.ok) {
      state.sessions = Array.isArray(response.sessions) ? response.sessions : [];
      state.sessionsContext = response.context || null;
      state.activeProject = "";
      pruneSessionSelection();
    } else {
      toast("error", response?.error || "Failed to fetch sessions");
    }
  } catch (error) {
    toast("error", error?.message || String(error));
  }
  state.fetchingSessions = false;
  state.chipFit = null;
  animateListOnce();
  scheduleEmptyPoll();
}

// A fresh OpenCode has a server but no chat until the first message. Poll
// quietly (no "Looking for chats…" flash) so the chat appears when it starts.
const EMPTY_POLL_MS = 3000;
let emptyPollTimer = 0;

function scheduleEmptyPoll() {
  clearTimeout(emptyPollTimer);
  if (state.sessionsContext?.reason !== "no-sessions" || state.sessions.length)
    return;
  emptyPollTimer = setTimeout(async () => {
    if (!document.hidden && !state.fetchingSessions) {
      try {
        const response = await sendPanelMessage({ type: "refresh_sessions" });
        if (response?.ok && Array.isArray(response.sessions) && response.sessions.length) {
          state.sessions = response.sessions;
          state.sessionsContext = response.context || null;
          animateListOnce();
        }
      } catch {}
    }
    scheduleEmptyPoll();
  }, EMPTY_POLL_MS);
}

async function connectSession(session) {
  if (state.connectingId)
    return;
  state.connectingId = session.id;
  render();
  try {
    const response = await sendPanelMessage({ type: "connect_tab_to_session", session });
    if (!response?.ok)
      toast("error", response?.error || "Failed to connect");
  } catch (error) {
    toast("error", error?.message || String(error));
  }
  state.connectingId = null;
  render();
}

async function postCloseSession(session) {
  return sendPanelMessage({
    type: "close_session",
    sessionId: session.id,
    agent: session.agent,
    baseUrl: session.baseUrl
  });
}

// Order of session ids as currently visible in the list (filtered, newest first).
// Rebuilt on every sessionsNode render; used for shift-click range selection.
let lastVisibleSessionIds = [];

function pruneSessionSelection() {
  const liveIds = new Set((state.sessions || []).map((item) => item.id));
  state.selectedSessionIds = new Set(
    [...state.selectedSessionIds].filter((id) => liveIds.has(id))
  );
  if (state.selectionAnchorId && !liveIds.has(state.selectionAnchorId))
    state.selectionAnchorId = null;
}

function disarmBulkConfirm() {
  state.confirmBulkClose = false;
  if (state.confirmBulkTimer) {
    clearTimeout(state.confirmBulkTimer);
    state.confirmBulkTimer = null;
  }
}

function armBulkConfirm() {
  state.confirmBulkClose = true;
  if (state.confirmBulkTimer)
    clearTimeout(state.confirmBulkTimer);
  state.confirmBulkTimer = setTimeout(() => {
    state.confirmBulkClose = false;
    state.confirmBulkTimer = null;
    render();
  }, 4000);
  render();
}

function toggleSessionSelected(session, event) {
  const clickedId = session.id;
  const order = lastVisibleSessionIds;
  if (event?.shiftKey && state.selectionAnchorId && order.includes(state.selectionAnchorId) && order.includes(clickedId)) {
    const [from, to] = [order.indexOf(state.selectionAnchorId), order.indexOf(clickedId)].sort((a, b) => a - b);
    for (let i = from; i <= to; i++)
      state.selectedSessionIds.add(order[i]);
  } else {
    if (state.selectedSessionIds.has(clickedId))
      state.selectedSessionIds.delete(clickedId);
    else
      state.selectedSessionIds.add(clickedId);
    state.selectionAnchorId = clickedId;
  }
  disarmBulkConfirm();
  render();
}

// Select mode swaps row clicks from "connect" to "tick" and shows the
// checkboxes and the close bar; leaving it drops the selection.
function toggleSelectMode() {
  state.selectMode = !state.selectMode;
  state.selectedSessionIds = new Set();
  state.selectionAnchorId = null;
  disarmBulkConfirm();
  render();
}

async function closeSelectedSessions() {
  const ids = [...state.selectedSessionIds];
  disarmBulkConfirm();
  const byId = new Map((state.sessions || []).map((item) => [item.id, item]));
  let closed = 0;
  let failed = 0;
  let firstError = "";
  for (const id of ids) {
    const session = byId.get(id);
    if (!session)
      continue;
    try {
      const response = await postCloseSession(session);
      if (response?.ok) {
        closed++;
        state.selectedSessionIds.delete(id);
      } else {
        failed++;
        firstError = firstError || response?.error || "";
      }
    } catch (error) {
      failed++;
      firstError = firstError || error?.message || "";
    }
  }
  if (closed && !failed)
    toast("success", closed === 1 ? "Closed 1 session" : `Closed ${closed} sessions`, 2500);
  else if (closed && failed)
    toast("error", `Closed ${closed} session${closed === 1 ? "" : "s"}, ${failed} failed`);
  else if (failed)
    toast("error", firstError || (failed === 1 ? "Failed to close 1 session" : `Failed to close ${failed} sessions`));
  if (!failed)
    state.selectMode = false;
  fetchSessions();
}

function sortedSessionGroups(sessionList) {
  const groups = [];
  const byDirectory = new Map();
  const sorted = [...(sessionList || [])].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  for (const item of sorted) {
    const dir = item.directory || "";
    let group = byDirectory.get(dir);
    if (!group) {
      group = { directory: dir, items: [] };
      byDirectory.set(dir, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  groups.sort((a, b) => (b.items[0]?.updatedAt || 0) - (a.items[0]?.updatedAt || 0));
  return groups;
}

// Rows get a staggered entrance animation only when this is armed (initial
// load, project-chip toggles) - the whole UI re-renders on every keystroke, so
// a permanent animation would flicker while typing.
function animateListOnce() {
  state.animateList = true;
  render();
  if (state.animateListTimer)
    clearTimeout(state.animateListTimer);
  state.animateListTimer = setTimeout(() => {
    state.animateList = false;
  }, 400);
}

// Claude Code chats can't be closed from here (the bridge refuses), so in
// select mode they get a spacer and are dimmed instead of a checkbox.
function sessionSelectNode(item, isSelected) {
  if (!agentOf(item.agent).closable)
    return h("span", { className: "session-select-spacer" });
  return h("input", {
    className: "session-select",
    checked: isSelected,
    attrs: { type: "checkbox", "aria-label": `Select session ${item.title || item.id}` },
    on: {
      click: (event) => toggleSessionSelected(item, event)
    }
  });
}

function sessionRowClass(item, isSelected) {
  let className = "session-row";
  if (isSelected)
    className += " selected";
  if (state.selectMode && !agentOf(item.agent).closable)
    className += " unselectable";
  if (state.animateList)
    className += " anim";
  return className;
}

function sessionRowNode(item, index, linkedId) {
  const isLinked = Boolean(linkedId) && item.id === linkedId;
  const isSelected = state.selectedSessionIds.has(item.id);
  const closable = agentOf(item.agent).closable;
  let onClick = () => connectSession(item);
  let title = "Connect this tab to this chat";
  if (state.selectMode) {
    onClick = (event) => toggleSessionSelected(item, event);
    title = closable ? "Select this chat" : `${agentLabel(item.agent)} chats can't be closed from here`;
  }
  return h("div", {
    className: sessionRowClass(item, isSelected),
    // Cap the stagger so long lists don't trickle in for seconds.
    attrs: { style: `--i:${Math.min(index, 12)}` }
  }, [
    state.selectMode ? sessionSelectNode(item, isSelected) : null,
    h("button", {
      className: "session-item",
      attrs: { type: "button", title },
      disabled: Boolean(state.connectingId) || (state.selectMode && !closable),
      on: { click: onClick }
    }, [
      h("div", { className: "row" }, [
        h("div", { className: "session-name grow", text: item.title || item.id }),
        isLinked ? h("span", { className: "linked-chip", text: "Linked" }) : null,
        state.connectingId === item.id ? h("span", { className: "session-date", text: "Connecting…" }) : null,
        h("span", { className: "session-date", text: formatRelative(item.updatedAt) })
      ]),
      h("div", { className: "session-meta" }, item.directory
        ? [
          agentGlyph(item.agent),
          h("span", {
            className: "project-dot",
            attrs: { style: `--dot:${projectHue(item.directory)}`, "aria-hidden": "true" }
          }),
          h("span", {
            className: "project-name",
            text: projectNameFor(item.directory),
            attrs: { title: item.directory }
          })
        ]
        : [
          agentGlyph(item.agent),
          h("span", {
            className: "project-name",
            text: agentLabel(item.agent),
            attrs: { title: agentLabel(item.agent) }
          })
        ])
    ])
  ]);
}

function selectToggleNode() {
  const hasClosable = (state.sessions || []).some((item) => agentOf(item.agent).closable);
  if (!hasClosable && !state.selectMode)
    return null;
  return h("button", {
    className: `btn small${state.selectMode ? " primary" : ""}`,
    text: state.selectMode ? "Done" : "Select",
    attrs: { type: "button", "aria-pressed": String(state.selectMode), title: state.selectMode ? "Leave select mode" : "Select chats to close" },
    on: { click: toggleSelectMode }
  });
}

function bulkBarNode() {
  const count = state.selectedSessionIds.size;
  const isBulkConfirming = state.confirmBulkClose;
  let label = `Close ${count}`;
  if (isBulkConfirming)
    label = "Confirm?";
  return h("div", { className: "bulk-bar" }, [
    h("span", { className: "bulk-count", text: count ? `${count} selected` : "Tick the chats to close" }),
    h("button", {
      className: `btn small${isBulkConfirming ? " confirm" : ""}`,
      text: label,
      disabled: !count,
      attrs: { type: "button", "aria-label": `Close ${count} selected chat${count === 1 ? "" : "s"}`, title: isBulkConfirming ? "Click again to close" : "Close selected chats" },
      on: {
        click: () => {
          if (isBulkConfirming) {
            closeSelectedSessions();
            return;
          }
          armBulkConfirm();
        }
      }
    })
  ]);
}

function pickerFooterNode() {
  const version = extensionVersionLabel();
  return h("div", { className: "picker-footer" }, [
    h("button", {
      className: "btn small ghost",
      attrs: { type: "button", title: "Settings and diagnostics" },
      on: { click: openSettings }
    }, [icon("settings", 13), h("span", { text: "Settings" })]),
    version ? h("span", { className: "picker-version", text: `v${version}` }) : null
  ]);
}

function sessionsNode() {
  const root = h("div", { className: "section picker-root" });
  root.appendChild(h("div", { className: "header" }, [
    h("div", { className: "row" }, [
      h("img", { attrs: { src: "icons/icon48.png", alt: "", class: "logo" } }),
      h("div", { className: "title", text: "Connect this tab to a chat" })
    ]),
    h("div", { className: "row" }, [
      selectToggleNode(),
      h("button", {
        className: "icon-btn",
        attrs: { type: "button", "aria-label": "Refresh chat list", title: "Refresh chat list" },
        on: { click: fetchSessions }
      }, [icon("refresh")])
    ])
  ]));
  if (state.sessionsContext?.bridgeUpdate?.outdated && !state.bridgeBannerDismissed)
    root.appendChild(bridgeUpdateBannerNode());
  if (!state.fetchingSessionsStarted || state.fetchingSessions) {
    root.appendChild(h("div", { className: "hint", text: "Looking for chats…", attrs: { role: "status" } }));
    root.appendChild(pickerFooterNode());
    return root;
  }
  if (!Array.isArray(state.sessions) || !state.sessions.length) {
    root.appendChild(emptyStateNode());
    root.appendChild(pickerFooterNode());
    return root;
  }
  const rawSessions = state.sessions || [];
  const sessions = state.agentFilter
    ? rawSessions.filter((item) => (item.agent || "opencode") === state.agentFilter)
    : rawSessions;
  const groups = sortedSessionGroups(sessions);
  const projectGroups = groups.filter((group) => group.directory);
  if (state.activeProject && !projectGroups.some((group) => group.directory === state.activeProject))
    state.activeProject = "";
  const query = state.searchQuery.trim().toLowerCase();
  const searching = query.length > 0;
  const matches = (item) => !query
    || `${item.title || ""} ${item.directory || ""}`.toLowerCase().includes(query);
  const rows = sessions
    .filter((item) => !state.activeProject || (item.directory || "") === state.activeProject)
    .filter(matches)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  const searchRow = h("div", { className: "row" }, [
    (() => {
      const searchInput = h("input", {
        className: "search grow",
        attrs: { type: "text", placeholder: "Search chats…", "aria-label": "Search chats", spellcheck: "false", autocomplete: "off" }
      });
      searchInput.value = state.searchQuery;
      searchInput.addEventListener("input", () => {
        state.searchQuery = searchInput.value;
        render();
      });
      return searchInput;
    })(),
    h("div", {
      className: "agent-tabs",
      attrs: { role: "group", "aria-label": "Filter chats by agent" }
    }, [
      { value: "", label: "All chats" },
      { value: "antigravity", label: "Antigravity chats" },
      { value: "claude-code", label: "Claude Code chats" },
      { value: "opencode", label: "OpenCode chats" }
    ].map((tab) => h("button", {
      className: `agent-tab${state.agentFilter === tab.value ? " active" : ""}`,
      attrs: { type: "button", "aria-pressed": String(state.agentFilter === tab.value), "aria-label": tab.label, title: tab.label },
      on: {
        click: () => {
          state.agentFilter = tab.value;
          state.activeProject = "";
          state.chipFit = null;
          animateListOnce();
        }
      }
    }, [agentTabContent(tab.value)])))
  ]);
  root.appendChild(searchRow);
  if (state.agentFilter && !sessions.length) {
    const connected = state.sessionsContext?.connectedAgents;
    if (Array.isArray(connected) && !connected.includes(state.agentFilter)) {
      root.appendChild(agentSetupCardNode(state.agentFilter));
      root.appendChild(pickerFooterNode());
      return root;
    }
    root.appendChild(h("div", {
      className: "hint",
      attrs: { role: "status" },
      text: `No ${agentLabel(state.agentFilter)} chats are running right now.`
    }));
    root.appendChild(pickerFooterNode());
    return root;
  }
  if (groups.length > 1 && projectGroups.length > 0) {
    // Collapsed: All + the latest projects on one auto-fitted line, with a
    // "+N projects" toggle pinned right. Expanded: the line keeps the latest
    // projects and the remaining ones flow beneath it.
    const showAllChips = state.showAllProjects || searching;
    const chipDefs = [{ label: `All (${sessions.length})`, value: "" }].concat(projectGroups.map((group) => ({
      label: `${projectNameFor(group.directory)} (${group.items.length})`,
      value: group.directory
    })));
    const maxProjects = state.chipFit == null ? 3 : state.chipFit;
    let headDefs = chipDefs.slice(0, 1 + Math.min(3, projectGroups.length));
    if (!showAllChips && projectGroups.length > maxProjects)
      headDefs = chipDefs.slice(0, 1 + maxProjects);
    if (state.activeProject && !headDefs.some((def) => def.value === state.activeProject)) {
      const activeDef = chipDefs.find((def) => def.value === state.activeProject);
      if (activeDef)
        headDefs.push(activeDef);
    }
    const tailDefs = chipDefs.filter((def) => def.value && !headDefs.includes(def));
    const chipFor = (def) => h("button", {
      className: `chip${state.activeProject === def.value ? " active" : ""}`,
      attrs: { type: "button", "aria-pressed": state.activeProject === def.value },
      on: {
        click: () => {
          state.activeProject = def.value;
          state.chipFit = null;
          render();
        }
      }
    }, [
      def.value
        ? h("span", { className: "project-dot", attrs: { style: `--dot:${projectHue(def.value)}`, "aria-hidden": "true" } })
        : null,
      h("span", { text: def.label })
    ]);
    const chipsWrap = h("div", { className: "chips-wrap" });
    let chipsClass = "chips";
    if (showAllChips)
      chipsClass += " expanded";
    else if (maxProjects === 1)
      chipsClass += " single";
    const chipsRow = h("div", { className: chipsClass });
    for (const def of headDefs)
      chipsRow.appendChild(chipFor(def));
    chipsWrap.appendChild(chipsRow);
    if (tailDefs.length || showAllChips) {
      chipsWrap.appendChild(h("button", {
        className: "chip toggle",
        text: showAllChips ? "Fewer" : `+${tailDefs.length} project${tailDefs.length === 1 ? "" : "s"}`,
        attrs: { type: "button", "aria-expanded": String(showAllChips), "aria-label": showAllChips ? "Show recent projects only" : "Show all projects" },
        on: {
          click: () => {
            state.showAllProjects = !state.showAllProjects;
            state.chipFit = null;
            animateChipsOnce();
          }
        }
      }));
    }
    root.appendChild(chipsWrap);
    if (showAllChips && tailDefs.length) {
      const moreRow = h("div", { className: `chips-more${state.animateChips ? " anim" : ""}` });
      for (const def of tailDefs)
        moreRow.appendChild(chipFor(def));
      root.appendChild(moreRow);
    }
  }
  const linkedId = state.claim?.sessionId || null;
  lastVisibleSessionIds = rows.filter((item) => agentOf(item.agent).closable).map((item) => item.id);
  if (state.selectMode)
    root.appendChild(bulkBarNode());
  const listContainer = h("div", { className: "list" });
  if (searching) {
    root.appendChild(h("div", { className: "results-row" }, [
      h("span", { className: "results-label", text: "Results" }),
      h("span", { className: "results-count" }, [
        h("span", { text: rows.length ? `${rows.length} of ${sessions.length}` : "No matches" }),
        h("button", {
          className: "icon-btn search-clear",
          text: "×",
          attrs: { type: "button", "aria-label": "Clear search" },
          on: {
            click: () => {
              state.searchQuery = "";
              render();
              document.querySelector(".search")?.focus();
            }
          }
        })
      ])
    ]));
  }
  rows.forEach((item, index) => listContainer.appendChild(sessionRowNode(item, index, linkedId)));
  root.appendChild(listContainer);
  root.appendChild(pickerFooterNode());
  return root;
}

function agentTabContent(value) {
  if (!value)
    return h("span", { text: "All" });
  return brandIcon(agentOf(value).icon, 14);
}

// Pasted into OpenCode, Claude Code, or Antigravity so the agent sets up its own side.
// Keep in step with the "Paste this into your agent" block in both READMEs.
const BRIDGE_UPDATE_COMMAND = "npx opencode-annotate@latest bridge --install";

const OPENCODE_SETUP_PROMPT = `Set up opencode-annotate so the opencode-annotate Chrome extension can send annotations to OpenCode.

1. Run \`opencode --version\` to see if this is OpenCode 1 or 2.
2. Add "opencode-annotate" to my global OpenCode config (~/.config/opencode/opencode.json, create it if missing). OpenCode 2 uses the "plugins" key, OpenCode 1 uses "plugin". Keep any entries already there.
3. Tell me to restart OpenCode, then press Try again in the extension's side panel.`;

function bridgeSetupPrompt(agent) {
  return `Set up the opencode-annotate unified bridge so the Chrome extension can send annotations to ${agentLabel(agent)} (and any other local agents).

The bridge must keep running after this chat closes. Do not start it from your own shell or as a background task in this chat: it stops when the chat ends.
1. Run \`${BRIDGE_UPDATE_COMMAND}\`. On macOS, Windows and Linux it starts the unified bridge in the background now and at every login (and replaces any older per-agent bridges).
2. If that fails (for example Linux without systemd), tell me why and ask me to run \`npx opencode-annotate@latest bridge\` from my login scripts.
3. Check the bridge answers \`/status\` on 127.0.0.1, on a port from 39240 to 39260.

Then tell me to press Try again in the extension's side panel.`;
}

function agentSetupPrompt(agent) {
  return agent === "opencode" ? OPENCODE_SETUP_PROMPT : bridgeSetupPrompt(agent);
}

const SETUP_PROMPT = `Set up opencode-annotate so the opencode-annotate Chrome extension can send annotations to you.

If you are OpenCode:
1. Run \`opencode --version\` to see if this is OpenCode 1 or 2.
2. Add "opencode-annotate" to my global OpenCode config (~/.config/opencode/opencode.json, create it if missing). OpenCode 2 uses the "plugins" key, OpenCode 1 uses "plugin". Keep any entries already there.
3. Tell me to restart OpenCode.

If you are Claude Code or Antigravity:
The bridge must keep running after this chat closes. Do not start it from your own shell or as a background task in this chat: it stops when the chat ends.
1. Run \`${BRIDGE_UPDATE_COMMAND}\`. On macOS, Windows and Linux it starts the unified bridge (covering both Claude Code and Antigravity) in the background now and at every login.
2. If that fails (for example Linux without systemd), tell me why and ask me to run \`npx opencode-annotate@latest bridge\` from my login scripts.
3. Check the bridge answers \`/status\` on 127.0.0.1, on a port from 39240 to 39260.

Then tell me to press Try again in the extension's side panel.`;

async function copySetupPrompt(promptText = SETUP_PROMPT, label = "OpenCode, Claude Code, or Antigravity") {
  try {
    await copyTextToClipboard(promptText);
    toast("success", `Copied. Paste it into ${label}`);
  } catch (error) {
    toast("error", error?.message || String(error));
  }
}

async function copyBridgeUpdateCommand() {
  try {
    await copyTextToClipboard(BRIDGE_UPDATE_COMMAND);
    toast("success", "Copied. Run it in your terminal, then press Refresh");
  } catch (error) {
    toast("error", error?.message || String(error));
  }
}

function bridgeUpdateBannerNode() {
  return h("div", { className: "update-banner", attrs: { role: "status" } }, [
    h("div", { className: "row" }, [
      h("div", { className: "update-banner-text grow" }, [
        h("div", { className: "update-banner-title", text: "Bridge update available" }),
        h("div", {
          className: "update-banner-sub",
          text: "Switch to the unified bridge once for Claude Code and Antigravity."
        })
      ]),
      h("button", {
        className: "icon-btn",
        text: "×",
        attrs: { type: "button", "aria-label": "Dismiss update notice", title: "Dismiss" },
        on: {
          click: () => {
            state.bridgeBannerDismissed = true;
            render();
          }
        }
      })
    ]),
    h("div", { className: "update-banner-actions" }, [
      h("button", {
        className: "btn small primary",
        text: "Copy update command",
        attrs: { type: "button" },
        on: { click: copyBridgeUpdateCommand }
      }),
      h("button", {
        className: "btn small",
        text: "Refresh",
        attrs: { type: "button" },
        on: { click: fetchSessions }
      })
    ])
  ]);
}

function agentSetupCardNode(agent) {
  const name = agentLabel(agent);
  const text = agent === "opencode"
    ? "Add the opencode-annotate plugin to your OpenCode config and restart OpenCode."
    : `Install the unified bridge once so ${name} (and other local agents) appear here.`;
  return h("div", { className: "agent-setup-card", attrs: { role: "status" } }, [
    h("div", { className: "row" }, [
      agentGlyph(agent, 16),
      h("div", { className: "empty-title", text: `${name} isn't connected yet`, style: { marginBottom: "0" } })
    ]),
    h("p", { className: "empty-text", text }),
    h("div", { className: "row end" }, [
      h("button", {
        className: "btn small primary",
        text: "Copy setup prompt",
        attrs: { type: "button" },
        on: { click: () => copySetupPrompt(agentSetupPrompt(agent), name) }
      }),
      h("button", {
        className: "btn small",
        text: "Try again",
        attrs: { type: "button" },
        on: { click: fetchSessions }
      })
    ])
  ]);
}

function emptyStateNode() {
  const reason = state.sessionsContext?.reason;
  const content = reason === "no-sessions"
    ? {
      title: "No chats yet",
      text: "Your agent is connected, but it has no chat to link to yet. This list updates on its own.",
      steps: [
        "Send a message in OpenCode, Claude Code, or Antigravity to start a chat",
        "It appears here within a few seconds"
      ]
    }
    : {
      title: "Connect your coding agent",
      text: "One-time setup — nothing is listening on ports 39240–39260 yet. Your agent can set itself up:",
      steps: [
        "Press Copy setup prompt",
        "Paste it into OpenCode, Claude Code, or Antigravity",
        "When it's done, press Try again"
      ],
      action: h("button", {
        className: "btn primary",
        text: "Copy setup prompt",
        attrs: { type: "button" },
        on: { click: () => copySetupPrompt() }
      })
    };
  return h("div", {}, [
    h("div", { className: "empty-icon" }, [icon("plug", 16)]),
    h("div", { className: "empty-title", text: content.title }),
    h("p", { className: "empty-text", text: content.text }),
    h("ol", { className: "empty-list" }, content.steps.map((step) => h("li", { text: step }))),
    h("div", { className: "row end" }, [
      ...(content.action ? [content.action] : []),
      h("button", {
        className: "btn",
        text: "Try again",
        attrs: { type: "button" },
        on: { click: fetchSessions }
      })
    ])
  ]);
}

function animateChipsOnce() {
  state.animateChips = true;
  render();
  if (state.animateChipsTimer)
    clearTimeout(state.animateChipsTimer);
  state.animateChipsTimer = setTimeout(() => {
    state.animateChips = false;
  }, 400);
}

// Collapsed chips: show as many of the latest projects (up to 3) as fit on one
// line beside the toggle. Measures the rendered chips once and re-renders at
// most once; chipFit is reset to null by anything that changes the chips.
function fitProjectChips() {
  if (state.chipFit != null)
    return;
  const row = document.querySelector(".chips:not(.expanded)");
  if (!row)
    return;
  state.chipFit = 3;
  if (row.scrollWidth <= row.clientWidth + 1)
    return;
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  const [allChip, ...projectChips] = row.children;
  let used = allChip.offsetWidth;
  let fit = 0;
  for (const chip of projectChips) {
    used += gap + chip.offsetWidth;
    if (used > row.clientWidth)
      break;
    fit++;
  }
  state.chipFit = Math.max(1, fit);
  render();
}
