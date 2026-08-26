const $ = (selector) => document.querySelector(selector);

const STORAGE_KEY = 'strategyLab.customModels.v1';
const STRATEGY_SELECTION_KEY = 'strategyLab.selectedStrategies.v1';
const SIDEBAR_KEY = 'strategyLab.sidebarCollapsed.v1';
const DASHBOARD_CACHE_KEY = 'strategyLab.dashboardCache.v1';

const elements = {
  navs: document.querySelectorAll('.nav'),
  modelCards: $('#modelCards'),
  stockArea: $('#stockResultArea'),
  resultArea: $('#backtestResultArea'),
  compareArea: $('#compareResultArea'),
  dashboardArea: $('#dashboardResultArea'),
  loadStockDetailButton: $('#loadStockDetailButton'),
  stockSendBacktestButton: $('#stockSendBacktestButton'),
  refreshDashboardButton: $('#refreshDashboardButton'),
  quickDashboardButton: $('#quickDashboardButton'),
  runBacktestButton: $('#runBacktestButton'),
  runCompareButton: $('#runCompareButton'),
  openReportsButton: $('#openReportsButton'),
  sidebarToggle: $('#sidebarToggle'),
  strategySelectors: document.querySelectorAll('.strategy-selector')
};

const state = {
  defaultModels: [],
  customModels: [],
  lastPayload: null,
  dashboardPayload: null,
  stockDetailPayload: null,
  selectionCodes: [],
  selectedCandidateCode: '',
  dashboardFilterText: '',
  dashboardCollapsed: false,
  sidebarCollapsed: false
};

function readJson(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

const EDIT_FIELDS = [
  ['stopLoss', '止损', 'percent'],
  ['takeProfit', '止盈', 'percent'],
  ['trailingStart', '移动止盈启动', 'percent'],
  ['maxHoldDays', '最多持仓天数', 'number'],
  ['exitMa', '防守均线', 'number'],
  ['minScore', '最低信号分', 'number'],
  ['minVolumeRatio', '最小放量倍数', 'number'],
  ['maxVolumeRatio', '最大放量倍数', 'number'],
  ['minChange1', '最小当日涨幅', 'percent'],
  ['maxChange1', '最大当日涨幅', 'percent'],
  ['maxChange5', '最大5日涨幅', 'percent'],
  ['minClosePosition', '最低收盘位置', 'number'],
  ['maxUpperShadowRatio', '最大上影线', 'number'],
  ['maxPlatformRange', '最大平台振幅', 'percent'],
  ['maFast', '做T快均线', 'number'],
  ['maMid', '做T中均线', 'number'],
  ['maSlow', '做T慢均线', 'number'],
  ['rsiLow', 'RSI下限', 'number'],
  ['rsiHigh', 'RSI上限', 'number'],
  ['kdjJMax', 'KDJ J上限', 'number'],
  ['pullbackPctMin', '最小回撤幅度', 'percent'],
  ['pullbackPctMax', '最大回撤幅度', 'percent'],
  ['nearMaPct', '均线靠近阈值', 'percent'],
  ['candleBodyMax', 'K线实体上限', 'number'],
  ['reboundMin', '反弹最小幅度', 'percent'],
  ['volatilityMax', '波动率上限', 'percent']
];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

function formatNumber(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  return Number(value).toFixed(digits);
}

function formatPercent(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  const number = Number(value);
  return `<span class="${number >= 0 ? 'red' : 'green'}">${number >= 0 ? '+' : ''}${number.toFixed(2)}%</span>`;
}

function formatMoney(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  const number = Number(value);
  if (Math.abs(number) >= 100000000) return `${(number / 100000000).toFixed(2)}亿`;
  if (Math.abs(number) >= 10000) return `${(number / 10000).toFixed(2)}万`;
  return `${number.toFixed(2)}元`;
}

function formatDate(value) {
  if (!value) return '-';
  return String(value).replaceAll('-', '/');
}

function fieldToInputValue(value, type) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '';
  return type === 'percent' ? (Number(value) * 100).toFixed(2) : String(value);
}

function inputToFieldValue(value, type) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return type === 'percent' ? number / 100 : number;
}

function normalizeModel(model) {
  return {
    ...model,
    maxHoldDays: Math.max(1, Math.round(Number(model.maxHoldDays || 1))),
    exitMa: Math.max(2, Math.round(Number(model.exitMa || 5)))
  };
}

function getActiveModels() {
  return state.customModels.map(normalizeModel);
}

function loadStrategySelection(scope) {
  try {
    const saved = readJson(STRATEGY_SELECTION_KEY, {});
    if (Array.isArray(saved[scope]) && saved[scope].length) return saved[scope];
  } catch {}
  return state.customModels.map((model) => model.key);
}

function saveStrategySelection(scope, keys) {
  const saved = readJson(STRATEGY_SELECTION_KEY, {}) || {};
  saved[scope] = keys;
  writeJson(STRATEGY_SELECTION_KEY, saved);
}

function getSelectedModels(scope) {
  const selector = document.querySelector(`.strategy-selector[data-scope="${scope}"]`);
  const checkedKeys = Array.from(selector?.querySelectorAll('input[type="checkbox"]:checked') || []).map((input) => input.value);
  return getActiveModels().filter((model) => checkedKeys.includes(model.key));
}

function renderStrategySelectors() {
  elements.strategySelectors.forEach((selector) => {
    const scope = selector.dataset.scope;
    const selected = new Set(loadStrategySelection(scope));
    const chips = state.customModels.map((model) => `
      <label class="strategy-chip" title="${escapeHtml(model.name)}">
        <input type="checkbox" value="${escapeHtml(model.key)}" data-strategy-scope="${scope}" ${selected.has(model.key) ? 'checked' : ''} />
        <span>${escapeHtml(model.name)}</span>
        <small>${escapeHtml(model.key)}</small>
      </label>
    `).join('');
    selector.innerHTML = `
      <div class="strategy-actions">
        <button type="button" class="strategy-action" data-strategy-action="all" data-scope="${scope}">全选</button>
        <button type="button" class="strategy-action" data-strategy-action="none" data-scope="${scope}">清空</button>
      </div>
      ${chips}
    `;
  });
}

function saveModels() {
  writeJson(STORAGE_KEY, getActiveModels());
}

function loadModels() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (Array.isArray(saved) && saved.length) {
      state.customModels = state.defaultModels.map((model) => ({ ...model, ...(saved.find((item) => item.key === model.key) || {}) }));
      return;
    }
  } catch {}
  state.customModels = state.defaultModels.map((model) => ({ ...model }));
}

function loadSidebarState() {
  return readJson(SIDEBAR_KEY, false);
}

function saveSidebarState() {
  writeJson(SIDEBAR_KEY, state.sidebarCollapsed);
}

function loadDashboardCache() {
  const cache = readJson(DASHBOARD_CACHE_KEY, null);
  if (!cache || !cache.payload) return null;
  return cache;
}

function saveDashboardCache(payload) {
  writeJson(DASHBOARD_CACHE_KEY, {
    payload,
    selectionCodes: state.selectionCodes,
    selectedCandidateCode: state.selectedCandidateCode,
    dashboardFilterText: state.dashboardFilterText,
    dashboardCollapsed: state.dashboardCollapsed,
    savedAt: new Date().toISOString()
  });
}

function restoreDashboardCache() {
  const cache = loadDashboardCache();
  if (!cache) return false;
  state.dashboardPayload = cache.payload;
  state.selectionCodes = Array.isArray(cache.selectionCodes) ? cache.selectionCodes : [];
  state.selectedCandidateCode = cache.selectedCandidateCode || state.selectionCodes[0] || '';
  state.dashboardFilterText = cache.dashboardFilterText || '';
  state.dashboardCollapsed = Boolean(cache.dashboardCollapsed);
  if (elements.dashboardArea) elements.dashboardArea.innerHTML = renderDashboard(state.dashboardPayload);
  return true;
}

function applySidebarState() {
  document.body.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  if (elements.sidebarToggle) elements.sidebarToggle.textContent = state.sidebarCollapsed ? '展开侧栏' : '收起侧栏';
}

function toggleSidebar() {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  saveSidebarState();
  applySidebarState();
}

function navigate(view) {
  document.querySelectorAll('.view').forEach((item) => item.classList.toggle('active', item.id === view));
  elements.navs.forEach((item) => item.classList.toggle('active', item.dataset.view === view));
}

function findVisibleCandidates(payload) {
  const filterText = String(state.dashboardFilterText || '').trim().toLowerCase();
  return (payload?.candidates || []).filter((item) => {
    if (!filterText) return true;
    return [item.code, item.name, item.bestModel, item.models, item.level, item.reason].join(' ').toLowerCase().includes(filterText);
  });
}

function renderCandidateDetail(candidate) {
  if (!candidate) {
    return `
      <aside class="candidate-detail">
        <div class="empty-state"><b>暂无候选详情</b><p>刷新选股池后，点击左侧表格任意一行查看详情。</p></div>
      </aside>
    `;
  }
  return `
    <aside class="candidate-detail">
      <div class="code">${escapeHtml(candidate.code)}</div>
      <h3>${escapeHtml(candidate.name || candidate.code)}</h3>
      <span class="badge ${candidate.modelCount >= 2 ? 'ok' : candidate.modelCount === 1 ? 'watch' : 'no'}">${escapeHtml(candidate.level || '候选')}</span>
      <div class="detail-grid">
        <div class="detail-item"><span>最新价</span><strong>${formatNumber(candidate.latestPrice)}</strong></div>
        <div class="detail-item"><span>信号分</span><strong>${formatNumber(candidate.avgSignalScore ?? candidate.bestScore, 1)}</strong></div>
        <div class="detail-item"><span>模型命中</span><strong>${candidate.modelCount || 0}${candidate.watchCount ? ` / 观察${candidate.watchCount}` : ''}</strong></div>
        <div class="detail-item"><span>成交额</span><strong>${formatMoney(candidate.amount)}</strong></div>
        <div class="detail-item"><span>总市值</span><strong>${formatMoney(candidate.marketCap)}</strong></div>
        <div class="detail-item"><span>最佳模型</span><strong>${escapeHtml(candidate.bestModel || '-')}</strong></div>
      </div>
      <div class="reason-box"><b>模型理由</b><br />${escapeHtml(candidate.reason || candidate.models || '暂无理由')}</div>
      <div class="detail-actions">
        <button class="primary" data-send-candidate="${escapeHtml(candidate.code)}">送这只进交易回测</button>
        <button class="ghost" id="sendSelectionToTradeButton">送前10只候选进回测</button>
      </div>
    </aside>
  `;
}

function renderDashboard(payload) {
  if (!payload) return '<div class="loading">正在等待选股数据...</div>';
  const visibleCandidates = findVisibleCandidates(payload);
  if (!state.selectedCandidateCode || !visibleCandidates.some((item) => item.code === state.selectedCandidateCode)) {
    state.selectedCandidateCode = visibleCandidates[0]?.code || '';
  }
  const selectedCandidate = visibleCandidates.find((item) => item.code === state.selectedCandidateCode);
  const candidateRows = visibleCandidates.slice(0, 30).map((item, index) => `
    <tr class="clickable-row ${item.code === state.selectedCandidateCode ? 'selected' : ''}" data-candidate-code="${escapeHtml(item.code)}">
      <td class="rank-cell">${index + 1}</td>
      <td><b>${escapeHtml(item.code)}</b></td>
      <td>${escapeHtml(item.name)}</td>
      <td>${formatNumber(item.latestPrice)}</td>
      <td>${item.modelCount || 0}${item.watchCount ? ` / 观${item.watchCount}` : ''}</td>
      <td>${escapeHtml(item.bestModel || '-')}</td>
      <td>${formatNumber(item.avgSignalScore ?? item.bestScore, 1)}</td>
      <td>${formatMoney(item.amount)}</td>
      <td>${formatMoney(item.marketCap)}</td>
      <td><span class="badge ${item.modelCount >= 2 ? 'ok' : item.modelCount === 1 ? 'watch' : 'no'}">${escapeHtml(item.level || '-')}</span></td>
    </tr>
  `).join('');
  const modelRows = (payload.modelStats || []).slice(0, 8).map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${escapeHtml(item.modelName)}</td>
      <td>${item.tested || 0}</td>
      <td>${item.selected || 0}</td>
      <td>${formatNumber(item.selectedRate, 1)}%</td>
      <td>${formatNumber(item.avgScore, 1)}</td>
    </tr>
  `).join('');

  return `
    <div class="dashboard-shell">
      <div class="dashboard-main">
        <div class="summary">
          <article class="card"><span>扫描股票</span><strong>${payload.summary?.scannedCount || 0}</strong><p>已通过基础过滤</p></article>
          <article class="card"><span>今日候选</span><strong>${payload.summary?.candidateCount || 0}</strong><p>模型给出关注信号</p></article>
          <article class="card"><span>多模型共振</span><strong>${payload.summary?.consensusCount || 0}</strong><p>两个以上模型命中</p></article>
          <article class="card"><span>最高信号分</span><strong>${formatNumber(payload.summary?.bestScore, 1)}</strong><p>越高越值得跟踪</p></article>
        </div>
        <div class="dashboard-toolbar">
          <div class="dashboard-search">
            <input id="dashboardFilterInput" value="${escapeHtml(state.dashboardFilterText)}" placeholder="搜索代码 / 名称 / 策略 / 理由" />
            <button class="ghost" id="clearDashboardFilterButton">清空</button>
          </div>
          <div class="toolbar-actions">
            <button class="ghost" id="toggleDashboardListButton">${state.dashboardCollapsed ? '展开榜单' : '折叠榜单'}</button>
            <button class="primary" id="sendSelectionToTradeButton">前10只送入交易</button>
          </div>
        </div>
        <div class="table-wrap compact-table ${state.dashboardCollapsed ? 'collapsed' : ''}">
          <table class="compact-table">
            <thead><tr><th>#</th><th>代码</th><th>名称</th><th>最新价</th><th>命中</th><th>最佳模型</th><th>信号分</th><th>成交额</th><th>市值</th><th>级别</th></tr></thead>
            <tbody>${candidateRows || '<tr><td colspan="10">暂无候选，请放宽参数或增加扫描数量。</td></tr>'}</tbody>
          </table>
        </div>
        <div class="table-wrap compact-table" style="margin-top:12px">
          <table class="compact-table">
            <thead><tr><th>#</th><th>模型</th><th>测试数</th><th>命中数</th><th>命中率</th><th>平均分</th></tr></thead>
            <tbody>${modelRows || '<tr><td colspan="6">暂无模型统计</td></tr>'}</tbody>
          </table>
        </div>
      </div>
      ${renderCandidateDetail(selectedCandidate)}
    </div>
  `;
}

function renderResults(payload) {
  const rows = (payload.results || []).map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td><b>${escapeHtml(item.code)}</b></td>
      <td>${escapeHtml(item.stockName || item.name || '-')}</td>
      <td>${escapeHtml(item.modelName || '-')}</td>
      <td>${formatPercent(item.totalReturn)}</td>
      <td>${formatPercent(item.maxDrawdown)}</td>
      <td>${formatNumber(item.winRate, 1)}%</td>
      <td>${item.trades?.length || item.totalTrades || 0}</td>
      <td>${formatMoney(item.finalCapital)}</td>
      <td>${formatMoney(item.totalFee)}</td>
      <td><span class="badge ${item.quality?.passed ? 'ok' : 'no'}">${item.quality?.passed ? '通过' : '未通过'}</span></td>
      <td>${escapeHtml(item.quality?.reason || item.message || '-')}</td>
    </tr>
  `).join('');

  return `
    <div class="summary">
      <article class="card"><span>股票数</span><strong>${payload.summary?.stockCount || 0}</strong><p>本次输入样本</p></article>
      <article class="card"><span>模型结果</span><strong>${payload.summary?.resultCount || 0}</strong><p>股票 × 策略</p></article>
      <article class="card"><span>通过结果</span><strong>${payload.summary?.passedCount || 0}</strong><p>收益、回撤等达标</p></article>
      <article class="card"><span>最佳收益</span><strong>${formatPercent(payload.summary?.bestReturn)}</strong><p>仅供研究参考</p></article>
    </div>
    <div class="dashboard-toolbar">
      <div><h2>交易回测结果</h2><p>本次本金 ${formatMoney(payload.config?.initialCapital)}，手续费率 ${payload.config?.feeRate ?? '-'}，滑点 ${payload.config?.slippageRate ?? '-'}。</p></div>
      <button class="ghost" id="saveReportButton">保存 HTML 报告</button>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>#</th><th>代码</th><th>名称</th><th>模型</th><th>收益</th><th>最大回撤</th><th>胜率</th><th>交易</th><th>期末资金</th><th>手续费</th><th>状态</th><th>结论</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="12">暂无回测结果</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

function renderStockDetail(payload) {
  if (!payload) {
    return '<div class="loading">请输入股票代码后查询。</div>';
  }
  const candles = payload.candles || [];
  const recentRows = candles.slice(-12).map((row, index, array) => {
    const previous = array[index - 1] || row;
    const changePercent = previous.close ? (row.close / previous.close - 1) * 100 : 0;
    return `
      <tr>
        <td>${formatDate(row.date)}</td>
        <td>${formatNumber(row.open)}</td>
        <td>${formatNumber(row.high)}</td>
        <td>${formatNumber(row.low)}</td>
        <td>${formatNumber(row.close)}</td>
        <td>${formatPercent(changePercent)}</td>
        <td>${formatMoney(row.amount)}</td>
      </tr>
    `;
  }).join('');
  const indicator = payload.indicators || {};
  return `
    <div class="stock-shell">
      <div class="summary stock-metrics">
        <article class="card"><span>代码</span><strong>${escapeHtml(payload.code)}</strong><p>${escapeHtml(payload.name || '-')}</p></article>
        <article class="card"><span>最新价</span><strong>${formatNumber(payload.latestPrice)}</strong><p>${formatDate(payload.date)}</p></article>
        <article class="card"><span>日涨幅</span><strong>${formatPercent(payload.dailyChangePercent)}</strong><p>最新一根K线</p></article>
        <article class="card"><span>成交额</span><strong>${formatMoney(payload.amount)}</strong><p>${formatNumber(payload.turnoverRatio, 2)}%换手</p></article>
      </div>
      <div class="stock-meta">
        <span class="badge">开盘 ${formatNumber(payload.open)}</span>
        <span class="badge">最高 ${formatNumber(payload.high)}</span>
        <span class="badge">最低 ${formatNumber(payload.low)}</span>
        <span class="badge">总市值 ${formatMoney(payload.marketCap)}</span>
        <span class="badge">K线 ${payload.count || candles.length} 根</span>
      </div>
      <div class="stock-chart-panel">
        <canvas id="stockChart" class="stock-chart" width="1200" height="360"></canvas>
      </div>
      <div class="stock-info-grid">
        <article class="card"><span>MA5</span><strong>${formatNumber(indicator.ma5)}</strong></article>
        <article class="card"><span>MA10</span><strong>${formatNumber(indicator.ma10)}</strong></article>
        <article class="card"><span>MA20</span><strong>${formatNumber(indicator.ma20)}</strong></article>
        <article class="card"><span>MA60</span><strong>${formatNumber(indicator.ma60)}</strong></article>
        <article class="card"><span>RSI14</span><strong>${formatNumber(indicator.rsi14)}</strong></article>
        <article class="card"><span>KDJ J</span><strong>${formatNumber(indicator.kdj9?.j)}</strong></article>
      </div>
      <div class="stock-table-wrap">
        <table class="compact-table">
          <thead><tr><th>日期</th><th>开盘</th><th>最高</th><th>最低</th><th>收盘</th><th>涨幅</th><th>成交额</th></tr></thead>
          <tbody>${recentRows}</tbody>
        </table>
      </div>
    </div>
  `;
}

function drawStockChart(payload) {
  const canvas = $('#stockChart');
  if (!canvas || !payload?.candles?.length) return;
  const dpr = window.devicePixelRatio || 1;
  const cssWidth = canvas.clientWidth || 1200;
  const cssHeight = canvas.clientHeight || 360;
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  const candles = payload.candles.slice(-80);
  const highs = candles.map((row) => row.high);
  const lows = candles.map((row) => row.low);
  const maxPrice = Math.max(...highs);
  const minPrice = Math.min(...lows);
  const paddingX = 42;
  const paddingY = 18;
  const chartWidth = cssWidth - paddingX * 2;
  const chartHeight = cssHeight - paddingY * 2;
  const barWidth = chartWidth / candles.length;
  const priceToY = (price) => paddingY + (maxPrice - price) / Math.max(maxPrice - minPrice, 0.0001) * chartHeight;

  ctx.strokeStyle = '#e4e7ec';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const y = paddingY + chartHeight * i / 4;
    ctx.beginPath();
    ctx.moveTo(paddingX, y);
    ctx.lineTo(cssWidth - paddingX, y);
    ctx.stroke();
  }

  candles.forEach((row, index) => {
    const centerX = paddingX + barWidth * (index + 0.5);
    const openY = priceToY(row.open);
    const closeY = priceToY(row.close);
    const highY = priceToY(row.high);
    const lowY = priceToY(row.low);
    const up = row.close >= row.open;
    ctx.strokeStyle = up ? '#16a34a' : '#dc2626';
    ctx.fillStyle = up ? '#16a34a' : '#dc2626';
    ctx.beginPath();
    ctx.moveTo(centerX, highY);
    ctx.lineTo(centerX, lowY);
    ctx.stroke();
    const top = Math.min(openY, closeY);
    const height = Math.max(Math.abs(closeY - openY), 1);
    ctx.fillRect(centerX - Math.max(barWidth * 0.35, 2), top, Math.max(barWidth * 0.7, 3), height);
  });

  const seriesConfig = [
    { key: 'ma5', color: '#2563eb' },
    { key: 'ma10', color: '#f59e0b' },
    { key: 'ma20', color: '#8b5cf6' }
  ];
  seriesConfig.forEach(({ key, color }) => {
    const values = [];
    for (let i = 0; i < candles.length; i += 1) {
      const slice = candles.slice(Math.max(0, i + 1 - Number(key.replace('ma', ''))), i + 1);
      if (slice.length < Number(key.replace('ma', ''))) {
        values.push(null);
      } else {
        values.push(slice.reduce((sum, row) => sum + row.close, 0) / slice.length);
      }
    }
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    values.forEach((value, index) => {
      if (value === null) return;
      const x = paddingX + barWidth * (index + 0.5);
      const y = priceToY(value);
      if (index === 0 || values[index - 1] === null) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });

  const latest = candles[candles.length - 1];
  const latestY = priceToY(latest.close);
  ctx.fillStyle = '#111827';
  ctx.fillText(`最新 ${formatNumber(latest.close)}`, cssWidth - 160, latestY < 30 ? 30 : latestY);
}

function getDashboardRenderHost(eventTarget) {
  return eventTarget?.closest?.('#dashboardResultArea, #compareResultArea') || elements.dashboardArea;
}

function refreshRenderedDashboard(host) {
  const target = host || elements.dashboardArea;
  if (state.dashboardPayload && target) target.innerHTML = renderDashboard(state.dashboardPayload);
}

async function runBacktest() {
  const selectedModels = getSelectedModels('backtest');
  if (!selectedModels.length) {
    elements.resultArea.innerHTML = '<div class="loading">请至少选择一套交易策略。</div>';
    return;
  }
  elements.resultArea.innerHTML = '<div class="loading">正在回测，请稍等...</div>';
  elements.runBacktestButton.disabled = true;
  try {
    const payload = await window.strategyLab.tradeBacktest({
      codes: $('#codesInput').value,
      count: Number($('#countInput').value || 180),
      capital: Number($('#capitalInput').value || 10000),
      feeRate: Number($('#feeInput').value || 0.0001),
      slippage: Number($('#slippageInput').value || 0),
      models: selectedModels
    });
    state.lastPayload = payload;
    elements.resultArea.innerHTML = renderResults(payload);
  } catch (error) {
    elements.resultArea.innerHTML = `<div class="loading">回测失败：${escapeHtml(error.message)}</div>`;
  } finally {
    elements.runBacktestButton.disabled = false;
  }
}

async function runCompare() {
  const selectedModels = getSelectedModels('compare');
  if (!selectedModels.length) {
    elements.compareArea.innerHTML = '<div class="loading">请至少选择一套扫描策略。</div>';
    return;
  }
  elements.compareArea.innerHTML = '<div class="loading">正在扫描全市场，可先喝口水...</div>';
  elements.runCompareButton.disabled = true;
  try {
    const payload = await window.strategyLab.selectStocks({
      limit: Number($('#limitInput').value || 50),
      count: Number($('#compareCountInput').value || 180),
      capital: 10000,
      feeRate: 0.0001,
      slippage: 0,
      models: selectedModels
    });
    state.dashboardPayload = payload;
    state.selectionCodes = (payload.candidates || []).slice(0, 10).map((item) => item.code);
    state.selectedCandidateCode = state.selectionCodes[0] || '';
    saveDashboardCache(payload);
    elements.compareArea.innerHTML = renderDashboard(payload);
  } catch (error) {
    elements.compareArea.innerHTML = `<div class="loading">扫描失败：${escapeHtml(error.message)}</div>`;
  } finally {
    elements.runCompareButton.disabled = false;
  }
}

async function loadStockDetail() {
  const codeInput = $('#stockCodeInput');
  const countInput = $('#stockCountInput');
  const code = codeInput?.value || '';
  const count = Number(countInput?.value || 120);
  if (elements.stockArea) elements.stockArea.innerHTML = '<div class="loading">正在查询股票详情...</div>';
  try {
    const payload = await window.strategyLab.getStockDetail({ code, count });
    state.stockDetailPayload = payload;
    if (elements.stockArea) elements.stockArea.innerHTML = renderStockDetail(payload);
    drawStockChart(payload);
  } catch (error) {
    if (elements.stockArea) elements.stockArea.innerHTML = `<div class="loading">股票详情加载失败：${escapeHtml(error.message)}</div>`;
  }
}

async function loadDashboard() {
  if (elements.dashboardArea) elements.dashboardArea.innerHTML = '<div class="loading">正在刷新选股池...</div>';
  try {
    const payload = await window.strategyLab.selectStocks({
      limit: 30,
      count: Number($('#compareCountInput')?.value || 180),
      models: getActiveModels()
    });
    state.dashboardPayload = payload;
    state.selectionCodes = (payload.candidates || []).slice(0, 10).map((item) => item.code);
    state.selectedCandidateCode = state.selectionCodes[0] || '';
    saveDashboardCache(payload);
    if (elements.dashboardArea) elements.dashboardArea.innerHTML = renderDashboard(payload);
  } catch (error) {
    if (elements.dashboardArea) elements.dashboardArea.innerHTML = `<div class="loading">首页选股池加载失败：${escapeHtml(error.message)}</div>`;
  }
}

function sendSelectionToTrade(codes) {
  const targetCodes = Array.isArray(codes) && codes.length
    ? codes
    : (state.selectionCodes.length ? state.selectionCodes : (state.dashboardPayload?.candidates || []).slice(0, 10).map((item) => item.code));
  if (!targetCodes.length) {
    if (elements.dashboardArea) elements.dashboardArea.insertAdjacentHTML('afterbegin', '<div class="loading">当前没有可送入交易模块的候选股，请先刷新选股池。</div>');
    return;
  }
  const input = $('#codesInput');
  if (input) input.value = targetCodes.join(',');
  navigate('backtest');
}

async function saveReport() {
  if (!state.lastPayload) return;
  const output = await window.strategyLab.saveReport(state.lastPayload);
  await window.strategyLab.openPath(output);
}

function renderModelEditor() {
  if (!elements.modelCards) return;
  elements.modelCards.innerHTML = state.customModels.map((model) => {
    const fields = EDIT_FIELDS.filter(([field]) => model[field] !== undefined).map(([field, label, type]) => `
      <label class="param-field">
        <span>${label}</span>
        <input data-model-key="${escapeHtml(model.key)}" data-field="${field}" data-type="${type}" type="number" step="0.01" value="${fieldToInputValue(model[field], type)}" />
      </label>
    `).join('');
    return `
      <article class="card model-card editable-model">
        <div class="model-title-row">
          <div><h3>${escapeHtml(model.name)}</h3><p>${escapeHtml(model.key)}</p></div>
          <button class="ghost small-button" data-reset-model="${escapeHtml(model.key)}">恢复默认</button>
        </div>
        <div class="editor-grid">${fields}</div>
      </article>
    `;
  }).join('');
}

function updateModelFromInput(input) {
  const model = state.customModels.find((item) => item.key === input.dataset.modelKey);
  if (!model) return;
  const value = inputToFieldValue(input.value, input.dataset.type);
  if (value === null) return;
  model[input.dataset.field] = value;
  saveModels();
}

async function initModels() {
  state.sidebarCollapsed = loadSidebarState();
  applySidebarState();
  state.defaultModels = await window.strategyLab.getModels();
  loadModels();
  renderModelEditor();
  renderStrategySelectors();
  if (!restoreDashboardCache()) {
    loadDashboard();
  }
}

elements.navs.forEach((item) => item.addEventListener('click', () => {
  navigate(item.dataset.view);
  if (item.dataset.view === 'dashboard') loadDashboard();
}));

document.body.addEventListener('click', (event) => {
  const host = getDashboardRenderHost(event.target);
  if (event.target.id === 'runBacktestButton') { runBacktest(); return; }
  if (event.target.id === 'runCompareButton') { runCompare(); return; }
  if (event.target.id === 'loadStockDetailButton') { loadStockDetail(); return; }
  if (event.target.id === 'openReportsButton') { window.strategyLab.openReports(); return; }
  if (event.target.id === 'refreshDashboardButton') { loadDashboard(); return; }
  if (event.target.id === 'quickDashboardButton') { navigate('dashboard'); loadDashboard(); return; }
  if (event.target.id === 'sidebarToggle') { toggleSidebar(); return; }
  const row = event.target.closest('[data-candidate-code]');
  if (row) {
    state.selectedCandidateCode = row.dataset.candidateCode;
    refreshRenderedDashboard(host);
    if (state.dashboardPayload) saveDashboardCache(state.dashboardPayload);
  }
  const candidateCode = event.target.dataset.sendCandidate;
  if (candidateCode) sendSelectionToTrade([candidateCode]);
  if (event.target.id === 'saveReportButton') saveReport();
  if (event.target.id === 'sendSelectionToTradeButton') sendSelectionToTrade();
  if (event.target.id === 'toggleDashboardListButton') {
    state.dashboardCollapsed = !state.dashboardCollapsed;
    refreshRenderedDashboard(host);
    if (state.dashboardPayload) saveDashboardCache(state.dashboardPayload);
  }
  if (event.target.id === 'clearDashboardFilterButton') {
    state.dashboardFilterText = '';
    refreshRenderedDashboard(host);
    if (state.dashboardPayload) saveDashboardCache(state.dashboardPayload);
  }
  const strategyAction = event.target.dataset.strategyAction;
  if (strategyAction) {
    const scope = event.target.dataset.scope;
    const selector = document.querySelector(`.strategy-selector[data-scope="${scope}"]`);
    const checked = strategyAction === 'all';
    selector?.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = checked; });
    saveStrategySelection(scope, checked ? state.customModels.map((model) => model.key) : []);
  }
  const resetKey = event.target.dataset.resetModel;
  if (resetKey) {
    const defaults = state.defaultModels.find((item) => item.key === resetKey);
    const index = state.customModels.findIndex((item) => item.key === resetKey);
    if (defaults && index >= 0) {
      state.customModels[index] = { ...defaults };
      saveModels();
      renderModelEditor();
      renderStrategySelectors();
    }
  }
  if (event.target.id === 'resetAllModelsButton') {
    state.customModels = state.defaultModels.map((model) => ({ ...model }));
    saveModels();
    renderModelEditor();
    renderStrategySelectors();
  }
});

document.body.addEventListener('input', (event) => {
  if (event.target.matches('input[data-model-key]')) updateModelFromInput(event.target);
  if (event.target.matches('input[data-strategy-scope]')) {
    const scope = event.target.dataset.strategyScope;
    const selector = document.querySelector(`.strategy-selector[data-scope="${scope}"]`);
    const keys = Array.from(selector?.querySelectorAll('input[type="checkbox"]:checked') || []).map((input) => input.value);
    saveStrategySelection(scope, keys);
  }
  if (event.target.id === 'dashboardFilterInput') {
    state.dashboardFilterText = event.target.value || '';
    refreshRenderedDashboard(getDashboardRenderHost(event.target));
    if (state.dashboardPayload) saveDashboardCache(state.dashboardPayload);
  }
  if (event.target.id === 'stockSendBacktestButton') {
    const code = $('#stockCodeInput')?.value?.trim();
    if (code) {
      const input = $('#codesInput');
      if (input) input.value = code;
      navigate('backtest');
    }
  }
});

window.addEventListener('resize', () => {
  if (state.stockDetailPayload && $('#stockChart')) drawStockChart(state.stockDetailPayload);
});

initModels();
