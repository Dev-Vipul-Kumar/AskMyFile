/* ==========================================================================
   AskMyFile — Multi-File Tactile Uploader (Video 1)
   - Drop or select 1 or MORE files at once (and drag more anytime!)
   - Client-side AES-256-GCM encryption + chunked upload for large files
   - Generates a UNIQUE 6-digit OTP for EVERY file and displays it
     directly beneath that file card with Copy Pill & Share Bloom actions.
   ========================================================================== */
(function () {
  "use strict";

  const ITERS = (typeof PBKDF2_ITERS !== "undefined") ? PBKDF2_ITERS : 10000;

  const ACCEPT = {
    file:       "",
    folder:     ".zip,.rar,.7z,.tar,.gz,.bz2,.xz,.tgz,.iso",
    multimedia: ".jpg,.jpeg,.png,.gif,.webp,.svg,.bmp,.tiff,.heic,.avif,.mp4,.webm,.mov,.avi,.mkv,.flv,.wmv,.m4v,.3gp",
    movie:      ".mp4,.mkv,.avi,.mov,.wmv,.flv,.m4v,.webm,.mpeg,.mpg,.3gp,.ts,.vob",
    text:       "",
  };

  const LABELS = {
    file:       { title: "Drop files here",           sub: "Any document or multiple files · encrypted in browser" },
    folder:     { title: "Drop folder archives here", sub: "ZIP, RAR, 7Z, TAR, GZ · multiple allowed" },
    multimedia: { title: "Drop images or videos",     sub: "JPG, PNG, GIF, MP4, WebM, MOV · multiple allowed" },
    movie:      { title: "Drop movie files here",     sub: "MP4, MKV, AVI, MOV, WMV · subscription required" },
    text:       { title: "Type your message below",   sub: "Encrypted before leaving your browser" },
  };

  const dropZone      = document.getElementById("dropZone");
  const fileInput     = document.getElementById("fileInput");
  const textArea      = document.getElementById("textInput");
  const textAreaWrap  = document.getElementById("textInputWrap");
  const textSendBtn   = document.getElementById("textSendBtn");
  const dropTitleEl   = document.getElementById("dropTitle");
  const dropSubEl     = document.getElementById("dropSub");
  const queueWrap     = document.getElementById("fileQueue");
  const statusSubEl   = document.getElementById("uploadStatusSub");
  const doneBtn       = document.getElementById("uploadDoneBtn");
  const quotaCountEl  = document.getElementById("quotaCount");
  const globalErrEl   = document.getElementById("uploadError");

  let selectedType = "file";
  const usedOtps = new Set();
  const items = []; // { id, status: 'pending'|'uploading'|'done'|'error', el, aborted }

  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function fmt(bytes) {
    if (bytes < 1024)       return bytes + " B";
    if (bytes < 1048576)    return (bytes / 1024).toFixed(1) + " KB";
    if (bytes < 1073741824) return (bytes / 1048576).toFixed(2) + " MB";
    return (bytes / 1073741824).toFixed(2) + " GB";
  }

  function csrf() {
    if (typeof CSRF_TOKEN !== "undefined" && CSRF_TOKEN) return CSRF_TOKEN;
    const m = document.cookie.match(/csrftoken=([^;]+)/);
    return m ? m[1] : "";
  }

  function uniqueOtp() {
    let otp;
    let tries = 0;
    do {
      const arr = new Uint8Array(6);
      crypto.getRandomValues(arr);
      otp = Array.from(arr, (b) => b % 10).join("");
      tries++;
    } while (usedOtps.has(otp) && tries < 40);
    usedOtps.add(otp);
    return otp;
  }

  function extBadge(name, shareType) {
    if (shareType === "text") return { label: "TXT", cls: "is-txt" };
    const ext = (name.split(".").pop() || "").toLowerCase().slice(0, 4);
    if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "heic", "avif"].includes(ext)) {
      return { label: "IMG", cls: "is-img" };
    }
    if (ext === "pdf") return { label: "PDF", cls: "is-pdf" };
    if (["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "tgz"].includes(ext)) {
      return { label: ext.toUpperCase() || "ZIP", cls: "is-zip" };
    }
    if (["mp4", "mkv", "avi", "mov", "webm", "wmv", "m4v", "flv"].includes(ext)) {
      return { label: ext.toUpperCase() || "VID", cls: "is-vid" };
    }
    if (["txt", "md", "csv", "log", "json", "xml"].includes(ext)) {
      return { label: ext.toUpperCase(), cls: "is-txt" };
    }
    return { label: (ext || "FILE").toUpperCase(), cls: "" };
  }

  function inferShareType(file, currentType) {
    if (currentType === "movie" || currentType === "folder" || currentType === "multimedia" || currentType === "text") {
      return currentType;
    }
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz"].includes(ext)) return "folder";
    if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "heic", "avif", "mp4", "webm", "mov", "avi", "mkv"].includes(ext)) {
      return "multimedia";
    }
    return "file";
  }

  function updateSummary() {
    const total = items.length;
    const done  = items.filter((it) => it.status === "done").length;
    const errs  = items.filter((it) => it.status === "error").length;

    if (statusSubEl) {
      if (total === 0) {
        statusSubEl.textContent = "Drag & drop or browse your device · unique OTP per file";
      } else {
        const parts = [`${total} file${total > 1 ? "s" : ""}`];
        if (done > 0) parts.push(`${done} uploaded`);
        if (errs > 0) parts.push(`${errs} failed`);
        parts.push("drag more anytime");
        statusSubEl.textContent = parts.join(" · ");
      }
    }

    if (doneBtn) {
      const allDone = total > 0 && done === total;
      doneBtn.classList.toggle("all-safe", allDone);
      doneBtn.innerHTML = allDone
        ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> All ${done} file${done > 1 ? "s" : ""} safe`
        : "Done";
    }
  }

  function mapError(code, data) {
    const MAP = {
      file_too_large:              "File exceeds your allowed size limit.",
      movie_requires_subscription: "Movie sharing requires a paid plan.",
      movie_requires_account:      "Sign in to share movie files.",
      movie_too_large:             `Movie exceeds your plan limit (${(data && data.limit_gb) || "?"} GB).`,
      quota_exceeded:              "Daily share limit reached. Sign up or upgrade for more.",
      upload_expired:              "Upload session expired. Try again.",
      missing_file:                "No file received by server.",
      missing_crypto_params:       "Encryption parameters missing.",
      missing_otp_hash:            "OTP verification hash missing.",
      unverified_account:          "Please verify your email first.",
    };
    return MAP[code] || ("Upload failed: " + (code || "unknown error"));
  }

  function postForm(url, form, onProgress, onXhr) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      if (onXhr) onXhr(xhr);
      if (onProgress) xhr.upload.addEventListener("progress", onProgress);
      xhr.addEventListener("load", () => {
        let data;
        try { data = JSON.parse(xhr.responseText); } catch { data = null; }
        resolve({ status: xhr.status, data });
      });
      xhr.addEventListener("error", () => reject(new Error("Network error")));
      xhr.addEventListener("abort", () => reject(new Error("Cancelled")));
      xhr.addEventListener("timeout", () => reject(new Error("Upload timed out")));
      xhr.open("POST", url);
      xhr.setRequestHeader("X-CSRFToken", csrf());
      xhr.timeout = 180000;
      xhr.send(form);
    });
  }

  async function uploadCiphertext(enc, metadata, onPct, onXhr) {
    if (!(enc.ciphertext instanceof Blob)) {
      const form = new FormData();
      form.append("file_data", new Blob([enc.ciphertext], { type: "application/octet-stream" }), "payload.bin");
      Object.entries(metadata).forEach(([k, v]) => form.append(k, v));
      return postForm("/shares/create/", form, (e) => {
        if (e.lengthComputable) onPct(Math.round((e.loaded / e.total) * 100));
      }, onXhr);
    }

    const startForm = new FormData();
    startForm.append("ciphertext_size", enc.ciphertext.size);
    Object.entries(metadata).forEach(([k, v]) => startForm.append(k, v));
    const started = await postForm("/shares/upload/start/", startForm, null, onXhr);
    if (!started.data || !started.data.ok) return started;

    const { ticket, chunk_size: chunkSize } = started.data;
    const chunkCount = Math.ceil(enc.ciphertext.size / chunkSize);
    const uploadedBytes = new Array(chunkCount).fill(0);
    let nextChunk = 0;
    let failure = null;

    const updatePct = () => {
      const sent = uploadedBytes.reduce((a, b) => a + b, 0);
      onPct(Math.min(100, Math.round((sent / enc.ciphertext.size) * 100)));
    };

    async function worker() {
      while (!failure) {
        const idx = nextChunk++;
        if (idx >= chunkCount) return;
        const offset = idx * chunkSize;
        const end = Math.min(offset + chunkSize, enc.ciphertext.size);
        const form = new FormData();
        form.append("ticket", ticket);
        form.append("chunk_index", idx);
        form.append("chunk_data", enc.ciphertext.slice(offset, end), "chunk.bin");
        try {
          const res = await postForm("/shares/upload/chunk/", form, (e) => {
            if (e.lengthComputable) {
              uploadedBytes[idx] = Math.min(end - offset, e.loaded);
              updatePct();
            }
          }, onXhr);
          if (!res.data || !res.data.ok) {
            failure = { res };
            return;
          }
          uploadedBytes[idx] = end - offset;
          updatePct();
        } catch (err) {
          failure = { err };
        }
      }
    }

    await Promise.all([worker(), worker(), worker(), worker()]);
    if (failure) {
      if (failure.err) throw failure.err;
      return failure.res;
    }

    const completeForm = new FormData();
    completeForm.append("ticket", ticket);
    return postForm("/shares/upload/complete/", completeForm, null, onXhr);
  }

  function createCard(displayName, sizeBytes, shareType) {
    const badge = extBadge(displayName, shareType);
    const card = document.createElement("div");
    card.className = "file-q-card";
    card.innerHTML = `
      <div class="file-q-top">
        <div class="file-q-badge ${badge.cls}">${escapeHtml(badge.label)}</div>
        <div class="file-q-meta">
          <div class="file-q-name" title="${escapeHtml(displayName)}">${escapeHtml(displayName)}</div>
          <div class="file-q-status">
            <span data-q-status>${fmt(sizeBytes)} &middot; Preparing&hellip;</span>
            <span data-q-pct style="font-family:var(--mono);font-weight:700;"></span>
          </div>
          <div class="progress-track" data-q-track>
            <div class="progress-fill indeterminate" data-q-fill></div>
          </div>
        </div>
        <button type="button" class="file-q-action" data-q-action aria-label="Cancel or remove file">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div data-q-slot></div>
    `;
    if (queueWrap) queueWrap.prepend(card);
    return card;
  }

  async function processUpload(file, displayName, shareType) {
    if (globalErrEl) globalErrEl.classList.add("hidden");

    const id = "f_" + Math.random().toString(36).slice(2, 10);
    const card = createCard(displayName, file.size, shareType);
    const item = { id, status: "uploading", el: card, aborted: false, xhr: null };
    items.push(item);
    updateSummary();

    const statusEl = card.querySelector("[data-q-status]");
    const pctEl    = card.querySelector("[data-q-pct]");
    const trackEl  = card.querySelector("[data-q-track]");
    const fillEl   = card.querySelector("[data-q-fill]");
    const actionEl = card.querySelector("[data-q-action]");
    const slotEl   = card.querySelector("[data-q-slot]");

    actionEl.addEventListener("click", () => {
      if (item.status === "done") return;
      item.aborted = true;
      if (item.xhr) try { item.xhr.abort(); } catch (_) {}
      const idx = items.indexOf(item);
      if (idx >= 0) items.splice(idx, 1);
      card.remove();
      updateSummary();
    });

    function showCardError(msg, isQuota) {
      item.status = "error";
      trackEl.classList.add("hidden");
      statusEl.textContent = `${fmt(file.size)} · Failed`;
      pctEl.textContent = "";
      actionEl.classList.add("err");
      slotEl.innerHTML = `
        <div class="file-q-error-box">
          <span>${escapeHtml(msg)}</span>
          ${isQuota ? `<a href="/accounts/register/" style="color:var(--accent);font-weight:800;white-space:nowrap;">Sign up &rarr;</a>` : ""}
        </div>`;
      updateSummary();
    }

    try {
      const otp = uniqueOtp();
      const otpHash = await AskMyCrypto.sha256hex(otp);
      if (item.aborted) return;

      statusEl.textContent = `${fmt(file.size)} · Encrypting…`;
      let enc;
      try {
        enc = await AskMyCrypto.encryptFile(file, otp, ITERS);
      } catch (err) {
        showCardError("Encryption failed: " + err.message, false);
        return;
      }
      if (item.aborted) return;

      fillEl.classList.remove("indeterminate");
      fillEl.style.width = "0%";
      statusEl.textContent = `${fmt(file.size)} · Uploading…`;

      const metadata = {
        salt_b64: enc.saltB64,
        iv_b64: enc.ivB64,
        algorithm_version: enc.algorithmVersion,
        original_filename: displayName,
        share_type: shareType,
        otp_hash: otpHash,
      };

      let uploadRes;
      try {
        uploadRes = await uploadCiphertext(
          enc,
          metadata,
          (pct) => {
            if (item.aborted) return;
            fillEl.style.width = pct + "%";
            pctEl.textContent = pct + "%";
          },
          (xhr) => { item.xhr = xhr; }
        );
      } catch (err) {
        if (item.aborted) return;
        showCardError(err.message || "Network error during upload.", false);
        return;
      }

      if (item.aborted) return;

      const { status, data } = uploadRes;
      if (!data) {
        showCardError("Unexpected server response.", false);
        return;
      }

      if (status === 429 || data.error === "quota_exceeded") {
        showCardError(mapError("quota_exceeded", data), true);
        return;
      }

      if (!data.ok) {
        showCardError(mapError(data.error, data), false);
        return;
      }

      /* Success! Update quota chip & display UNIQUE OTP right below this file! */
      item.status = "done";
      if (quotaCountEl && typeof data.quota_remaining === "number") {
        quotaCountEl.textContent = data.quota_remaining;
      }
      fillEl.style.width = "100%";
      pctEl.textContent = "";
      trackEl.classList.add("hidden");
      statusEl.innerHTML = `${fmt(file.size)} &middot; <span style="color:var(--accent);font-weight:700;">Uploaded</span>${data.is_registered ? " &middot; Also emailed" : ""}`;
      actionEl.classList.add("done");
      actionEl.setAttribute("aria-label", "Uploaded");
      actionEl.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

      const accessUrl = `${window.location.origin}/shares/access/`;
      const formattedOtp = `${otp.slice(0, 3)} ${otp.slice(3)}`;
      const waText = encodeURIComponent(`Your AskMyFile code for "${displayName}" is: ${otp}\nOpen: ${accessUrl}`);
      const mailHref = `mailto:?subject=${encodeURIComponent("AskMyFile Access Code")}&body=${encodeURIComponent(`Your 6-digit code for "${displayName}" is: ${otp}\n\nUnlock here: ${accessUrl}`)}`;

      slotEl.innerHTML = `
        <div class="file-q-otp-row" aria-live="polite">
          <div class="file-q-otp-info">
            <span class="file-q-otp-tag">Unique OTP</span>
            <span class="file-q-otp-code" aria-label="One-time password ${otp}">${formattedOtp}</span>
          </div>
          <div class="file-q-otp-actions">
            <button type="button" class="copy-pill" data-copy-text="${otp}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              Copy
            </button>
            <div class="share-bloom">
              <button type="button" class="copy-pill" data-bloom-trigger aria-label="Share options">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                Share
              </button>
              <div class="share-bloom-menu" role="menu">
                <button type="button" class="share-bloom-item" title="Copy unlock link" data-copy-text="${accessUrl}">🔗</button>
                <a class="share-bloom-item" title="Share on WhatsApp" href="https://wa.me/?text=${waText}" target="_blank" rel="noopener">💬</a>
                <a class="share-bloom-item" title="Send via Email" href="${mailHref}">✉️</a>
              </div>
            </div>
          </div>
        </div>
      `;

      /* Send email copy for registered users too (bonus copy) */
      if (data.channel === "email" && data.share_id) {
        fetch("/shares/send-otp-email/", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRFToken": csrf() },
          body: JSON.stringify({ otp, share_id: data.share_id }),
        }).catch(() => {});
      }

      updateSummary();
    } catch (err) {
      showCardError("Unexpected error: " + err.message, false);
    }
  }

  function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    files.forEach((f) => {
      const sType = inferShareType(f, selectedType);
      processUpload(f, f.name, sType);
    });
    if (fileInput) fileInput.value = "";
  }

  function applyShareType(type) {
    selectedType = type;
    const lbl = LABELS[type] || LABELS.file;
    if (dropTitleEl) dropTitleEl.textContent = lbl.title;
    if (dropSubEl)   dropSubEl.textContent   = lbl.sub;

    const hintEl = document.getElementById("shareTypeHint");
    const hints = {
      file:       "Drop one or multiple files at once · each gets its own unique OTP",
      folder:     "ZIP, RAR, 7Z, TAR, GZ — drop multiple archives anytime",
      multimedia: "Images & Videos — each file gets a unique 6-digit OTP",
      movie:      "Subscription required · MP4, MKV, AVI, MOV, WMV",
      text:       "Write a secret message — encrypted right in your browser",
    };
    if (hintEl) hintEl.textContent = hints[type] || "";

    const isText = type === "text";
    if (dropZone) dropZone.style.display = isText ? "none" : "";
    if (textAreaWrap) textAreaWrap.style.display = isText ? "" : "none";
    if (fileInput) {
      fileInput.value = "";
      fileInput.accept = ACCEPT[type] || "";
    }
  }

  /* Share-type pills */
  document.querySelectorAll(".channel-pill[data-sharetype]").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".channel-pill[data-sharetype]").forEach((p) => {
        p.classList.remove("active");
        p.setAttribute("aria-pressed", "false");
      });
      pill.classList.add("active");
      pill.setAttribute("aria-pressed", "true");
      applyShareType(pill.dataset.sharetype);
    });
  });

  /* Dropzone events */
  if (fileInput) {
    fileInput.addEventListener("change", () => handleFiles(fileInput.files));
  }
  if (dropZone) {
    dropZone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fileInput && fileInput.click();
      }
    });
    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("drag-over");
      if (dropTitleEl) dropTitleEl.textContent = "Release to upload";
    });
    dropZone.addEventListener("dragleave", (e) => {
      if (dropZone.contains(e.relatedTarget)) return;
      dropZone.classList.remove("drag-over");
      const lbl = LABELS[selectedType] || LABELS.file;
      if (dropTitleEl) dropTitleEl.textContent = lbl.title;
    });
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      const lbl = LABELS[selectedType] || LABELS.file;
      if (dropTitleEl) dropTitleEl.textContent = lbl.title;
      handleFiles(e.dataTransfer.files);
    });
  }

  /* Text message share */
  if (textArea && textSendBtn) {
    textArea.addEventListener("input", () => {
      textSendBtn.disabled = textArea.value.trim().length === 0;
    });
    textSendBtn.addEventListener("click", () => {
      const content = textArea.value.trim();
      if (!content) return;
      const bytes = new TextEncoder().encode(content);
      const file = new File([bytes], "secret-message.txt", { type: "text/plain" });
      textArea.value = "";
      textSendBtn.disabled = true;
      processUpload(file, "Text message", "text");
    });
  }

  /* Done button — clear completed visual state or scroll smoothly */
  if (doneBtn) {
    doneBtn.addEventListener("click", () => {
      if (items.length === 0) return;
      const hasDone = items.some((it) => it.status === "done");
      if (hasDone) {
        doneBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Saved — ready for more`;
        setTimeout(updateSummary, 1800);
      }
    });
  }

  const activePill = document.querySelector(".channel-pill.active[data-sharetype]");
  applyShareType(activePill ? activePill.dataset.sharetype : "file");
  updateSummary();
})();
