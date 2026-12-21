import { api } from '../lib/api.js';
import { barStyle, color, drawChart, nameAxis } from '../lib/charts.js';
import { date, inputDate, money, number, percent, shortMoney, todayInput, unitMoney } from '../lib/format.js';
import { html, setHtml } from '../lib/html.js';
import { productChoices } from '../lib/products.js';
import {
  badge, bindActions, bindFilters, bindSegments, bindSort, confirmDialog, dataTable, emptyState,
  formDialog, itemCell, latest, options, RANGES, segments, stats, toast,
} from '../lib/ui.js';

const state = { range: '30d', search: '', status: '', highAcos: false, sort: 'date', dir: 'desc' };
const CHART_LIMIT = 8;
const BUDGET_NOTE = { ok: '', near: 'Close to the limit', over: 'Over budget' };

const times = (value) => (value === null ? '–' : `${number(value)}×`);
const acosBadge = (flag) => (flag === 'OK' ? badge('OK', 'good') : badge(flag, flag === 'Above target' ? 'warn' : 'bad'));

const budgetCell = (row) => html`
  <div class="meter ${row.budgetState}" role="img" aria-label="${percent(row.budgetUsed)} of budget used"><i style="width:${Math.min(row.budgetUsed, 100)}%"></i></div>
  <div class="small nowrap">${percent(row.budgetUsed)} of ${money(row.budgetAmount)} ${row.budgetType.toLowerCase()}</div>
  ${BUDGET_NOTE[row.budgetState] && html`<div class="small nowrap"><strong>${BUDGET_NOTE[row.budgetState]}</strong></div>`}`;

const columns = [
  { label: 'Campaign', sort: 'name', cell: (row) => itemCell(row.name, `${row.sku}, ${date(row.date)}`) },
  { label: 'Status', cell: (row) => badge(row.status) },
  { label: 'Check', cell: (row) => acosBadge(row.acosFlag) },
  {
    label: 'ACOS',
    sort: 'acos',
    num: true,
    cell: (row) => html`<strong>${percent(row.acos)}</strong><div class="muted small">max ${percent(row.breakEvenAcos)}</div>`,
  },
  { label: 'Spend', sort: 'spend', num: true, cell: (row) => money(row.adSpend) },
  { label: 'Ad sales', sort: 'sales', num: true, cell: (row) => money(row.adSales) },
  { label: 'Budget used', cell: budgetCell },
  { label: 'ROAS', sort: 'roas', num: true, cell: (row) => times(row.roas) },
  { label: 'CPC', sort: 'cpc', num: true, cell: (row) => unitMoney(row.cpc) },
  { label: 'CTR', sort: 'ctr', num: true, cell: (row) => percent(row.ctr) },
  { label: 'Clicks', num: true, cell: (row) => html`${number(row.clicks)}<div class="muted small">of ${number(row.impressions)} views</div>` },
  {
    label: '',
    cell: (row) => html`<div class="row-actions">
      <button type="button" class="btn small" data-action="toggle" data-id="${row._id}" data-next="${row.status === 'Active' ? 'Paused' : 'Active'}">${row.status === 'Active' ? 'Pause' : 'Resume'}</button>
      <button type="button" class="btn small" data-action="edit" data-id="${row._id}" aria-label="Edit ${row.name}">Edit</button>
      <button type="button" class="btn small" data-action="remove" data-id="${row._id}" aria-label="Delete ${row.name}">Delete</button>
    </div>`,
  },
];

function drawSpend(element, rows) {
  const top = [...rows].sort((a, b) => b.adSpend - a.adSpend).slice(0, CHART_LIMIT);
  const series = (label, field, hue) => ({
    label, data: top.map((row) => row[field]), backgroundColor: hue, ...barStyle,
    maxBarThickness: 13, categoryPercentage: 0.72, barPercentage: 0.9,
  });
  drawChart(element, {
    label: 'Ad spend and ad sales by campaign',
    height: top.length * 46 + 80,
    config: {
      type: 'bar',
      data: {
        labels: top.map((row) => row.name),
        datasets: [series('Ad sales', 'adSales', color.series1), series('Ad spend', 'adSpend', color.series2)],
      },
      options: {
        indexAxis: 'y',
        interaction: { mode: 'index', axis: 'y', intersect: false },
        scales: {
          x: {
            beginAtZero: true, border: { display: false }, grid: { color: '#e7ebed' },
            ticks: { callback: (value) => shortMoney(value), maxTicksLimit: 6 },
          },
          y: nameAxis,
        },
        plugins: {
          tooltip: {
            callbacks: {
              label: (item) => ` ${item.dataset.label}: ${money(item.parsed.x)}`,
              footer: ([item]) => `ACOS ${percent(top[item.dataIndex].acos)}`,
            },
          },
        },
      },
    },
    table: {
      head: ['Campaign', 'Ad spend', 'Ad sales', 'ACOS'],
      rows: top.map((row) => [row.name, money(row.adSpend), money(row.adSales), percent(row.acos)]),
    },
  });
}

export default {
  title: 'Advertising',
  icon: 'M4 10v4h4l8 5V5l-8 5zM19 9.500a4 4 0 0 1 0 5',

  async render(view, params) {
    if (params.search) Object.assign(state, { range: 'all', search: params.search, status: '', highAcos: false });
    setHtml(view, html`
      <header class="page-head">
        <div><h1>Advertising</h1><p>Whether each PPC campaign earns more than it costs.</p></div>
        <div class="actions">
          ${segments('range', RANGES, state.range, 'Date range')}
          <button type="button" class="btn primary" data-action="add">Add campaign</button>
        </div>
      </header>
      <div id="totals"></div>
      <section class="panel">
        <div class="panel-head"><h2>Ad spend and ad sales</h2><p>The ${CHART_LIMIT} biggest campaigns in the list below, by spend</p></div>
        <div id="chart"></div>
      </section>
      <section class="panel flush">
        <div class="panel-head"><form class="filters" style="flex:1">
          <label class="grow">Search<input type="search" name="search" value="${state.search}" placeholder="Campaign, SKU or product" /></label>
          <label>Status<select name="status">${options(['Active', 'Paused'], state.status, 'All')}</select></label>
          <label class="check"><input type="checkbox" name="highAcos" ${state.highAcos ? 'checked' : ''} /> High ACOS only</label>
        </form></div>
        <div id="list"></div>
      </section>`);
    const list = view.querySelector('#list');
    let rows = [];

    const load = latest(
      () => api.get('/ads', state),
      ({ items, total, summary, targetAcos }) => {
        rows = items;
        setHtml(view.querySelector('#totals'), stats([
          { label: 'Ad spend', value: money(summary.spend), note: `${number(items.length)} campaigns` },
          { label: 'Ad sales', value: money(summary.sales), note: 'Sales that came from ads' },
          { label: 'ACOS', value: percent(summary.acos), note: `Your target is ${percent(targetAcos)}` },
          { label: 'ROAS', value: times(summary.roas), note: 'Sales per ₹1 spent' },
          { label: 'CTR', value: percent(summary.ctr), note: 'Clicks ÷ impressions' },
          { label: 'CPC', value: unitMoney(summary.cpc), note: 'Average cost per click' },
        ]));
        const chart = view.querySelector('#chart');
        if (rows.length) {
          drawSpend(chart, rows);
          setHtml(list, dataTable({ columns, rows, sort: state.sort, dir: state.dir, caption: 'Campaigns' }));
          return;
        }
        setHtml(chart, emptyState('Nothing to compare', 'No campaign matches the filters.'));
        setHtml(list, total
          ? emptyState('No matching campaigns', 'Change the filters or the date range.')
          : emptyState('No campaigns yet', 'Enter the figures from your Amazon Ads report.', { name: 'add', label: 'Add campaign' }));
      },
      (error) => setHtml(list, emptyState('Could not load campaigns', error.message))
    );

    async function openForm(campaign) {
      const { choices } = await productChoices();
      // An archived product still belongs to its old campaigns.
      if (campaign && !choices.some(([id]) => id === campaign.productId)) {
        choices.push([campaign.productId, `${campaign.sku} – ${campaign.title} (inactive)`]);
      }
      formDialog({
        title: campaign ? 'Edit campaign' : 'Add campaign',
        intro: 'Enter the totals for one budget period: a single day for a daily budget, or a month for a monthly one.',
        fields: [
          { name: 'name', label: 'Campaign name', required: true, wide: true },
          { name: 'productId', label: 'Product', type: 'select', required: true, wide: true, options: choices, placeholder: 'Choose a product' },
          { name: 'impressions', label: 'Impressions', type: 'number', step: 1, required: true },
          { name: 'clicks', label: 'Clicks', type: 'number', step: 1, required: true },
          { name: 'adSpend', label: 'Ad spend (₹)', type: 'number', required: true },
          { name: 'adSales', label: 'Ad sales (₹)', type: 'number', required: true },
          { name: 'budgetType', label: 'Budget type', type: 'select', required: true, options: ['Daily', 'Monthly'] },
          { name: 'budgetAmount', label: 'Budget amount (₹)', type: 'number', min: 1, required: true },
          { name: 'date', label: 'Date', type: 'date', required: true, value: todayInput(), hint: 'The spend counts towards profit on this date.' },
          { name: 'status', label: 'Status', type: 'select', required: true, options: ['Active', 'Paused'] },
        ],
        values: campaign ? { ...campaign, date: inputDate(campaign.date) } : {},
        submitLabel: campaign ? 'Save changes' : 'Add campaign',
        async onSubmit(values) {
          if (campaign) await api.put(`/ads/${campaign._id}`, values);
          else await api.post('/ads', values);
          toast(campaign ? 'Campaign saved' : 'Campaign added');
          load();
        },
      });
    }

    const find = (id) => rows.find((row) => row._id === id);
    bindFilters(view.querySelector('form'), state, load);
    bindSort(list, state, load, ['name']);
    bindSegments(view, (name, value) => {
      state[name] = value;
      load();
    });
    bindActions(view, {
      add: () => openForm(null),
      edit: ({ id }) => openForm(find(id)),
      async toggle({ id, next }) {
        const saved = await api.patch(`/ads/${id}/status`, { status: next });
        toast(`"${saved.name}" is ${next === 'Active' ? 'running again' : 'paused'}`);
        load();
      },
      async remove({ id }) {
        const campaign = find(id);
        const sure = await confirmDialog({
          title: 'Delete this campaign?',
          message: `"${campaign.name}" and its ${money(campaign.adSpend)} spend will be removed from your profit figures. To only stop its alerts, pause it.`,
          confirmLabel: 'Delete campaign',
        });
        if (!sure) return;
        await api.delete(`/ads/${id}`);
        toast('Campaign deleted');
        load();
      },
    });
    await load();
  },
};
