const sectorSyncLiteEngine = {
  loadSectorReferences(){
    try { return JSON.parse(localStorage.getItem('MS_SECTOR_REFERENCES') || '{}') || {}; } catch(e){ return {}; }
  },

  computeStockPerformance(rows = []){
    if (!Array.isArray(rows) || rows.length < 2) return null;
    const sorted = rows.slice().sort((a,b)=> new Date(a.date) - new Date(b.date));
    const last = sorted[sorted.length - 1];
    const prev = sorted[sorted.length - 2];
    const look = sorted[Math.max(0, sorted.length - 21)];
    const close = Number(last.close || 0);
    const prevClose = Number(prev.close || 0);
    const lookClose = Number(look.close || 0);
    if (!Number.isFinite(close) || !Number.isFinite(prevClose) || prevClose === 0) return null;
    const dailyChangePct = ((close - prevClose) / prevClose) * 100;
    const periodChangePct = (Number.isFinite(lookClose) && lookClose !== 0)
      ? ((close - lookClose) / lookClose) * 100
      : dailyChangePct;
    return { dailyChangePct, periodChangePct, latestClose: close };
  },

  analyze(input = {}) {
    const symbol = String(input.symbol || '').trim().toUpperCase();
    const context = input.context || {};
    const indicators = input.indicators || {};
    const smartMoney = input.smartMoney || {};
    const heat = input.sectorHeatmap || null;
    const sectorContext = input.sectorContext || null;
    const sectorRowsInput = Array.isArray(input.sectorRows) ? input.sectorRows : [];
    const rows = Array.isArray(input.rows) ? input.rows : [];

    const out = {
      status: 'ok',
      sector: heat?.sector || sectorContext?.sector || null,
      sectorAr: sectorContext?.sectorAr || null,
      etf: sectorContext?.etf || null,
      score: 50,
      scoreAdj: 0,
      state: 'NEUTRAL',
      label: 'محايد',
      reason: 'القطاع غير متاح حاليًا — التحليل مستمر',
      details: []
    };

    const close = Number(indicators.close || indicators.currentPrice || indicators.price || 0);
    const sma200 = Number(context.lastSma200 || indicators.sma200 || 0);
    const vwap = Number(indicators.vwap || 0);
    const sectorScore = Number(heat?.scoreAdj || 0);
    const regime = String(context.regime || '').toUpperCase();
    const sm = String(smartMoney.state || '').toUpperCase();

    let stockPositive = false;
    let stockNegative = false;
    if ((sma200 > 0 && close > sma200) || (vwap > 0 && close > vwap) || regime === 'UPTREND' || sm === 'ACCUMULATION') stockPositive = true;
    if ((sma200 > 0 && close < sma200) || (vwap > 0 && close < vwap) || regime === 'DOWNTREND' || sm === 'DISTRIBUTION') stockNegative = true;

    if (heat && heat.sector) {
      out.reason = heat?.reason || `القطاع (${out.sector}) محايد.`;
      out.details.push(`القطاع: ${sectorContext?.sectorAr || heat.sector}`);
      if (sectorContext?.etf) out.details.push(`ETF المرجعي: ${sectorContext.etf}`);
    } else if (sectorContext && sectorContext.found && sectorContext.sector) {
      out.sector = sectorContext.sector;
      out.reason = sectorRowsInput.length
        ? `تم استخدام ${sectorContext.etf || 'ETF'} كمرجع قطاعي لـ ${sectorContext.sectorAr || sectorContext.sector}.`
        : `تم التعرف على القطاع: ${sectorContext.sectorAr || sectorContext.sector}`;
      out.details.push(`القطاع: ${sectorContext.sectorAr || sectorContext.sector}`);
      if (sectorContext.etf) out.details.push(`ETF المرجعي: ${sectorContext.etf}`);
    } else {
      out.status = 'sector_unknown';
      out.score = 45;
      out.label = 'غير متاح';
      out.reason = 'القطاع غير متاح حاليًا — التحليل مستمر';
      return out;
    }

    // إذا وُجد مرجع قطاع مرفوع من المستخدم، نعتمد عليه أولاً
    const refs = this.loadSectorReferences();
    const refKey = (heat && heat.sector) ? heat.sector : (sectorContext?.sector || sectorContext?.etf || null);
    const ref = (refKey && refs[refKey]) ? refs[refKey] : (sectorContext?.etf && refs[sectorContext.etf]) ? refs[sectorContext.etf] : null;
    const stockPerf = this.computeStockPerformance(rows);
    const directSectorRef = sectorRowsInput.length ? this.computeStockPerformance(sectorRowsInput) : null;
    if (((ref && Number.isFinite(ref.avgDailyChangePct)) || directSectorRef) && stockPerf) {
      const benchmarkDaily = directSectorRef ? Number(directSectorRef.dailyChangePct || 0) : Number(ref.avgDailyChangePct || 0);
      const benchmarkPeriod = directSectorRef ? Number(directSectorRef.periodChangePct || benchmarkDaily || 0) : Number(ref.avgPeriodChangePct || ref.avgDailyChangePct || 0);
      const deltaDaily = stockPerf.dailyChangePct - benchmarkDaily;
      const deltaPeriod = stockPerf.periodChangePct - benchmarkPeriod;
      const blended = (deltaDaily * 0.7) + (deltaPeriod * 0.3);
      out.score = Math.max(0, Math.min(100, Math.round(50 + blended * 4)));
      out.scoreAdj = Math.max(-6, Math.min(6, Math.round(blended / 2)));
      out.refMode = 'uploaded_reference';
      out.reference = directSectorRef || ref;
      out.details.push(`أداء السهم اليوم: ${stockPerf.dailyChangePct.toFixed(2)}%`);
      out.details.push(`أداء مرجع القطاع: ${Number((directSectorRef ? directSectorRef.dailyChangePct : (ref.avgDailyChangePct || 0)) || 0).toFixed(2)}%`);
      out.details.push(`فرق القوة مقابل القطاع: ${deltaDaily >= 0 ? '+' : ''}${deltaDaily.toFixed(2)}%`);

      if (blended >= 2) {
        out.state = 'STRONG'; out.label = 'Strong'; out.reason = `السهم يقود قطاعه (${out.sector}) بوضوح.`;
      } else if (blended <= -2) {
        out.state = 'WEAK'; out.label = 'Weak'; out.reason = `السهم أضعف من قطاعه (${out.sector}) حاليًا.`;
      } else {
        out.state = 'NEUTRAL'; out.label = 'Neutral'; out.reason = `أداء السهم قريب من أداء قطاعه (${out.sector}).`;
      }
      return out;
    }

    out.score += Math.max(-12, Math.min(12, sectorScore * 2));

    if (sectorScore > 0 && stockPositive) {
      out.score += 18;
      out.scoreAdj += 4;
      out.state = 'STRONG';
      out.label = 'Strong';
      out.reason = `القطاع (${out.sector}) يدعم الاتجاه الحالي للسهم.`;
      out.details.push('السهم يتحرك مع قطاع قوي نسبيًا');
    } else if (sectorScore < 0 && stockPositive) {
      out.score -= 18;
      out.scoreAdj -= 4;
      out.state = 'WEAK';
      out.label = 'Weak';
      out.reason = `السهم يتحرك عكس قطاعه (${out.sector}) وهذا يضعف الثقة.`;
      out.details.push('ارتفاع السهم غير مدعوم من القطاع');
    } else if (sectorScore < 0 && stockNegative) {
      out.score -= 8;
      out.scoreAdj -= 2;
      out.state = 'NEGATIVE';
      out.label = 'Negative';
      out.reason = `القطاع (${out.sector}) تحت ضغط ويزيد من ضعف السهم.`;
      out.details.push('القطاع والسهم كلاهما تحت ضغط');
    } else if (sectorScore > 0 && stockNegative) {
      out.score += 5;
      out.state = 'MIXED';
      out.label = 'Mixed';
      out.reason = `القطاع (${out.sector}) أفضل من السهم حاليًا؛ قد يوجد ضعف خاص في السهم.`;
      out.details.push('القطاع أفضل من أداء السهم');
    } else {
      out.state = 'NEUTRAL';
      out.label = 'Neutral';
      out.reason = heat?.reason || `القطاع (${out.sector}) محايد.`;
      out.details.push('لا يوجد توافق قوي أو تعارض واضح مع القطاع');
    }

    out.score = Math.max(0, Math.min(100, Math.round(out.score)));
    return out;
  }
};

window.sectorSyncLiteEngine = sectorSyncLiteEngine; window.marketSentinel.sectorSyncLiteEngine = sectorSyncLiteEngine;
window.safeEngine.wrap('sectorSyncLiteEngine');
