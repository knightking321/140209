const https = require('https');
const { stocks } = require('stock-api');

function requestJson(url, retryTimes = 3) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 20000 }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`HTTP ${response.statusCode}`));
          return;
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on('timeout', () => request.destroy(new Error('request timeout')));
    request.on('error', (error) => {
      if (retryTimes > 1) {
        setTimeout(() => requestJson(url, retryTimes - 1).then(resolve).catch(reject), 500);
        return;
      }
      reject(error);
    });
  });
}

function normalizeCode(input) {
  const text = String(input || '').trim().toUpperCase();
  if (/^(SH|SZ)\d{6}$/.test(text)) return text;
  const digits = text.replace(/\D/g, '');
  if (!/^\d{6}$/.test(digits)) return null;
  if (/^(60|68|50|51|52|56|58)/.test(digits)) return `SH${digits}`;
  if (/^(00|30|15|16|18)/.test(digits)) return `SZ${digits}`;
  return null;
}

function normalizeRows(rows) {
  return (rows || []).map((row) => {
    const date = row.date || row.day || row[0];
    const open = Number(row.open ?? row[1]);
    const close = Number(row.close ?? row[2]);
    const high = Number(row.high ?? row[3]);
    const low = Number(row.low ?? row[4]);
    const volume = Number(row.volume ?? row.vol ?? row[5] ?? 0);
    const amount = Number(row.amount ?? row[6] ?? volume * close * 100);
    return { date, open, high, low, close, volume, amount };
  }).filter((row) => row.date && Number.isFinite(row.close)).sort((a, b) => a.date.localeCompare(b.date));
}

async function fetchKlines(code, options = {}) {
  const normalized = normalizeCode(code) || code;
  const count = Number(options.count || 260);
  const period = options.period || 'day';
  const adjust = options.adjust || 'qfq';
  try {
    const rows = await stocks.auto.getKlines(normalized, { period, count, adjust });
    if (Array.isArray(rows) && rows.length) return normalizeRows(rows).slice(-count);
  } catch {}
  return fetchTencentKlines(normalized, { period, count, adjust });
}

async function fetchTencentKlines(code, options = {}) {
  const normalized = String(code).toLowerCase();
  const count = Number(options.count || 260);
  const period = options.period || 'day';
  const adjust = options.adjust || 'qfq';
  const url = `https://proxy.finance.qq.com/ifzqgtimg/appstock/app/fqkline/get?param=${normalized},${period},,,${count},${adjust}`;
  const result = await requestJson(url);
  const data = result?.data?.[normalized];
  const rows = data?.[`${adjust}${period}`] || data?.[period] || data?.qfqday || data?.day || [];
  return normalizeRows(rows).slice(-count);
}

async function fetchAshareSnapshot({ maxPages = 45, pageSize = 80 } = {}) {
  const rows = [];
  for (const node of ['sh_a', 'sz_a']) {
    for (let page = 1; page <= maxPages; page += 1) {
      const url = `https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=${page}&num=${pageSize}&sort=symbol&asc=1&node=${node}&symbol=&_s_r_a=page`;
      const pageRows = await requestJson(url, 2);
      if (!Array.isArray(pageRows) || !pageRows.length) break;
      rows.push(...pageRows);
      if (pageRows.length < pageSize) break;
    }
  }
  return rows.map((row) => {
    const symbol = String(row.symbol || '').toLowerCase();
    const prefix = symbol.startsWith('sh') ? 'SH' : symbol.startsWith('sz') ? 'SZ' : '';
    return {
      code: prefix ? `${prefix}${row.code}` : '',
      name: row.name,
      latestPrice: Number(row.trade),
      dailyChangePercent: Number(row.changepercent),
      amount: Number(row.amount),
      marketCap: Number(row.mktcap) * 10000,
      turnoverRatio: Number(row.turnoverratio)
    };
  }).filter((item) => /^(SH|SZ)\d{6}$/.test(item.code));
}

async function fetchMarketContext(count = 260) {
  const indexes = [
    { code: 'SH000001', name: '上证指数' },
    { code: 'SZ399001', name: '深证成指' },
    { code: 'SZ399006', name: '创业板指' }
  ];
  const result = [];
  for (const item of indexes) {
    const klines = await fetchKlines(item.code, { count }).catch(() => []);
    result.push({ ...item, klines });
  }
  return result;
}

module.exports = { normalizeCode, fetchKlines, fetchAshareSnapshot, fetchMarketContext };
