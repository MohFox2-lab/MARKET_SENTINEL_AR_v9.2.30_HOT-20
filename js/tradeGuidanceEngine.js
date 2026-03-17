function _tgNum(x){ const n = Number(x); return Number.isFinite(n) ? n : null; }
function _tgRound(x){ const n = Number(x); return Number.isFinite(n) ? Number(n.toFixed(2)) : null; }
function _tgClosenessSortAsc(current){ return (a,b)=>Math.abs(a-current)-Math.abs(b-current); }
function _tgUniqueSorted(values, current, dir){
  const clean = [...new Set(values.map(v=>_tgRound(v)).filter(v=>Number.isFinite(v)))];
  if(dir === 'UP') return clean.filter(v=>v>current).sort((a,b)=>a-b);
  if(dir === 'DOWN') return clean.filter(v=>v<current).sort((a,b)=>b-a);
  return clean.sort((a,b)=>a-b);
}
function _tgFindPeaksAndTroughs(rows, windowSize = 2){
  const peaks = [];
  const troughs = [];
  if(!Array.isArray(rows) || rows.length < (windowSize*2+1)) return { peaks, troughs };
  for(let i=windowSize;i<rows.length-windowSize;i++){
    const curHigh = _tgNum(rows[i]?.high);
    const curLow = _tgNum(rows[i]?.low);
    if(!Number.isFinite(curHigh) || !Number.isFinite(curLow)) continue;
    let isPeak = true;
    let isTrough = true;
    for(let j=1;j<=windowSize;j++){
      const prevHigh = _tgNum(rows[i-j]?.high), nextHigh = _tgNum(rows[i+j]?.high);
      const prevLow = _tgNum(rows[i-j]?.low), nextLow = _tgNum(rows[i+j]?.low);
      if(!(curHigh > prevHigh && curHigh > nextHigh)) isPeak = false;
      if(!(curLow < prevLow && curLow < nextLow)) isTrough = false;
      if(!isPeak && !isTrough) break;
    }
    if(isPeak) peaks.push({ index:i, price:curHigh, date:rows[i]?.date || null });
    if(isTrough) troughs.push({ index:i, price:curLow, date:rows[i]?.date || null });
  }
  return { peaks, troughs };
}

const tradeGuidanceEngine = {
  build(result){
    const decision = result?.decision || {};
    const ind = result?.indicators || {};
    const ctx = result?.context || {};
    const rows = Array.isArray(result?._rows) ? result._rows : [];
    const close = Number(ind.close || 0);
    const vwap = Number(ind.vwap || 0);
    const sma20 = Number(ctx.lastSma20 || 0);
    const sma200 = Number(ind.sma200 || ctx.lastSma200 || 0);
    const rsi = Number(ind.rsi || 0);
    const volRatio = Number(ind.volRatio || 0);
    const atr = Number(ind.atr || ctx.lastAtr || 0);
    const atrRatio = Number(ctx.atrRatio || 0);
    const bottom = Number(result?.bottomStrength?.score || 0);
    const sector = String(result?.sectorSync?.state || '').toUpperCase();
    const candleConf = Number(result?.candlestickSignals?.confidence || 0);
    const iceberg = !!(result?.iceberg?.found);
    const smart = String(result?.smartMoney?.state || '').toUpperCase();
    const regime = String(ctx.regime || '').toUpperCase();
    const highAlerts = (Array.isArray(result?.alerts) ? result.alerts : []).filter(a => String(a.level||'').toUpperCase() === 'HIGH').length;

    let probability = 0;
    if (smart === 'ACCUMULATION') probability += 24;
    if (iceberg) probability += 14;
    if (volRatio >= 1.3) probability += 12;
    if (candleConf >= 60) probability += 12;
    if (bottom >= 60) probability += 14;
    if (sector === 'STRONG' || sector === 'LEADING') probability += 10;
    if (regime === 'UPTREND') probability += 8;
    if (highAlerts === 0) probability += 5;
    if (smart === 'DISTRIBUTION') probability -= 16;
    if (regime === 'DOWNTREND') probability -= 12;
    if (highAlerts >= 2) probability -= 8;
    probability = Math.max(1, Math.min(99, Math.round(probability)));

    const decisionLabel = String(decision.label||'');
    const decisionTag = String(decision.tag||'').toUpperCase();
    const isLong = decisionTag.includes('OPPORTUNITY') || decisionLabel.includes('شراء') || decisionLabel.includes('دخول');
    const isExit = decisionLabel.includes('بيع') || decisionLabel.includes('تصريف') || decisionTag.includes('AVOID') || decisionTag.includes('HIGH_RISK');
    const direction = isLong ? 'UP' : (isExit ? 'DOWN' : (regime === 'DOWNTREND' ? 'DOWN' : 'UP'));

    const riskLevel = probability >= 75 ? 'منخفض' : (probability >= 55 ? 'متوسط' : 'مرتفع');

    const { peaks, troughs } = _tgFindPeaksAndTroughs(rows, 2);
    const peakLevels = _tgUniqueSorted(peaks.map(p=>p.price), close, 'UP');
    const troughLevelsAsc = [...new Set(troughs.map(t=>_tgRound(t.price)).filter(v=>Number.isFinite(v) && v<close))].sort((a,b)=>b-a); // الأقرب أسفل السعر أولاً
    const lastHigh = _tgNum(rows[rows.length-1]?.high) || close;
    const lastLow = _tgNum(rows[rows.length-1]?.low) || close;
    const step = atr > 0 ? atr : Math.max(close * 0.02, 0.01);

    let entryLabel = 'منطقة الدخول';
    let entryLow = _tgRound(close * 0.995);
    let entryHigh = _tgRound(close * 1.005);
    let target1 = null, target2 = null, target3 = null, stopLoss = null;
    let expectedWindow = (probability >= 70 && isLong) ? '3–7 أيام' : '1–5 أيام';
    let signal = 'WATCH';
    let note = 'المعطيات الحالية تحتاج متابعة قبل فتح صفقة جديدة.';

    if(isLong){
      // Entry near current price / support area
      const supportRef = Math.max(lastLow, Math.min(vwap || close, sma20 || close, close));
      entryLow = _tgRound(Math.min(close, supportRef));
      entryHigh = _tgRound(Math.max(close, supportRef));
      if(entryLow > entryHigh){ const t=entryLow; entryLow=entryHigh; entryHigh=t; }

      const buyTargets = peakLevels.slice(0,3);
      target1 = Number.isFinite(buyTargets[0]) ? buyTargets[0] : _tgRound(close + step*0.8);
      target2 = Number.isFinite(buyTargets[1]) ? buyTargets[1] : _tgRound(Math.max(target1 + step*0.8, close + step*1.6));
      target3 = Number.isFinite(buyTargets[2]) ? buyTargets[2] : _tgRound(Math.max(target2 + step*0.8, close + step*2.4));
      const nearestTrough = troughLevelsAsc[0];
      stopLoss = Number.isFinite(nearestTrough) ? _tgRound(nearestTrough) : _tgRound(Math.min(close - step*1.1, (vwap || close) * 0.985));
      signal = probability >= 75 ? 'LONG_SETUP_STRONG' : 'LONG_SETUP';
      note = probability >= 75
        ? 'الأهداف مبنية على أقرب القمم التاريخية فوق السعر الحالي مع وقف خسارة عند آخر قاع صحيح.'
        : 'خطة الشراء مبنية على أقرب القمم التاريخية، لكن تحتاج تأكيدًا إضافيًا من السعر والسيولة.';
    } else if(isExit){
      entryLabel = 'منطقة الخروج/التخفيف';
      entryLow = entryHigh = _tgRound(close);
      const downTargets = troughLevelsAsc.slice(0,3); // الأقرب ثم الأبعد أسفل السعر
      target1 = Number.isFinite(downTargets[0]) ? downTargets[0] : _tgRound(close - step*0.8);
      target2 = Number.isFinite(downTargets[1]) ? downTargets[1] : _tgRound(Math.min(target1 - step*0.8, close - step*1.6));
      target3 = Number.isFinite(downTargets[2]) ? downTargets[2] : _tgRound(Math.min(target2 - step*0.8, close - step*2.4));
      // وقف الخسارة للبيع = أعلى مقاومة/قمة قريبة فوق السعر
      const nearestPeakAbove = peakLevels[0];
      stopLoss = Number.isFinite(nearestPeakAbove) ? _tgRound(nearestPeakAbove) : _tgRound(Math.max(close + step*1.1, lastHigh + step*0.4));
      expectedWindow = '1–5 أيام';
      signal = 'EXIT_MANAGEMENT';
      note = 'الأهداف مبنية على أقرب القيعان التاريخية أسفل السعر الحالي، ووقف الحماية فوق أقرب مقاومة/قمة قريبة.';
      if ((sector === 'STRONG' || sector === 'LEADING') && (smart === 'ACCUMULATION' || regime === 'RANGE')) {
        note += ' السهم قوي داخل قطاعه، لكن التوقيت الحالي تصحيحي أو غير مؤكد.';
      }
    }

    if (rsi >= 75) note += ' RSI مرتفع نسبيًا؛ تجنب مطاردة السعر.';
    if (rsi <= 30 && isLong) note += ' السهم قريب من مناطق تشبع بيع وقد يعطي ارتدادًا أسرع.';

    const trendDirection = regime === 'UPTREND' ? 'صاعد' : regime === 'DOWNTREND' ? 'هابط' : regime === 'VOLATILE' ? 'متذبذب عالي' : 'عرضي';
    const volatilityLabel = atrRatio >= 0.05 ? 'عالي' : atrRatio >= 0.025 ? 'متوسط' : 'منخفض';

    return {
      status: 'ok',
      signal,
      probabilityScore: probability,
      riskLevel,
      expectedWindow,
      trendDirection,
      volatilityLabel,
      atr,
      entryLabel,
      entryZone: { low: entryLow, high: entryHigh },
      target1: { value: _tgRound(target1), label: 'الهدف الأول' },
      target2: { value: _tgRound(target2), label: 'الهدف الثاني' },
      target3: { value: _tgRound(target3), label: 'الهدف الثالث' },
      stopLoss: _tgRound(stopLoss),
      note
    };
  }
};
window.tradeGuidanceEngine = tradeGuidanceEngine;
window.marketSentinel.tradeGuidanceEngine = tradeGuidanceEngine;
