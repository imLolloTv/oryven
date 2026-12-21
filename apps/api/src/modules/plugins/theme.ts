/**
 * Self-hosted DM Sans `@font-face` declarations shared with bundled plugin iframes
 * so every plugin UI renders with Oryven's exact typography without external CDN requests.
 */
export const ORYVEN_PLUGIN_FONTS_CSS = `@font-face {
  font-family: "DM Sans";
  font-style: normal;
  font-weight: 400 700;
  font-display: swap;
  src: url("/fonts/dm-sans-latin-ext-normal.woff2") format("woff2");
  unicode-range:
    U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329,
    U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F,
    U+A720-A7FF;
}
@font-face {
  font-family: "DM Sans";
  font-style: normal;
  font-weight: 400 700;
  font-display: swap;
  src: url("/fonts/dm-sans-latin-normal.woff2") format("woff2");
  unicode-range:
    U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
    U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {
  font-family: "DM Sans";
  font-style: italic;
  font-weight: 400 600;
  font-display: swap;
  src: url("/fonts/dm-sans-latin-ext-italic.woff2") format("woff2");
  unicode-range:
    U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329,
    U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F,
    U+A720-A7FF;
}
@font-face {
  font-family: "DM Sans";
  font-style: italic;
  font-weight: 400 600;
  font-display: swap;
  src: url("/fonts/dm-sans-latin-italic.woff2") format("woff2");
  unicode-range:
    U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
    U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}`;

/**
 * Shared Oryven Plugin UI Theme Stylesheet (`/api/v1/plugins/theme.css`).
 * Bundled plugin UIs link this stylesheet and use semantic `.oy-*` classes so they
 * automatically inherit Oryven's Obsidian & 35mm Amber dark theme, typography, spacing, and components.
 */
export const ORYVEN_PLUGIN_THEME_CSS = `${ORYVEN_PLUGIN_FONTS_CSS}

:root {
  color-scheme: dark;
  --oy-canvas: #0b0a09;
  --oy-canvas-subtle: #131210;
  --oy-surface: #191714;
  --oy-surface-elevated: #22201c;
  --oy-surface-hover: #2a2722;
  --oy-border: rgba(242, 237, 228, 0.09);
  --oy-border-strong: rgba(242, 237, 228, 0.16);
  --oy-ink: #f2ede4;
  --oy-ink-secondary: #a8a093;
  --oy-ink-muted: #787166;
  --oy-accent: #e5a00d;
  --oy-accent-hover: #f2b632;
  --oy-accent-active: #cf8c08;
  --oy-accent-ink: #0b0a09;
  --oy-accent-soft: rgba(229, 160, 13, 0.15);
  --oy-success: #5fb384;
  --oy-success-soft: rgba(95, 179, 132, 0.14);
  --oy-warning: #e5a00d;
  --oy-warning-soft: rgba(229, 160, 13, 0.14);
  --oy-danger: #dc4a38;
  --oy-danger-soft: rgba(220, 74, 56, 0.14);
  --oy-radius: 12px;
  --oy-radius-sm: 8px;
  --oy-font-sans: "DM Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: transparent;
  color: var(--oy-ink);
  font-family: var(--oy-font-sans);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

@media (max-width: 639px), (pointer: coarse) {
  input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),
  select,
  textarea {
    font-size: 16px;
  }
}

.oy-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 4px 2px 24px;
}

.oy-card {
  background: var(--oy-surface);
  border: 1px solid var(--oy-border);
  border-radius: var(--oy-radius);
  padding: 20px;
}

.oy-card-header {
  margin-bottom: 14px;
}

.oy-card-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--oy-ink);
}

.oy-card-description {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--oy-ink-secondary);
}

.oy-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.oy-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--oy-ink);
}

.oy-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 38px;
  padding: 0 16px;
  border-radius: var(--oy-radius-sm);
  border: 1px solid var(--oy-border-strong);
  background: var(--oy-canvas-subtle);
  color: var(--oy-ink);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
}

.oy-btn:hover:not(:disabled) {
  background: var(--oy-surface-hover);
}

.oy-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.oy-btn-primary {
  background: var(--oy-accent);
  border-color: var(--oy-accent);
  color: var(--oy-accent-ink);
  font-weight: 600;
}

.oy-btn-primary:hover:not(:disabled) {
  background: var(--oy-accent-hover);
  border-color: var(--oy-accent-hover);
}

.oy-btn-primary:active:not(:disabled) {
  background: var(--oy-accent-active);
  border-color: var(--oy-accent-active);
}

.oy-btn:focus-visible {
  outline: 2px solid var(--oy-accent);
  outline-offset: 2px;
}

.oy-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.oy-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--oy-ink-secondary);
}

input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]),
select,
textarea,
.oy-input,
.oy-select,
.oy-textarea {
  width: 100%;
  min-height: 40px;
  padding: 8px 14px;
  border-radius: var(--oy-radius-sm);
  border: 1px solid rgba(244, 244, 245, 0.11);
  background: var(--oy-canvas-subtle);
  color: var(--oy-ink);
  font-family: var(--oy-font-sans);
  font-size: 14px;
  line-height: 1.45;
  transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
}

textarea,
.oy-textarea {
  min-height: 88px;
  resize: vertical;
  line-height: 1.55;
}

input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"])::placeholder,
textarea::placeholder,
.oy-input::placeholder,
.oy-textarea::placeholder {
  color: var(--oy-ink-muted);
}

input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):hover:not(:disabled),
select:hover:not(:disabled),
textarea:hover:not(:disabled),
.oy-input:hover:not(:disabled),
.oy-select:hover:not(:disabled),
.oy-textarea:hover:not(:disabled) {
  border-color: rgba(244, 244, 245, 0.22);
}

input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):focus,
select:focus,
textarea:focus,
.oy-input:focus,
.oy-select:focus,
.oy-textarea:focus {
  outline: none;
  border-color: rgba(229, 160, 13, 0.8);
  box-shadow: 0 0 0 3px rgba(229, 160, 13, 0.2);
}

input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):disabled,
select:disabled,
textarea:disabled,
.oy-input:disabled,
.oy-select:disabled,
.oy-textarea:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

input[readonly],
.oy-input[readonly] {
  color: var(--oy-ink-secondary);
}

input[aria-invalid="true"],
select[aria-invalid="true"],
textarea[aria-invalid="true"],
.oy-input-error {
  border-color: rgba(239, 68, 68, 0.65);
}

input[aria-invalid="true"]:focus,
select[aria-invalid="true"]:focus,
textarea[aria-invalid="true"]:focus,
.oy-input-error:focus {
  border-color: var(--oy-danger);
  box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.22);
}

.oy-dropzone {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px 20px;
  border-radius: var(--oy-radius);
  border: 1.5px dashed var(--oy-border-strong);
  background: var(--oy-canvas-subtle);
  text-align: center;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.oy-dropzone:hover, .oy-dropzone.is-dragover {
  border-color: var(--oy-accent);
  background: var(--oy-accent-soft);
}

.oy-dropzone input[type="file"] {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.oy-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--oy-ink-secondary);
  cursor: pointer;
}

.oy-checkbox input {
  accent-color: var(--oy-accent);
  width: 15px;
  height: 15px;
}

.oy-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: rgba(244, 244, 245, 0.08);
  color: var(--oy-ink-secondary);
}

.oy-badge-accent { background: var(--oy-accent-soft); color: #f5c75d; }
.oy-badge-success { background: var(--oy-success-soft); color: #88cba4; }
.oy-badge-warning { background: var(--oy-warning-soft); color: #f5c75d; }
.oy-badge-danger { background: var(--oy-danger-soft); color: #f08375; }

.oy-stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}

.oy-stat {
  background: var(--oy-canvas-subtle);
  border: 1px solid var(--oy-border);
  border-radius: var(--oy-radius-sm);
  padding: 12px 14px;
}

.oy-stat-label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--oy-ink-muted);
}

.oy-stat-value {
  margin-top: 4px;
  font-size: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--oy-ink);
}

.oy-progress {
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: var(--oy-canvas-subtle);
  border: 1px solid var(--oy-border);
  overflow: hidden;
}

.oy-progress-bar {
  height: 100%;
  background: linear-gradient(90deg, #cf8c08, #f2b632);
  transition: width 0.2s ease;
}

.oy-alert {
  padding: 12px 14px;
  border-radius: var(--oy-radius-sm);
  font-size: 13px;
  border: 1px solid var(--oy-border);
  background: var(--oy-canvas-subtle);
}

.oy-alert-info { border-color: rgba(229, 160, 13, 0.35); background: var(--oy-accent-soft); color: #f5e6c4; }
.oy-alert-success { border-color: rgba(95, 179, 132, 0.35); background: var(--oy-success-soft); color: #d7f2e3; }
.oy-alert-warning { border-color: rgba(229, 160, 13, 0.35); background: var(--oy-warning-soft); color: #f5e6c4; }
.oy-alert-danger { border-color: rgba(220, 74, 56, 0.35); background: var(--oy-danger-soft); color: #fde2de; }

.oy-log {
  max-height: 220px;
  overflow-y: auto;
  padding: 12px;
  border-radius: var(--oy-radius-sm);
  border: 1px solid var(--oy-border);
  background: var(--oy-canvas);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  color: var(--oy-ink-secondary);
  white-space: pre-wrap;
}

.oy-muted {
  color: var(--oy-ink-muted);
  font-size: 12px;
}

/* Custom Oryven dropdown widget for plugin iframe pages (#164) */
.oy-cselect {
  position: relative;
  display: inline-block;
  width: 100%;
}
.oy-cselect-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 38px;
  padding: 0 12px;
  border-radius: var(--oy-radius-sm);
  border: 1px solid var(--oy-border-strong);
  background: var(--oy-canvas-subtle);
  color: var(--oy-ink);
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, box-shadow 140ms ease, background 140ms ease;
}
.oy-cselect-trigger:hover {
  border-color: rgba(255, 255, 255, 0.24);
}
.oy-cselect-trigger:focus-visible {
  outline: none;
  border-color: var(--oy-accent);
  box-shadow: 0 0 0 2px rgba(229, 160, 13, 0.28);
}
.oy-cselect-caret {
  width: 14px;
  height: 14px;
  opacity: 0.7;
  flex-shrink: 0;
  transition: transform 140ms ease;
}
.oy-cselect[data-open="true"] .oy-cselect-caret {
  transform: rotate(180deg);
}
.oy-cselect-menu {
  position: fixed;
  z-index: 9999;
  min-width: 160px;
  max-height: 240px;
  overflow-y: auto;
  padding: 4px;
  border-radius: var(--oy-radius-sm);
  border: 1px solid var(--oy-border-strong);
  background: var(--oy-surface);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
}
.oy-cselect-opt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--oy-ink);
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.oy-cselect-opt:hover,
.oy-cselect-opt:focus-visible {
  outline: none;
  background: rgba(255, 255, 255, 0.08);
}
.oy-cselect-opt[aria-selected="true"] {
  background: var(--oy-accent-soft);
  color: #f5c75d;
  font-weight: 600;
}
`;

/**
 * Lightweight zero-dependency progressive enhancement script for plugin iframe UIs (#164).
 * Automatically upgrades native `<select>` elements into Oryven custom dark-themed dropdowns
 * while preserving full native value sync, `change` events, label association, and keyboard navigation.
 */
export const ORYVEN_PLUGIN_UI_KIT_JS = `(() => {
  if (window.__oryvenUiKitLoaded) return;
  window.__oryvenUiKitLoaded = true;

  // Self-inject resilient dropdown styles so cached/custom plugin stylesheets can never break SVG/button sizing (#164, pangolin-guard#1)
  if (!document.getElementById("oy-cselect-inline-styles")) {
    const style = document.createElement("style");
    style.id = "oy-cselect-inline-styles";
    style.textContent = \`
      .oy-cselect { position: relative; display: inline-block; width: 100%; }
      .oy-cselect-trigger {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        width: 100%; min-height: 38px; height: 38px; padding: 0 12px;
        border-radius: var(--oy-radius-sm, 8px);
        border: 1px solid var(--oy-border-strong, rgba(242,237,228,0.16));
        background: var(--oy-canvas-subtle, #131210);
        color: var(--oy-ink, #f2ede4);
        font: inherit; font-size: 13px; line-height: 1.3; text-align: left; cursor: pointer;
        transition: border-color 140ms ease, box-shadow 140ms ease, background 140ms ease;
      }
      .oy-cselect-trigger:hover:not(:disabled) { border-color: rgba(242,237,228,0.24); }
      .oy-cselect-trigger:focus-visible { outline: none; border-color: var(--oy-accent, #e5a00d); box-shadow: 0 0 0 2px rgba(229,160,13,0.28); }
      .oy-cselect-trigger:disabled { opacity: 0.5; cursor: not-allowed; }
      .oy-cselect-caret {
        width: 14px !important; height: 14px !important; min-width: 14px !important;
        max-width: 14px !important; max-height: 14px !important;
        opacity: 0.7; flex-shrink: 0 !important; display: block !important;
        transition: transform 140ms ease;
      }
      .oy-cselect[data-open="true"] .oy-cselect-caret { transform: rotate(180deg); }
      .oy-cselect-menu {
        position: fixed; z-index: 99999; min-width: 140px; max-height: 240px; overflow-y: auto;
        overscroll-behavior: contain;
        padding: 4px; border-radius: var(--oy-radius-sm, 8px);
        border: 1px solid var(--oy-border-strong, rgba(242,237,228,0.16));
        background: var(--oy-surface, #191714);
        box-shadow: 0 14px 36px rgba(0,0,0,0.55);
      }
      .oy-cselect-opt {
        display: flex; align-items: center; justify-content: space-between;
        width: 100%; padding: 7px 10px; border: 0; border-radius: 6px;
        background: transparent; color: var(--oy-ink, #f2ede4);
        font: inherit; font-size: 13px; text-align: left; cursor: pointer;
      }
      .oy-cselect-opt:hover, .oy-cselect-opt:focus-visible { outline: none; background: rgba(242,237,228,0.08); }
      .oy-cselect-opt[aria-selected="true"] { background: var(--oy-accent-soft, rgba(229,160,13,0.15)); color: #f5c75d; font-weight: 600; }
    \`;
    (document.head || document.documentElement).appendChild(style);
  }

  const nativeValueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");

  function upgradeSelect(sel) {
    if (!(sel instanceof HTMLSelectElement) || sel.dataset.oyUpgraded === "1" || sel.multiple) return;
    sel.dataset.oyUpgraded = "1";

    const wrap = document.createElement("div");
    wrap.className = "oy-cselect";
    if (sel.style.width) wrap.style.width = sel.style.width;

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "oy-cselect-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    if (sel.disabled) trigger.disabled = true;

    const labelSpan = document.createElement("span");
    labelSpan.style.overflow = "hidden";
    labelSpan.style.textOverflow = "ellipsis";
    labelSpan.style.whiteSpace = "nowrap";
    labelSpan.style.flex = "1";
    labelSpan.style.minWidth = "0";

    const caret = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    caret.setAttribute("width", "14");
    caret.setAttribute("height", "14");
    caret.setAttribute("viewBox", "0 0 24 24");
    caret.setAttribute("fill", "none");
    caret.setAttribute("stroke", "currentColor");
    caret.setAttribute("stroke-width", "2");
    caret.setAttribute("stroke-linecap", "round");
    caret.setAttribute("stroke-linejoin", "round");
    caret.setAttribute("class", "oy-cselect-caret");
    caret.style.width = "14px";
    caret.style.height = "14px";
    caret.style.flexShrink = "0";
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "m6 9 6 6 6-6");
    caret.appendChild(path);

    trigger.appendChild(labelSpan);
    trigger.appendChild(caret);

    const menu = document.createElement("div");
    menu.className = "oy-cselect-menu";
    menu.setAttribute("role", "listbox");
    menu.style.display = "none";

    function syncLabel() {
      const opt = sel.options[sel.selectedIndex];
      labelSpan.textContent = opt ? opt.textContent : "";
      trigger.disabled = Boolean(sel.disabled);
    }

    // Keep label synced when plugin scripts set sel.value programmatically
    if (nativeValueDesc && nativeValueDesc.get && nativeValueDesc.set) {
      try {
        Object.defineProperty(sel, "value", {
          configurable: true,
          get() {
            return nativeValueDesc.get.call(this);
          },
          set(v) {
            nativeValueDesc.set.call(this, v);
            syncLabel();
          },
        });
      } catch {}
    }

    let prevFrameHeight = null;
    const extId = new URLSearchParams(location.search).get("extensionId");

    function closeMenu() {
      wrap.dataset.open = "false";
      trigger.setAttribute("aria-expanded", "false");
      menu.style.display = "none";
      if (menu.parentNode === document.body) {
        document.body.removeChild(menu);
      }
      if (prevFrameHeight !== null && extId && window.parent !== window) {
        window.parent.postMessage(
          { type: "oryven:resize", extensionId: extId, height: prevFrameHeight },
          location.origin,
        );
        prevFrameHeight = null;
      }
    }

    function openMenu() {
      if (sel.disabled) return;
      menu.textContent = "";
      const buttons = [];
      Array.from(sel.options).forEach((opt) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "oy-cselect-opt";
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", opt.value === sel.value ? "true" : "false");
        btn.textContent = opt.textContent || "";
        if (opt.disabled) btn.disabled = true;
        btn.onclick = () => {
          sel.value = opt.value;
          syncLabel();
          sel.dispatchEvent(new Event("input", { bubbles: true }));
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          closeMenu();
          trigger.focus();
        };
        btn.onkeydown = (e) => {
          const idx = buttons.indexOf(btn);
          if (e.key === "Escape") {
            e.preventDefault();
            closeMenu();
            trigger.focus();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            buttons[(idx + 1) % buttons.length]?.focus();
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
          }
        };
        buttons.push(btn);
        menu.appendChild(btn);
      });
      const rect = trigger.getBoundingClientRect();
      const menuWidth = Math.max(rect.width, 140);
      menu.style.width = menuWidth + "px";
      menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8)) + "px";
      const estimatedHeight = Math.min(240, sel.options.length * 34 + 12);
      const neededBottom = Math.ceil(rect.bottom + estimatedHeight + 16);
      // If inside a compact Oryven plugin iframe (e.g. Watch Providers), temporarily expand iframe height so the full menu is visible without clipping
      if (extId && window.parent !== window && neededBottom > window.innerHeight) {
        if (prevFrameHeight === null) prevFrameHeight = window.innerHeight;
        window.parent.postMessage(
          { type: "oryven:resize", extensionId: extId, height: neededBottom },
          location.origin,
        );
        menu.style.maxHeight = "240px";
        menu.style.top = (rect.bottom + 4) + "px";
      } else {
        const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - 10);
        const spaceAbove = Math.max(0, rect.top - 10);
        if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
          const clampedH = Math.max(76, Math.min(240, spaceAbove));
          menu.style.maxHeight = clampedH + "px";
          menu.style.top = Math.max(6, rect.top - Math.min(estimatedHeight, clampedH) - 4) + "px";
        } else {
          const clampedH = Math.max(76, Math.min(240, spaceBelow));
          menu.style.maxHeight = clampedH + "px";
          menu.style.top = (rect.bottom + 4) + "px";
        }
      }
      document.body.appendChild(menu);
      menu.style.display = "block";
      wrap.dataset.open = "true";
      trigger.setAttribute("aria-expanded", "true");
      const activeBtn = buttons.find((b) => b.getAttribute("aria-selected") === "true") || buttons[0];
      activeBtn?.focus();
    }

    trigger.onclick = () => {
      if (wrap.dataset.open === "true") closeMenu();
      else openMenu();
    };
    trigger.onkeydown = (e) => {
      if (e.key === "Escape") closeMenu();
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        if (wrap.dataset.open !== "true") {
          e.preventDefault();
          openMenu();
        }
      }
    };
    document.addEventListener("mousedown", (e) => {
      if (wrap.dataset.open === "true" && !wrap.contains(e.target) && !menu.contains(e.target)) {
        closeMenu();
      }
    });
    window.addEventListener("scroll", (e) => {
      if (wrap.dataset.open === "true" && e.target !== menu && !menu.contains(e.target)) {
        closeMenu();
      }
    }, true);
    sel.addEventListener("change", syncLabel);

    sel.style.position = "absolute";
    sel.style.opacity = "0";
    sel.style.pointerEvents = "none";
    sel.style.width = "1px";
    sel.style.height = "1px";
    sel.tabIndex = -1;

    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    wrap.appendChild(trigger);
    syncLabel();
  }

  function scan() {
    document.querySelectorAll("select").forEach(upgradeSelect);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scan);
  } else {
    scan();
  }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
})();
`;
