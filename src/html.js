// Mini-templating: html`...` escapet alle ingevoegde waarden automatisch.
// Alleen wat expliciet via raw() of een geneste html`` komt, wordt niet ge-escapet.

class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

export const raw = (s) => new Raw(String(s));

export function esc(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

function render(value) {
  if (value == null || value === false || value === true) return '';
  if (value instanceof Raw) return value.s;
  if (Array.isArray(value)) return value.map(render).join('');
  return esc(value);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new Raw(out);
}

/** JSON dat veilig in een <script type="application/json"> kan staan. */
export const json = (data) => raw(JSON.stringify(data).replace(/</g, '\\u003c'));

const eur = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
export const money = (cents) => eur.format(cents / 100);

const num1 = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 });
const num2 = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });
export const number = (n) => num1.format(n);
export const layer = (mm) => `${num2.format(mm)} mm`;

export function duration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return `${m} min`;
  return m ? `${h} u ${m} min` : `${h} uur`;
}

export function weight(grams) {
  return grams >= 1000 ? `${num1.format(grams / 1000)} kg` : `${num1.format(grams)} g`;
}

const toDate = (sqlTime) => new Date(String(sqlTime).replace(' ', 'T') + 'Z');
const tz = 'Europe/Amsterdam';
const dayFmt = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', timeZone: tz });
const timeFmt = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit', timeZone: tz });
const monthFmt = new Intl.DateTimeFormat('nl-NL', { month: 'long', year: 'numeric', timeZone: tz });

export const dateShort = (sqlTime) => dayFmt.format(toDate(sqlTime));
export const timeShort = (sqlTime) => timeFmt.format(toDate(sqlTime));
export const monthYear = (sqlTime) => monthFmt.format(toDate(sqlTime));

/** "14:05" voor vandaag, anders "3 dec". */
export function when(sqlTime) {
  const d = toDate(sqlTime);
  return dayFmt.format(d) === dayFmt.format(new Date()) ? timeFmt.format(d) : dayFmt.format(d);
}
