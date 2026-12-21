import { api } from '../lib/api.js';
import { money, number, percent, unitMoney } from '../lib/format.js';
import { html, setHtml } from '../lib/html.js';
import {
  badge, bindActions, bindFilters, bindSort, confirmDialog, dataTable, emptyState, formDialog, latest, openDialog, options, signed, toast,
} from '../lib/ui.js';

const state = { search: '', category: '', fulfillment: '', status: 'Active', sort: 'newest', dir: 'desc' };

const SORTS = [
  ['newest:desc', 'Newest first'], ['price:desc', 'Price, high to low'], ['price:asc', 'Price, low to high'],
  ['stock:asc', 'Stock, low to high'], ['stock:desc', 'Stock, high to low'],
  ['profit:desc', 'Profit per unit, high to low'], ['profit:asc', 'Profit per unit, low to high'],
  ['margin:desc', 'Margin, high to low'], ['margin:asc', 'Margin, low to high'], ['newest:asc', 'Oldest first'],
];

const columns = [
  { label: 'Product', cell: (row) => html`<button type="button" class="link-btn" data-action="open" data-id="${row._id}">${row.sku}</button>
    <div class="item"><span>${row.title}</span></div>` },
  { label: 'Category', cell: (row) => row.category },
  { label: 'Type', cell: (row) => row.fulfillmentType },
  { label: 'Price', sort: 'price', num: true, cell: (row) => unitMoney(row.sellingPrice) },
  { label: 'Stock', sort: 'stock', num: true, cell: (row) => number(row.stockQty) },
  { label: 'Profit / unit', sort: 'profit', num: true, cell: (row) => signed(row.profitPerUnit, unitMoney(row.profitPerUnit)) },
  { label: 'Margin', sort: 'margin', num: true, cell: (row) => signed(row.marginPercent, percent(row.marginPercent)) },
  { label: 'Status', cell: (row) => badge(row.status) },
  { label: '', cell: (row) => html`<div class="row-actions">
    <button type="button" class="btn small" data-action="edit" data-id="${row._id}" aria-label="Edit ${row.sku}">Edit</button>
    <button type="button" class="btn small" data-action="archive" data-id="${row._id}" data-next="${row.status === 'Active' ? 'Inactive' : 'Active'}">${row.status === 'Active' ? 'Archive' : 'Activate'}</button>
    <button type="button" class="btn small" data-action="remove" data-id="${row._id}" aria-label="Delete ${row.sku}">Delete</button>
  </div>` },
];

function productFields(isNew, categories) {
  return [
    { section: 'Product' },
    { name: 'sku', label: 'SKU', required: true, disabled: !isNew, hint: isNew ? 'Your own code. It cannot be changed later.' : 'Past orders use this SKU, so it stays the same.' },
    { name: 'asin', label: 'ASIN', required: true, hint: '10 letters or digits from the Amazon listing.' },
    { name: 'title', label: 'Title', required: true, wide: true },
    { name: 'category', label: 'Category', required: true, list: categories },
    { name: 'brand', label: 'Brand' },
    { name: 'variant', label: 'Variant', example: 'Black, M' },
    { name: 'supplierName', label: 'Supplier name' },
    { section: 'Price and costs, in ₹ per unit' },
    { name: 'sellingPrice', label: 'Selling price', type: 'number', required: true, hint: 'Including GST, as shown on Amazon.' },
    { name: 'cogs', label: 'COGS', type: 'number', required: true, hint: 'What one unit costs you to buy or make.' },
    { name: 'referralFee', label: 'Referral fee', type: 'number', required: true },
    { name: 'shippingFee', label: 'FBA / shipping fee', type: 'number', required: true },
    { name: 'packagingFee', label: 'Packaging fee', type: 'number' },
    { name: 'closingFee', label: 'Closing fee', type: 'number' },
    { name: 'gstPercent', label: 'GST %', type: 'number', max: 100 },
    { section: 'Stock' },
    { name: 'fulfillmentType', label: 'Fulfillment type', type: 'select', required: true, options: [['FBA', 'FBA (Amazon ships)'], ['FBM', 'FBM (you ship)']], value: 'FBA' },
    { name: 'stockQty', label: 'Stock quantity', type: 'number', step: 1, required: true, disabled: !isNew, hint: isNew ? '' : 'Change stock on the Inventory page, so it is logged.' },
    { name: 'reorderLevel', label: 'Reorder level', type: 'number', step: 1, required: true, hint: 'Warn me when stock falls to this number.' },
    { name: 'leadTimeDays', label: 'Lead time, in days', type: 'number', step: 1, hint: 'Days from ordering to delivery. 7 if left empty.' },
    { section: 'More' },
    { name: 'imageUrl', label: 'Image URL', type: 'url', wide: true },
    { name: 'listingUrl', label: 'Amazon listing URL', type: 'url', wide: true },
    { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
    { name: 'status', label: 'Status', type: 'select', required: true, options: ['Active', 'Inactive'], value: 'Active' },
  ];
}

async function openDetail(id, onSaved) {
  const { product, unit, lifetime } = await api.get(`/products/${id}`);
  const facts = [
    ['ASIN', product.asin], ['Category', product.category], ['Brand', product.brand], ['Variant', product.variant],
    ['Supplier', product.supplierName], ['Fulfillment', product.fulfillmentType], ['In stock', number(product.stockQty)],
    ['Selling price', unitMoney(product.sellingPrice)], ['Unit cost and fees', unitMoney(unit.totalCost)],
    ['Break-even price', unitMoney(unit.breakEvenPrice)], ['Break-even ACOS', percent(unit.breakEvenAcos)],
    ['GST', percent(product.gstPercent)],
  ].filter(([, value]) => value);
  const dialog = openDialog({
    title: product.sku,
    body: html`
      <div class="dialog-body">
        <div class="product-head">
          ${product.imageUrl ? html`<img class="product-photo" src="${product.imageUrl}" alt="" referrerpolicy="no-referrer" />` : html`<div class="product-photo" aria-hidden="true">${product.title[0]}</div>`}
          <div><h3 style="font-size:17px">${product.title}</h3>${badge(product.status)}
            ${product.listingUrl && html` <a href="${product.listingUrl}" target="_blank" rel="noopener noreferrer">View on Amazon</a>`}</div>
        </div>
        <dl class="panel stats" style="--cols:4">
          <div class="stat"><dt>Units sold</dt><dd>${number(lifetime.unitsSold)}</dd><p>All time</p></div>
          <div class="stat"><dt>Return rate</dt><dd>${percent(lifetime.returnRate)}</dd><p>${number(lifetime.unitsReturned)} returned</p></div>
          <div class="stat"><dt>Net profit / unit</dt><dd class="${lifetime.profitPerUnit < 0 ? 'neg' : ''}">${unitMoney(lifetime.profitPerUnit)}</dd><p>After ads and returns. ${unitMoney(unit.profit)} before</p></div>
          <div class="stat"><dt>Margin</dt><dd class="${lifetime.marginPercent < 0 ? 'neg' : ''}">${percent(lifetime.marginPercent)}</dd><p>${money(lifetime.netProfit)} in total</p></div>
        </dl>
        <dl class="facts">${facts.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>
        <div class="field"><label for="notes">Personal notes</label><textarea id="notes" maxlength="2000">${product.notes}</textarea></div>
      </div>`,
    footer: html`<button type="button" class="btn" data-close>Close</button><button type="button" class="btn primary" data-action="notes">Save notes</button>`,
  });
  bindActions(dialog, {
    async notes() {
      await api.patch(`/products/${id}/notes`, { notes: dialog.querySelector('#notes').value });
      toast('Notes saved');
      dialog.close();
      onSaved();
    },
  });
}

export default {
  title: 'Products',
  icon: 'M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10',

  async render(view, params) {
    if (params.search) Object.assign(state, { search: params.search, status: '', category: '', fulfillment: '' });
    setHtml(view, html`
      <header class="page-head">
        <div><h1>Products</h1><p>Your catalog, with the costs behind each price.</p></div>
        <button type="button" class="btn primary" data-action="add">Add product</button>
      </header>
      <section class="panel flush">
        <div class="panel-head">
          <form class="filters" style="flex:1">
            <label class="grow">Search<input type="search" name="search" value="${state.search}" placeholder="SKU, ASIN or title" /></label>
            <label>Category<select name="category"></select></label>
            <label>Fulfillment<select name="fulfillment">${options(['FBA', 'FBM'], state.fulfillment, 'All')}</select></label>
            <label>Status<select name="status">${options(['Active', 'Inactive'], state.status, 'All')}</select></label>
            <label>Sort by<select id="order">${options(SORTS, `${state.sort}:${state.dir}`)}</select></label>
          </form>
        </div>
        <div id="list"></div>
      </section>`);
    const list = view.querySelector('#list');
    let result = { items: [], categories: [] };

    const load = latest(
      () => api.get('/products', state),
      (data) => {
        result = data;
        setHtml(view.querySelector('[name=category]'), options(data.categories, state.category, 'All'));
        view.querySelector('#order').value = `${state.sort}:${state.dir}`; // follows header clicks too
        if (data.items.length) setHtml(list, dataTable({ columns, rows: data.items, sort: state.sort, dir: state.dir, caption: 'Products' }));
        else if (data.total) setHtml(list, emptyState('No matching products', 'Change the search or filters.'));
        else setHtml(list, emptyState('No products yet', 'Add your first product to start tracking stock and profit.', { name: 'add', label: 'Add product' }));
      },
      (error) => setHtml(list, emptyState('Could not load products', error.message))
    );

    const openForm = (product) =>
      formDialog({
        title: product ? `Edit ${product.sku}` : 'Add product',
        intro: product && 'New prices and fees apply to orders you enter from now on. Past orders keep their old costs.',
        fields: productFields(!product, result.categories),
        values: product ?? {},
        submitLabel: product ? 'Save changes' : 'Add product',
        async onSubmit(values) {
          const saved = product ? await api.put(`/products/${product._id}`, values) : await api.post('/products', values);
          toast(product ? `${saved.sku} saved` : `${saved.sku} added`);
          load();
        },
      });

    bindFilters(view.querySelector('form'), state, load);
    view.querySelector('#order').addEventListener('change', (event) => {
      [state.sort, state.dir] = event.target.value.split(':');
      load();
    });
    bindSort(list, state, load);
    const setStatus = async (id, status) => {
      const saved = await api.patch(`/products/${id}/status`, { status });
      toast(status === 'Active' ? `${saved.sku} is active again` : `${saved.sku} archived. Its history is kept`);
      load();
    };
    bindActions(view, {
      add: () => openForm(null),
      open: ({ id }) => openDetail(id, load),
      edit: ({ id }) => openForm(result.items.find((item) => item._id === id)),
      archive: ({ id, next }) => setStatus(id, next),
      async remove({ id }) {
        const product = result.items.find((item) => item._id === id);
        const sure = await confirmDialog({
          title: `Delete ${product.sku}?`,
          message: 'This removes the product and its stock log for good. To keep it out of the way instead, archive it.',
          confirmLabel: 'Delete product',
        });
        if (!sure) return;
        try {
          await api.delete(`/products/${id}`);
          toast(`${product.sku} deleted`);
          load();
        } catch (error) {
          if (error.status !== 409 || product.status === 'Inactive') throw error;
          const archive = await confirmDialog({
            title: `${product.sku} has history`, message: `${error.message}.`, confirmLabel: 'Archive instead', danger: false,
          });
          if (archive) await setStatus(id, 'Inactive');
        }
      },
    });
    await load();
  },
};
