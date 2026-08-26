const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const { fetchKlines, fetchAshareSnapshot, fetchMarketContext, normalizeCode } = require('./data/marketData');
const { ma, rsi, kdj, atr, volatility } = require('./indicators/technical');
const { SHORT_TERM_MODELS, withDefaults, evaluateSignal } = require('./strategies/shortTerm');
const { DEFAULT_CONFIG, backtestOneModel, qualityScore } = require('./backtest/engine');
const { writeHtmlReport } = require('./report/htmlReport');
const { enrichPayload } = require('./backtest/analysis');

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1100,
    minHeight: 720,
    title: 'A股短线策略研究实验室',
    backgroundColor: '#f6f8fb',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'ui/index.html'));
}

function prefilter(stock) {
  if (!stock.name || /ST|退/.test(stock.name)) return false;
  if (!Number.isFinite(stock.latestPrice) || stock.latestPrice <= 2) return false;
  if (!Number.isFinite(stock.amount) || stock.amount < 100000000) return false;
  if (!Number.isFinite(stock.marketCap) || stock.marketCap < 5000000000) return false;
  return true;
}

function getStrategyModels(customModels) {
  if (!Array.isArray(customModels) || !customModels.length) return SHORT_TERM_MODELS;
  return customModels.map((item) => {
    const defaults = SHORT_TERM_MODELS.find((model) => model.key === item.key);
    return defaults ? withDefaults({ ...defaults, ...item }) : null;
  }).filter(Boolean);
}

function buildStockMap(stocks = []) {
  return new Map((stocks || []).map((stock) => [stock.code, stock]));
}

function buildKlineIndicators(klines, index) {
  const latest = klines[index];
  const previous = klines[index - 1] || latest;
  const change1 = previous ? latest.close / previous.close - 1 : null;
  const change5 = index >= 5 ? latest.close / klines[index - 5].close - 1 : null;
  const change20 = index >= 20 ? latest.close / klines[index - 20].close - 1 : null;
  const ma5 = ma(klines, index, 5);
  const ma10 = ma(klines, index, 10);
  const ma20 = ma(klines, index, 20);
  const ma60 = ma(klines, index, 60);
  const rsi14 = rsi(klines, index, 14);
  const kdj9 = kdj(klines, index, 9);
  const atr14 = atr(klines, index, 14);
  const volatility20 = volatility(klines, index, 20);
  const amount20 = index >= 19 ? klines.slice(index - 19, index + 1).reduce((sum, row) => sum + Number(row.amount || row.volume * row.close * 100 || 0), 0) / 20 : null;
  return { change1, change5, change20, ma5, ma10, ma20, ma60, rsi14, kdj9, atr14, volatility20, amount20 };
}

async function runBacktestForCodes(options = {}) {
  const codes = String(options.codes || '002532,603619,000933').split(',').map((item) => normalizeCode(item.trim())).filter(Boolean);
  const count = Number(options.count || 180);
  const config = {
    ...DEFAULT_CONFIG,
    initialCapital: Number(options.capital || 10000),
    feeRate: Number(options.feeRate || 0.0001),
    slippageRate: Number(options.slippage || 0)
  };
  const [marketIndexes, snapshot] = await Promise.all([
    fetchMarketContext(Math.max(count, 220)),
    fetchAshareSnapshot().catch(() => [])
  ]);
  const models = getStrategyModels(options.models);
  const stockMap = new Map(snapshot.map((stock) => [stock.code, stock]));
  const results = [];
  for (const code of codes) {
    const klines = await fetchKlines(code, { count });
    const meta = stockMap.get(code);
    const stock = { code, name: meta?.name || code, marketCap: meta?.marketCap ?? null };
    for (const model of models) {
      const result = backtestOneModel(stock, klines, model, marketIndexes, config);
      if (!result) continue;
      const quality = qualityScore(result);
      results.push({ ...result, stockName: stock.name, quality, score: quality.score });
    }
  }
  return enrichPayload({
    generatedAt: new Date().toISOString(),
    config,
    results,
    summary: {
      stockCount: codes.length,
      resultCount: results.length,
      passedCount: results.filter((item) => item.quality.passed).length,
      bestReturn: null,
      bestDrawdown: null
    }
  });
}

async function runStockDetail(options = {}) {
  const code = normalizeCode(options.code || options.symbol || options.stockCode);
  if (!code) throw new Error('请输入有效股票代码');
  const count = Number(options.count || 120);
  const snapshot = await fetchAshareSnapshot().catch(() => []);
  const meta = snapshot.find((item) => item.code === code) || { code, name: code };
  const klines = await fetchKlines(code, { count }).catch(() => []);
  if (!klines.length) throw new Error('未获取到该股票的K线数据');
  const index = klines.length - 1;
  const latest = klines[index];
  const previous = klines[index - 1] || latest;
  const indicators = buildKlineIndicators(klines, index);
  return {
    generatedAt: new Date().toISOString(),
    code,
    name: meta.name || code,
    latestPrice: latest.close,
    open: latest.open,
    high: latest.high,
    low: latest.low,
    close: latest.close,
    amount: meta.amount ?? latest.amount ?? null,
    marketCap: meta.marketCap ?? null,
    turnoverRatio: meta.turnoverRatio ?? null,
    dailyChangePercent: meta.dailyChangePercent ?? (previous.close ? (latest.close / previous.close - 1) * 100 : null),
    volume: latest.volume,
    date: latest.date,
    count: klines.length,
    candles: klines,
    indicators
  };
}

async function runSelection(options = {}) {
  const limit = Number(options.limit || 50);
  const count = Number(options.count || 180);
  const snapshot = (await fetchAshareSnapshot()).filter(prefilter).sort((a, b) => b.amount - a.amount).slice(0, limit);
  const marketIndexes = await fetchMarketContext(Math.max(count, 220));
  const models = getStrategyModels(options.models);
  const candidates = [];
  const stats = new Map(models.map((model) => [model.key, { modelKey: model.key, modelName: model.name, tested: 0, selected: 0, scores: [] }]));

  for (const stock of snapshot) {
    const klines = await fetchKlines(stock.code, { count }).catch(() => []);
    if (!klines || klines.length < 70) continue;
    const index = klines.length - 1;
    const signals = [];
    const watchSignals = [];
    for (const model of models) {
      const signal = evaluateSignal(stock, klines, index, model, marketIndexes);
      const bucket = stats.get(model.key);
      if (bucket) bucket.tested += 1;
      if (!signal) continue;
      if (bucket && Number.isFinite(signal.signalScore)) bucket.scores.push(signal.signalScore);
      if (signal.qualified) {
        if (bucket) bucket.selected += 1;
        signals.push(signal);
      } else if (Number.isFinite(signal.signalScore) && signal.signalScore >= Number(model.minScore || 60) - 8) {
        watchSignals.push(signal);
      }
    }
    const displaySignals = signals.length ? signals : watchSignals.slice(0, 2);
    if (!displaySignals.length) continue;
    const latest = klines[index];
    const avgSignalScore = displaySignals.reduce((sum, item) => sum + item.signalScore, 0) / displaySignals.length;
    const bestSignal = displaySignals.slice().sort((a, b) => b.signalScore - a.signalScore)[0];
    candidates.push({
      code: stock.code,
      name: stock.name || stock.code,
      latestPrice: latest.close,
      amount: stock.amount,
      marketCap: stock.marketCap,
      modelCount: signals.length,
      watchCount: watchSignals.length,
      models: displaySignals.map((item) => item.modelName).join('、'),
      bestModel: bestSignal.modelName,
      bestScore: bestSignal.signalScore,
      avgSignalScore,
      reason: displaySignals.map((item) => `${item.modelName}：${item.reason}`).join('；'),
      level: signals.length >= 2 ? '多策略共振' : signals.length === 1 ? '单策略候选' : '观察候选'
    });
  }

  candidates.sort((a, b) => {
    if (b.modelCount !== a.modelCount) return b.modelCount - a.modelCount;
    if (b.avgSignalScore !== a.avgSignalScore) return b.avgSignalScore - a.avgSignalScore;
    return (b.amount || 0) - (a.amount || 0);
  });

  const modelStats = Array.from(stats.values()).map((item) => ({
    ...item,
    selectedRate: item.tested ? item.selected / item.tested * 100 : 0,
    avgScore: item.scores.length ? item.scores.reduce((sum, value) => sum + value, 0) / item.scores.length : 0
  })).sort((a, b) => b.selectedRate - a.selectedRate || b.avgScore - a.avgScore);

  return {
    generatedAt: new Date().toISOString(),
    type: 'selection',
    config: { limit, count },
    candidates,
    modelStats,
    consensus: candidates.map((item) => ({
      code: item.code,
      name: item.name,
      passedCount: item.modelCount,
      testedCount: models.length,
      bestModel: item.bestModel,
      bestReturn: null,
      avgReturn: null,
      avgDrawdown: null,
      avgWinRate: null,
      totalTrades: 0,
      consensusScore: item.avgSignalScore,
      level: item.level,
      models: item.models
    })),
    summary: {
      stockCount: snapshot.length,
      scannedCount: snapshot.length,
      candidateCount: candidates.length,
      consensusCount: candidates.filter((item) => item.modelCount >= 2).length,
      observationCount: candidates.filter((item) => item.modelCount <= 1).length,
      modelCount: models.length,
      resultCount: candidates.length,
      passedCount: candidates.length,
      bestScore: candidates[0]?.avgSignalScore ?? null,
      bestReturn: null,
      bestDrawdown: null
    }
  };
}

async function runMarketCompare(options = {}) {
  return runSelection(options);
}

ipcMain.handle('lab:models', () => SHORT_TERM_MODELS);
ipcMain.handle('lab:trade', (_event, options) => runBacktestForCodes(options));
ipcMain.handle('lab:stock-detail', (_event, options) => runStockDetail(options));
ipcMain.handle('lab:select', (_event, options) => runSelection(options));
ipcMain.handle('lab:backtest', (_event, options) => runBacktestForCodes(options));
ipcMain.handle('lab:compare', (_event, options) => runSelection(options));
ipcMain.handle('lab:dashboard', (_event, options) => runSelection({ limit: Number(options?.limit || 30), count: Number(options?.count || 180), models: options?.models }));
ipcMain.handle('lab:save-report', async (_event, payload) => {
  const output = path.resolve(app.getPath('userData'), 'reports', `strategy-report-${Date.now()}.html`);
  writeHtmlReport(payload, output);
  return output;
});
ipcMain.handle('lab:open-path', async (_event, targetPath) => shell.openPath(targetPath));
ipcMain.handle('lab:open-reports', async () => shell.openPath(path.resolve(app.getPath('userData'), 'reports')));

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
