const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

class Markup {
  constructor(text) {
    this.text = text;
  }
}

const render = (value) => {
  if (value instanceof Markup) return value.text;
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === null || value === undefined || value === false) return '';
  return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
};

/**
 * html`<p>${text}</p>` escapes every inserted value, so user data can never
 * become markup. Nested html`` results and arrays are inserted as they are.
 */
export const html = (strings, ...values) =>
  new Markup(strings.reduce((text, part, index) => text + render(values[index - 1]) + part));

/** Puts html`` output into an element. */
export const setHtml = (element, markup) => {
  element.innerHTML = render(markup);
  return element;
};
