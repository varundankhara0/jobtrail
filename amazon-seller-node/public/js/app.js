import { api } from './lib/api.js';
import { destroyCharts } from './lib/charts.js';
import { html, setHtml } from './lib/html.js';
import { emptyState, loading, toast } from './lib/ui.js';
import ads from './pages/ads.js';
import dashboard from './pages/dashboard.js';
import insights from './pages/insights.js';
import inventory from './pages/inventory.js';
import orders from './pages/orders.js';
import products from './pages/products.js';
import profit from './pages/profit.js';
import returns from './pages/returns.js';

// Each page is { title, icon, render(view, params) }.
const pages = { dashboard, products, inventory, orders, returns, ads, profit, insights };

const nav = document.querySelector('#nav');
const main = document.querySelector('#main');
const menu = document.querySelector('#menu');

setHtml(nav, html`${Object.entries(pages).map(([name, page]) => html`
  <a href="#/${name}" data-page-link="${name}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${page.icon}" /></svg>
    ${page.title}
  </a>`)}`);

function setMenu(open) {
  document.body.classList.toggle('nav-open', open);
  menu.setAttribute('aria-expanded', String(open));
}
menu.addEventListener('click', () => {
  setMenu(true);
  nav.querySelector('a').focus();
});
document.querySelector('#scrim').addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.body.classList.contains('nav-open')) {
    setMenu(false);
    menu.focus();
  }
});
nav.addEventListener('click', () => setMenu(false)); // also when the page stays the same

async function showPage(isFirst = false) {
  const [path, query] = window.location.hash.replace(/^#\/?/, '').split('?');
  const name = Object.hasOwn(pages, path) ? path : 'dashboard';
  const page = pages[name];

  for (const link of nav.querySelectorAll('a')) {
    if (link.dataset.pageLink === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = `${page.title} | Amazon Seller Intelligence`;
  setMenu(false);
  document.querySelectorAll('dialog').forEach((dialog) => dialog.close());
  destroyCharts();

  // A new element per visit: late answers for the old page draw into nothing.
  const view = document.createElement('div');
  view.className = 'page';
  setHtml(view, loading());
  document.querySelector('#view').replaceChildren(view);
  window.scrollTo(0, 0);
  if (!isFirst) main.focus({ preventScroll: true });
  try {
    await page.render(view, Object.fromEntries(new URLSearchParams(query)));
  } catch (error) {
    setHtml(view, html`<div class="panel">${emptyState('This page could not load', error.message)}</div>`);
  }
}

document.querySelector('#logout').addEventListener('click', async () => {
  try {
    await api.post('/auth/logout');
    window.location.replace('/login');
  } catch (error) {
    toast(error.message, 'bad');
  }
});

const { user, storage } = await api.get('/auth/me');
document.querySelector('#user-name').textContent = user.name;
document.querySelector('#user-email').textContent = user.email;
document.querySelector('#storage-notice').hidden = storage !== 'json';
window.addEventListener('hashchange', () => showPage());
showPage(true);
