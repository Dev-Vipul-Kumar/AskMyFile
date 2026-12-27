/* ==========================================================================
   AskMyFile — Tactile OTP Shield Verifier & Decryptor (Video 4)
   ========================================================================== */
(function () {
  "use strict";

  const ITERS = (typeof PBKDF2_ITERS !== "undefined") ? PBKDF2_ITERS : 10000;
  const MAX_ATTEMPTS = 5;
  let attemptsLeft = MAX_ATTEMPTS;

  const boxes       = [...document.querySelectorAll(".otp-box")];
  const otpGroup    = document.getElementById("otpGroup");
  const entryState  = document.getElementById("otpEntryState");
  const decryptBtn  = document.getElementById("decryptBtn");
  const errorBox    = document.getElementById("decryptError");
  const progressW   = document.getElementById("progressWrap");
  const progressL   = document.getElementById("progressLabel");
  const progressF   = document.getElementById("progressFill");
  const successBox  = document.getElementById("decryptSuccess");
  const statusText  = document.getElementById("statusText");
  const heading     = document.getElementById("otpHeading");
  const subtitle    = document.getElementById("otpSubtitle");
  const acceptedEl  = document.getElementById("acceptedCodeText");
  const shieldWrap  = document.getElementById("otpShieldWrap");
  const shieldPath  = document.getElementById("otpShieldPath");
  const iconLock    = document.getElementById("shieldIconLock");
  const iconCheck   = document.getElementById("shieldIconCheck");
  const iconError   = document.getElementById("shieldIconError");

  function setShield(mode) {
    if (!shieldPath) return;
    if (shieldWrap) {
      shieldWrap.classList.remove("is-success", "is-error");
      void shieldWrap.offsetWidth;
    }
    if (mode === "success") {
      shieldPath.setAttribute("fill", "url(#shieldGreen)");
      if (iconLock)  iconLock.style.display  = "none";
      if (iconCheck) iconCheck.style.display = "";
      if (iconError) iconError.style.display = "none";
      if (shieldWrap) shieldWrap.classList.add("is-success");
    } else if (mode === "error") {
      shieldPath.setAttribute("fill", "url(#shieldRed)");
      if (iconLock)  iconLock.style.display  = "none";
      if (iconCheck) iconCheck.style.display = "none";
      if (iconError) iconError.style.display = "";
      if (shieldWrap) shieldWrap.classList.add("is-error");
    } else {
      shieldPath.setAttribute("fill", "url(#shieldBlue)");
      if (iconLock)  iconLock.style.display  = "";
      if (iconCheck) iconCheck.style.display = "none";
      if (iconError) iconError.style.display = "none";
    }
  }

  function getOtp() { return boxes.map((b) => b.value).join(""); }
  function checkReady() { if (decryptBtn) decryptBtn.disabled = getOtp().length !== 6; }

  boxes.forEach((box, idx) => {
    box.addEventListener("input", () => {
      box.value = box.value.replace(/\D/g, "").slice(-1);
      box.classList.toggle("filled", !!box.value);
      if (otpGroup) otpGroup.classList.remove("is-error");
      if (box.value && idx < boxes.length - 1) boxes[idx + 1].focus();
      checkReady();
    });
    box.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && !box.value && idx > 0) {
        boxes[idx - 1].value = "";
        boxes[idx - 1].classList.remove("filled");
        boxes[idx - 1].focus();
      }
      if (e.key === "ArrowLeft" && idx > 0) boxes[idx - 1].focus();
      if (e.key === "ArrowRight" && idx < boxes.length - 1) boxes[idx + 1].focus();
      if (e.key === "Enter" && getOtp().length === 6) decryptBtn && decryptBtn.click();
    });
    box.addEventListener("paste", (e) => {
      e.preventDefault();
      const text = (e.clipboardData || window.clipboardData).getData("text").replace(/\D/g, "").slice(0, 6);
      [...text].forEach((ch, i) => {
        if (boxes[idx + i]) {
          boxes[idx + i].value = ch;
          boxes[idx + i].classList.add("filled");
        }
      });
      boxes[Math.min(idx + text.length, boxes.length - 1)].focus();
      checkReady();
    });
  });

  function showErr(msg, decrement) {
    if (decrement) attemptsLeft = Math.max(0, attemptsLeft - 1);
    setShield("error");
    if (heading) heading.textContent = "Incorrect code";
    if (subtitle) subtitle.textContent = "Double-check the code and try again.";
    if (otpGroup) {
      otpGroup.classList.remove("is-checking", "is-success", "is-error");
      void otpGroup.offsetWidth;
      otpGroup.classList.add("is-error");
    }
    if (errorBox) {
      const attemptNote = decrement ? ` · ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left` : "";
      errorBox.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><span>${msg}${attemptNote}</span>`;
      errorBox.classList.remove("hidden");
    }
    setTimeout(() => {
      boxes.forEach((b) => { b.value = ""; b.classList.remove("filled"); });
      if (otpGroup) otpGroup.classList.remove("is-error");
      setShield("idle");
      if (heading) heading.textContent = "Verification code";
      if (subtitle) subtitle.textContent = "Enter the code again or check with the sender.";
      if (boxes[0]) boxes[0].focus();
      checkReady();
    }, 1150);
  }

  function clearErr() {
    errorBox && errorBox.classList.add("hidden");
    otpGroup && otpGroup.classList.remove("is-error");
    setShield("idle");
  }

  function setProgress(label) {
    if (!progressW) return;
    progressW.classList.remove("hidden");
    if (progressL) progressL.textContent = label;
    if (progressF) progressF.classList.add("indeterminate");
  }

  function setProgressPct(label, pct) {
    if (!progressW) return;
    progressW.classList.remove("hidden");
    if (progressL) progressL.textContent = label;
    if (progressF) {
      progressF.classList.remove("indeterminate");
      progressF.style.width = pct + "%";
    }
  }

  function hideProgress() {
    progressW && progressW.classList.add("hidden");
    if (progressF) {
      progressF.classList.remove("indeterminate");
      progressF.style.width = "0%";
    }
  }

  function fmtBytes(bytes) {
    if (!bytes || bytes < 1024) return (bytes || 0) + " B";
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
    if (bytes < 1073741824) return (bytes / 1048576).toFixed(2) + " MB";
    return (bytes / 1073741824).toFixed(2) + " GB";
  }

  async function downloadChunked(url, totalSize) {
    const response = await fetch(url, { method: "GET" });
    if (!response.ok) return { ok: false, status: response.status };

    const headerLen = parseInt(response.headers.get("Content-Length") || "0", 10);
    const expected = totalSize || headerLen || 0;

    if (!response.body) {
      setProgressPct("Downloading…", 65);
      const buf = await response.arrayBuffer();
      setProgressPct(`Downloaded ${fmtBytes(buf.byteLength)} (100%)`, 100);
      return { ok: true, data: new Uint8Array(buf) };
    }

    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (expected > 0) {
        const pct = Math.min(100, Math.round((received / expected) * 100));
        setProgressPct(`Downloading… ${pct}% (${fmtBytes(received)} / ${fmtBytes(expected)})`, pct);
      } else {
        setProgress(`Downloading… ${fmtBytes(received)}`);
      }
    }
    const merged = new Uint8Array(received);
    let offset = 0;
    for (const ch of chunks) {
      merged.set(ch, offset);
      offset += ch.length;
    }
    setProgressPct(`Downloaded ${fmtBytes(received)} (100%)`, 100);
    return { ok: true, data: merged };
  }

  checkReady();
  if (!decryptBtn) return;

  decryptBtn.addEventListener("click", async () => {
    clearErr();
    const otp = getOtp();
    if (otp.length !== 6) {
      showErr("Please enter all 6 digits.", false);
      return;
    }

    decryptBtn.disabled = true;
    otpGroup && otpGroup.classList.add("is-checking");
    setProgress("Checking your code securely…");

    try {
      const csrfToken = (typeof CSRF_TOKEN !== "undefined" && CSRF_TOKEN)
        ? CSRF_TOKEN
        : (document.cookie.match(/csrftoken=([^;]+)/) || [])[1] || "";

      let verifyRes;
      try {
        verifyRes = await fetch("/shares/access/", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken },
          body: JSON.stringify({ otp }),
        });
      } catch {
        hideProgress();
        showErr("Network error — check your connection.", false);
        decryptBtn.disabled = false;
        return;
      }

      const vdata = await verifyRes.json().catch(() => null);
      if (!vdata || !vdata.ok) {
        hideProgress();
        const eMap = {
          otp_invalid:        "That code didn't match",
          invalid_otp_format: "Code must be exactly 6 digits",
          share_unavailable:  "This share has expired or was revoked",
        };
        showErr(eMap[vdata && vdata.error] || "That code didn't match", vdata && vdata.error === "otp_invalid");
        return;
      }

      const { share_id, salt_b64, iv_b64, algorithm_version, pbkdf2_iterations, share_type, ciphertext_size } = vdata;
      setProgress("Downloading encrypted file…");

      const dlResult = await downloadChunked(`/shares/${share_id}/download/`, ciphertext_size);
      if (!dlResult.ok) {
        hideProgress();
        showErr(dlResult.status === 403 ? "Session expired — please re-enter your code." : "Content unavailable.", false);
        return;
      }

      setProgress("Decrypting in your browser…");
      let result;
      try {
        result = await AskMyCrypto.decryptFile(
          dlResult.data, otp, salt_b64, iv_b64,
          pbkdf2_iterations || ITERS, algorithm_version
        );
      } catch {
        hideProgress();
        showErr("Decryption failed — data may be corrupted.", false);
        return;
      }

      hideProgress();
      setShield("success");
      if (heading) heading.textContent = share_type === "text" ? "Message unlocked" : "File unlocked";
      if (subtitle) subtitle.textContent = share_type === "text"
        ? "Decrypted securely in your browser."
        : `Saved as "${result.filename}"`;
      if (acceptedEl) acceptedEl.textContent = `${otp.slice(0, 3)} ${otp.slice(3)}`;
      if (entryState) entryState.classList.add("hidden");
      if (successBox) successBox.classList.remove("hidden");

      if (share_type === "text") {
        const textContent = new TextDecoder().decode(result.fileBytes);
        const textOutWrap = document.getElementById("textOutputWrap");
        const textOut     = document.getElementById("decryptedText");
        const copyBtn     = document.getElementById("copyDecryptedTextBtn");
        if (textOut) textOut.textContent = textContent;
        if (textOutWrap) textOutWrap.classList.remove("hidden");
        if (copyBtn) copyBtn.setAttribute("data-copy-text", textContent);
      } else {
        AskMyCrypto.triggerDownload(result.fileBytes, result.filename, result.mimeType);
      }
      if (statusText) statusText.textContent = "Verified and decrypted.";
    } catch (err) {
      hideProgress();
      if (window.AskMyError) {
        window.AskMyError.show({
          code: "500",
          title: "Something went sideways",
          message: err.message || "Unexpected decryption error.",
          actionText: "Try again"
        });
      }
      showErr("Unexpected error: " + err.message, false);
    }
  });
})();
