function average(values) {
  const finite = values.filter((value) => Number.isFinite(value));
  if (!finite.length) return null;
  return finite.reduce((sum, value) => sum + value, 0) / finite.length;
}

function round(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return null;
  return Number(Number(value).toFixed(digits));
}

function safeScore(result) {
  const base = Number.isFinite(result.score) ? result.score : -100000 + result.totalReturn;
  const samplePenalty = result.tradeCount < 5 ? (5 - result.tradeCount) * 8 : 0;
  return base - samplePenalty;
}

function buildModelStats(results) {
  const buckets = new Map();
  for (const item of results) {
    const key = item.modelKey || item.modelName;
    if (!buckets.has(key)) {
      buckets.set(key, {
        modelKey: item.modelKey,
        modelName: item.modelName,
        count: 0,
        passedCount: 0,
        returns: [],
        drawdowns: [],
        winRates: [],
        trades: []
      });
    }
    const bucket = buckets.get(key);
    bucket.count += 1;
    if (item.quality?.passed) bucket.passedCount += 1;
    bucket.returns.push(item.totalReturn);
    bucket.drawdowns.push(item.maxDrawdown);
    bucket.winRates.push(item.winRate);
    bucket.trades.push(item.tradeCount);
  }
  return Array.from(buckets.values()).map((bucket) => ({
    modelKey: bucket.modelKey,
    modelName: bucket.modelName,
    count: bucket.count,
    passedCount: bucket.passedCount,
    passRate: round(bucket.passedCount / Math.max(bucket.count, 1) * 100, 1),
    avgReturn: round(average(bucket.returns), 2),
    avgDrawdown: round(average(bucket.drawdowns), 2),
    avgWinRate: round(average(bucket.winRates), 1),
    avgTrades: round(average(bucket.trades), 1),
    worstReturn: round(Math.min(...bucket.returns), 2),
    worstDrawdown: round(Math.min(...bucket.drawdowns), 2)
  })).sort((a, b) => {
    const scoreA = a.passRate * 1.2 + (a.avgReturn || 0) * 1.5 - Math.abs(a.avgDrawdown || 0) * 1.8 + (a.avgTrades || 0) * 0.6;
    const scoreB = b.passRate * 1.2 + (b.avgReturn || 0) * 1.5 - Math.abs(b.avgDrawdown || 0) * 1.8 + (b.avgTrades || 0) * 0.6;
    return scoreB - scoreA;
  });
}

function buildConsensus(results) {
  const buckets = new Map();
  for (const item of results) {
    if (!buckets.has(item.code)) {
      buckets.set(item.code, {
        code: item.code,
        name: item.name,
        allResults: [],
        passedResults: []
      });
    }
    const bucket = buckets.get(item.code);
    bucket.allResults.push(item);
    if (item.quality?.passed) bucket.passedResults.push(item);
  }

  return Array.from(buckets.values()).map((bucket) => {
    const passed = bucket.passedResults;
    const best = passed.length ? passed.slice().sort((a, b) => safeScore(b) - safeScore(a))[0] : bucket.allResults.slice().sort((a, b) => safeScore(b) - safeScore(a))[0];
    const avgReturn = average(passed.map((item) => item.totalReturn));
    const avgDrawdown = average(passed.map((item) => item.maxDrawdown));
    const avgWinRate = average(passed.map((item) => item.winRate));
    const totalTrades = passed.reduce((sum, item) => sum + item.tradeCount, 0);
    const worstDrawdown = passed.length ? Math.min(...passed.map((item) => item.maxDrawdown)) : null;
    const bestReturn = passed.length ? Math.max(...passed.map((item) => item.totalReturn)) : null;
    const returnDrawdownRatio = avgReturn !== null && avgDrawdown !== null ? avgReturn / Math.max(Math.abs(avgDrawdown), 0.5) : 0;
    const consensusScore = passed.length * 42 + (avgReturn || 0) * 1.4 + (bestReturn || 0) * 0.7 + (avgWinRate || 0) * 0.18 + returnDrawdownRatio * 9 + Math.min(totalTrades, 20) * 0.8 - Math.abs(worstDrawdown || 0) * 3.2;
    return {
      code: bucket.code,
      name: bucket.name,
      passedCount: passed.length,
      testedCount: bucket.allResults.length,
      models: passed.map((item) => item.modelName).join('、'),
      bestModel: best?.modelName || '-',
      bestReturn: round(bestReturn, 2),
      avgReturn: round(avgReturn, 2),
      avgDrawdown: round(avgDrawdown, 2),
      worstDrawdown: round(worstDrawdown, 2),
      avgWinRate: round(avgWinRate, 1),
      totalTrades,
      consensusScore: round(consensusScore, 2),
      level: passed.length >= 2 ? '共振候选' : passed.length === 1 ? '单策略观察' : '未通过'
    };
  }).sort((a, b) => b.consensusScore - a.consensusScore);
}

function attachConsensus(results, consensus) {
  const byCode = new Map(consensus.map((item) => [item.code, item]));
  return results.map((item) => {
    const info = byCode.get(item.code);
    return {
      ...item,
      consensusCount: info?.passedCount || 0,
      consensusLevel: info?.level || '未通过',
      consensusScore: info?.consensusScore || 0
    };
  });
}

function sortResults(results) {
  return results.sort((a, b) => {
    if ((b.consensusCount || 0) !== (a.consensusCount || 0)) return (b.consensusCount || 0) - (a.consensusCount || 0);
    if (Boolean(b.quality?.passed) !== Boolean(a.quality?.passed)) return Number(Boolean(b.quality?.passed)) - Number(Boolean(a.quality?.passed));
    const scoreA = safeScore(a) + (a.consensusScore || 0) * 0.35;
    const scoreB = safeScore(b) + (b.consensusScore || 0) * 0.35;
    return scoreB - scoreA;
  });
}

function enrichPayload(payload) {
  const modelStats = buildModelStats(payload.results);
  const consensus = buildConsensus(payload.results);
  const enrichedResults = sortResults(attachConsensus(payload.results, consensus));
  const consensusCandidates = consensus.filter((item) => item.passedCount >= 2);
  return {
    ...payload,
    results: enrichedResults,
    modelStats,
    consensus,
    summary: {
      ...payload.summary,
      resultCount: enrichedResults.length,
      passedCount: enrichedResults.filter((item) => item.quality?.passed).length,
      consensusCount: consensusCandidates.length,
      observationCount: consensus.filter((item) => item.passedCount === 1).length,
      bestReturn: enrichedResults[0]?.totalReturn ?? null,
      bestDrawdown: enrichedResults[0]?.maxDrawdown ?? null
    }
  };
}

module.exports = { average, round, buildModelStats, buildConsensus, enrichPayload };
