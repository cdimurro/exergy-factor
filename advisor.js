(function () {
  "use strict";

  const DEFAULT_API_BASE = "https://exergy-factor-api.onrender.com";
  const STORAGE_CHATS = "ef_advisor_chats_v1";
  const STORAGE_SETTINGS = "ef_advisor_settings_v1";
  const MAX_ATTACHMENTS = 8;
  const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024;

  const ICONS = {
    copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
    share: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>`,
    edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
    regen: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
    download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    chevron: `<svg class="thinking-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`,
    send: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>`,
    stop: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>`,
    sparkle: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 2.5L13.65 8.35L19.5 10L13.65 11.65L12 17.5L10.35 11.65L4.5 10L10.35 8.35L12 2.5Z" fill="currentColor"/><path d="M19 14.5L19.8 17.2L22.5 18L19.8 18.8L19 21.5L18.2 18.8L15.5 18L18.2 17.2L19 14.5Z" fill="currentColor" opacity="0.65"/></svg>`,
    chatEmpty: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  };

  const state = {
    chats: [],
    activeChatId: null,
    pendingAttachments: [],
    artifactsByName: new Map(),
    workspaceByChat: new Map(),
    settings: {
      reasoningEffort: "low",
    },
    streaming: false,
    abortController: null,
  };

  const els = {};
  let toastTimer = null;

  function resolveApiBase() {
    if (window.__ADVISOR_API_BASE__) return String(window.__ADVISOR_API_BASE__).replace(/\/$/, "");
    const params = new URLSearchParams(window.location.search);
    const paramApi = params.get("api");
    if (paramApi && /^https?:\/\//i.test(paramApi)) return paramApi.replace(/\/$/, "");
    return DEFAULT_API_BASE;
  }

  function uid() {
    return "c_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  function formatBytes(bytes) {
    const n = Number(bytes || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
    }, 2200);
  }

  function loadState() {
    try {
      const savedChats = JSON.parse(localStorage.getItem(STORAGE_CHATS) || "[]");
      if (Array.isArray(savedChats)) {
        state.chats = savedChats;
        for (const c of state.chats) {
          for (const m of c.messages || []) {
            m.thinkingOpen = false;
            m.streaming = false;
            for (const a of m.artifacts || []) {
              if (a && a.filename && a.content_base64) {
                state.artifactsByName.set(a.filename, a);
              }
            }
          }
        }
      }
    } catch (_) {
      state.chats = [];
    }
    try {
      const savedSettings = JSON.parse(localStorage.getItem(STORAGE_SETTINGS) || "{}");
      if (savedSettings && typeof savedSettings === "object") {
        if (["low", "medium", "high"].includes(savedSettings.reasoningEffort)) {
          state.settings.reasoningEffort = savedSettings.reasoningEffort;
        }
      }
    } catch (_) {
      // ignore storage errors
    }
    if (state.chats.length > 0) {
      state.activeChatId = state.chats[0].id;
    }
  }

  function saveChats() {
    try {
      const serializable = state.chats.slice(0, 40).map((c) => ({
        ...c,
        messages: (c.messages || []).map((m) => ({
          ...m,
          thinkingOpen: false,
          streaming: false,
          artifacts: (m.artifacts || []).map((a) =>
            a && a.content_base64 && a.content_base64.length > 350_000
              ? { ...a, content_base64: "" }
              : a
          ),
        })),
      }));
      localStorage.setItem(STORAGE_CHATS, JSON.stringify(serializable));
    } catch (_) {
      // ignore quota errors
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(state.settings));
    } catch (_) {
      // ignore storage errors
    }
  }

  function activeChat() {
    return state.chats.find((c) => c.id === state.activeChatId) || null;
  }

  function createNewChat(switchImmediately = true) {
    const chat = {
      id: uid(),
      title: "New conversation",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
    };
    state.chats.unshift(chat);
    if (switchImmediately) state.activeChatId = chat.id;
    state.pendingAttachments = [];
    renderPendingAttachments();
    saveChats();
    renderSidebar();
    renderMessages();
    if (els.input) els.input.focus();
    return chat;
  }

  function deleteChat(chatId) {
    state.chats = state.chats.filter((c) => c.id !== chatId);
    state.workspaceByChat.delete(chatId);
    if (state.activeChatId === chatId) {
      state.activeChatId = state.chats.length ? state.chats[0].id : null;
    }
    saveChats();
    renderSidebar();
    renderMessages();
  }

  function renderSidebar() {
    if (!els.chatList) return;
    if (state.chats.length === 0) {
      els.chatList.innerHTML = `<div class="chat-list-empty">${ICONS.chatEmpty}<span>Your conversations will appear here.</span></div>`;
      return;
    }
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;
    els.chatList.innerHTML = state.chats
      .map((chat) => {
        const isActive = chat.id === state.activeChatId;
        return `<div class="chat-list-item${isActive ? " active" : ""}">
          <button type="button" class="chat-select-btn" data-chat-id="${esc(chat.id)}" title="${esc(chat.title)}">${esc(chat.title)}</button>
          <button type="button" class="chat-delete-btn" data-delete-chat="${esc(chat.id)}" aria-label="Delete conversation">&times;</button>
        </div>`;
      })
      .join("");
  }

  function syncSidebarToggleTooltip() {
    if (!els.sidebarToggle || !els.shell) return;
    const isMobile = window.innerWidth <= 900;
    const isVisible = isMobile
      ? els.shell.classList.contains("mobile-sidebar-open")
      : !els.shell.classList.contains("sidebar-collapsed");
    const label = isVisible ? "Hide sidebar" : "Show sidebar";
    els.sidebarToggle.setAttribute("aria-label", label);
    els.sidebarToggle.setAttribute("data-tooltip", label);
  }

  function renderPendingAttachments() {
    if (!els.pendingList) return;
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;
    els.pendingList.innerHTML = state.pendingAttachments
      .map(
        (att, idx) => `<span class="pending-chip">
          <span class="pending-chip-name" title="${esc(att.name)}">${esc(att.name)}</span>
          <span class="pending-chip-size">${esc(formatBytes(att.size_bytes))}</span>
          <button type="button" class="pending-chip-remove" data-remove-att="${idx}" aria-label="Remove attachment">&times;</button>
        </span>`
      )
      .join("");
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const comma = dataUrl.indexOf(",");
        resolve(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
      };
      reader.onerror = () => reject(reader.error || new Error("Failed to read file"));
      reader.readAsDataURL(file);
    });
  }

  async function addFiles(fileList) {
    const files = Array.from(fileList || []);
    for (const file of files) {
      if (state.pendingAttachments.length >= MAX_ATTACHMENTS) {
        showToast(`Maximum ${MAX_ATTACHMENTS} files per message`);
        break;
      }
      if (file.size > MAX_SINGLE_FILE_BYTES) {
        showToast(`${file.name} exceeds 10 MB limit`);
        continue;
      }
      try {
        const content_base64 = await readFileAsBase64(file);
        state.pendingAttachments.push({
          name: file.name,
          mime_type: file.type || "application/octet-stream",
          size_bytes: file.size,
          content_base64,
        });
      } catch (_) {
        showToast(`Could not read ${file.name}`);
      }
    }
    renderPendingAttachments();
  }

  function downloadArtifactByFilename(filename) {
    const art = state.artifactsByName.get(filename);
    if (!art || !art.content_base64) {
      showToast(`File "${filename}" is not available in this session.`);
      return;
    }
    const binStr = atob(art.content_base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i += 1) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: art.mime_type || "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = art.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderToolCard(tc) {
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;
    const statusClass = tc.status === "running" ? "running" : tc.ok ? "ok" : "fail";
    const icon = tc.status === "running" ? "⋯" : tc.ok ? "✓" : "!";
    const layerClass = `layer-${esc(tc.layer || "standard")}`;
    const duration = tc.duration_ms != null ? ` · ${tc.duration_ms} ms` : "";
    const summaryText = tc.status === "running" ? "Running..." : `${tc.summary || "Done"}${duration}`;
    const argsJson = JSON.stringify(tc.arguments || {}, null, 2);
    const resultJson = tc.result != null ? JSON.stringify(tc.result, null, 2) : "Waiting for output...";
    return `<details class="tool-card-item ${statusClass}">
      <summary>
        <span class="tool-state-icon" aria-hidden="true">${icon}</span>
        <span class="tool-layer-pill ${layerClass}">${esc(tc.layer_badge || "Tool")}</span>
        <span class="tool-name-code">${esc(tc.name)}</span>
        <span class="tool-summary-text">${esc(summaryText)}</span>
      </summary>
      <div class="tool-detail-body">
        <div class="tool-detail-label">Arguments</div>
        <pre>${esc(argsJson)}</pre>
        <div class="tool-detail-label">Output</div>
        <pre>${esc(resultJson)}</pre>
      </div>
    </details>`;
  }

  function renderThinkingTrace(msg, idx) {
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;
    const hasTools = Array.isArray(msg.tools) && msg.tools.length > 0;
    const anyToolRunning = hasTools && msg.tools.some((t) => t.status === "running");
    const hasReasoning = Boolean(msg.reasoning && msg.reasoning.trim());
    const isThinkingActive = Boolean(msg.streaming && (!msg.content || anyToolRunning));

    if (!isThinkingActive && !hasReasoning && !hasTools) {
      return "";
    }

    const isOpen = Boolean(msg.thinkingOpen);
    const classes = ["thinking-trace"];
    if (isThinkingActive) classes.push("is-active");
    if (isOpen) classes.push("is-open");

    let labelHtml;
    if (isThinkingActive) {
      labelHtml = `<span class="thinking-label">Thinking<span class="thinking-dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span></span>`;
    } else if (msg.thinkingDurationSec != null && msg.thinkingDurationSec >= 1) {
      labelHtml = `<span class="thinking-label">Thought for ${esc(String(msg.thinkingDurationSec))}s</span>`;
    } else {
      labelHtml = `<span class="thinking-label">Thought</span>`;
    }

    const reasoningHtml = hasReasoning
      ? `<p class="thinking-text">${esc(msg.reasoning)}${isThinkingActive ? `<span class="typing-cursor" aria-hidden="true"></span>` : ""}</p>`
      : isThinkingActive && !hasTools
        ? `<p class="thinking-text thinking-placeholder">Analyzing request...</p>`
        : "";

    const toolsHtml = hasTools
      ? `<div class="tool-trace-list">${msg.tools.map(renderToolCard).join("")}</div>`
      : "";

    return `<div class="${classes.join(" ")}" data-thinking-block="${idx}">
      <button type="button" class="thinking-toggle" data-toggle-thinking="${idx}" aria-expanded="${isOpen ? "true" : "false"}">
        <span class="thinking-indicator" aria-hidden="true"></span>
        ${labelHtml}
        ${ICONS.chevron}
      </button>
      <div class="thinking-body" data-thinking-body="${idx}">
        ${reasoningHtml}
        ${toolsHtml}
      </div>
    </div>`;
  }

  function renderArtifactCards(artifacts) {
    if (!Array.isArray(artifacts) || !artifacts.length) return "";
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;
    return `<div class="artifact-list">${artifacts
      .map((art) => {
        const ext = (art.filename.split(".").pop() || "FILE").slice(0, 5);
        return `<div class="artifact-card">
          <span class="artifact-ext-badge">${esc(ext)}</span>
          <div class="artifact-info">
            <span class="artifact-name" title="${esc(art.filename)}">${esc(art.filename)}</span>
            <span class="artifact-meta">${esc(formatBytes(art.size_bytes))}</span>
          </div>
          <button type="button" class="artifact-dl-btn" data-download-artifact="${esc(art.filename)}">${ICONS.download}<span>Download</span></button>
        </div>`;
      })
      .join("")}</div>`;
  }

  function renderAssistantMessage(msg, idx, isLast) {
    const md = window.EXERGY_ADVISOR_MD;
    const esc = md.escapeHtml;
    const thinkingHtml = renderThinkingTrace(msg, idx);
    const rendered = md.renderMarkdown(msg.content || "");
    const showAnswerCursor = Boolean(msg.streaming && msg.content);
    const cursor = showAnswerCursor ? `<span class="typing-cursor" aria-hidden="true"></span>` : "";
    const artifactsHtml = renderArtifactCards(msg.artifacts);
    const errorHtml = msg.error
      ? `<div class="msg-error-banner">${esc(msg.error)}</div>`
      : "";
    const actionsHtml = !msg.streaming
      ? `<div class="msg-actions">
          <button type="button" class="msg-icon-btn" data-copy-msg="${idx}" aria-label="Copy" data-tooltip="Copy">${ICONS.copy}</button>
          <button type="button" class="msg-icon-btn" data-share-msg="${idx}" aria-label="Share" data-tooltip="Share">${ICONS.share}</button>
          ${isLast ? `<button type="button" class="msg-icon-btn" data-regen-msg="1" aria-label="Regenerate" data-tooltip="Regenerate">${ICONS.regen}</button>` : ""}
        </div>`
      : "";

    return `<article class="msg-row assistant" data-msg-index="${idx}">
      <div class="msg-assistant">
        <div class="msg-assistant-head">
          <span class="msg-assistant-avatar" aria-hidden="true">${ICONS.sparkle}</span>
          <span class="msg-assistant-name">Energy Advisor</span>
        </div>
        ${thinkingHtml}
        <div class="msg-markdown">${rendered}${cursor}</div>
        ${artifactsHtml}
        ${errorHtml}
        ${actionsHtml}
      </div>
    </article>`;
  }

  function renderMessages(forceScroll = false) {
    if (!els.chatContainer || !els.stage) return;
    const chat = activeChat();
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;
    const isEmpty = !chat || chat.messages.length === 0;

    els.stage.classList.toggle("is-empty", isEmpty);

    if (isEmpty) {
      els.chatContainer.innerHTML = `<div class="empty-hero">
        <span class="empty-kicker"><span class="empty-kicker-dot" aria-hidden="true"></span><span>Exergy Lab · Deterministic Energy Intelligence</span></span>
        <h1 class="empty-heading"><span>Energy Advisor</span><span class="empty-ai-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 2.5L13.65 8.35L19.5 10L13.65 11.65L12 17.5L10.35 11.65L4.5 10L10.35 8.35L12 2.5Z" fill="currentColor"/><path d="M19 14.5L19.8 17.2L22.5 18L19.8 18.8L19 21.5L18.2 18.8L15.5 18L18.2 17.2L19 14.5Z" fill="currentColor" opacity="0.55"/></svg></span></h1>
        <p class="empty-subtitle">Designed to answer energy questions, including economics, environmental and policy related questions.</p>
      </div>`;
      return;
    }

    els.chatContainer.innerHTML = chat.messages
      .map((msg, idx) => {
        if (msg.role === "user") {
          const filesHtml =
            Array.isArray(msg.attachments) && msg.attachments.length
              ? `<div class="msg-user-files">${msg.attachments
                  .map(
                    (f) =>
                      `<span class="file-chip-sent">${esc(f.name)} · ${esc(formatBytes(f.size_bytes))}</span>`
                  )
                  .join("")}</div>`
              : "";
          return `<article class="msg-row user" data-msg-index="${idx}">
            ${filesHtml}
            <div class="msg-bubble-user">${esc(msg.content)}</div>
            <div class="msg-actions">
              <button type="button" class="msg-icon-btn" data-copy-msg="${idx}" aria-label="Copy" data-tooltip="Copy">${ICONS.copy}</button>
              <button type="button" class="msg-icon-btn" data-share-msg="${idx}" aria-label="Share" data-tooltip="Share">${ICONS.share}</button>
              <button type="button" class="msg-icon-btn" data-edit-msg="${idx}" aria-label="Edit" data-tooltip="Edit">${ICONS.edit}</button>
            </div>
          </article>`;
        }
        return renderAssistantMessage(msg, idx, idx === chat.messages.length - 1);
      })
      .join("");

    // Keep any open live thinking trace scrolled to the latest streamed line.
    if (state.streaming) {
      const openBodies = els.chatContainer.querySelectorAll(".thinking-trace.is-open .thinking-body");
      openBodies.forEach((body) => {
        body.scrollTop = body.scrollHeight;
      });
    }

    if (forceScroll || isNearBottom()) {
      els.chatScroll.scrollTop = els.chatScroll.scrollHeight;
    }
  }

  function isNearBottom() {
    if (!els.chatScroll) return true;
    const gap = els.chatScroll.scrollHeight - els.chatScroll.scrollTop - els.chatScroll.clientHeight;
    return gap < 140;
  }

  function setStreamingUI(active) {
    state.streaming = active;
    if (!els.sendBtn) return;
    if (active) {
      els.sendBtn.innerHTML = ICONS.stop;
      els.sendBtn.setAttribute("aria-label", "Stop generating");
      els.sendBtn.setAttribute("data-tooltip", "Stop");
      els.sendBtn.classList.add("stop-mode");
      els.sendBtn.type = "button";
    } else {
      els.sendBtn.innerHTML = ICONS.send;
      els.sendBtn.setAttribute("aria-label", "Send message");
      els.sendBtn.setAttribute("data-tooltip", "Send");
      els.sendBtn.classList.remove("stop-mode");
      els.sendBtn.type = "submit";
    }
  }

  function autoResizeInput() {
    if (!els.input) return;
    els.input.rows = 3;
    const next = Math.min(els.input.scrollHeight, 240);
    els.input.rows = next > 84 ? Math.min(9, Math.max(3, Math.ceil(next / 26))) : 3;
  }

  async function sendPrompt(rawText) {
    const text = String(rawText || "").trim();
    const attached = state.pendingAttachments.slice();
    if ((!text && attached.length === 0) || state.streaming) return;

    const finalText = text || `Please analyze the attached file(s): ${attached.map((a) => a.name).join(", ")}`;

    let chat = activeChat();
    if (!chat) {
      chat = createNewChat(true);
    }
    if (chat.messages.length === 0) {
      chat.title = finalText.length > 48 ? finalText.slice(0, 48).trim() + "…" : finalText;
    }

    chat.messages.push({
      role: "user",
      content: finalText,
      attachments: attached.map((a) => ({
        name: a.name,
        mime_type: a.mime_type,
        size_bytes: a.size_bytes,
      })),
    });
    chat.updatedAt = Date.now();
    state.pendingAttachments = [];
    renderPendingAttachments();
    saveChats();
    renderSidebar();
    if (els.input) {
      els.input.value = "";
      els.input.rows = 3;
    }
    await runAssistantCompletion(chat, attached);
  }

  async function runAssistantCompletion(chat, turnAttachments = []) {
    const payloadMessages = chat.messages
      .filter((m) => (m.role === "user" || m.role === "assistant") && m.content && !m.error)
      .map((m) => ({ role: m.role, content: m.content }));

    const priorWorkspace = state.workspaceByChat.get(chat.id) || [];
    const currentNames = new Set(turnAttachments.map((a) => a.name));
    const filteredWorkspace = priorWorkspace.filter((w) => !currentNames.has(w.name));

    if (turnAttachments.length) {
      state.workspaceByChat.set(chat.id, [...filteredWorkspace, ...turnAttachments].slice(-12));
    }

    const assistantMsg = {
      role: "assistant",
      content: "",
      reasoning: "",
      tools: [],
      artifacts: [],
      thinkingOpen: false,
      thinkingStartedAt: Date.now(),
      thinkingDurationSec: null,
      streaming: true,
      error: "",
    };
    chat.messages.push(assistantMsg);
    setStreamingUI(true);
    renderMessages(true);

    const controller = new AbortController();
    state.abortController = controller;

    let renderQueued = false;
    const scheduleRender = () => {
      if (renderQueued) return;
      renderQueued = true;
      window.requestAnimationFrame(() => {
        renderQueued = false;
        renderMessages(false);
      });
    };

    try {
      const resp = await fetch(`${resolveApiBase()}/v1/advisor/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({
          messages: payloadMessages,
          attachments: turnAttachments.map((a) => ({
            name: a.name,
            mime_type: a.mime_type,
            content_base64: a.content_base64,
          })),
          workspace_files: filteredWorkspace.map((w) => ({
            name: w.name,
            mime_type: w.mime_type,
            content_base64: w.content_base64,
          })),
          reasoning_effort: state.settings.reasoningEffort,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        let detail = `Request failed (${resp.status})`;
        try {
          const errJson = await resp.json();
          if (errJson && errJson.detail) detail = String(errJson.detail);
        } catch (_) {
          // ignore parse errors
        }
        assistantMsg.error = detail;
        assistantMsg.streaming = false;
        saveChats();
        renderMessages(true);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let currentEvent = "message";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("event:")) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            const raw = line.slice(5).trim();
            if (!raw) continue;
            let data;
            try {
              data = JSON.parse(raw);
            } catch (_) {
              continue;
            }
            if (currentEvent === "reasoning_delta") {
              assistantMsg.reasoning += data.text || "";
              scheduleRender();
            } else if (currentEvent === "clear_interim") {
              if (assistantMsg.content.trim()) {
                assistantMsg.reasoning =
                  (assistantMsg.reasoning ? assistantMsg.reasoning + "\n" : "") +
                  assistantMsg.content.trim();
                assistantMsg.content = "";
              }
              assistantMsg.thinkingDurationSec = null;
              renderMessages(false);
            } else if (currentEvent === "tool_start") {
              assistantMsg.thinkingDurationSec = null;
              assistantMsg.tools.push({
                id: data.id,
                name: data.name,
                layer: data.layer,
                layer_badge: data.layer_badge,
                arguments: data.arguments || {},
                status: "running",
                ok: true,
                summary: "",
                result: null,
              });
              renderMessages(false);
            } else if (currentEvent === "tool_result") {
              const found = assistantMsg.tools.find((t) => t.id === data.id);
              if (found) {
                found.status = "done";
                found.ok = Boolean(data.ok);
                found.duration_ms = data.duration_ms;
                found.summary = data.summary || "";
                found.result = data.result;
              }
              renderMessages(false);
            } else if (currentEvent === "artifact") {
              if (data && data.filename) {
                state.artifactsByName.set(data.filename, data);
                const existingIdx = assistantMsg.artifacts.findIndex((a) => a.filename === data.filename);
                if (existingIdx >= 0) assistantMsg.artifacts[existingIdx] = data;
                else assistantMsg.artifacts.push(data);
                const ws = (state.workspaceByChat.get(chat.id) || []).filter((w) => w.name !== data.filename);
                ws.push({
                  name: data.filename,
                  mime_type: data.mime_type,
                  size_bytes: data.size_bytes,
                  content_base64: data.content_base64,
                });
                state.workspaceByChat.set(chat.id, ws.slice(-12));
                renderMessages(false);
              }
            } else if (currentEvent === "delta") {
              if (!assistantMsg.content && assistantMsg.thinkingDurationSec == null) {
                assistantMsg.thinkingDurationSec = Math.max(
                  1,
                  Math.round((Date.now() - assistantMsg.thinkingStartedAt) / 1000)
                );
              }
              assistantMsg.content += data.text || "";
              scheduleRender();
            } else if (currentEvent === "error") {
              assistantMsg.error = data.message || "An upstream error occurred.";
            }
          }
        }
      }
    } catch (err) {
      if (err && err.name === "AbortError") {
        if (!assistantMsg.content) assistantMsg.content = "_Generation stopped._";
      } else {
        assistantMsg.error = "Could not reach the Energy Advisor backend. Please try again.";
      }
    } finally {
      if (
        assistantMsg.thinkingDurationSec == null &&
        (assistantMsg.reasoning || assistantMsg.tools.length)
      ) {
        assistantMsg.thinkingDurationSec = Math.max(
          1,
          Math.round((Date.now() - assistantMsg.thinkingStartedAt) / 1000)
        );
      }
      assistantMsg.streaming = false;
      state.abortController = null;
      chat.updatedAt = Date.now();
      saveChats();
      setStreamingUI(false);
      renderMessages(true);
    }
  }

  async function copyTextWithFeedback(text, btn) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      if (btn) {
        const origHtml = btn.innerHTML;
        const origTip = btn.getAttribute("data-tooltip");
        btn.classList.add("is-done");
        btn.innerHTML = ICONS.check;
        if (origTip) btn.setAttribute("data-tooltip", "Copied");
        window.setTimeout(() => {
          btn.classList.remove("is-done");
          btn.innerHTML = origHtml;
          if (origTip) btn.setAttribute("data-tooltip", origTip);
        }, 1500);
      }
      showToast("Copied to clipboard");
    } catch (_) {
      showToast("Could not copy text");
    }
  }

  async function shareMessage(msg, btn) {
    const text = msg.content || "";
    const sharePayload = {
      title: "Exergy Factor — Energy Advisor",
      text,
      url: "https://exergyfactor.com/advisor.html",
    };
    if (navigator.share) {
      try {
        await navigator.share(sharePayload);
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    const formatted = `${text}\n\n— Shared from Exergy Factor Energy Advisor (https://exergyfactor.com/advisor.html)`;
    await copyTextWithFeedback(formatted, btn);
    showToast("Share text copied to clipboard");
  }

  function exportActiveChat() {
    const chat = activeChat();
    if (!chat || chat.messages.length === 0) return;
    const lines = [`# ${chat.title}`, ""];
    for (const m of chat.messages) {
      lines.push(m.role === "user" ? "## User" : "## Energy Advisor", "", m.content || "", "");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "energy-advisor-chat.md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const REASONING_LABELS = { low: "Low", medium: "Medium", high: "High" };
  const REASONING_ORDER = ["low", "medium", "high"];

  function setReasoningMenuOpen(open) {
    if (!els.reasoningDropdown || !els.reasoningTrigger || !els.reasoningMenu) return;
    els.reasoningDropdown.classList.toggle("is-open", open);
    els.reasoningTrigger.setAttribute("aria-expanded", open ? "true" : "false");
    els.reasoningMenu.hidden = !open;
  }

  function syncReasoningUI() {
    const val = state.settings.reasoningEffort;
    const label = REASONING_LABELS[val] || "Low";
    if (els.reasoningDropdown) els.reasoningDropdown.dataset.value = val;
    if (els.reasoningValue) els.reasoningValue.textContent = label;
    if (els.reasoningTrigger) {
      els.reasoningTrigger.setAttribute("aria-label", `Reasoning effort: ${label}`);
    }
    if (els.reasoningMenu) {
      els.reasoningMenu.querySelectorAll("[data-reasoning-option]").forEach((opt) => {
        const selected = opt.dataset.reasoningOption === val;
        opt.classList.toggle("is-selected", selected);
        opt.setAttribute("aria-selected", selected ? "true" : "false");
      });
    }
  }

  function selectReasoning(val) {
    if (!REASONING_ORDER.includes(val)) return;
    state.settings.reasoningEffort = val;
    saveSettings();
    syncReasoningUI();
    setReasoningMenuOpen(false);
  }
  function toggleSidebar() {
    if (!els.shell) return;
    if (window.innerWidth <= 900) {
      els.shell.classList.toggle("mobile-sidebar-open");
    } else {
      els.shell.classList.toggle("sidebar-collapsed");
    }
    syncSidebarToggleTooltip();
  }

  function bindEvents() {
    els.newChatBtn.addEventListener("click", () => {
      createNewChat(true);
      els.shell.classList.remove("mobile-sidebar-open");
      syncSidebarToggleTooltip();
    });

    els.sidebarToggle.addEventListener("click", toggleSidebar);
    els.sidebarBackdrop.addEventListener("click", () => {
      els.shell.classList.remove("mobile-sidebar-open");
      syncSidebarToggleTooltip();
    });
    window.addEventListener("resize", syncSidebarToggleTooltip);

    els.exportBtn.addEventListener("click", exportActiveChat);

    if (els.reasoningTrigger && els.reasoningMenu) {
      syncReasoningUI();
      els.reasoningTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        const isOpen = !els.reasoningMenu.hidden;
        setReasoningMenuOpen(!isOpen);
        if (!isOpen) {
          const activeOpt = els.reasoningMenu.querySelector(".reasoning-option.is-selected");
          if (activeOpt) activeOpt.focus();
        }
      });

      els.reasoningTrigger.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          setReasoningMenuOpen(true);
          const activeOpt = els.reasoningMenu.querySelector(".reasoning-option.is-selected");
          if (activeOpt) activeOpt.focus();
        } else if (e.key === "Escape") {
          setReasoningMenuOpen(false);
        }
      });

      els.reasoningMenu.addEventListener("click", (e) => {
        const opt = e.target.closest("[data-reasoning-option]");
        if (!opt) return;
        selectReasoning(opt.dataset.reasoningOption);
        els.reasoningTrigger.focus();
      });

      els.reasoningMenu.addEventListener("keydown", (e) => {
        const opts = Array.from(els.reasoningMenu.querySelectorAll("[data-reasoning-option]"));
        const idx = opts.indexOf(document.activeElement);
        if (e.key === "ArrowDown") {
          e.preventDefault();
          opts[(idx + 1 + opts.length) % opts.length]?.focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          opts[(idx - 1 + opts.length) % opts.length]?.focus();
        } else if (e.key === "Escape") {
          e.preventDefault();
          setReasoningMenuOpen(false);
          els.reasoningTrigger.focus();
        } else if (e.key === "Tab") {
          setReasoningMenuOpen(false);
        }
      });

      document.addEventListener("click", (e) => {
        if (els.reasoningDropdown && !els.reasoningDropdown.contains(e.target)) {
          setReasoningMenuOpen(false);
        }
      });
    }

    // Attachment upload button, file picker, drag-and-drop, and paste
    els.attachBtn.addEventListener("click", () => {
      if (els.fileInput) els.fileInput.click();
    });

    els.fileInput.addEventListener("change", async () => {
      if (els.fileInput.files && els.fileInput.files.length) {
        await addFiles(els.fileInput.files);
        els.fileInput.value = "";
      }
    });

    els.pendingList.addEventListener("click", (e) => {
      const rem = e.target.closest("[data-remove-att]");
      if (rem) {
        state.pendingAttachments.splice(Number(rem.dataset.removeAtt), 1);
        renderPendingAttachments();
      }
    });

    els.composerForm.addEventListener("dragover", (e) => {
      e.preventDefault();
      els.composerForm.classList.add("is-dragover");
    });

    els.composerForm.addEventListener("dragleave", () => {
      els.composerForm.classList.remove("is-dragover");
    });

    els.composerForm.addEventListener("drop", async (e) => {
      e.preventDefault();
      els.composerForm.classList.remove("is-dragover");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        await addFiles(e.dataTransfer.files);
      }
    });

    els.input.addEventListener("paste", async (e) => {
      if (e.clipboardData && e.clipboardData.files && e.clipboardData.files.length) {
        e.preventDefault();
        await addFiles(e.clipboardData.files);
      }
    });

    els.chatList.addEventListener("click", (e) => {
      const del = e.target.closest("[data-delete-chat]");
      if (del) {
        deleteChat(del.dataset.deleteChat);
        return;
      }
      const sel = e.target.closest("[data-chat-id]");
      if (sel) {
        state.activeChatId = sel.dataset.chatId;
        els.shell.classList.remove("mobile-sidebar-open");
        syncSidebarToggleTooltip();
        renderSidebar();
        renderMessages(true);
      }
    });

    els.chatContainer.addEventListener("click", async (e) => {
      const toggleThinking = e.target.closest("[data-toggle-thinking]");
      if (toggleThinking) {
        const chat = activeChat();
        const msg = chat && chat.messages[Number(toggleThinking.dataset.toggleThinking)];
        if (msg) {
          msg.thinkingOpen = !msg.thinkingOpen;
          renderMessages(false);
        }
        return;
      }

      const dlArt = e.target.closest("[data-download-artifact]");
      if (dlArt) {
        e.preventDefault();
        downloadArtifactByFilename(dlArt.dataset.downloadArtifact);
        return;
      }

      const copyCode = e.target.closest("[data-copy-code]");
      if (copyCode) {
        const codeEl = copyCode.closest(".md-code-block")?.querySelector("pre code");
        if (codeEl) {
          await copyTextWithFeedback(codeEl.textContent || "", null);
          copyCode.textContent = "Copied";
          window.setTimeout(() => (copyCode.textContent = "Copy"), 1500);
        }
        return;
      }

      const copyMsg = e.target.closest("[data-copy-msg]");
      if (copyMsg) {
        const chat = activeChat();
        const msg = chat && chat.messages[Number(copyMsg.dataset.copyMsg)];
        if (msg) await copyTextWithFeedback(msg.content || "", copyMsg);
        return;
      }

      const shareMsg = e.target.closest("[data-share-msg]");
      if (shareMsg) {
        const chat = activeChat();
        const msg = chat && chat.messages[Number(shareMsg.dataset.shareMsg)];
        if (msg) await shareMessage(msg, shareMsg);
        return;
      }

      const regen = e.target.closest("[data-regen-msg]");
      if (regen && !state.streaming) {
        const chat = activeChat();
        if (chat && chat.messages.length && chat.messages[chat.messages.length - 1].role === "assistant") {
          chat.messages.pop();
          saveChats();
          runAssistantCompletion(chat, []);
        }
        return;
      }

      const editBtn = e.target.closest("[data-edit-msg]");
      if (editBtn && !state.streaming) {
        const chat = activeChat();
        const idx = Number(editBtn.dataset.editMsg);
        if (chat && chat.messages[idx]) {
          els.input.value = chat.messages[idx].content;
          chat.messages = chat.messages.slice(0, idx);
          saveChats();
          renderMessages();
          autoResizeInput();
          els.input.focus();
        }
      }
    });

    els.composerForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (state.streaming) {
        if (state.abortController) state.abortController.abort();
        return;
      }
      sendPrompt(els.input.value);
    });

    els.sendBtn.addEventListener("click", () => {
      if (state.streaming && state.abortController) {
        state.abortController.abort();
      }
    });

    if (els.starterSection) {
      els.starterSection.addEventListener("click", (e) => {
        const card = e.target.closest("[data-starter-prompt]");
        if (!card || state.streaming) return;
        const prompt = card.getAttribute("data-starter-prompt");
        if (prompt) sendPrompt(prompt);
      });
    }

    els.input.addEventListener("input", autoResizeInput);
    els.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (!state.streaming) sendPrompt(els.input.value);
      }
    });
  }

  function init() {
    els.shell = document.getElementById("advisor-shell");
    els.stage = document.getElementById("advisor-stage");
    els.chatList = document.getElementById("chat-list");
    els.chatScroll = document.getElementById("chat-scroll");
    els.chatContainer = document.getElementById("chat-container");
    els.composerForm = document.getElementById("composer-form");
    els.pendingList = document.getElementById("pending-attachments");
    els.attachBtn = document.getElementById("attach-file-btn");
    els.fileInput = document.getElementById("file-input");
    els.reasoningDropdown = document.getElementById("reasoning-dropdown");
    els.reasoningTrigger = document.getElementById("reasoning-trigger");
    els.reasoningValue = document.getElementById("reasoning-value");
    els.reasoningMenu = document.getElementById("reasoning-menu");
    els.input = document.getElementById("composer-input");
    els.sendBtn = document.getElementById("composer-send");
    els.newChatBtn = document.getElementById("new-chat-btn");
    els.sidebarToggle = document.getElementById("sidebar-toggle");
    els.sidebarBackdrop = document.getElementById("sidebar-backdrop");
    els.exportBtn = document.getElementById("export-chat-btn");
    els.starterSection = document.getElementById("starter-section");
    els.toast = document.getElementById("advisor-toast");

    if (!els.shell || !els.composerForm) return;
    loadState();
    bindEvents();
    syncSidebarToggleTooltip();
    renderSidebar();
    renderMessages(true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
