import { addDays, dayKey, daysBetween, inRange, lastDays, today } from '../utils/dates.js';
import { groupBy, mean, round, stdDev, sum } from '../utils/math.js';

const HISTORY_DAYS = 60;

/** Least-squares line through equally spaced values. */
export function linearTrend(values) {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] ?? 0 };
  const midX = (n - 1) / 2;
  const midY = mean(values);
  let top = 0;
  let bottom = 0;
  values.forEach((y, x) => {
    top += (x - midX) * (y - midY);
    bottom += (x - midX) ** 2;
  });
  const slope = top / bottom;
  return { slope, intercept: midY - slope * midX };
}

/**
 * Forecast = the average of two simple models:
 *   1. the 14-day moving average (steady, ignores the trend)
 *   2. a straight line fitted to the history (follows the trend, can overshoot)
 * The band is ±1.28 standard deviations of past errors, roughly an 80% range.
 */
export function forecastSeries(values, horizon = 30) {
  const average = mean(values.slice(-14));
  const { slope, intercept } = linearTrend(values);
  const errors = values.map((value, index) => value - (intercept + slope * index));
  const spread = 1.28 * stdDev(errors);
  return Array.from({ length: horizon }, (_, step) => {
    const line = intercept + slope * (values.length + step);
    const units = Math.max((average + line) / 2, 0);
    return { units: round(units), low: round(Math.max(units - spread, 0)), high: round(units + spread) };
  });
}

const notCancelled = (order) => order.status !== 'Cancelled';

/** Units per day up to yesterday (today is still incomplete). */
function dailyUnits(orders) {
  const sales = orders.filter(notCancelled);
  if (!sales.length) return [];
  const end = addDays(today(), -1);
  const first = sales.reduce((min, order) => (order.orderDate < min ? order.orderDate : min), sales[0].orderDate);
  const windowStart = addDays(end, -(HISTORY_DAYS - 1));
  const start = first > windowStart ? first : windowStart;
  const byDay = groupBy(sales, (order) => dayKey(order.orderDate));
  return Array.from({ length: Math.max(daysBetween(start, end) + 1, 0) }, (_, index) => {
    const day = dayKey(addDays(start, index));
    return { day, units: sum(byDay.get(day) ?? [], (order) => order.qty) };
  });
}

/** History, 30-day forecast and 7/30-day totals for any set of orders. */
export function buildForecast(orders) {
  const history = dailyUnits(orders);
  const values = history.map((row) => row.units);
  const forecast = forecastSeries(values, 30);

  const recent = orders.filter((order) => notCancelled(order) && inRange(order.orderDate, lastDays(30)));
  const recentUnits = sum(recent, (order) => order.qty);
  const averagePrice = recentUnits ? sum(recent, (order) => order.qty * order.unitPrice) / recentUnits : 0;

  const total = (days) => {
    const units = sum(forecast.slice(0, days), (row) => row.units);
    const previousUnits = values.length >= days ? sum(values.slice(-days)) : null;
    return {
      units: Math.round(units),
      revenue: round(units * averagePrice),
      previousUnits,
      changePercent: previousUnits ? round(((units - previousUnits) / previousUnits) * 100, 1) : null,
    };
  };

  return {
    history: history.map((row, index) => ({
      ...row,
      average: index >= 6 ? round(mean(values.slice(index - 6, index + 1))) : null,
    })),
    forecast: forecast.map((row, index) => ({ day: dayKey(addDays(today(), index)), ...row })),
    next7: total(7),
    next30: total(30),
    enoughData: values.length >= 14 && sum(values) >= 10,
  };
}
