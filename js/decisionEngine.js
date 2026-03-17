const decisionEngine = {
  /**
   * القرار Support Layer (Static)
   * Outputs: administrative risk posture (Opportunity vs Risk) with confidence + reasons.
   * NOTE: This is risk classification/support, not a trading recommendation.
   */
  getDecision: function (result) {
    const score = Number(result?.trust?.score ?? 0);

    const alerts = Array.isArray(result?.alerts) ? result.alerts : [];
    const high = alerts.filter(a => (a.level || "").toUpperCase() === "HIGH").length;
    const med  = alerts.filter(a => {
      const lv = (a.level || '').toUpperCase();
      return lv === 'MED' || lv === 'MEDIUM';
    }).length;

    const hasDataQualityHigh = alerts.some(a => a.id === "A12" && (a.level || "").toUpperCase() === "HIGH");

    // Administrative posture (avoid imperative buy/sell language)
    let tag = "AVOID";
    let label = "بيع";
    let colorClass = "text-danger border-danger";

    // ✅ Opportunity high
    if (score >= 80 && high === 0) {
      tag = "OPPORTUNITY_HIGH";
      label = "شراء / زيادة الكمية";
      colorClass = "text-success border-success";
    }
    // ✅ Opportunity (Cautious)
    else if (score >= 70 && high <= 1) {
      tag = "OPPORTUNITY_CAUTION";
      label = "شراء";
      colorClass = "text-success border-success";
    }
    // 🟡 Monitor
    else if (score >= 55) {
      tag = "MONITOR";
      label = "احتفاظ / تحت المتابعة";
      colorClass = "text-warning border-warning";
    }
    // 🔴 high Risk (reduce exposure)
    else if (score >= 40) {
      tag = "HIGH_RISK";
      label = "تصريف جزء منها";
      colorClass = "text-danger border-danger";
    }
    // 🔴 Avoid
    else {
      tag = "AVOID";
      label = "بيع";
      colorClass = "text-danger border-danger";
    }

    const liquidityTrapHigh = !!(result?.liquidityTrap && result.liquidityTrap.level === 'HIGH');
    const liquidityTrapMed = !!(result?.liquidityTrap && result.liquidityTrap.level === 'MED');
    const bottomScore = Number(result?.bottomStrength?.score ?? 0);
    const bottomState = String(result?.bottomStrength?.state || '').toUpperCase();
    if (liquidityTrapHigh && score < 70) {
      tag = 'HIGH_RISK';
      label = 'تصريف جزء منها';
      colorClass = 'text-danger border-danger';
    } else if (liquidityTrapHigh && score >= 70) {
      tag = 'MONITOR';
      label = 'احتفاظ / تحت المتابعة';
      colorClass = 'text-warning border-warning';
    } else if (liquidityTrapMed && score >= 80) {
      tag = 'OPPORTUNITY_CAUTION';
      label = 'شراء';
      colorClass = 'text-success border-success';
    }

    // Bottom analysis can tighten or support the decision
    if (bottomState === 'FALSE_BOTTOM') {
      if (score >= 55) {
        tag = 'MONITOR';
        label = 'احتفاظ / تحت المتابعة';
        colorClass = 'text-warning border-warning';
      } else {
        tag = 'AVOID';
        label = 'بيع';
        colorClass = 'text-danger border-danger';
      }
    } else if (bottomState === 'CONFIRMED' && score >= 70 && !liquidityTrapHigh) {
      tag = 'OPPORTUNITY_HIGH';
      label = 'شراء / زيادة الكمية';
      colorClass = 'text-success border-success';
    }

    // Confidence (simple + explainable)
    let confidence = "متوسط";
    if (hasDataQualityHigh) confidence = "منخفض";
    else if (high === 0 && score >= 75) confidence = "عالي";
    else if (high >= 2 || score < 45) confidence = "عالي"; // high confidence that risk is high

    // الأسباب (Top 5)
    const reasons = [];

    // التنبيهات first (explainable)
    if (high > 0) reasons.push(`تنبيهات عالية: ${high}`);
    if (med > 0) reasons.push(`تنبيهات متوسطة: ${med}`);

    // Context
    const regime = (result?.context?.regime || "").toUpperCase();
    if (regime === "UPTREND") reasons.push("السياق الفني: اتجاه صاعد");
    if (regime === "DOWNTREND") reasons.push("السياق الفني: اتجاه هابط");
    if (regime === "RANGE") reasons.push("السياق الفني: نطاق/تذبذب");
    if (regime === "VOLATILE") reasons.push("السياق الفني: تقلب عالي");

    // RSI hints
    const rsi = result?.context?.lastRsi;
    if (typeof rsi === "number" && rsi >= 75) reasons.push("RSI عالي (احتمال تمدد/تشبع شرائي)");
    if (typeof rsi === "number" && rsi <= 25) reasons.push("RSI منخفض (تشبع بيعي/تذبذب)");

    // Liquidity
    const lg = (result?.liquidity?.grade || "").toUpperCase();
    if (lg === "A") reasons.push("السيولة: قوية");
    if (lg === "D") reasons.push("السيولة: ضعيفة (حساسية أعلى للتلاعب)");

    // Top 5 indicator reasons
    const latestClose = Number(result?.indicators?.close || 0);
    const volRatio = Number(result?.indicators?.volRatio || 0);
    const vwap = Number(result?.indicators?.vwap || 0);
    const sma200 = Number(result?.context?.lastSma200 || 0);

    if (sma200 > 0) {
      if (latestClose > sma200) reasons.push("السعر فوق SMA200 (اتجاه طويل داعم)");
      else reasons.push("السعر تحت SMA200 (ضعف في الاتجاه الطويل)");
    }

    if (vwap > 0) {
      if (latestClose > vwap) reasons.push("السعر فوق VWAP (تدفق أفضل من السعر العادل)");
      else reasons.push("السعر تحت VWAP (ضغط دون السعر العادل)");
    }

    if (volRatio >= 2) reasons.push("Volume Ratio مرتفع جدًا (سيولة غير طبيعية)");
    else if (volRatio >= 1.3) reasons.push("Volume Ratio أعلى من المتوسط");

    // Bottom Strength
    if (bottomScore >= 75) reasons.push('تحليل القاع: قاع قوي / تعافٍ مؤكد نسبيًا');
    else if (bottomScore >= 60) reasons.push('تحليل القاع: بداية تعافٍ');
    else if (bottomScore > 0 && bottomScore < 40) reasons.push('تحليل القاع: قاع كاذب محتمل');

    // Smart Money
    const sm = (result?.smartMoney?.state || "").toUpperCase();
    if (sm === "ACCUMULATION") reasons.push("الأموال الذكية: تجميع محتمل");
    if (sm === "DISTRIBUTION") reasons.push("الأموال الذكية: تصريف محتمل");

    const lt = result?.liquidityTrap;
    if (lt && lt.status === 'ok') {
      if (lt.level === 'HIGH') reasons.push('فخ السيولة: خطر مرتفع');
      else if (lt.level === 'MED') reasons.push('فخ السيولة: خطر متوسط');
      else reasons.push('فخ السيولة: لا توجد إشارات قوية');
    }

    const ib = result?.iceberg;
    if (ib && ib.found) reasons.push(`Iceberg Lite: نشاط محتمل (${Number(ib.strength||0)}/100)`);

    // غير متصل advanced layers (manual/static)
    const et = result?.earningsTrend;
    if (et && et.reason) reasons.push(et.reason);
    const sc = result?.sectorCompare;
    if (sc && sc.reason) reasons.push(sc.reason);
    const hd = result?.hypeDetector;
    if (hd && hd.reason) reasons.push(hd.reason);

    // Sector Heatmap
    const sh = result?.sectorHeatmap;
    if (sh && sh.reason) reasons.push(sh.reason);

    const ss = result?.sectorSync;
    if (ss && ss.reason) reasons.push(`Sector Sync: ${ss.reason}`);

    // Cross Market
    const cm = result?.crossMarket;
    if (cm && cm.reasons && cm.reasons[0]) reasons.push(cm.reasons[0]);

    // Smart Money Pro
    const comp = result?.compositeSignals;
    if(comp && comp.tag && comp.tag !== 'NEUTRAL' && comp.tag !== 'NONE'){
      reasons.push(`إشارة مركبة: ${comp.tag}`);
      if(Array.isArray(comp.reasons) && comp.reasons[0]) reasons.push(comp.reasons[0]);
    }

    const cs = result?.candlestickSignals;
    if (cs && cs.top) {
      const conf = Number(cs.confidence||0);
      // نذكره كسبب ثانوي فقط
      reasons.push(`إشارة شموع: ${cs.top.ar} (ثقة ${conf}%)`);
    }

    const smp = result?.smartMoneyPro;
    if (smp && smp.status === 'ok') {
      if (smp.signal === 'ACCUMULATION') reasons.push('Smart Money Pro: تجميع لحظي');
      else if (smp.signal === 'DISTRIBUTION') reasons.push('Smart Money Pro: تصريف لحظي');
      else reasons.push('Smart Money Pro: إشارة محايدة');
    }

    // Ensure at least 3 reasons
    while (reasons.length < 3) reasons.push("القرار مبني بالكامل على المؤشرات الحالية");

    return {
      tag,
      label,
      confidence,
      colorClass,
      reasons: reasons.slice(0, 5),
      note: "هذا التحليل مبني بالكامل على المؤشرات الفنية والكمية المتوفرة في التطبيق ولا يستخدم الذكاء الاصطناعي."
    };
  }
};

window.decisionEngine = decisionEngine;
