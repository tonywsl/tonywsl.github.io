/* ==========================================================================
   Tony Wang · Private Space — local front-end prototype logic
   --------------------------------------------------------------------------
   LAYER FLOW (per Tony):
     home (public) -> birthday gate -> first layer (Supabase stories)
       -> Login ID + password (Supabase Auth) -> second layer (own content)

   SECURITY NOTES
   - The birthday gate is an interface lock only; its date is a public
     site_settings value editable from the admin page. After the correct
     birthday, first-layer published stories are read with the publishable
     key. This is deliberately a light first lock, NOT strong secrecy. Do not
     put highly sensitive material in the first layer.
   - Second-layer member_pages/member_attachments are protected by Supabase
     Auth + RLS. Media is delivered via short-lived signed URLs from the
     member-room Edge Function. Never use a service_role/secret key here.
   ========================================================================== */

(() => {
  "use strict";

  // Built-in fallback only. The authoritative gate date is loaded from the
  // public.site_settings row (admin-managed) before checking a submission.
  const TARGET_BIRTHDAY = Object.freeze({ year: 1999, month: 1, day: 1 });
  let activeTargetBirthday = TARGET_BIRTHDAY;
  let birthdaySettingLoaded = false;
  let birthdaySettingRequest = null;

  const YEAR_MIN = 1930;
  const YEAR_MAX = 2025;
  const MONTH_MIN = 1;
  const MONTH_MAX = 12;
  const DAY_MIN = 1;
  const DAY_MAX = 31;

  /** Pure helper (also exported for the local Node test). */
  function isBirthdayMatch(year, month, day) {
    if (year === "" || month === "" || day === "") return false;
    return (
      Number(year) === activeTargetBirthday.year &&
      Number(month) === activeTargetBirthday.month &&
      Number(day) === activeTargetBirthday.day
    );
  }

  function validBirthdayParts(year, month, day) {
    if (!Number.isInteger(year) || year < YEAR_MIN || year > YEAR_MAX) return false;
    if (!Number.isInteger(month) || month < MONTH_MIN || month > MONTH_MAX) return false;
    if (!Number.isInteger(day) || day < DAY_MIN || day > DAY_MAX) return false;
    const check = new Date(Date.UTC(year, month - 1, day));
    return check.getUTCFullYear() === year &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day;
  }

  function parseBirthdaySetting(value) {
    if (typeof value !== "string") return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!validBirthdayParts(year, month, day)) return null;
    return Object.freeze({ year, month, day });
  }

  function range(start, end) {
    const values = [];
    for (let n = start; n <= end; n += 1) values.push(n);
    return values;
  }

  function twoDigits(n) {
    return String(n).padStart(2, "0");
  }

  // ------------------------------------------------------------------------
  // Browser code
  // ------------------------------------------------------------------------

  if (typeof document !== "undefined") {
    const views = Array.from(document.querySelectorAll("[data-view]"));
    const enterSite = document.getElementById("enter-site");

    // Birthday gate
    const birthdayForm = document.getElementById("birthday-form");
    const dateCard = birthdayForm;
    const birthYear = document.getElementById("birth-year");
    const birthMonth = document.getElementById("birth-month");
    const birthDay = document.getElementById("birth-day");
    const birthdayError = document.getElementById("birthday-error");
    const gateTitle = document.getElementById("gate-title");

    // First layer + its second-layer entry button
    const innerTitle = document.getElementById("inner-title");
    const openMemberLogin = document.getElementById("open-member-login");
    const memberEntryLabel = document.getElementById("member-entry-label");
    const storyGrid = document.getElementById("story-grid");
    const storiesEmpty = document.getElementById("stories-empty");
    const storyLightbox = document.getElementById("story-lightbox");
    const storyLightboxImage = document.getElementById("story-lightbox-image");
    const storyLightboxCaption = document.getElementById("story-lightbox-caption");
    const storyLightboxCounter = document.getElementById("story-lightbox-counter");
    const storyLightboxOpen = document.getElementById("story-lightbox-open");
    const storyLightboxClose = document.getElementById("story-lightbox-close");
    const storyLightboxPrev = document.getElementById("story-lightbox-prev");
    const storyLightboxNext = document.getElementById("story-lightbox-next");

    // Second-layer login
    const loginForm = document.getElementById("login-form");
    const loginCard = loginForm;
    const loginIdInput = document.getElementById("login-id");
    const loginPassword = document.getElementById("login-password");
    const loginError = document.getElementById("login-error");
    const loginSubmit = document.getElementById("login-submit");
    const loginSubmitLabel = loginSubmit.querySelector("span");
    const loginBack = document.getElementById("login-back");

    // Second-layer member view
    const memberTitle = document.getElementById("member-title");
    const memberRoomName = document.getElementById("member-room-name");
    const memberEyebrowName = document.getElementById("member-eyebrow-name");
    const memberPersonal = document.getElementById("member-personal");
    const memberLetter = document.getElementById("member-letter");
    const memberLetterBody = document.getElementById("member-letter-body");
    const memberLetterEmpty = document.getElementById("member-letter-empty");
    const memberLetterSignature = document.getElementById("member-letter-signature");
    const memberMediaColumn = document.getElementById("member-media-column");
    const memberMediaCount = document.getElementById("member-media-count");
    const memberMediaGrid = document.getElementById("member-media-grid");
    const memberFiles = document.getElementById("member-files");
    const memberFileList = document.getElementById("member-file-list");
    const memberLightbox = document.getElementById("member-lightbox");
    const memberLightboxImage = document.getElementById("member-lightbox-image");
    const memberLightboxCaption = document.getElementById("member-lightbox-caption");
    const memberLightboxCounter = document.getElementById("member-lightbox-counter");
    const memberLightboxDownload = document.getElementById("member-lightbox-download");
    const memberLightboxClose = document.getElementById("member-lightbox-close");
    const memberLightboxPrev = document.getElementById("member-lightbox-prev");
    const memberLightboxNext = document.getElementById("member-lightbox-next");
    const memberPasswordOpen = document.getElementById("member-password-open");
    const memberPasswordDialog = document.getElementById("member-password-dialog");
    const memberPasswordForm = document.getElementById("member-password-form");
    const memberPasswordClose = document.getElementById("member-password-close");
    const memberPasswordCancel = document.getElementById("member-password-cancel");
    const memberPasswordNew = document.getElementById("member-password-new");
    const memberPasswordConfirm = document.getElementById("member-password-confirm");
    const memberPasswordMessage = document.getElementById("member-password-message");
    const memberPasswordSubmit = document.getElementById("member-password-submit");
    const memberAccountNotice = document.getElementById("member-account-notice");
    const memberReplyForm = document.getElementById("member-reply-form");
    const memberReplyInput = document.getElementById("member-reply-input");
    const memberReplySubmit = document.getElementById("member-reply-submit");
    const memberReplySubmitLabel = document.getElementById("member-reply-submit-label");
    const memberReplyStatus = document.getElementById("member-reply-status");
    const memberMyReplies = document.getElementById("member-my-replies");
    const memberMyRepliesTitle = document.getElementById("member-my-replies-title");
    const memberMyRepliesCount = document.getElementById("member-my-replies-count");
    const memberMyRepliesList = document.getElementById("member-my-replies-list");
    const memberLogout = document.getElementById("member-logout");
    const adminLink = document.getElementById("admin-link");
    const goFirstButtons = Array.from(document.querySelectorAll("[data-go-first]"));

    const announcer = document.getElementById("view-announcer");
    const goHomeButtons = Array.from(document.querySelectorAll("[data-go-home]"));
    const lockButtons = Array.from(document.querySelectorAll("[data-lock]"));
    const sectionLinks = Array.from(document.querySelectorAll("[data-section-link]"));
    const sectionIds = ["welcome", "story"];

    const authConfig = window.TONY_PRIVATE_SPACE_CONFIG;
    const loginIdHelper = window.TonyAuth;
    const supabaseLibrary = window.supabase;

    let authClient = null;
    if (supabaseLibrary && authConfig && authConfig.baseUrl && authConfig.publishableKey) {
      try {
        const authOptions = {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storageKey: "tony-private-space-auth",
        };

        // Session lasts for this tab; closing it signs the member out.
        // If sessionStorage is unavailable, fall back to Supabase's default.
        try {
          const tabStorage = window.sessionStorage;
          tabStorage.getItem("__tony_storage_test__");
          authOptions.storage = tabStorage;
        } catch (storageError) {
          console.warn("sessionStorage unavailable; using Supabase default storage.", storageError);
        }

        authClient = supabaseLibrary.createClient(authConfig.baseUrl, authConfig.publishableKey, {
          auth: authOptions,
        });
      } catch (error) {
        console.error("Unable to initialise Supabase Auth.", error);
      }
    }

    let currentView = "home";
    let sectionObserver = null;
    let currentMember = null;
    let storyPhotoGallery = [];
    let storyPhotoIndex = 0;
    let storyPhotoTrigger = null;
    let memberPhotoGallery = [];
    let memberPhotoIndex = 0;
    let memberPhotoTrigger = null;
    let memberPasswordBusy = false;
    let memberAccountNoticeTimer = 0;
    let memberReplyBusy = false;
    let memberOwnReplies = [];
    let authBusy = false;
    let gateBusy = false;

    // ---- Populate the three year / month / day selects -------------------

    function addOptions(select, values, formatter) {
      const fragment = document.createDocumentFragment();
      values.forEach((value) => {
        const option = document.createElement("option");
        option.value = String(value);
        option.textContent = formatter(value);
        fragment.appendChild(option);
      });
      select.appendChild(fragment);
    }

    addOptions(birthYear, range(YEAR_MIN, YEAR_MAX), (value) => String(value));
    addOptions(birthMonth, range(MONTH_MIN, MONTH_MAX), twoDigits);
    addOptions(birthDay, range(DAY_MIN, DAY_MAX), twoDigits);

    // ---- View switching ---------------------------------------------------

    function announce(message) {
      if (!announcer) return;
      announcer.textContent = "";
      window.setTimeout(() => {
        announcer.textContent = message;
      }, 40);
    }

    function jumpToTop() {
      // Avoid a long smooth-scroll animation when switching views.
      const root = document.documentElement;
      const previous = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      window.scrollTo(0, 0);
      root.style.scrollBehavior = previous;
    }

    function updateMemberEntryLabel() {
      memberEntryLabel.textContent = currentMember ? "我的專屬內容" : "留言區登入";
    }

    function showView(name, options = {}) {
      const target = views.find((view) => view.dataset.view === name);
      if (!target) return;

      views.forEach((view) => {
        view.hidden = view !== target;
      });
      currentView = name;
      if (options.history === "push") {
        try {
          window.history.pushState({ tpsView: name }, "");
        } catch (error) {
          console.warn("Unable to add a browser history entry for this view.", error);
        }
      } else if (options.history === "replace") {
        try {
          window.history.replaceState({ tpsView: name }, "");
        } catch (error) {
          console.warn("Unable to replace the browser history entry for this view.", error);
        }
      }
      jumpToTop();

      if (name === "home") {
        stopSectionObserver();
        updateMemberEntryLabel();
        window.requestAnimationFrame(() => enterSite.focus({ preventScroll: true }));
        announce("已返回首頁。");
      } else if (name === "gate") {
        stopSectionObserver();
        updateMemberEntryLabel();
        window.requestAnimationFrame(() => gateTitle.focus({ preventScroll: true }));
        announce("選出我的出生日期。");
      } else if (name === "inner") {
        setActiveSection("welcome");
        startSectionObserver();
        updateMemberEntryLabel();
        window.requestAnimationFrame(() => innerTitle.focus({ preventScroll: true }));
        announce("出生日期正確，已進入故事的開始。");
      } else if (name === "login") {
        stopSectionObserver();
        updateMemberEntryLabel();
        window.requestAnimationFrame(() => loginIdInput.focus({ preventScroll: true }));
        announce("請輸入登入 ID 和密碼，開啟你的留言區。");
      } else if (name === "member") {
        stopSectionObserver();
        updateMemberEntryLabel();
        if (currentMember) {
          memberRoomName.textContent = currentMember.display_name;
          memberEyebrowName.textContent = currentMember.display_name;
        }
        adminLink.hidden = !currentMember || currentMember.role !== "owner";
        window.requestAnimationFrame(() => memberTitle.focus({ preventScroll: true }));
        announce(
          currentMember
            ? "已登入，歡迎，" + currentMember.display_name + "。有些話留給您。"
            : "有些話留給您。"
        );
      }
    }

    // ---- Birthday gate errors and reset -----------------------------------

    function clearError() {
      birthdayError.textContent = "";
      dateCard.classList.remove("is-shaking");
    }

    function resetGate() {
      birthdayForm.reset();
      clearError();
    }

    function goHome() {
      resetGate();
      loginForm.reset();
      clearLoginError();
      if (window.history.state && window.history.state.tpsView === "gate") {
        window.history.back();
      } else {
        showView("home", { history: "replace" });
      }
    }

    // ---- Login helpers ----------------------------------------------------

    function clearLoginError() {
      loginError.textContent = "";
      loginCard.classList.remove("is-shaking");
    }

    function showLoginError(message) {
      loginError.textContent = message;
    }

    function shakeLoginCard() {
      loginCard.classList.remove("is-shaking");
      void loginCard.offsetWidth;
      loginCard.classList.add("is-shaking");
    }

    function setLoginBusy(busy) {
      authBusy = busy;
      loginSubmit.disabled = busy;
      loginSubmitLabel.textContent = busy ? "正在進入…" : "進入";
    }

    function describeLoginError(error) {
      const code = error && (error.code || error.error_code);
      const message = error && typeof error.message === "string" ? error.message : "";
      if (code === "invalid_credentials" || /invalid login credentials/i.test(message)) {
        return "登入 ID 或密碼不正確。請再試一次。";
      }
      if (code === "email_not_confirmed") {
        return "這個帳戶尚未確認，請聯絡 Tony。";
      }
      if (error && error.status === 429) {
        return "嘗試次數過多，請稍等片刻再試。";
      }
      if (error && typeof error.status === "number" && error.status >= 500) {
        return "登入服務暫時未能使用，請稍後再試。";
      }
      return "未能登入，請檢查網絡後再試。";
    }

    async function revokeLocalSession() {
      if (!authClient) return;
      try {
        await authClient.auth.signOut({ scope: "local" });
      } catch (error) {
        console.error("Supabase sign-out request failed.", error);
      }
    }

    async function getActiveMemberFromSession() {
      if (!authClient) return null;

      let sessionResult;
      try {
        sessionResult = await authClient.auth.getSession();
      } catch (error) {
        console.error("Unable to read the Auth session.", error);
        return null;
      }

      const session = sessionResult && sessionResult.data && sessionResult.data.session;
      if (sessionResult.error || !session || !session.user) return null;

      try {
        const { data, error } = await authClient
          .from("members")
          .select("id, login_id, display_name, role, is_active, auth_user_id")
          .eq("auth_user_id", session.user.id)
          .maybeSingle();

        if (error) {
          console.error("Unable to read the member profile.", error);
          return null;
        }

        if (!data || data.is_active !== true || data.auth_user_id !== session.user.id) {
          // A valid Auth user without an active linked member must not enter.
          await revokeLocalSession();
          return null;
        }
        return data;
      } catch (error) {
        console.error("Unable to read the member profile.", error);
        return null;
      }
    }

    // ---- First-layer stories (unlocked by the birthday gate) --------------

    function clearStoriesUI() {
      if (storyLightbox && storyLightbox.open) storyLightbox.close();
      storyPhotoGallery = [];
      storyPhotoIndex = 0;
      storyPhotoTrigger = null;
      storyGrid.replaceChildren();
      storyGrid.hidden = true;
      storiesEmpty.hidden = true;
    }

    function storyPhotoPublicUrl(storagePath) {
      if (!authClient || !storagePath) return "";
      try {
        const result = authClient.storage.from("story-media").getPublicUrl(storagePath);
        return result && result.data && result.data.publicUrl ? result.data.publicUrl : "";
      } catch (error) {
        console.warn("Unable to build a story photo URL.", error);
        return "";
      }
    }

    /** Build story articles safely with textContent (never raw DB HTML). */
    function renderStories(stories, storyPhotos) {
      const list = Array.isArray(stories) ? stories : [];
      const photoList = Array.isArray(storyPhotos) ? storyPhotos : [];
      const photosByStory = new Map();
      photoList.forEach((photo) => {
        if (!photo || typeof photo.story_id !== "string" || typeof photo.storage_path !== "string") return;
        if (!photosByStory.has(photo.story_id)) photosByStory.set(photo.story_id, []);
        photosByStory.get(photo.story_id).push(photo);
      });

      storyPhotoGallery = [];
      const fragment = document.createDocumentFragment();
      list.forEach((item, index) => {
        const article = document.createElement("article");
        article.className = "story-article";

        const header = document.createElement("header");
        header.className = "story-article-head";
        const number = document.createElement("span");
        number.className = "story-article-num";
        number.textContent = twoDigits(index + 1);
        const heading = document.createElement("h3");
        heading.className = "story-article-title";
        const titleText = typeof item.title === "string" && item.title.trim()
          ? item.title.trim()
          : "未命名內容";
        heading.textContent = titleText;
        header.append(number, heading);

        const body = document.createElement("div");
        body.className = "story-article-body";
        const rawBody = typeof item.body === "string" ? item.body.trim() : "";
        if (rawBody) {
          rawBody.split(/\n\s*\n/).forEach((paragraph) => {
            const text = paragraph.trim();
            if (!text) return;
            const p = document.createElement("p");
            p.textContent = text;
            body.appendChild(p);
          });
        }

        const photos = (photosByStory.get(item.id) || [])
          .map((photo, photoIndex) => {
            const url = storyPhotoPublicUrl(photo.storage_path);
            if (!url) return null;
            return {
              publicUrl: url,
              caption: typeof photo.caption === "string" ? photo.caption.trim() : "",
              title: titleText,
              number: photoIndex + 1,
            };
          })
          .filter(Boolean);

        const grid = document.createElement("div");
        grid.className = "story-article-grid";
        if (photos.length === 0) {
          grid.classList.add("is-text-only");
          grid.appendChild(body);
        } else {
          const gallery = document.createElement("div");
          gallery.className = "story-gallery" +
            (photos.length === 1 ? " is-single" : photos.length === 2 ? " is-pair" : "");
          photos.forEach((photo, photoIndex) => {
            const figure = document.createElement("figure");
            figure.className = "story-photo" + (photoIndex === 0 ? " story-photo-main" : "");

            const button = document.createElement("button");
            button.type = "button";
            button.className = "story-photo-button";
            const accessibleCaption = photo.caption || (titleText + " 相片 " + photo.number);
            button.setAttribute("aria-label", "放大相片：" + accessibleCaption);
            button.title = "放大相片";

            const image = document.createElement("img");
            image.src = photo.publicUrl;
            image.alt = accessibleCaption;
            image.loading = photoIndex === 0 ? "eager" : "lazy";
            image.decoding = "async";
            button.appendChild(image);
            button.addEventListener("click", () => openStoryLightbox(photo));
            figure.appendChild(button);

            if (photo.caption) {
              const captionNode = document.createElement("figcaption");
              const label = document.createElement("span");
              label.textContent = twoDigits(photo.number);
              captionNode.append(label, document.createTextNode(photo.caption));
              figure.appendChild(captionNode);
            }
            gallery.appendChild(figure);
            storyPhotoGallery.push(photo);
          });
          grid.append(body, gallery);
        }

        article.append(header, grid);
        fragment.appendChild(article);
      });

      storyGrid.replaceChildren(fragment);
      storyGrid.hidden = list.length === 0;
      storiesEmpty.hidden = list.length > 0;
    }

    async function loadStories() {
      if (!authClient) throw new Error("Supabase client unavailable.");

      const { data, error } = await authClient
        .from("stories")
        .select("id, slug, title, body, sort_order")
        .eq("is_published", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });

      if (error) throw error;
      const stories = Array.isArray(data) ? data : [];
      let photos = [];
      if (stories.length) {
        const result = await authClient
          .from("story_photos")
          .select("id, story_id, storage_path, caption, sort_order, created_at")
          .in("story_id", stories.map((story) => story.id))
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true });
        if (result.error) throw result.error;
        photos = Array.isArray(result.data) ? result.data : [];
      }
      renderStories(stories, photos);
    }

    function updateStoryLightbox() {
      const photo = storyPhotoGallery[storyPhotoIndex];
      if (!photo) return;
      const caption = photo.caption || (photo.title + " · 相片 " + photo.number);
      storyLightboxImage.src = photo.publicUrl;
      storyLightboxImage.alt = caption;
      storyLightboxCaption.textContent = caption;
      storyLightboxCounter.textContent = (storyPhotoIndex + 1) + " / " + storyPhotoGallery.length;
      storyLightboxOpen.href = photo.publicUrl;
      const manyPhotos = storyPhotoGallery.length > 1;
      storyLightboxPrev.hidden = !manyPhotos;
      storyLightboxNext.hidden = !manyPhotos;
    }

    function openStoryLightbox(photo) {
      const index = storyPhotoGallery.indexOf(photo);
      if (index < 0) return;
      storyPhotoIndex = index;
      storyPhotoTrigger = document.activeElement && typeof document.activeElement.focus === "function"
        ? document.activeElement
        : null;
      updateStoryLightbox();
      if (!storyLightbox.open) storyLightbox.showModal();
    }

    function stepStoryLightbox(delta) {
      if (storyPhotoGallery.length < 2) return;
      storyPhotoIndex = (storyPhotoIndex + delta + storyPhotoGallery.length) % storyPhotoGallery.length;
      updateStoryLightbox();
    }

    storyLightboxClose.addEventListener("click", () => storyLightbox.close());
    storyLightboxPrev.addEventListener("click", () => stepStoryLightbox(-1));
    storyLightboxNext.addEventListener("click", () => stepStoryLightbox(1));
    storyLightbox.addEventListener("click", (event) => {
      if (event.target === storyLightbox) storyLightbox.close();
    });
    storyLightbox.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepStoryLightbox(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        stepStoryLightbox(1);
      }
    });
    storyLightbox.addEventListener("close", () => {
      if (storyPhotoTrigger && storyPhotoTrigger.isConnected) {
        storyPhotoTrigger.focus({ preventScroll: true });
      }
    });

    // ---- Second-layer personal page (member-room Edge Function) ------------

    function element(tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    function clearMemberRoomUI() {
      memberPhotoTrigger = null;
      memberPhotoGallery = [];
      memberPhotoIndex = 0;
      if (memberLightbox.open) memberLightbox.close();
      if (memberPasswordDialog.open) memberPasswordDialog.close();
      memberPasswordForm.reset();
      setMemberPasswordMessage("");
      window.clearTimeout(memberAccountNoticeTimer);
      memberAccountNotice.hidden = true;
      memberAccountNotice.textContent = "";
      memberAccountNotice.classList.remove("is-error");
      memberReplyForm.reset();
      memberOwnReplies = [];
      setMemberReplyStatus("");
      renderMemberReplyHistory();
      memberReplyBusy = false;
      memberReplySubmit.disabled = false;
      memberReplySubmitLabel.textContent = "送出留言";

      memberRoomName.textContent = "";
      memberEyebrowName.textContent = "";
      memberLetterBody.replaceChildren();
      memberLetterEmpty.hidden = true;
      memberLetterSignature.hidden = false;
      memberLetter.classList.remove("is-empty");

      memberMediaGrid.replaceChildren();
      memberFileList.replaceChildren();
      memberMediaGrid.hidden = true;
      memberFiles.hidden = true;
      memberMediaColumn.hidden = true;
      memberMediaCount.textContent = "";
      memberPersonal.classList.remove("is-solo");
      adminLink.hidden = true;
    }

    function fileSizeLabel(bytes) {
      if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return "";
      if (bytes < 1024) return bytes + " B";
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
      return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    }

    function createMediaDownloadLink(attachment, caption) {
      const downloadUrl = attachment.downloadUrl || attachment.signedUrl;
      if (!downloadUrl) return null;
      const isVideo = attachment.kind === "video";
      const link = document.createElement("a");
      link.className = "mr-media-download";
      link.href = downloadUrl;
      link.setAttribute("download", attachment.file_name || "");
      link.rel = "noopener";
      link.title = isVideo ? "下載影片" : "下載相片";
      link.setAttribute("aria-label", (isVideo ? "下載影片：" : "下載相片：") + caption);
      link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      return link;
    }

    function updateMemberLightbox() {
      const photo = memberPhotoGallery[memberPhotoIndex];
      if (!photo) return;
      const caption = (photo.caption || "").trim() || photo.file_name || "相片";
      const downloadUrl = photo.downloadUrl || photo.signedUrl;
      memberLightboxImage.src = photo.signedUrl;
      memberLightboxImage.alt = caption;
      memberLightboxCaption.textContent = caption;
      memberLightboxCounter.textContent = (memberPhotoIndex + 1) + " / " + memberPhotoGallery.length;
      if (downloadUrl) {
        memberLightboxDownload.href = downloadUrl;
        memberLightboxDownload.setAttribute("download", photo.file_name || "");
        memberLightboxDownload.hidden = false;
      } else {
        memberLightboxDownload.hidden = true;
      }
      const manyPhotos = memberPhotoGallery.length > 1;
      memberLightboxPrev.hidden = !manyPhotos;
      memberLightboxNext.hidden = !manyPhotos;
    }

    function openMemberLightbox(photo) {
      const index = memberPhotoGallery.indexOf(photo);
      if (index < 0) return;
      memberPhotoIndex = index;
      memberPhotoTrigger = document.activeElement && typeof document.activeElement.focus === "function"
        ? document.activeElement
        : null;
      updateMemberLightbox();
      if (!memberLightbox.open) memberLightbox.showModal();
    }

    function stepMemberLightbox(delta) {
      if (memberPhotoGallery.length < 2) return;
      memberPhotoIndex = (memberPhotoIndex + delta + memberPhotoGallery.length) % memberPhotoGallery.length;
      updateMemberLightbox();
    }

    memberLightboxClose.addEventListener("click", () => memberLightbox.close());
    memberLightboxPrev.addEventListener("click", () => stepMemberLightbox(-1));
    memberLightboxNext.addEventListener("click", () => stepMemberLightbox(1));
    memberLightbox.addEventListener("click", (event) => {
      if (event.target === memberLightbox) memberLightbox.close();
    });
    memberLightbox.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepMemberLightbox(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        stepMemberLightbox(1);
      }
    });
    memberLightbox.addEventListener("close", () => {
      if (memberPhotoTrigger && memberPhotoTrigger.isConnected) {
        memberPhotoTrigger.focus({ preventScroll: true });
      }
    });

    // ---- Member account: change own password (no old password required) ----

    function setMemberPasswordMessage(message) {
      memberPasswordMessage.textContent = message || "";
    }

    function resetMemberPasswordForm() {
      memberPasswordForm.reset();
      setMemberPasswordMessage("");
    }

    function showMemberAccountNotice(message, isError = false) {
      window.clearTimeout(memberAccountNoticeTimer);
      memberAccountNotice.textContent = message;
      memberAccountNotice.hidden = false;
      memberAccountNotice.classList.toggle("is-error", isError);
      if (!isError) {
        memberAccountNoticeTimer = window.setTimeout(() => {
          memberAccountNotice.hidden = true;
        }, 7000);
      }
    }

    function describeMemberPasswordError(error) {
      const message = error && typeof error.message === "string" ? error.message : "";
      const code = error && (error.code || error.error_code);
      if (/different from the old password/i.test(message) || code === "same_password") {
        return "新密碼不可與目前密碼相同。";
      }
      if (/reauthentication|recent.*sign.?in|requires.*recent/i.test(message) || code === "reauthentication_needed") {
        return "為安全起見，請登出並重新登入後再更改密碼。";
      }
      if (/weak password|password.*(short|least|characters)/i.test(message)) {
        return "新密碼不符合安全要求，請設定較長及較難猜的密碼。";
      }
      if (error && error.status === 429) return "嘗試次數過多，請稍後再試。";
      if (/Failed to fetch|network/i.test(message)) return "網絡連線失敗，請檢查網絡後再試。";
      return "未能更新密碼，請稍後再試。";
    }

    function openMemberPasswordDialog() {
      if (!currentMember || memberPasswordBusy) return;
      resetMemberPasswordForm();
      if (!memberPasswordDialog.open) memberPasswordDialog.showModal();
      window.requestAnimationFrame(() => memberPasswordNew.focus({ preventScroll: true }));
    }

    function closeMemberPasswordDialog() {
      if (memberPasswordBusy) return;
      if (memberPasswordDialog.open) memberPasswordDialog.close();
    }

    memberPasswordOpen.addEventListener("click", openMemberPasswordDialog);
    memberPasswordClose.addEventListener("click", closeMemberPasswordDialog);
    memberPasswordCancel.addEventListener("click", closeMemberPasswordDialog);
    memberPasswordDialog.addEventListener("click", (event) => {
      if (event.target === memberPasswordDialog) closeMemberPasswordDialog();
    });
    memberPasswordDialog.addEventListener("cancel", (event) => {
      if (memberPasswordBusy) event.preventDefault();
    });
    memberPasswordDialog.addEventListener("close", () => {
      if (!memberPasswordBusy) resetMemberPasswordForm();
    });
    [memberPasswordNew, memberPasswordConfirm].forEach((input) => {
      input.addEventListener("input", () => {
        if (memberPasswordMessage.textContent) setMemberPasswordMessage("");
      });
    });

    memberPasswordForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (memberPasswordBusy) return;
      setMemberPasswordMessage("");

      if (!authClient || !currentMember) {
        setMemberPasswordMessage("登入狀態已失效，請重新登入後再試。");
        return;
      }

      const newPassword = memberPasswordNew.value;
      const confirmPassword = memberPasswordConfirm.value;
      if (newPassword.length < 8) {
        setMemberPasswordMessage("新密碼最少要 8 個字元。");
        memberPasswordNew.focus();
        return;
      }
      if (new TextEncoder().encode(newPassword).length > 72) {
        setMemberPasswordMessage("新密碼太長（最多 72 個位元組）。");
        memberPasswordNew.focus();
        return;
      }
      if (newPassword !== confirmPassword) {
        setMemberPasswordMessage("兩次輸入的新密碼不一致。");
        memberPasswordConfirm.focus();
        return;
      }

      memberPasswordBusy = true;
      memberPasswordSubmit.disabled = true;
      memberPasswordSubmit.textContent = "正在更新…";
      try {
        const { error } = await authClient.auth.updateUser({ password: newPassword });
        if (error) throw error;

        resetMemberPasswordForm();
        if (memberPasswordDialog.open) memberPasswordDialog.close();
        showMemberAccountNotice("密碼已更新。下次登入請使用新密碼。");
        announce("密碼已更新。下次登入請使用新密碼。");
      } catch (error) {
        console.error("Unable to update member password.", error);
        setMemberPasswordMessage(describeMemberPasswordError(error));
      } finally {
        memberPasswordBusy = false;
        memberPasswordSubmit.disabled = false;
        memberPasswordSubmit.textContent = "儲存新密碼";
      }
    });

    function formatMemberReplyTime(value) {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "";
      try {
        return new Intl.DateTimeFormat("zh-HK", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
          timeZone: "Asia/Hong_Kong",
        }).format(date);
      } catch (error) {
        return date.toLocaleString("zh-HK");
      }
    }

    function renderMemberReplyHistory() {
      const replies = Array.isArray(memberOwnReplies) ? memberOwnReplies : [];
      memberMyRepliesTitle.textContent = currentMember && currentMember.display_name
        ? currentMember.display_name + "的留言"
        : "您的留言";
      memberMyReplies.hidden = replies.length === 0;
      memberMyRepliesList.replaceChildren();
      memberMyRepliesCount.textContent = replies.length ? replies.length + " 則" : "";

      replies.forEach((reply) => {
        const item = element("article", "mr-my-reply");
        const time = document.createElement("time");
        time.className = "mr-my-reply-time";
        time.dateTime = reply.created_at || "";
        time.textContent = formatMemberReplyTime(reply.created_at) || "較早前";
        const message = element("p", "mr-my-reply-message", typeof reply.message === "string" ? reply.message : "");
        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "mr-my-reply-delete";
        deleteButton.textContent = "刪除";
        deleteButton.setAttribute("aria-label", "刪除這則留言：" + (reply.message || "").slice(0, 30));
        deleteButton.addEventListener("click", () => deleteMemberReply(reply, deleteButton));
        item.append(time, message, deleteButton);
        memberMyRepliesList.appendChild(item);
      });
    }

    async function deleteMemberReply(reply, button) {
      if (memberReplyBusy || !currentMember) return;
      const ok = window.confirm("確定要刪除這則留言？\n\n刪除後不能復原。");
      if (!ok) return;

      memberReplyBusy = true;
      button.disabled = true;
      button.textContent = "刪除中…";
      try {
        await callMemberRoom({ action: "delete_reply", id: reply.id });
        memberOwnReplies = memberOwnReplies.filter((item) => item.id !== reply.id);
        renderMemberReplyHistory();
        setMemberReplyStatus("已刪除留言。");
        announce("已刪除留言。");
      } catch (error) {
        console.error("Unable to delete member reply.", error);
        setMemberReplyStatus(
          error && error.message ? error.message : "未能刪除留言，請稍後再試。",
          true
        );
        button.disabled = false;
        button.textContent = "刪除";
      } finally {
        memberReplyBusy = false;
      }
    }

    function setMemberReplyStatus(message, isError = false) {
      memberReplyStatus.textContent = message || "";
      memberReplyStatus.hidden = !message;
      memberReplyStatus.classList.toggle("is-error", isError);
    }

    memberReplyInput.addEventListener("input", () => {
      if (memberReplyStatus.textContent) setMemberReplyStatus("");
    });

    memberReplyForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (memberReplyBusy) return;
      if (!currentMember) {
        setMemberReplyStatus("登入狀態已失效，請重新登入後再試。", true);
        return;
      }

      const message = memberReplyInput.value.trim();
      if (!message) {
        setMemberReplyStatus("請先寫下想對 Tony 說的話。", true);
        memberReplyInput.focus();
        return;
      }
      if (message.length > 5000) {
        setMemberReplyStatus("留言太長（最多 5,000 個字元）。", true);
        memberReplyInput.focus();
        return;
      }

      memberReplyBusy = true;
      memberReplySubmit.disabled = true;
      memberReplySubmitLabel.textContent = "正在送出…";
      setMemberReplyStatus("");
      try {
        const data = await callMemberRoom({ action: "send_reply", message });
        if (data && data.reply) {
          memberOwnReplies.unshift(data.reply);
          renderMemberReplyHistory();
        }
        memberReplyInput.value = "";
        setMemberReplyStatus("留言已送出，Tony 會看到。");
        announce("留言已送出，Tony 會看到。");
      } catch (error) {
        console.error("Unable to send member reply.", error);
        setMemberReplyStatus(
          error && error.message ? error.message : "未能送出留言，請稍後再試。",
          true
        );
      } finally {
        memberReplyBusy = false;
        memberReplySubmit.disabled = false;
        memberReplySubmitLabel.textContent = "送出留言";
      }
    });

    function createMediaItem(attachment, index) {
      const caption = (attachment.caption || "").trim() || attachment.file_name || "附件";

      if (attachment.kind === "photo") {
        const figure = element("figure", "mr-media-item mr-photo");
        const img = document.createElement("img");
        img.src = attachment.signedUrl;
        img.alt = caption;
        img.loading = "lazy";
        img.decoding = "async";
        const open = document.createElement("button");
        open.type = "button";
        open.className = "mr-photo-open";
        open.title = "按一下放大相片";
        open.setAttribute("aria-label", "放大相片：" + caption);
        open.appendChild(img);
        open.addEventListener("click", () => openMemberLightbox(attachment));
        figure.appendChild(open);

        const figcaption = document.createElement("figcaption");
        figcaption.appendChild(element("span", "", twoDigits(index + 1)));
        figcaption.appendChild(document.createTextNode(caption));
        figure.appendChild(figcaption);
        const photoDownload = createMediaDownloadLink(attachment, caption);
        if (photoDownload) figure.appendChild(photoDownload);
        return figure;
      }

      // Video: show a poster/first frame with a custom play button; native
      // controls appear after pressing play.
      const card = element("div", "mr-media-item mr-video");
      const video = document.createElement("video");
      video.src = attachment.signedUrl;
      video.preload = "metadata";
      video.playsInline = true;
      video.setAttribute("aria-label", caption);

      const shade = element("div", "mr-video-shade");
      shade.setAttribute("aria-hidden", "true");

      const play = document.createElement("button");
      play.type = "button";
      play.className = "mr-play";
      play.setAttribute("aria-label", "播放影片：" + caption);
      play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 4.7v14.6L19.5 12Z" fill="currentColor"/></svg>';

      const meta = element("div", "mr-video-meta");
      meta.appendChild(element("span", "mr-video-kind", "影片"));
      meta.appendChild(element("strong", "", caption));

      card.append(video, shade, play, meta);
      const videoDownload = createMediaDownloadLink(attachment, caption);
      if (videoDownload) card.appendChild(videoDownload);
      play.addEventListener("click", async () => {
        card.classList.add("is-playing");
        video.controls = true;
        try {
          await video.play();
        } catch (error) {
          card.classList.remove("is-playing");
          video.controls = false;
        }
      });
      video.addEventListener("ended", () => {
        card.classList.remove("is-playing");
        video.controls = false;
        video.currentTime = 0;
      });
      return card;
    }

    function createFileRow(file) {
      const row = document.createElement("a");
      row.className = "mr-file-row";
      row.href = file.downloadUrl || file.signedUrl;
      row.setAttribute("download", file.file_name);
      row.rel = "noopener";
      row.title = "下載 " + file.file_name;

      const rawExt = (file.file_name.split(".").pop() || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const ext = rawExt && rawExt.length <= 4 ? rawExt : "FILE";
      const info = element("span", "mr-file-info");
      info.appendChild(element("strong", "", file.file_name));
      info.appendChild(element("small", "", ext + (fileSizeLabel(file.size_bytes) ? " · " + fileSizeLabel(file.size_bytes) : "")));

      const download = element("span", "mr-download");
      download.setAttribute("aria-hidden", "true");
      download.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

      row.append(element("span", "mr-file-icon", ext), info, download);
      return row;
    }

    function renderMemberRoom(room) {
      const displayName = currentMember ? currentMember.display_name : "";
      const message = room && room.page && typeof room.page.message === "string"
        ? room.page.message.trim()
        : "";

      memberRoomName.textContent = displayName;
      memberEyebrowName.textContent = displayName;
      memberOwnReplies = Array.isArray(room && room.replies) ? room.replies.slice() : [];
      renderMemberReplyHistory();
      memberLetterBody.replaceChildren();

      if (message) {
        memberLetter.classList.remove("is-empty");
        memberLetterEmpty.hidden = true;
        memberLetterSignature.hidden = false;
        message.split(/\n\s*\n/).forEach((paragraph) => {
          const text = paragraph.trim();
          if (!text) return;
          memberLetterBody.appendChild(element("p", "", text));
        });
      } else {
        memberLetter.classList.add("is-empty");
        memberLetterEmpty.hidden = false;
        memberLetterSignature.hidden = true;
      }

      const attachments = room && Array.isArray(room.attachments) ? room.attachments : [];
      const usable = attachments.filter((item) =>
        item && item.signedUrl && ["photo", "video", "file"].includes(item.kind)
      );
      const media = usable.filter((item) => item.kind === "photo" || item.kind === "video");
      const files = usable.filter((item) => item.kind === "file");
      memberPhotoGallery = usable.filter((item) => item.kind === "photo");
      memberPhotoIndex = 0;

      memberMediaGrid.replaceChildren();
      memberFileList.replaceChildren();
      media.forEach((item, index) => memberMediaGrid.appendChild(createMediaItem(item, index)));
      files.forEach((file) => memberFileList.appendChild(createFileRow(file)));

      const photoCount = media.filter((item) => item.kind === "photo").length;
      const videoCount = media.filter((item) => item.kind === "video").length;
      const counts = [];
      if (photoCount) counts.push(twoDigits(photoCount) + " 相片");
      if (videoCount) counts.push(twoDigits(videoCount) + " 影片");
      if (files.length) counts.push(twoDigits(files.length) + " 檔案");
      memberMediaCount.textContent = counts.join(" · ");

      memberMediaGrid.hidden = media.length === 0;
      memberFiles.hidden = files.length === 0;
      memberMediaColumn.hidden = usable.length === 0;
      memberPersonal.classList.toggle("is-solo", usable.length === 0);
    }

    async function callMemberRoom(payload = {}) {
      if (!authClient || !currentMember || !authConfig) throw new Error("Member session unavailable.");

      const { data: sessionData, error: sessionError } = await authClient.auth.getSession();
      const session = sessionData && sessionData.session;
      if (sessionError || !session) throw new Error("Member session unavailable.");

      const response = await fetch(authConfig.baseUrl + "/functions/v1/member-room", {
        method: "POST",
        headers: {
          apikey: authConfig.publishableKey,
          Authorization: "Bearer " + session.access_token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const raw = await response.text();
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch (error) { data = null; }
      if (!response.ok || !data || data.ok !== true) {
        throw new Error(data && data.error ? data.error : "未能連接留言區服務，請稍後再試。");
      }
      return data;
    }

    async function loadMemberRoom() {
      const data = await callMemberRoom();
      renderMemberRoom(data);
    }

    // ---- Home → birthday gate -------------------------------------------

    enterSite.addEventListener("click", () => {
      resetGate();
      clearLoginError();
      loginForm.reset();
      showView("gate", { history: "push" });
    });

    goHomeButtons.forEach((button) => {
      button.addEventListener("click", goHome);
    });

    // ---- Birthday form ----------------------------------------------------

    function showError(message) {
      birthdayError.textContent = message;
    }

    function shakeCard() {
      dateCard.classList.remove("is-shaking");
      // Force a reflow so the same animation can replay on repeated attempts.
      void dateCard.offsetWidth;
      dateCard.classList.add("is-shaking");
    }

    dateCard.addEventListener("animationend", () => {
      dateCard.classList.remove("is-shaking");
    });

    loginCard.addEventListener("animationend", () => {
      loginCard.classList.remove("is-shaking");
    });

    [birthYear, birthMonth, birthDay].forEach((select) => {
      select.addEventListener("change", () => {
        if (birthdayError.textContent) clearError();
      });
    });

    /**
     * Correct birthday opens the FIRST layer immediately using the publishable
     * key + the anon SELECT policy on published stories. No login is needed
     * here; this is the first lock only.
     */
    async function enterFirstLayerAfterGate() {
      if (gateBusy) return;
      gateBusy = true;
      try {
        await loadStories();
        showView("inner", { history: "push" });
      } catch (error) {
        console.error("Unable to load first-layer stories.", error);
        showError("未能讀取故事的開始內容，請檢查網絡後再試。");
        shakeCard();
      } finally {
        gateBusy = false;
      }
    }

    async function loadBirthdayGateSetting() {
      if (!authClient || birthdaySettingLoaded) return activeTargetBirthday;
      if (birthdaySettingRequest) return birthdaySettingRequest;

      birthdaySettingRequest = (async () => {
        try {
          const { data, error } = await authClient
            .from("site_settings")
            .select("birthday")
            .eq("id", 1)
            .maybeSingle();
          if (error) throw error;
          const parsed = parseBirthdaySetting(data && data.birthday);
          if (!parsed) throw new Error("Birthday gate setting missing or invalid.");
          activeTargetBirthday = parsed;
          birthdaySettingLoaded = true;
        } catch (error) {
          console.warn("Unable to load birthday gate setting; using the built-in fallback.", error);
        } finally {
          birthdaySettingRequest = null;
        }
        return activeTargetBirthday;
      })();

      return birthdaySettingRequest;
    }

    birthdayForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (authBusy || gateBusy) return;
      clearError();

      const year = birthYear.value;
      const month = birthMonth.value;
      const day = birthDay.value;

      if (year === "" || month === "" || day === "") {
        showError("請先選擇年月日。");
        shakeCard();
        return;
      }

      // Read the owner-managed date (cached once per page load) before checking.
      gateBusy = true;
      try {
        await loadBirthdayGateSetting();
      } finally {
        gateBusy = false;
      }

      if (!isBirthdayMatch(year, month, day)) {
        showError("日期不正確，請再試一次。");
        shakeCard();
        return;
      }

      // Correct birthday: unlock the first layer (Supabase stories).
      resetGate();
      void enterFirstLayerAfterGate();
    });

    // ---- First layer → second-layer login ---------------------------------

    async function openMemberSpace() {
      if (authBusy) return;
      clearLoginError();
      loginForm.reset();

      if (!authClient) {
        showLoginError("未能連接登入服務，請重新載入頁面後再試。");
        showView("login", { history: "push" });
        return;
      }

      setLoginBusy(true);
      try {
        const member = await getActiveMemberFromSession();
        if (member) {
          currentMember = member;
          try {
            await loadMemberRoom();
            loginForm.reset();
            clearLoginError();
            showView("member", { history: "push" });
            return;
          } catch (error) {
            console.error("Unable to load second-layer member content.", error);
            await revokeLocalSession();
            currentMember = null;
            clearMemberRoomUI();
            showLoginError("已登入，但暫時讀取不到你的私人內容，請再試一次。");
            updateMemberEntryLabel();
            showView("login", { history: "push" });
            return;
          }
        }

        currentMember = null;
        clearMemberRoomUI();
        updateMemberEntryLabel();
        showView("login", { history: "push" });
      } finally {
        setLoginBusy(false);
      }
    }

    openMemberLogin.addEventListener("click", () => {
      void openMemberSpace();
    });

    // ---- Second-layer login form ------------------------------------------

    loginForm.addEventListener("input", () => {
      if (loginError.textContent) clearLoginError();
    });

    async function returnToStoryStart() {
      try {
        if (storyGrid.hidden && storiesEmpty.hidden) await loadStories();
        showView("inner", { history: "replace" });
      } catch (error) {
        console.error("Unable to load stories before returning to the first layer.", error);
        announce("未能讀取故事的開始內容，請稍後再試。");
      }
    }

    loginBack.addEventListener("click", () => {
      if (authBusy) return;
      loginForm.reset();
      clearLoginError();
      void returnToStoryStart();
    });

    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (authBusy) return;
      clearLoginError();

      const rawLoginId = loginIdInput.value;
      const password = loginPassword.value;

      if (!loginIdHelper || !loginIdHelper.normalizeLoginId(rawLoginId)) {
        showLoginError("請輸入登入 ID。");
        shakeLoginCard();
        loginIdInput.focus();
        return;
      }
      if (!password) {
        showLoginError("請輸入密碼。");
        shakeLoginCard();
        loginPassword.focus();
        return;
      }
      if (!authClient) {
        showLoginError("未能連接登入服務，請重新載入頁面後再試。");
        shakeLoginCard();
        return;
      }

      setLoginBusy(true);
      try {
        const authEmail = await loginIdHelper.deriveAuthEmail(rawLoginId);
        const { error: signInError } = await authClient.auth.signInWithPassword({
          email: authEmail,
          password,
        });

        if (signInError) {
          showLoginError(describeLoginError(signInError));
          shakeLoginCard();
          return;
        }

        const member = await getActiveMemberFromSession();
        if (!member) {
          await revokeLocalSession();
          currentMember = null;
          updateMemberEntryLabel();
          showLoginError("這個帳戶尚未啟用，或未連結會員資料。請聯絡 Tony。");
          shakeLoginCard();
          return;
        }

        currentMember = member;
        try {
          await loadMemberRoom();
        } catch (error) {
          console.error("Unable to load second-layer member content after sign-in.", error);
          await revokeLocalSession();
          currentMember = null;
          clearMemberRoomUI();
          updateMemberEntryLabel();
          showLoginError("已登入，但暫時讀取不到你的私人內容，請再試一次。");
          shakeLoginCard();
          return;
        }

        loginForm.reset();
        clearLoginError();
        showView("member", { history: "push" });
      } catch (error) {
        console.error("Login request failed.", error);
        await revokeLocalSession();
        currentMember = null;
        clearMemberRoomUI();
        updateMemberEntryLabel();
        showLoginError("連線失敗，請檢查網絡後再試。");
        shakeLoginCard();
      } finally {
        setLoginBusy(false);
      }
    });

    // ---- Second-layer navigation and logout -------------------------------

    goFirstButtons.forEach((button) => {
      button.addEventListener("click", () => {
        if (authBusy) return;
        void returnToStoryStart();
      });
    });

    memberLogout.addEventListener("click", async () => {
      if (authBusy) return;
      setLoginBusy(true);
      try {
        await revokeLocalSession();
        currentMember = null;
        clearMemberRoomUI();
        loginForm.reset();
        clearLoginError();
        updateMemberEntryLabel();
        showView("inner", { history: "replace" });
        announce("已登出，返回故事的開始。");
      } finally {
        setLoginBusy(false);
      }
    });

    // ---- First layer: lock space / section navigation ---------------------

    async function lockSpace() {
      if (authBusy) return;
      stopSectionObserver();
      await revokeLocalSession();
      currentMember = null;
      clearStoriesUI();
      clearMemberRoomUI();
      loginForm.reset();
      clearLoginError();
      resetGate();
      updateMemberEntryLabel();
      showView("home", { history: "replace" });
      announce("私人空間已鎖定。");
    }

    lockButtons.forEach((button) => {
      button.addEventListener("click", () => {
        void lockSpace();
      });
    });

    function setActiveSection(id) {
      sectionLinks.forEach((link) => {
        const active = link.dataset.sectionLink === id;
        link.classList.toggle("is-active", active);
        if (active) {
          link.setAttribute("aria-current", "location");
        } else {
          link.removeAttribute("aria-current");
        }
      });
    }

    function stopSectionObserver() {
      if (sectionObserver) {
        sectionObserver.disconnect();
        sectionObserver = null;
      }
    }

    function startSectionObserver() {
      stopSectionObserver();
      if (!("IntersectionObserver" in window)) return;

      sectionObserver = new IntersectionObserver(
        (entries) => {
          if (currentView !== "inner") return;
          entries.forEach((entry) => {
            if (entry.isIntersecting) setActiveSection(entry.target.id);
          });
        },
        { rootMargin: "-28% 0px -58% 0px", threshold: 0 }
      );

      sectionIds.forEach((id) => {
        const section = document.getElementById(id);
        if (section) sectionObserver.observe(section);
      });
    }

    function markVisibleSectionOnScroll() {
      if (currentView !== "inner") return;
      const probeLine = window.innerHeight * 0.32;
      let current = "welcome";
      sectionIds.forEach((id) => {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= probeLine) current = id;
      });
      setActiveSection(current);
    }

    sectionLinks.forEach((link) => {
      link.addEventListener("click", () => {
        // The browser handles the native in-page anchor scrolling.
        setActiveSection(link.dataset.sectionLink);
      });
    });

    // Keep the left-rail active link in sync with scrolling (extra safety for
    // browsers without IntersectionObserver or when jumping via an anchor).
    let scrollTicking = false;
    window.addEventListener(
      "scroll",
      () => {
        if (scrollTicking || currentView !== "inner") return;
        scrollTicking = true;
        window.requestAnimationFrame(() => {
          markVisibleSectionOnScroll();
          scrollTicking = false;
        });
      },
      { passive: true }
    );

    // ---- Admin "返回故事的開始／返回留言區" deep links -------------------------

    async function openDeepLinkedView() {
      let target = "";
      try {
        target = new URLSearchParams(window.location.search).get("view") || "";
      } catch (error) {
        return false;
      }
      if (target !== "inner" && target !== "member") return false;

      // The deep-link parameter is only for the initial page load. Remove it
      // so reloading the first-layer/member page later honours the current view.
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("view");
        window.history.replaceState(window.history.state, "", cleanUrl.href);
      } catch (error) {
        console.warn("Unable to clear the deep-link query from the address.", error);
      }

      let member = null;
      try {
        member = await getActiveMemberFromSession();
      } catch (error) {
        console.warn("Unable to restore a session for the deep link.", error);
      }

      if (!member) {
        if (target === "member") {
          // The login view's "返回故事的開始" expects stories to be ready.
          try {
            await loadStories();
          } catch (error) {
            console.error("Unable to preload stories for the member login view.", error);
          }
          currentMember = null;
          clearMemberRoomUI();
          updateMemberEntryLabel();
          showView("login", { history: "replace" });
          return true;
        }
        return false;
      }

      currentMember = member;
      try {
        await loadStories();
      } catch (error) {
        console.error("Unable to load stories for the deep link.", error);
        if (target === "inner") {
          currentMember = null;
          clearStoriesUI();
          updateMemberEntryLabel();
          showView("home", { history: "replace" });
          return true;
        }
      }

      if (target === "inner") {
        loginForm.reset();
        clearLoginError();
        showView("inner", { history: "replace" });
        return true;
      }

      try {
        await loadMemberRoom();
        loginForm.reset();
        clearLoginError();
        showView("member", { history: "replace" });
      } catch (error) {
        console.error("Unable to load the member room for the deep link.", error);
        await revokeLocalSession();
        currentMember = null;
        clearMemberRoomUI();
        updateMemberEntryLabel();
        showLoginError("已登入，但暫時讀取不到你的私人內容，請再試一次。");
        showView("login", { history: "replace" });
      }
      return true;
    }

    window.addEventListener("popstate", (event) => {
      const state = event.state;
      if (!state || typeof state.tpsView !== "string") {
        // In-page anchors (#welcome / #story) create a same-document history
        // entry without our view state. They must not be mistaken for home.
        if (currentView === "inner" && (window.location.hash === "#welcome" || window.location.hash === "#story")) {
          setActiveSection(window.location.hash.slice(1));
          return;
        }
        showView("home");
        return;
      }
      const target = state && typeof state.tpsView === "string" ? state.tpsView : "home";
      if (target === "inner") {
        void returnToStoryStart();
      } else if (target === "member") {
        if (currentMember && memberRoomName.textContent) {
          showView("member");
        } else {
          showView("login", { history: "replace" });
        }
      } else if (target === "gate" || target === "login" || target === "home") {
        showView(target);
      } else {
        showView("home");
      }
    });

    // ---- Initial state ----------------------------------------------------

    // The initial markup shows the home view; make sure no other view flashes.
    views.forEach((view) => {
      view.hidden = view.dataset.view !== "home";
    });
    clearStoriesUI();
    clearMemberRoomUI();
    updateMemberEntryLabel();
    try {
      window.history.replaceState({ tpsView: "home" }, "");
    } catch (error) {
      console.warn("Unable to initialise the browser history state.", error);
    }
    void loadBirthdayGateSetting();
    void openDeepLinkedView();
  }

  // Export the pure helpers for the local Node test, if running under Node.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      TARGET_BIRTHDAY,
      YEAR_MIN,
      YEAR_MAX,
      MONTH_MIN,
      MONTH_MAX,
      DAY_MIN,
      DAY_MAX,
      isBirthdayMatch,
      range,
      twoDigits,
    };
  }
})();
