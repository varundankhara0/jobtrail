import { api } from './api.js';

/** Active products as [id, "SKU – Title"] choices for form selects. */
export async function productChoices() {
  const { items } = await api.get('/products', { status: 'Active', sort: 'title', dir: 'asc' });
  return {
    byId: new Map(items.map((item) => [item._id, item])),
    choices: items.map((item) => [item._id, `${item.sku} – ${item.title}`]),
  };
}
