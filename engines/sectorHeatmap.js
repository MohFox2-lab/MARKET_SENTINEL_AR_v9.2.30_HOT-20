const sectorHeatmapEngine = {
  // قاعدة بيانات قطاعات static + preload من data/sectors.js
  // score: -100..+100 (سالب = ضغط/ضعف، موجب = قوة/طلب)
  DEFAULT_SECTORS: [
    { key: "طاقة", score: 10 },
    { key: "بنوك", score: 5 },
    { key: "اتصالات", score: 0 },
    { key: "تقنية", score: -5 },
    { key: "بتروكيماويات", score: 5 },
    { key: "صناعة", score: 0 },
    { key: "تجزئة", score: -5 },
    { key: "صحة", score: 5 },
    { key: "نقل", score: -5 },
    { key: "عقار", score: 0 },
    { key: "Energy", score: 10 },
    { key: "Financials", score: 5 },
    { key: "Communication Services", score: 0 },
    { key: "Information Technology", score: -5 },
    { key: "Materials", score: 3 },
    { key: "Industrials", score: 0 },
    { key: "Consumer Discretionary", score: -3 },
    { key: "Health Care", score: 5 },
    { key: "Utilities", score: 2 },
    { key: "Real Estate", score: 0 },
    { key: "Consumer Staples", score: 2 }
  ],

  normalizeSymbol(symbol){
    const s = String(symbol || '').trim().toUpperCase();
    if (!s) return '';
    if (/^\d{4}$/.test(s)) return s + '.SR';
    return s;
  },

  getPreloadedData(){
    const d = window.MS_SECTORS_DATA || null;
    return d && typeof d === 'object' ? d : null;
  },

  loadDB(){
    try {
      const raw = localStorage.getItem("MS_SECTOR_DB");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch(e){}
    const pre = this.getPreloadedData();
    if (pre && Array.isArray(pre.sector_db) && pre.sector_db.length) return pre.sector_db.slice();
    return this.DEFAULT_SECTORS.slice();
  },

  saveDB(db){
    try { localStorage.setItem("MS_SECTOR_DB", JSON.stringify(db)); } catch(e){}
  },

  loadSymbolMap(){
    let map = {};
    const pre = this.getPreloadedData();
    if (pre && pre.symbols && typeof pre.symbols === 'object') map = { ...pre.symbols };
    try {
      const raw = localStorage.getItem("MS_SYMBOL_SECTOR_MAP");
      if (raw) {
        const userMap = JSON.parse(raw) || {};
        Object.keys(userMap).forEach((k)=>{ map[String(k).toUpperCase()] = userMap[k]; });
      }
    } catch(e){}
    return map;
  },

  getSectorForSymbol(symbol){
    const map = this.loadSymbolMap();
    const norm = this.normalizeSymbol(symbol);
    const bare = norm.replace(/\.SR$/,'');

    const hit = map[norm] || map[bare] || map[String(symbol || '').trim().toUpperCase()] || null;
    if (!hit) return null;
    if (typeof hit === 'string') return hit;
    return hit.sector || null;
  },

  getMetaForSymbol(symbol){
    const map = this.loadSymbolMap();
    const norm = this.normalizeSymbol(symbol);
    const bare = norm.replace(/\.SR$/,'');
    const hit = map[norm] || map[bare] || map[String(symbol || '').trim().toUpperCase()] || null;
    return (hit && typeof hit === 'object') ? hit : null;
  },

  setSectorForSymbol(symbol, sectorKey){
    try {
      const raw = localStorage.getItem("MS_SYMBOL_SECTOR_MAP");
      const map = raw ? (JSON.parse(raw) || {}) : {};
      const norm = this.normalizeSymbol(symbol);
      map[norm] = sectorKey;
      if (/^\d{4}\.SR$/.test(norm)) map[norm.replace('.SR','')] = sectorKey;
      localStorage.setItem("MS_SYMBOL_SECTOR_MAP", JSON.stringify(map));
    } catch(e){}
  },

  analyze({ symbol }){
    const out = { status: "ok", sector: null, scoreAdj: 0, reason: null, heatmap: [], market: null, industry: null };
    const db = this.loadDB();
    out.heatmap = db;

    const meta = this.getMetaForSymbol(symbol);
    const sector = (meta && meta.sector) ? meta.sector : this.getSectorForSymbol(symbol);
    out.sector = sector;
    out.market = meta?.market || (/\.SR$/.test(this.normalizeSymbol(symbol)) ? 'SA' : 'US');
    out.industry = meta?.industry || null;

    if (!sector){
      out.status = "sector_unknown";
      out.reason = "لم يتم العثور على قطاع السهم في قاعدة القطاعات الحالية.";
      return out;
    }

    let item = db.find(x => x.key === sector);
    if (!item){
      item = { key: sector, score: 0 };
      db.push(item);
      this.saveDB(db);
      out.heatmap = db;
    }

    const s = Number(item.score || 0);
    const adj = Math.max(-6, Math.min(6, Math.round(s / 15)));
    out.scoreAdj = adj;

    if (s >= 20) out.reason = `القطاع (${sector}) قوي نسبيًا (طلب أعلى من المتوسط)`;
    else if (s <= -20) out.reason = `القطاع (${sector}) تحت ضغط (حذر من المبالغة/التذبذب)`;
    else out.reason = `تم تحديد القطاع (${sector}) بنجاح، وتأثيره الحالي محايد.`;

    return out;
  }
};

window.sectorHeatmapEngine = sectorHeatmapEngine;window.marketSentinel.sectorHeatmapEngine = sectorHeatmapEngine;
window.safeEngine.wrap("sectorHeatmapEngine");
