import { api } from '../lib/api.js';
import { date, inputDate, money, number, todayInput, unitMoney } from '../lib/format.js';
import { html, setHtml } from '../lib/html.js';
import { productChoices } from '../lib/products.js';
import {
  badge, bindActions, bindFilters, bindPager, bindSort, confirmDialog, dataTable, emptyState,
  formDialog, itemCell, latest, options, pager, RANGES, setHint, toast,
} from '../lib/ui.js';

const STATUSES = ['Pending', 'Shipped', 'Delivered', 'Returned', 'Cancelled'];
const state = { search: '', status: '', range: '30d', fulfillment: '', category: '', sort: 'date', dir: 'desc', page: 1 };

// The usual next step for each status, offered as a one-click button.
const NEXT = { Pending: 'Shipped', Shipped: 'Delivered' };

const columns = [
  { label: 'Order ID', sort: 'orderId', cell: (row) => html`<strong class="nowrap">${row.orderId}</strong>` },
  { label: 'Date', sort: 'date', cell: (row) => html`<span class="nowrap">${date(row.orderDate)}</span>` },
  { label: 'Product', cell: (row) => itemCell(row.sku, row.title) },
  {
    label: 'Qty',
    sort: 'qty',
    num: true,
    cell: (row) => html`${number(row.qty)}${row.returnedQty > 0 && html`<div class="muted small">${number(row.returnedQty)} returned</div>`}`,
  },
  { label: 'Unit price', num: true, cell: (row) => unitMoney(row.unitPrice) },
  { label: 'Total', sort: 'total', num: true, cell: (row) => money(row.total) },
  { label: 'Type', cell: (row) => row.fulfillmentType },
  { label: 'Status', sort: 'status', cell: (row) => badge(row.status) },
  {
    label: '',
    cell: (row) => html`<div class="row-actions">
      ${NEXT[row.status] && html`<button type="button" class="btn small" data-action="status" data-id="${row._id}" data-next="${NEXT[row.status]}">Mark ${NEXT[row.status].toLowerCase()}</button>`}
      ${row.status !== 'Cancelled' && html`<button type="button" class="btn small" data-action="edit" data-id="${row._id}" aria-label="Edit order ${row.orderId}">Edit</button>`}
      <button type="button" class="btn small" data-action="remove" data-id="${row._id}" aria-label="Delete order ${row.orderId}">Delete</button>
    </div>`,
  },
];

const statusField = {
  name: 'status', label: 'Status', type: 'select', required: true, options: STATUSES, value: 'Pending',
  hint: 'Cancelling a Pending order restores its stock. "Returned" adds a return to check.',
};
const fulfillmentField = { name: 'fulfillmentType', label: 'Fulfillment', type: 'select', required: true, options: ['FBA', 'FBM'] };
const priceField = { name: 'unitPrice', label: 'Unit price (₹)', type: 'number', required: true };

export default {
  title: 'Orders',
  icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',

  async render(view, params) {
    if (params.search) {
      Object.assign(state, { search: params.search, status: '', range: 'all', fulfillment: '', category: '', page: 1 });
    }
    setHtml(view, html`
      <header class="page-head">
        <div><h1>Orders</h1><p id="totals">Each order holds one product.</p></div>
        <button type="button" class="btn primary" data-action="add">Add order</button>
      </header>
      <section class="panel flush">
        <div class="panel-head"><form class="filters" style="flex:1">
          <label class="grow">Search<input type="search" name="search" value="${state.search}" placeholder="Order ID, SKU or title" /></label>
          <label>Period<select name="range">${options(RANGES, state.range)}</select></label>
          <label>Status<select name="status">${options(STATUSES, state.status, 'All')}</select></label>
          <label>Fulfillment<select name="fulfillment">${options(['FBA', 'FBM'], state.fulfillment, 'All')}</select></label>
          <label>Category<select name="category"></select></label>
        </form></div>
        <div id="list"></div>
      </section>`);
    const list = view.querySelector('#list');
    let rows = [];

    const load = latest(
      () => api.get('/orders', state),
      (data) => {
        rows = data.items;
        setHtml(view.querySelector('[name=category]'), options(data.categories, state.category, 'All'));
        view.querySelector('#totals').textContent =
          `${number(data.summary.units)} units worth ${money(data.summary.revenue)} in this list, without cancelled orders.`;
        setHtml(list, data.total
          ? html`${dataTable({ columns, rows, sort: state.sort, dir: state.dir, caption: 'Orders' })}${pager(data, 'orders')}`
          : emptyState('No orders found', 'Change the filters, or enter an order.', { name: 'add', label: 'Add order' }));
      },
      (error) => setHtml(list, emptyState('Could not load orders', error.message))
    );

    async function openNew() {
      const { byId, choices } = await productChoices();
      if (!choices.length) {
        toast('Add an active product first', 'bad');
        return;
      }
      formDialog({
        title: 'Add order',
        fields: [
          { name: 'orderId', label: 'Order ID', required: true, example: '402-1234567-1234567' },
          { name: 'orderDate', label: 'Order date', type: 'date', required: true, value: todayInput() },
          { name: 'productId', label: 'Product', type: 'select', required: true, wide: true, options: choices, placeholder: 'Choose a product' },
          { name: 'qty', label: 'Quantity', type: 'number', step: 1, min: 1, required: true, value: 1 },
          priceField,
          fulfillmentField,
          statusField,
        ],
        submitLabel: 'Add order',
        onReady(form) {
          form.elements.productId.addEventListener('change', () => {
            const product = byId.get(form.elements.productId.value);
            form.elements.unitPrice.value = product?.sellingPrice ?? '';
            if (product) form.elements.fulfillmentType.value = product.fulfillmentType;
            setHint(form, 'qty', product ? `${product.stockQty} in stock` : '');
          });
        },
        async onSubmit(values) {
          const saved = await api.post('/orders', values);
          toast(`Order ${saved.orderId} added`);
          load();
        },
      });
    }

    function openEdit({ id }) {
      const order = rows.find((row) => row._id === id);
      formDialog({
        title: `Edit order ${order.orderId}`,
        intro: `${order.sku}, ${order.title}`,
        fields: [
          { name: 'qty', label: 'Quantity', type: 'number', step: 1, min: 1, required: true, hint: 'Stock follows any change.' },
          priceField,
          { name: 'orderDate', label: 'Order date', type: 'date', required: true },
          fulfillmentField,
          { ...statusField, wide: true },
        ],
        values: { ...order, orderDate: inputDate(order.orderDate) },
        submitLabel: 'Save changes',
        async onSubmit(values) {
          await api.put(`/orders/${id}`, values);
          toast(`Order ${order.orderId} saved`);
          load();
        },
      });
    }

    bindFilters(view.querySelector('form'), state, load);
    bindSort(list, state, load, ['orderId', 'status']);
    bindPager(list, state, load);
    bindActions(view, {
      add: openNew,
      edit: openEdit,
      async status({ id, next }) {
        const saved = await api.patch(`/orders/${id}/status`, { status: next });
        toast(`${saved.orderId} is ${next.toLowerCase()}`);
        load();
      },
      async remove({ id }) {
        const order = rows.find((row) => row._id === id);
        const stock = order.status === 'Cancelled' ? 'Stock does not change.' : `${order.qty} unit(s) of ${order.sku} go back into stock.`;
        const sure = await confirmDialog({
          title: `Delete order ${order.orderId}?`,
          message: `Use this only for entries made by mistake. ${stock}`,
          confirmLabel: 'Delete order',
        });
        if (!sure) return;
        await api.delete(`/orders/${id}`);
        toast(`Order ${order.orderId} deleted`);
        load();
      },
    });
    await load();
  },
};
