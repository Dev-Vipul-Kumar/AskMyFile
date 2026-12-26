/* ==========================================================================
   AskMyFile — Tactile Soft UI Interactions
   Theme persistence, Copy Pill, Share Bloom, Hold-to-Delete,
   Interactive Error Modal, and Soft-Void draggable orb eyes.
   ========================================================================== */
(function () {
  "use strict";

  const THEME_COOKIE = "askmyfile_theme";

  function currentAttrTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function readCsrf() {
    if (window.ASKMY_CSRF) return window.ASKMY_CSRF;
    const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : "";
  }

  let expectedTheme = currentAttrTheme();
  let allowThemeChange = false;

  function applyThemeVisual(mode) {
    const next = mode === "dark" ? "dark" : "light";
    expectedTheme = next;
    allowThemeChange = true;
    if (next === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    allowThemeChange = false;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", next === "dark" ? "#141519" : "#EFEDE9");
    document.dispatchEvent(new CustomEvent("askmyfile:theme", { detail: { theme: next } }));
    return next;
  }

  /* Guard against any external script/extension stripping data-theme unexpectedly */
  if (typeof MutationObserver !== "undefined") {
    new MutationObserver(() => {
      if (allowThemeChange) return;
      const actual = currentAttrTheme();
      if (actual !== expectedTheme) {
        console.warn("[AskMyFile Theme Guard] Blocked unexpected theme flip:", actual, "->", expectedTheme);
        applyThemeVisual(expectedTheme);
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  /* ── Theme Manager (Django session is the ONLY source of truth!) ── */
  window.AskMyTheme = {
    get() {
      return currentAttrTheme();
    },
    set(mode) {
      const next = applyThemeVisual(mode);
      /* Clean up any accidental subpath duplicate cookies */
      try {
        document.cookie = `${THEME_COOKIE}=; path=/accounts/profile/; max-age=0`;
        document.cookie = `${THEME_COOKIE}=; path=/accounts/; max-age=0`;
        document.cookie = `${THEME_COOKIE}=; path=/admin-panel/; max-age=0`;
        document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
      } catch (_) {}
      try {
        fetch("/accounts/theme/", {
          method: "POST",
          keepalive: true,
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            "X-CSRFToken": readCsrf(),
          },
          body: JSON.stringify({ theme: next }),
        }).catch(() => {});
      } catch (_) {}
      return next;
    },
    toggle() {
      return this.set(this.get() === "dark" ? "light" : "dark");
    }
  };

  /* ONLY re-sync with the real server session when restored from browser bfcache */
  window.addEventListener("pageshow", (ev) => {
    if (!ev.persisted) return;
    fetch("/accounts/theme/", { cache: "no-store", credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && d.ok && (d.theme === "dark" || d.theme === "light")) {
          applyThemeVisual(d.theme);
        }
      })
      .catch(() => {});
  });

  /* Bind any Lunar Eclipse switches on Profile page with Venom / Anti-Venom Symbiote transition! */
  document.addEventListener("click", (e) => {
    const sw = e.target.closest("[data-theme-toggle]");
    if (!sw) return;
    const targetTheme = window.AskMyTheme.get() === "dark" ? "light" : "dark";
    const rect = sw.getBoundingClientRect();
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height / 2;

    if (window.AskMySymbiote && typeof window.AskMySymbiote.play === "function") {
      window.AskMySymbiote.play(targetTheme, ox, oy, () => {
        const next = window.AskMyTheme.set(targetTheme);
        sw.setAttribute("aria-checked", String(next === "dark"));
      });
    } else {
      const next = window.AskMyTheme.set(targetTheme);
      sw.setAttribute("aria-checked", String(next === "dark"));
    }
  });

  /* ── Copy Pill (Video 7 micro-interaction) ── */
  window.AskMyCopy = async function (text, btn) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      if (btn) {
        const orig = btn.dataset.origHtml || btn.innerHTML;
        btn.dataset.origHtml = orig;
        btn.classList.add("copied");
        btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Copied`;
        clearTimeout(btn._copyTimer);
        btn._copyTimer = setTimeout(() => {
          btn.classList.remove("copied");
          btn.innerHTML = orig;
        }, 1700);
      }
      return true;
    } catch (_) {
      return false;
    }
  };

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-copy-text]");
    if (btn) {
      e.preventDefault();
      window.AskMyCopy(btn.getAttribute("data-copy-text"), btn);
    }
  });

  /* ── Share Bloom (Video 7) ── */
  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-bloom-trigger]");
    if (trigger) {
      e.stopPropagation();
      const wrap = trigger.closest(".share-bloom");
      const wasOpen = wrap.classList.contains("open");
      document.querySelectorAll(".share-bloom.open").forEach((el) => el.classList.remove("open"));
      if (!wasOpen) wrap.classList.add("open");
      return;
    }
    if (!e.target.closest(".share-bloom-menu")) {
      document.querySelectorAll(".share-bloom.open").forEach((el) => el.classList.remove("open"));
    }
  });

  /* ── Hold to Delete (Video 7) ── */
  const HOLD_MS = 1100;
  function initHoldDelete(btn) {
    if (btn._holdBound) return;
    btn._holdBound = true;
    let timer = null;
    let fired = false;

    const start = (e) => {
      if (e.button && e.button !== 0) return;
      fired = false;
      btn.classList.add("holding");
      timer = setTimeout(() => {
        fired = true;
        btn.classList.remove("holding");
        btn.classList.add("confirmed");
        const label = btn.querySelector("[data-hold-label]");
        if (label) label.textContent = "Confirmed";
        const formId = btn.getAttribute("data-hold-form");
        const form = formId ? document.getElementById(formId) : btn.closest("form");
        if (form) {
          if (window.AskMyLoader) window.AskMyLoader.show();
          form.submit();
        } else if (typeof btn.onHoldConfirm === "function") {
          btn.onHoldConfirm();
        }
      }, HOLD_MS);
    };

    const cancel = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!fired) btn.classList.remove("holding");
    };

    btn.addEventListener("pointerdown", start);
    btn.addEventListener("pointerup", cancel);
    btn.addEventListener("pointerleave", cancel);
    btn.addEventListener("pointercancel", cancel);
    btn.addEventListener("click", (e) => {
      if (!fired) e.preventDefault();
    });
  }
  document.querySelectorAll(".hold-delete-btn").forEach(initHoldDelete);
  window.AskMyHoldDelete = initHoldDelete;

  /* ── Interactive Soft-Void Error Orb (Video 3) ── */
  window.initErrorOrb = function (scope) {
    const root = scope || document;
    const orb = root.querySelector(".error-orb");
    const eyes = [...root.querySelectorAll(".error-eye")];
    const spotlight = document.getElementById("errorSpotlight");
    if (!orb) return;

    let dragging = false;
    let startX = 0, startY = 0;
    let posX = 0, posY = 0;
    let velX = 0, velY = 0;
    let raf = null;

    function updateEyes(cx, cy) {
      const rect = orb.getBoundingClientRect();
      const ox = rect.left + rect.width / 2;
      const oy = rect.top + rect.height / 2;
      const dx = cx - ox;
      const dy = cy - oy;
      const dist = Math.hypot(dx, dy) || 1;
      const max = 8;
      const mx = (dx / dist) * Math.min(max, dist / 18);
      const my = (dy / dist) * Math.min(max, dist / 18);
      eyes.forEach((eye) => {
        eye.style.transform = `translate(${mx.toFixed(1)}px, ${my.toFixed(1)}px)`;
      });
      if (spotlight) {
        spotlight.style.background = `radial-gradient(280px circle at ${cx}px ${cy}px, rgba(255,255,255,0.09), transparent 72%)`;
      }
    }

    document.addEventListener("pointermove", (e) => {
      updateEyes(e.clientX, e.clientY);
      if (!dragging) return;
      posX = Math.max(-220, Math.min(220, e.clientX - startX));
      posY = Math.max(-180, Math.min(180, e.clientY - startY));
      orb.style.transform = `translate(${posX}px, ${posY}px) rotate(${posX * 0.06}deg)`;
    }, { passive: true });

    orb.addEventListener("pointerdown", (e) => {
      dragging = true;
      startX = e.clientX - posX;
      startY = e.clientY - posY;
      orb.setPointerCapture && orb.setPointerCapture(e.pointerId);
      if (raf) cancelAnimationFrame(raf);
    });

    function release() {
      if (!dragging) return;
      dragging = false;
      function spring() {
        const k = 0.14;
        const d = 0.72;
        velX = (velX - posX * k) * d;
        velY = (velY - posY * k) * d;
        posX += velX;
        posY += velY;
        orb.style.transform = `translate(${posX.toFixed(2)}px, ${posY.toFixed(2)}px) rotate(${(posX * 0.06).toFixed(2)}deg)`;
        if (Math.abs(posX) > 0.3 || Math.abs(posY) > 0.3 || Math.abs(velX) > 0.3 || Math.abs(velY) > 0.3) {
          raf = requestAnimationFrame(spring);
        } else {
          posX = posY = velX = velY = 0;
          orb.style.transform = "";
        }
      }
      raf = requestAnimationFrame(spring);
    }
    orb.addEventListener("pointerup", release);
    orb.addEventListener("pointercancel", release);

    /* Subtle blink */
    setInterval(() => {
      if (Math.random() > 0.65) return;
      eyes.forEach((eye) => eye.style.transform += " scaleY(0.15)");
      setTimeout(() => {
        eyes.forEach((eye) => { eye.style.transform = eye.style.transform.replace(/ scaleY\([^)]+\)/g, ""); });
      }, 130);
    }, 3400);
  };

  /* ── Global Interactive Error Modal (Video 3 style for runtime errors) ── */
  window.AskMyError = {
    show({ code = "!", title = "Something went wrong", message = "An unexpected error occurred.", actionText = "Okay", onAction = null } = {}) {
      let modal = document.getElementById("askmyErrorModal");
      if (!modal) {
        modal = document.createElement("div");
        modal.id = "askmyErrorModal";
        modal.className = "modal-backdrop";
        modal.setAttribute("role", "alertdialog");
        modal.setAttribute("aria-modal", "true");
        modal.innerHTML = `
          <div class="error-void-card" style="max-width:420px;">
            <div class="neu-chrome">
              <div class="neu-dots"><span></span><span></span><span></span></div>
              <div class="neu-chrome-pill">askmyfile · error</div>
              <div class="neu-chrome-spacer"></div>
            </div>
            <div class="error-void-body" style="padding:1.75rem 1.4rem 1.9rem;">
              <div class="error-digits" style="font-size:4.2rem;">
                <span data-err-left></span>
                <div class="error-orb" style="width:74px;height:86px;" title="Drag me!">
                  <div class="error-orb-well"><span class="error-eye"></span><span class="error-eye"></span></div>
                </div>
                <span data-err-right></span>
              </div>
              <h2 class="error-title" data-err-title></h2>
              <p class="error-desc" data-err-msg style="margin-bottom:1.25rem;"></p>
              <button type="button" class="error-home-btn" data-err-btn></button>
            </div>
          </div>`;
        document.body.appendChild(modal);
        window.initErrorOrb(modal);
        modal.addEventListener("click", (e) => {
          if (e.target === modal) modal.classList.add("hidden");
        });
      }
      const s = String(code);
      modal.querySelector("[data-err-left]").textContent = s.length >= 3 ? s[0] : "";
      modal.querySelector("[data-err-right]").textContent = s.length >= 3 ? s[2] : "";
      modal.querySelector("[data-err-title]").textContent = title;
      modal.querySelector("[data-err-msg]").textContent = message;
      const btn = modal.querySelector("[data-err-btn]");
      btn.textContent = actionText;
      btn.onclick = () => {
        modal.classList.add("hidden");
        if (typeof onAction === "function") onAction();
      };
      modal.classList.remove("hidden");
    }
  };
})();
