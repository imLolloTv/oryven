/**
 * Shared Oryven Plugin UI Theme Stylesheet (`/api/v1/plugins/theme.css`).
 * Bundled plugin UIs link this stylesheet and use semantic `.oy-*` classes so they
 * automatically inherit Oryven's Cobalt Blue dark theme, typography, spacing, and components.
 */
export const ORYVEN_PLUGIN_THEME_CSS = `:root {
  color-scheme: dark;
  --oy-canvas: #0e0e10;
  --oy-canvas-subtle: #141417;
  --oy-surface: #18181b;
  --oy-surface-elevated: #222226;
  --oy-surface-hover: #2a2a2f;
  --oy-border: rgba(244, 244, 245, 0.09);
  --oy-border-strong: rgba(244, 244, 245, 0.16);
  --oy-ink: #f4f4f5;
  --oy-ink-secondary: #a1a1aa;
  --oy-ink-muted: #8e8e98;
  --oy-accent: #3b82f6;
  --oy-accent-hover: #60a5fa;
  --oy-accent-active: #2563eb;
  --oy-accent-soft: rgba(59, 130, 246, 0.16);
  --oy-success: #34d399;
  --oy-success-soft: rgba(52, 211, 153, 0.14);
  --oy-warning: #f59e0b;
  --oy-warning-soft: rgba(245, 158, 11, 0.14);
  --oy-danger: #ef4444;
  --oy-danger-soft: rgba(239, 68, 68, 0.14);
  --oy-radius: 12px;
  --oy-radius-sm: 8px;
  --oy-font-sans: "Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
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
  color: #ffffff;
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
  border-color: rgba(59, 130, 246, 0.8);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.22);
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

.oy-badge-accent { background: var(--oy-accent-soft); color: #93c5fd; }
.oy-badge-success { background: var(--oy-success-soft); color: #86efac; }
.oy-badge-warning { background: var(--oy-warning-soft); color: #fcd34d; }
.oy-badge-danger { background: var(--oy-danger-soft); color: #fca5a5; }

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
  background: linear-gradient(90deg, #3b82f6, #60a5fa);
  transition: width 0.2s ease;
}

.oy-alert {
  padding: 12px 14px;
  border-radius: var(--oy-radius-sm);
  font-size: 13px;
  border: 1px solid var(--oy-border);
  background: var(--oy-canvas-subtle);
}

.oy-alert-info { border-color: rgba(59, 130, 246, 0.35); background: var(--oy-accent-soft); color: #dbeafe; }
.oy-alert-success { border-color: rgba(34, 197, 94, 0.35); background: var(--oy-success-soft); color: #dcfce7; }
.oy-alert-warning { border-color: rgba(245, 158, 11, 0.35); background: var(--oy-warning-soft); color: #fef3c7; }
.oy-alert-danger { border-color: rgba(239, 68, 68, 0.35); background: var(--oy-danger-soft); color: #fee2e2; }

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
`;
