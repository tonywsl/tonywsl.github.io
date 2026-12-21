/* ==========================================================================
   Tony Wang · Private Space — owner admin console
   --------------------------------------------------------------------------
   Manage members, the birthday gate date, each member's personal note
   (member_pages), and their attachments (photos / videos / files). The actual
   permission checks live in the Supabase Edge Function `admin`; this file
   never holds a secret key.
   ========================================================================== */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const config = window.TONY_PRIVATE_SPACE_CONFIG;
  const authHelpers = window.TonyAuth;
  const supabaseLibrary = window.supabase;
  const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
  const STORY_PHOTO_MAX_BYTES = 20 * 1024 * 1024;
  const STORY_MEDIA_BUCKET = "story-media";
  const STORY_PHOTO_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
  const GATE_YEAR_MIN = 1930;
  const GATE_YEAR_MAX = 2025;

  let client = null;
  if (supabaseLibrary && config && config.baseUrl && config.publishableKey) {
    try {
      const authOptions = {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: "tony-private-space-auth",
      };
      try {
        const tabStorage = window.sessionStorage;
        tabStorage.getItem("__tony_storage_test__");
        authOptions.storage = tabStorage;
      } catch (storageError) {
        console.warn("sessionStorage unavailable; using Supabase default storage.", storageError);
      }
      client = supabaseLibrary.createClient(config.baseUrl, config.publishableKey, { auth: authOptions });
    } catch (error) {
      console.error("Unable to initialise Supabase Auth.", error);
    }
  }

  // ---- DOM refs -------------------------------------------------------------

  const authPanel = $("admin-auth-panel");
  const authChecking = $("admin-auth-checking");
  const loginForm = $("admin-login-form");
  const loginIdInput = $("admin-login-id");
  const loginPasswordInput = $("admin-login-password");
  const loginError = $("admin-login-error");
  const loginSubmit = $("admin-login-submit");

  const app = $("admin-app");
  const identity = $("admin-identity");
  const notice = $("admin-notice");
  const logoutButton = $("admin-logout");
  const adminTabs = Array.from(document.querySelectorAll("[data-admin-tab]"));
  const adminPanels = Array.from(document.querySelectorAll("[data-admin-panel]"));

  const membersTableBody = $("members-table-body");
  const membersTableWrap = membersTableBody.closest(".admin-table-wrap");
  const membersEmpty = $("members-empty");

  const birthdayGateForm = $("birthday-gate-form");
  const gateYearSelect = $("birthday-gate-year");
  const gateMonthSelect = $("birthday-gate-month");
  const gateDaySelect = $("birthday-gate-day");
  const saveBirthdayGateButton = $("save-birthday-gate-button");
  const birthdayGateError = $("birthday-gate-error");
  const birthdayGateStatus = $("birthday-gate-status");

  const newStoryButton = $("new-story-button");
  const storyAdminList = $("story-admin-list");
  const storyAdminEmpty = $("story-admin-empty");
  const storyAdminCount = $("story-admin-count");
  const storyEditor = $("story-editor");
  const storyEditorTitle = $("story-editor-title");
  const storyEditorStatus = $("story-editor-status");
  const storyTitleInput = $("story-editor-title-input");
  const storyBodyInput = $("story-editor-body-input");
  const storySortInput = $("story-editor-sort-input");
  const storyPublished = $("story-editor-published");
  const storyEditorError = $("story-editor-error");
  const storyEditorSaved = $("story-editor-saved");
  const storySaveButton = $("story-save-button");
  const storyDeleteButton = $("story-delete-button");
  const storyPhotoCount = $("story-photo-count");
  const storyPhotoInput = $("story-photo-input");
  const storyPhotoUploadButton = $("story-photo-upload-button");
  const storyPhotoUploadStatus = $("story-photo-upload-status");
  const storyPhotoGrid = $("story-photo-grid");
  const storyPhotoEmpty = $("story-photo-empty");

  const adminRepliesList = $("admin-replies-list");
  const adminRepliesEmpty = $("admin-replies-empty");
  const adminRepliesCount = $("admin-replies-count");
  const adminMemberRepliesName = $("admin-member-replies-name");

  const contentMemberSelect = $("content-member-select");
  const pageEditor = $("page-editor");
  const pageNoMember = $("page-no-member");
  const pageEditorName = $("page-editor-name");
  const pageStatus = $("page-status");
  const pageMessage = $("page-message");
  const pagePublished = $("page-published");
  const savePageButton = $("save-page-button");
  const pageError = $("page-error");

  const uploadAttachmentButton = $("upload-attachment-button");
  const attachmentInput = $("attachment-input");
  const uploadAttachmentStatus = $("upload-attachment-status");
  const attachmentList = $("admin-attachment-list");
  const attachmentEmpty = $("attachment-empty");

  const createMemberDialog = $("create-member-dialog");
  const createMemberForm = $("create-member-form");
  const createMemberLogin = $("create-member-login");
  const createMemberDisplay = $("create-member-display");
  const createMemberPassword = $("create-member-password");
  const createMemberConfirm = $("create-member-confirm");
  const createMemberError = $("create-member-error");
  const createMemberSubmit = $("create-member-submit");

  const resetDialog = $("reset-password-dialog");
  const resetForm = $("reset-password-form");
  const resetTarget = $("reset-password-target");
  const resetNewPassword = $("reset-password-new");
  const resetConfirmPassword = $("reset-password-confirm");
  const resetError = $("reset-password-error");
  const resetSubmit = $("reset-password-submit");

  const attachmentDialog = $("attachment-dialog");
  const attachmentForm = $("attachment-form");
  const attachmentDialogName = $("attachment-dialog-name");
  const attachmentCaption = $("attachment-caption");
  const attachmentSort = $("attachment-sort");
  const attachmentPublished = $("attachment-published");
  const attachmentError = $("attachment-error");
  const attachmentSubmit = $("attachment-submit");

  // ---- State ----------------------------------------------------------------

  const state = {
    caller: null,
    members: [],
    pages: [],
    attachments: [],
    replies: [],
    stories: [],
    storyPhotos: [],
    birthdayGate: null,
    gateDraftDirty: false,
    selectedMemberId: null,
    resetTargetMember: null,
    editingAttachment: null,
    draftMemberId: null,
    draftDirty: false,
    selectedStoryId: null,
    storyDraftStoryId: null,
    storyDraftDirty: false,
    loginBusy: false,
    actionBusy: false,
    activeAdminTab: "accounts",
  };

  // ---- Small helpers ---------------------------------------------------------

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setMessage(node, text) {
    node.textContent = text || "";
  }

  function formatBytes(bytes) {
    if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return "";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function kindLabel(kind) {
    if (kind === "photo") return "相片";
    if (kind === "video") return "影片";
    return "檔案";
  }

  function extensionLabel(fileName) {
    const raw = (String(fileName || "").split(".").pop() || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return raw && raw.length <= 4 ? raw : "FILE";
  }

  let noticeTimer = 0;
  function showNotice(message, isError = false) {
    window.clearTimeout(noticeTimer);
    notice.textContent = message;
    notice.hidden = false;
    notice.classList.toggle("is-error", isError);
    if (!isError) {
      noticeTimer = window.setTimeout(() => {
        notice.hidden = true;
      }, 7000);
    }
  }

  // ---- Admin function tabs ------------------------------------------------

  function setAdminTab(name, options = {}) {
    const target = adminTabs.find((tab) => tab.dataset.adminTab === name);
    if (!target) return;
    state.activeAdminTab = name;
    adminTabs.forEach((tab) => {
      const active = tab.dataset.adminTab === name;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.tabIndex = active ? 0 : -1;
    });
    adminPanels.forEach((panel) => {
      panel.hidden = panel.dataset.adminPanel !== name;
    });
    if (options.focus) target.focus({ preventScroll: true });
  }

  adminTabs.forEach((tab, index) => {
    tab.addEventListener("click", () => setAdminTab(tab.dataset.adminTab));
    tab.addEventListener("keydown", (event) => {
      let nextIndex = null;
      if (event.key === "ArrowRight") nextIndex = (index + 1) % adminTabs.length;
      else if (event.key === "ArrowLeft") nextIndex = (index - 1 + adminTabs.length) % adminTabs.length;
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = adminTabs.length - 1;
      if (nextIndex === null) return;
      event.preventDefault();
      setAdminTab(adminTabs[nextIndex].dataset.adminTab, { focus: true });
    });
  });

  // ---- Birthday gate helpers ------------------------------------------------

  function parseGateBirthday(value) {
    if (typeof value !== "string") return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < GATE_YEAR_MIN || year > GATE_YEAR_MAX) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
    return { year, month, day };
  }

  function gateDateString(year, month, day) {
    return String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  }

  function addGateOptions(select, start, end, pad = false) {
    const fragment = document.createDocumentFragment();
    for (let number = start; number <= end; number += 1) {
      const option = document.createElement("option");
      option.value = String(number);
      option.textContent = pad ? String(number).padStart(2, "0") : String(number);
      fragment.appendChild(option);
    }
    select.appendChild(fragment);
  }

  function updateGateDayOptions(preferredDay) {
    const year = Number(gateYearSelect.value);
    const month = Number(gateMonthSelect.value);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const wanted = preferredDay === undefined ? Number(gateDaySelect.value) || 1 : preferredDay;
    gateDaySelect.replaceChildren();
    addGateOptions(gateDaySelect, 1, daysInMonth, true);
    gateDaySelect.value = String(Math.min(Math.max(wanted, 1), daysInMonth));
  }

  function setBirthdayGateControls(value) {
    const parsed = parseGateBirthday(value);
    if (!parsed) return false;
    gateYearSelect.value = String(parsed.year);
    gateMonthSelect.value = String(parsed.month);
    updateGateDayOptions(parsed.day);
    return true;
  }

  function renderBirthdayGateStatus() {
    birthdayGateStatus.classList.remove("is-dirty");
    if (state.gateDraftDirty) {
      birthdayGateStatus.textContent = "有未儲存改動";
      birthdayGateStatus.classList.add("is-dirty");
      return;
    }
    const parsed = parseGateBirthday(state.birthdayGate && state.birthdayGate.birthday);
    birthdayGateStatus.textContent = parsed
      ? "目前設定：" + parsed.year + " 年 " + parsed.month + " 月 " + parsed.day + " 日"
      : "未能讀取目前設定";
  }

  function markBirthdayGateDirty() {
    state.gateDraftDirty = true;
    if (birthdayGateError.textContent) setMessage(birthdayGateError, "");
    renderBirthdayGateStatus();
  }

  function initialiseBirthdayGateControls() {
    addGateOptions(gateYearSelect, GATE_YEAR_MIN, GATE_YEAR_MAX);
    addGateOptions(gateMonthSelect, 1, 12, true);
    updateGateDayOptions(1);

    gateYearSelect.addEventListener("change", () => {
      updateGateDayOptions();
      markBirthdayGateDirty();
    });
    gateMonthSelect.addEventListener("change", () => {
      updateGateDayOptions();
      markBirthdayGateDirty();
    });
    gateDaySelect.addEventListener("change", markBirthdayGateDirty);
  }

  // ---- Auth ------------------------------------------------------------------

  function showLoginForm(message = "") {
    app.hidden = true;
    authPanel.hidden = false;
    authChecking.hidden = true;
    loginForm.hidden = false;
    setMessage(loginError, message);
    window.requestAnimationFrame(() => loginIdInput.focus({ preventScroll: true }));
  }

  function setLoginBusy(busy) {
    state.loginBusy = busy;
    loginSubmit.disabled = busy;
    loginSubmit.textContent = busy ? "正在登入…" : "登入管理員頁面";
  }

  function describeAuthError(error) {
    const code = error && (error.code || error.error_code);
    const message = error && typeof error.message === "string" ? error.message : "";
    if (code === "invalid_credentials" || /invalid login credentials/i.test(message)) {
      return "Login ID 或密碼不正確。請再試一次。";
    }
    if (code === "email_not_confirmed") return "這個帳戶尚未確認，請聯絡 Supabase 管理員。";
    if (error && error.status === 429) return "嘗試次數過多，請稍等片刻再試。";
    return "未能登入，請檢查網絡後再試。";
  }

  async function getOwnerMember() {
    if (!client) throw new Error("Supabase client unavailable.");
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    const session = sessionData && sessionData.session;
    if (sessionError || !session || !session.user) return null;

    const { data, error } = await client
      .from("members")
      .select("id, login_id, display_name, role, is_active")
      .eq("auth_user_id", session.user.id)
      .maybeSingle();

    if (error) throw error;
    if (!data || data.role !== "owner" || data.is_active !== true) return null;
    return data;
  }

  async function enterAdmin() {
    identity.textContent = state.caller ? state.caller.display_name : "";
    authPanel.hidden = true;
    authChecking.hidden = true;
    loginForm.hidden = true;
    app.hidden = false;
    await refreshAll();
  }

  async function handleLogin(event) {
    event.preventDefault();
    if (state.loginBusy) return;
    setMessage(loginError, "");

    const rawLoginId = loginIdInput.value;
    const password = loginPasswordInput.value;
    const loginKey = authHelpers ? authHelpers.normalizeLoginId(rawLoginId) : "";
    if (!loginKey) {
      setMessage(loginError, "請輸入 Login ID。");
      loginIdInput.focus();
      return;
    }
    if (!password) {
      setMessage(loginError, "請輸入密碼。");
      loginPasswordInput.focus();
      return;
    }
    if (!client) {
      setMessage(loginError, "未能連接登入服務，請重新載入頁面。");
      return;
    }

    setLoginBusy(true);
    try {
      const email = await authHelpers.deriveAuthEmail(rawLoginId);
      const { error: signInError } = await client.auth.signInWithPassword({ email, password });
      if (signInError) {
        setMessage(loginError, describeAuthError(signInError));
        return;
      }

      let owner = null;
      try {
        owner = await getOwnerMember();
      } catch (error) {
        console.error("Owner lookup failed.", error);
        setMessage(loginError, "未能驗證管理員權限，請稍後再試。");
        await client.auth.signOut({ scope: "local" }).catch(() => {});
        return;
      }

      if (!owner) {
        await client.auth.signOut({ scope: "local" }).catch(() => {});
        setMessage(loginError, "這個帳戶沒有管理員權限。");
        return;
      }

      state.caller = owner;
      loginForm.reset();
      setMessage(loginError, "");
      await enterAdmin();
    } catch (error) {
      console.error("Admin login failed.", error);
      setMessage(loginError, "連線失敗，請檢查網絡後再試。");
    } finally {
      setLoginBusy(false);
    }
  }

  loginForm.addEventListener("submit", handleLogin);
  loginForm.addEventListener("input", () => {
    if (loginError.textContent) setMessage(loginError, "");
  });

  logoutButton.addEventListener("click", async () => {
    if (state.actionBusy) return;
    if (client) await client.auth.signOut({ scope: "local" }).catch(() => {});
    state.caller = null;
    state.members = [];
    state.pages = [];
    state.attachments = [];
    state.replies = [];
    state.stories = [];
    state.storyPhotos = [];
    state.birthdayGate = null;
    state.gateDraftDirty = false;
    state.selectedMemberId = null;
    state.draftMemberId = null;
    state.draftDirty = false;
    state.editingAttachment = null;
    state.selectedStoryId = null;
    state.storyDraftStoryId = null;
    state.storyDraftDirty = false;
    setAdminTab("accounts");
    notice.hidden = true;
    saveBirthdayGateButton.disabled = true;
    setMessage(birthdayGateError, "");
    birthdayGateStatus.textContent = "正在讀取目前設定…";
    birthdayGateStatus.classList.remove("is-dirty");
    app.hidden = true;
    loginForm.reset();
    authChecking.hidden = true;
    authPanel.hidden = false;
    loginForm.hidden = false;
    setMessage(loginError, "");
    window.requestAnimationFrame(() => loginIdInput.focus({ preventScroll: true }));
  });

  // ---- Edge Function bridge --------------------------------------------------

  async function callAdmin(action, payload = {}) {
    if (!client) throw new Error("Supabase client unavailable.");
    const { data: sessionData } = await client.auth.getSession();
    const session = sessionData && sessionData.session;
    if (!session) throw new Error("登入已失效，請重新登入。");

    const response = await fetch(config.baseUrl + "/functions/v1/admin", {
      method: "POST",
      headers: {
        apikey: config.publishableKey,
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action, ...payload }),
    });

    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (error) { data = null; }

    if (!response.ok || !data || data.ok !== true) {
      const message = data && data.error
        ? data.error
        : "管理服務暫時未能使用（HTTP " + response.status + "）。";
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function handleAdminError(actionLabel, error) {
    console.error("Admin " + actionLabel + " failed.", error);
    showNotice(actionLabel + "失敗：" + (error && error.message ? error.message : "未知錯誤"), true);
  }

  async function getPreviewUrl(storagePath) {
    if (!client || !storagePath) return null;
    try {
      const { data, error } = await client.storage.from("private-media").createSignedUrl(storagePath, 3600);
      if (error) {
        console.warn("Unable to sign attachment preview.", error);
        return null;
      }
      return data && data.signedUrl ? data.signedUrl : null;
    } catch (error) {
      console.warn("Unable to sign attachment preview.", error);
      return null;
    }
  }

  async function addPreviewUrls(attachments) {
    const list = Array.isArray(attachments) ? attachments : [];
    if (!client || list.length === 0) return list;

    try {
      const paths = list.map((item) => item.storage_path);
      const { data, error } = await client.storage.from("private-media").createSignedUrls(paths, 3600);
      if (error) throw error;
      const map = new Map();
      (data || []).forEach((entry) => {
        if (entry && entry.path && entry.signedUrl) map.set(entry.path, entry.signedUrl);
      });
      return list.map((item) => ({ ...item, previewUrl: map.get(item.storage_path) || null }));
    } catch (error) {
      console.warn("Unable to sign attachment previews.", error);
      return list.map((item) => ({ ...item, previewUrl: null }));
    }
  }

  // ---- Load + render members -------------------------------------------------

  async function refreshAll() {
    try {
      const data = await callAdmin("list_all");
      state.caller = data.caller;
      state.members = Array.isArray(data.members) ? data.members : [];
      state.pages = Array.isArray(data.pages) ? data.pages : [];
      state.attachments = await addPreviewUrls(Array.isArray(data.attachments) ? data.attachments : []);
      state.replies = Array.isArray(data.replies) ? data.replies : [];
      state.stories = Array.isArray(data.stories) ? data.stories : [];
      state.storyPhotos = Array.isArray(data.storyPhotos) ? data.storyPhotos : [];
      state.birthdayGate = data.birthdayGate && parseGateBirthday(data.birthdayGate.birthday)
        ? data.birthdayGate
        : null;
      if (!state.gateDraftDirty && state.birthdayGate) {
        setBirthdayGateControls(state.birthdayGate.birthday);
      }
      saveBirthdayGateButton.disabled = !state.birthdayGate;
      renderBirthdayGateStatus();
      identity.textContent = state.caller.display_name;
      renderMembers();
      populateMemberSelect();
      renderPageEditor();
      renderReplies();
      state.selectedStoryId = sortedStories().some((story) => story.id === state.selectedStoryId)
        ? state.selectedStoryId
        : (sortedStories()[0] ? sortedStories()[0].id : null);
      if (state.storyDraftStoryId !== state.selectedStoryId) state.storyDraftDirty = false;
      renderStoryList();
      renderStoryEditor();
    } catch (error) {
      handleAdminError("載入管理資料", error);
    }
  }

  // ---- First-layer stories: chapter editor -----------------------------------

  function sortedStories() {
    return [...state.stories].sort((a, b) => {
      const order = (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
      if (order !== 0) return order;
      return String(a.created_at || "").localeCompare(String(b.created_at || ""));
    });
  }

  function selectedStory() {
    return state.stories.find((story) => story.id === state.selectedStoryId) || null;
  }

  function storyPhotosFor(storyId) {
    return state.storyPhotos
      .filter((photo) => photo.story_id === storyId)
      .sort((a, b) => {
        const order = (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
        if (order !== 0) return order;
        return String(a.created_at || "").localeCompare(String(b.created_at || ""));
      });
  }

  function storyPhotoCountFor(storyId) {
    return state.storyPhotos.filter((photo) => photo.story_id === storyId).length;
  }

  function storyPhotoUrl(storagePath) {
    if (!client || !storagePath) return "";
    try {
      const result = client.storage.from(STORY_MEDIA_BUCKET).getPublicUrl(storagePath);
      return result && result.data && result.data.publicUrl ? result.data.publicUrl : "";
    } catch (error) {
      console.warn("Unable to build story photo URL.", error);
      return "";
    }
  }

  function renderStoryList() {
    const stories = sortedStories();
    storyAdminList.replaceChildren();
    storyAdminCount.textContent = stories.length + " 篇";
    storyAdminEmpty.hidden = stories.length > 0;

    stories.forEach((story, index) => {
      const button = el("button", "story-admin-item" + (story.id === state.selectedStoryId ? " is-selected" : ""));
      button.type = "button";
      button.dataset.storyId = story.id;
      button.setAttribute("aria-pressed", story.id === state.selectedStoryId ? "true" : "false");
      button.appendChild(el("span", "story-admin-item-num", String(index + 1).padStart(2, "0")));

      const copy = el("span", "story-admin-item-copy");
      const title = typeof story.title === "string" && story.title.trim() ? story.title.trim() : "未命名故事";
      copy.appendChild(el("strong", "", title));
      copy.appendChild(el(
        "small",
        "",
        (story.is_published ? "已發布" : "草稿") + " · " + storyPhotoCountFor(story.id) + " 張相片"
      ));
      button.appendChild(copy);
      button.addEventListener("click", () => selectStory(story.id));
      storyAdminList.appendChild(button);
    });
  }

  function updateStoryStatus() {
    const story = selectedStory();
    if (!story) return;
    storyEditorStatus.classList.remove("is-inactive");
    if (state.storyDraftDirty) {
      storyEditorStatus.textContent = "有未儲存改動";
      storyEditorStatus.classList.add("is-inactive");
      storyEditorSaved.textContent = "有未儲存改動";
    } else if (story.is_published) {
      storyEditorStatus.textContent = "已發布";
      const savedAt = formatReplyDate(story.updated_at);
      storyEditorSaved.textContent = savedAt ? "已儲存 · " + savedAt : "已儲存";
    } else {
      storyEditorStatus.textContent = "草稿";
      storyEditorStatus.classList.add("is-inactive");
      const savedAt = formatReplyDate(story.updated_at);
      storyEditorSaved.textContent = savedAt ? "已儲存 · " + savedAt : "已儲存";
    }
  }

  function renderStoryEditor(force = false) {
    const story = selectedStory();
    if (!story) {
      storyEditor.hidden = true;
      return;
    }

    storyEditor.hidden = false;
    if (force || !state.storyDraftDirty || state.storyDraftStoryId !== story.id) {
      storyEditorTitle.textContent = typeof story.title === "string" && story.title.trim() ? story.title.trim() : "未命名故事";
      storyTitleInput.value = story.title || "";
      storyBodyInput.value = story.body || "";
      storySortInput.value = String(story.sort_order ?? 0);
      storyPublished.checked = Boolean(story.is_published);
      state.storyDraftStoryId = story.id;
      state.storyDraftDirty = false;
    }
    updateStoryStatus();
    renderStoryPhotos();
  }

  function markStoryDirty() {
    if (!selectedStory()) return;
    state.storyDraftDirty = true;
    state.storyDraftStoryId = state.selectedStoryId;
    storyEditorTitle.textContent = storyTitleInput.value.trim() || "未命名故事";
    if (storyEditorError.textContent) setMessage(storyEditorError, "");
    updateStoryStatus();
  }

  function selectStory(id) {
    if (state.actionBusy || id === state.selectedStoryId) return;
    if (state.storyDraftDirty) {
      const ok = window.confirm("你在這篇故事有尚未儲存的改動。切換故事會放棄這些改動，確定繼續嗎？");
      if (!ok) return;
    }
    state.selectedStoryId = id;
    state.storyDraftDirty = false;
    state.storyDraftStoryId = null;
    renderStoryList();
    renderStoryEditor(true);
  }

  async function createStory() {
    if (state.actionBusy) return;
    if (state.storyDraftDirty) {
      const ok = window.confirm("你在這篇故事有尚未儲存的改動。新增故事會放棄這些改動，確定繼續嗎？");
      if (!ok) return;
    }

    state.actionBusy = true;
    newStoryButton.disabled = true;
    try {
      const sortOrder = sortedStories().reduce((max, story) => Math.max(max, Number(story.sort_order) || 0), 0) + 1;
      const data = await callAdmin("save_story", {
        title: "未命名故事",
        body: "",
        sortOrder,
        isPublished: false,
      });
      state.stories.push(data.story);
      state.selectedStoryId = data.story.id;
      state.storyDraftStoryId = data.story.id;
      state.storyDraftDirty = false;
      renderStoryList();
      renderStoryEditor(true);
      showNotice("已新增故事草稿，請編輯標題及正文。");
      window.requestAnimationFrame(() => {
        storyTitleInput.focus();
        if (typeof storyTitleInput.select === "function") storyTitleInput.select();
      });
    } catch (error) {
      handleAdminError("新增故事", error);
    } finally {
      state.actionBusy = false;
      newStoryButton.disabled = false;
    }
  }

  async function saveStory() {
    if (state.actionBusy) return;
    const story = selectedStory();
    if (!story) return;
    setMessage(storyEditorError, "");

    const title = storyTitleInput.value.trim();
    if (!title) {
      setMessage(storyEditorError, "請輸入故事標題。");
      storyTitleInput.focus();
      return;
    }
    if (title.length > 120) {
      setMessage(storyEditorError, "故事標題最多 120 個字元。");
      storyTitleInput.focus();
      return;
    }
    const storyBody = storyBodyInput.value;
    if (storyBody.length > 20000) {
      setMessage(storyEditorError, "故事正文最多 20,000 個字元。");
      storyBodyInput.focus();
      return;
    }
    const sortOrder = Number(storySortInput.value);
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
      setMessage(storyEditorError, "排序須為 0 至 9999 的整數。");
      storySortInput.focus();
      return;
    }
    const isPublished = storyPublished.checked;

    state.actionBusy = true;
    storySaveButton.disabled = true;
    storySaveButton.textContent = "正在儲存…";
    try {
      const data = await callAdmin("save_story", {
        id: story.id,
        title,
        body: storyBody,
        sortOrder,
        isPublished,
      });
      state.stories = state.stories.map((item) => item.id === data.story.id ? data.story : item);
      state.storyDraftStoryId = data.story.id;
      state.storyDraftDirty = false;
      renderStoryList();
      renderStoryEditor(true);
      showNotice(isPublished ? "已儲存並發布故事「" + data.story.title + "」。" : "已儲存故事草稿「" + data.story.title + "」。");
    } catch (error) {
      handleAdminError("儲存故事", error);
      setMessage(storyEditorError, error && error.message ? error.message : "儲存故事失敗。");
    } finally {
      state.actionBusy = false;
      storySaveButton.disabled = false;
      storySaveButton.textContent = "儲存故事";
    }
  }

  async function deleteSelectedStory() {
    if (state.actionBusy) return;
    const story = selectedStory();
    if (!story) return;
    const title = typeof story.title === "string" && story.title.trim() ? story.title.trim() : "未命名故事";
    const photoCount = storyPhotoCountFor(story.id);
    const photoWarning = photoCount > 0 ? "\n\n這 " + photoCount + " 張相片會一併移除。" : "";
    if (!window.confirm("確定要永久刪除故事「" + title + "」？" + photoWarning + "\n\n刪除後不能復原。")) return;

    state.actionBusy = true;
    storyDeleteButton.disabled = true;
    try {
      const data = await callAdmin("delete_story", { id: story.id });
      state.stories = state.stories.filter((item) => item.id !== story.id);
      state.storyPhotos = state.storyPhotos.filter((item) => item.story_id !== story.id);
      state.selectedStoryId = sortedStories()[0] ? sortedStories()[0].id : null;
      state.storyDraftStoryId = null;
      state.storyDraftDirty = false;
      renderStoryList();
      renderStoryEditor(true);
      showNotice("已刪除故事「" + title + "」" + (data.removed_files === false ? "（部分相片檔案清理可能未完成）。" : "。"));
    } catch (error) {
      handleAdminError("刪除故事", error);
      storyDeleteButton.disabled = false;
    } finally {
      state.actionBusy = false;
    }
  }

  newStoryButton.addEventListener("click", () => { void createStory(); });
  storySaveButton.addEventListener("click", () => { void saveStory(); });
  storyDeleteButton.addEventListener("click", () => { void deleteSelectedStory(); });
  storyTitleInput.addEventListener("input", markStoryDirty);
  storyBodyInput.addEventListener("input", markStoryDirty);
  storySortInput.addEventListener("input", markStoryDirty);
  storyPublished.addEventListener("change", markStoryDirty);

  // ---- Story photos: upload, caption, order and delete ------------------------

  function renderStoryPhotos() {
    const story = selectedStory();
    storyPhotoGrid.replaceChildren();
    if (!story) {
      storyPhotoCount.textContent = "0 張";
      storyPhotoEmpty.hidden = true;
      return;
    }

    const photos = storyPhotosFor(story.id);
    storyPhotoCount.textContent = photos.length + " 張";
    storyPhotoEmpty.hidden = photos.length > 0;
    const fragment = document.createDocumentFragment();

    photos.forEach((photo, index) => {
      const figure = el("figure", "story-admin-photo" + (index === 0 ? " is-cover" : ""));
      const frame = el("div", "story-admin-photo-frame");
      const image = document.createElement("img");
      image.src = storyPhotoUrl(photo.storage_path);
      image.alt = photo.caption || ("故事相片 " + (index + 1));
      image.loading = "lazy";
      frame.appendChild(image);
      if (index === 0) frame.appendChild(el("span", "", "封面"));
      figure.appendChild(frame);

      const remove = el("button", "story-admin-photo-remove", "×");
      remove.type = "button";
      remove.title = "刪除這張相片";
      remove.setAttribute("aria-label", "刪除相片 " + (index + 1));
      remove.addEventListener("click", () => { void deleteStoryPhoto(photo, remove); });
      figure.appendChild(remove);

      const captionWrap = document.createElement("figcaption");
      const captionInput = el("input", "admin-input");
      captionInput.type = "text";
      captionInput.value = photo.caption || "";
      captionInput.maxLength = 300;
      captionInput.placeholder = "相片說明（可選）";
      captionInput.setAttribute("aria-label", "相片 " + (index + 1) + " 說明");
      captionInput.addEventListener("change", () => { void updateStoryPhotoCaption(photo, captionInput); });
      captionWrap.appendChild(captionInput);
      figure.appendChild(captionWrap);

      const tools = el("div", "story-admin-photo-tools");
      tools.appendChild(el("span", "story-admin-photo-order", "排序 " + (index + 1)));
      const move = el("div", "story-admin-photo-move");
      const up = el("button", "", "↑");
      up.type = "button";
      up.title = "上移";
      up.setAttribute("aria-label", "把相片 " + (index + 1) + " 上移");
      up.disabled = index === 0;
      up.addEventListener("click", () => { void moveStoryPhoto(photo, -1); });
      const down = el("button", "", "↓");
      down.type = "button";
      down.title = "下移";
      down.setAttribute("aria-label", "把相片 " + (index + 1) + " 下移");
      down.disabled = index === photos.length - 1;
      down.addEventListener("click", () => { void moveStoryPhoto(photo, 1); });
      move.append(up, down);
      tools.appendChild(move);
      figure.appendChild(tools);
      fragment.appendChild(figure);
    });

    storyPhotoGrid.replaceChildren(fragment);
  }

  async function updateStoryPhotoCaption(photo, input) {
    if (state.actionBusy) {
      input.value = photo.caption || "";
      return;
    }
    const caption = input.value.trim();
    if (caption === (photo.caption || "")) {
      input.value = photo.caption || "";
      return;
    }
    if (caption.length > 300) {
      input.value = photo.caption || "";
      showNotice("相片說明最多 300 個字元。", true);
      return;
    }

    state.actionBusy = true;
    input.disabled = true;
    try {
      const data = await callAdmin("update_story_photo", {
        id: photo.id,
        caption,
        sortOrder: photo.sort_order,
      });
      state.storyPhotos = state.storyPhotos.map((item) => item.id === data.photo.id ? data.photo : item);
      input.value = data.photo.caption || "";
      const figure = input.closest(".story-admin-photo");
      const image = figure ? figure.querySelector("img") : null;
      if (image) image.alt = data.photo.caption || "故事相片";
      showNotice("已更新相片說明。");
    } catch (error) {
      handleAdminError("更新相片說明", error);
      input.value = photo.caption || "";
    } finally {
      state.actionBusy = false;
      input.disabled = false;
    }
  }

  async function moveStoryPhoto(photo, delta) {
    if (state.actionBusy) return;
    const story = selectedStory();
    if (!story) return;
    const photos = storyPhotosFor(story.id);
    const index = photos.findIndex((item) => item.id === photo.id);
    const swapIndex = index + delta;
    if (index < 0 || swapIndex < 0 || swapIndex >= photos.length) return;
    const other = photos[swapIndex];
    const ownOrder = Number(photo.sort_order) || 0;
    const otherOrder = Number(other.sort_order) || 0;
    if (ownOrder === otherOrder) {
      showNotice("相片排序重複，未能移動，請重新載入頁面再試。", true);
      return;
    }

    state.actionBusy = true;
    let firstUpdated = false;
    try {
      const first = await callAdmin("update_story_photo", {
        id: photo.id,
        caption: photo.caption || "",
        sortOrder: otherOrder,
      });
      firstUpdated = true;
      const second = await callAdmin("update_story_photo", {
        id: other.id,
        caption: other.caption || "",
        sortOrder: ownOrder,
      });
      state.storyPhotos = state.storyPhotos.map((item) => {
        if (item.id === photo.id) return first.photo;
        if (item.id === other.id) return second.photo;
        return item;
      });
      renderStoryPhotos();
      showNotice("已更新相片排序。");
    } catch (error) {
      if (firstUpdated) {
        try {
          await callAdmin("update_story_photo", {
            id: photo.id,
            caption: photo.caption || "",
            sortOrder: ownOrder,
          });
        } catch (rollbackError) {
          console.error("Unable to roll back story photo order.", rollbackError);
          await refreshAll();
        }
      }
      handleAdminError("更新相片排序", error);
    } finally {
      state.actionBusy = false;
    }
  }

  async function deleteStoryPhoto(photo, button) {
    if (state.actionBusy) return;
    if (!window.confirm("確定要刪除這張故事相片？\n\n相片會連同已儲存的檔案一起移除，不能復原。")) return;
    state.actionBusy = true;
    button.disabled = true;
    try {
      const data = await callAdmin("delete_story_photo", { id: photo.id });
      state.storyPhotos = state.storyPhotos.filter((item) => item.id !== photo.id);
      renderStoryPhotos();
      renderStoryList();
      showNotice("已刪除故事相片" + (data.removed_file === false ? "（檔案清理可能未完成）。" : "。"));
    } catch (error) {
      handleAdminError("刪除故事相片", error);
      button.disabled = false;
    } finally {
      state.actionBusy = false;
    }
  }

  storyPhotoUploadButton.addEventListener("click", () => {
    if (state.actionBusy) return;
    if (!selectedStory()) return;
    storyPhotoInput.click();
  });

  storyPhotoInput.addEventListener("change", () => {
    const files = Array.from(storyPhotoInput.files || []);
    storyPhotoInput.value = "";
    if (files.length) void uploadStoryPhotos(files);
  });

  async function uploadStoryPhotos(files) {
    if (state.actionBusy) return;
    const story = selectedStory();
    if (!story) return;
    if (!client) {
      storyPhotoUploadStatus.hidden = false;
      storyPhotoUploadStatus.classList.add("is-error");
      storyPhotoUploadStatus.textContent = "未能連接 Storage，請重新載入頁面。";
      return;
    }

    state.actionBusy = true;
    storyPhotoUploadButton.disabled = true;
    storyPhotoInput.disabled = true;
    storyPhotoUploadStatus.hidden = false;
    storyPhotoUploadStatus.classList.remove("is-error");

    const failures = [];
    let uploadedCount = 0;
    let sortCursor = storyPhotosFor(story.id).reduce((max, item) => Math.max(max, Number(item.sort_order) || 0), 0);
    const mimeExtensions = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp",
      "image/gif": ".gif",
    };

    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        storyPhotoUploadStatus.textContent = "正在上載 " + (index + 1) + "/" + files.length + "：" + file.name;

        if (file.size <= 0) {
          failures.push(file.name + "：空白檔案");
          continue;
        }
        if (file.size > STORY_PHOTO_MAX_BYTES) {
          failures.push(file.name + "：超過 20 MB 上限");
          continue;
        }
        const mime = String(file.type || "").toLowerCase();
        if (!STORY_PHOTO_MIME_TYPES.has(mime)) {
          failures.push(file.name + "：只支援 JPG、PNG、WebP 或 GIF");
          continue;
        }

        const rawExt = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const ext = rawExt && rawExt.length <= 10 ? "." + rawExt : mimeExtensions[mime];
        const storagePath = story.id + "/" + crypto.randomUUID() + ext;

        const { error: uploadError } = await client.storage.from(STORY_MEDIA_BUCKET).upload(
          storagePath,
          file,
          {
            cacheControl: "31536000",
            contentType: mime,
            upsert: false,
          }
        );
        if (uploadError) {
          failures.push(file.name + "：" + uploadError.message);
          continue;
        }

        let added = null;
        try {
          const data = await callAdmin("add_story_photo", {
            storyId: story.id,
            storagePath,
            caption: "",
            sortOrder: sortCursor + 1,
          });
          added = data.photo;
        } catch (error) {
          try { await client.storage.from(STORY_MEDIA_BUCKET).remove([storagePath]); } catch (cleanupError) {
            console.warn("Unable to clean up an unregistered story photo.", cleanupError);
          }
          failures.push(file.name + "：" + (error && error.message ? error.message : "未能登記故事相片"));
          continue;
        }

        sortCursor += 1;
        state.storyPhotos.push(added);
        uploadedCount += 1;
        renderStoryPhotos();
        renderStoryList();
      }
    } finally {
      state.actionBusy = false;
      storyPhotoUploadButton.disabled = false;
      storyPhotoInput.disabled = false;
    }

    if (uploadedCount > 0) {
      showNotice("已上載 " + uploadedCount + " 張故事相片" + (failures.length ? "，另有 " + failures.length + " 張未能上載。" : "。"));
    }
    if (failures.length) {
      storyPhotoUploadStatus.classList.add("is-error");
      storyPhotoUploadStatus.textContent =
        (uploadedCount > 0 ? "已上載 " + uploadedCount + " 張；" : "") +
        "以下相片未能上載：\n" + failures.join("\n");
    } else {
      storyPhotoUploadStatus.hidden = true;
      storyPhotoUploadStatus.textContent = "";
    }
  }

  function renderMembers() {
    membersTableBody.replaceChildren();

    state.members.forEach((member) => {
      const tr = document.createElement("tr");

      const tdName = el("td", "admin-name", member.display_name || "（未命名）");
      const tdLogin = el("td", "admin-login-id", member.login_id);
      const tdRole = document.createElement("td");
      tdRole.appendChild(el("span", "admin-role" + (member.role === "owner" ? " is-owner" : ""), member.role === "owner" ? "管理員" : "親友"));

      const tdStatus = document.createElement("td");
      tdStatus.appendChild(el("span", "admin-status" + (member.is_active ? "" : " is-inactive"), member.is_active ? "啟用" : "已停用"));

      const tdActions = document.createElement("td");
      const actions = el("div", "admin-row-actions");

      const resetButton = el("button", "admin-btn admin-btn-small", "重設密碼");
      resetButton.type = "button";
      resetButton.addEventListener("click", () => openResetDialog(member));
      actions.appendChild(resetButton);

      if (member.role !== "owner") {
        const toggleButton = el(
          "button",
          "admin-btn admin-btn-small",
          member.is_active ? "停用" : "啟用"
        );
        toggleButton.type = "button";
        toggleButton.addEventListener("click", () => toggleMemberActive(member, toggleButton));
        actions.appendChild(toggleButton);
      }

      tdActions.appendChild(actions);
      tr.append(tdName, tdLogin, tdRole, tdStatus, tdActions);
      membersTableBody.appendChild(tr);
    });

    const hasMembers = state.members.length > 0;
    membersEmpty.hidden = hasMembers;
    membersTableWrap.hidden = !hasMembers;
  }

  function formatReplyDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat("zh-HK", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Hong_Kong",
      }).format(date);
    } catch (error) {
      return date.toLocaleString("zh-HK");
    }
  }

  function renderReplies() {
    const selected = selectedMember();
    const replies = selected ? state.replies.filter((reply) => reply.member_id === selected.id) : [];
    adminRepliesList.replaceChildren();
    adminMemberRepliesName.textContent = selected ? selected.display_name : "";
    adminRepliesCount.textContent = replies.length + " 則";
    adminRepliesEmpty.hidden = !selected || replies.length > 0;

    replies.forEach((reply) => {
      const member = selected;
      const card = el("article", "admin-reply-card");
      const head = el("div", "admin-reply-head");
      const who = el("div", "admin-reply-who");
      who.appendChild(el("strong", "", member ? member.display_name : "已移除的親友"));
      who.appendChild(el("span", "admin-reply-login", member ? member.login_id : ""));

      const meta = el("div", "admin-reply-meta");
      const date = document.createElement("time");
      date.className = "admin-reply-date";
      date.dateTime = reply.created_at || "";
      date.textContent = formatReplyDate(reply.created_at);
      meta.appendChild(date);

      const deleteButton = el("button", "admin-btn admin-btn-small", "刪除");
      deleteButton.type = "button";
      deleteButton.addEventListener("click", () => deleteReply(reply, deleteButton));
      meta.appendChild(deleteButton);

      head.append(who, meta);
      card.append(head, el("p", "admin-reply-message", reply.message || ""));
      adminRepliesList.appendChild(card);
    });
  }

  async function deleteReply(reply, button) {
    if (state.actionBusy) return;
    const member = state.members.find((item) => item.id === reply.member_id) || null;
    const sender = member ? member.display_name : "親友";
    const ok = window.confirm("確定要刪除「" + sender + "」這則留言？\n\n刪除後不能復原。");
    if (!ok) return;

    state.actionBusy = true;
    button.disabled = true;
    button.textContent = "刪除中…";
    try {
      await callAdmin("delete_reply", { id: reply.id });
      state.replies = state.replies.filter((item) => item.id !== reply.id);
      renderReplies();
      showNotice("已刪除「" + sender + "」的留言。");
    } catch (error) {
      handleAdminError("刪除留言", error);
      button.disabled = false;
      button.textContent = "刪除";
    } finally {
      state.actionBusy = false;
    }
  }

  function populateMemberSelect() {
    const previous = state.selectedMemberId || contentMemberSelect.value;
    contentMemberSelect.replaceChildren();

    state.members.forEach((member) => {
      const option = document.createElement("option");
      option.value = member.id;
      option.textContent =
        member.display_name +
        " · " + member.login_id +
        (member.role === "owner" ? "（管理員）" : "") +
        (member.is_active ? "" : "（已停用）");
      contentMemberSelect.appendChild(option);
    });

    const stillExists = state.members.some((member) => member.id === previous);
    contentMemberSelect.value = stillExists ? previous : (state.members[0] ? state.members[0].id : "");
    state.selectedMemberId = contentMemberSelect.value || null;
  }

  function selectedMember() {
    return state.members.find((member) => member.id === state.selectedMemberId) || null;
  }

  function pageFor(memberId) {
    return state.pages.find((page) => page.member_id === memberId) || null;
  }

  // ---- Personal page editor --------------------------------------------------

  function updatePageStatus() {
    const member = selectedMember();
    const page = member ? pageFor(member.id) : null;
    pageStatus.classList.remove("is-inactive");
    if (state.draftDirty) {
      pageStatus.textContent = "有未儲存改動";
      pageStatus.classList.add("is-inactive");
    } else if (!page || !page.message || !page.message.trim()) {
      pageStatus.textContent = "尚未留言";
      pageStatus.classList.add("is-inactive");
    } else if (page.is_published) {
      pageStatus.textContent = "已發布";
    } else {
      pageStatus.textContent = "草稿";
      pageStatus.classList.add("is-inactive");
    }
  }

  function renderPageEditor(force = false) {
    const member = selectedMember();
    if (!member) {
      pageEditor.hidden = true;
      pageNoMember.hidden = false;
      return;
    }

    pageEditor.hidden = false;
    pageNoMember.hidden = true;
    pageEditorName.textContent = member.display_name;

    // Do not overwrite a note the admin is currently writing when attachments refresh.
    if (force || !state.draftDirty || state.draftMemberId !== member.id) {
      const page = pageFor(member.id);
      pageMessage.value = page && typeof page.message === "string" ? page.message : "";
      pagePublished.checked = Boolean(page && page.is_published);
      state.draftMemberId = member.id;
      state.draftDirty = false;
    }

    updatePageStatus();
    renderAttachments();
    renderReplies();
  }

  contentMemberSelect.addEventListener("change", () => {
    const previous = state.selectedMemberId;
    const next = contentMemberSelect.value || null;
    if (state.draftDirty && previous && previous !== next) {
      const ok = window.confirm("你在這篇留言有尚未儲存的改動。切換親友會放棄這些改動，確定繼續嗎？");
      if (!ok) {
        contentMemberSelect.value = previous;
        return;
      }
      state.draftDirty = false;
    }
    state.selectedMemberId = next;
    renderPageEditor(true);
  });

  pageMessage.addEventListener("input", () => {
    state.draftDirty = true;
    state.draftMemberId = state.selectedMemberId;
    if (pageError.textContent) setMessage(pageError, "");
    updatePageStatus();
  });

  pagePublished.addEventListener("change", () => {
    state.draftDirty = true;
    state.draftMemberId = state.selectedMemberId;
    if (pageError.textContent) setMessage(pageError, "");
    updatePageStatus();
  });

  savePageButton.addEventListener("click", async () => {
    if (state.actionBusy) return;
    setMessage(pageError, "");
    const member = selectedMember();
    if (!member) return;

    const message = pageMessage.value;
    const isPublished = pagePublished.checked;
    if (isPublished && !message.trim()) {
      setMessage(pageError, "發布前請先輸入留言。");
      pageMessage.focus();
      return;
    }

    state.actionBusy = true;
    savePageButton.disabled = true;
    savePageButton.textContent = "正在儲存…";
    try {
      const data = await callAdmin("save_page", { memberId: member.id, message, isPublished });
      const index = state.pages.findIndex((page) => page.member_id === member.id);
      if (index >= 0) state.pages[index] = data.page;
      else state.pages.push(data.page);
      state.draftMemberId = member.id;
      state.draftDirty = false;
      renderPageEditor(true);
      showNotice("已儲存給「" + member.display_name + "」的留言" + (isPublished ? "，已發布。" : "（草稿）。"));
    } catch (error) {
      handleAdminError("儲存留言", error);
      setMessage(pageError, error && error.message ? error.message : "儲存留言失敗。");
    } finally {
      state.actionBusy = false;
      savePageButton.disabled = false;
      savePageButton.textContent = "儲存留言";
    }
  });

  // ---- Attachments -----------------------------------------------------------

  function renderAttachments() {
    const member = selectedMember();
    const items = member ? state.attachments.filter((item) => item.member_id === member.id) : [];
    attachmentList.replaceChildren();
    attachmentEmpty.hidden = !member || items.length > 0;
    if (!member) return;

    items.forEach((attachment) => {
      const card = el("article", "admin-attachment-card");

      const preview = el("div", "admin-attachment-preview");
      if (attachment.kind === "photo" && attachment.previewUrl) {
        const img = document.createElement("img");
        img.src = attachment.previewUrl;
        img.alt = attachment.caption || attachment.file_name;
        img.loading = "lazy";
        preview.appendChild(img);
      } else if (attachment.kind === "video" && attachment.previewUrl) {
        const video = document.createElement("video");
        video.src = attachment.previewUrl;
        video.muted = true;
        video.playsInline = true;
        video.preload = "metadata";
        preview.appendChild(video);
      } else {
        preview.appendChild(el("span", "admin-file-big", attachment.kind === "video" ? "▶ 影片" : extensionLabel(attachment.file_name)));
      }
      card.appendChild(preview);

      const info = el("div", "admin-attachment-info");
      info.appendChild(el("h4", "", attachment.file_name));

      const meta = el("div", "admin-attachment-meta");
      meta.appendChild(el("span", "admin-role", kindLabel(attachment.kind)));
      meta.appendChild(el("span", "admin-status" + (attachment.is_published ? "" : " is-inactive"), attachment.is_published ? "已發布" : "草稿"));
      const size = formatBytes(attachment.size_bytes);
      if (size) meta.appendChild(el("span", "", size));
      meta.appendChild(el("span", "", "排序 " + attachment.sort_order));
      info.appendChild(meta);
      info.appendChild(el("p", "admin-attachment-caption", attachment.caption || ""));
      card.appendChild(info);

      const actions = el("div", "admin-attachment-actions");
      const editButton = el("button", "admin-btn admin-btn-small", "編輯資料");
      editButton.type = "button";
      editButton.addEventListener("click", () => openAttachmentDialog(attachment));
      const deleteButton = el("button", "admin-btn admin-btn-small", "刪除");
      deleteButton.type = "button";
      deleteButton.addEventListener("click", () => deleteAttachment(attachment, deleteButton));
      actions.append(editButton, deleteButton);
      card.appendChild(actions);

      attachmentList.appendChild(card);
    });
  }

  function openAttachmentDialog(attachment) {
    state.editingAttachment = attachment;
    attachmentForm.reset();
    setMessage(attachmentError, "");
    attachmentDialogName.textContent = attachment.file_name;
    attachmentCaption.value = attachment.caption || "";
    attachmentSort.value = String(attachment.sort_order ?? 0);
    attachmentPublished.checked = Boolean(attachment.is_published);
    attachmentDialog.showModal();
    window.setTimeout(() => attachmentCaption.focus(), 0);
  }

  attachmentForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (state.actionBusy || !state.editingAttachment) return;
    setMessage(attachmentError, "");

    const sortOrder = Number(attachmentSort.value);
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
      setMessage(attachmentError, "排序須為 0 至 9999 的整數。");
      return;
    }

    state.actionBusy = true;
    attachmentSubmit.disabled = true;
    attachmentSubmit.textContent = "正在儲存…";
    try {
      const data = await callAdmin("update_attachment", {
        id: state.editingAttachment.id,
        caption: attachmentCaption.value,
        sortOrder,
        isPublished: attachmentPublished.checked,
      });
      const updated = { ...data.attachment, previewUrl: state.editingAttachment.previewUrl || null };
      state.attachments = state.attachments.map((item) => item.id === updated.id ? updated : item);
      closeDialog(attachmentDialog);
      state.editingAttachment = null;
      renderAttachments();
      showNotice("已更新附件「" + updated.file_name + "」的資料。");
    } catch (error) {
      handleAdminError("更新附件", error);
      setMessage(attachmentError, error && error.message ? error.message : "更新附件失敗。");
    } finally {
      state.actionBusy = false;
      attachmentSubmit.disabled = false;
      attachmentSubmit.textContent = "儲存附件資料";
    }
  });

  async function deleteAttachment(attachment, button) {
    if (state.actionBusy) return;
    const ok = window.confirm("確定要永久刪除「" + attachment.file_name + "」？\n\n附件會連同已儲存的檔案一起移除，不能復原。");
    if (!ok) return;

    state.actionBusy = true;
    button.disabled = true;
    try {
      const data = await callAdmin("delete_attachment", { id: attachment.id });
      state.attachments = state.attachments.filter((item) => item.id !== attachment.id);
      renderAttachments();
      showNotice("已刪除附件「" + attachment.file_name + "」" + (data.removed_file ? "。" : "（檔案清理可能未完成）。"));
    } catch (error) {
      handleAdminError("刪除附件", error);
      button.disabled = false;
    } finally {
      state.actionBusy = false;
    }
  }

  uploadAttachmentButton.addEventListener("click", () => {
    if (state.actionBusy) return;
    attachmentInput.click();
  });

  attachmentInput.addEventListener("change", () => {
    const files = Array.from(attachmentInput.files || []);
    attachmentInput.value = "";
    if (files.length) void uploadAttachments(files);
  });

  async function uploadAttachments(files) {
    if (state.actionBusy) return;
    const member = selectedMember();
    if (!member) return;
    if (!client) {
      uploadAttachmentStatus.hidden = false;
      uploadAttachmentStatus.classList.add("is-error");
      uploadAttachmentStatus.textContent = "未能連接 Storage，請重新載入頁面。";
      return;
    }

    state.actionBusy = true;
    uploadAttachmentButton.disabled = true;
    attachmentInput.disabled = true;
    uploadAttachmentStatus.hidden = false;
    uploadAttachmentStatus.classList.remove("is-error");

    const failures = [];
    let uploadedCount = 0;
    let sortCursor = state.attachments
      .filter((item) => item.member_id === member.id)
      .reduce((max, item) => Math.max(max, Number(item.sort_order) || 0), 0);

    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        uploadAttachmentStatus.textContent = "正在上載 " + (index + 1) + "/" + files.length + "：" + file.name;

        if (file.size <= 0) {
          failures.push(file.name + "：空白檔案");
          continue;
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          failures.push(file.name + "：超過 50 MB 上限");
          continue;
        }

        const rawExt = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const ext = rawExt && rawExt.length <= 10 ? "." + rawExt : "";
        const storagePath = member.id + "/" + crypto.randomUUID() + ext;

        const { error: uploadError } = await client.storage.from("private-media").upload(
          storagePath,
          file,
          {
            cacheControl: "3600",
            contentType: file.type || "application/octet-stream",
            upsert: false,
          }
        );
        if (uploadError) {
          failures.push(file.name + "：" + uploadError.message);
          continue;
        }

        let added = null;
        try {
          const data = await callAdmin("add_attachment", {
            memberId: member.id,
            storagePath,
            fileName: file.name,
            mimeType: file.type || "application/octet-stream",
            sizeBytes: file.size,
            caption: "",
            sortOrder: sortCursor + 1,
            isPublished: true,
          });
          added = data.attachment;
        } catch (error) {
          try { await client.storage.from("private-media").remove([storagePath]); } catch (cleanupError) {
            console.warn("Unable to clean up an unregistered upload.", cleanupError);
          }
          failures.push(file.name + "：" + (error && error.message ? error.message : "未能登記附件"));
          continue;
        }

        sortCursor += 1;
        const previewUrl = await getPreviewUrl(added.storage_path);
        state.attachments.push({ ...added, previewUrl });
        uploadedCount += 1;
        renderAttachments();
      }
    } finally {
      state.actionBusy = false;
      uploadAttachmentButton.disabled = false;
      attachmentInput.disabled = false;
    }

    if (uploadedCount > 0) {
      showNotice("已上載 " + uploadedCount + " 個附件" + (failures.length ? "，另有 " + failures.length + " 個未能上載。" : "。"));
    }
    if (failures.length) {
      uploadAttachmentStatus.classList.add("is-error");
      uploadAttachmentStatus.textContent =
        (uploadedCount > 0 ? "已上載 " + uploadedCount + " 個；" : "") +
        "以下檔案未能上載：\n" + failures.join("\n");
    } else {
      uploadAttachmentStatus.hidden = true;
      uploadAttachmentStatus.textContent = "";
    }
  }

  // ---- Dialog helpers ---------------------------------------------------------

  function closeDialog(dialog) {
    if (dialog && dialog.open) dialog.close();
  }

  document.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => closeDialog(button.closest("dialog")));
  });

  document.querySelectorAll("dialog.admin-dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });
  });

  document.querySelectorAll(".admin-dialog-form").forEach((form) => {
    form.addEventListener("input", () => {
      const message = form.querySelector(".admin-form-message");
      if (message && message.textContent) message.textContent = "";
    });
  });

  // ---- Create member ----------------------------------------------------------

  function openCreateMemberDialog() {
    if (state.pageDraftDirty) {
      const ok = window.confirm("你有尚未儲存的留言改動。新增親友前會放棄這些改動，確定繼續嗎？");
      if (!ok) return;
      state.draftDirty = false;
    }
    createMemberForm.reset();
    setMessage(createMemberError, "");
    createMemberDialog.showModal();
    window.setTimeout(() => createMemberLogin.focus(), 0);
  }

  $("new-member-button").addEventListener("click", openCreateMemberDialog);

  createMemberForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (state.actionBusy) return;
    setMessage(createMemberError, "");

    const loginId = createMemberLogin.value.trim();
    const displayName = createMemberDisplay.value.trim();
    const password = createMemberPassword.value;
    const confirm = createMemberConfirm.value;

    if (!loginId) return setMessage(createMemberError, "請輸入 Login ID。");
    if (!displayName) return setMessage(createMemberError, "請輸入顯示名稱。");
    if (password.length < 8) return setMessage(createMemberError, "密碼最少要 8 個字元。");
    if (new TextEncoder().encode(password).length > 72) return setMessage(createMemberError, "密碼太長（最多 72 個位元組）。");
    if (password !== confirm) return setMessage(createMemberError, "兩次輸入的密碼不一致。");

    state.actionBusy = true;
    createMemberSubmit.disabled = true;
    createMemberSubmit.textContent = "正在建立…";
    try {
      const data = await callAdmin("create_member", { loginId, displayName, password });
      const created = data.member;
      closeDialog(createMemberDialog);
      createMemberForm.reset();
      showNotice("已建立親友「" + created.display_name + "」。請私下把 Login ID 及初始密碼交給對方。");
      state.selectedMemberId = created.id;
      await refreshAll();
    } catch (error) {
      handleAdminError("新增親友", error);
      setMessage(createMemberError, error && error.message ? error.message : "新增親友失敗。");
    } finally {
      state.actionBusy = false;
      createMemberSubmit.disabled = false;
      createMemberSubmit.textContent = "建立帳戶";
    }
  });

  // ---- Reset password ---------------------------------------------------------

  function openResetDialog(member) {
    state.resetTargetMember = member;
    resetForm.reset();
    setMessage(resetError, "");
    resetTarget.textContent = member.display_name + "（" + member.login_id + "）";
    resetDialog.showModal();
    window.setTimeout(() => resetNewPassword.focus(), 0);
  }

  resetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (state.actionBusy || !state.resetTargetMember) return;
    setMessage(resetError, "");

    const password = resetNewPassword.value;
    const confirm = resetConfirmPassword.value;
    if (password.length < 8) return setMessage(resetError, "新密碼最少要 8 個字元。");
    if (new TextEncoder().encode(password).length > 72) return setMessage(resetError, "密碼太長（最多 72 個位元組）。");
    if (password !== confirm) return setMessage(resetError, "兩次輸入的新密碼不一致。");

    state.actionBusy = true;
    resetSubmit.disabled = true;
    resetSubmit.textContent = "正在更新…";
    try {
      await callAdmin("reset_password", { memberId: state.resetTargetMember.id, password });
      const name = state.resetTargetMember.display_name;
      closeDialog(resetDialog);
      resetForm.reset();
      showNotice("已為「" + name + "」設定新密碼。請私下把新密碼交給對方。");
    } catch (error) {
      handleAdminError("重設密碼", error);
      setMessage(resetError, error && error.message ? error.message : "重設密碼失敗。");
    } finally {
      state.actionBusy = false;
      resetSubmit.disabled = false;
      resetSubmit.textContent = "更新密碼";
    }
  });

  // ---- Enable / disable member -----------------------------------------------

  async function toggleMemberActive(member, button) {
    if (state.actionBusy) return;
    const nextActive = !member.is_active;
    if (!nextActive) {
      const ok = window.confirm(
        "停用「" + member.display_name + "」後，他便不能讀取留言區私人內容。\n\n確定要停用嗎？"
      );
      if (!ok) return;
    }

    state.actionBusy = true;
    button.disabled = true;
    try {
      await callAdmin("set_active", { memberId: member.id, active: nextActive });
      showNotice("已" + (nextActive ? "啟用" : "停用") + "親友「" + member.display_name + "」。");
      await refreshAll();
    } catch (error) {
      handleAdminError(nextActive ? "啟用親友" : "停用親友", error);
      button.disabled = false;
    } finally {
      state.actionBusy = false;
    }
  }

  // ---- Save birthday gate ----------------------------------------------------

  async function saveBirthdayGate(event) {
    event.preventDefault();
    if (state.actionBusy) return;
    setMessage(birthdayGateError, "");

    const year = Number(gateYearSelect.value);
    const month = Number(gateMonthSelect.value);
    const day = Number(gateDaySelect.value);
    const value = gateDateString(year, month, day);
    if (!parseGateBirthday(value)) {
      setMessage(birthdayGateError, "請選擇一個有效的出生日期。");
      return;
    }

    state.actionBusy = true;
    saveBirthdayGateButton.disabled = true;
    saveBirthdayGateButton.textContent = "正在儲存…";
    try {
      const data = await callAdmin("save_birthday_gate", { year, month, day });
      state.birthdayGate = data.birthdayGate;
      state.gateDraftDirty = false;
      setBirthdayGateControls(data.birthdayGate.birthday);
      renderBirthdayGateStatus();
      showNotice("已更新出生日期門的日期為 " + year + " 年 " + month + " 月 " + day + " 日。");
    } catch (error) {
      handleAdminError("儲存出生日期門", error);
      setMessage(birthdayGateError, error && error.message ? error.message : "儲存出生日期門失敗。");
    } finally {
      state.actionBusy = false;
      saveBirthdayGateButton.disabled = !state.birthdayGate;
      saveBirthdayGateButton.textContent = "儲存出生日期";
    }
  }

  // ---- Initialise -------------------------------------------------------------

  async function initialise() {
    if (!client || !authHelpers) {
      authChecking.hidden = true;
      loginForm.hidden = false;
      setMessage(loginError, "未能連接登入服務，請重新載入頁面。");
      return;
    }

    try {
      const owner = await getOwnerMember();
      if (owner) {
        state.caller = owner;
        await enterAdmin();
        return;
      }
    } catch (error) {
      console.error("Admin session check failed.", error);
      showLoginForm("檢查登入狀態時未能連線，請再試一次。");
      return;
    }

    try {
      const { data: sessionData } = await client.auth.getSession();
      if (sessionData && sessionData.session) {
        await client.auth.signOut({ scope: "local" });
        showLoginForm("這個帳戶沒有管理員權限。請使用管理員 Login ID 登入。");
        return;
      }
    } catch (error) {
      console.error("Unable to clear non-owner session.", error);
    }
    showLoginForm();
  }

  initialiseBirthdayGateControls();
  setAdminTab("accounts");
  birthdayGateForm.addEventListener("submit", saveBirthdayGate);
  initialise();
})();
