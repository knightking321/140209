const { ma, rsi, maxDrawdown } = require('../indicators/technical');
const { evaluateSignal } = require('../strategies/shortTerm');

const DEFAULT_CONFIG = {
  initialCapital: 10000,
  feeRate: 0.0001,
  lotSize: 100,
  slippageRate: 0
};

function buyPlan(price, capital, config) {
  const executionPrice = price * (1 + config.slippageRate);
  const shares = Math.floor(capital / (executionPrice * (1 + config.feeRate)) / config.lotSize) * config.lotSize;
  if (shares < config.lotSize) return null;
  const amount = shares * executionPrice;
  const fee = amount * config.feeRate;
  return { shares, price: executionPrice, amount, fee, cashLeft: capital - amount - fee };
}

function backtestOneModel(stock, klines, model, marketIndexes = [], config = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  if (!klines || klines.length < 45) return null;
  let cash = cfg.initialCapital;
  let position = null;
  let totalFees = 0;
  const curve = [];
  const trades = [];
  const returns = [];
  const holdDays = [];

  function sell(row, reason) {
    const price = row.close * (1 - cfg.slippageRate);
    const amount = position.shares * price;
    const fee = amount * cfg.feeRate;
    const finalCash = position.cashLeft + amount - fee;
    const profit = finalCash - position.entryCapital;
    const returnPct = profit / position.entryCapital * 100;
    totalFees += fee;
    cash = finalCash;
    returns.push(returnPct);
    holdDays.push(position.holdDays);
    trades.push({ date: row.date, action: '卖出', reason: `${reason}，收益${returnPct.toFixed(2)}%，手续费${fee.toFixed(2)}元` });
    position = null;
  }

  for (let index = 30; index < klines.length - 1; index += 1) {
    const today = klines[index];
    if (position) {
      position.holdDays = index - position.entryIndex;
      const ret = today.close / position.entryPrice - 1;
      position.maxReturn = Math.max(position.maxReturn || ret, ret);
      const exitMaValue = model.exitMa ? ma(klines, index, model.exitMa) : null;
      const rsi14 = rsi(klines, index, 14);
      const previousRsi14 = rsi(klines, index - 1, 14);
      let exit = '';
      if (ret <= model.stopLoss) exit = '固定止损';
      if (!exit && exitMaValue !== null && today.close < exitMaValue) exit = '跌破防守均线';
      if (!exit && ret >= model.takeProfit) exit = '达到止盈';
      if (!exit && position.maxReturn >= model.trailingStart && position.maxReturn - ret >= 0.018) exit = '盈利回落移动止盈';
      if (!exit && model.key === 'ma_rsrs_trend' && rsi14 !== null && previousRsi14 !== null && previousRsi14 > 72 && rsi14 < previousRsi14 - 4) exit = 'RSI超买回落';
      if (!exit && position.holdDays >= model.maxHoldDays) exit = '持仓超时';
      if (exit) sell(today, exit);
    }

    if (!position) {
      const signal = evaluateSignal(stock, klines, index, model, marketIndexes);
      if (signal?.qualified) {
        const next = klines[index + 1];
        const plan = buyPlan(next.open || next.close, cash, cfg);
        if (plan) {
          totalFees += plan.fee;
          position = { entryPrice: plan.price, entryIndex: index + 1, entryCapital: cash, shares: plan.shares, cashLeft: plan.cashLeft, holdDays: 0, maxReturn: 0 };
          trades.push({ date: next.date, action: '买入', reason: `${model.name}，${signal.reason}，买入${plan.shares}股，手续费${plan.fee.toFixed(2)}元` });
        }
      }
    }

    const equity = position ? (position.cashLeft + position.shares * today.close * (1 - cfg.feeRate)) / cfg.initialCapital : cash / cfg.initialCapital;
    curve.push({ date: today.date, equity });
  }

  if (position) sell(klines[klines.length - 1], '回测结束平仓');

  const wins = returns.filter((value) => value > 0).length;
  return {
    code: stock.code,
    name: stock.name,
    modelKey: model.key,
    modelName: model.name,
    firstDate: curve[0]?.date || '-',
    lastDate: curve[curve.length - 1]?.date || '-',
    initialCapital: cfg.initialCapital,
    finalCapital: cash,
    totalFees,
    totalReturn: (cash / cfg.initialCapital - 1) * 100,
    maxDrawdown: maxDrawdown(curve),
    tradeCount: returns.length,
    noTradeReason: returns.length ? '' : '没有出现符合模型条件的买点',
    winRate: returns.length ? wins / returns.length * 100 : 0,
    averageReturn: returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : 0,
    averageHoldDays: holdDays.length ? holdDays.reduce((sum, value) => sum + value, 0) / holdDays.length : 0,
    curve,
    trades
  };
}

function qualityScore(result) {
  if (!result || result.tradeCount < 3) return { passed: false, score: -Infinity, reason: '交易少于3笔，仅观察' };
  if (result.totalReturn <= 1) return { passed: false, score: -Infinity, reason: '扣费后收益不足1%' };
  if (result.maxDrawdown < -7.5) return { passed: false, score: -Infinity, reason: '最大回撤超过7.5%' };
  if (result.winRate < 50) return { passed: false, score: -Infinity, reason: '胜率低于50%' };
  if (result.averageReturn <= 0.2) return { passed: false, score: -Infinity, reason: '单笔平均收益过低' };
  const drawdownAbs = Math.max(Math.abs(result.maxDrawdown), 0.5);
  const returnDrawdownRatio = result.totalReturn / drawdownAbs;
  const sampleReliability = Math.min(result.tradeCount / 6, 1);
  const score = result.totalReturn * 0.7 + result.winRate * 0.18 + result.averageReturn * 7 + returnDrawdownRatio * 8 + sampleReliability * 10 - drawdownAbs * 3 + Math.min(result.tradeCount, 12) * 0.7;
  return { passed: true, score, reason: result.tradeCount < 5 ? '通过（样本偏少）' : '通过' };
}

module.exports = { DEFAULT_CONFIG, backtestOneModel, qualityScore };
