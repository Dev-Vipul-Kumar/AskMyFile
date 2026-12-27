/* ==========================================================================
   AskMyFile — Admin Receive / Decryptor (No blocking blur loader!)
   Shows crisp inline verification, live byte/percent download progress,
   and browser-side AES-256-GCM decryption right inside the card.
   ========================================================================== */
(function () {
  "use strict";

  const ITERS = (typeof PBKDF2_ITERS !== "undefined") ? PBKDF2_ITERS : 10000;
  const scope = document.getElementById("receiveArea");
  if (!scope) return;

  const boxes      = [...scope.querySelectorAll(".otp-box")];
  const decryptBtn = scope.querySelector("#rcvDecryptBtn");
  const errorBox   = scope.querySelector("#rcvDecryptError");
  const progressW  = scope.querySelector("#rcvProgressWrap");
  const progressL  = scope.querySelector("#rcvProgressLabel");
  const progressF  = scope.querySelector("#rcvProgressFill");
  const successBox = scope.querySelector("#rcvDecryptSuccess");
  const statusText = scope.querySelector("#rcvStatusText");

  function fmtBytes(bytes) {
    if (!bytes || bytes < 1024) return (bytes || 0) + " B";
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
    if (bytes < 1073741824) return (bytes / 1048576).toFixed(2) + " MB";
    return (bytes / 1073741824).toFixed(2) + " GB";
  }

  boxes.forEach((box, idx) => {
    box.addEventListener("input", () => {
      box.value = box.value.replace(/\D/g, "").slice(-1);
      box.classList.toggle("filled", !!box.value);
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

  function getOtp() { return boxes.map((b) => b.value).join(""); }
  function checkReady() { if (decryptBtn) decryptBtn.disabled = getOtp().length !== 6; }
  checkReady();

  function showErr(msg) {
    if (!errorBox) return;
    errorBox.textContent = msg;
    errorBox.classList.remove("hidden");
    boxes.forEach((b) => { b.style.borderColor = "var(--red)"; });
    setTimeout(() => boxes.forEach((b) => { b.style.borderColor = ""; }), 1800);
  }

  function clearErr() {
    errorBox && errorBox.classList.add("hidden");
    boxes.forEach((b) => { b.style.borderColor = ""; });
  }

  function setProgress(label) {
    if (!progressW) return;
    progressW.classList.remove("hidden");
    if (progressL) progressL.textContent = label;
    if (progressF) {
      progressF.classList.add("indeterminate");
      progressF.style.width = "40%";
    }
  }

  function setProgressPct(label, pct) {
    if (!progressW) return;
    progressW.classList.remove("hidden");
    if (progressL) progressL.textContent = label;
    if (progressF) {
      progressF.classList.remove("indeterminate");
      progressF.style.width = Math.max(0, Math.min(100, pct)) + "%";
    }
  }

  function hideProgress() {
    progressW && progressW.classList.add("hidden");
    if (progressF) {
      progressF.classList.remove("indeterminate");
      progressF.style.width = "0%";
    }
  }

  /* Stream ALL file sizes with live progress (no fullscreen blur overlay!) */
  async function downloadWithProgress(url, totalSize) {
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

    const result = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }
    setProgressPct(`Downloaded ${fmtBytes(received)} (100%)`, 100);
    return { ok: true, data: result };
  }

  if (!decryptBtn) return;

  decryptBtn.addEventListener("click", async () => {
    clearErr();
    if (successBox) successBox.classList.add("hidden");
    const textWrap = scope.querySelector("#rcvTextOutputWrap");
    if (textWrap) textWrap.classList.add("hidden");

    const otp = getOtp();
    if (otp.length !== 6) { showErr("Please enter all 6 digits."); return; }

    decryptBtn.disabled = true;
    decryptBtn.textContent = "Verifying…";

    try {
      setProgress("Verifying access code…");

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
        showErr("Network error — check your connection.");
        decryptBtn.textContent = "Verify & Download";
        decryptBtn.disabled = false;
        return;
      }

      const vdata = await verifyRes.json().catch(() => null);
      if (!vdata || !vdata.ok) {
        hideProgress();
        const eMap = {
          otp_invalid: "Incorrect code. Please try again.",
          invalid_otp_format: "Code must be exactly 6 digits.",
          share_unavailable: "This share has expired or is no longer available.",
        };
        showErr(eMap[vdata && vdata.error] || "Invalid code.");
        decryptBtn.textContent = "Verify & Download";
        decryptBtn.disabled = false;
        return;
      }

      const { share_id, salt_b64, iv_b64, algorithm_version, pbkdf2_iterations, share_type, ciphertext_size } = vdata;

      decryptBtn.textContent = "Downloading…";
      setProgressPct(`Downloading… 0% (0 B / ${fmtBytes(ciphertext_size)})`, 0);

      const dlResult = await downloadWithProgress(`/shares/${share_id}/download/`, ciphertext_size);
      if (!dlResult.ok) {
        hideProgress();
        showErr(dlResult.status === 403 ? "Session expired — please re-enter your code." : "Content unavailable.");
        decryptBtn.textContent = "Verify & Download";
        decryptBtn.disabled = false;
        return;
      }

      decryptBtn.textContent = "Decrypting…";
      setProgress("Decrypting in your browser…");

      let result;
      try {
        result = await AskMyCrypto.decryptFile(
          dlResult.data, otp, salt_b64, iv_b64,
          pbkdf2_iterations || ITERS, algorithm_version
        );
      } catch {
        hideProgress();
        showErr("Decryption failed. The code may be wrong or the content was tampered with.");
        decryptBtn.textContent = "Verify & Download";
        decryptBtn.disabled = false;
        return;
      }

      hideProgress();

      if (share_type === "text") {
        const textContent = new TextDecoder().decode(result.fileBytes);
        const textOut = scope.querySelector("#rcvDecryptedText");
        if (textOut) textOut.textContent = textContent;
        if (textWrap) textWrap.classList.remove("hidden");
        if (successBox) successBox.classList.remove("hidden");
        if (statusText) statusText.textContent = "Text decrypted successfully!";
        decryptBtn.textContent = "Decrypted!";
      } else {
        AskMyCrypto.triggerDownload(result.fileBytes, result.filename, result.mimeType);
        if (successBox) successBox.classList.remove("hidden");
        decryptBtn.textContent = "Downloaded!";
        if (statusText) statusText.textContent = `Saved as "${result.filename}"`;
      }
      setTimeout(() => {
        decryptBtn.textContent = "Verify & Download";
        checkReady();
      }, 2200);
    } catch (err) {
      hideProgress();
      showErr("Unexpected error: " + err.message);
      decryptBtn.textContent = "Verify & Download";
      decryptBtn.disabled = false;
    }
  });
})();
