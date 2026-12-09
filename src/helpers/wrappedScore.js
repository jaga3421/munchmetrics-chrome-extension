import { orderCost } from './format';

const DAY_MS = 86400000;
const PROVIDERS = { s: 'Swiggy', z: 'Zomato' };
const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const integer = (value) =>
  /^(0|[1-9]\d*)$/.test(String(value)) ? Number(value) : null;

function placedDate(order, key) {
  const saved = order.orderDate;
  if (saved && typeof saved === 'object') {
    return {
      year: integer(saved.year),
      month: integer(saved.month),
      day: integer(saved.day),
      hour: integer(saved.timeSlot),
    };
  }
  const raw =
    key === 'z'
      ? saved
      : order.payment_txn_created_on ||
        order.order_placement_status_updated_at ||
        order.order_time ||
        saved;
  if (typeof raw !== 'string') return {};
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):)?/);
  if (iso)
    return {
      year: +iso[1],
      month: +iso[2],
      day: +iso[3],
      hour: iso[4] ? +iso[4] : null,
    };
  const parsed = new Date(raw.replace(' at ', ' '));
  return {
    year: parsed.getFullYear(),
    month: parsed.getMonth() + 1,
    day: parsed.getDate(),
    hour: /\d+:\d+/.test(raw) ? parsed.getHours() : null,
  };
}

function orderRecord(order, key, cutoff) {
  if (!order || typeof order !== 'object') return null;
  const placed = placedDate(order, key);
  const year = cutoff.getFullYear();
  if (placed.year !== year) return null;
  const month =
    placed.month >= 1 && placed.month <= 12 ? placed.month - 1 : null;
  if (month !== null && month > cutoff.getMonth()) return null;
  let day = null;
  if (month !== null && placed.day != null) {
    const date = new Date(Date.UTC(year, month, placed.day));
    if (date.getUTCMonth() !== month || placed.day < 1) return null;
    if (month === cutoff.getMonth() && placed.day > cutoff.getDate())
      return null;
    day = 1 + (date.getTime() - Date.UTC(year, 0, 1)) / DAY_MS;
  }
  const hour =
    placed.hour != null && placed.hour >= 0 && placed.hour <= 23
      ? placed.hour
      : null;
  const price = key === 'z' ? order.totalCost : order.order_total;
  const numeric =
    typeof price === 'number'
      ? Number.isFinite(price)
      : typeof price === 'string' &&
        /^\d+(?:\.\d+)?$/.test(price.replace(/[₹,\s]/g, ''));
  const paise = numeric ? Math.round(orderCost(order) * 100) : null;
  const cost = Number.isSafeInteger(paise) && paise >= 0 ? paise : null;
  const rawItems =
    key === 'z'
      ? clean(order.dishString)
          .split(/,\s*(?=\d+\s*[x×]\s*)/i)
          .map((s) => s.replace(/^\d+\s*[x×]\s*/i, ''))
      : Array.isArray(order.order_items)
      ? order.order_items.map((item) => item?.name)
      : [];
  const dishes = [
    ...new Set(
      (rawItems.some(clean)
        ? rawItems
        : Array.isArray(order.dishes)
        ? order.dishes
        : []
      )
        .map(clean)
        .filter(Boolean)
    ),
  ];
  const venue = clean(
    key === 'z' ? order.resInfo?.name : order.restaurant_name
  );
  return {
    key,
    month,
    hour,
    day,
    cost,
    dishes,
    venue,
  };
}

function leaders(values, eligible) {
  const indices = values.map((_, i) => i).filter((i) => eligible[i] > 0);
  const max = indices.reduce((best, i) => Math.max(best, values[i]), 0);
  return { max, indices: indices.filter((i) => values[i] === max) };
}

function namedLeaders(counts) {
  let n = 0;
  for (const value of counts.values()) n = Math.max(n, value);
  const names = [...counts]
    .filter(([, value]) => value === n)
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b));
  return { n, names, name: names[0] || '', ties: names.length };
}

export function buildWrappedScore(
  { swiggyOrders, zomatoOrders },
  cutoff = new Date()
) {
  const rows = [],
    pricedOrders = [],
    dates = new Set(),
    dishes = new Map(),
    venues = new Map();
  const m = Array(12).fill(0),
    sp = Array(12).fill(0),
    h = Array(24).fill(0),
    pricedMonths = Array(12).fill(0);
  let dated = 0,
    priced = 0,
    paise = 0;
  const count = (map, value) => {
    if (value) map.set(value, (map.get(value) || 0) + 1);
  };
  for (const [key, input] of [
    ['s', swiggyOrders],
    ['z', zomatoOrders],
  ]) {
    const row = { key, name: PROVIDERS[key], orders: 0, priced: 0, paise: 0 };
    const seen = new Set();
    for (const order of Array.isArray(input) ? input : []) {
      const r = orderRecord(order, key, cutoff);
      if (!r) continue;
      const id = order.orderId ?? order.order_id;
      if (id != null && seen.has(String(id))) continue;
      if (id != null) seen.add(String(id));
      row.orders++;
      if (r.day !== null) {
        dated++;
        dates.add(r.day);
      }
      if (r.month !== null) m[r.month]++;
      if (r.hour !== null) h[r.hour]++;
      if (r.cost !== null) {
        pricedOrders.push({ key, cost: r.cost, day: r.day, venue: r.venue });
        row.priced++;
        row.paise += r.cost;
        if (r.month !== null) {
          sp[r.month] += r.cost;
          pricedMonths[r.month]++;
        }
      }
      count(venues, r.venue);
      for (const name of r.dishes) count(dishes, name);
    }
    if (row.orders) rows.push(row);
    priced += row.priced;
    paise += row.paise;
  }
  const topOrders = pricedOrders
    .sort(
      (a, b) =>
        b.cost - a.cost ||
        (b.day || 0) - (a.day || 0) ||
        a.key.localeCompare(b.key)
    )
    .slice(0, 3);
  return {
    year: cutoff.getFullYear(),
    keys: rows.map((row) => row.key),
    rows,
    orders: rows.reduce((count, row) => count + row.orders, 0),
    priced,
    paise,
    average: priced ? Math.round(paise / priced) : null,
    largest: topOrders[0]?.cost ?? null,
    topOrders,
    topCosts: topOrders.map((order) => order.cost).reverse(),
    m,
    sp,
    h,
    busy: leaders(m, m),
    high: leaders(sp, pricedMonths),
    peak: leaders(h, h),
    dish: namedLeaders(dishes),
    restaurant: namedLeaders(venues),
    restaurants: venues.size,
    dishCount: dishes.size,
    dated,
    days: dates.size,
    orderDays: [...dates].sort((a, b) => a - b),
  };
}
