const { ma, highest, lowest, change, avgAmount, candleShape, buildMarketState, rsi, kdj, atr, roc, maSlope, volatility, lookbackDrawdown, rsrs } = require('../indicators/technical');

const SHORT_TERM_MODELS = [
  {
    key: 'breakout', name: '放量突破', stopLoss: -0.03, takeProfit: 0.06, trailingStart: 0.04, maxHoldDays: 5, exitMa: 5,
    minScore: 58, minVolumeRatio: 1.35, maxVolumeRatio: 4, minChange1: 0.02, maxChange1: 0.07, maxChange5: 0.18, minClosePosition: 0.7, maxUpperShadowRatio: 0.42
  },
  {
    key: 'pullback', name: '强势回欣低吸', stopLoss: -0.02, takeProfit: 0.038, trailingStart: 0.025, maxHoldDays: 3, exitMa: 20,
    minScore: 54, minVolumeRatio: 0.65, maxVolumeRatio: 1.45, minChange1: -0.015, maxChange1: 0.04, maxChange5: 0.18, minClosePosition: 0.55, maxUpperShadowRatio: 0.42
  },
  {
    key: 'acceleration', name: '趋势加速', stopLoss: -0.028, takeProfit: 0.055, trailingStart: 0.035, maxHoldDays: 4, exitMa: 5,
    minScore: 58, minVolumeRatio: 1.15, maxVolumeRatio: 2.8, minChange1: 0.018, maxChange1: 0.065, maxChange5: 0.18, minClosePosition: 0.6, maxUpperShadowRatio: 0.42
  },
  {
    key: 'platform', name: '平台突破', stopLoss: -0.026, takeProfit: 0.05, trailingStart: 0.032, maxHoldDays: 5, exitMa: 10,
    minScore: 58, minVolumeRatio: 1.25, maxVolumeRatio: 3, minChange1: -0.02, maxChange1: 0.08, maxChange5: 0.18, minClosePosition: 0.65, maxUpperShadowRatio: 0.42, maxPlatformRange: 0.12
  },
  {
    key: 'bowl_rebound', name: '碗口反弹复刻', stopLoss: -0.025, takeProfit: 0.05, trailingStart: 0.032, maxHoldDays: 5, exitMa: 10,
    minScore: 60, minVolumeRatio: 0.55, maxVolumeRatio: 1.35, minChange1: -0.012, maxChange1: 0.035, maxChange5: 0.14, minClosePosition: 0.5, maxUpperShadowRatio: 0.45,
    nearMaPct: 0.025, lookbackDays: 8, volumeSpikeRatio: 1.8, shrinkVolumeMax: 0.9, kdjJMax: 45, maSlopeMin: 0.002
  },
  {
    key: 'ma_rsrs_trend', name: '双均线RSRS复刻', stopLoss: -0.022, takeProfit: 0.05, trailingStart: 0.03, maxHoldDays: 6, exitMa: 20,
    minScore: 62, minVolumeRatio: 0.8, maxVolumeRatio: 3.2, minChange1: -0.01, maxChange1: 0.06, maxChange5: 0.16, minClosePosition: 0.55, maxUpperShadowRatio: 0.45,
    rsiMin: 45, rsiMax: 68, rocMin: 0, atrSwitch: 0.015, rsrsMin: 0.95, shortMaHighVol: 10, longMaHighVol: 20, shortMaLowVol: 20, longMaLowVol: 60
  },
  {
    key: 'momentum_low_vol', name: '动量低波复刻', stopLoss: -0.026, takeProfit: 0.048, trailingStart: 0.032, maxHoldDays: 6, exitMa: 20,
    minScore: 60, minVolumeRatio: 0.8, maxVolumeRatio: 2.6, minChange1: -0.005, maxChange1: 0.045, maxChange5: 0.15, minClosePosition: 0.55, maxUpperShadowRatio: 0.42,
    momentum20Min: 0.035, momentum60Min: 0.06, maxVolatility20: 0.028, maxDrawdownLookback: -0.12, lookbackDays: 20
  },
  {
    key: 't_strategy', name: '做T策略', stopLoss: -0.018, takeProfit: 0.028, trailingStart: 0.018, maxHoldDays: 2, exitMa: 5,
    minScore: 52, minVolumeRatio: 0.55, maxVolumeRatio: 2.2, minChange1: -0.035, maxChange1: 0.015, maxChange5: 0.12, minClosePosition: 0.28, maxUpperShadowRatio: 0.55,
    maFast: 5, maMid: 10, maSlow: 20, rsiLow: 34, rsiHigh: 60, kdjJMax: 55, pullbackPctMin: 0.008, pullbackPctMax: 0.06, nearMaPct: 0.03,
    candleBodyMax: 0.7, reboundMin: 0.004, volatilityMax: 0.03, lookbackDays: 10
  }
];

function withDefaults(model) {
  const defaults = SHORT_TERM_MODELS.find((item) => item.key === model?.key) || SHORT_TERM_MODELS[0];
  return { ...defaults, ...(model || {}) };
}

function commonMetrics(stock, klines, index, marketIndexes = []) {
  const latest = klines[index];
  const ma5 = ma(klines, index, 5);
  const ma10 = ma(klines, index, 10);
  const ma20 = ma(klines, index, 20);
  const ma60 = ma(klines, index, 60);
  const amount5 = avgAmount(klines, index, 5);
  const amount20 = avgAmount(klines, index, 20);
  const todayAmount = Number(latest.amount || latest.volume * latest.close * 100 || 0);
  const volumeRatio = amount5 ? todayAmount / amount5 : null;
  const volumeRatio20 = amount20 ? todayAmount / amount20 : null;
  const high10 = highest(klines, index, 10, 'close', true);
  const high20 = highest(klines, index, 20, 'close', true);
  const low20 = lowest(klines, index, 20, 'close', true);
  const shape = candleShape(latest);
  const change1 = change(klines, index, 1);
  const change5 = change(klines, index, 5);
  const change20 = change(klines, index, 20);
  const change60 = change(klines, index, 60);
  const rsi14 = rsi(klines, index, 14);
  const kdj9 = kdj(klines, index, 9);
  const atr14 = atr(klines, index, 14);
  const atrRatio = atr14 && latest.close ? atr14 / latest.close : null;
  const roc20 = roc(klines, index, 20);
  const slope20 = maSlope(klines, index, 20, 5);
  const volatility20 = volatility(klines, index, 20);
  const drawdown20 = lookbackDrawdown(klines, index, 20);
  const rsrs18 = rsrs(klines, index, 18);
  const marketState = buildMarketState(marketIndexes, latest.date);
  return {
    latest, ma5, ma10, ma20, ma60, amount20, volumeRatio, volumeRatio20, high10, high20, low20, shape, change1, change5, change20, change60,
    rsi14, kdj9, atr14, atrRatio, roc20, slope20, volatility20, drawdown20, rsrs18, marketState,
    aboveMa5: ma5 !== null && latest.close > ma5,
    aboveMa10: ma10 !== null && latest.close > ma10,
    aboveMa20: ma20 !== null && latest.close > ma20,
    aboveMa60: ma60 !== null && latest.close > ma60,
    trendUp: ma5 !== null && ma10 !== null && ma20 !== null && ma5 > ma10 && ma10 > ma20,
    mediumTrendUp: ma10 !== null && ma20 !== null && ma10 >= ma20,
    longTrendUp: ma20 !== null && ma60 !== null && ma20 >= ma60,
    breakout10: high10 !== null && latest.close > high10,
    breakout20: high20 !== null && latest.close > high20,
    nearMa5: ma5 !== null && latest.close >= ma5 * 0.985 && latest.close <= ma5 * 1.03,
    nearMa10: ma10 !== null && latest.close >= ma10 * 0.985 && latest.close <= ma10 * 1.035,
    nearMa20: ma20 !== null && latest.close >= ma20 * 0.975 && latest.close <= ma20 * 1.035,
    platformRange: high20 !== null && low20 !== null && low20 > 0 ? high20 / low20 - 1 : null,
    liquidEnough: amount20 !== null && amount20 >= 100000000,
    marketCapEnough: stock.marketCap === null || stock.marketCap === undefined || stock.marketCap >= 5000000000
  };
}

function inRange(value, min, max) {
  return value !== null && value !== undefined && value >= min && value <= max;
}

function volumeBandScore(volumeRatio) {
  if (volumeRatio === null || volumeRatio === undefined) return 0;
  if (volumeRatio >= 1.2 && volumeRatio < 1.5) return 8;
  if (volumeRatio >= 1.5 && volumeRatio <= 2.5) return 20;
  if (volumeRatio > 2.5 && volumeRatio <= 4) return 14;
  if (volumeRatio > 4) return -8;
  if (volumeRatio >= 0.65) return 6;
  return 0;
}

function hasRecentVolumeBullish(rows, index, days, ratio) {
  const start = Math.max(1, index - days + 1);
  for (let cursor = start; cursor <= index; cursor += 1) {
    const row = rows[cursor];
    const previous = rows[cursor - 1];
    const amount = Number(row.amount || row.volume * row.close * 100 || 0);
    const previousAmount = Number(previous.amount || previous.volume * previous.close * 100 || 0);
    if (row.close > row.open && previousAmount > 0 && amount / previousAmount >= ratio) return true;
  }
  return false;
}

function nearAnyMa(close, mas, pct) {
  return mas.some((value) => value !== null && Math.abs(close / value - 1) <= pct);
}

function evaluateSignal(stock, klines, index, inputModel, marketIndexes = []) {
  if (index < 30) return null;
  const model = withDefaults(inputModel);
  const m = commonMetrics(stock, klines, index, marketIndexes);
  if (!m.latest || m.change1 === null) return null;
  const marketBlocked = Boolean(m.marketState && !m.marketState.allowed);
  const overheated = m.change5 !== null && m.change5 > model.maxChange5;
  const upperShadowBad = m.shape.upperShadowRatio > model.maxUpperShadowRatio;
  const baseRisk = (!m.liquidEnough ? 25 : 0) + (!m.marketCapEnough ? 25 : 0) + (upperShadowBad ? 14 : 0) + (overheated ? 12 : 0) + (marketBlocked ? 30 : 0);
  let signalScore = 0;
  let qualified = false;
  const reasons = [];

  if (model.key === 'breakout') {
    signalScore = (m.aboveMa5 ? 10 : 0) + (m.aboveMa10 ? 8 : 0) + (m.aboveMa20 ? 6 : 0) + (m.breakout10 ? 12 : 0) + (m.breakout20 ? 14 : 0) + volumeBandScore(m.volumeRatio) + (m.change1 > 0 ? 8 : 0) + (m.shape.closePosition >= model.minClosePosition ? 10 : 0) - baseRisk;
    qualified = signalScore >= model.minScore && m.liquidEnough && m.marketCapEnough && m.aboveMa5 && m.aboveMa10 && m.breakout10 && inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) && inRange(m.change1, model.minChange1, model.maxChange1) && !overheated && !marketBlocked;
    if (m.breakout10) reasons.push('突破10日高点');
  }

  if (model.key === 'pullback') {
    signalScore = (m.mediumTrendUp ? 18 : 0) + (m.aboveMa20 ? 10 : 0) + (m.nearMa10 || m.nearMa5 ? 18 : 0) + (m.change20 > 0.04 ? 10 : 0) + (inRange(m.change1, model.minChange1, model.maxChange1) ? 10 : 0) + (inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) ? 12 : 0) + (m.shape.closePosition >= model.minClosePosition ? 8 : 0) - baseRisk;
    qualified = signalScore >= model.minScore && m.liquidEnough && m.marketCapEnough && m.mediumTrendUp && m.aboveMa20 && (m.nearMa10 || m.nearMa5) && inRange(m.change1, model.minChange1, model.maxChange1) && !overheated && !marketBlocked;
    if (m.nearMa10 || m.nearMa5) reasons.push('回踩均线附近');
  }

  if (model.key === 'acceleration') {
    signalScore = (m.trendUp ? 22 : 0) + (m.aboveMa5 && m.aboveMa10 ? 14 : 0) + (inRange(m.change1, model.minChange1, model.maxChange1) ? 14 : 0) + (inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) ? 16 : 0) + (m.shape.closePosition >= model.minClosePosition ? 10 : 0) + (m.breakout10 ? 8 : 0) - baseRisk;
    qualified = signalScore >= model.minScore && m.liquidEnough && m.marketCapEnough && m.trendUp && inRange(m.change1, model.minChange1, model.maxChange1) && inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) && m.shape.closePosition >= model.minClosePosition && !overheated && !marketBlocked;
    if (m.trendUp) reasons.push('均线多头');
  }

  if (model.key === 'platform') {
    signalScore = (m.platformRange !== null && m.platformRange <= model.maxPlatformRange ? 18 : 0) + (m.breakout20 ? 18 : 0) + (m.aboveMa10 && m.aboveMa20 ? 12 : 0) + (inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) ? 16 : 0) + (m.shape.closePosition >= model.minClosePosition ? 10 : 0) - baseRisk;
    qualified = signalScore >= model.minScore && m.liquidEnough && m.marketCapEnough && m.platformRange !== null && m.platformRange <= model.maxPlatformRange && m.breakout20 && m.aboveMa10 && m.aboveMa20 && inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) && m.shape.closePosition >= model.minClosePosition && !marketBlocked;
    if (m.breakout20) reasons.push('突破20日平台');
  }

  if (model.key === 'bowl_rebound') {
    const recentSpike = hasRecentVolumeBullish(klines, index, model.lookbackDays, model.volumeSpikeRatio);
    const shrinkVolume = m.volumeRatio20 !== null && m.volumeRatio20 <= model.shrinkVolumeMax;
    const nearSupport = nearAnyMa(m.latest.close, [m.ma10, m.ma20], model.nearMaPct);
    const kdjLow = m.kdj9 !== null && m.kdj9.j <= model.kdjJMax;
    const slopeOk = m.slope20 !== null && m.slope20 >= model.maSlopeMin;
    signalScore = (m.mediumTrendUp ? 16 : 0) + (slopeOk ? 12 : 0) + (nearSupport ? 16 : 0) + (recentSpike ? 14 : 0) + (shrinkVolume ? 10 : 0) + (kdjLow ? 10 : 0) + (inRange(m.change1, model.minChange1, model.maxChange1) ? 8 : 0) - baseRisk;
    qualified = signalScore >= model.minScore && m.liquidEnough && m.marketCapEnough && m.mediumTrendUp && slopeOk && nearSupport && recentSpike && shrinkVolume && kdjLow && inRange(m.change1, model.minChange1, model.maxChange1) && !overheated && !marketBlocked;
    if (nearSupport) reasons.push('缩量回踩均线');
    if (recentSpike) reasons.push('近期有放量阳线');
    if (kdjLow) reasons.push('KDJ低位反弹');
  }

  if (model.key === 'ma_rsrs_trend') {
    const highVol = m.atrRatio !== null && m.atrRatio > model.atrSwitch;
    const shortDays = highVol ? model.shortMaHighVol : model.shortMaLowVol;
    const longDays = highVol ? model.longMaHighVol : model.longMaLowVol;
    const shortMa = ma(klines, index, shortDays);
    const longMa = ma(klines, index, longDays);
    const maOrder = shortMa !== null && longMa !== null && m.latest.close > shortMa && shortMa > longMa;
    const rsiOk = inRange(m.rsi14, model.rsiMin, model.rsiMax);
    const rocOk = m.roc20 !== null && m.roc20 >= model.rocMin;
    const rsrsOk = m.rsrs18 !== null && m.rsrs18 >= model.rsrsMin;
    signalScore = (maOrder ? 22 : 0) + (rsiOk ? 12 : 0) + (rocOk ? 10 : 0) + (rsrsOk ? 12 : 0) + (inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) ? 10 : 0) + (m.shape.closePosition >= model.minClosePosition ? 8 : 0) - baseRisk;
    qualified = signalScore >= model.minScore && m.liquidEnough && m.marketCapEnough && maOrder && rsiOk && rocOk && rsrsOk && inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) && !overheated && !marketBlocked;
    if (maOrder) reasons.push(highVol ? '高波动MA10/20多头' : '低波动MA20/60多头');
    if (rsrsOk) reasons.push('RSRS趋势通过');
  }

  if (model.key === 'momentum_low_vol') {
    const momentumOk = m.change20 !== null && m.change20 >= model.momentum20Min && m.change60 !== null && m.change60 >= model.momentum60Min;
    const lowVolOk = m.volatility20 !== null && m.volatility20 <= model.maxVolatility20;
    const drawdownOk = m.drawdown20 !== null && m.drawdown20 >= model.maxDrawdownLookback;
    signalScore = (momentumOk ? 22 : 0) + (lowVolOk ? 14 : 0) + (drawdownOk ? 12 : 0) + (m.aboveMa20 ? 10 : 0) + (m.longTrendUp ? 10 : 0) + (inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) ? 8 : 0) - baseRisk;
    qualified = signalScore >= model.minScore && m.liquidEnough && m.marketCapEnough && momentumOk && lowVolOk && drawdownOk && m.aboveMa20 && m.longTrendUp && inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio) && !overheated && !marketBlocked;
    if (momentumOk) reasons.push('20/60日动量为正');
    if (lowVolOk) reasons.push('近20日低波动');
  }

  if (model.key === 't_strategy') {
    const fastMa = ma(klines, index, model.maFast || 5);
    const midMa = ma(klines, index, model.maMid || 10);
    const slowMa = ma(klines, index, model.maSlow || 20);
    const trendOk = fastMa !== null && midMa !== null && slowMa !== null && fastMa >= midMa && midMa >= slowMa && m.aboveMa20;
    const supportNear = nearAnyMa(m.latest.close, [fastMa, midMa, slowMa], model.nearMaPct);
    const pullbackOk = m.high10 !== null ? (m.high10 / m.latest.close - 1) >= model.pullbackPctMin && (m.high10 / m.latest.close - 1) <= model.pullbackPctMax : false;
    const reboundOk = m.change1 !== null && m.change1 >= model.reboundMin && m.change1 <= model.maxChange1;
    const rsiOk = inRange(m.rsi14, model.rsiLow, model.rsiHigh);
    const kdjOk = m.kdj9 !== null && m.kdj9.j <= model.kdjJMax;
    const candleOk = m.shape.closePosition >= model.minClosePosition && m.shape.upperShadowRatio <= model.maxUpperShadowRatio && m.shape.bodyRatio <= model.candleBodyMax;
    const volOk = inRange(m.volumeRatio, model.minVolumeRatio, model.maxVolumeRatio);
    const volatilityOk = m.volatility20 === null || m.volatility20 <= model.volatilityMax;
    signalScore = (trendOk ? 14 : 0) + (supportNear ? 10 : 0) + (pullbackOk ? 14 : 0) + (reboundOk ? 10 : 0) + (rsiOk ? 8 : 0) + (kdjOk ? 8 : 0) + (volOk ? 8 : 0) + (candleOk ? 6 : 0) + (volatilityOk ? 6 : 0) - baseRisk;
    qualified = signalScore >= model.minScore && m.liquidEnough && m.marketCapEnough && trendOk && supportNear && pullbackOk && reboundOk && rsiOk && kdjOk && volOk && candleOk && volatilityOk && !overheated && !marketBlocked;
    if (trendOk) reasons.push('均线多头');
    if (supportNear) reasons.push('贴近支撑位');
    if (pullbackOk) reasons.push('短线回撤到位');
    if (reboundOk) reasons.push('出现弱反弹');
    if (rsiOk) reasons.push('RSI处于可做T区间');
  }

  if (m.volumeRatio !== null) reasons.push('量能' + m.volumeRatio.toFixed(2) + '倍');
  if (m.rsi14 !== null) reasons.push('RSI' + m.rsi14.toFixed(1));
  if (marketBlocked) reasons.push('大盘环境弱，暂停开仓');
  if (!m.liquidEnough) reasons.push('成交额不足');
  if (!m.marketCapEnough) reasons.push('市值低于50亿');
  if (upperShadowBad) reasons.push('上影线偏长');
  if (overheated) reasons.push('短期涨幅过热');
  reasons.push('模型分' + signalScore.toFixed(1));

  return {
    code: stock.code,
    name: stock.name,
    modelKey: model.key,
    modelName: model.name,
    date: m.latest.date,
    close: m.latest.close,
    signalScore,
    qualified,
    reason: reasons.join('，'),
    metrics: m
  };
}

module.exports = { SHORT_TERM_MODELS, withDefaults, evaluateSignal };
