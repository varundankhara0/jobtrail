import { api } from '../lib/api.js';
import { color, drawChart, fade, lineOptions, lineSeries } from '../lib/charts.js';
import { date, dateTime, money, number, percent, shortDate } from '../lib/format.js';
import { html, setHtml } from '../lib/html.js';
import { productChoices } from '../lib/products.js';
import { badge, bindActions, bindSegments, emptyState, latest, options, segments, stats, toast } from '../lib/ui.js';

const CATEGORIES = ['Inventory', 'Pricing', 'Ads', 'Returns', 'Profit', 'Forecast'];
const state = { category: '', status: 'Active', productId: '' };

function forecastStats({ next7, next30 }) {
  const change = ({ changePercent }, days) => {
    if (changePercent === null) return 'Not enough history to compare';
    return `${percent(Math.abs(changePercent))} ${changePercent < 0 ? 'below' : 'above'} the last ${days} days`;
  };
  return stats([
    { label: 'Next 7 days', value: `${number(next7.units)} units`, note: change(next7, 7) },
    { label: 'Revenue, next 7 days', value: money(next7.revenue), note: 'At recent average prices' },
    { label: 'Next 30 days', value: `${number(next30.units)} units`, note: change(next30, 30) },
    { label: 'Revenue, next 30 days', value: money(next30.revenue), note: 'At recent average prices' },
  ]);
}

const RANGE = 'Likely range';
const RANGE_LOW = 'Range low'; // invisible lower edge of the shaded band

function drawForecast(element, { history, forecast }) {
  const past = (field) => [...history.map((row) => row[field]), ...forecast.map(() => null)];
  const future = (field) => [...history.map(() => null), ...forecast.map((row) => row[field])];
  const invisible = { borderColor: 'transparent', pointHoverRadius: 0 };
  drawChart(element, {
    label: 'Units sold per day with a 30-day forecast',
    height: 320,
    config: {
      type: 'line',
      data: {
        labels: [...history, ...forecast].map((row) => shortDate(row.day)),
        datasets: [
          lineSeries('Units sold', past('units'), '#9dc8f7', { borderWidth: 1.5 }),
          lineSeries('7-day average', past('average'), color.series1),
          lineSeries('Forecast', future('units'), color.series2, { borderDash: [6, 4] }),
          lineSeries(RANGE, future('high'), color.series2, { ...invisible, fill: '+1', backgroundColor: fade(color.series2, 0.14) }),
          lineSeries(RANGE_LOW, future('low'), color.series2, invisible),
        ],
      },
      options: lineOptions({
        format: number,
        legend: {
          labels: { filter: (item) => item.text !== RANGE_LOW },
          onClick: () => {}, // the band needs both of its edges, so series stay on
        },
        tooltip: {
          filter: (item) => item.parsed.y !== null && item.dataset.label !== RANGE_LOW,
          callbacks: {
            label: (item) => {
              if (item.dataset.label !== RANGE) return ` ${item.dataset.label}: ${number(item.parsed.y)}`;
              const { low, high } = forecast[item.dataIndex - history.length];
              return ` ${RANGE}: ${number(low)} to ${number(high)}`;
            },
          },
        },
      }),
    },
    table: {
      head: ['Day', 'Sold', 'Forecast', RANGE],
      rows: [
        ...forecast.map((row) => [date(row.day), '–', number(row.units), `${number(row.low)} to ${number(row.high)}`]),
        ...[...history].reverse().map((row) => [date(row.day), number(row.units), '–', '–']),
      ],
    },
  });
}

const card = (item) => html`
  <article class="panel insight">
    <div class="tags"><span class="muted small">${item.category}</span>${badge(item.priority)}</div>
    <h3 style="font-size:16px">${item.title}</h3>
    <p>${item.message}</p>
    ${item.action && html`<p class="do"><strong>Next step:</strong> ${item.action}</p>`}
    <footer>
      ${item.status === 'Active'
        ? html`<button type="button" class="btn small" data-action="mark" data-id="${item._id}" data-next="Done">Mark done</button>
            <button type="button" class="btn small" data-action="mark" data-id="${item._id}" data-next="Dismissed">Dismiss</button>`
        : html`<button type="button" class="btn small" data-action="mark" data-id="${item._id}" data-next="Active">Move back to active</button>`}
    </footer>
  </article>`;

const MARKED = {
  Done: 'Marked as done. It returns after 7 days if the problem is still there',
  Dismissed: 'Dismissed for 30 days',
  Active: 'Moved back to active',
};

export default {
  title: 'AI insights',
  icon: 'M12 3a6 6 0 0 0-3.500 10.900V17h7v-3.100A6 6 0 0 0 12 3zM9.500 21h5',

  async render(view) {
    const { choices } = await productChoices();
    if (!choices.some(([id]) => id === state.productId)) state.productId = '';
    setHtml(view, html`
      <header class="page-head">
        <div><h1>AI insights</h1><p id="generated">Recommendations worked out from your own store data.</p></div>
        <button type="button" class="btn primary" data-action="refresh">Refresh insights</button>
      </header>
      <section class="panel">
        <div class="panel-head">
          <h2>Demand forecast</h2>
          <label class="actions small">Product
            <select id="product" style="width:min(340px,70vw)">${options(choices, state.productId, 'Whole store')}</select></label>
        </div>
        <div id="forecast-stats" style="margin-bottom:16px"></div>
        <div id="forecast"></div>
      </section>
      <div class="page-head">
        <div class="actions"><h2>Recommendations</h2>
          ${segments('status', [['Active', 'Active'], ['Done', 'Done'], ['Dismissed', 'Dismissed']], state.status, 'Status')}</div>
        <label class="actions small">Category<select id="category" style="width:auto">${options(CATEGORIES, state.category, 'All')}</select></label>
      </div>
      <div id="cards"></div>`);
    const cards = view.querySelector('#cards');
    let items = [];

    const drawCards = () => {
      const shown = items.filter((item) => item.status === state.status && (!state.category || item.category === state.category));
      const empty = state.status === 'Active'
        ? emptyState('No open recommendations', 'Press Refresh insights to analyse your latest data.')
        : emptyState(`Nothing ${state.status.toLowerCase()}`, 'Cards you finish or dismiss are listed here.');
      setHtml(cards, shown.length ? html`<div class="insights">${shown.map(card)}</div>` : html`<div class="panel">${empty}</div>`);
    };

    const loadCards = latest(
      () => api.get('/insights'),
      (data) => {
        items = data.items;
        if (data.generatedAt) {
          view.querySelector('#generated').textContent = `Worked out from your own store data. Last refreshed ${dateTime(data.generatedAt)}.`;
        }
        drawCards();
      },
      (error) => setHtml(cards, html`<div class="panel">${emptyState('Could not load insights', error.message)}</div>`)
    );

    const chart = view.querySelector('#forecast');
    const totals = view.querySelector('#forecast-stats');
    const loadForecast = latest(
      () => api.get('/insights/forecast', { productId: state.productId }),
      (data) => {
        if (!data.enoughData) {
          setHtml(totals, '');
          setHtml(chart, emptyState('Not enough sales yet', 'A forecast needs at least 14 days of history and 10 units sold.'));
          return;
        }
        setHtml(totals, forecastStats(data));
        drawForecast(chart, data);
      },
      (error) => setHtml(chart, emptyState('Could not load the forecast', error.message))
    );

    view.querySelector('#product').addEventListener('change', (event) => {
      state.productId = event.target.value;
      loadForecast();
    });
    view.querySelector('#category').addEventListener('change', (event) => {
      state.category = event.target.value;
      drawCards();
    });
    bindSegments(view, (_name, value) => {
      state.status = value;
      drawCards();
    });
    bindActions(view, {
      async refresh() {
        const { active } = await api.post('/insights/refresh');
        toast(`Analysis finished: ${active} open recommendation${active === 1 ? '' : 's'}`);
        await Promise.all([loadCards(), loadForecast()]);
      },
      async mark({ id, next }) {
        await api.patch(`/insights/${id}`, { status: next });
        toast(MARKED[next]);
        await loadCards();
      },
    });
    await Promise.all([loadCards(), loadForecast()]);
  },
};
