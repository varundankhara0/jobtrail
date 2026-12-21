import { api } from '../lib/api.js';
import { date, dateTime, money, number, todayInput } from '../lib/format.js';
import { html, setHtml } from '../lib/html.js';
import { productChoices } from '../lib/products.js';
import {
  badge, bindActions, bindFilters, bindPager, bindSegments, bindSort, confirmDialog, dataTable, emptyState,
  formDialog, itemCell, latest, options, pager, setHint, sortLocal, stats, tabs, toast,
} from '../lib/ui.js';

const STATUSES = ['Out of Stock', 'Low Stock', 'Reorder Soon', 'In Stock', 'Overstock'];
const TYPES = ['Order', 'Return', 'Restock', 'Damaged', 'Manual Adjustment'];
const state = {
  tab: 'stock',
  stock: { search: '', status: '', sort: 'daysLeft', dir: 'asc' },
  log: { search: '', type: '', page: 1 },
};

const reorderBy = (row) => {
  if (!row.reorderBy) return '–';
  const isDue = row.reorderBy.slice(0, 10) <= todayInput();
  return isDue ? html`<strong class="neg nowrap">Order now</strong>` : html`<span class="nowrap">${date(row.reorderBy)}</span>`;
};

const stockColumns = [
  { label: 'Product', sort: 'sku', cell: (row) => itemCell(row.sku, row.title) },
  {
    label: 'Stock',
    sort: 'stockQty',
    cell: (row) => html`<div class="stepper">
      <button type="button" class="btn square" data-action="adjust" data-id="${row.productId}" data-sign="-1" aria-label="Remove stock from ${row.sku}">−</button>
      <b>${number(row.stockQty)}</b>
      <button type="button" class="btn square" data-action="adjust" data-id="${row.productId}" data-sign="1" aria-label="Add stock to ${row.sku}">+</button>
    </div>`,
  },
  { label: 'Status', cell: (row) => badge(row.status) },
  { label: 'Reorder level', num: true, cell: (row) => number(row.reorderLevel) },
  { label: 'Sold / day', sort: 'avgDailySales', num: true, cell: (row) => number(row.avgDailySales) },
  { label: 'Days left', sort: 'daysLeft', num: true, cell: (row) => number(row.daysLeft) },
  { label: 'Reorder by', cell: reorderBy },
  {
    label: 'Suggested',
    sort: 'suggestedQty',
    num: true,
    cell: (row) => html`${row.suggestedQty ? number(row.suggestedQty) : '–'}${row.incoming > 0 && html`<div class="muted small">${number(row.incoming)} on the way</div>`}`,
  },
  { label: 'Stock value', sort: 'stockValue', num: true, cell: (row) => money(row.stockValue) },
  {
    label: '',
    cell: (row) => html`<div class="row-actions"><button type="button" class="btn small" data-action="order" data-id="${row.productId}" aria-label="Create a purchase order for ${row.sku}">Restock</button></div>`,
  },
];

const logColumns = [
  { label: 'When', cell: (row) => html`<span class="nowrap">${dateTime(row.date)}</span>` },
  { label: 'SKU', cell: (row) => html`<strong class="nowrap">${row.sku}</strong>` },
  { label: 'Type', cell: (row) => row.type },
  {
    label: 'Change',
    num: true,
    cell: (row) => html`<strong class="${row.qtyChange < 0 ? 'neg' : 'pos'}">${row.qtyChange > 0 ? '+' : '−'}${number(Math.abs(row.qtyChange))}</strong>`,
  },
  { label: 'Stock after', num: true, cell: (row) => number(row.balanceAfter) },
  { label: 'Reference', cell: (row) => html`<span class="nowrap">${row.reference || '–'}</span>` },
  { label: 'Note', cell: (row) => row.note || '–' },
];

const poColumns = [
  { label: 'PO number', cell: (row) => html`<strong class="nowrap">${row.poNumber}</strong>` },
  { label: 'Product', cell: (row) => itemCell(row.sku, row.title) },
  { label: 'Supplier', cell: (row) => row.supplierName || '–' },
  { label: 'Qty', num: true, cell: (row) => number(row.qty) },
  { label: 'Total cost', num: true, cell: (row) => money(row.qty * row.unitCost) },
  { label: 'Ordered', cell: (row) => html`<span class="nowrap">${date(row.orderDate)}</span>` },
  { label: 'Expected', cell: (row) => html`<span class="nowrap">${row.receivedDate ? `Received ${date(row.receivedDate)}` : date(row.expectedDate)}</span>` },
  { label: 'Status', cell: (row) => badge(row.status) },
  {
    label: '',
    cell: (row) => row.status !== 'Received' && html`<div class="row-actions">
      ${row.status === 'Ordered' && html`<button type="button" class="btn small" data-action="transit" data-id="${row._id}">In transit</button>`}
      <button type="button" class="btn small primary" data-action="receive" data-id="${row._id}">Received</button>
      <button type="button" class="btn small" data-action="removePo" data-id="${row._id}" aria-label="Delete ${row.poNumber}">Delete</button>
    </div>`,
  },
];

export default {
  title: 'Inventory',
  icon: 'M3 9l9-5 9 5v11H3zM8 20v-7h8v7M8 16.5h8',

  async render(view, params) {
    if (params.search) {
      state.tab = 'stock';
      Object.assign(state.stock, { search: params.search, status: '' });
    }
    setHtml(view, html`
      <header class="page-head">
        <div><h1>Inventory</h1><p>What you have, how long it will last, and when to reorder.</p></div>
        <button type="button" class="btn primary" data-action="order">New purchase order</button>
      </header>
      ${tabs([['stock', 'Stock levels'], ['log', 'Movement history'], ['orders', 'Purchase orders']], state.tab)}
      <div id="content" class="page"></div>`);
    let content = view.querySelector('#content');
    let stockRows = [];
    let purchaseOrders = [];
    let load = () => {};

    // A fresh element per tab, so a slow answer for the old tab cannot draw here.
    const resetContent = () => {
      const next = content.cloneNode(false);
      content.replaceWith(next);
      content = next;
    };

    function showStock() {
      const filters = state.stock;
      setHtml(content, html`<div id="totals"></div>
        <section class="panel flush">
          <div class="panel-head"><form class="filters" style="flex:1">
            <label class="grow">Search<input type="search" name="search" value="${filters.search}" placeholder="SKU or title" /></label>
            <label>Status<select name="status">${options(STATUSES, filters.status, 'All')}</select></label>
          </form></div>
          <div id="list"></div>
        </section>
        <p class="muted small">Days left uses average daily sales over the last 30 days. The suggested quantity covers the supplier's lead time plus 30 days of sales and your reorder level, minus stock on hand and on the way.</p>`);
      const list = content.querySelector('#list');
      const totals = content.querySelector('#totals');
      const draw = () => {
        const table = { columns: stockColumns, rows: sortLocal(stockRows, filters), sort: filters.sort, dir: filters.dir, caption: 'Stock levels' };
        setHtml(list, stockRows.length ? dataTable(table) : emptyState('Nothing to show', 'Change the filters, or add an active product.'));
      };
      load = latest(
        () => api.get('/inventory', { search: filters.search, status: filters.status }),
        ({ items, summary }) => {
          stockRows = items;
          const { counts } = summary;
          setHtml(totals, stats([
            { label: 'Stock value', value: money(summary.value), note: 'Units × COGS' },
            { label: 'Units in stock', value: number(summary.units), note: `${number(summary.products)} active products` },
            { label: 'Out of stock', value: number(counts['Out of Stock'] ?? 0), tone: counts['Out of Stock'] ? 'neg' : '', note: 'Cannot be sold now' },
            { label: 'Low or reorder soon', value: number((counts['Low Stock'] ?? 0) + (counts['Reorder Soon'] ?? 0)), note: 'Plan a purchase order' },
          ]));
          draw();
        },
        (error) => setHtml(list, emptyState('Could not load stock', error.message))
      );
      bindFilters(content.querySelector('form'), filters, () => load());
      bindSort(list, filters, draw, ['sku']);
    }

    function showLog() {
      const filters = state.log;
      setHtml(content, html`<section class="panel flush">
        <div class="panel-head"><form class="filters" style="flex:1">
          <label class="grow">Search<input type="search" name="search" value="${filters.search}" placeholder="SKU, order ID, PO number or note" /></label>
          <label>Type<select name="type">${options(TYPES, filters.type, 'All')}</select></label>
        </form></div>
        <div id="list"></div></section>`);
      const list = content.querySelector('#list');
      load = latest(
        () => api.get('/inventory/movements', filters),
        (data) => setHtml(list, data.total
          ? html`${dataTable({ columns: logColumns, rows: data.items, caption: 'Stock movements' })}${pager(data, 'movements')}`
          : emptyState('No stock movements', 'Orders, returns and adjustments are listed here.')),
        (error) => setHtml(list, emptyState('Could not load the history', error.message))
      );
      bindFilters(content.querySelector('form'), filters, () => load());
      bindPager(list, filters, () => load());
    }

    function showOrders() {
      setHtml(content, html`<section class="panel flush"><div id="list"></div></section>`);
      const list = content.querySelector('#list');
      load = latest(
        () => api.get('/purchase-orders'),
        ({ items }) => {
          purchaseOrders = items;
          setHtml(list, items.length
            ? dataTable({ columns: poColumns, rows: items, caption: 'Purchase orders' })
            : emptyState('No purchase orders', 'Create one when you order stock from a supplier.', { name: 'order', label: 'New purchase order' }));
        },
        (error) => setHtml(list, emptyState('Could not load purchase orders', error.message))
      );
    }

    const show = () => {
      resetContent();
      ({ stock: showStock, log: showLog, orders: showOrders })[state.tab]();
      return load();
    };

    async function openPurchaseOrder({ id = '' }) {
      const { byId, choices } = await productChoices();
      const suggestion = stockRows.find((row) => row.productId === id);
      const product = byId.get(id);
      formDialog({
        title: 'New purchase order',
        intro: 'Stock is added only when you mark the order as Received.',
        fields: [
          { name: 'productId', label: 'Product', type: 'select', required: true, wide: true, options: choices, placeholder: 'Choose a product' },
          { name: 'qty', label: 'Quantity', type: 'number', step: 1, min: 1, required: true },
          { name: 'unitCost', label: 'Unit cost (₹)', type: 'number', hint: 'Uses the product COGS if left empty.' },
          { name: 'supplierName', label: 'Supplier' },
          { name: 'poNumber', label: 'PO number', hint: 'Created for you if left empty.' },
          { name: 'orderDate', label: 'Order date', type: 'date', required: true, value: todayInput() },
          { name: 'expectedDate', label: 'Expected date', type: 'date' },
          { name: 'note', label: 'Note', wide: true },
        ],
        values: { productId: id, qty: suggestion?.suggestedQty || '', unitCost: product?.cogs, supplierName: product?.supplierName },
        submitLabel: 'Create order',
        onReady(form) {
          form.elements.productId.addEventListener('change', () => {
            const chosen = byId.get(form.elements.productId.value);
            form.elements.unitCost.value = chosen?.cogs ?? '';
            form.elements.supplierName.value = chosen?.supplierName ?? '';
          });
        },
        async onSubmit(values) {
          const saved = await api.post('/purchase-orders', values);
          toast(`${saved.poNumber} created`);
          load();
        },
      });
    }

    function openAdjust({ id, sign }) {
      const row = stockRows.find((item) => item.productId === id);
      const adding = sign === '1';
      const reasons = adding ? ['Restock', 'Manual Adjustment'] : ['Damaged', 'Manual Adjustment'];
      formDialog({
        title: `${adding ? 'Add stock to' : 'Remove stock from'} ${row.sku}`,
        fields: [
          { name: 'qty', label: adding ? 'Units to add' : 'Units to remove', type: 'number', step: 1, min: 1, required: true, value: 1 },
          { name: 'type', label: 'Reason', type: 'select', required: true, options: reasons },
          { name: 'note', label: 'Note', wide: true },
        ],
        submitLabel: adding ? 'Add stock' : 'Remove stock',
        onReady(form) {
          const preview = () => {
            const units = Number(form.elements.qty.value) || 0;
            setHint(form, 'qty', `Stock goes from ${row.stockQty} to ${row.stockQty + Number(sign) * units}`);
          };
          form.elements.qty.addEventListener('input', preview);
          preview();
        },
        async onSubmit({ qty, type, note }) {
          // The direction comes from the button, so a minus sign here is a mistake.
          if (!(Number(qty) > 0)) throw Object.assign(new Error('Enter 1 or more'), { fields: { qty: 'Enter 1 or more' } });
          try {
            const saved = await api.post(`/inventory/${id}/adjust`, { type, note, qtyChange: Number(qty) * Number(sign) });
            toast(`${saved.sku} now has ${saved.stockQty} units`);
          } catch (error) {
            if (error.fields?.qtyChange) error.fields.qty = error.fields.qtyChange;
            throw error;
          }
          load();
        },
      });
    }

    const findPo = (id) => purchaseOrders.find((item) => item._id === id);
    const setPoStatus = async (id, status) => {
      const saved = await api.patch(`/purchase-orders/${id}/status`, { status });
      toast(status === 'Received' ? `${saved.qty} units of ${saved.sku} added to stock` : `${saved.poNumber} is in transit`);
      load();
    };

    bindActions(view, {
      order: openPurchaseOrder,
      adjust: openAdjust,
      transit: ({ id }) => setPoStatus(id, 'In Transit'),
      async receive({ id }) {
        const po = findPo(id);
        const sure = await confirmDialog({
          title: `Receive ${po.poNumber}?`,
          message: `This adds ${po.qty} units of ${po.sku} to your stock.`,
          confirmLabel: 'Add to stock',
          danger: false,
        });
        if (sure) await setPoStatus(id, 'Received');
      },
      async removePo({ id }) {
        const po = findPo(id);
        const sure = await confirmDialog({
          title: `Delete ${po.poNumber}?`,
          message: 'The purchase order will be removed. Stock does not change.',
          confirmLabel: 'Delete order',
        });
        if (!sure) return;
        await api.delete(`/purchase-orders/${id}`);
        toast(`${po.poNumber} deleted`);
        load();
      },
    });
    bindSegments(view, (_name, value) => {
      state.tab = value;
      show();
    });
    await show();
  },
};
