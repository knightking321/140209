const fs = require('fs');
const path = require('path');

function fmt(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  return Number(value).toFixed(digits);
}

function pct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  const number = Number(value);
  return `<span class="${number >= 0 ? 'red' : 'green'}">${number >= 0 ? '+' : ''}${number.toFixed(2)}%</span>`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function writeHtmlReport(payload, outputFile) {
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  const consensusRows = (payload.consensus || []).slice(0, 30).map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${escapeHtml(item.code)}</td>
      <td>${escapeHtml(item.name)}</td>
      <td>${item.passedCount}</td>
      <td>${item.testedCount}</td>
      <td>${escapeHtml(item.bestModel)}</td>
      <td>${fmt(item.bestReturn)}%</td>
      <td>${fmt(item.avgReturn)}%</td>
      <td>${fmt(item.avgDrawdown)}%</td>
      <td>${fmt(item.avgWinRate, 1)}%</td>
      <td>${item.totalTrades}</td>
      <td>${fmt(item.consensusScore)}</td>
      <td>${escapeHtml(item.level)}</td>
      <td>${escapeHtml(item.models)}</td>
    </tr>`).join('');

  const modelRows = (payload.modelStats || []).map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${escapeHtml(item.modelName)}</td>
      <td>${item.count}</td>
      <td>${item.passedCount}</td>
      <td>${fmt(item.passRate, 1)}%</td>
      <td>${fmt(item.avgReturn)}%</td>
      <td>${fmt(item.avgDrawdown)}%</td>
      <td>${fmt(item.avgWinRate, 1)}%</td>
      <td>${fmt(item.avgTrades, 1)}</td>
      <td>${fmt(item.worstReturn)}%</td>
      <td>${fmt(item.worstDrawdown)}%</td>
    </tr>`).join('');

  const rows = (payload.results || []).map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${escapeHtml(item.code)}</td>
      <td>${escapeHtml(item.stockName || item.name || '')}</td>
      <td>${escapeHtml(item.modelName)}</td>
      <td>${item.consensusCount || 0}</td>
      <td>${escapeHtml(item.consensusLevel || '-')}</td>
      <td>${pct(item.totalReturn)}</td>
      <td>${pct(item.maxDrawdown)}</td>
      <td>${pct(item.winRate)}</td>
      <td>${item.tradeCount}</td>
      <td>${fmt(item.finalCapital)}?</td>
      <td>${fmt(item.totalFees)}?</td>
      <td>${escapeHtml(item.quality?.reason || '-')}</td>
    </tr>`).join('');

  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<title>????????</title>
<style>
body{font-family:Segoe UI,Microsoft YaHei,sans-serif;margin:28px;color:#172033;background:#f6f8fb}h1{margin-bottom:6px}.meta{color:#667085;margin-bottom:20px}.cards{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;margin:16px 0}.card{background:white;border:1px solid #e4e7ec;border-radius:14px;padding:16px}.card span{display:block;color:#667085}.card strong{font-size:24px}section{margin-top:18px}table{width:100%;border-collapse:collapse;background:white;border-radius:14px;overflow:hidden}th,td{padding:12px;border-bottom:1px solid #eaecf0;text-align:left;vertical-align:top}th{background:#f2f4f7}.red{color:#d92d20;font-weight:700}.green{color:#039855;font-weight:700}.small{font-size:13px;color:#667085}.section-title{display:flex;justify-content:space-between;align-items:end;gap:12px;margin:8px 0 12px}
</style></head><body>
<h1>????????</h1>
<div class="meta">?????${new Date().toLocaleString('zh-CN')}????${payload.config.initialCapital}???????${(payload.config.feeRate * 10000).toFixed(2)}????${(payload.config.slippageRate * 100).toFixed(2)}%</div>
<div class="cards">
  <div class="card"><span>?????</span><strong>${payload.summary.stockCount || 0}</strong></div>
  <div class="card"><span>?????</span><strong>${payload.summary.resultCount || 0}</strong></div>
  <div class="card"><span>?????</span><strong>${payload.summary.passedCount || 0}</strong></div>
  <div class="card"><span>????</span><strong>${payload.summary.consensusCount || 0}</strong></div>
  <div class="card"><span>????</span><strong>${payload.summary.observationCount || 0}</strong></div>
  <div class="card"><span>????</span><strong>${pct(payload.summary.bestReturn)}</strong></div>
</div>
<section>
  <div class="section-title"><h2>?????</h2><span class="small">?????????????????????</span></div>
  <table><thead><tr><th>#</th><th>??</th><th>??</th><th>?????</th><th>?????</th><th>????</th><th>????</th><th>????</th><th>????</th><th>????</th><th>???</th><th>???</th><th>??</th><th>????</th></tr></thead><tbody>${consensusRows || '<tr><td colspan="14">??????</td></tr>'}</tbody></table>
</section>
<section>
  <div class="section-title"><h2>??????</h2><span class="small">????????????????????</span></div>
  <table><thead><tr><th>#</th><th>??</th><th>??</th><th>??</th><th>???</th><th>????</th><th>????</th><th>????</th><th>????</th><th>????</th><th>????</th></tr></thead><tbody>${modelRows || '<tr><td colspan="11">????</td></tr>'}</tbody></table>
</section>
<section>
  <div class="section-title"><h2>????</h2><span class="small">?????????????</span></div>
  <table><thead><tr><th>#</th><th>??</th><th>??</th><th>??</th><th>???</th><th>??</th><th>??</th><th>????</th><th>??</th><th>??</th><th>????</th><th>???</th><th>??</th></tr></thead><tbody>${rows || '<tr><td colspan="13">????</td></tr>'}</tbody></table>
</section>
<p class="small">???????????????????????????????????????</p>
</body></html>`;
  fs.writeFileSync(outputFile, '﻿' + html, 'utf8');
  return outputFile;
}

module.exports = { writeHtmlReport };
