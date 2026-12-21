import { api } from '../lib/api.js';
import { drawChart, horizontalBars } from '../lib/charts.js';
import { date, inputDate, money, number, percent, todayInput } from '../lib/format.js';
import { html, setHtml } from '../lib/html.js';
import {
  badge, bindActions, bindFilters, bindPager, bindSegments, bindSort, confirmDialog, dataTable, emptyState,
  formDialog, itemCell, latest, options, pager, RANGES, segments, setHint, stats, toast,
} from '../lib/ui.js';

const REASONS = [
  'Defective / Not working', 'Damaged in transit', 'Wrong item sent', 'Not as described',
  'Size / Fit issue', 'Changed mind', 'Late delivery', 'Other',
];
const CONDITIONS = ['Needs Check', 'Sellable', 'Unsellable'];
const state = { range: '90d', sku: '', orderId: '', reason: '', condition: '', sort: 'date', dir: 'desc', page: 1 };

const columns = [
  { label: 'Date', sort: 'date', cell: (row) => html`<span class="nowrap">${date(row.returnDate)}</span>` },
  { label: 'Order ID', cell: (row) => html`<a class="nowrap" href="#/orders?search=${encodeURIComponent(row.orderId)}">${row.orderId}</a>` },
  { label: 'Product', sort: 'sku', cell: (row) => itemCell(row.sku, row.title) },
  { label: 'Qty', sort: 'qty', num: true, cell: (row) => number(row.qty) },
  { label: 'Refund', sort: 'refund', num: true, cell: (row) => money(row.refundAmount) },
  { label: 'Return fee', num: true, cell: (row) => money(row.returnFee) },
  { label: 'Reason', cell: (row) => row.reason },
  { label: 'Condition', cell: (row) => badge(row.condition) },
  {
    label: '',
    cell: (row) => html`<div class="row-actions">
      ${row.condition === 'Needs Check' && html`
        <button type="button" class="btn small" data-action="check" data-id="${row._id}" data-next="Sellable">Sellable</button>
        <button type="button" class="btn small" data-action="check" data-id="${row._id}" data-next="Unsellable">Unsellable</button>`}
      <button type="button" class="btn small" data-action="edit" data-id="${row._id}" aria-label="Edit return for ${row.orderId}">Edit</button>
      <button type="button" class="btn small" data-action="remove" data-id="${row._id}" aria-label="Delete return for ${row.orderId}">Delete</button>
    </div>`,
  },
];

const rateColumns = [
  { label: 'Product', cell: (row) => itemCell(row.sku, row.title) },
  { label: 'Sold', num: true, cell: (row) => number(row.sold) },
  { label: 'Returned', num: true, cell: (row) => number(row.returned) },
  { label: 'Rate', num: true, cell: (row) => html`<strong>${percent(row.rate)}</strong>` },
  { label: 'Level', cell: (row) => badge(row.level) },
];

const moneyFields = [
  { name: 'refundAmount', label: 'Refund amount (₹)', type: 'number', required: true },
  { name: 'returnFee', label: 'Return fee (₹)', type: 'number', hint: 'Shipping or processing charged to you.' },
  { name: 'reason', label: 'Reason', type: 'select', required: true, options: REASONS, placeholder: 'Choose a reason' },
];
const conditionField = {
  name: 'condition', label: 'Item condition', type: 'select', required: true, options: CONDITIONS, hint: 'Sellable items go back into stock.',
};
const noteField = { name: 'note', label: 'Note', wide: true };

export default {
  title: 'Returns',
  icon: 'M9 7 4 12l5 5M4 12h11a4.500 4.500 0 0 1 0 9h-2',

  async render(view, params) {
    if (params.sku) Object.assign(state, { range: '90d', sku: params.sku, orderId: '', reason: '', condition: '', page: 1 });
    setHtml(view, html`
      <header class="page-head">
        <div><h1>Returns</h1><p>What comes back, why, and what it costs you.</p></div>
        <div class="actions">
          ${segments('range', RANGES, state.range, 'Date range')}
          <button type="button" class="btn primary" data-action="add">Add return</button>
        </div>
      </header>
      <div id="totals"></div>
      <div class="grid-2">
        <section class="panel">
          <div class="panel-head"><h2>Reasons for returns</h2><p>Units returned</p></div>
          <div id="reasons"></div>
        </section>
        <section class="panel flush">
          <div class="panel-head"><h2>Return rate by product</h2><p>Watch above 5%, High above 10%</p></div>
          <div id="rates" style="max-height:380px;overflow-y:auto"></div>
        </section>
      </div>
      <section class="panel flush">
        <div class="panel-head"><form class="filters" style="flex:1">
          <label class="grow">Product<input type="search" name="sku" value="${state.sku}" placeholder="SKU or title" /></label>
          <label>Order ID<input type="search" name="orderId" value="${state.orderId}" /></label>
          <label>Reason<select name="reason">${options(REASONS, state.reason, 'All')}</select></label>
          <label>Condition<select name="condition">${options(CONDITIONS, state.condition, 'All')}</select></label>
        </form></div>
        <div id="list"></div>
      </section>`);
    const list = view.querySelector('#list');
    let rows = [];

    const loadAnalytics = latest(
      () => api.get('/returns/analytics', { range: state.range }),
      ({ summary, reasons, products }) => {
        setHtml(view.querySelector('#totals'), stats([
          { label: 'Return rate', value: percent(summary.rate), note: `${number(summary.units)} units returned` },
          { label: 'Refunds', value: money(summary.refunds), note: 'Paid back to customers' },
          { label: 'Return fees', value: money(summary.fees), note: 'Shipping and processing' },
          { label: 'Unsellable stock', value: money(summary.unsellableLoss), note: `${number(summary.unsellableUnits)} units lost` },
          { label: 'Waiting for a check', value: number(summary.heldUnits), note: `${money(summary.heldValue)} held out of stock` },
          { label: 'Total impact', value: money(summary.totalLoss), note: 'Refunds, fees and lost stock' },
        ]));
        const chart = view.querySelector('#reasons');
        if (reasons.length) {
          drawChart(chart, {
            label: 'Units returned by reason',
            height: Math.max(reasons.length * 38 + 40, 160),
            config: horizontalBars({ name: 'Units', labels: reasons.map((row) => row.reason), values: reasons.map((row) => row.units), format: number }),
            table: {
              head: ['Reason', 'Units', 'Share'],
              rows: reasons.map((row) => [row.reason, number(row.units), percent((row.units / summary.units) * 100)]),
            },
          });
        } else {
          setHtml(chart, emptyState('No returns in this period', 'Choose a longer range to see more.'));
        }
        setHtml(view.querySelector('#rates'), products.length
          ? dataTable({ columns: rateColumns, rows: products, caption: 'Return rate by product' })
          : emptyState('No sales in this period', 'Choose a longer range.'));
      },
      (error) => toast(error.message, 'bad')
    );

    const loadList = latest(
      () => api.get('/returns', state),
      (data) => {
        rows = data.items;
        setHtml(list, data.total
          ? html`${dataTable({ columns, rows, sort: state.sort, dir: state.dir, caption: 'Returns' })}${pager(data, 'returns')}`
          : emptyState('No returns found', 'Change the filters, or record a return.'));
      },
      (error) => setHtml(list, emptyState('Could not load returns', error.message))
    );
    const loadAll = () => Promise.all([loadAnalytics(), loadList()]);

    const openNew = () =>
      formDialog({
        title: 'Add return',
        fields: [
          { name: 'orderId', label: 'Order ID', required: true, wide: true, hint: 'The order must be shipped or delivered.' },
          { name: 'qty', label: 'Quantity', type: 'number', step: 1, min: 1, required: true, value: 1 },
          { name: 'returnDate', label: 'Return date', type: 'date', required: true, value: todayInput() },
          ...moneyFields,
          conditionField,
          noteField,
        ],
        submitLabel: 'Add return',
        onReady(form) {
          const { orderId, qty, refundAmount } = form.elements;
          let order = null;
          const fillRefund = () => {
            if (order) refundAmount.value = Math.round(order.unitPrice * (Number(qty.value) || 0) * 100) / 100;
          };
          const describe = ({ sku, qty: units, unitPrice, status, returnedQty }) =>
            `${sku}, ${units} unit(s) at ${money(unitPrice)}, ${status}${returnedQty ? `, ${returnedQty} already returned` : ''}`;
          // Look the order up as soon as its ID is entered, and suggest the refund.
          orderId.addEventListener('change', async () => {
            const wanted = orderId.value.trim().toUpperCase();
            order = null;
            if (!wanted) return;
            try {
              const { items } = await api.get('/orders', { search: wanted, limit: 200 });
              order = items.find((item) => item.orderId === wanted) ?? null;
              setHint(form, 'orderId', order ? describe(order) : 'No order with this ID');
              fillRefund();
            } catch (error) {
              setHint(form, 'orderId', error.message);
            }
          });
          qty.addEventListener('input', fillRefund);
        },
        async onSubmit(values) {
          const saved = await api.post('/returns', values);
          toast(saved.condition === 'Sellable' ? `Return added, ${saved.qty} back in stock` : 'Return added');
          loadAll();
        },
      });

    function openEdit({ id }) {
      const item = rows.find((row) => row._id === id);
      const decided = item.condition !== 'Needs Check';
      formDialog({
        title: `Edit return for ${item.orderId}`,
        intro: `${item.qty} unit(s) of ${item.sku}`,
        fields: [
          ...moneyFields,
          { name: 'returnDate', label: 'Return date', type: 'date', required: true },
          {
            ...conditionField,
            wide: true,
            disabled: decided,
            hint: decided ? 'Already checked. To correct it, delete this return and add it again.' : conditionField.hint,
          },
          noteField,
        ],
        values: { ...item, returnDate: inputDate(item.returnDate) },
        submitLabel: 'Save changes',
        async onSubmit(values) {
          // A disabled select is not part of the form data, so send the saved value.
          await api.put(`/returns/${id}`, { condition: item.condition, ...values });
          toast('Return saved');
          loadAll();
        },
      });
    }

    bindFilters(view.querySelector('form'), state, loadList);
    bindSort(list, state, loadList, ['sku']);
    bindPager(list, state, loadList);
    bindSegments(view, (name, value) => {
      Object.assign(state, { [name]: value, page: 1 });
      loadAll();
    });
    bindActions(view, {
      add: openNew,
      edit: openEdit,
      async check({ id, next }) {
        const saved = await api.patch(`/returns/${id}/condition`, { condition: next });
        toast(`${saved.qty} unit(s) of ${saved.sku} ${next === 'Sellable' ? 'back in stock' : 'counted as a loss'}`);
        loadAll();
      },
      async remove({ id }) {
        const item = rows.find((row) => row._id === id);
        const stock = item.condition === 'Sellable' ? `${item.qty} unit(s) will be taken out of stock again.` : 'Stock does not change.';
        const sure = await confirmDialog({
          title: `Delete the return for ${item.orderId}?`,
          message: `Use this only for entries made by mistake. ${stock}`,
          confirmLabel: 'Delete return',
        });
        if (!sure) return;
        await api.delete(`/returns/${id}`);
        toast('Return deleted');
        loadAll();
      },
    });
    await loadAll();
  },
};
