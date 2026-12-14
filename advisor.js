(function () {
  "use strict";

  const DEFAULT_API_BASE = "https://exergy-factor-api.onrender.com";
  const STORAGE_CHATS = "ef_advisor_chats_v1";
  const STORAGE_SETTINGS = "ef_advisor_settings_v1";

  const STARTER_PROMPTS = [
    {
      title: "Industrial heat pump vs. gas boiler",
      desc: "Compare 100 MWh of 90 °C process heat by exergy destruction, delivered cost, and emissions.",
      prompt:
        "Compare serving 100 MWh of 90 °C industrial process heat with a natural gas boiler (85% thermal efficiency) versus an industrial heat pump (COP 3.2) at 20 °C ambient. Assume gas is $35/MWh and electricity is $110/MWh. Use Exergy Lab tools to compare exergy destruction, entropy generation, delivered cost, and CO2 emissions.",
    },
    {
      title: "Find EU industrial electrification targets",
      desc: "Query the 20,113-row Exergy Ledger DB for low-temperature industrial process heat.",
      prompt:
        "Query the Exergy Ledger database to find the largest low-temperature (<150 °C) useful industrial heat electrification opportunities in Europe, and summarize the Exergy Wedge potential and Carnot COP floor.",
    },
    {
      title: "Home heating trade-offs in cold climates",
      desc: "Weigh a cold-climate air-source heat pump against a high-efficiency gas furnace.",
      prompt:
        "Should a homeowner in a cold climate (winter average 0 °C, indoor 20 °C, annual heating demand 18 MWh_th) replace a 95% condensing gas furnace ($0.045/kWh gas) with a cold-climate heat pump (seasonal COP 2.8, $0.16/kWh electricity, $14,000 installed vs $6,000 furnace)? Compare exergy quality, annual cost, payback, emissions, and what electricity/gas prices flip the decision.",
    },
    {
      title: "Value of metering before retrofitting",
      desc: "Use Information Physics to price whether buying sensors pays off for unmeasured heat.",
      prompt:
        "Our plant has an unmeasured (F0 blind) thermal steam line using 5,000 MWh/yr, and we are unsure whether the process really needs 80 °C or 180 °C. Use Information Physics to explain and quantify the Value of Information of spending $8,000 on temperature instrumentation before choosing a retrofit.",
    },
  ];

  const state = {
    chats: [],
    activeChatId: null,
    settings: {
      apiKey: "",
      reasoningEffort: "low",
    },
    status: null,
    streaming: false,
    abortController: null,
  };

  const els = {};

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

  function loadState() {
    try {
      const savedChats = JSON.parse(localStorage.getItem(STORAGE_CHATS) || "[]");
      if (Array.isArray(savedChats)) state.chats = savedChats;
    } catch (_) {
      state.chats = [];
    }
    try {
      const savedSettings = JSON.parse(localStorage.getItem(STORAGE_SETTINGS) || "{}");
      if (savedSettings && typeof savedSettings === "object") {
        state.settings.apiKey = String(savedSettings.apiKey || "");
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
      localStorage.setItem(STORAGE_CHATS, JSON.stringify(state.chats.slice(0, 40)));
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
    saveChats();
    renderSidebar();
    renderMessages();
    if (els.input) els.input.focus();
    return chat;
  }

  function deleteChat(chatId) {
    state.chats = state.chats.filter((c) => c.id !== chatId);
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
      els.chatList.innerHTML = `<div class="chat-list-empty">Your conversations stay in this browser. Start a new chat or click an example.</div>`;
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

  function renderToolCard(tc) {
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;
    const statusClass = tc.status === "running" ? "running" : tc.ok ? "ok" : "fail";
    const icon = tc.status === "running" ? "⋯" : tc.ok ? "✓" : "!";
    const layerClass = `layer-${esc(tc.layer || "standard")}`;
    const duration = tc.duration_ms != null ? ` · ${tc.duration_ms} ms` : "";
    const summaryText = tc.status === "running" ? "Running..." : `${tc.summary || "Done"}${duration}`;
    const argsJson = JSON.stringify(tc.arguments || {}, null, 2);
    const resultJson = tc.result != null ? JSON.stringify(tc.result, null, 2) : "Waiting for tool output...";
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

  function renderAssistantMessage(msg, idx, isLast) {
    const md = window.EXERGY_ADVISOR_MD;
    const esc = md.escapeHtml;
    const toolsHtml =
      Array.isArray(msg.tools) && msg.tools.length
        ? `<div class="tool-trace-list">${msg.tools.map(renderToolCard).join("")}</div>`
        : "";
    const thinkingHtml = msg.reasoning
      ? `<details class="thinking-box"><summary>Reasoning trace</summary><div class="thinking-content">${esc(msg.reasoning)}</div></details>`
      : "";
    const rendered = md.renderMarkdown(msg.content || "");
    const cursor = msg.streaming ? `<span class="typing-cursor" aria-hidden="true"></span>` : "";
    const errorHtml = msg.error
      ? `<div class="msg-error-banner"><span>${esc(msg.error)}</span><button type="button" class="sidebar-sub-btn" data-open-settings="1">Settings</button></div>`
      : "";
    const toolCount = Array.isArray(msg.tools) ? msg.tools.length : 0;
    const metaLabel = msg.streaming
      ? "Generating..."
      : `${msg.model ? msg.model.replace("meta/", "") : "Muse Ember 1.1"}${toolCount ? ` · ${toolCount} tool${toolCount === 1 ? "" : "s"}` : ""}`;
    const actionsHtml = !msg.streaming
      ? `<div class="msg-actions">
          <button type="button" class="msg-action-btn" data-copy-msg="${idx}">Copy</button>
          ${isLast ? `<button type="button" class="msg-action-btn" data-regen-msg="1">Regenerate</button>` : ""}
          <span class="msg-meta-note">${esc(metaLabel)}</span>
        </div>`
      : `<div class="msg-actions"><span class="msg-meta-note">${esc(metaLabel)}</span></div>`;

    return `<article class="msg-row assistant" data-msg-index="${idx}">
      <div class="msg-assistant">
        <div class="msg-assistant-head">
          <span class="assistant-dot" aria-hidden="true"></span>
          <span>Energy Advisor</span>
        </div>
        ${toolsHtml}
        ${thinkingHtml}
        <div class="msg-markdown">${rendered}${cursor}</div>
        ${errorHtml}
        ${actionsHtml}
      </div>
    </article>`;
  }

  function renderMessages(forceScroll = false) {
    if (!els.chatContainer) return;
    const chat = activeChat();
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;

    if (!chat || chat.messages.length === 0) {
      const cardsHtml = STARTER_PROMPTS.map(
        (s, i) => `<button type="button" class="starter-card" data-starter-index="${i}">
          <span class="starter-title">${esc(s.title)}</span>
          <span class="starter-desc">${esc(s.desc)}</span>
        </button>`
      ).join("");
      const recordNote = state.status && state.status.ledger_records
        ? `${state.status.ledger_records.toLocaleString()} Ledger Records`
        : "20,113 Ledger Records";
      els.chatContainer.innerHTML = `<section class="welcome-state" aria-label="Energy Advisor welcome">
        <p class="welcome-eyebrow">Muse Ember 1.1 · Exergy Lab Stack</p>
        <h1>Ask the Energy Advisor</h1>
        <p class="welcome-lead">
          Weigh heating, electrification, energy costs, emissions, and instrumentation trade-offs using deterministic thermodynamic kernels, empirical energy datasets, web search, and Python modeling.
        </p>
        <div class="capability-chips">
          <span class="cap-chip">Quantity &amp; Quality Physics</span>
          <span class="cap-chip">${esc(recordNote)}</span>
          <span class="cap-chip">Exergy Matching &amp; Economics</span>
          <span class="cap-chip">Information Physics VoI</span>
          <span class="cap-chip">Web Search &amp; Python</span>
        </div>
        <div class="starter-grid">${cardsHtml}</div>
      </section>`;
      return;
    }

    els.chatContainer.innerHTML = chat.messages
      .map((msg, idx) => {
        if (msg.role === "user") {
          return `<article class="msg-row user" data-msg-index="${idx}">
            <div class="msg-bubble-user">${esc(msg.content)}</div>
            <div class="msg-actions">
              <button type="button" class="msg-action-btn" data-edit-msg="${idx}">Edit</button>
              <button type="button" class="msg-action-btn" data-copy-msg="${idx}">Copy</button>
            </div>
          </article>`;
        }
        return renderAssistantMessage(msg, idx, idx === chat.messages.length - 1);
      })
      .join("");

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
      els.sendBtn.textContent = "Stop";
      els.sendBtn.classList.add("stop-mode");
      els.sendBtn.type = "button";
    } else {
      els.sendBtn.textContent = "Send";
      els.sendBtn.classList.remove("stop-mode");
      els.sendBtn.type = "submit";
    }
  }

  function autoResizeInput() {
    if (!els.input) return;
    els.input.rows = 1;
    const next = Math.min(els.input.scrollHeight, 180);
    els.input.rows = next > 36 ? Math.min(7, Math.max(1, Math.ceil(next / 26))) : 1;
  }

  async function sendPrompt(rawText) {
    const text = String(rawText || "").trim();
    if (!text || state.streaming) return;

    let chat = activeChat();
    if (!chat) {
      chat = createNewChat(true);
    }
    if (chat.messages.length === 0) {
      chat.title = text.length > 48 ? text.slice(0, 48).trim() + "…" : text;
    }
    chat.messages.push({ role: "user", content: text });
    chat.updatedAt = Date.now();
    saveChats();
    renderSidebar();
    if (els.input) {
      els.input.value = "";
      els.input.rows = 1;
    }
    await runAssistantCompletion(chat);
  }

  async function runAssistantCompletion(chat) {
    const payloadMessages = chat.messages
      .filter((m) => (m.role === "user" || m.role === "assistant") && m.content && !m.error)
      .map((m) => ({ role: m.role, content: m.content }));

    const assistantMsg = {
      role: "assistant",
      content: "",
      reasoning: "",
      tools: [],
      model: "",
      streaming: true,
      error: "",
    };
    chat.messages.push(assistantMsg);
    renderMessages(true);
    setStreamingUI(true);

    const controller = new AbortController();
    state.abortController = controller;

    const headers = { "Content-Type": "application/json", Accept: "text/event-stream" };
    if (state.settings.apiKey) {
      headers.Authorization = `Bearer ${state.settings.apiKey}`;
    }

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
        headers,
        body: JSON.stringify({
          messages: payloadMessages,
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
            if (currentEvent === "meta") {
              assistantMsg.model = data.model || assistantMsg.model;
            } else if (currentEvent === "reasoning_delta") {
              assistantMsg.reasoning += data.text || "";
              scheduleRender();
            } else if (currentEvent === "tool_start") {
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
            } else if (currentEvent === "delta") {
              assistantMsg.content += data.text || "";
              scheduleRender();
            } else if (currentEvent === "done") {
              assistantMsg.model = data.model || assistantMsg.model;
            } else if (currentEvent === "error") {
              assistantMsg.error = data.message || "An upstream model error occurred.";
            }
          }
        }
      }
    } catch (err) {
      if (err && err.name === "AbortError") {
        if (!assistantMsg.content) assistantMsg.content = "_Generation stopped._";
      } else {
        assistantMsg.error =
          "Could not reach the Energy Advisor backend. Check your connection or add an OpenRouter key in Settings.";
      }
    } finally {
      assistantMsg.streaming = false;
      state.abortController = null;
      chat.updatedAt = Date.now();
      saveChats();
      setStreamingUI(false);
      renderMessages(true);
    }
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

  async function fetchAdvisorStatus() {
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;
    try {
      const resp = await fetch(`${resolveApiBase()}/v1/advisor/status`, {
        headers: { Accept: "application/json" },
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      state.status = data;
      if (els.statusPill) {
        els.statusPill.classList.remove("offline");
        els.statusPill.classList.add("ready");
        const count = data.total_exergy_lab_tools || data.direct_tool_count || 0;
        const keyNote = data.server_key_configured || state.settings.apiKey ? "Ready" : "Add API key";
        els.statusText.textContent = `${keyNote} · ${count} Exergy tools`;
      }
      if (els.modelName && data.model) {
        els.modelName.textContent = data.model.replace("meta/", "");
      }
      renderToolsDialog(data);
      if (!activeChat() || activeChat().messages.length === 0) renderMessages();
    } catch (_) {
      if (els.statusPill) {
        els.statusPill.classList.remove("ready");
        els.statusPill.classList.add("offline");
        els.statusText.textContent = "Backend connecting...";
      }
      if (els.toolsCatalogBody) {
        els.toolsCatalogBody.innerHTML = `<p class="setting-help">Could not fetch live tool list from ${esc(resolveApiBase())}.</p>`;
      }
    }
  }

  function renderToolsDialog(data) {
    if (!els.toolsCatalogBody || !data || !Array.isArray(data.tools)) return;
    const esc = window.EXERGY_ADVISOR_MD.escapeHtml;
    const grouped = {};
    for (const t of data.tools) {
      const k = t.layer || "standard";
      if (!grouped[k]) grouped[k] = [];
      grouped[k].push(t);
    }
    const order = ["qq", "ledger", "imperative", "infophys", "standard"];
    els.toolsCatalogBody.innerHTML = order
      .filter((k) => grouped[k] && grouped[k].length)
      .map((k) => {
        const meta = (data.layers && data.layers[k]) || {};
        const heading = meta.label || k;
        const items = grouped[k]
          .map((t) => `<li><code>${esc(t.name)}</code> — ${esc(t.description)}</li>`)
          .join("");
        return `<section class="tools-catalog-group"><h3>${esc(heading)}</h3><ul class="tools-catalog-list">${items}</ul></section>`;
      })
      .join("");
  }

  function toggleSidebar() {
    if (!els.shell) return;
    if (window.innerWidth <= 900) {
      els.shell.classList.toggle("mobile-sidebar-open");
    } else {
      els.shell.classList.toggle("sidebar-collapsed");
    }
  }

  function bindEvents() {
    els.newChatBtn.addEventListener("click", () => {
      createNewChat(true);
      els.shell.classList.remove("mobile-sidebar-open");
    });

    els.sidebarToggle.addEventListener("click", toggleSidebar);
    els.sidebarBackdrop.addEventListener("click", () => {
      els.shell.classList.remove("mobile-sidebar-open");
    });

    els.exportBtn.addEventListener("click", exportActiveChat);

    els.openToolsBtn.addEventListener("click", () => {
      if (els.toolsDialog && typeof els.toolsDialog.showModal === "function") {
        els.toolsDialog.showModal();
      }
    });

    els.openSettingsBtn.addEventListener("click", () => {
      els.settingApiKey.value = state.settings.apiKey;
      els.settingReasoning.value = state.settings.reasoningEffort;
      if (els.settingsDialog && typeof els.settingsDialog.showModal === "function") {
        els.settingsDialog.showModal();
      }
    });

    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dlg = btn.closest("dialog");
        if (dlg) dlg.close();
      });
    });

    els.settingsForm.addEventListener("submit", (e) => {
      e.preventDefault();
      state.settings.apiKey = els.settingApiKey.value.trim();
      state.settings.reasoningEffort = els.settingReasoning.value;
      saveSettings();
      els.settingsDialog.close();
      fetchAdvisorStatus();
    });

    els.clearChatsBtn.addEventListener("click", () => {
      state.chats = [];
      state.activeChatId = null;
      saveChats();
      renderSidebar();
      renderMessages();
      els.settingsDialog.close();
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
        renderSidebar();
        renderMessages(true);
      }
    });

    els.chatContainer.addEventListener("click", async (e) => {
      const starter = e.target.closest("[data-starter-index]");
      if (starter) {
        const item = STARTER_PROMPTS[Number(starter.dataset.starterIndex)];
        if (item) sendPrompt(item.prompt);
        return;
      }

      const openSet = e.target.closest("[data-open-settings]");
      if (openSet) {
        els.openSettingsBtn.click();
        return;
      }

      const copyCode = e.target.closest("[data-copy-code]");
      if (copyCode) {
        const codeEl = copyCode.closest(".md-code-block")?.querySelector("pre code");
        if (codeEl && navigator.clipboard) {
          await navigator.clipboard.writeText(codeEl.textContent || "");
          copyCode.textContent = "Copied";
          window.setTimeout(() => (copyCode.textContent = "Copy"), 1500);
        }
        return;
      }

      const copyMsg = e.target.closest("[data-copy-msg]");
      if (copyMsg) {
        const chat = activeChat();
        const msg = chat && chat.messages[Number(copyMsg.dataset.copyMsg)];
        if (msg && navigator.clipboard) {
          await navigator.clipboard.writeText(msg.content || "");
          copyMsg.textContent = "Copied";
          window.setTimeout(() => (copyMsg.textContent = "Copy"), 1500);
        }
        return;
      }

      const regen = e.target.closest("[data-regen-msg]");
      if (regen && !state.streaming) {
        const chat = activeChat();
        if (chat && chat.messages.length && chat.messages[chat.messages.length - 1].role === "assistant") {
          chat.messages.pop();
          saveChats();
          runAssistantCompletion(chat);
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
    els.chatList = document.getElementById("chat-list");
    els.chatScroll = document.getElementById("chat-scroll");
    els.chatContainer = document.getElementById("chat-container");
    els.composerForm = document.getElementById("composer-form");
    els.input = document.getElementById("composer-input");
    els.sendBtn = document.getElementById("composer-send");
    els.newChatBtn = document.getElementById("new-chat-btn");
    els.sidebarToggle = document.getElementById("sidebar-toggle");
    els.sidebarBackdrop = document.getElementById("sidebar-backdrop");
    els.exportBtn = document.getElementById("export-chat-btn");
    els.openToolsBtn = document.getElementById("open-tools-btn");
    els.openSettingsBtn = document.getElementById("open-settings-btn");
    els.statusPill = document.getElementById("advisor-status-pill");
    els.statusText = document.getElementById("advisor-status-text");
    els.modelName = document.getElementById("advisor-model-name");
    els.toolsDialog = document.getElementById("tools-dialog");
    els.toolsCatalogBody = document.getElementById("tools-catalog-body");
    els.settingsDialog = document.getElementById("settings-dialog");
    els.settingsForm = document.getElementById("settings-form");
    els.settingApiKey = document.getElementById("setting-api-key");
    els.settingReasoning = document.getElementById("setting-reasoning");
    els.clearChatsBtn = document.getElementById("clear-chats-btn");

    if (!els.shell || !els.composerForm) return;
    loadState();
    bindEvents();
    renderSidebar();
    renderMessages(true);
    fetchAdvisorStatus();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
