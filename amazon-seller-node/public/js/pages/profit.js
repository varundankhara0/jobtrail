import { api } from '../lib/api.js';
import { money, number, percent, unitMoney } from '../lib/format.js';
import { html, setHtml } from '../lib/html.js';
import { productChoices } from '../lib/products.js';
import {
  badge, bindSegments, bindSort, dataTable, emptyState, itemCell, latest, options, RANGES, segments, signed, sortLocal, stats, tabs,
} from '../lib/ui.js';

const state = { tab: 'summary', range: '30d', gst: 'include', search: '', sort: 'netProfit', dir: 'desc', productId: '' };

// ---------- profit and loss ----------

function statement(summary, gst) {
  const share = (value) => (summary.netRevenue ? percent((value / summary.netRevenue) * 100) : '–');
  const line = (label, value, className = '') => html`
    <tr class="${className}"><td>${label}</td><td class="num">${money(value)}</td><td class="num">${share(value)}</td></tr>`;
  const cost = (label, value) => line(label, value ? -value : 0);
  const detail = (label, value) => value > 0 && html`<tr class="sub"><td>${label}</td><td class="num">${money(value)}</td><td></td></tr>`;
  return html`
    <table class="statement">
      <thead><tr><th scope="col">Item</th><th scope="col" class="num">Amount</th><th scope="col" class="num">% of revenue</th></tr></thead>
      <tbody>
        ${line('Gross revenue', summary.grossRevenue)}
        ${gst === 'exclude' && html`${cost('GST collected', summary.gstAmount)}${line('Revenue without GST', summary.netRevenue, 'total')}`}
        ${cost('Product cost (COGS)', summary.cogs)}
        ${detail('Already reduced by sellable returns', summary.cogsRecovered)}
        ${detail('Includes unsellable returns', summary.cogsLostToReturns)}
        ${detail('Includes returns waiting for a check', summary.cogsHeld)}
        ${cost('Referral fees', summary.referralFees)}
        ${cost('FBA and shipping fees', summary.shippingFees)}
        ${cost('Packaging and closing fees', summary.otherFees)}
        ${cost('Ad spend', summary.adSpend)}
        ${cost('Refunds', summary.refunds)}
        ${cost('Return fees', summary.returnFees)}
        ${line('Net profit', summary.netProfit, 'total')}
      </tbody>
    </table>`;
}

function drawSummary(content, { summary, items, gst }) {
  const flagged = items.filter((row) => ['Loss', 'Low margin'].includes(row.flag)).sort((a, b) => a.netProfit - b.netProfit);
  setHtml(content, html`
    ${stats([
      { label: 'Net profit', value: money(summary.netProfit), note: 'After every cost', tone: summary.netProfit < 0 ? 'neg' : '' },
      { label: 'Margin', value: percent(summary.marginPercent), note: 'Profit ÷ revenue' },
      { label: 'ROI', value: percent(summary.roiPercent), note: 'Profit ÷ product cost' },
      { label: gst === 'exclude' ? 'Revenue without GST' : 'Gross revenue', value: money(summary.netRevenue), note: `${number(summary.unitsSold)} units sold` },
    ])}
    <div class="grid-main">
      <section class="panel flush">
        <div class="panel-head"><h2>Profit and loss statement</h2></div>
        <div class="table-wrap">${statement(summary, gst)}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>Losing money or low margin</h2></div>
        ${flagged.length
          ? html`<ul class="feed" style="max-height:none">${flagged.map((row) => html`
              <li><a href="#/profit?tab=products&search=${encodeURIComponent(row.sku)}">
                <strong>${row.sku}</strong>${badge(row.flag)}
                <span class="detail">${money(row.netProfit)} profit, ${percent(row.marginPercent)} margin. Breaks even at ${unitMoney(row.breakEvenPrice)} before ads and returns.</span>
              </a></li>`)}</ul>`
          : emptyState('No problem products', 'Every product with sales earns a margin of 15% or more.')}
      </section>
    </div>`);
}

// ---------- by product ----------

const columns = [
  { label: 'Product', sort: 'sku', cell: (row) => itemCell(row.sku, row.title) },
  { label: 'Check', cell: (row) => badge(row.flag) },
  { label: 'Units', sort: 'unitsSold', num: true, cell: (row) => number(row.unitsSold) },
  { label: 'Revenue', sort: 'netRevenue', num: true, cell: (row) => money(row.netRevenue) },
  { label: 'COGS', sort: 'cogs', num: true, cell: (row) => money(row.cogs) },
  { label: 'Fees', sort: 'totalFees', num: true, cell: (row) => money(row.totalFees) },
  { label: 'Ads', sort: 'adSpend', num: true, cell: (row) => money(row.adSpend) },
  { label: 'Returns', sort: 'refunds', num: true, cell: (row) => money(row.refunds + row.returnFees) },
  { label: 'Net profit', sort: 'netProfit', num: true, cell: (row) => html`<strong>${signed(row.netProfit, money(row.netProfit))}</strong>` },
  { label: 'Per unit', sort: 'profitPerUnit', num: true, cell: (row) => signed(row.profitPerUnit, unitMoney(row.profitPerUnit)) },
  { label: 'Margin', sort: 'marginPercent', num: true, cell: (row) => signed(row.marginPercent, percent(row.marginPercent)) },
  { label: 'Break-even price', sort: 'breakEvenPrice', num: true, cell: (row) => unitMoney(row.breakEvenPrice) },
  { label: 'Max ACOS', sort: 'breakEvenAcos', num: true, cell: (row) => percent(row.breakEvenAcos) },
  { label: 'ROI', sort: 'roiPercent', num: true, cell: (row) => signed(row.roiPercent, percent(row.roiPercent)) },
];

function drawProducts(content, { items }) {
  setHtml(content, html`
    <section class="panel flush">
      <div class="panel-head"><form class="filters" style="flex:1">
        <label class="grow" style="max-width:420px">Search<input type="search" name="search" value="${state.search}" placeholder="SKU or title" /></label>
      </form></div>
      <div id="list"></div>
    </section>
    <p class="muted small">Break-even price is the lowest price that covers the product cost and all fees. Max ACOS is the highest ACOS an ad can have before the sale loses money. Both use the product's current price and fees.</p>`);
  const list = content.querySelector('#list');
  const form = content.querySelector('form');
  const draw = () => {
    const needle = state.search.trim().toLowerCase();
    const rows = items.filter((row) => `${row.sku} ${row.title}`.toLowerCase().includes(needle));
    setHtml(list, rows.length
      ? dataTable({ columns, rows: sortLocal(rows, state), sort: state.sort, dir: state.dir, caption: 'Profit by product' })
      : emptyState('No matching products', 'Change the search.'));
  };
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('input', () => {
    state.search = form.elements.search.value;
    draw();
  });
  bindSort(list, state, draw, ['sku']);
  draw();
}

// ---------- what-if simulator ----------

const SIM_FIELDS = [
  ['sellingPrice', 'Selling price (₹)'], ['cogs', 'COGS (₹)'],
  ['referralFee', 'Referral fee (₹)'], ['shippingFee', 'FBA / shipping fee (₹)'],
  ['packagingFee', 'Packaging fee (₹)'], ['closingFee', 'Closing fee (₹)'],
  ['gstPercent', 'GST %'], ['adSpendPerUnit', 'Ad spend per unit (₹)'],
  ['returnRate', 'Return rate %'], ['units', 'Units per month'],
];
const SIM_EXTRAS = { adSpendPerUnit: 0, returnRate: 0, units: 100 };

function simulatorResult({ current, scenario, units }) {
  const row = (label, key, format, className = '') => html`
    <tr class="${className}"><td>${label}</td><td class="num">${format(current[key])}</td><td class="num">${signed(scenario[key], format(scenario[key]))}</td></tr>`;
  const difference = scenario.monthlyProfit - current.monthlyProfit;
  const isSame = Math.abs(difference) < 1;
  const verdict = isSame ? 'Same monthly profit as today' : `${money(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} profit a month`;
  return html`
    <p role="status" style="font-size:20px;font-weight:650;margin-bottom:12px" class="${isSame ? '' : difference > 0 ? 'pos' : 'neg'}">${verdict}</p>
    <div class="table-wrap">
      <table class="compare">
        <thead><tr><th scope="col"><span class="sr-only">Figure</span></th><th scope="col" class="num">Saved product</th><th scope="col" class="num">What if</th></tr></thead>
        <tbody>
          ${row('Revenue per unit', 'netRevenue', unitMoney)}
          ${row('Cost and fees per unit', 'totalCost', unitMoney)}
          ${row('Ads per unit', 'adSpendPerUnit', unitMoney)}
          ${row('Returns per unit', 'returnCostPerUnit', unitMoney)}
          ${row('Profit per unit', 'profitPerUnit', unitMoney, 'total')}
          ${row('Margin', 'netMarginPercent', percent)}
          ${row('Break-even price', 'breakEvenPrice', unitMoney)}
          ${row('Break-even (max) ACOS', 'breakEvenAcos', percent)}
          ${row(`Monthly profit, ${number(units)} units`, 'monthlyProfit', money, 'total')}
        </tbody>
      </table>
    </div>`;
}

function drawSimulator(content, { byId, choices }) {
  if (!choices.length) {
    setHtml(content, html`<div class="panel">${emptyState('No active products', 'Add a product to try different prices.')}</div>`);
    return;
  }
  if (!byId.has(state.productId)) state.productId = choices[0][0];
  setHtml(content, html`
    <div class="grid-2">
      <form class="panel">
        <div class="panel-head"><h2>Try different numbers</h2><button type="button" class="btn small" id="reset">Reset</button></div>
        <div class="fields">
          <div class="field wide"><label for="sim-product">Product</label><select id="sim-product" name="productId">${options(choices, state.productId)}</select></div>
          ${SIM_FIELDS.map(([name, label]) => html`
            <div class="field"><label for="sim-${name}">${label}</label><input id="sim-${name}" name="${name}" type="number" inputmode="decimal" min="0" step="any" /></div>`)}
        </div>
        <p class="muted small" style="margin-top:14px">Nothing is saved. To keep a new price, edit the product.</p>
      </form>
      <section class="panel"><div class="panel-head"><h2>Result</h2></div><div id="result"></div></section>
    </div>`);
  const form = content.querySelector('form');
  const result = content.querySelector('#result');
  const run = latest(
    () => api.post('/profit/simulate', { ...Object.fromEntries(new FormData(form)), gst: state.gst }),
    (data) => setHtml(result, simulatorResult(data)),
    (error) => setHtml(result, emptyState('Check the numbers', error.message))
  );
  const fill = () => {
    const product = byId.get(form.elements.productId.value);
    for (const [name] of SIM_FIELDS) form.elements[name].value = SIM_EXTRAS[name] ?? product[name];
    run();
  };
  let timer;
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('input', (event) => {
    clearTimeout(timer);
    if (event.target.name === 'productId') {
      state.productId = event.target.value;
      fill();
    } else {
      timer = setTimeout(run, 200);
    }
  });
  content.querySelector('#reset').addEventListener('click', fill);
  fill();
}

export default {
  title: 'Profit',
  icon: 'M7 4h10M7 8.500h10M7 4c5 0 7 1.700 7 4.500S12 13 7 13l7 7',

  async render(view, params) {
    if (['summary', 'products', 'simulator'].includes(params.tab)) Object.assign(state, { tab: params.tab, search: params.search ?? '' });
    setHtml(view, html`
      <header class="page-head">
        <div><h1>Profit</h1><p>What is left after every cost.</p></div>
        <div class="actions">
          ${segments('gst', [['include', 'With GST'], ['exclude', 'Without GST']], state.gst, 'GST')}
          <span id="range">${segments('range', RANGES, state.range, 'Date range')}</span>
        </div>
      </header>
      ${tabs([['summary', 'Profit & loss'], ['products', 'By product'], ['simulator', 'What-if simulator']], state.tab)}
      <div id="content" class="page"></div>`);
    const content = view.querySelector('#content');
    const draw = { summary: drawSummary, products: drawProducts, simulator: drawSimulator };

    const load = latest(
      async () => {
        const { tab, range, gst } = state;
        return { tab, data: tab === 'simulator' ? await productChoices() : await api.get('/profit', { range, gst }) };
      },
      ({ tab, data }) => draw[tab](content, data),
      (error) => setHtml(content, html`<div class="panel">${emptyState('Could not load profit', error.message)}</div>`)
    );
    const show = () => {
      view.querySelector('#range').hidden = state.tab === 'simulator'; // it has no dates
      return load();
    };
    bindSegments(view, (name, value) => {
      state[name] = value;
      show();
    });
    await show();
  },
};
