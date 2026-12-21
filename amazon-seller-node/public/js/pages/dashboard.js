import { api } from '../lib/api.js';
import { color, drawChart, fade, horizontalBars, lineOptions, lineSeries } from '../lib/charts.js';
import { date, money, number, percent, shortDate, shortMoney } from '../lib/format.js';
import { html, setHtml } from '../lib/html.js';
import { badge, bindSegments, emptyState, latest, RANGES, segments, stats } from '../lib/ui.js';

const state = { range: '30d', measure: 'revenue', alerts: 'High' };
const ALERT_LINK = { inventory: 'inventory?search=', returns: 'returns?sku=', ads: 'ads?search=', profit: 'profit?tab=products&search=' };

function kpis(summary) {
  return stats([
    { label: 'Total revenue', value: money(summary.grossRevenue), note: `${number(summary.orderCount)} orders` },
    { label: 'Units sold', value: number(summary.unitsSold), note: `${number(summary.unitsReturned)} returned` },
    { label: 'Net profit', value: money(summary.netProfit), note: 'After every cost', tone: summary.netProfit < 0 ? 'neg' : '' },
    { label: 'Profit margin', value: percent(summary.marginPercent), note: 'Profit ÷ revenue', tone: summary.marginPercent < 0 ? 'neg' : '' },
    { label: 'Return rate', value: percent(summary.returnRate), note: 'Returned ÷ sold' },
    { label: 'ACOS', value: percent(summary.acos), note: 'Ad spend ÷ ad sales' },
  ]);
}

function drawTrend(element, { points, step }) {
  const isMoney = state.measure === 'revenue';
  const name = isMoney ? 'Revenue' : 'Units';
  const labels = points.map((point) => shortDate(point.day));
  drawChart(element, {
    label: `${name} over time`,
    height: 262,
    config: {
      type: 'line',
      data: {
        labels,
        datasets: [lineSeries(name, points.map((point) => point[state.measure]), color.series1, { fill: true, backgroundColor: fade(color.series1, 0.1) })],
      },
      options: lineOptions({ format: isMoney ? shortMoney : number, exact: isMoney ? money : number }),
    },
    table: {
      head: [step === 1 ? 'Day' : 'Period from', 'Revenue', 'Units'],
      rows: points.map((point) => [date(point.day), money(point.revenue), number(point.units)]),
    },
  });
}

/** Waterfall: revenue on the left, each cost takes a slice, what remains is profit. */
function drawBreakdown(element, summary) {
  const costs = [
    ['Product cost (COGS)', summary.cogs],
    ['Amazon & other fees', summary.totalFees],
    ['Ad spend', summary.adSpend],
    ['Refunds & return fees', summary.refunds + summary.returnFees],
  ];
  let left = summary.grossRevenue;
  const ranges = [[0, left]];
  for (const [, cost] of costs) {
    ranges.push([left - cost, left]);
    left -= cost;
  }
  ranges.push([Math.min(left, 0), Math.max(left, 0)]);
  const labels = ['Revenue', ...costs.map(([name]) => name), 'Net profit'];
  const values = [summary.grossRevenue, ...costs.map(([, cost]) => cost), summary.netProfit];
  drawChart(element, {
    label: 'How revenue turns into net profit',
    config: horizontalBars({
      name: 'Amount', labels, values, ranges, format: shortMoney, exact: money,
      colors: [color.series1, ...costs.map(() => color.series2), color.series3],
    }),
    table: {
      head: ['Item', 'Amount', 'Share of revenue'],
      rows: labels.map((label, index) => [label, money(values[index]), percent((values[index] / summary.grossRevenue) * 100)]),
    },
  });
}

function drawCategories(element, categories) {
  drawChart(element, {
    label: 'Revenue by category',
    config: horizontalBars({
      name: 'Revenue', labels: categories.map((row) => row.category), values: categories.map((row) => row.revenue),
      format: shortMoney, exact: money,
      tooltipLines: (index) => [
        ` Revenue: ${money(categories[index].revenue)}`,
        ` Net profit: ${money(categories[index].netProfit)}`,
        ` Units: ${number(categories[index].units)}`,
      ],
    }),
    table: {
      head: ['Category', 'Revenue', 'Units', 'Net profit'],
      rows: categories.map((row) => [row.category, money(row.revenue), number(row.units), money(row.netProfit)]),
    },
  });
}

function alertFeed(alerts) {
  const shown = state.alerts === 'High' ? alerts.filter((alert) => alert.severity === 'High') : alerts;
  if (!shown.length) {
    return emptyState('Nothing urgent', state.alerts === 'High' ? 'No high-priority problems right now.' : 'All products look fine.');
  }
  return html`<ul class="feed">${shown.map((alert) => html`
    <li><a href="#/${ALERT_LINK[alert.page]}${encodeURIComponent(alert.sku)}">
      <strong>${alert.type}: ${alert.sku}</strong>${badge(alert.severity)}
      <span class="detail">${alert.detail}</span>
    </a></li>`)}</ul>`;
}

export default {
  title: 'Dashboard',
  icon: 'M4 13h6V4H4zM14 20h6V4h-6zM4 20h6v-4H4z',

  async render(view) {
    setHtml(view, html`
      <header class="page-head">
        <div><h1>Dashboard</h1><p>How your store is doing, and what needs attention.</p></div>
        ${segments('range', RANGES, state.range, 'Date range')}
      </header>
      <div id="content" class="page"></div>`);
    const content = view.querySelector('#content');
    let data;

    const drawFeed = () => setHtml(content.querySelector('#feed'), alertFeed(data.alerts));
    const load = latest(
      () => api.get('/dashboard', { range: state.range }),
      (result) => {
        data = result;
        if (!data.hasData) {
          setHtml(content, html`<div class="panel">${emptyState('No products yet', 'Add your first product, then enter orders to see results here.')}
            <p style="text-align:center;padding-bottom:28px"><a class="btn primary" href="#/products">Go to products</a></p></div>`);
          return;
        }
        const hasSales = data.summary.grossRevenue > 0;
        const noSales = emptyState('No sales in this period', 'Choose a longer range, or enter an order.');
        setHtml(content, html`
          ${kpis(data.summary)}
          <div class="grid-main">
            <section class="panel">
              <div class="panel-head"><h2>Sales trend</h2>${segments('measure', [['revenue', 'Revenue'], ['units', 'Units']], state.measure, 'Measure')}</div>
              <div id="trend">${!hasSales && noSales}</div>
            </section>
            <section class="panel">
              <div class="panel-head"><h2>Alerts</h2>${segments('alerts', [
                ['High', `High (${data.alerts.filter((alert) => alert.severity === 'High').length})`],
                ['All', `All (${data.alerts.length})`],
              ], state.alerts, 'Alert priority')}</div>
              <div id="feed"></div>
            </section>
          </div>
          <div class="grid-2">
            <section class="panel"><div class="panel-head"><h2>Where the revenue goes</h2></div><div id="breakdown">${!hasSales && noSales}</div></section>
            <section class="panel"><div class="panel-head"><h2>Category performance</h2></div><div id="categories">${!hasSales && noSales}</div></section>
          </div>`);
        drawFeed();
        if (!hasSales) return;
        drawTrend(content.querySelector('#trend'), data.trend);
        drawBreakdown(content.querySelector('#breakdown'), data.summary);
        drawCategories(content.querySelector('#categories'), data.categories);
      },
      (error) => setHtml(content, html`<div class="panel">${emptyState('Could not load the dashboard', error.message)}</div>`)
    );

    bindSegments(view, (name, value) => {
      state[name] = value;
      if (name === 'range') load();
      else if (name === 'alerts') drawFeed();
      else if (data.summary.grossRevenue > 0) drawTrend(content.querySelector('#trend'), data.trend);
    });
    await load();
  },
};
