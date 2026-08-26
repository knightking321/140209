const path = require('path');
const { fetchKlines, fetchAshareSnapshot, fetchMarketContext, normalizeCode } = require('./data/marketData');
const { SHORT_TERM_MODELS } = require('./strategies/shortTerm');
const { DEFAULT_CONFIG, backtestOneModel, qualityScore } = require('./backtest/engine');
const { writeHtmlReport } = require('./report/htmlReport');
const { enrichPayload } = require('./backtest/analysis');

function parseArgs(argv) {
  const args = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item.startsWith('--')) {
      const key = item.slice(2);
      const next = argv[index + 1];
      if (!next || next.startsWith('--')) args[key] = true;
      else {
        args[key] = next;
        index += 1;
      }
    } else args._.push(item);
  }
  return args;
}

function prefilter(stock) {
  if (!stock.name || /ST|退/.test(stock.name)) return false;
  if (!Number.isFinite(stock.latestPrice) || stock.latestPrice <= 2) return false;
  if (!Number.isFinite(stock.amount) || stock.amount < 100000000) return false;
  if (!Number.isFinite(stock.marketCap) || stock.marketCap < 5000000000) return false;
  return true;
}

async function runBacktest(args) {
  const codes = String(args.codes || args.code || '002532,603619,000933').split(',').map((item) => normalizeCode(item.trim())).filter(Boolean);
  const count = Number(args.count || 260);
  const config = { ...DEFAULT_CONFIG, initialCapital: Number(args.capital || 10000), feeRate: Number(args.feeRate || 0.0001), slippageRate: Number(args.slippage || 0) };
  const marketIndexes = await fetchMarketContext(count);
  const stockMap = new Map((args.stocks || []).map((stock) => [stock.code, stock]));
  const results = [];
  for (const code of codes) {
    const klines = await fetchKlines(code, { count });
    const meta = stockMap.get(code);
    const stock = { code, name: meta?.name || code, marketCap: meta?.marketCap ?? null };
    for (const model of SHORT_TERM_MODELS) {
      const result = backtestOneModel(stock, klines, model, marketIndexes, config);
      if (!result) continue;
      const quality = qualityScore(result);
      results.push({ ...result, quality, score: quality.score });
    }
  }
  const payload = enrichPayload({
    generatedAt: new Date().toISOString(),
    config,
    results,
    summary: {
      stockCount: codes.length,
      passedCount: results.filter((item) => item.quality.passed).length,
      bestReturn: null
    }
  });
  const output = path.resolve('reports', `backtest-${Date.now()}.html`);
  writeHtmlReport(payload, output);
  console.table(payload.results.slice(0, 12).map((item) => ({ code: item.code, model: item.modelName, resonance: `${item.consensusCount || 0}/${item.consensusLevel || '-'}`, return: item.totalReturn.toFixed(2), drawdown: item.maxDrawdown.toFixed(2), winRate: item.winRate.toFixed(1), trades: item.tradeCount, passed: item.quality.passed, reason: item.quality.reason })));
  console.log(`报告已生成：${output}`);
}

async function runCompare(args) {
  const limit = Number(args.limit || 30);
  const count = Number(args.count || 180);
  const snapshot = (await fetchAshareSnapshot()).filter(prefilter).sort((a, b) => b.amount - a.amount).slice(0, limit);
  const codes = snapshot.map((item) => item.code).join(',');
  await runBacktest({ ...args, codes, count, stocks: snapshot });
}

async function main() {
  const command = process.argv[2] || 'backtest';
  const args = parseArgs(process.argv.slice(3));
  if (command === 'backtest') return runBacktest(args);
  if (command === 'compare') return runCompare(args);
  console.log('用法：node src/cli.js backtest --codes 002532,603619 --count 260');
  console.log('用法：node src/cli.js compare --limit 50 --count 180');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
