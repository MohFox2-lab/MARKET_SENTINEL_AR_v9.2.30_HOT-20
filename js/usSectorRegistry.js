(function(){
  const FALLBACK_SECTORS = {
    "Technology": { "label_ar": "التقنية", "etf": "XLK" },
    "Healthcare": { "label_ar": "الرعاية الصحية", "etf": "XLV" },
    "Financials": { "label_ar": "المالية", "etf": "XLF" },
    "Energy": { "label_ar": "الطاقة", "etf": "XLE" },
    "Industrials": { "label_ar": "الصناعة", "etf": "XLI" },
    "Materials": { "label_ar": "المواد الأساسية", "etf": "XLB" },
    "Consumer Discretionary": { "label_ar": "الاستهلاكي الكمالي", "etf": "XLY" },
    "Consumer Staples": { "label_ar": "الاستهلاكي الأساسي", "etf": "XLP" },
    "Utilities": { "label_ar": "المرافق", "etf": "XLU" },
    "Real Estate": { "label_ar": "العقارات", "etf": "XLRE" },
    "Communication Services": { "label_ar": "خدمات الاتصال", "etf": "XLC" }
  };

  const FALLBACK_SYMBOL_MAP = {
    "AAPL": { "sector": "Technology", "sector_ar": "التقنية", "etf": "XLK" },
    "MSFT": { "sector": "Technology", "sector_ar": "التقنية", "etf": "XLK" },
    "NVDA": { "sector": "Technology", "sector_ar": "التقنية", "etf": "XLK" },
    "JNJ": { "sector": "Healthcare", "sector_ar": "الرعاية الصحية", "etf": "XLV" },
    "PFE": { "sector": "Healthcare", "sector_ar": "الرعاية الصحية", "etf": "XLV" },
    "UNH": { "sector": "Healthcare", "sector_ar": "الرعاية الصحية", "etf": "XLV" },
    "JPM": { "sector": "Financials", "sector_ar": "المالية", "etf": "XLF" },
    "XOM": { "sector": "Energy", "sector_ar": "الطاقة", "etf": "XLE" },
    "BA": { "sector": "Industrials", "sector_ar": "الصناعة", "etf": "XLI" },
    "WOK": { "sector": "Healthcare", "sector_ar": "الرعاية الصحية", "etf": "XLV" }
  };

  const state = {
    sectors: FALLBACK_SECTORS,
    symbolMap: FALLBACK_SYMBOL_MAP
  };

  async function tryLoad(url){
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if(!res.ok) return null;
      return await res.json();
    } catch(e){
      return null;
    }
  }

  const usSectorRegistry = {
    async init(){
      const sectors = await tryLoad('data/us_sectors.json');
      const symbolMap = await tryLoad('data/us_symbol_sector_map.json');
      if(sectors && typeof sectors === 'object') state.sectors = sectors;
      if(symbolMap && typeof symbolMap === 'object') state.symbolMap = symbolMap;
      return { sectors: state.sectors, symbolMap: state.symbolMap };
    },

    normalizeSymbol(symbol){
      return String(symbol || '').trim().toUpperCase().replace(/\.SR$/,'');
    },

    getUSSectorBySymbol(symbol){
      const s = this.normalizeSymbol(symbol);
      return state.symbolMap[s] || null;
    },

    getUSEtfBySector(sector){
      const hit = state.sectors[String(sector || '').trim()] || null;
      return hit ? hit.etf : null;
    },

    resolveUploadedETFContext(input){
      const raw = String(input || '').trim().toUpperCase();
      const token = raw.replace(/[^A-Z]/g, '');
      const etfCandidates = Object.values(state.sectors).map(x => String(x.etf || '').toUpperCase()).filter(Boolean);
      const etf = etfCandidates.find(code => raw.includes(code) || token === code || token.includes(code)) || null;
      if(!etf) return { found: false, sector: null, sectorAr: null, etf: null, source: 'uploaded_etf' };
      const sectorEntry = Object.entries(state.sectors).find(([,v]) => String(v.etf || '').toUpperCase() === etf);
      if(!sectorEntry) return { found: false, sector: null, sectorAr: null, etf, source: 'uploaded_etf' };
      const [sector, meta] = sectorEntry;
      return {
        found: true,
        sector,
        sectorAr: meta.label_ar || sector,
        etf,
        source: 'uploaded_etf'
      };
    },

    mergeSectorContexts(primary, secondary, symbol){
      const chosen = (primary && primary.found) ? primary : ((secondary && secondary.found) ? secondary : null);
      if(!chosen) return {
        found: false,
        symbol: this.normalizeSymbol(symbol),
        sector: null,
        sectorAr: null,
        etf: null,
        source: 'unavailable'
      };
      return {
        found: true,
        symbol: this.normalizeSymbol(symbol),
        sector: chosen.sector || secondary?.sector || null,
        sectorAr: chosen.sectorAr || secondary?.sectorAr || chosen.sector || null,
        etf: chosen.etf || secondary?.etf || this.getUSEtfBySector(chosen.sector) || null,
        source: chosen.source || 'symbol_registry'
      };
    },

    resolveUSSectorContext(symbol){
      const s = this.normalizeSymbol(symbol);
      const hit = this.getUSSectorBySymbol(s);
      if(!hit) return { found: false, symbol: s, sector: null, sectorAr: null, etf: null, source: 'symbol_registry' };
      return {
        found: true,
        symbol: s,
        sector: hit.sector || null,
        sectorAr: hit.sector_ar || null,
        etf: hit.etf || this.getUSEtfBySector(hit.sector) || null,
        source: 'symbol_registry'
      };
    }
  };

  window.usSectorRegistry = usSectorRegistry;
  window.marketSentinel = window.marketSentinel || {};
  window.marketSentinel.usSectorRegistry = usSectorRegistry;
  usSectorRegistry.init();
})();