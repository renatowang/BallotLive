(() => {
  "use strict";

  const STORAGE_KEYS = {
    theme: "ballotlive_theme",
    localPolls: "ballotlive_local_polls_v1",
  };

  const ROLE_META = {
    ADMIN: { label: "Administrador", cls: "role-admin" },
    MODERATOR: { label: "Moderador", cls: "role-moderator" },
    VOTER: { label: "Eleitor", cls: "role-voter" },
  };

  const state = {
    polls: [],
    users: [],
    currentUser: null,
    filter: "all",
    search: "",
    activePollId: null,
    detailTab: "vote",
    selectedOptionIds: new Set(),
    backendAvailable: false,
    eventSource: null,
    confirmCallback: null,
    deletingPollId: null,
    resetPassTarget: null,
    selectMode: false,
    selectedPollIds: new Set(),
    selectableUsers: [],
    createAllowedVoterIds: new Set(),
    editAllowedVoterIds: new Set(),
    activeReport: null, // { mode: 'single'|'summary', scope: 'all'|'selected', data }
  };

  const el = {
    brandHomeBtn: document.getElementById("brand-home-btn"),
    syncStatus: document.getElementById("sync-status"),
    syncText: document.querySelector("#sync-status .sync-text"),
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    openUsersBtn: document.getElementById("open-users-btn"),
    openCreateBtn: document.getElementById("open-create-btn"),
    openAuthBtn: document.getElementById("open-auth-btn"),
    userMenu: document.getElementById("user-menu"),
    userNameLabel: document.getElementById("user-name-label"),
    userRoleBadge: document.getElementById("user-role-badge"),
    openChangePassBtn: document.getElementById("open-change-pass-btn"),
    logoutBtn: document.getElementById("logout-btn"),
    guestBanner: document.getElementById("guest-banner"),
    guestLoginBtn: document.getElementById("guest-login-btn"),
    emptyCreateBtn: document.getElementById("empty-create-btn"),
    footerModeNote: document.getElementById("footer-mode-note"),

    directoryView: document.getElementById("directory-view"),
    statOpenPolls: document.getElementById("stat-open-polls"),
    statTotalVotes: document.getElementById("stat-total-votes"),
    filterTabs: document.querySelectorAll(".filter-tab[data-filter]"),
    pollSearch: document.getElementById("poll-search"),
    toggleSelectModeBtn: document.getElementById("toggle-select-mode-btn"),
    openGeneralReportBtn: document.getElementById("open-general-report-btn"),
    selectionBar: document.getElementById("selection-bar"),
    selectionCountLabel: document.getElementById("selection-count-label"),
    selectAllPollsBtn: document.getElementById("select-all-polls-btn"),
    selectOpenPollsBtn: document.getElementById("select-open-polls-btn"),
    selectClosedPollsBtn: document.getElementById("select-closed-polls-btn"),
    clearSelectionBtn: document.getElementById("clear-selection-btn"),
    generateSelectedReportBtn: document.getElementById("generate-selected-report-btn"),
    exitSelectModeBtn: document.getElementById("exit-select-mode-btn"),
    pollsGrid: document.getElementById("polls-grid"),
    emptyState: document.getElementById("empty-state"),

    detailView: document.getElementById("detail-view"),
    backToListBtn: document.getElementById("back-to-list-btn"),
    openPollReportBtn: document.getElementById("open-poll-report-btn"),
    copyLinkBtn: document.getElementById("copy-link-btn"),
    detailBadges: document.getElementById("detail-badges"),
    detailTitle: document.getElementById("detail-title"),
    detailDescription: document.getElementById("detail-description"),
    detailMeta: document.getElementById("detail-meta"),
    tabVote: document.getElementById("tab-vote"),
    tabResults: document.getElementById("tab-results"),
    votePanel: document.getElementById("vote-panel"),
    resultsPanel: document.getElementById("results-panel"),
    votedBanner: document.getElementById("voted-banner"),
    voteForm: document.getElementById("vote-form"),
    ballotLegend: document.getElementById("ballot-legend"),
    ballotOptions: document.getElementById("ballot-options"),
    submitVoteBtn: document.getElementById("submit-vote-btn"),
    peekResultsBtn: document.getElementById("peek-results-btn"),
    resultsTotalLabel: document.getElementById("results-total-label"),
    resultsLiveTag: document.getElementById("results-live-tag"),
    resultsBars: document.getElementById("results-bars"),

    manageBar: document.getElementById("manage-bar"),
    manageVotersBtn: document.getElementById("manage-voters-btn"),
    toggleCloseBtn: document.getElementById("toggle-close-btn"),
    exportCsvBtn: document.getElementById("export-csv-btn"),
    resetVotesBtn: document.getElementById("reset-votes-btn"),
    deletePollBtn: document.getElementById("delete-poll-btn"),

    // Auth Modal
    authModal: document.getElementById("auth-modal"),
    closeAuthModal: document.getElementById("close-auth-modal"),
    authTabLogin: document.getElementById("auth-tab-login"),
    authTabRegister: document.getElementById("auth-tab-register"),
    loginForm: document.getElementById("login-form"),
    loginUsername: document.getElementById("login-username"),
    loginPassword: document.getElementById("login-password"),
    loginError: document.getElementById("login-error"),
    loginSubmitBtn: document.getElementById("login-submit-btn"),
    demoChips: document.querySelectorAll(".demo-chip"),
    registerForm: document.getElementById("register-form"),
    registerName: document.getElementById("register-name"),
    registerUsername: document.getElementById("register-username"),
    registerPassword: document.getElementById("register-password"),
    registerError: document.getElementById("register-error"),
    registerSubmitBtn: document.getElementById("register-submit-btn"),

    // Users Modal
    usersModal: document.getElementById("users-modal"),
    closeUsersModal: document.getElementById("close-users-modal"),
    adminCreateUserForm: document.getElementById("admin-create-user-form"),
    newUserName: document.getElementById("new-user-name"),
    newUserUsername: document.getElementById("new-user-username"),
    newUserPassword: document.getElementById("new-user-password"),
    newUserRole: document.getElementById("new-user-role"),
    newUserMustChange: document.getElementById("new-user-must-change"),
    adminUserError: document.getElementById("admin-user-error"),
    adminCreateUserBtn: document.getElementById("admin-create-user-btn"),
    usersCount: document.getElementById("users-count"),
    usersList: document.getElementById("users-list"),

    // Reset Password Modal
    resetPassModal: document.getElementById("reset-pass-modal"),
    resetPassForm: document.getElementById("reset-pass-form"),
    resetPassDesc: document.getElementById("reset-pass-desc"),
    resetPassInput: document.getElementById("reset-pass-input"),
    resetPassMustChange: document.getElementById("reset-pass-must-change"),
    resetPassError: document.getElementById("reset-pass-error"),
    resetPassCancelBtn: document.getElementById("reset-pass-cancel-btn"),
    resetPassSaveBtn: document.getElementById("reset-pass-save-btn"),

    // Change Password Modal (First login / Voluntary)
    changePassModal: document.getElementById("change-password-modal"),
    changePassTitle: document.getElementById("change-pass-title"),
    closeChangePassModal: document.getElementById("close-change-pass-modal"),
    changePassNotice: document.getElementById("change-pass-notice"),
    changePassForm: document.getElementById("change-pass-form"),
    changePassCurrent: document.getElementById("change-pass-current"),
    changePassNew: document.getElementById("change-pass-new"),
    changePassConfirm: document.getElementById("change-pass-confirm"),
    changePassError: document.getElementById("change-pass-error"),
    changePassLogoutBtn: document.getElementById("change-pass-logout-btn"),
    changePassCancelBtn: document.getElementById("change-pass-cancel-btn"),
    changePassSubmitBtn: document.getElementById("change-pass-submit-btn"),

    // Create Poll Modal
    createModal: document.getElementById("create-modal"),
    closeCreateModal: document.getElementById("close-create-modal"),
    cancelCreateBtn: document.getElementById("cancel-create-btn"),
    createPollForm: document.getElementById("create-poll-form"),
    pollTitleInput: document.getElementById("poll-title-input"),
    pollDescInput: document.getElementById("poll-desc-input"),
    createOptionsList: document.getElementById("create-options-list"),
    addOptionBtn: document.getElementById("add-option-btn"),
    optMultipleChoice: document.getElementById("opt-multiple-choice"),
    optAllowRevote: document.getElementById("opt-allow-revote"),
    optSecretBallot: document.getElementById("opt-secret-ballot"),
    optRestrictedVoting: document.getElementById("opt-restricted-voting"),
    optPrivatePoll: document.getElementById("opt-private-poll"),
    createVotersSection: document.getElementById("create-voters-section"),
    createVotersLabel: document.getElementById("create-voters-label"),
    createVotersCount: document.getElementById("create-voters-count"),
    createVotersSearch: document.getElementById("create-voters-search"),
    createVotersAll: document.getElementById("create-voters-all"),
    createVotersOnly: document.getElementById("create-voters-only"),
    createVotersClear: document.getElementById("create-voters-clear"),
    createVotersList: document.getElementById("create-voters-list"),
    createFormError: document.getElementById("create-form-error"),
    submitCreateBtn: document.getElementById("submit-create-btn"),

    // Manage Poll Voters Modal
    pollVotersModal: document.getElementById("poll-voters-modal"),
    pollVotersModalSubtitle: document.getElementById("poll-voters-modal-subtitle"),
    closePollVotersModal: document.getElementById("close-poll-voters-modal"),
    pollVotersForm: document.getElementById("poll-voters-form"),
    editPrivatePoll: document.getElementById("edit-private-poll"),
    editRestrictedVoting: document.getElementById("edit-restricted-voting"),
    editVotersSection: document.getElementById("edit-voters-section"),
    editVotersLabel: document.getElementById("edit-voters-label"),
    editVotersCount: document.getElementById("edit-voters-count"),
    editVotersSearch: document.getElementById("edit-voters-search"),
    editVotersAll: document.getElementById("edit-voters-all"),
    editVotersOnly: document.getElementById("edit-voters-only"),
    editVotersClear: document.getElementById("edit-voters-clear"),
    editVotersList: document.getElementById("edit-voters-list"),
    pollVotersError: document.getElementById("poll-voters-error"),
    cancelPollVotersBtn: document.getElementById("cancel-poll-voters-btn"),
    savePollVotersBtn: document.getElementById("save-poll-voters-btn"),

    // Report Modal
    reportModal: document.getElementById("report-modal"),
    reportModalTitle: document.getElementById("report-modal-title"),
    reportModalSubtitle: document.getElementById("report-modal-subtitle"),
    closeReportModal: document.getElementById("close-report-modal"),
    reportExportCsvBtn: document.getElementById("report-export-csv-btn"),
    reportExportJsonBtn: document.getElementById("report-export-json-btn"),
    reportPrintBtn: document.getElementById("report-print-btn"),
    reportScopeBar: document.getElementById("report-scope-bar"),
    scopeTabAll: document.getElementById("scope-tab-all"),
    scopeTabSelected: document.getElementById("scope-tab-selected"),
    reportPickerActions: document.getElementById("report-picker-actions"),
    pickerSelectAll: document.getElementById("picker-select-all"),
    pickerSelectOpen: document.getElementById("picker-select-open"),
    pickerSelectClosed: document.getElementById("picker-select-closed"),
    pickerClear: document.getElementById("picker-clear"),
    reportPollPicker: document.getElementById("report-poll-picker"),
    reportContent: document.getElementById("report-content"),

    // Confirm Modal
    confirmModal: document.getElementById("confirm-modal"),
    confirmModalTitle: document.getElementById("confirm-modal-title"),
    confirmModalMessage: document.getElementById("confirm-modal-message"),
    confirmCancelBtn: document.getElementById("confirm-cancel-btn"),
    confirmOkBtn: document.getElementById("confirm-ok-btn"),

    toastRegion: document.getElementById("toast-region"),
  };

  // Theme
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    el.themeToggleBtn.setAttribute("aria-pressed", String(isDark));
    el.themeToggleBtn.setAttribute("aria-label", isDark ? "Ativar modo claro" : "Ativar modo escuro");
    el.themeToggleBtn.setAttribute("title", isDark ? "Ativar modo claro" : "Ativar modo escuro");
  }

  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved || (prefersDark ? "dark" : "light"));
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    localStorage.setItem(STORAGE_KEYS.theme, next);
  }

  // API
  async function apiRequest(path, options = {}) {
    const headers = {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(path, {
      ...options,
      headers,
      credentials: "same-origin",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Falha na requisição (${res.status})`);
    }
    return data;
  }

  async function refreshSessionAndPolls() {
    const [meRes, pollsRes] = await Promise.all([
      apiRequest("/api/auth/me"),
      apiRequest("/api/polls"),
    ]);
    state.currentUser = meRes.authenticated ? meRes.user : null;
    state.polls = pollsRes.polls || [];
    render();
    enforcePasswordChangeIfRequired();
  }

  function enforcePasswordChangeIfRequired() {
    if (state.currentUser && state.currentUser.mustChangePassword) {
      if (el.changePassModal.classList.contains("hidden")) {
        openChangePasswordModal(true);
      }
    }
  }

  async function initDataSource() {
    try {
      await refreshSessionAndPolls();
      state.backendAvailable = true;
      connectSse();
      updateSyncBadge("live", "Ao Vivo");
    } catch (_) {
      state.backendAvailable = false;
      updateSyncBadge("local", "Servidor Offline");
      el.footerModeNote.textContent = "Inicie o servidor BallotLive para autenticação e sincronização ao vivo";
    }
  }

  function connectSse() {
    if (!state.backendAvailable || typeof EventSource === "undefined") return;
    if (state.eventSource) state.eventSource.close();

    const es = new EventSource("/api/events");
    state.eventSource = es;

    es.addEventListener("connected", () => updateSyncBadge("live", "Ao Vivo"));

    es.addEventListener("poll_created", (ev) => {
      const poll = JSON.parse(ev.data);
      upsertPollFromEvent(poll, Boolean(poll.restrictedVoting || poll.privatePoll));
    });

    es.addEventListener("poll_updated", (ev) => {
      const poll = JSON.parse(ev.data);
      upsertPollFromEvent(poll, false);
    });

    es.addEventListener("poll_voters_updated", (ev) => {
      const poll = JSON.parse(ev.data);
      upsertPollFromEvent(poll, true);
    });

    es.addEventListener("poll_deleted", (ev) => {
      const { id } = JSON.parse(ev.data);
      const isSelfDelete = state.deletingPollId === id;
      state.polls = state.polls.filter((p) => p.id !== id);
      if (state.activePollId === id) {
        navigateToDirectory();
        if (!isSelfDelete) {
          showToast("Esta enquete não está mais disponível.");
        }
      }
      render();
    });

    es.onerror = () => updateSyncBadge("reconnecting", "Reconectando…");
  }

  function computeCanManage(poll) {
    const u = state.currentUser;
    if (!u || !u.active) return false;
    if (u.role === "ADMIN") return true;
    return u.role === "MODERATOR" && poll.createdBy === u.id;
  }

  const LOCK_ICON_SVG =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';

  const USERS_ICON_SVG =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>';

  const EYE_OFF_ICON_SVG =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';

  function secretBadgeHtml(label = "Votação secreta") {
    return `<span class="badge badge-secret">${LOCK_ICON_SVG}<span>${escapeHtml(label)}</span></span>`;
  }

  function restrictedBadgeHtml(label = "Votação restrita") {
    return `<span class="badge badge-restricted">${USERS_ICON_SVG}<span>${escapeHtml(label)}</span></span>`;
  }

  function privateBadgeHtml(label = "Privada") {
    return `<span class="badge badge-private">${EYE_OFF_ICON_SVG}<span>${escapeHtml(label)}</span></span>`;
  }

  function isUserDeniedByRestriction(poll) {
    return Boolean(state.currentUser && poll && poll.restrictedVoting && !poll.canVote);
  }

  async function refreshSinglePoll(pollId) {
    try {
      const fresh = await apiRequest(`/api/polls/${encodeURIComponent(pollId)}`);
      const idx = state.polls.findIndex((p) => p.id === fresh.id);
      if (idx >= 0) state.polls[idx] = fresh;
      else state.polls.unshift(fresh);
      render();
    } catch (_) {}
  }

  function upsertPollFromEvent(incoming, forceRefreshEligibility = false) {
    const existing = state.polls.find((p) => p.id === incoming.id);
    const defaultOpenCanVote = Boolean(state.currentUser?.permissions?.canVote);
    const merged = existing
      ? {
          ...incoming,
          canManage: computeCanManage(incoming),
          canVote: incoming.restrictedVoting ? existing.canVote : defaultOpenCanVote,
          allowedVoterIds:
            incoming.restrictedVoting || incoming.privatePoll ? (existing.allowedVoterIds || []) : [],
          hasVoted: incoming.totalVotes === 0 ? false : existing.hasVoted,
          userVotes: incoming.secretBallot || incoming.totalVotes === 0 ? [] : existing.userVotes,
        }
      : {
          ...incoming,
          canManage: computeCanManage(incoming),
          canVote: incoming.restrictedVoting ? false : defaultOpenCanVote,
          allowedVoterIds: [],
        };

    const idx = state.polls.findIndex((p) => p.id === incoming.id);
    if (idx >= 0) state.polls[idx] = merged;
    else state.polls.unshift(merged);
    render();

    if (
      state.currentUser &&
      (forceRefreshEligibility ||
        ((incoming.restrictedVoting || incoming.privatePoll) &&
          (!existing || (!existing.restrictedVoting && !existing.privatePoll))))
    ) {
      refreshSinglePoll(incoming.id);
    }
  }

  function updateSyncBadge(mode, label) {
    el.syncStatus.classList.remove("is-live", "is-local");
    if (mode === "live") el.syncStatus.classList.add("is-live");
    if (mode === "local") el.syncStatus.classList.add("is-local");
    el.syncText.textContent = label;
  }

  // Permissions helpers
  function canCreatePoll() {
    return Boolean(state.currentUser?.permissions?.canCreatePoll);
  }

  function canManageUsers() {
    return Boolean(state.currentUser?.permissions?.canManageUsers);
  }

  // Routing
  function parseRouteFromHash() {
    const hash = window.location.hash || "";
    const match = hash.match(/^#poll\/([a-zA-Z0-9_-]+)$/);
    if (match) {
      const id = match[1];
      if (state.polls.some((p) => p.id === id)) {
        openPoll(id, false);
        return;
      }
    }
    state.activePollId = null;
    render();
  }

  function openPoll(pollId, updateHash = true) {
    const poll = state.polls.find((p) => p.id === pollId);
    if (!poll) return;
    state.activePollId = pollId;
    state.selectedOptionIds.clear();
    state.detailTab =
      poll.closed || (poll.hasVoted && !poll.allowMultipleVotes) || isUserDeniedByRestriction(poll)
        ? "results"
        : "vote";
    if (updateHash) {
      window.location.hash = `poll/${pollId}`;
    }
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function navigateToDirectory() {
    state.activePollId = null;
    if (window.location.hash) {
      history.pushState("", document.title, window.location.pathname + window.location.search);
    }
    render();
  }

  // Rendering
  function renderHeaderAuth() {
    const user = state.currentUser;
    if (user) {
      el.openAuthBtn.classList.add("hidden");
      el.userMenu.classList.remove("hidden");
      el.guestBanner.classList.add("hidden");
      el.userNameLabel.textContent = user.name;
      const meta = ROLE_META[user.role] || ROLE_META.VOTER;
      el.userRoleBadge.textContent = meta.label;
      el.userRoleBadge.className = `role-badge ${meta.cls}`;

      el.openCreateBtn.classList.toggle("hidden", !canCreatePoll());
      el.openUsersBtn.classList.toggle("hidden", !canManageUsers());
      el.emptyCreateBtn.classList.toggle("hidden", !canCreatePoll());
    } else {
      el.openAuthBtn.classList.remove("hidden");
      el.userMenu.classList.add("hidden");
      el.openCreateBtn.classList.add("hidden");
      el.openUsersBtn.classList.add("hidden");
      el.emptyCreateBtn.classList.add("hidden");
      el.guestBanner.classList.remove("hidden");
    }
  }

  function render() {
    renderHeaderAuth();
    if (state.activePollId) {
      el.directoryView.classList.add("hidden");
      el.detailView.classList.remove("hidden");
      renderDetail();
    } else {
      el.detailView.classList.add("hidden");
      el.directoryView.classList.remove("hidden");
      renderDirectory();
    }
  }

  function renderDirectory() {
    const openCount = state.polls.filter((p) => !p.closed).length;
    const totalVotes = state.polls.reduce((sum, p) => sum + (p.totalVotes || 0), 0);
    el.statOpenPolls.textContent = openCount.toLocaleString("pt-BR");
    el.statTotalVotes.textContent = totalVotes.toLocaleString("pt-BR");

    const q = state.search.trim().toLowerCase();
    const filtered = state.polls.filter((p) => {
      if (state.filter === "open" && p.closed) return false;
      if (state.filter === "closed" && !p.closed) return false;
      if (q) {
        const hay = `${p.title} ${p.description} ${p.createdByName || ""} ${p.secretBallot ? "votação secreta secreto sigilo" : ""} ${p.restrictedVoting ? "votação restrita restrito autorizados" : ""} ${p.privatePoll ? "enquete privada privado sigilosa" : ""} ${p.options.map((o) => o.text).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    el.pollsGrid.innerHTML = "";
    if (filtered.length === 0) {
      el.emptyState.classList.remove("hidden");
      return;
    }
    el.emptyState.classList.add("hidden");

    // Clean up stale selected IDs if polls were deleted
    for (const id of Array.from(state.selectedPollIds)) {
      if (!state.polls.some((p) => p.id === id)) {
        state.selectedPollIds.delete(id);
      }
    }
    renderSelectionBar();

    const frag = document.createDocumentFragment();
    for (const poll of filtered) {
      const card = document.createElement("article");
      const isSelected = state.selectedPollIds.has(poll.id);
      card.className = `poll-card${state.selectMode ? " is-select-mode" : ""}${state.selectMode && isSelected ? " is-selected-card" : ""}`;

      const leader = getLeader(poll);
      const leadPct = poll.totalVotes > 0 && leader ? Math.round((leader.votes / poll.totalVotes) * 100) : 0;

      const headerRow = state.selectMode
        ? `<div class="card-select-header">
            <div class="badge-row">
              <span class="badge ${poll.closed ? "badge-closed" : "badge-open"}">${poll.closed ? "Encerrada" : "Aberta"}</span>
              <span class="badge badge-mode">${poll.multipleChoice ? "Múltipla escolha" : "Escolha única"}</span>
              ${poll.privatePoll ? privateBadgeHtml("Privada") : ""}
              ${poll.secretBallot ? secretBadgeHtml("Secreta") : ""}
              ${poll.restrictedVoting ? restrictedBadgeHtml("Restrita") : ""}
            </div>
            <label class="card-select-checkbox">
              <input type="checkbox" data-select-poll="${escapeHtml(poll.id)}" ${isSelected ? "checked" : ""} aria-label="Selecionar enquete ${escapeHtml(poll.title)}">
              <span>${isSelected ? "Selecionada" : "Selecionar"}</span>
            </label>
          </div>`
        : `<div class="badge-row">
            <span class="badge ${poll.closed ? "badge-closed" : "badge-open"}">${poll.closed ? "Encerrada" : "Aberta"}</span>
            <span class="badge badge-mode">${poll.multipleChoice ? "Múltipla escolha" : "Escolha única"}</span>
            ${poll.privatePoll ? privateBadgeHtml("Privada") : ""}
            ${poll.secretBallot ? secretBadgeHtml("Votação secreta") : ""}
            ${poll.restrictedVoting ? restrictedBadgeHtml("Restrita") : ""}
            ${poll.hasVoted ? '<span class="badge badge-voted">Votado</span>' : ""}
          </div>`;

      const titleHtml = state.selectMode
        ? `<h2 class="poll-card-title">${escapeHtml(poll.title)}</h2>`
        : `<h2 class="poll-card-title"><a class="poll-card-link" href="#poll/${encodeURIComponent(poll.id)}">${escapeHtml(poll.title)}</a></h2>`;

      card.innerHTML = `
        ${headerRow}
        ${titleHtml}
        ${poll.description ? `<p class="poll-card-desc">${escapeHtml(poll.description)}</p>` : ""}
        <div class="card-preview">
          <div class="preview-label">
            <span class="preview-option-name">${leader ? escapeHtml(leader.text) : "Nenhum voto ainda"}</span>
            <span>${poll.totalVotes > 0 ? `${leadPct}%` : "0%"}</span>
          </div>
          <div class="mini-track" aria-hidden="true">
            <div class="mini-fill" style="width: ${leadPct}%"></div>
          </div>
        </div>
        <div class="poll-card-footer">
          <span>${poll.totalVotes.toLocaleString("pt-BR")} ${poll.totalVotes === 1 ? "voto" : "votos"} · ${poll.options.length} opções</span>
          <span class="card-cta" aria-hidden="true">${state.selectMode ? (isSelected ? "✓ Incluída" : "+ Incluir") : poll.closed || (poll.hasVoted && !poll.allowMultipleVotes) || isUserDeniedByRestriction(poll) ? "Resultados →" : "Votar →"}</span>
        </div>
      `;

      if (state.selectMode) {
        const cb = card.querySelector("input[data-select-poll]");
        if (cb) {
          cb.addEventListener("click", (ev) => ev.stopPropagation());
          cb.addEventListener("change", () => togglePollSelection(poll.id));
        }
        card.addEventListener("click", () => togglePollSelection(poll.id));
      }

      frag.appendChild(card);
    }
    el.pollsGrid.appendChild(frag);
  }

  function renderSelectionBar() {
    el.toggleSelectModeBtn.setAttribute("aria-pressed", String(state.selectMode));
    el.toggleSelectModeBtn.classList.toggle("btn-primary", state.selectMode);
    el.toggleSelectModeBtn.classList.toggle("btn-secondary", !state.selectMode);
    el.selectionBar.classList.toggle("hidden", !state.selectMode);

    const count = state.selectedPollIds.size;
    el.selectionCountLabel.textContent =
      count === 1
        ? `1 de ${state.polls.length} enquete selecionada`
        : `${count} de ${state.polls.length} enquetes selecionadas`;
    el.generateSelectedReportBtn.disabled = count === 0;
    el.generateSelectedReportBtn.textContent =
      count > 0 ? `Gerar Relatório das Selecionadas (${count})` : "Gerar Relatório das Selecionadas";
  }

  function togglePollSelection(pollId) {
    if (state.selectedPollIds.has(pollId)) {
      state.selectedPollIds.delete(pollId);
    } else {
      state.selectedPollIds.add(pollId);
    }
    renderDirectory();
  }

  function setSelectMode(enabled) {
    state.selectMode = enabled;
    if (!enabled) {
      state.selectedPollIds.clear();
    }
    renderDirectory();
  }

  function renderDetail() {
    const poll = state.polls.find((p) => p.id === state.activePollId);
    if (!poll) {
      navigateToDirectory();
      return;
    }

    el.detailBadges.innerHTML = `
      <span class="badge ${poll.closed ? "badge-closed" : "badge-open"}">${poll.closed ? "Encerrada" : "Aberta para Votação"}</span>
      <span class="badge badge-mode">${poll.multipleChoice ? "Múltipla Escolha" : "Escolha Única"}</span>
      ${poll.privatePoll ? privateBadgeHtml("Enquete Privada") : ""}
      ${poll.secretBallot ? secretBadgeHtml("Votação Secreta") : ""}
      ${poll.restrictedVoting ? restrictedBadgeHtml(`Restrita (${poll.allowedVoterCount})`) : ""}
      ${poll.allowMultipleVotes ? '<span class="badge badge-mode">Modo Quiosque</span>' : ""}
      ${poll.hasVoted ? '<span class="badge badge-voted">Você Votou</span>' : ""}
    `;
    el.detailTitle.textContent = poll.title;
    el.detailDescription.textContent = poll.description || "";
    el.detailDescription.classList.toggle("hidden", !poll.description);

    const createdLabel = formatRelativeDate(poll.createdAt);
    el.detailMeta.innerHTML = `
      <span>Por ${escapeHtml(poll.createdByName || "Administrador")}</span>
      <span>•</span>
      <span>Criada ${escapeHtml(createdLabel)}</span>
      <span>•</span>
      <span>${poll.totalVotes.toLocaleString("pt-BR")} ${poll.totalVotes === 1 ? "voto computado" : "votos computados"}</span>
      <span>•</span>
      <span>${poll.options.length} opções</span>
    `;

    // Tabs
    const showVote = state.detailTab === "vote";
    el.tabVote.classList.toggle("is-active", showVote);
    el.tabVote.setAttribute("aria-selected", String(showVote));
    el.tabResults.classList.toggle("is-active", !showVote);
    el.tabResults.setAttribute("aria-selected", String(!showVote));
    el.votePanel.classList.toggle("hidden", !showVote);
    el.resultsPanel.classList.toggle("hidden", showVote);

    // Vote Panel
    const isGuest = !state.currentUser;
    const deniedByRestriction = isUserDeniedByRestriction(poll);
    const locked = isGuest || poll.closed || deniedByRestriction || (poll.hasVoted && !poll.allowMultipleVotes);

    el.votedBanner.innerHTML = "";
    if (poll.closed) {
      el.votedBanner.className = "info-banner is-closed";
      el.votedBanner.textContent = "Esta enquete está encerrada. A votação foi desativada, mas você ainda pode consultar os resultados finais.";
    } else if (isGuest) {
      el.votedBanner.className = poll.secretBallot
        ? "info-banner is-secret"
        : poll.restrictedVoting
        ? "info-banner is-restricted"
        : "info-banner";
      let guestMsg = "Faça login para registrar seu voto autenticado nesta enquete.";
      if (poll.secretBallot && poll.restrictedVoting) {
        guestMsg = "Esta é uma votação secreta e restrita a usuários selecionados. Faça login para verificar se você está autorizado(a) a participar.";
      } else if (poll.secretBallot) {
        guestMsg = "Esta é uma votação secreta: sua escolha não será associada à sua conta. Faça login apenas para validar sua participação.";
      } else if (poll.restrictedVoting) {
        guestMsg = "Esta enquete é restrita a usuários selecionados. Faça login para verificar se sua conta está autorizada a votar.";
      }
      const guestIcon = poll.secretBallot ? LOCK_ICON_SVG : poll.restrictedVoting ? USERS_ICON_SVG : "";
      el.votedBanner.innerHTML = `
        <span class="info-banner-copy">${guestIcon}<span>${escapeHtml(guestMsg)}</span></span>
        <button type="button" class="btn btn-primary btn-sm" id="inline-login-btn">Entrar para Votar</button>
      `;
      el.votedBanner.querySelector("#inline-login-btn")?.addEventListener("click", () => openAuthModal("login"));
    } else if (deniedByRestriction) {
      el.votedBanner.className = "info-banner is-denied";
      el.votedBanner.innerHTML = `<span class="info-banner-copy">${USERS_ICON_SVG}<span>Você não está na lista de usuários autorizados a votar nesta enquete. Você pode acompanhar os resultados normalmente.</span></span>`;
    } else if (poll.hasVoted && !poll.allowMultipleVotes) {
      el.votedBanner.className = poll.secretBallot ? "info-banner is-secret" : "info-banner";
      el.votedBanner.innerHTML = poll.secretBallot
        ? `<span class="info-banner-copy">${LOCK_ICON_SVG}<span>Seu voto secreto foi computado! Para preservar o sigilo, sua escolha não fica associada à sua conta.</span></span>`
        : "Seu voto foi registrado na sua conta! Obrigado por participar.";
    } else if (poll.secretBallot && poll.restrictedVoting) {
      el.votedBanner.className = "info-banner is-secret";
      el.votedBanner.innerHTML = `<span class="info-banner-copy">${LOCK_ICON_SVG}<span>Votação secreta e restrita: sua conta está autorizada a participar e sua escolha não será associada ao seu usuário.</span></span>`;
    } else if (poll.secretBallot) {
      el.votedBanner.className = "info-banner is-secret";
      el.votedBanner.innerHTML = `<span class="info-banner-copy">${LOCK_ICON_SVG}<span>Votação secreta ativa: os votos dados não são associados aos votantes. Registramos apenas que você participou.</span></span>`;
    } else if (poll.restrictedVoting) {
      el.votedBanner.className = "info-banner is-restricted";
      el.votedBanner.innerHTML = `<span class="info-banner-copy">${USERS_ICON_SVG}<span>Votação restrita: sua conta está autorizada a votar nesta enquete.</span></span>`;
    } else if (poll.privatePoll) {
      el.votedBanner.className = "info-banner is-private";
      el.votedBanner.innerHTML = `<span class="info-banner-copy">${EYE_OFF_ICON_SVG}<span>Enquete privada: visível apenas para os usuários escolhidos, moderadores e administradores.</span></span>`;
    } else {
      el.votedBanner.className = "info-banner hidden";
    }

    el.ballotLegend.textContent = poll.multipleChoice
      ? "Selecione uma ou mais opções"
      : "Selecione uma opção";

    const inputType = poll.multipleChoice ? "checkbox" : "radio";
    el.ballotOptions.innerHTML = "";
    for (const opt of poll.options) {
      const checked = locked
        ? (poll.userVotes || []).includes(opt.id)
        : state.selectedOptionIds.has(opt.id);

      const label = document.createElement("label");
      label.className = `ballot-option${checked ? " is-selected" : ""}${locked ? " is-disabled" : ""}`;

      const input = document.createElement("input");
      input.type = inputType;
      input.name = "ballot_choice";
      input.value = opt.id;
      input.checked = checked;
      input.disabled = locked;
      input.addEventListener("change", () => {
        if (poll.multipleChoice) {
          if (input.checked) state.selectedOptionIds.add(opt.id);
          else state.selectedOptionIds.delete(opt.id);
        } else {
          state.selectedOptionIds.clear();
          if (input.checked) state.selectedOptionIds.add(opt.id);
        }
        renderBallotSelectionStyles();
      });

      const span = document.createElement("span");
      span.className = "ballot-option-text";
      span.textContent = opt.text;

      label.appendChild(input);
      label.appendChild(span);
      el.ballotOptions.appendChild(label);
    }

    el.submitVoteBtn.disabled = locked || state.selectedOptionIds.size === 0;
    el.submitVoteBtn.textContent = poll.closed
      ? "Votação Encerrada"
      : isGuest
      ? "Entre para Votar"
      : deniedByRestriction
      ? "Votação Restrita"
      : poll.hasVoted && !poll.allowMultipleVotes
      ? "Voto Registrado"
      : "Enviar Voto";

    // Results Panel
    el.resultsTotalLabel.textContent = `${poll.totalVotes.toLocaleString("pt-BR")} ${poll.totalVotes === 1 ? "voto no total" : "votos no total"}`;
    el.resultsLiveTag.classList.toggle("hidden", poll.closed);

    const maxVotes = Math.max(0, ...poll.options.map((o) => o.votes));
    const sorted = [...poll.options].sort((a, b) => b.votes - a.votes);
    el.resultsBars.innerHTML = "";
    for (const opt of sorted) {
      const pct = poll.totalVotes > 0 ? Math.round((opt.votes / poll.totalVotes) * 100) : 0;
      const isLeader = maxVotes > 0 && opt.votes === maxVotes;
      const isYours = (poll.userVotes || []).includes(opt.id);

      const row = document.createElement("div");
      row.className = `result-item${isLeader ? " is-leader" : ""}`;
      row.innerHTML = `
        <div class="result-row-top">
          <div class="result-label-group">
            <span>${escapeHtml(opt.text)}</span>
            ${isLeader ? `<span class="result-tag tag-leader">${poll.closed ? "Vencedora" : "Na liderança"}</span>` : ""}
            ${isYours ? '<span class="result-tag tag-yours">Seu voto</span>' : ""}
          </div>
          <div class="result-numbers">${pct}%<span>(${opt.votes.toLocaleString("pt-BR")})</span></div>
        </div>
        <div class="result-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeHtml(opt.text)}: ${pct}%">
          <div class="result-fill" style="width: ${pct}%"></div>
        </div>
      `;
      el.resultsBars.appendChild(row);
    }

    // Manage bar visibility strictly by permission
    const manageable = Boolean(poll.canManage || computeCanManage(poll));
    el.manageBar.classList.toggle("hidden", !manageable);
    el.toggleCloseBtn.textContent = poll.closed ? "Reabrir Enquete" : "Encerrar Enquete";
  }

  function renderBallotSelectionStyles() {
    const labels = el.ballotOptions.querySelectorAll(".ballot-option");
    labels.forEach((lbl) => {
      const inp = lbl.querySelector("input");
      lbl.classList.toggle("is-selected", Boolean(inp && inp.checked));
    });
    const poll = state.polls.find((p) => p.id === state.activePollId);
    const locked =
      !state.currentUser ||
      !poll ||
      poll.closed ||
      isUserDeniedByRestriction(poll) ||
      (poll.hasVoted && !poll.allowMultipleVotes);
    el.submitVoteBtn.disabled = locked || state.selectedOptionIds.size === 0;
  }

  // =========================================================================
  // Autenticação (Login, Cadastro, Logout)
  // =========================================================================

  function openAuthModal(tab = "login") {
    el.loginForm.reset();
    el.registerForm.reset();
    el.loginError.classList.add("hidden");
    el.registerError.classList.add("hidden");
    switchAuthTab(tab);
    el.authModal.classList.remove("hidden");
    setTimeout(() => {
      (tab === "login" ? el.loginUsername : el.registerName).focus();
    }, 20);
  }

  function closeAuthModal() {
    el.authModal.classList.add("hidden");
  }

  function switchAuthTab(tab) {
    const isLogin = tab === "login";
    el.authTabLogin.classList.toggle("is-active", isLogin);
    el.authTabLogin.setAttribute("aria-selected", String(isLogin));
    el.authTabRegister.classList.toggle("is-active", !isLogin);
    el.authTabRegister.setAttribute("aria-selected", String(!isLogin));
    el.loginForm.classList.toggle("hidden", !isLogin);
    el.registerForm.classList.toggle("hidden", isLogin);
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    const username = el.loginUsername.value.trim();
    const password = el.loginPassword.value;
    if (!username || !password) {
      el.loginError.textContent = "Informe seu usuário e senha.";
      el.loginError.classList.remove("hidden");
      return;
    }
    el.loginError.classList.add("hidden");
    el.loginSubmitBtn.disabled = true;
    try {
      const res = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      state.currentUser = res.user;
      closeAuthModal();
      await refreshSessionAndPolls();
      connectSse();
      if (res.user.mustChangePassword) {
        showToast("Primeiro acesso detectado: defina uma nova senha para continuar.");
      } else {
        const roleLabel = (ROLE_META[res.user.role] || ROLE_META.VOTER).label;
        showToast(`Bem-vindo(a), ${res.user.name} (${roleLabel})!`);
      }
    } catch (err) {
      el.loginError.textContent = err.message || "Falha no login.";
      el.loginError.classList.remove("hidden");
    } finally {
      el.loginSubmitBtn.disabled = false;
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    const name = el.registerName.value.trim();
    const username = el.registerUsername.value.trim().toLowerCase();
    const password = el.registerPassword.value;

    el.registerError.classList.add("hidden");
    el.registerSubmitBtn.disabled = true;
    try {
      const res = await apiRequest("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, username, password }),
      });
      state.currentUser = res.user;
      await refreshSessionAndPolls();
      connectSse();
      closeAuthModal();
      showToast(`Conta criada! Bem-vindo(a), ${res.user.name}.`);
    } catch (err) {
      el.registerError.textContent = err.message || "Não foi possível criar a conta.";
      el.registerError.classList.remove("hidden");
    } finally {
      el.registerSubmitBtn.disabled = false;
    }
  }

  async function handleLogout() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch (_) {}
    state.currentUser = null;
    state.selectedOptionIds.clear();
    closeChangePasswordModal(true);
    closeUsersModal();
    closeCreateModal();
    closePollVotersModal();
    await refreshSessionAndPolls().catch(() => render());
    connectSse();
    showToast("Você saiu da sua conta.");
  }

  // =========================================================================
  // Alterar Senha (Obrigatório no Primeiro Login ou Voluntário)
  // =========================================================================

  function openChangePasswordModal(forced = false) {
    el.changePassForm.reset();
    el.changePassError.classList.add("hidden");
    const isForced = Boolean(forced || state.currentUser?.mustChangePassword);

    el.changePassTitle.textContent = isForced
      ? "Alteração Obrigatória de Senha"
      : "Alterar Minha Senha";
    el.closeChangePassModal.classList.toggle("hidden", isForced);
    el.changePassCancelBtn.classList.toggle("hidden", isForced);
    el.changePassLogoutBtn.classList.toggle("hidden", !isForced);

    if (isForced) {
      el.changePassNotice.textContent =
        "Este é o seu primeiro acesso (ou sua senha foi redefinida). Defina uma nova senha pessoal para liberar sua conta.";
      el.changePassNotice.classList.remove("hidden");
    } else {
      el.changePassNotice.classList.add("hidden");
    }

    el.changePassModal.classList.remove("hidden");
    setTimeout(() => el.changePassCurrent.focus(), 20);
  }

  function closeChangePasswordModal(forceClose = false) {
    if (!forceClose && state.currentUser?.mustChangePassword) {
      return;
    }
    el.changePassModal.classList.add("hidden");
  }

  async function handleChangePasswordSubmit(e) {
    e.preventDefault();
    const currentPassword = el.changePassCurrent.value;
    const newPassword = el.changePassNew.value;
    const confirmPassword = el.changePassConfirm.value;

    if (!currentPassword || !newPassword || !confirmPassword) {
      showChangePassError("Preencha todos os campos de senha.");
      return;
    }
    if (newPassword.length < 6) {
      showChangePassError("A nova senha deve ter pelo menos 6 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      showChangePassError("A confirmação da nova senha não confere.");
      return;
    }
    if (newPassword === currentPassword) {
      showChangePassError("A nova senha deve ser diferente da senha atual.");
      return;
    }

    el.changePassError.classList.add("hidden");
    el.changePassSubmitBtn.disabled = true;
    try {
      const res = await apiRequest("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      state.currentUser = res.user;
      closeChangePasswordModal(true);
      await refreshSessionAndPolls();
      showToast("Senha alterada com sucesso! Acesso liberado.");
    } catch (err) {
      showChangePassError(err.message || "Não foi possível alterar a senha.");
    } finally {
      el.changePassSubmitBtn.disabled = false;
    }
  }

  function showChangePassError(msg) {
    el.changePassError.textContent = msg;
    el.changePassError.classList.remove("hidden");
  }

  // =========================================================================
  // Gestão de Usuários e Permissões (Somente ADMIN)
  // =========================================================================

  async function openUsersModal() {
    if (!canManageUsers()) {
      showToast("Acesso restrito a administradores.", true);
      return;
    }
    el.adminCreateUserForm.reset();
    el.adminUserError.classList.add("hidden");
    el.usersModal.classList.remove("hidden");
    await loadUsersList();
  }

  function closeUsersModal() {
    el.usersModal.classList.add("hidden");
  }

  async function loadUsersList() {
    try {
      const res = await apiRequest("/api/users");
      state.users = res.users || [];
      renderUsersList();
    } catch (err) {
      showToast(err.message || "Erro ao carregar usuários.", true);
    }
  }

  function renderUsersList() {
    el.usersCount.textContent = String(state.users.length);
    el.usersList.innerHTML = "";

    for (const user of state.users) {
      const isSelf = state.currentUser && state.currentUser.id === user.id;
      const meta = ROLE_META[user.role] || ROLE_META.VOTER;

      const row = document.createElement("div");
      row.className = `user-row${user.active ? "" : " is-inactive"}`;

      const info = document.createElement("div");
      info.className = "user-row-info";
      info.innerHTML = `
        <div class="user-row-name">
          <span>${escapeHtml(user.name)}</span>
          <span class="role-badge ${meta.cls}">${meta.label}</span>
          ${isSelf ? '<span class="badge badge-mode">Você</span>' : ""}
          ${user.mustChangePassword ? '<span class="badge badge-voted">1º login pendente</span>' : ""}
          ${!user.active ? '<span class="badge badge-closed">Inativo</span>' : ""}
        </div>
        <div class="user-row-handle">@${escapeHtml(user.username)}</div>
      `;

      const controls = document.createElement("div");
      controls.className = "user-row-controls";

      const roleSelect = document.createElement("select");
      roleSelect.className = "role-select";
      roleSelect.setAttribute("aria-label", `Perfil de acesso de ${user.name}`);
      roleSelect.innerHTML = `
        <option value="ADMIN">Administrador</option>
        <option value="MODERATOR">Moderador</option>
        <option value="VOTER">Eleitor</option>
      `;
      roleSelect.value = user.role;
      roleSelect.addEventListener("change", async () => {
        try {
          const updated = await apiRequest(`/api/users/${encodeURIComponent(user.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ role: roleSelect.value }),
          });
          showToast(`Perfil de ${updated.name} atualizado para ${(ROLE_META[updated.role] || ROLE_META.VOTER).label}.`);
          await loadUsersList();
          if (isSelf) await refreshSessionAndPolls();
        } catch (err) {
          showToast(err.message, true);
          roleSelect.value = user.role;
        }
      });

      const toggleActiveBtn = document.createElement("button");
      toggleActiveBtn.type = "button";
      toggleActiveBtn.className = "btn btn-secondary btn-sm";
      toggleActiveBtn.textContent = user.active ? "Desativar" : "Reativar";
      toggleActiveBtn.disabled = isSelf;
      toggleActiveBtn.addEventListener("click", async () => {
        try {
          const updated = await apiRequest(`/api/users/${encodeURIComponent(user.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ active: !user.active }),
          });
          showToast(updated.active ? `Conta de ${updated.name} reativada.` : `Conta de ${updated.name} desativada.`);
          await loadUsersList();
        } catch (err) {
          showToast(err.message, true);
        }
      });

      const resetPassBtn = document.createElement("button");
      resetPassBtn.type = "button";
      resetPassBtn.className = "btn btn-secondary btn-sm";
      resetPassBtn.textContent = "Senha";
      resetPassBtn.addEventListener("click", () => openResetPassModal(user));

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn btn-danger-ghost btn-sm";
      deleteBtn.textContent = "Excluir";
      deleteBtn.disabled = isSelf;
      deleteBtn.addEventListener("click", () => {
        openConfirmModal(
          "Excluir Usuário?",
          `Isso removerá permanentemente a conta de "${user.name}" (@${user.username}).`,
          async () => {
            try {
              await apiRequest(`/api/users/${encodeURIComponent(user.id)}`, { method: "DELETE" });
              showToast(`Usuário @${user.username} excluído.`);
              await loadUsersList();
            } catch (err) {
              showToast(err.message, true);
            }
          }
        );
      });

      controls.appendChild(roleSelect);
      controls.appendChild(toggleActiveBtn);
      controls.appendChild(resetPassBtn);
      controls.appendChild(deleteBtn);

      row.appendChild(info);
      row.appendChild(controls);
      el.usersList.appendChild(row);
    }
  }

  async function handleAdminCreateUser(e) {
    e.preventDefault();
    const name = el.newUserName.value.trim();
    const username = el.newUserUsername.value.trim().toLowerCase();
    const password = el.newUserPassword.value;
    const role = el.newUserRole.value;
    const mustChangePassword = el.newUserMustChange.checked;

    el.adminUserError.classList.add("hidden");
    el.adminCreateUserBtn.disabled = true;
    try {
      const created = await apiRequest("/api/users", {
        method: "POST",
        body: JSON.stringify({ name, username, password, role, mustChangePassword }),
      });
      el.adminCreateUserForm.reset();
      el.newUserMustChange.checked = true;
      showToast(`Usuário @${created.username} cadastrado com sucesso!`);
      await loadUsersList();
    } catch (err) {
      el.adminUserError.textContent = err.message || "Falha ao cadastrar usuário.";
      el.adminUserError.classList.remove("hidden");
    } finally {
      el.adminCreateUserBtn.disabled = false;
    }
  }

  function openResetPassModal(user) {
    state.resetPassTarget = user;
    el.resetPassForm.reset();
    const isSelf = state.currentUser && state.currentUser.id === user.id;
    el.resetPassMustChange.checked = !isSelf;
    el.resetPassError.classList.add("hidden");
    el.resetPassDesc.textContent = `Defina uma nova senha para ${user.name} (@${user.username}).`;
    el.resetPassModal.classList.remove("hidden");
    setTimeout(() => el.resetPassInput.focus(), 20);
  }

  function closeResetPassModal() {
    el.resetPassModal.classList.add("hidden");
    state.resetPassTarget = null;
  }

  async function handleResetPassSubmit(e) {
    e.preventDefault();
    if (!state.resetPassTarget) return;
    const password = el.resetPassInput.value;
    const mustChangePassword = el.resetPassMustChange.checked;
    if (password.length < 6) {
      el.resetPassError.textContent = "A nova senha deve ter pelo menos 6 caracteres.";
      el.resetPassError.classList.remove("hidden");
      return;
    }
    el.resetPassError.classList.add("hidden");
    el.resetPassSaveBtn.disabled = true;
    try {
      await apiRequest(`/api/users/${encodeURIComponent(state.resetPassTarget.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ password, mustChangePassword }),
      });
      const targetName = state.resetPassTarget.name;
      closeResetPassModal();
      await loadUsersList();
      showToast(`Senha de ${targetName} atualizada.`);
    } catch (err) {
      el.resetPassError.textContent = err.message;
      el.resetPassError.classList.remove("hidden");
    } finally {
      el.resetPassSaveBtn.disabled = false;
    }
  }

  // =========================================================================
  // Ações de Enquetes
  // =========================================================================

  async function handleVoteSubmit(e) {
    e.preventDefault();
    if (!state.currentUser) {
      openAuthModal("login");
      return;
    }
    const poll = state.polls.find((p) => p.id === state.activePollId);
    if (!poll || state.selectedOptionIds.size === 0) return;

    const optionIds = Array.from(state.selectedOptionIds);
    el.submitVoteBtn.disabled = true;

    try {
      const updated = await apiRequest(`/api/polls/${encodeURIComponent(poll.id)}/vote`, {
        method: "POST",
        body: JSON.stringify({ optionIds }),
      });
      const idx = state.polls.findIndex((p) => p.id === updated.id);
      if (idx >= 0) state.polls[idx] = updated;
      state.selectedOptionIds.clear();
      state.detailTab = "results";
      render();
      showToast(
        poll.secretBallot
          ? "Voto secreto computado com sigilo! Exibindo resultados ao vivo."
          : "Voto enviado! Exibindo resultados ao vivo."
      );
    } catch (err) {
      showToast(err.message || "Não foi possível enviar o voto.", true);
      el.submitVoteBtn.disabled = false;
    }
  }

  async function handleToggleClose() {
    const poll = state.polls.find((p) => p.id === state.activePollId);
    if (!poll) return;
    try {
      const updated = await apiRequest(`/api/polls/${encodeURIComponent(poll.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "toggle_close" }),
      });
      const idx = state.polls.findIndex((p) => p.id === updated.id);
      if (idx >= 0) state.polls[idx] = updated;
      render();
      showToast(updated.closed ? "Enquete encerrada." : "Enquete reaberta para votação.");
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function handleResetVotesPrompt() {
    const poll = state.polls.find((p) => p.id === state.activePollId);
    if (!poll) return;
    openConfirmModal(
      "Zerar Todos os Votos?",
      `Isso vai apagar todos os ${poll.totalVotes.toLocaleString("pt-BR")} voto(s) de "${poll.title}" e permitir que todos votem novamente.`,
      async () => {
        try {
          const updated = await apiRequest(`/api/polls/${encodeURIComponent(poll.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ action: "reset" }),
          });
          const idx = state.polls.findIndex((p) => p.id === updated.id);
          if (idx >= 0) state.polls[idx] = updated;
          state.selectedOptionIds.clear();
          state.detailTab = "vote";
          render();
          showToast("Os votos foram zerados.");
        } catch (err) {
          showToast(err.message, true);
        }
      }
    );
  }

  function handleDeletePollPrompt() {
    const poll = state.polls.find((p) => p.id === state.activePollId);
    if (!poll) return;
    openConfirmModal(
      "Excluir Enquete?",
      `Isso excluirá permanentemente "${poll.title}". Essa ação não pode ser desfeita.`,
      async () => {
        state.deletingPollId = poll.id;
        try {
          await apiRequest(`/api/polls/${encodeURIComponent(poll.id)}`, { method: "DELETE" });
          state.polls = state.polls.filter((p) => p.id !== poll.id);
          navigateToDirectory();
          showToast("Enquete excluída.");
        } catch (err) {
          showToast(err.message, true);
        } finally {
          setTimeout(() => {
            if (state.deletingPollId === poll.id) state.deletingPollId = null;
          }, 500);
        }
      }
    );
  }

  function handleExportCsv() {
    const poll = state.polls.find((p) => p.id === state.activePollId);
    if (!poll) return;
    const rows = [["Opção", "Votos", "Porcentagem"]];
    for (const opt of poll.options) {
      const pct = poll.totalVotes > 0 ? ((opt.votes / poll.totalVotes) * 100).toFixed(1).replace(".", ",") + "%" : "0,0%";
      rows.push([opt.text, String(opt.votes), pct]);
    }
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `enquete-${poll.id}-resultados.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Resultados exportados em CSV.");
  }

  async function handleCopyLink() {
    const poll = state.polls.find((p) => p.id === state.activePollId);
    if (!poll) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}#poll/${poll.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Link da enquete copiado para a área de transferência!");
    } catch (_) {
      showToast(`Link de compartilhamento: ${shareUrl}`);
    }
  }

  // Selectable Users & Voter Picker
  async function loadSelectableUsers() {
    try {
      const res = await apiRequest("/api/users/selectable");
      state.selectableUsers = res.users || [];
    } catch (err) {
      showToast(err.message || "Não foi possível carregar a lista de usuários.", true);
      state.selectableUsers = [];
    }
  }

  function renderVoterPicker(listEl, countEl, searchInput, selectedSet) {
    const q = (searchInput.value || "").trim().toLowerCase();
    const visibleUsers = state.selectableUsers.filter((u) => {
      if (!u.active && !selectedSet.has(u.id)) return false;
      if (!q) return true;
      return `${u.name} ${u.username}`.toLowerCase().includes(q);
    });

    const totalSelected = selectedSet.size;
    countEl.textContent = totalSelected === 1 ? "1 selecionado" : `${totalSelected} selecionados`;

    listEl.innerHTML = "";
    if (visibleUsers.length === 0) {
      listEl.innerHTML = '<div class="voters-picker-empty">Nenhum usuário encontrado.</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    for (const u of visibleUsers) {
      const checked = selectedSet.has(u.id);
      const meta = ROLE_META[u.role] || ROLE_META.VOTER;

      const label = document.createElement("label");
      label.className = `voter-picker-item${checked ? " is-checked" : ""}`;

      const left = document.createElement("span");
      left.className = "voter-picker-left";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.addEventListener("change", () => {
        if (cb.checked) selectedSet.add(u.id);
        else selectedSet.delete(u.id);
        label.classList.toggle("is-checked", cb.checked);
        const c = selectedSet.size;
        countEl.textContent = c === 1 ? "1 selecionado" : `${c} selecionados`;
      });

      const textWrap = document.createElement("span");
      textWrap.className = "voter-picker-text";
      textWrap.innerHTML = `
        <span class="voter-picker-name">${escapeHtml(u.name)}${u.active ? "" : " (Inativo)"}</span>
        <span class="voter-picker-handle">@${escapeHtml(u.username)}</span>
      `;

      left.appendChild(cb);
      left.appendChild(textWrap);

      const badge = document.createElement("span");
      badge.className = `role-badge ${meta.cls}`;
      badge.textContent = meta.label;

      label.appendChild(left);
      label.appendChild(badge);
      frag.appendChild(label);
    }
    listEl.appendChild(frag);
  }

  function applyQuickVoterSelection(mode, selectedSet, renderFn) {
    selectedSet.clear();
    if (mode === "all") {
      state.selectableUsers.filter((u) => u.active).forEach((u) => selectedSet.add(u.id));
    } else if (mode === "voters") {
      state.selectableUsers
        .filter((u) => u.active && u.role === "VOTER")
        .forEach((u) => selectedSet.add(u.id));
    }
    renderFn();
  }

  function renderCreateVotersPicker() {
    renderVoterPicker(
      el.createVotersList,
      el.createVotersCount,
      el.createVotersSearch,
      state.createAllowedVoterIds
    );
  }

  function renderEditVotersPicker() {
    renderVoterPicker(
      el.editVotersList,
      el.editVotersCount,
      el.editVotersSearch,
      state.editAllowedVoterIds
    );
  }

  function updateVotersPickerLabel(labelEl, isRestricted, isPrivate) {
    if (isRestricted && isPrivate) {
      labelEl.innerHTML = 'Usuários escolhidos (visualização e voto) <span class="required">*</span>';
    } else if (isRestricted) {
      labelEl.innerHTML = 'Usuários autorizados a votar <span class="required">*</span>';
    } else if (isPrivate) {
      labelEl.innerHTML = 'Usuários escolhidos para visualizar <span class="optional">(além de moderadores e admins)</span>';
    } else {
      labelEl.textContent = "Usuários selecionados";
    }
  }

  function syncCreateVotersSection() {
    const isRestricted = el.optRestrictedVoting.checked;
    const isPrivate = el.optPrivatePoll.checked;
    const show = isRestricted || isPrivate;
    el.createVotersSection.classList.toggle("hidden", !show);
    updateVotersPickerLabel(el.createVotersLabel, isRestricted, isPrivate);
    if (show) renderCreateVotersPicker();
  }

  function syncEditVotersSection() {
    const isRestricted = el.editRestrictedVoting.checked;
    const isPrivate = el.editPrivatePoll.checked;
    const show = isRestricted || isPrivate;
    el.editVotersSection.classList.toggle("hidden", !show);
    updateVotersPickerLabel(el.editVotersLabel, isRestricted, isPrivate);
    if (show) renderEditVotersPicker();
  }

  // Create Poll Modal
  async function openCreateModal() {
    if (!canCreatePoll()) {
      showToast("Apenas administradores e moderadores podem criar enquetes.", true);
      return;
    }
    el.createPollForm.reset();
    el.createFormError.classList.add("hidden");
    state.createAllowedVoterIds.clear();
    el.createVotersSearch.value = "";
    syncCreateVotersSection();
    el.createOptionsList.innerHTML = "";
    addOptionInput("Opção 1");
    addOptionInput("Opção 2");
    addOptionInput("Opção 3");
    el.createModal.classList.remove("hidden");
    setTimeout(() => el.pollTitleInput.focus(), 20);
    await loadSelectableUsers();
    renderCreateVotersPicker();
  }

  function closeCreateModal() {
    el.createModal.classList.add("hidden");
  }

  // Manage Poll Voters Modal
  async function openPollVotersModal() {
    const poll = state.polls.find((p) => p.id === state.activePollId);
    if (!poll || !(poll.canManage || computeCanManage(poll))) return;

    el.pollVotersModalSubtitle.textContent = poll.title;
    el.pollVotersError.classList.add("hidden");
    el.editVotersSearch.value = "";
    el.editPrivatePoll.checked = Boolean(poll.privatePoll);
    el.editRestrictedVoting.checked = Boolean(poll.restrictedVoting);
    state.editAllowedVoterIds = new Set(poll.allowedVoterIds || []);
    syncEditVotersSection();
    el.editVotersList.innerHTML = '<div class="voters-picker-empty">Carregando usuários…</div>';
    el.pollVotersModal.classList.remove("hidden");

    await loadSelectableUsers();
    renderEditVotersPicker();
  }

  function closePollVotersModal() {
    el.pollVotersModal.classList.add("hidden");
  }

  async function handlePollVotersSubmit(e) {
    e.preventDefault();
    const poll = state.polls.find((p) => p.id === state.activePollId);
    if (!poll) return;

    const privatePoll = el.editPrivatePoll.checked;
    const restrictedVoting = el.editRestrictedVoting.checked;
    const allowedVoterIds = Array.from(state.editAllowedVoterIds);
    if (restrictedVoting && allowedVoterIds.length === 0) {
      el.pollVotersError.textContent = "Selecione pelo menos 1 usuário autorizado para a votação restrita.";
      el.pollVotersError.classList.remove("hidden");
      return;
    }

    el.pollVotersError.classList.add("hidden");
    el.savePollVotersBtn.disabled = true;
    try {
      const updated = await apiRequest(`/api/polls/${encodeURIComponent(poll.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          action: "update_voters",
          privatePoll,
          restrictedVoting,
          allowedVoterIds: restrictedVoting || privatePoll ? allowedVoterIds : [],
        }),
      });
      const idx = state.polls.findIndex((p) => p.id === updated.id);
      if (idx >= 0) state.polls[idx] = updated;
      closePollVotersModal();
      render();
      const summaryParts = [];
      if (updated.privatePoll) summaryParts.push("privada");
      if (updated.restrictedVoting) summaryParts.push(`voto restrito (${updated.allowedVoterCount})`);
      showToast(
        summaryParts.length > 0
          ? `Permissões salvas: enquete ${summaryParts.join(" e ")}.`
          : "Enquete definida como pública e aberta para todos os usuários autenticados."
      );
    } catch (err) {
      el.pollVotersError.textContent = err.message || "Falha ao atualizar permissões de acesso.";
      el.pollVotersError.classList.remove("hidden");
    } finally {
      el.savePollVotersBtn.disabled = false;
    }
  }

  function addOptionInput(placeholderText = "") {
    const count = el.createOptionsList.children.length;
    if (count >= 12) return;

    const row = document.createElement("div");
    row.className = "option-input-row";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "form-input";
    input.maxLength = 120;
    input.placeholder = placeholderText || `Opção ${count + 1}`;
    input.setAttribute("aria-label", `Opção da enquete ${count + 1}`);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addOptionInput();
        const inputs = el.createOptionsList.querySelectorAll("input");
        inputs[inputs.length - 1]?.focus();
      }
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "option-remove-btn";
    removeBtn.setAttribute("aria-label", `Remover opção ${count + 1}`);
    removeBtn.textContent = "×";
    removeBtn.addEventListener("click", () => {
      row.remove();
      syncOptionRowControls();
    });

    row.appendChild(input);
    row.appendChild(removeBtn);
    el.createOptionsList.appendChild(row);
    syncOptionRowControls();
  }

  function syncOptionRowControls() {
    const rows = Array.from(el.createOptionsList.children);
    rows.forEach((row, idx) => {
      const inp = row.querySelector("input");
      const btn = row.querySelector("button");
      if (inp) {
        inp.placeholder = `Opção ${idx + 1}`;
        inp.setAttribute("aria-label", `Opção da enquete ${idx + 1}`);
      }
      if (btn) {
        btn.disabled = rows.length <= 2;
        btn.setAttribute("aria-label", `Remover opção ${idx + 1}`);
      }
    });
    el.addOptionBtn.disabled = rows.length >= 12;
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    const title = el.pollTitleInput.value.trim();
    const description = el.pollDescInput.value.trim();
    const options = Array.from(el.createOptionsList.querySelectorAll("input"))
      .map((inp) => inp.value.trim())
      .filter(Boolean);

    if (!title) {
      showCreateError("Informe uma pergunta para a enquete.");
      el.pollTitleInput.focus();
      return;
    }
    if (options.length < 2) {
      showCreateError("Informe pelo menos 2 opções de resposta.");
      return;
    }
    const restrictedVoting = el.optRestrictedVoting.checked;
    const privatePoll = el.optPrivatePoll.checked;
    const allowedVoterIds = Array.from(state.createAllowedVoterIds);
    if (restrictedVoting && allowedVoterIds.length === 0) {
      showCreateError("Selecione pelo menos 1 usuário autorizado para a votação restrita.");
      return;
    }

    el.createFormError.classList.add("hidden");
    el.submitCreateBtn.disabled = true;

    try {
      const created = await apiRequest("/api/polls", {
        method: "POST",
        body: JSON.stringify({
          title,
          description,
          options,
          multipleChoice: el.optMultipleChoice.checked,
          allowMultipleVotes: el.optAllowRevote.checked,
          secretBallot: el.optSecretBallot.checked,
          restrictedVoting,
          privatePoll,
          allowedVoterIds: restrictedVoting || privatePoll ? allowedVoterIds : [],
        }),
      });
      const existingIdx = state.polls.findIndex((p) => p.id === created.id);
      if (existingIdx >= 0) {
        state.polls[existingIdx] = created;
      } else {
        state.polls.unshift(created);
      }
      closeCreateModal();
      openPoll(created.id);
      showToast("Enquete publicada! Compartilhe o link para receber votos.");
    } catch (err) {
      showCreateError(err.message || "Falha ao criar a enquete.");
    } finally {
      el.submitCreateBtn.disabled = false;
    }
  }

  function showCreateError(msg) {
    el.createFormError.textContent = msg;
    el.createFormError.classList.remove("hidden");
  }

  // =========================================================================
  // Relatórios (Individual, Geral e por Seleção)
  // =========================================================================

  async function openSinglePollReport(pollId) {
    el.reportScopeBar.classList.add("hidden");
    el.reportModalTitle.textContent = "Relatório Detalhado da Enquete";
    el.reportModalSubtitle.textContent = "Carregando dados…";
    el.reportContent.innerHTML = '<div class="report-empty">Gerando relatório detalhado…</div>';
    el.reportModal.classList.remove("hidden");

    try {
      const data = await apiRequest(`/api/polls/${encodeURIComponent(pollId)}/report`);
      state.activeReport = { mode: "single", scope: "single", data };
      el.reportModalSubtitle.textContent = `Gerado em ${formatDateTime(data.generatedAt)} por ${data.generatedBy}`;
      renderSinglePollReport(data);
    } catch (err) {
      el.reportContent.innerHTML = `<div class="report-empty">${escapeHtml(err.message || "Falha ao carregar relatório.")}</div>`;
    }
  }

  async function openSummaryReport(scope = "all") {
    el.reportScopeBar.classList.remove("hidden");
    el.reportModal.classList.remove("hidden");
    state.activeReport = { mode: "summary", scope, data: null };
    updateReportScopeUi(scope);
    await fetchAndRenderSummaryReport(scope);
  }

  function updateReportScopeUi(scope) {
    const isAll = scope === "all";
    el.scopeTabAll.classList.toggle("is-active", isAll);
    el.scopeTabAll.setAttribute("aria-selected", String(isAll));
    el.scopeTabSelected.classList.toggle("is-active", !isAll);
    el.scopeTabSelected.setAttribute("aria-selected", String(!isAll));
    el.reportPickerActions.classList.toggle("hidden", isAll);
    el.reportPollPicker.classList.toggle("hidden", isAll);
    el.reportModalTitle.textContent = isAll
      ? "Relatório Geral de Enquetes"
      : "Relatório de Enquetes Selecionadas";

    if (!isAll) {
      renderReportPollPicker();
    }
  }

  function renderReportPollPicker() {
    el.reportPollPicker.innerHTML = "";
    for (const poll of state.polls) {
      const checked = state.selectedPollIds.has(poll.id);
      const item = document.createElement("label");
      item.className = "picker-item";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.addEventListener("change", async () => {
        if (cb.checked) state.selectedPollIds.add(poll.id);
        else state.selectedPollIds.delete(poll.id);
        renderDirectory();
        await fetchAndRenderSummaryReport("selected");
      });
      const text = document.createElement("span");
      text.textContent = poll.title;
      text.title = poll.title;
      item.appendChild(cb);
      item.appendChild(text);
      el.reportPollPicker.appendChild(item);
    }
  }

  async function fetchAndRenderSummaryReport(scope) {
    if (scope === "selected" && state.selectedPollIds.size === 0) {
      state.activeReport = { mode: "summary", scope: "selected", data: null };
      el.reportModalSubtitle.textContent = "Selecione ao menos uma enquete acima para gerar o relatório.";
      el.reportContent.innerHTML =
        '<div class="report-empty">Nenhuma enquete selecionada. Marque uma ou mais enquetes na lista acima para visualizar o relatório.</div>';
      setReportExportButtonsEnabled(false);
      return;
    }

    el.reportModalSubtitle.textContent = "Gerando relatório consolidado…";
    el.reportContent.innerHTML = '<div class="report-empty">Calculando estatísticas…</div>';
    setReportExportButtonsEnabled(false);

    try {
      const qs =
        scope === "selected"
          ? `?ids=${encodeURIComponent(Array.from(state.selectedPollIds).join(","))}`
          : "";
      const data = await apiRequest(`/api/reports/summary${qs}`);
      state.activeReport = { mode: "summary", scope, data };
      const count = data.summary.totalPolls;
      el.reportModalSubtitle.textContent = `${count} ${count === 1 ? "enquete incluída" : "enquetes incluídas"} · Gerado em ${formatDateTime(data.generatedAt)} por ${data.generatedBy}`;
      renderSummaryReport(data);
      setReportExportButtonsEnabled(true);
    } catch (err) {
      el.reportContent.innerHTML = `<div class="report-empty">${escapeHtml(err.message || "Falha ao gerar relatório.")}</div>`;
    }
  }

  function setReportExportButtonsEnabled(enabled) {
    el.reportExportCsvBtn.disabled = !enabled;
    el.reportExportJsonBtn.disabled = !enabled;
    el.reportPrintBtn.disabled = !enabled;
  }

  function renderSinglePollReport(data) {
    setReportExportButtonsEnabled(true);
    const p = data.poll;
    const leaderText =
      p.leaders.length === 0
        ? "Sem votos"
        : p.isTie
        ? `Empate (${p.leaders.join(" / ")})`
        : p.leaders[0];
    const marginText =
      p.totalVotes === 0
        ? "—"
        : p.isTie
        ? "0 votos (empate)"
        : `+${p.leadMarginVotes.toLocaleString("pt-BR")} voto(s) (${formatPtNumber(p.leadMarginPct)} p.p.)`;

    el.reportContent.innerHTML = `
      <div class="report-doc-header">
        <div>
          <h3>${escapeHtml(p.title)}</h3>
          ${p.description ? `<p class="detail-description">${escapeHtml(p.description)}</p>` : ""}
          <div class="report-meta-list">
            <span>ID: <strong>${escapeHtml(p.id)}</strong></span>
            <span>Criada por: <strong>${escapeHtml(p.createdByName)}</strong></span>
            <span>Data de criação: <strong>${formatDateTime(p.createdAt)}</strong></span>
            <span>Modo: <strong>${p.multipleChoice ? "Múltipla escolha" : "Escolha única"}${p.privatePoll ? " · Privada" : ""}${p.secretBallot ? " · Votação secreta" : ""}${p.restrictedVoting ? ` · Restrita (${p.allowedVoterCount} autorizados)` : ""}${p.allowMultipleVotes ? " · Quiosque" : ""}</strong></span>
          </div>
        </div>
        <div class="badge-row">
          ${p.privatePoll ? privateBadgeHtml("Enquete privada") : ""}
          ${p.secretBallot ? secretBadgeHtml("Votação secreta") : ""}
          ${p.restrictedVoting ? restrictedBadgeHtml(`Restrita (${p.allowedVoterCount})`) : ""}
          <span class="badge ${p.closed ? "badge-closed" : "badge-open"}">${p.closed ? "Encerrada" : "Aberta"}</span>
        </div>
      </div>

      <div class="report-kpi-grid">
        <div class="report-kpi">
          <span class="report-kpi-label">Total de Votos</span>
          <span class="report-kpi-value">${p.totalVotes.toLocaleString("pt-BR")}</span>
          <span class="report-kpi-sub">${p.options.length} opções disponíveis</span>
        </div>
        <div class="report-kpi">
          <span class="report-kpi-label">Votantes Autenticados</span>
          <span class="report-kpi-value">${p.voterCount.toLocaleString("pt-BR")}</span>
          <span class="report-kpi-sub">${
            p.restrictedVoting
              ? `de ${p.allowedVoterCount.toLocaleString("pt-BR")} autorizado(s) (${p.allowedVoterCount > 0 ? formatPtNumber((p.voterCount * 100) / p.allowedVoterCount) : "0,0"}%)`
              : p.secretBallot
              ? "Participação sem vínculo com o voto"
              : "Registros vinculados à conta"
          }</span>
        </div>
        <div class="report-kpi">
          <span class="report-kpi-label">${p.closed ? "Opção Vencedora" : "Na Liderança"}</span>
          <span class="report-kpi-value" style="font-size:1.02rem">${escapeHtml(leaderText)}</span>
          <span class="report-kpi-sub">${p.isTie ? "Empate na 1ª posição" : "1º lugar no ranking"}</span>
        </div>
        <div class="report-kpi">
          <span class="report-kpi-label">Margem de Vantagem</span>
          <span class="report-kpi-value" style="font-size:1.02rem">${escapeHtml(marginText)}</span>
          <span class="report-kpi-sub">Diferença para o 2º lugar</span>
        </div>
      </div>

      ${renderPollBreakdownSectionHtml(p, false)}
      ${renderPollAllowedVotersSectionHtml(p)}
      ${renderPollAuditSectionHtml(p)}
    `;
  }

  function renderSummaryReport(data) {
    const s = data.summary;
    const scopeTitle =
      data.scope === "selected"
        ? `Relatório Consolidado — ${s.totalPolls} ${s.totalPolls === 1 ? "Enquete Selecionada" : "Enquetes Selecionadas"}`
        : `Relatório Geral — Todas as Enquetes (${s.totalPolls})`;

    const comparisonRows = data.polls
      .map((p) => {
        const top = p.options[0];
        const leaderLabel =
          p.leaders.length === 0
            ? "Sem votos"
            : p.isTie
            ? `Empate (${p.leaders.length} opções)`
            : p.leaders[0];
        const topPct = top && p.totalVotes > 0 ? `${formatPtNumber(top.percent)}%` : "0,0%";
        return `
          <tr>
            <td><strong>${escapeHtml(p.title)}</strong></td>
            <td><span class="badge ${p.closed ? "badge-closed" : "badge-open"}">${p.closed ? "Encerrada" : "Aberta"}</span></td>
            <td>${p.multipleChoice ? "Múltipla" : "Única"}${p.privatePoll ? " · Privada" : ""}${p.secretBallot ? " · Secreta" : ""}${p.restrictedVoting ? " · Restrita" : ""}</td>
            <td>${escapeHtml(p.createdByName)}</td>
            <td class="num"><strong>${p.totalVotes.toLocaleString("pt-BR")}</strong></td>
            <td class="num">${p.voterCount.toLocaleString("pt-BR")}</td>
            <td>${escapeHtml(leaderLabel)} (${topPct})</td>
          </tr>
        `;
      })
      .join("");

    const detailSections = data.polls
      .map((p) => renderPollBreakdownSectionHtml(p, true))
      .join("");

    el.reportContent.innerHTML = `
      <div class="report-doc-header">
        <div>
          <h3>${escapeHtml(scopeTitle)}</h3>
          <div class="report-meta-list">
            <span>Gerado em: <strong>${formatDateTime(data.generatedAt)}</strong></span>
            <span>Responsável: <strong>${escapeHtml(data.generatedBy)}</strong></span>
          </div>
        </div>
      </div>

      <div class="report-kpi-grid">
        <div class="report-kpi">
          <span class="report-kpi-label">Enquetes Analisadas</span>
          <span class="report-kpi-value">${s.totalPolls.toLocaleString("pt-BR")}</span>
          <span class="report-kpi-sub">${s.openPolls} aberta(s) · ${s.closedPolls} encerrada(s)</span>
        </div>
        <div class="report-kpi">
          <span class="report-kpi-label">Total de Votos</span>
          <span class="report-kpi-value">${s.totalVotes.toLocaleString("pt-BR")}</span>
          <span class="report-kpi-sub">Soma de todas as opções</span>
        </div>
        <div class="report-kpi">
          <span class="report-kpi-label">Média por Enquete</span>
          <span class="report-kpi-value">${formatPtNumber(s.avgVotesPerPoll)}</span>
          <span class="report-kpi-sub">Votos médios por enquete</span>
        </div>
        <div class="report-kpi">
          <span class="report-kpi-label">Mais Votada</span>
          <span class="report-kpi-value">${s.mostVotedPollVotes.toLocaleString("pt-BR")} votos</span>
          <span class="report-kpi-sub" title="${escapeHtml(s.mostVotedPollTitle)}">${escapeHtml(s.mostVotedPollTitle || "—")}</span>
        </div>
      </div>

      <div class="report-section">
        <div class="report-section-head">
          <h4>Quadro Comparativo das Enquetes</h4>
        </div>
        <div class="report-table-wrap">
          <table class="report-table">
            <thead>
              <tr>
                <th>Enquete</th>
                <th>Status</th>
                <th>Tipo</th>
                <th>Criador</th>
                <th class="num">Votos</th>
                <th class="num">Autenticados</th>
                <th>Líder / Vencedora</th>
              </tr>
            </thead>
            <tbody>${comparisonRows}</tbody>
          </table>
        </div>
      </div>

      ${detailSections}
    `;
  }

  function renderPollBreakdownSectionHtml(p, showPollHeader) {
    const rows = p.options
      .map((opt) => {
        const statusTag =
          p.totalVotes === 0
            ? "—"
            : opt.isLeader
            ? `<span class="result-tag tag-leader">${p.isTie ? "Empate" : p.closed ? "Vencedora" : "Líder"}</span>`
            : `${opt.rank}º lugar`;
        return `
          <tr>
            <td class="num">#${opt.rank}</td>
            <td><strong>${escapeHtml(opt.text)}</strong></td>
            <td class="num">${opt.votes.toLocaleString("pt-BR")}</td>
            <td class="num">${formatPtNumber(opt.percent)}%</td>
            <td class="report-bar-cell">
              <div class="mini-track" aria-hidden="true">
                <div class="mini-fill" style="width: ${Math.min(100, Number(opt.percent) || 0)}%"></div>
              </div>
            </td>
            <td>${statusTag}</td>
          </tr>
        `;
      })
      .join("");

    const headHtml = showPollHeader
      ? `<div class="report-section-head">
          <div>
            <h4>${escapeHtml(p.title)}</h4>
            <div class="report-meta-list">
              <span>${p.closed ? "Encerrada" : "Aberta"}</span>
              <span>•</span>
              <span>${p.multipleChoice ? "Múltipla escolha" : "Escolha única"}</span>
              ${p.privatePoll ? "<span>•</span><span>Enquete privada</span>" : ""}
              ${p.secretBallot ? "<span>•</span><span>Votação secreta</span>" : ""}
              ${p.restrictedVoting ? `<span>•</span><span>Restrita (${p.allowedVoterCount} autorizados)</span>` : ""}
              <span>•</span>
              <span>Por ${escapeHtml(p.createdByName)}</span>
              <span>•</span>
              <span>${p.totalVotes.toLocaleString("pt-BR")} votos</span>
            </div>
          </div>
          <div class="badge-row">
            ${p.privatePoll ? privateBadgeHtml("Privada") : ""}
            ${p.secretBallot ? secretBadgeHtml("Secreta") : ""}
            ${p.restrictedVoting ? restrictedBadgeHtml("Restrita") : ""}
            <span class="badge ${p.closed ? "badge-closed" : "badge-open"}">${p.closed ? "Encerrada" : "Aberta"}</span>
          </div>
        </div>`
      : `<div class="report-section-head"><h4>Distribuição Detalhada dos Votos</h4></div>`;

    return `
      <div class="report-section">
        ${headHtml}
        <div class="report-table-wrap">
          <table class="report-table">
            <thead>
              <tr>
                <th class="num">Pos.</th>
                <th>Opção</th>
                <th class="num">Votos</th>
                <th class="num">%</th>
                <th>Proporção</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderPollAllowedVotersSectionHtml(p) {
    if (!p.includeAllowedVoters || (!p.restrictedVoting && !p.privatePoll)) return "";
    const list = p.allowedVoters || [];
    const chips = list
      .map((u) => {
        const meta = ROLE_META[u.role] || ROLE_META.VOTER;
        return `<span class="allowed-voter-chip"><span>${escapeHtml(u.name)}</span><span class="user-row-handle">@${escapeHtml(u.username)}</span><span class="role-badge ${meta.cls}">${meta.label}</span></span>`;
      })
      .join("");
    const sectionTitle =
      p.privatePoll && p.restrictedVoting
        ? `Usuários Escolhidos — Acesso e Voto (${list.length})`
        : p.privatePoll
        ? `Usuários Escolhidos para Visualização (${list.length})`
        : `Votantes Autorizados (${list.length})`;
    const extraNote = p.privatePoll
      ? '<p class="confirm-text" style="margin:0">Além dos usuários escolhidos abaixo, moderadores e administradores também podem visualizar esta enquete privada.</p>'
      : "";
    return `
      <div class="report-section">
        <div class="report-section-head">
          <h4>${sectionTitle}</h4>
          <span class="badge badge-mode">Visível apenas para gestores</span>
        </div>
        ${extraNote}
        ${list.length > 0 ? `<div class="allowed-voters-chips">${chips}</div>` : '<p class="confirm-text" style="margin:0">Nenhum usuário adicional selecionado.</p>'}
      </div>
    `;
  }

  function renderPollAuditSectionHtml(p) {
    if (p.secretBallot) {
      return `
        <div class="report-section">
          <div class="report-section-head">
            <h4>Auditoria Individual (Votação Secreta)</h4>
            ${secretBadgeHtml("Sigilo garantido")}
          </div>
          <p class="confirm-text" style="margin:0">Esta enquete utiliza votação secreta. Os votos computados não são associados às contas dos votantes — apenas o registro de participação é mantido para evitar duplicidade.</p>
        </div>
      `;
    }
    if (!p.includeAudit) return "";
    if (!p.voterAudit || p.voterAudit.length === 0) {
      return `
        <div class="report-section">
          <div class="report-section-head"><h4>Auditoria de Votos Autenticados</h4></div>
          <p class="confirm-text" style="margin:0">Nenhum voto vinculado a contas autenticadas foi registrado nesta enquete até o momento.</p>
        </div>
      `;
    }
    const rows = p.voterAudit
      .map((entry) => {
        const meta = ROLE_META[entry.role] || ROLE_META.VOTER;
        return `
          <tr>
            <td><strong>${escapeHtml(entry.name)}</strong> <span class="user-row-handle">@${escapeHtml(entry.username)}</span></td>
            <td><span class="role-badge ${meta.cls}">${meta.label}</span></td>
            <td>${escapeHtml(entry.choices.join(", "))}</td>
          </tr>
        `;
      })
      .join("");

    return `
      <div class="report-section">
        <div class="report-section-head">
          <h4>Auditoria de Votos Autenticados (${p.voterAudit.length})</h4>
          <span class="badge badge-mode">Visível apenas para gestores</span>
        </div>
        <div class="report-table-wrap">
          <table class="report-table">
            <thead>
              <tr>
                <th>Participante</th>
                <th>Perfil</th>
                <th>Opção(ões) Escolhida(s)</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function closeReportModal() {
    el.reportModal.classList.add("hidden");
  }

  function handleExportActiveReportCsv() {
    if (!state.activeReport || !state.activeReport.data) return;
    const { mode, scope, data } = state.activeReport;
    const pollsList = mode === "single" ? [data.poll] : data.polls;
    const rows = [
      ["ID Enquete", "Enquete", "Status", "Tipo", "Enquete Privada", "Votação Secreta", "Votação Restrita", "Usuários Escolhidos", "Criador", "Posição", "Opção", "Votos", "Porcentagem", "Total Enquete", "Votantes Autenticados"],
    ];
    for (const p of pollsList) {
      for (const opt of p.options) {
        rows.push([
          p.id,
          p.title,
          p.closed ? "Encerrada" : "Aberta",
          p.multipleChoice ? "Múltipla escolha" : "Escolha única",
          p.privatePoll ? "Sim" : "Não",
          p.secretBallot ? "Sim" : "Não",
          p.restrictedVoting ? "Sim" : "Não",
          p.restrictedVoting || p.privatePoll ? String(p.allowedVoterCount) : "Todos",
          p.createdByName,
          String(opt.rank),
          opt.text,
          String(opt.votes),
          `${formatPtNumber(opt.percent)}%`,
          String(p.totalVotes),
          String(p.voterCount),
        ]);
      }
    }
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const filename =
      mode === "single"
        ? `relatorio-enquete-${data.poll.id}.csv`
        : scope === "selected"
        ? "relatorio-enquetes-selecionadas.csv"
        : "relatorio-geral-enquetes.csv";
    triggerFileDownload("\uFEFF" + csv, filename, "text/csv;charset=utf-8;");
    showToast("Relatório exportado em CSV.");
  }

  function handleExportActiveReportJson() {
    if (!state.activeReport || !state.activeReport.data) return;
    const { mode, scope, data } = state.activeReport;
    const filename =
      mode === "single"
        ? `relatorio-enquete-${data.poll.id}.json`
        : scope === "selected"
        ? "relatorio-enquetes-selecionadas.json"
        : "relatorio-geral-enquetes.json";
    triggerFileDownload(JSON.stringify(data, null, 2), filename, "application/json;charset=utf-8;");
    showToast("Relatório exportado em JSON.");
  }

  function triggerFileDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function formatDateTime(ts) {
    return new Date(ts).toLocaleString("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  }

  function formatPtNumber(val) {
    const num = Number(val);
    if (Number.isNaN(num)) return String(val);
    return num.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  // Confirm Modal
  function openConfirmModal(title, message, onConfirm) {
    el.confirmModalTitle.textContent = title;
    el.confirmModalMessage.textContent = message;
    state.confirmCallback = onConfirm;
    el.confirmModal.classList.remove("hidden");
    el.confirmOkBtn.focus();
  }

  function closeConfirmModal() {
    el.confirmModal.classList.add("hidden");
    state.confirmCallback = null;
  }

  // Utilities
  function getLeader(poll) {
    if (!poll.options || poll.options.length === 0) return null;
    return poll.options.reduce((best, cur) => (cur.votes > best.votes ? cur : best), poll.options[0]);
  }

  function formatRelativeDate(ts) {
    const diffMs = Date.now() - ts;
    const mins = Math.floor(diffMs / 60_000);
    if (mins < 1) return "agora mesmo";
    if (mins < 60) return `há ${mins} min`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `há ${hours} h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `há ${days} d`;
    return "em " + new Date(ts).toLocaleDateString("pt-BR");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message, isError = false) {
    const node = document.createElement("div");
    node.className = `toast${isError ? " is-error" : ""}`;
    node.textContent = message;
    el.toastRegion.appendChild(node);
    setTimeout(() => {
      node.style.opacity = "0";
      node.style.transition = "opacity 0.25s ease";
      setTimeout(() => node.remove(), 260);
    }, 3200);
  }

  // Event Wiring
  function bindEvents() {
    el.brandHomeBtn.addEventListener("click", navigateToDirectory);
    el.backToListBtn.addEventListener("click", navigateToDirectory);
    el.themeToggleBtn.addEventListener("click", toggleTheme);

    // Auth
    el.openAuthBtn.addEventListener("click", () => openAuthModal("login"));
    el.guestLoginBtn.addEventListener("click", () => openAuthModal("login"));
    el.closeAuthModal.addEventListener("click", closeAuthModal);
    el.authTabLogin.addEventListener("click", () => switchAuthTab("login"));
    el.authTabRegister.addEventListener("click", () => switchAuthTab("register"));
    el.loginForm.addEventListener("submit", handleLoginSubmit);
    el.registerForm.addEventListener("submit", handleRegisterSubmit);
    el.openChangePassBtn.addEventListener("click", () => openChangePasswordModal(false));
    el.closeChangePassModal.addEventListener("click", () => closeChangePasswordModal(false));
    el.changePassCancelBtn.addEventListener("click", () => closeChangePasswordModal(false));
    el.changePassLogoutBtn.addEventListener("click", handleLogout);
    el.changePassForm.addEventListener("submit", handleChangePasswordSubmit);
    el.changePassModal.addEventListener("click", (e) => {
      if (e.target === el.changePassModal) closeChangePasswordModal(false);
    });

    el.logoutBtn.addEventListener("click", handleLogout);
    el.authModal.addEventListener("click", (e) => {
      if (e.target === el.authModal) closeAuthModal();
    });
    el.demoChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        el.loginUsername.value = chip.dataset.demoUser || "";
        el.loginPassword.value = chip.dataset.demoPass || "";
        el.loginError.classList.add("hidden");
        el.loginSubmitBtn.focus();
      });
    });

    // Users Admin
    el.openUsersBtn.addEventListener("click", openUsersModal);
    el.closeUsersModal.addEventListener("click", closeUsersModal);
    el.adminCreateUserForm.addEventListener("submit", handleAdminCreateUser);
    el.usersModal.addEventListener("click", (e) => {
      if (e.target === el.usersModal) closeUsersModal();
    });

    // Reset Pass
    el.resetPassCancelBtn.addEventListener("click", closeResetPassModal);
    el.resetPassForm.addEventListener("submit", handleResetPassSubmit);
    el.resetPassModal.addEventListener("click", (e) => {
      if (e.target === el.resetPassModal) closeResetPassModal();
    });

    // Create Poll
    el.openCreateBtn.addEventListener("click", openCreateModal);
    el.emptyCreateBtn.addEventListener("click", openCreateModal);
    el.closeCreateModal.addEventListener("click", closeCreateModal);
    el.cancelCreateBtn.addEventListener("click", closeCreateModal);
    el.addOptionBtn.addEventListener("click", () => addOptionInput());
    el.optRestrictedVoting.addEventListener("change", syncCreateVotersSection);
    el.optPrivatePoll.addEventListener("change", syncCreateVotersSection);
    el.createVotersSearch.addEventListener("input", renderCreateVotersPicker);
    el.createVotersAll.addEventListener("click", () =>
      applyQuickVoterSelection("all", state.createAllowedVoterIds, renderCreateVotersPicker)
    );
    el.createVotersOnly.addEventListener("click", () =>
      applyQuickVoterSelection("voters", state.createAllowedVoterIds, renderCreateVotersPicker)
    );
    el.createVotersClear.addEventListener("click", () =>
      applyQuickVoterSelection("clear", state.createAllowedVoterIds, renderCreateVotersPicker)
    );
    el.createPollForm.addEventListener("submit", handleCreateSubmit);
    el.createModal.addEventListener("click", (e) => {
      if (e.target === el.createModal) closeCreateModal();
    });

    // Manage Poll Voters
    el.manageVotersBtn.addEventListener("click", openPollVotersModal);
    el.closePollVotersModal.addEventListener("click", closePollVotersModal);
    el.cancelPollVotersBtn.addEventListener("click", closePollVotersModal);
    el.editRestrictedVoting.addEventListener("change", syncEditVotersSection);
    el.editPrivatePoll.addEventListener("change", syncEditVotersSection);
    el.editVotersSearch.addEventListener("input", renderEditVotersPicker);
    el.editVotersAll.addEventListener("click", () =>
      applyQuickVoterSelection("all", state.editAllowedVoterIds, renderEditVotersPicker)
    );
    el.editVotersOnly.addEventListener("click", () =>
      applyQuickVoterSelection("voters", state.editAllowedVoterIds, renderEditVotersPicker)
    );
    el.editVotersClear.addEventListener("click", () =>
      applyQuickVoterSelection("clear", state.editAllowedVoterIds, renderEditVotersPicker)
    );
    el.pollVotersForm.addEventListener("submit", handlePollVotersSubmit);
    el.pollVotersModal.addEventListener("click", (e) => {
      if (e.target === el.pollVotersModal) closePollVotersModal();
    });

    // Confirm
    el.confirmCancelBtn.addEventListener("click", closeConfirmModal);
    el.confirmModal.addEventListener("click", (e) => {
      if (e.target === el.confirmModal) closeConfirmModal();
    });
    el.confirmOkBtn.addEventListener("click", async () => {
      const cb = state.confirmCallback;
      closeConfirmModal();
      if (cb) await cb();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!el.confirmModal.classList.contains("hidden")) closeConfirmModal();
        else if (!el.reportModal.classList.contains("hidden")) closeReportModal();
        else if (!el.changePassModal.classList.contains("hidden")) closeChangePasswordModal(false);
        else if (!el.resetPassModal.classList.contains("hidden")) closeResetPassModal();
        else if (!el.usersModal.classList.contains("hidden")) closeUsersModal();
        else if (!el.pollVotersModal.classList.contains("hidden")) closePollVotersModal();
        else if (!el.createModal.classList.contains("hidden")) closeCreateModal();
        else if (!el.authModal.classList.contains("hidden")) closeAuthModal();
      }
    });

    // Selection Mode & Reports
    el.toggleSelectModeBtn.addEventListener("click", () => setSelectMode(!state.selectMode));
    el.exitSelectModeBtn.addEventListener("click", () => setSelectMode(false));
    el.selectAllPollsBtn.addEventListener("click", () => {
      state.polls.forEach((p) => state.selectedPollIds.add(p.id));
      renderDirectory();
    });
    el.selectOpenPollsBtn.addEventListener("click", () => {
      state.selectedPollIds.clear();
      state.polls.filter((p) => !p.closed).forEach((p) => state.selectedPollIds.add(p.id));
      renderDirectory();
    });
    el.selectClosedPollsBtn.addEventListener("click", () => {
      state.selectedPollIds.clear();
      state.polls.filter((p) => p.closed).forEach((p) => state.selectedPollIds.add(p.id));
      renderDirectory();
    });
    el.clearSelectionBtn.addEventListener("click", () => {
      state.selectedPollIds.clear();
      renderDirectory();
    });
    el.generateSelectedReportBtn.addEventListener("click", () => openSummaryReport("selected"));
    el.openGeneralReportBtn.addEventListener("click", () => openSummaryReport("all"));
    el.openPollReportBtn.addEventListener("click", () => {
      if (state.activePollId) openSinglePollReport(state.activePollId);
    });

    el.closeReportModal.addEventListener("click", closeReportModal);
    el.reportModal.addEventListener("click", (e) => {
      if (e.target === el.reportModal) closeReportModal();
    });
    el.scopeTabAll.addEventListener("click", () => {
      updateReportScopeUi("all");
      fetchAndRenderSummaryReport("all");
    });
    el.scopeTabSelected.addEventListener("click", () => {
      updateReportScopeUi("selected");
      fetchAndRenderSummaryReport("selected");
    });
    el.pickerSelectAll.addEventListener("click", () => {
      state.polls.forEach((p) => state.selectedPollIds.add(p.id));
      renderReportPollPicker();
      renderDirectory();
      fetchAndRenderSummaryReport("selected");
    });
    el.pickerSelectOpen.addEventListener("click", () => {
      state.selectedPollIds.clear();
      state.polls.filter((p) => !p.closed).forEach((p) => state.selectedPollIds.add(p.id));
      renderReportPollPicker();
      renderDirectory();
      fetchAndRenderSummaryReport("selected");
    });
    el.pickerSelectClosed.addEventListener("click", () => {
      state.selectedPollIds.clear();
      state.polls.filter((p) => p.closed).forEach((p) => state.selectedPollIds.add(p.id));
      renderReportPollPicker();
      renderDirectory();
      fetchAndRenderSummaryReport("selected");
    });
    el.pickerClear.addEventListener("click", () => {
      state.selectedPollIds.clear();
      renderReportPollPicker();
      renderDirectory();
      fetchAndRenderSummaryReport("selected");
    });
    el.reportExportCsvBtn.addEventListener("click", handleExportActiveReportCsv);
    el.reportExportJsonBtn.addEventListener("click", handleExportActiveReportJson);
    el.reportPrintBtn.addEventListener("click", () => window.print());

    el.filterTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        state.filter = tab.dataset.filter || "all";
        el.filterTabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle("is-active", active);
          t.setAttribute("aria-selected", String(active));
        });
        renderDirectory();
      });
    });

    el.pollSearch.addEventListener("input", (e) => {
      state.search = e.target.value;
      renderDirectory();
    });

    el.tabVote.addEventListener("click", () => {
      state.detailTab = "vote";
      renderDetail();
    });
    el.tabResults.addEventListener("click", () => {
      state.detailTab = "results";
      renderDetail();
    });
    el.peekResultsBtn.addEventListener("click", () => {
      state.detailTab = "results";
      renderDetail();
    });

    el.voteForm.addEventListener("submit", handleVoteSubmit);
    el.copyLinkBtn.addEventListener("click", handleCopyLink);
    el.toggleCloseBtn.addEventListener("click", handleToggleClose);
    el.exportCsvBtn.addEventListener("click", handleExportCsv);
    el.resetVotesBtn.addEventListener("click", handleResetVotesPrompt);
    el.deletePollBtn.addEventListener("click", handleDeletePollPrompt);

    window.addEventListener("hashchange", parseRouteFromHash);
  }

  async function init() {
    initTheme();
    bindEvents();
    await initDataSource();
    parseRouteFromHash();
  }

  init();
})();
