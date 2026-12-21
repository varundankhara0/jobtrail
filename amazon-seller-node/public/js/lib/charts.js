import { html, setHtml } from './html.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const color = { series1: css('--series-1'), series2: css('--series-2'), series3: css('--series-3') };
const ink = css('--ink');
const ink2 = css('--ink-2');
const grid = '#e7ebed';

export const fade = (hex, alpha) => {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

// Thin vertical line at the hovered day.
const crosshair = {
  id: 'crosshair',
  afterDatasetsDraw(chart) {
    const [active] = chart.tooltip?.getActiveElements() ?? [];
    if (!chart.options.plugins.crosshair?.show || !active) return;
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.strokeStyle = ink2;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(active.element.x, chartArea.top);
    ctx.lineTo(active.element.x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
};

// Value printed just past the end of each horizontal bar.
const barLabels = {
  id: 'barLabels',
  afterDatasetsDraw(chart) {
    const labels = chart.options.plugins.barLabels?.labels;
    if (!labels) return;
    const { ctx } = chart;
    ctx.save();
    ctx.fillStyle = ink;
    ctx.font = `600 12.5px ${Chart.defaults.font.family}`;
    ctx.textBaseline = 'middle';
    chart.getDatasetMeta(0).data.forEach((bar, index) => {
      ctx.fillText(labels[index], Math.max(bar.x, bar.base) + 6, bar.y);
    });
    ctx.restore();
  },
};

let ready = false;
function setup() {
  if (ready || typeof Chart === 'undefined') return ready;
  Chart.register(crosshair, barLabels);
  Object.assign(Chart.defaults.font, { family: css('--font'), size: 12.5 });
  Chart.defaults.color = ink2;
  Chart.defaults.maintainAspectRatio = false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) Chart.defaults.animation = false;
  else Chart.defaults.animation.duration = 350;
  Object.assign(Chart.defaults.plugins.tooltip, {
    backgroundColor: ink, padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true, titleFont: { weight: '600' },
  });
  Object.assign(Chart.defaults.plugins.legend, { position: 'top', align: 'start' });
  Object.assign(Chart.defaults.plugins.legend.labels, { usePointStyle: true, pointStyle: 'rectRounded', boxHeight: 8, padding: 16 });
  ready = true;
  return true;
}

const live = new Set();
export function destroyCharts() {
  live.forEach((chart) => chart.destroy());
  live.clear();
}

/**
 * Draws a chart into `element`, with its numbers in a table underneath.
 * `table` is { head: [...], rows: [[...]] }. Works without internet too: if
 * Chart.js did not load, the table is shown open.
 */
export function drawChart(element, { label, height = 280, config, table }) {
  if (!element.isConnected) return;
  for (const chart of live) {
    if (element.contains(chart.canvas)) {
      chart.destroy();
      live.delete(chart);
    }
  }
  const canDraw = setup();
  setHtml(
    element,
    html`
      ${canDraw
        ? html`<div class="chart" style="height:${height}px"><canvas role="img" aria-label="${label}"></canvas></div>`
        : html`<p class="muted small">Chart.js could not be loaded, so here are the numbers. Connect to the internet to see the chart.</p>`}
      <details class="chart-data" ${canDraw ? '' : 'open'}>
        <summary>View as table</summary>
        <div tabindex="0" role="region" aria-label="${label}, data">
          <table>
            <thead><tr>${table.head.map((cell, index) => html`<th class="${index ? 'num' : ''}">${cell}</th>`)}</tr></thead>
            <tbody>${table.rows.map((row) => html`<tr>${row.map((cell, index) => html`<td class="${index ? 'num' : ''}">${cell}</td>`)}</tr>`)}</tbody>
          </table>
        </div>
      </details>
    `
  );
  if (canDraw) live.add(new Chart(element.querySelector('canvas'), config));
}

const axis = (format, extra = {}) => ({
  beginAtZero: true,
  border: { display: false },
  grid: { color: grid },
  ticks: { callback: (value) => format(value), maxTicksLimit: 6 },
  ...extra,
});

/** Settings shared by every line chart over time. `format` is used on the axis, `exact` in the tooltip. */
export const lineOptions = ({ format, exact = format, legend = false, tooltip = {} }) => ({
  interaction: { mode: 'index', intersect: false },
  scales: {
    x: { grid: { display: false }, border: { color: '#c4ccd2' }, ticks: { maxTicksLimit: 8, maxRotation: 0, autoSkipPadding: 12 } },
    y: axis(format),
  },
  plugins: {
    legend: { display: legend, ...(typeof legend === 'object' ? legend : {}) },
    crosshair: { show: true },
    tooltip: { callbacks: { label: (item) => ` ${item.dataset.label}: ${exact(item.parsed.y)}`, ...tooltip.callbacks }, ...(tooltip.filter && { filter: tooltip.filter }) },
  },
});

export const lineSeries = (label, data, hue, extra = {}) => ({
  label,
  data,
  borderColor: hue,
  backgroundColor: hue,
  borderWidth: 2,
  borderJoinStyle: 'round',
  borderCapStyle: 'round',
  pointRadius: 0,
  pointHoverRadius: 5,
  pointHoverBorderWidth: 2,
  pointHoverBorderColor: '#fff',
  pointHoverBackgroundColor: hue,
  ...extra,
});

/** Bar names on the left. On narrow screens long names break into two lines. */
export const nameAxis = {
  grid: { display: false },
  border: { display: false },
  ticks: {
    color: ink,
    autoSkip: false,
    callback(value) {
      const text = this.getLabelForValue(value);
      if (this.chart.width > 460 || text.length < 14) return text;
      const words = text.split(' ');
      let first = words.shift();
      while (words.length > 1 && first.length < text.length / 2 - 2) first += ` ${words.shift()}`;
      return [first, words.join(' ')];
    },
  },
};

export const barStyle = { maxBarThickness: 22, borderRadius: 4, borderSkipped: 'start' };

/** Horizontal bars with the value at the end of each bar. */
export function horizontalBars({ labels, values, format, exact = format, name, colors = color.series1, ranges, tooltipLines }) {
  return {
    type: 'bar',
    data: { labels, datasets: [{ label: name, data: ranges ?? values, backgroundColor: colors, ...barStyle, ...(ranges && { borderSkipped: false }) }] },
    options: {
      indexAxis: 'y',
      layout: { padding: { right: 64 } },
      interaction: { mode: 'nearest', axis: 'y', intersect: false },
      scales: {
        x: axis(format),
        y: nameAxis,
      },
      plugins: {
        legend: { display: false },
        barLabels: { labels: values.map(exact) },
        tooltip: { callbacks: { label: (item) => tooltipLines?.(item.dataIndex) ?? ` ${name}: ${exact(values[item.dataIndex])}` } },
      },
    },
  };
}
