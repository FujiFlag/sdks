export const surveyStyles = `
:host {
  color-scheme: light;
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.ff-survey {
  all: initial;
  display: block;
  box-sizing: border-box;
  position: relative;
  margin: 8px;
  padding: 20px;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 1px 2px rgb(0 0 0 / .05);
  color: #0a0a0a;
  font: normal var(--survey-text-size)/1.5 var(--survey-font);
  container: fujiflag-survey / inline-size;
  isolation: isolate;
  text-align: start;
}
@container fujiflag-surface (min-width: 640px) {
  .ff-survey { margin: 12px; padding: 24px; }
}
.ff-survey :is(h2, h3, p, fieldset, legend) { margin: 0; padding: 0; }
.ff-survey fieldset { border: 0; min-width: 0; }
.ff-survey button, .ff-survey input, .ff-survey textarea { font: inherit; color: inherit; }
.ff-survey button { cursor: pointer; }
.ff-survey button:disabled { cursor: default; opacity: .5; }
.ff-survey :is(input, textarea) { accent-color: var(--survey-accent); }
.ff-survey :is(button, summary, a):focus-visible {
  outline: 2px solid var(--survey-accent);
  outline-offset: 2px;
}
.ff-survey-header h2 {
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
  outline: none;
}
.ff-survey-header p {
  margin-top: 8px;
  color: #4b5563;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.ff-survey:has(.ff-survey-close) .ff-survey-header { padding-right: 32px; }
.ff-survey-close {
  position: absolute;
  z-index: 21;
  top: 8px;
  right: 8px;
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
}
.ff-survey .ff-survey-close { color: #737373; }
.ff-survey-close:hover { background: #f5f5f5; }
.ff-survey-question-row { margin-top: 24px; border-top: 1px solid #e5e5e5; padding-top: 20px; }
.ff-survey-question-row[data-after-contact="true"] { border-top: 0; padding-top: 0; }
.ff-survey-question legend { font-weight: 600; overflow-wrap: anywhere; }
.ff-survey .ff-survey-contact-grid legend { font-weight: 500; }
.ff-survey-required { color: var(--survey-accent); }
.ff-survey .ff-survey-description { margin-top: 4px; color: #4b5563; font-weight: 400; }
.ff-survey .ff-survey-input {
  display: block;
  width: 100%;
  margin: 12px 0 0;
  border: 1px solid #e5e5e5;
  border-radius: 4px;
  padding: 8px 12px;
  background: #fff;
}
.ff-survey .ff-survey-contact-grid .ff-survey-input { margin-top: 4px; min-height: 40px; }
.ff-survey .ff-survey-input:is([type="date"], [type="time"], [type="datetime-local"]) { width: auto; max-width: 100%; }
.ff-survey textarea.ff-survey-input { min-height: 112px; padding: 12px; resize: vertical; }
.ff-survey input::placeholder, .ff-survey textarea::placeholder { color: #9ca3af; opacity: 1; }
.ff-survey .ff-survey-input-hint { margin-top: 6px; color: #737373; font-size: 12px; }
.ff-survey-choices { margin-top: 12px; }
.ff-survey-choices > label { margin-top: 8px; }
.ff-survey-choices > label:first-child { margin-top: 0; }
.ff-survey-choices input { vertical-align: middle; }
.ff-survey-dropdown { margin-top: 12px; }
.ff-survey-dropdown > summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid #e5e5e5;
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
  list-style: none;
}
.ff-survey-dropdown > summary::-webkit-details-marker { display: none; }
.ff-survey-dropdown > summary > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ff-survey-dropdown > summary > [data-placeholder="true"] { color: #737373; }
.ff-survey-dropdown-chevron {
  width: 8px;
  height: 8px;
  flex: none;
  margin: -4px 3px 0 0;
  border-right: 1.5px solid #737373;
  border-bottom: 1.5px solid #737373;
  transform: rotate(45deg);
}
.ff-survey-dropdown-menu {
  margin-top: 4px;
  padding: 4px;
  max-height: 240px;
  overflow: auto;
  border: 1px solid #e5e5e5;
  border-radius: 6px;
  box-shadow: 0 4px 6px -1px rgb(0 0 0 / .1);
}
.ff-survey-dropdown-menu > label { padding: 6px 8px; margin: 0; border-radius: 4px; cursor: pointer; }
.ff-survey-dropdown-menu > label:hover, .ff-survey-dropdown-menu > label:focus-within { background: #f5f5f5; }
.ff-survey-dropdown-menu > label input { margin-right: 6px; }
.ff-survey-dropdown-done {
  width: 100%;
  margin-top: 4px;
  padding: 6px;
  border: 0;
  border-top: 1px solid #e5e5e5;
  background: #fff;
}
.ff-survey-actions { display: flex; align-items: center; gap: 12px; margin-top: 24px; }
.ff-survey .ff-survey-submit, .ff-survey .ff-survey-secondary {
  min-height: 36px;
  padding: 7px 16px;
  font-weight: 500;
}
.ff-survey .ff-survey-submit {
  min-width: 112px;
  margin-left: auto;
  border: 0;
  border-radius: var(--survey-button-radius);
  background: var(--survey-accent);
  color: #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / .12);
}
.ff-survey .ff-survey-secondary { border: 1px solid #e5e5e5; border-radius: 6px; background: #fff; }
.ff-survey-secondary:hover { background: #f5f5f5; }
.ff-survey [role="status"]:empty, .ff-survey [aria-live="polite"]:empty { display: none; }
.ff-survey .ff-survey-empty {
  margin-top: 24px;
  padding: 24px;
  border: 1px dashed #e5e5e5;
  border-radius: 8px;
  text-align: center;
  color: #737373;
}
@container fujiflag-survey (max-width: 480px) {
  [data-fujiflag-full-width="true"] { flex-direction: column-reverse; align-items: stretch; }
  .ff-survey [data-fujiflag-full-width="true"] > button { width: 100%; margin-left: 0; }
}
.ff-survey-branding {
  margin-top: 24px;
  padding: 24px 0 4px;
  border-top: 1px solid #f3f4f6;
  text-align: center;
  font: 12px/1.5 ui-sans-serif, system-ui, sans-serif;
  color: #6b7280;
}
.ff-survey-branding > div { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 12px; }
.ff-survey-branding strong { color: #111827; font-size: 14px; }
.ff-survey-branding a { color: #374151; font-weight: 600; text-decoration: none; }
.ff-survey-branding a:hover { text-decoration: underline; }
.ff-survey [data-fujiflag-survey-progress] { margin-top: 24px; }
[data-fujiflag-progress-fill] { transition: transform 600ms cubic-bezier(.22, 1, .36, 1); }
@media (prefers-reduced-motion: reduce) { [data-fujiflag-progress-fill] { transition: none; } }
.ff-survey-completed {
  padding: 16px;
}
.ff-survey-completed:has(.ff-survey-close) .ff-survey-preview-toolbar {
  padding-inline-end: 24px;
}
.ff-survey-confirmation { text-align: center; }
.ff-survey-confirmation > [data-company-brand] { justify-content: center; }
.ff-survey-completed:has(.ff-survey-close) .ff-survey-confirmation > [data-company-brand] {
  padding-inline: 24px;
}
.ff-survey-confirmation-message {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  overflow-wrap: anywhere;
}
.ff-survey-confirmation-icon {
  display: grid;
  flex: none;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 10px;
  background: #edf6f0;
  color: #397458;
}
.ff-survey-confirmation h2 {
  font-size: 18px;
  line-height: 1.35;
  font-weight: 700;
  outline: none;
}
.ff-survey-confirmation p {
  margin-top: 2px;
  color: #4b5563;
}
.ff-survey-completed .ff-survey-branding {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin-top: 12px;
  padding: 12px 0 0;
  font-size: 11px;
}
.ff-survey-completed .ff-survey-branding > div {
  gap: 5px;
  margin: 0;
}
.ff-survey-completed .ff-survey-branding img { width: 18px; height: auto; }
.ff-survey-completed .ff-survey-branding strong { font-size: inherit; }
.ff-survey-completed .ff-survey-branding a {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.ff-survey-preview-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  font-size: 12px;
  color: #6b7280;
}
.ff-survey-preview-toolbar button { font-size: inherit; }

/* Explicit range styling avoids the browser's dark track border. */
.ff-survey-range {
  appearance: none;
  -webkit-appearance: none;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  box-shadow: none;
  cursor: pointer;
}
.ff-survey-range::-webkit-slider-runnable-track {
  height: 6px;
  border: 0;
  border-radius: 9999px;
  background: linear-gradient(to right, var(--survey-accent, #E4724F) var(--ff-range-fill, 0%), #e5e7eb var(--ff-range-fill, 0%));
}
.ff-survey-range::-webkit-slider-thumb {
  appearance: none;
  -webkit-appearance: none;
  width: 18px;
  height: 18px;
  margin-top: -6px;
  border: 0;
  border-radius: 50%;
  background: var(--survey-accent, #E4724F);
}
.ff-survey-range::-moz-range-track {
  height: 6px;
  border: 0;
  border-radius: 9999px;
  background: #e5e7eb;
}
.ff-survey-range::-moz-range-progress {
  height: 6px;
  border: 0;
  border-radius: 9999px;
  background: var(--survey-accent, #E4724F);
}
.ff-survey-range::-moz-range-thumb {
  width: 18px;
  height: 18px;
  border: 0;
  border-radius: 50%;
  background: var(--survey-accent, #E4724F);
}
.ff-survey-image-choice[data-selected="true"] {
  border-color: var(--survey-accent, #E4724F);
  box-shadow: 0 0 0 1px var(--survey-accent, #E4724F);
}
.ff-survey-radio,
.ff-survey-image-control {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  margin: 0;
  padding: 0;
  box-shadow: none;
  border: 1px solid #cbd5e1;
  border-radius: 50%;
  background: white;
  cursor: pointer;
}
.ff-survey-image-control {
  position: absolute;
  width: 18px;
  height: 18px;
}
.ff-survey-image-control[type="checkbox"] { border-radius: 4px; }
.ff-survey-radio:checked,
.ff-survey-image-control:checked {
  border-color: var(--survey-accent, #E4724F);
  background: var(--survey-accent, #E4724F);
}
.ff-survey-radio:checked::after,
.ff-survey-image-control:checked::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: white;
  transform: translate(-50%, -50%);
}
.ff-survey-image-control[type="checkbox"]:checked::after {
  width: 5px;
  height: 9px;
  border: solid white;
  border-width: 0 2px 2px 0;
  border-radius: 0;
  background: transparent;
  transform: translate(-50%, -60%) rotate(45deg);
}
.ff-survey-radio:focus-visible,
.ff-survey-image-control:focus-visible {
  outline: 2px solid var(--survey-accent, #E4724F);
  outline-offset: 3px;
}

.ff-survey-image-dialog::backdrop { background: rgba(0,0,0,.55); }
.ff-survey-contact-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px 16px; } .ff-survey-contact-grid > fieldset { margin: 0 !important; min-width: 0; padding: 0; } .ff-survey-address-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px 16px; margin-top: 8px; } @container fujiflag-survey (min-width: 480px) { .ff-survey-contact-grid, .ff-survey-address-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ff-survey-contact-grid > [data-contact-address], .ff-survey-address-grid > [data-full-row] { grid-column: 1 / -1; } } @container fujiflag-survey (min-width: 560px) { .ff-survey-contact-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }

`;
