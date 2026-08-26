function ma(rows, index, days, field = 'close') {
  if (index + 1 < days) return null;
  const slice = rows.slice(index + 1 - days, index + 1);
  return slice.reduce((sum, row) => sum + Number(row[field]), 0) / days;
}

function highest(rows, index, days, field = 'close', excludeCurrent = true) {
  const end = excludeCurrent ? index : index + 1;
  const start = end - days;
  if (start < 0) return null;
  return Math.max(...rows.slice(start, end).map((row) => Number(row[field])));
}

function lowest(rows, index, days, field = 'close', excludeCurrent = true) {
  const end = excludeCurrent ? index : index + 1;
  const start = end - days;
  if (start < 0) return null;
  return Math.min(...rows.slice(start, end).map((row) => Number(row[field])));
}

function change(rows, index, days = 1) {
  if (index < days) return null;
  const previous = rows[index - days].close;
  if (!previous) return null;
  return rows[index].close / previous - 1;
}

function avgAmount(rows, index, days) {
  if (index + 1 < days) return null;
  const slice = rows.slice(index + 1 - days, index + 1);
  const amounts = slice.map((row) => Number(row.amount || row.volume * row.close * 100 || 0)).filter((value) => Number.isFinite(value));
  if (!amounts.length) return null;
  return amounts.reduce((sum, value) => sum + value, 0) / amounts.length;
}

function candleShape(row) {
  const range = Math.max(row.high - row.low, 0.0001);
  return {
    closePosition: (row.close - row.low) / range,
    upperShadowRatio: (row.high - Math.max(row.open, row.close)) / range,
    bodyRatio: Math.abs(row.close - row.open) / range
  };
}

function rsi(rows, index, days = 14) {
  if (index < days) return null;
  let gain = 0;
  let loss = 0;
  for (let cursor = index - days + 1; cursor <= index; cursor += 1) {
    const diff = Number(rows[cursor].close) - Number(rows[cursor - 1].close);
    if (diff >= 0) gain += diff;
    else loss += Math.abs(diff);
  }
  if (gain + loss === 0) return 50;
  if (loss === 0) return 100;
  const rs = gain / loss;
  return 100 - 100 / (1 + rs);
}

function kdj(rows, index, n = 9, kPeriod = 3, dPeriod = 3) {
  if (index + 1 < n) return null;
  let kValue = 50;
  let dValue = 50;
  const start = Math.max(0, index - 80);
  for (let cursor = start; cursor <= index; cursor += 1) {
    if (cursor + 1 < n) continue;
    const low = lowest(rows, cursor, n, 'low', false);
    const high = highest(rows, cursor, n, 'high', false);
    if (low === null || high === null || high === low) continue;
    const rsv = (Number(rows[cursor].close) - low) / (high - low) * 100;
    kValue = (rsv + (kPeriod - 1) * kValue) / kPeriod;
    dValue = (kValue + (dPeriod - 1) * dValue) / dPeriod;
  }
  return { k: kValue, d: dValue, j: 3 * kValue - 2 * dValue };
}

function atr(rows, index, days = 14) {
  if (index < days) return null;
  const values = [];
  for (let cursor = index - days + 1; cursor <= index; cursor += 1) {
    const current = rows[cursor];
    const previous = rows[cursor - 1];
    values.push(Math.max(
      Number(current.high) - Number(current.low),
      Math.abs(Number(current.high) - Number(previous.close)),
      Math.abs(Number(current.low) - Number(previous.close))
    ));
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function roc(rows, index, days = 20) {
  return change(rows, index, days);
}

function maSlope(rows, index, days = 20, lookback = 5) {
  const current = ma(rows, index, days);
  const previous = ma(rows, index - lookback, days);
  if (current === null || previous === null || previous === 0) return null;
  return current / previous - 1;
}

function volatility(rows, index, days = 20) {
  if (index < days) return null;
  const returns = [];
  for (let cursor = index - days + 1; cursor <= index; cursor += 1) {
    const value = change(rows, cursor, 1);
    if (value !== null) returns.push(value);
  }
  if (!returns.length) return null;
  const average = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - average) ** 2, 0) / returns.length;
  return Math.sqrt(variance);
}

function lookbackDrawdown(rows, index, days = 20) {
  if (index + 1 < days) return null;
  const slice = rows.slice(index + 1 - days, index + 1).map((row) => Number(row.close));
  let peak = slice[0];
  let drawdown = 0;
  for (const close of slice) {
    peak = Math.max(peak, close);
    drawdown = Math.min(drawdown, close / peak - 1);
  }
  return drawdown;
}

function rsrs(rows, index, days = 18) {
  if (index + 1 < days) return null;
  const slice = rows.slice(index + 1 - days, index + 1);
  const lows = slice.map((row) => Number(row.low));
  const highs = slice.map((row) => Number(row.high));
  const xAvg = lows.reduce((sum, value) => sum + value, 0) / days;
  const yAvg = highs.reduce((sum, value) => sum + value, 0) / days;
  let covariance = 0;
  let variance = 0;
  for (let cursor = 0; cursor < days; cursor += 1) {
    covariance += (lows[cursor] - xAvg) * (highs[cursor] - yAvg);
    variance += (lows[cursor] - xAvg) ** 2;
  }
  if (variance === 0) return null;
  return covariance / variance;
}

function maxDrawdown(curve) {
  let peak = curve[0]?.equity || 1;
  let drawdown = 0;
  for (const point of curve) {
    peak = Math.max(peak, point.equity);
    drawdown = Math.min(drawdown, point.equity / peak - 1);
  }
  return drawdown * 100;
}

function buildMarketState(indexSets, date) {
  const rows = indexSets.map((item) => {
    const index = item.klines.findIndex((row) => row.date === date);
    if (index < 20) return null;
    const row = item.klines[index];
    const ma5 = ma(item.klines, index, 5);
    const ma10 = ma(item.klines, index, 10);
    const ma20 = ma(item.klines, index, 20);
    const change3 = change(item.klines, index, 3);
    const score = (ma20 !== null && row.close > ma20 ? 1 : 0) + (ma5 !== null && ma10 !== null && ma5 >= ma10 ? 1 : 0) + (change3 !== null && change3 > -0.03 ? 0.5 : -1);
    return { code: item.code, name: item.name, score, close: row.close, ma20, change3 };
  }).filter(Boolean);
  const totalScore = rows.reduce((sum, row) => sum + row.score, 0);
  const strongCount = rows.filter((row) => row.score >= 1.5).length;
  return {
    date,
    score: totalScore,
    strongCount,
    allowed: totalScore >= 3 && strongCount >= 1,
    state: totalScore >= 4.5 ? '强势' : totalScore >= 3 ? '中性偏强' : '弱势',
    details: rows
  };
}

module.exports = { ma, highest, lowest, change, avgAmount, candleShape, rsi, kdj, atr, roc, maSlope, volatility, lookbackDrawdown, rsrs, maxDrawdown, buildMarketState };
