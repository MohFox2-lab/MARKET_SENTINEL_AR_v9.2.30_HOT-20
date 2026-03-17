const bottomStrengthEngine = {
  analyze(result) {
    const out = {
      status: 'ok',
      score: 0,
      label: 'قاع غير مؤكد',
      state: 'UNCONFIRMED',
      reasons: [],
      alerts: []
    };
    if (!result) {
      out.status = 'missing';
      return out;
    }

    const ind = result.indicators || {};
    const close = Number(ind.close || 0);
    const rsi = Number(ind.rsi || 0);
    const volRatio = Number(ind.volRatio || 0);
    const vwap = Number(ind.vwap || result.vwap?.vwap || 0);
    const sma200 = Number(result.context?.lastSma200 || 0);
    const smf = String(result.smartMoney?.state || '').toUpperCase();
    const fakeVolumeFound = !!result.fakeVolume?.found;
    const trapLevel = String(result.liquidityTrap?.level || '').toUpperCase();
    const highAlerts = Array.isArray(result.alerts)
      ? result.alerts.filter(a => String(a.level || '').toUpperCase() === 'HIGH').length
      : 0;

    let score = 0;

    // Smart money
    if (smf === 'ACCUMULATION') {
      score += 30;
      out.reasons.push('Smart Money يظهر تجميعًا');
    } else if (smf === 'NEUTRAL') {
      score += 12;
      out.reasons.push('Smart Money محايد');
    } else if (smf === 'DISTRIBUTION') {
      out.alerts.push({ id: 'B01', level: 'HIGH', title: 'قاع كاذب محتمل', why: 'الأموال الذكية تميل إلى التصريف لا التجميع.' });
    }

    // Liquidity / volume
    if (volRatio >= 1.2 && volRatio <= 2.6) {
      score += 20;
      out.reasons.push('السيولة تدعم بداية تعافٍ');
    } else if (volRatio > 2.6) {
      score += 10;
      out.reasons.push('سيولة قوية لكن تحتاج تأكيد');
    } else if (volRatio >= 0.9) {
      score += 8;
    } else {
      out.alerts.push({ id: 'B02', level: 'MEDIUM', title: 'سيولة تعافٍ ضعيفة', why: 'الحجم لا يزال ضعيفًا ولا يؤكد أن القاع حقيقي.' });
    }

    // VWAP position
    if (vwap > 0 && close > 0) {
      const diffPct = ((close - vwap) / vwap) * 100;
      if (diffPct >= 0) {
        score += 15;
        out.reasons.push('السعر فوق VWAP');
      } else if (diffPct >= -2) {
        score += 8;
        out.reasons.push('السعر قريب من VWAP');
      } else {
        out.alerts.push({ id: 'B03', level: 'MEDIUM', title: 'التعافي لم يتأكد بعد', why: 'السعر ما زال تحت VWAP ويحتاج ثباتًا أعلى السعر العادل.' });
      }
    }

    // RSI recovery zone
    if (rsi >= 32 && rsi <= 55) {
      score += 15;
      out.reasons.push('RSI في منطقة تعافٍ صحية');
    } else if (rsi >= 25 && rsi < 32) {
      score += 8;
      out.reasons.push('RSI خرج من تشبع بيعي مبكرًا');
    } else if (rsi > 70) {
      score -= 8;
      out.alerts.push({ id: 'B04', level: 'LOW', title: 'القاع متأخر', why: 'RSI مرتفع نسبيًا وقد يكون الارتداد قطع شوطًا كبيرًا.' });
    }

    // Long trend filter
    if (sma200 > 0 && close > 0) {
      const pct = ((close - sma200) / sma200) * 100;
      if (pct >= 0) {
        score += 20;
        out.reasons.push('السعر فوق SMA200');
      } else if (pct >= -3) {
        score += 10;
        out.reasons.push('السعر قريب من SMA200');
      } else {
        out.alerts.push({ id: 'B05', level: 'MEDIUM', title: 'الاتجاه الطويل لم يتعافَ', why: 'السعر ما زال أسفل SMA200 بوضوح.' });
      }
    }

    // Fake volume / traps
    if (fakeVolumeFound) {
      score -= 18;
      out.alerts.push({ id: 'B06', level: 'HIGH', title: 'حجم مضلل قرب القاع', why: 'تم رصد Fake Volume، ما يضعف موثوقية القاع.' });
    }
    if (trapLevel === 'HIGH') {
      score -= 20;
      out.alerts.push({ id: 'B07', level: 'HIGH', title: 'Bear Trap محتمل', why: 'كاشف فخ السيولة أعطى خطرًا مرتفعًا.' });
    } else if (trapLevel === 'MED') {
      score -= 10;
      out.alerts.push({ id: 'B07', level: 'MEDIUM', title: 'احتمال Bear Trap متوسط', why: 'يوجد خطر متوسط لفخ سيولة أثناء الارتداد.' });
    }

    if (highAlerts >= 2) {
      score -= 10;
      out.alerts.push({ id: 'B08', level: 'MEDIUM', title: 'مخاطر عامة مرتفعة', why: 'وجود عدة تنبيهات HIGH يضعف فرضية القاع الحقيقي.' });
    }

    score = Math.max(0, Math.min(100, Math.round(score)));
    out.score = score;

    if (score >= 75) {
      out.state = 'CONFIRMED';
      out.label = 'قاع قوي / تعافٍ مؤكد نسبيًا';
    } else if (score >= 60) {
      out.state = 'EARLY';
      out.label = 'بداية تعافٍ';
    } else if (score >= 40) {
      out.state = 'UNCONFIRMED';
      out.label = 'قاع غير مؤكد';
    } else {
      out.state = 'FALSE_BOTTOM';
      out.label = 'قاع كاذب محتمل';
    }

    out.reasons = Array.from(new Set(out.reasons)).slice(0, 4);
    out.alerts = out.alerts.reduce((acc, a) => {
      if (!acc.find(x => x.id === a.id)) acc.push(a);
      return acc;
    }, []);

    return out;
  }
};

window.bottomStrengthEngine = bottomStrengthEngine;
window.marketSentinel.bottomStrengthEngine = bottomStrengthEngine;
window.safeEngine.wrap('bottomStrengthEngine');
