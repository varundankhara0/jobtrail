import { html, setHtml } from './html.js';

// ---------- small pieces ----------

export const RANGES = [['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days'], ['all', 'All time']];

export const segments = (name, options, current, label) => html`
  <div class="segments" role="group" aria-label="${label}">
    ${options.map(([value, text]) => html`<button type="button" data-segment="${name}" data-value="${value}" aria-pressed="${value === current}">${text}</button>`)}
  </div>`;

export const tabs = (options, current) => html`
  <div class="tabs" role="group" aria-label="Sections">
    ${options.map(([value, text]) => html`<button type="button" data-segment="tab" data-value="${value}" aria-pressed="${value === current}">${text}</button>`)}
  </div>`;

/** Calls onChange(name, value) when a segment or tab is chosen. */
export function bindSegments(root, onChange) {
  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-segment]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    for (const other of button.parentElement.children) other.setAttribute('aria-pressed', String(other === button));
    onChange(button.dataset.segment, button.dataset.value);
  });
}

const TONES = {
  'In Stock': 'good', 'Reorder Soon': 'warn', 'Low Stock': 'bad', 'Out of Stock': 'bad', Overstock: 'info',
  Active: 'good', Inactive: '', Paused: '',
  Pending: 'warn', Shipped: 'info', Delivered: 'good', Returned: 'bad', Cancelled: '',
  Sellable: 'good', Unsellable: 'bad', 'Needs Check': 'warn',
  Ordered: 'warn', 'In Transit': 'info', Received: 'good',
  High: 'bad', Medium: 'warn', Low: 'info', Watch: 'warn', Normal: 'good',
  Loss: 'bad', 'Low margin': 'warn', Healthy: 'good', 'No sales': '',
  Done: 'good', Dismissed: '',
};
export const badge = (text, tone = TONES[text] ?? '') => html`<span class="badge ${tone}">${text}</span>`;

export const itemCell = (sku, title) => html`<div class="item"><strong>${sku}</strong><span>${title}</span></div>`;
export const signed = (value, text) => html`<span class="${value < 0 ? 'neg' : ''}">${text}</span>`;

export const stats = (items) => html`
  <dl class="panel stats" style="--cols:${items.length}">
    ${items.map(({ label, value, note, tone }) => html`<div class="stat"><dt>${label}</dt><dd class="${tone}">${value}</dd>${note && html`<p>${note}</p>`}</div>`)}
  </dl>`;

export const emptyState = (title, text, action) => html`
  <div class="empty"><h3>${title}</h3><p>${text}</p>${action && html`<button type="button" class="btn primary" data-action="${action.name}">${action.label}</button>`}</div>`;

export const loading = () => html`<div class="empty" role="status">Loading…</div>`;

export const options = (values, current, allLabel) => html`
  ${allLabel && html`<option value="">${allLabel}</option>`}
  ${values.map((entry) => {
    const [value, text] = Array.isArray(entry) ? entry : [entry, entry];
    return html`<option value="${value}" ${value === current ? 'selected' : ''}>${text}</option>`;
  })}`;

// ---------- tables ----------

/** columns: { label, sort, num, cell(row) }. `sort` makes the header clickable; no label means row buttons. */
export function dataTable({ columns, rows, sort, dir, caption }) {
  const className = (column) => (column.num ? 'num' : column.label ? '' : 'sticky');
  const header = (column) => {
    const active = column.sort && column.sort === sort;
    const arrow = active ? (dir === 'asc' ? ' ↑' : ' ↓') : '';
    return html`<th scope="col" class="${className(column)}" ${active ? html`aria-sort="${dir === 'asc' ? 'ascending' : 'descending'}"` : ''}>
      ${column.sort ? html`<button type="button" data-sort="${column.sort}">${column.label}${arrow}</button>` : column.label || html`<span class="sr-only">Actions</span>`}
    </th>`;
  };
  return html`
    <div class="table-wrap" tabindex="0" role="region" aria-label="${caption}">
      <table>
        <thead><tr>${columns.map(header)}</tr></thead>
        <tbody>${rows.map((row) => html`<tr>${columns.map((column) => html`<td class="${className(column)}">${column.cell(row)}</td>`)}</tr>`)}</tbody>
      </table>
    </div>`;
}

/** Updates state.sort / state.dir from header clicks. Text sorts start A–Z, numbers start high. */
export function bindSort(root, state, onChange, textKeys = []) {
  root.addEventListener('click', (event) => {
    const key = event.target.closest('[data-sort]')?.dataset.sort;
    if (!key) return;
    if (state.sort === key) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
    else Object.assign(state, { sort: key, dir: textKeys.includes(key) ? 'asc' : 'desc' });
    onChange();
  });
}

/** Sorts rows in the browser; empty values always go last. */
export function sortLocal(rows, { sort, dir }) {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((rowA, rowB) => {
    const a = rowA[sort];
    const b = rowB[sort];
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
    return (typeof a === 'string' ? a.localeCompare(b) : a - b) * sign;
  });
}

export const pager = ({ page, pages, total }, noun) => html`
  <div class="pager">
    <span>${total.toLocaleString('en-IN')} ${noun}${pages > 1 ? `, page ${page} of ${pages}` : ''}</span>
    ${pages > 1 && html`<span class="actions">
      <button type="button" class="btn small" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Previous</button>
      <button type="button" class="btn small" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>Next</button>
    </span>`}
  </div>`;

export function bindPager(root, state, onChange) {
  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button) return;
    state.page = Number(button.dataset.page);
    onChange();
  });
}

/** Copies filter inputs into `state` as they change. Typing waits for a short pause. */
export function bindFilters(form, state, onChange) {
  let timer;
  const apply = () => {
    clearTimeout(timer);
    for (const input of form.querySelectorAll('[name]')) state[input.name] = input.type === 'checkbox' ? input.checked : input.value;
    state.page = 1;
    onChange();
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    apply();
  });
  form.addEventListener('input', (event) => {
    clearTimeout(timer);
    if (event.target.type === 'search') timer = setTimeout(apply, 250);
    else apply();
  });
}

/** Runs handlers for [data-action] buttons and shows any error as a message. */
export function bindActions(root, handlers) {
  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !handlers[button.dataset.action]) return;
    button.disabled = true;
    try {
      await handlers[button.dataset.action](button.dataset, button);
    } catch (error) {
      toast(error.message, 'bad');
    } finally {
      button.disabled = false;
    }
  });
}

/** Wraps a loader so that only the newest call may draw. Older answers are dropped. */
export function latest(load, draw, onError) {
  let current = 0;
  return async () => {
    current += 1;
    const mine = current;
    try {
      const data = await load();
      if (mine === current) draw(data);
    } catch (error) {
      if (mine === current) onError(error);
    }
  };
}

// ---------- messages ----------

export function toast(message, tone = '') {
  let list = document.querySelector('.toasts');
  if (!list) {
    list = document.createElement('div');
    list.className = 'toasts';
    list.setAttribute('role', 'status');
    list.popover = 'manual';
    document.body.append(list);
  }
  const item = document.createElement('div');
  item.className = `toast ${tone}`;
  item.textContent = message;
  list.append(item);
  // Re-opening the popover keeps messages above any open dialog.
  if (list.matches(':popover-open')) list.hidePopover();
  list.showPopover();
  setTimeout(() => {
    item.remove();
    if (!list.children.length) list.hidePopover();
  }, tone === 'bad' ? 7000 : 3500);
}

// ---------- dialogs ----------

let dialogCount = 0;

/** Opens a dialog and returns it. It removes itself from the page when closed. */
export function openDialog({ title, body, footer, narrow = false }) {
  const dialog = document.createElement('dialog');
  dialogCount += 1;
  const id = `dialog-title-${dialogCount}`;
  dialog.className = narrow ? 'narrow' : '';
  dialog.setAttribute('aria-labelledby', id);
  setHtml(dialog, html`
    <div class="dialog-head"><h2 id="${id}">${title}</h2><button type="button" class="dialog-close" data-close aria-label="Close">×</button></div>
    ${body}
    ${footer && html`<div class="dialog-foot">${footer}</div>`}`);
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export function confirmDialog({ title, message, confirmLabel, danger = true }) {
  return new Promise((resolve) => {
    let answer = false;
    const dialog = openDialog({
      title,
      narrow: true,
      body: html`<div class="dialog-body"><p>${message}</p></div>`,
      footer: html`<button type="button" class="btn" data-close autofocus>Cancel</button>
        <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-confirm>${confirmLabel}</button>`,
    });
    dialog.querySelector('[data-confirm]').addEventListener('click', () => {
      answer = true;
      dialog.close();
    });
    dialog.addEventListener('close', () => resolve(answer));
  });
}

// ---------- forms ----------

function fieldMarkup(field, value) {
  if (field.section) return html`<h3>${field.section}</h3>`;
  const id = `f-${dialogCount}-${field.name}`;
  const attributes = html`id="${id}" name="${field.name}" aria-describedby="${id}-hint ${id}-error" ${field.required ? 'required' : ''} ${field.disabled ? 'disabled' : ''}`;
  let control;
  if (field.type === 'select') {
    control = html`<select ${attributes}>${field.placeholder && html`<option value="">${field.placeholder}</option>`}${options(field.options, value ?? '')}</select>`;
  } else if (field.type === 'textarea') {
    control = html`<textarea ${attributes}>${value ?? ''}</textarea>`;
  } else {
    const numeric = field.type === 'number';
    control = html`<input ${attributes} type="${field.type || 'text'}" value="${value ?? ''}"
      ${numeric ? html`inputmode="decimal" step="${field.step ?? 'any'}" min="${field.min ?? 0}"` : ''}
      ${field.max !== undefined ? html`max="${field.max}"` : ''}
      ${field.list ? html`list="${id}-list"` : ''} ${field.example ? html`placeholder="${field.example}"` : ''} autocomplete="off" />
      ${field.list && html`<datalist id="${id}-list">${field.list.map((item) => html`<option value="${item}"></option>`)}</datalist>`}`;
  }
  return html`
    <div class="field ${field.wide ? 'wide' : ''}">
      <label for="${id}">${field.label}${!field.required && !field.disabled && html` <i>(optional)</i>`}</label>
      ${control}
      <span class="hint" id="${id}-hint" ${field.hint ? '' : 'hidden'}>${field.hint}</span>
      <span class="error" id="${id}-error" hidden></span>
    </div>`;
}

function showFieldErrors(form, fields, message) {
  for (const input of form.querySelectorAll('[aria-invalid]')) input.removeAttribute('aria-invalid');
  for (const box of form.querySelectorAll('.field .error')) box.hidden = true;
  let first = null;
  for (const [name, text] of Object.entries(fields)) {
    const input = form.elements[name];
    if (!input) continue;
    input.setAttribute('aria-invalid', 'true');
    const box = form.querySelector(`#${input.id}-error`);
    box.textContent = text;
    box.hidden = false;
    first ??= input;
  }
  const summary = form.querySelector('.form-error');
  summary.textContent = first ? '' : message;
  summary.hidden = !summary.textContent;
  if (first) first.focus();
}

/**
 * Opens a form dialog. `onSubmit(values)` saves; if it throws, the server's
 * messages appear next to the matching fields and the dialog stays open.
 */
export function formDialog({ title, intro, fields, values = {}, submitLabel = 'Save', onSubmit, onReady }) {
  const dialog = openDialog({
    title,
    body: html`
      <form novalidate>
        <div class="dialog-body">
          ${intro && html`<p class="muted">${intro}</p>`}
          <p class="form-error" role="alert" hidden></p>
          <div class="fields">${fields.map((field) => fieldMarkup(field, values[field.name] ?? field.value))}</div>
        </div>
        <div class="dialog-foot">
          <button type="button" class="btn" data-close>Cancel</button>
          <button type="submit" class="btn primary">${submitLabel}</button>
        </div>
      </form>`,
  });
  const form = dialog.querySelector('form');
  const submit = form.querySelector('[type=submit]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const entered = Object.fromEntries(new FormData(form));
    const missing = {};
    for (const field of fields.filter((item) => item.name && !item.disabled)) {
      if (form.elements[field.name].validity.badInput) missing[field.name] = `${field.label} is not valid`;
      else if (field.required && !entered[field.name].trim()) missing[field.name] = `${field.label} is required`;
    }
    if (Object.keys(missing).length) {
      showFieldErrors(form, missing, '');
      return;
    }
    showFieldErrors(form, {}, '');
    submit.disabled = true;
    submit.textContent = 'Saving…';
    try {
      await onSubmit(entered);
      dialog.close();
    } catch (error) {
      showFieldErrors(form, error.fields ?? {}, error.message);
    } finally {
      submit.disabled = false;
      submit.textContent = submitLabel;
    }
  });
  onReady?.(form);
  form.querySelector('input:not(:disabled), select:not(:disabled), textarea')?.focus();
  return dialog;
}

/** Changes the helper text under a form field. */
export function setHint(form, name, text) {
  const hint = form.querySelector(`#${form.elements[name].id}-hint`);
  hint.textContent = text;
  hint.hidden = !text;
}
