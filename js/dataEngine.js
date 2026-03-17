const dataEngine = {
    getColumnMapping: function() {
        return {
            date: ["date", "time", "timestamp", "datetime", "التاريخ", "تاريخ", "date/time"],
            open: ["open", "opening", "open_price", "open price", "opening price", "سعر الفتح", "الفتح", "فتح"],
            high: ["high", "highest", "high price", "عالي", "الأعلى", "اعلى", "أعلى"],
            low: ["low", "lowest", "low price", "منخفض", "الأدنى", "ادنى", "أدنى"],
            close: ["close", "closing", "close_price", "close price", "last", "last price", "price", "السعر", "آخر سعر", "اخر سعر", "الإغلاق", "الاغلاق"],
            volume: ["volume", "vol", "vol.", "trade_volume", "trading volume", "qty", "quantity", "الحجم", "الكمية", "حجم التداول"],
            changePct: ["change %", "change%", "chg %", "chg%", "percent change", "pct change", "التغير %", "التغير%", "التغيير %", "التغيير%", "نسبة التغير", "التغير", "التغيير"]
        };
    },

    findColumnIndex: function(headers, aliases) {
        // Exact match
        let idx = headers.findIndex(h => aliases.includes(this.sanitizeHeader(h)));
        if (idx !== -1) return idx;
        // Partial match
        return headers.findIndex(h => { const sh = this.sanitizeHeader(h); return aliases.some(alias => sh.includes(this.sanitizeHeader(alias))); });
    },

    pickColumnValue: function(obj, aliases) {
        const norm = (k) => this.sanitizeHeader(k);
        const keys = Object.keys(obj || {});
        // Exact match
        for(const k of keys) {
            if(aliases.includes(norm(k))) return obj[k];
        }
        // Partial match
        for(const k of keys) {
            const nk = norm(k);
            if(aliases.some(alias => nk.includes(alias))) return obj[k];
        }
        return undefined;
    },

    sanitizeHeader: function(v) {
        return String(v || "")
            .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
            .toLowerCase()
            .replace(/[‎‏‪-‮]/g, '')
            .replace(/[ً-ٰٟ]/g, '')
            .replace(/[_\-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    },

    parseNumberValue: function(v) {
        if (v === null || v === undefined) return NaN;
        let s = String(v)
            .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
            .trim();
        if (!s) return NaN;
        s = s.replace(/[‎‏‪-‮]/g, '').replace(/,/g, '').trim();

        const negative = /^\(.*\)$/.test(s);
        s = s.replace(/^\((.*)\)$/, '$1');

        let pct = false;
        if (/%$/.test(s)) {
            pct = true;
            s = s.replace(/%$/, '').trim();
        }

        const m = s.match(/^(-?\d+(?:\.\d+)?)([KMB])$/i);
        let n;
        if (m) {
            n = parseFloat(m[1]);
            const unit = m[2].toUpperCase();
            const mul = unit === 'K' ? 1e3 : unit === 'M' ? 1e6 : 1e9;
            n = n * mul;
        } else {
            n = parseFloat(s);
        }
        if (!Number.isFinite(n)) return NaN;
        return negative ? -n : n;
    },

    normalizeDateValue: function(v) {
        let s = String(v || '')
            .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
            .replace(/[‎‏‪-‮]/g, '')
            .trim();
        const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) {
            const dd = m[1].padStart(2, '0');
            const mm = m[2].padStart(2, '0');
            const yyyy = m[3];
            s = `${yyyy}-${mm}-${dd}`;
        }
        return s;
    },

    getMissingColumnsError: function() {
        return "تعذر التعرف على أعمدة البيانات!\nيرجى التأكد من وجود الأعمدة التالية (أو ما يعادلها):\n" +
               "التاريخ (Date, Time, Timestamp)\n" +
               "الفتح (Open, Opening, فتح)\n" +
               "الأعلى (High, Highest, أعلى)\n" +
               "الأدنى (Low, Lowest, أدنى)\n" +
               "الإغلاق (Close, Closing, الإغلاق)\n" +
               "الحجم (Volume, Vol, الحجم)";
    },

    getEtfSectorMap: function() {
        return {
            XLV: "Healthcare",
            XLF: "Financials",
            XLK: "Technology",
            XLE: "Energy",
            XLY: "Consumer Discretionary",
            XLP: "Consumer Staples"
        };
    },

    detectSectorType: function(file) {
        const name = String(file?.name || file || '').toUpperCase();
        const map = this.getEtfSectorMap();
        for (const etf in map) {
            if (name.includes(etf)) {
                return { kind: "ETF", symbol: etf, sector: map[etf] };
            }
        }
        return { kind: "UNKNOWN", symbol: null, sector: null };
    },

    detectSourceType: function(headers) {
        const hs = (headers || []).map(h => this.sanitizeHeader(h));
        const has = (names) => names.some(n => hs.includes(this.sanitizeHeader(n)));
        if (
            has(["تاريخ", "التاريخ", "date"]) &&
            has(["آخر سعر", "اخر سعر", "price", "close"]) &&
            has(["سعر الفتح", "فتح", "open"]) &&
            has(["عالي", "أعلى", "اعلى", "high"]) &&
            has(["منخفض", "أدنى", "ادنى", "low"]) &&
            has(["الحجم", "vol.", "volume", "vol"])
        ) return "INVESTING";
        if (has(["adj close"])) return "YAHOO";
        if (has(["حجم التداول", "الاغلاق", "الإغلاق", "الكمية"])) return "TADAWUL";
        return "GENERIC_CSV";
    },

    parseCSV: function(csvText) {
        const lines = String(csvText || "").trim().split(/\r?\n/);
        if(lines.length < 1) throw new Error("ملف فارغ أو غير صالح");
        const headers = splitCSVLine(lines[0]).map(h => this.sanitizeHeader(h));
        
        const map = this.getColumnMapping();
        let dateIdx  = this.findColumnIndex(headers, map.date);
        let openIdx  = this.findColumnIndex(headers, map.open);
        let highIdx  = this.findColumnIndex(headers, map.high);
        let lowIdx   = this.findColumnIndex(headers, map.low);
        let closeIdx = this.findColumnIndex(headers, map.close);
        let volIdx   = this.findColumnIndex(headers, map.volume);

        let startIndex = 1;

        if(dateIdx < 0 || closeIdx < 0) {
            if (headers.length === 6) {
                dateIdx = 0;
                openIdx = 1;
                highIdx = 2;
                lowIdx = 3;
                closeIdx = 4;
                volIdx = 5;
                startIndex = 0;
            } else {
                throw new Error(this.getMissingColumnsError());
            }
        }

        const rows = [];
        for(let i = startIndex; i < lines.length; i++) {
            const cols = splitCSVLine(lines[i]);
            if(cols.length < 3) continue;

            const date = this.normalizeDateValue(cols[dateIdx]);
            const close = this.parseNumberValue(cols[closeIdx]);
            
            const فتح = openIdx >= 0 ? this.parseNumberValue(cols[openIdx]) : close;
            const high = highIdx >= 0 ? this.parseNumberValue(cols[highIdx]) : close;
            const low  = lowIdx >= 0 ? this.parseNumberValue(cols[lowIdx]) : close;
            const volume = volIdx >= 0 ? this.parseNumberValue(cols[volIdx]) : 0;

            if(date && !isNaN(close)) {
                rows.push({
                    date,
                    فتح: isNaN(فتح) ? close : فتح,
                    high: isNaN(high) ? close : high,
                    low: isNaN(low) ? close : low,
                    close,
                    volume: isNaN(volume) ? 0 : volume
                });
            }
        }

        rows.sort((a,b) => new Date(a.date) - new Date(b.date));
        if(rows.length < 2) throw new Error("لم يتم استخراج بيانات كافية من CSV");
        return rows;
    },

    parseJSON: function(jsonText) {
        let data;
        try { data = JSON.parse(jsonText); }
        catch(e) { throw new Error("JSON غير صالح"); }

        const arr = Array.isArray(data) ? data : (Array.isArray(data.rows) ? data.rows : null);
        if(!arr) throw new Error("JSON يجب أن يكون Array أو يحتوي rows[]");

        return this.normalizeRowObjects(arr);
    },

    parseExcelBuffer: function(arrayBuffer) {
        if(typeof XLSX === "undefined") {
            throw new Error("مكتبة Excel غير محمّلة");
        }
        const workbook = XLSX.read(arrayBuffer, { type: "array" });
        const firstSheet = workbook.SheetNames[0];
        if(!firstSheet) throw new Error("ملف Excel لا يحتوي على أوراق");
        const sheet = workbook.Sheets[firstSheet];
        const jsonRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
        if(!Array.isArray(jsonRows) || !jsonRows.length) {
            throw new Error("ملف Excel فارغ أو غير صالح");
        }
        return this.normalizeRowObjects(jsonRows);
    },

    normalizeRowObjects: function(arr) {
        const map = this.getColumnMapping();
        let validRowsFound = false;

        const rows = arr.map(o => {
            const date = this.pickColumnValue(o, map.date);
            const closeVal = this.pickColumnValue(o, map.close);
            
            if (date && closeVal !== undefined) {
                validRowsFound = true;
            }

            const close = this.parseNumberValue(closeVal);
            const openVal = this.pickColumnValue(o, map.open);
            const highVal = this.pickColumnValue(o, map.high);
            const lowVal = this.pickColumnValue(o, map.low);
            const volVal = this.pickColumnValue(o, map.volume);

            const فتح = this.parseNumberValue(openVal !== undefined ? openVal : close);
            const high = this.parseNumberValue(highVal !== undefined ? highVal : close);
            const low  = this.parseNumberValue(lowVal !== undefined ? lowVal : close);
            const volume = this.parseNumberValue(volVal !== undefined ? volVal : 0);

            return {
                date: this.normalizeDateValue(date),
                فتح: isNaN(فتح) ? close : فتح,
                high: isNaN(high) ? close : high,
                low: isNaN(low) ? close : low,
                close,
                volume: isNaN(volume) ? 0 : volume
            };
        }).filter(r => r.date && !isNaN(r.close));

        if(!validRowsFound) {
            throw new Error(this.getMissingColumnsError());
        }

        rows.sort((a,b) => new Date(a.date) - new Date(b.date));
        if(rows.length < 2) throw new Error("البيانات أقل من الحد الأدنى المطلوب للتحليل أو " + this.getMissingColumnsError());
        return rows;
    },


    parseCSVContract: function(csvText) {
        const rows = this.parseCSV(csvText);
        const lines = String(csvText || "").trim().split(/\r?\n/);
        const headers = lines.length ? splitCSVLine(lines[0]).map(h => h.trim()) : [];
        return {
            ok: true,
            rows,
            sourceType: this.detectSourceType(headers),
            sectorRows: null,
            warnings: [],
            errors: []
        };
    },

    parseJSONContract: function(jsonText) {
        const rows = this.parseJSON(jsonText);
        return {
            ok: true,
            rows,
            sourceType: "JSON",
            sectorRows: null,
            warnings: [],
            errors: []
        };
    },

    parseExcelContract: function(arrayBuffer) {
        const rows = this.parseExcelBuffer(arrayBuffer);
        return {
            ok: true,
            rows,
            sourceType: "EXCEL",
            sectorRows: null,
            warnings: [],
            errors: []
        };
    },

    loadContractFromFile: function(file) {
        return new Promise((resolve, reject) => {
            const ext = (file.name.split('.').pop() || "").toLowerCase();
            const reader = new FileReader();

            reader.onload = e => {
                try {
                    let contract;
                    if(ext === "json") {
                        contract = this.parseJSONContract(e.target.result);
                    } else if(ext === "csv" || ext === "txt") {
                        contract = this.parseCSVContract(e.target.result);
                    } else if(ext === "xlsx" || ext === "xls") {
                        contract = this.parseExcelContract(e.target.result);
                    } else {
                        throw new Error("نوع الملف غير مدعوم. استخدم CSV أو JSON أو XLS/XLSX");
                    }
                    resolve(contract);
                } catch(err) {
                    reject(err);
                }
            };

            reader.onerror = () => reject(new Error("تعذر قراءة الملف"));

            if(ext === "xlsx" || ext === "xls") reader.readAsArrayBuffer(file);
            else reader.readAsText(file);
        });
    },

    loadFromFile: function(file) {
        return new Promise((resolve, reject) => {
            const ext = (file.name.split('.').pop() || "").toLowerCase();
            const reader = new FileReader();

            reader.onload = e => {
                try {
                    const contract = ext === "json"
                        ? this.parseJSONContract(e.target.result)
                        : (ext === "csv" || ext === "txt")
                            ? this.parseCSVContract(e.target.result)
                            : (ext === "xlsx" || ext === "xls")
                                ? this.parseExcelContract(e.target.result)
                                : null;
                    if(!contract) throw new Error("نوع الملف غير مدعوم. استخدم CSV أو JSON أو XLS/XLSX");
                    resolve(contract.rows);
                } catch(err) {
                    reject(err);
                }
            };

            reader.onerror = () => reject(new Error("تعذر قراءة الملف"));

            if(ext === "xlsx" || ext === "xls") {
                reader.readAsArrayBuffer(file);
            } else {
                reader.readAsText(file);
            }
        });
    }
};

// Multi-stock screener: parse any CSV/JSON/XLS/XLSX into raw row objects
dataEngine.parseFileToRows = function(file) {
    return new Promise((resolve, reject) => {
        const ext = (file.name.split('.').pop() || "").toLowerCase();
        const reader = new FileReader();

        reader.onload = e => {
            try {
                let rows;
                if(ext === "json") {
                    const data = JSON.parse(e.target.result);
                    rows = Array.isArray(data) ? data : (Array.isArray(data.rows) ? data.rows : []);
                } else if(ext === "csv" || ext === "txt") {
                    rows = parseGenericCSV(e.target.result);
                } else if(ext === "xlsx" || ext === "xls") {
                    if(typeof XLSX === "undefined") throw new Error("مكتبة Excel غير محمّلة");
                    const workbook = XLSX.read(e.target.result, { type: "array" });
                    const firstSheet = workbook.SheetNames[0];
                    if(!firstSheet) throw new Error("ملف Excel لا يحتوي على أوراق");
                    rows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: "" });
                } else {
                    throw new Error("نوع الملف غير مدعوم");
                }

                if(!Array.isArray(rows) || rows.length === 0) {
                    throw new Error("لم يتم استخراج أي صفوف من الملف");
                }
                resolve(rows);
            } catch(err) {
                reject(err);
            }
        };

        reader.onerror = () => reject(new Error("تعذر قراءة الملف"));

        if(ext === "xlsx" || ext === "xls") {
            reader.readAsArrayBuffer(file);
        } else {
            reader.readAsText(file);
        }
    });
};



dataEngine.parsePercentValue = function(v) {
    if (v === null || v === undefined) return NaN;
    const s = String(v).replace(/[%،]/g, '').replace(/,/g, '').trim();
    if (!s) return NaN;
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : NaN;
};

dataEngine.extractSectorChangeFromRows = function(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;
    const aliases = [
        'change %','change%','change_percent','changepercent','percent change','pct change','chg %','chg%','التغير %','التغير%','التغيير %','التغيير%','نسبة التغير','التغير','التغيير','التغير اليومي'
    ];
    const latest = rows[rows.length - 1] || rows[0];
    const keys = Object.keys(latest || {});
    let val;
    for (const k of keys) {
        const nk = this.sanitizeHeader(k);
        if (aliases.some(a => nk === this.sanitizeHeader(a) || nk.includes(this.sanitizeHeader(a)))) { val = latest[k]; break; }
    }
    const pct = this.parsePercentValue(val);
    if (!Number.isFinite(pct)) return null;
    return {
        mode: 'daily_change',
        dailyChangePct: pct,
        periodChangePct: pct,
        latestClose: NaN,
        rowsCount: rows.length
    };
};

dataEngine.summarizePriceRows = function(rows) {
    if (!Array.isArray(rows) || rows.length < 2) return null;
    const nrows = rows.slice().sort((a,b)=> new Date(a.date) - new Date(b.date));
    const last = nrows[nrows.length-1];
    const prev = nrows[nrows.length-2];
    const lookback = nrows[Math.max(0, nrows.length-21)];
    const lastClose = Number(last.close);
    const prevClose = Number(prev.close);
    const lookbackClose = Number(lookback.close);
    if (!Number.isFinite(lastClose) || !Number.isFinite(prevClose) || prevClose === 0) return null;
    const dailyChangePct = ((lastClose - prevClose) / prevClose) * 100;
    const periodChangePct = (Number.isFinite(lookbackClose) && lookbackClose !== 0)
        ? ((lastClose - lookbackClose) / lookbackClose) * 100
        : dailyChangePct;
    return {
        mode: 'history',
        dailyChangePct,
        periodChangePct,
        latestClose: lastClose,
        rowsCount: nrows.length,
        startDate: nrows[0].date,
        endDate: last.date
    };
};

dataEngine.analyzeSectorReferenceRows = function(rows) {
    try {
        const norm = this.normalizeRowObjects(rows);
        const sum = this.summarizePriceRows(norm);
        if (sum) return sum;
    } catch(e) {}
    return this.extractSectorChangeFromRows(rows);
};

dataEngine.loadSectorReferenceFile = async function(file) {
    const rawRows = await this.parseFileToRows(file);
    const summary = this.analyzeSectorReferenceRows(rawRows);
    if (!summary) throw new Error('تعذر فهم ملف القطاع/المرجع. ارفع ملف تاريخي OHLCV أو ملف يحتوي Change %.');
    const sectorMeta = this.detectSectorType(file);
    return {
        name: file.name,
        rows: rawRows,
        sectorRows: rawRows,
        sourceType: 'SECTOR_REFERENCE',
        sectorType: sectorMeta.kind,
        sectorSymbol: sectorMeta.symbol,
        sectorName: sectorMeta.sector,
        ...summary
    };
};
function parseGenericCSV(csvText) {
    const lines = String(csvText || "").split(/\r?\n/).filter(l => l.trim().length);
    if(lines.length < 2) return [];
    const headers = splitCSVLine(lines[0]).map(h => h.trim());
    const out = [];
    for(let i = 1; i < lines.length; i++){
        const cols = splitCSVLine(lines[i]);
        if(!cols.length) continue;
        const row = {};
        for(let c = 0; c < headers.length; c++){
            row[headers[c]] = (cols[c] ?? "").trim();
        }
        out.push(row);
    }
    return out;
}

function splitCSVLine(line) {
    const res = [];
    let cur = "", inQ = false;
    for(let i = 0; i < line.length; i++){
        const ch = line[i];
        if(ch === '"'){
            if(inQ && line[i+1] === '"'){ cur += '"'; i++; }
            else inQ = !inQ;
        } else if(ch === ',' && !inQ){
            res.push(cur); cur = "";
        } else {
            cur += ch;
        }
    }
    res.push(cur);
    return res;
}
