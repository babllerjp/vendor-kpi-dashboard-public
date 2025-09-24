(async function(){
  const setStatus = (msg) => { const el = document.getElementById('status'); if(el) el.textContent = msg; };
  try {
    setStatus('Loading data…');
    const [focusResp, allResp] = await Promise.allSettled([
      fetch('./data/data.json').then(r=>r.json()),
      fetch('./data/all_sites.json').then(r=>r.json())
    ]);
    const focusData = focusResp.status==='fulfilled' ? focusResp.value : [];
    const allSitesData = allResp.status==='fulfilled' ? allResp.value : [];
    setStatus(`Loaded Focus: ${focusData.length} • All Sites: ${allSitesData.length}`);

    const datasets = {
      focus: {
        label: 'Focus Vendors',
        data: focusData,
        nameKey: 'vendor_site',
        columns: [
          { key:'vendor_site', label:'Vendor/Site', type:'text' },
          { key:'week_beginning', label:'Week Beginning', type:'text' },
          { key:'adherence', label:'Adherence', type:'pct', metric:'adherence' },
          { key:'qa', label:'QA', type:'num', metric:'qa' },
          { key:'qa_survey_count', label:'QA Evaluation Count', type:'num' },
          { key:'csat', label:'CSAT', type:'pct', metric:'csat' },
          { key:'cph', label:'CPH', type:'num', metric:'cph' },
          { key:'csat_survey_count', label:'CSAT Survey Count', type:'num' }
        ],
        charts: [
          { key:'adherence', title:'Adherence by Vendor/Site', color:'#2ea043', isPct:true, goal:95 },
          { key:'qa', title:'QA by Vendor/Site', color:'#3b82f6', goal:90 },
          { key:'csat', title:'CSAT by Vendor/Site', color:'#22c55e', isPct:true, goal:90 },
          { key:'cph', title:'CPH by Vendor/Site (higher is better)', color:'#f59e0b' }
        ],
        kpis: {
          adh: d=>avg(d, x=>x.adherence),
          qa: d=>avg(d, x=>x.qa),
          csat: d=>avg(d, x=>x.csat),
          cph: d=>avg(d, x=>x.cph)
        }
      },
      all: {
        label: 'All Sites',
        data: allSitesData,
        nameKey: 'site_country',
        columns: [
          { key:'site_country', label:'BPO Site and Country', type:'text' },
          { key:'week_beginning', label:'Week Beginning', type:'text' },
          { key:'cph', label:'Cases per Hour', type:'num', metric:'cph' },
          { key:'available_adherence', label:'Available Adherence', type:'pct', metric:'adherence' },
          { key:'qa_overall', label:'QA Score (Overall)', type:'num', metric:'qa' },
          { key:'qa_survey_count', label:'QA Evaluation Count', type:'num' },
          { key:'qa_phone', label:'Phone QA Score', type:'num', metric:'qa' },
          { key:'qa_msg', label:'MSG QA Score', type:'num', metric:'qa' },
          { key:'qa_email', label:'Email QA Score', type:'num', metric:'qa' },
          { key:'csat_phone', label:'Phone CSAT', type:'pct', metric:'csat_phone' },
          { key:'csat_msg', label:'Messaging CSAT', type:'pct', metric:'csat_msg' },
          { key:'csat_email', label:'Email CSAT', type:'pct', metric:'csat_email' },
          { key:'csat_survey_count', label:'CSAT Survey Count', type:'num' }
        ],
        charts: [
          { key:'available_adherence', title:'Available Adherence by Site', color:'#2ea043', isPct:true },
          { key:'qa_overall', title:'Overall QA Score', color:'#3b82f6', goal:90 },
          { key:'qa_phone', title:'Phone QA Score', color:'#60a5fa', goal:90 },
          { key:'qa_msg', title:'Messaging QA Score', color:'#93c5fd', goal:90 },
          { key:'qa_email', title:'Email QA Score', color:'#a78bfa', goal:90 },
          { key:'csat_phone', title:'Phone CSAT (goal 85%)', color:'#22c55e', isPct:true, goal:85 },
          { key:'csat_msg', title:'Messaging CSAT (goal 90%)', color:'#16a34a', isPct:true, goal:90 },
          { key:'csat_email', title:'Email CSAT (goal 65%)', color:'#10b981', isPct:true, goal:65 },
          { key:'cph', title:'Cases per Hour (higher is better)', color:'#f59e0b' }
        ],
        kpis: {
          adh: d=>avg(d, x=>x.available_adherence),
          qa: d=>avg(d, x=> (x.qa_overall ?? mean([x.qa_phone,x.qa_msg,x.qa_email]) ?? 0)),
          csat: d=>avg(d, x=> (mean([x.csat_phone,x.csat_msg,x.csat_email]) ?? 0)),
          cph: d=>avg(d, x=>x.cph)
        }
      }
    };

    // Utilities
    const avg = (arr, sel=x=>x) => arr.length ? arr.reduce((a,b)=>a+Number(sel(b)||0),0)/arr.length : 0;
    const mean = (vals) => { const nums = vals.filter(v=>v!=null && v!=='' && !Number.isNaN(Number(v))).map(Number); return nums.length ? nums.reduce((a,b)=>a+b,0)/nums.length : null; };
    const fmtPct = v => (v==null?'-':Number(v).toFixed(1)+'%');
    const fmtNum = v => (v==null?'-':Number(v).toFixed(2));

    // Robust color coding: detect channel from key first, then metric fallback

    // --- Injected: filter to most recent week_beginning per dataset ---
    function toDate(v){ try{ return new Date(v); }catch(e){ return null; } }
    function latestWeek(arr){
      const weeks = Array.from(new Set(arr.map(r=>r && r.week_beginning).filter(Boolean)));
      if(!weeks.length) return null;
      // choose the max by Date, fallback to string compare
      let best = weeks[0];
      for(const w of weeks){ if(toDate(w) > toDate(best)) best = w; }
      return best;
    }
    const lwFocus = latestWeek(datasets.focus.data);
    if(lwFocus){ datasets.focus.data = datasets.focus.data.filter(r=>r.week_beginning===lwFocus); }
    const lwAll = latestWeek(datasets.all.data);
    if(lwAll){ datasets.all.data = datasets.all.data.filter(r=>r.week_beginning===lwAll); }
    // --- End injected block ---
    let currentKey = 'focus';
    let charts = [];

    const nextFrame = () => new Promise(r => requestAnimationFrame(()=>r()))

    const renderCharts = async (conf) => {
      const safeMode = document.getElementById('safeMode')?.checked;
      const container = document.getElementById('charts');
      container.innerHTML = '';
      charts.forEach(c=>c.destroy && c.destroy()); charts = [];
      if (safeMode) { setStatus('Safe mode: tables only.'); return; }
      const labels = conf.data.map(d=>d[conf.nameKey]);
      // Auto-append Case Count chart if cases_count present
      try {
        const hasCases = Array.isArray(conf.data) && conf.data.some(r=> r && r.cases_count!=null);
        if (hasCases && !conf.charts.some(c=>c.key==='cases_count')) {
          
        }
      } catch(e) { /* no-op */ }
      for(const ch of conf.charts){
        const wrap = document.createElement('div');
        wrap.className = 'chart-card';
        const h = document.createElement('h3'); h.textContent = ch.title;
        const canvas = document.createElement('canvas');
        wrap.appendChild(h); wrap.appendChild(canvas); container.appendChild(wrap);
        await nextFrame();
        const ctx = canvas.getContext('2d');
        if (!ctx) { const p=document.createElement('p'); p.textContent='Canvas context not available'; p.style.color='#ffb4b4'; wrap.appendChild(p); continue; }
        const values = conf.data.map(d => Number(d[ch.key] ?? 0));
        const datasetsCfg = [ { type:'bar', data: values, backgroundColor: ch.color, label: ch.title } ];
        if (ch.goal != null) {
          const goalArr = labels.map(()=> Number(ch.goal));
          const goalLabel = `Goal ${ch.goal}${ch.isPct?'%':''}`;
          datasetsCfg.push({ type:'line', label: goalLabel, data: goalArr, borderColor: 'rgba(200,200,220,0.8)', borderWidth: 2, borderDash: [6,6], pointRadius: 0, tension: 0, fill: false });
        }
        try {
          const c = new Chart(ctx, { data: { labels, datasets: datasetsCfg }, options: { responsive:true, plugins:{ legend:{ display:true } }, scales:{ y:{ beginAtZero:true } } } });
          charts.push(c);
        } catch (e) { console.error('Chart render failed', e); const p = document.createElement('p'); p.textContent = 'Chart failed to render.'; p.style.color='#ffb4b4'; wrap.appendChild(p); }
      }
    };

    const renderKPIs = (conf) => {
      const d = conf.data;
      document.getElementById('week-beginning').textContent = d[0]?.week_beginning || '—';
      document.getElementById('kpi-adherence').textContent = fmtPct(conf.kpis.adh(d));
      const qaVal = conf.kpis.qa(d);
      document.getElementById('kpi-qa').textContent = qaVal==null?'-':Number(qaVal).toFixed(1);
      document.getElementById('kpi-csat').textContent = fmtPct(conf.kpis.csat(d));
      document.getElementById('kpi-cph').textContent = fmtNum(conf.kpis.cph(d));
    };

    const buildTable = (conf) => {
      const theadRow = document.getElementById('tableHeadRow');
      theadRow.innerHTML = '';
      for(const col of conf.columns){
        const th = document.createElement('th');
        th.textContent = col.label; th.dataset.key = col.key; if(['num','pct'].includes(col.type)) th.classList.add('num');
        theadRow.appendChild(th);
      }
    };

    let tableData = [];
    const renderTableBody = (conf) => {
      const tbody = document.querySelector('#dataTable tbody');
      tbody.innerHTML = '';
      for(const r of tableData){
        const tds = conf.columns.map(col=>{
          const v = r[col.key];
          if(col.type==='text') return `<td>${v??''}</td>`;
          if(col.type==='num') return `<td class="num"><span class="badge ${colorCls(col.metric, Number(v), col.key, r)}">${v==null?'-':Number(v).toFixed(1)}</span></td>`;
          if(col.type==='pct') return `<td class="num"><span class="badge ${colorCls(col.metric, Number(v), col.key, r)}">${v==null?'-':Number(v).toFixed(1)+'%'}</span></td>`;
          return `<td>${v??''}</td>`;
        }).join('');
        const tr = document.createElement('tr'); tr.innerHTML = tds; document.querySelector('#dataTable tbody').appendChild(tr);
      }
      setStatus(`Rendered ${tableData.length} rows for ${conf.label}`);
    };

    const attachSorting = (conf) => {
      document.querySelectorAll('#dataTable thead th').forEach(th=>{
        th.onclick = () => {
          const key = th.dataset.key; if(!key) return;
          const col = conf.columns.find(c=>c.key===key);
          const isNum = col && (col.type==='num' || col.type==='pct');
          const dir = th.dataset.dir==='asc'?'desc':'asc';
          document.querySelectorAll('#dataTable thead th').forEach(h=>h.removeAttribute('data-dir'));
          th.dataset.dir = dir;
          tableData.sort((a,b)=>{ const va = a[key]; const vb = b[key]; const cmp = isNum ? (Number(va||0) - Number(vb||0)) : String(va||'').localeCompare(String(vb||'')); return dir==='asc'?cmp:-cmp; });
          renderTableBody(conf);
        };
      });
    };

    const renderDashboard = async (key) => {
      const conf = datasets[key];
      if(!conf) { setStatus('Missing dataset: '+key); return; }
      renderKPIs(conf);
      await renderCharts(conf);
      buildTable(conf);
      // Optional Cases Count column if present in data
      try {
        const hasCases = Array.isArray(conf.data) && conf.data.some(r=> r && r.cases_count!=null);
        if (hasCases && !conf.columns.some(c=>c.key==='cases_count')) {
          
        }
      } catch(e) { /* no-op */ }

      tableData = [...conf.data];
      renderTableBody(conf);
      attachSorting(conf);

      const input = document.getElementById('search');
      input.value = '';
      input.oninput = () => { const q = input.value.toLowerCase(); tableData = conf.data.filter(d => String(d[conf.nameKey]||'').toLowerCase().includes(q)); renderTableBody(conf); };

      document.getElementById('downloadCsv').onclick = () => { const cols = conf.columns.map(c=>c.key); const rows = [conf.columns.map(c=>c.label).join(',')].concat(conf.data.map(r=>cols.map(k=>r[k]).join(','))); const blob = new Blob([rows.join('\n')], {type:'text/csv'}); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download = `${key}.csv`; a.click(); URL.revokeObjectURL(url); };
    };

    // Tab switching + safe mode re-render
    const tabEls = document.querySelectorAll('.tab');
    tabEls.forEach(btn=>btn.addEventListener('click',()=>{ tabEls.forEach(b=>b.classList.remove('active')); btn.classList.add('active'); currentKey = btn.dataset.tab; renderDashboard(currentKey); }));
    const sm = document.getElementById('safeMode'); if (sm) sm.addEventListener('change', ()=> renderDashboard(currentKey));

    // initial render
    renderDashboard(currentKey);
  } catch (err) {
    console.error('Dashboard initialization failed', err);
    const main = document.querySelector('main.container'); if (main) { main.innerHTML = `<div style=\"background:#2b2b2b;border:1px solid #555;border-radius:8px;padding:16px\">\n        <h3>Dashboard failed to load</h3>\n        <pre style=\"white-space:pre-wrap\">${String(err)}</pre>\n        <p>Please refresh. If it persists, report this.</p>\n      </div>`; }
    const s=document.getElementById('status'); if(s){ s.textContent='Error initializing: '+String(err); s.classList.add('error'); }
  }
})();

// ---- History rendering ----
async function loadHistory(){
  const wrap = document.getElementById('history-list'); if(!wrap) return;
  try{
    const res = await fetch('./history/history_index.json', {cache:'no-store'});
    if(!res.ok){ wrap.textContent='No history yet.'; return; }
    const items = await res.json();
    if(!Array.isArray(items) || !items.length){ wrap.textContent='No history yet.'; return; }
    const ul = document.createElement('ul'); ul.className='history-list';
    const fmt=(s)=>{ try{ const d=new Date(s); return d.toLocaleDateString('en-US',{month:'short',day:'2-digit',year:'numeric', timeZone:'America/Los_Angeles'});}catch(e){ return s; } };
    // quick links (two most recent prior)
    const ql = document.querySelector('.history-quick-links'); if(ql){
      const top2 = items.slice(0,2);
      if(top2.length){
        const title = document.createElement('div'); title.className='history-quick-title'; title.textContent='Previous windows:';
        const row = document.createElement('div'); row.className='history-quick-items';
        top2.forEach((it,i)=>{ const a=document.createElement('a'); a.href=it.url; a.textContent=`${fmt(it.window_start)} to ${fmt(it.window_end)} PT`; row.appendChild(a); if(i<top2.length-1){ const sep=document.createElement('span'); sep.textContent=' · '; row.appendChild(sep);} });
        ql.innerHTML=''; ql.appendChild(title); ql.appendChild(row);
      } else { ql.remove(); }
    }
    // full list
    items.forEach(it=>{ const li=document.createElement('li'); const a=document.createElement('a'); a.href=it.url; a.textContent = `${fmt(it.window_start)} to ${fmt(it.window_end)} PT`; li.appendChild(a); ul.appendChild(li); });
    wrap.innerHTML=''; wrap.appendChild(ul);
  }catch(e){ wrap.textContent='History unavailable'; }
}
async function loadSnapshotLink(){
  const a = document.getElementById('snapshot-link'); if(!a) return;
  try{
    const res = await fetch('./history/history_index.json', {cache:'no-store'});
    if(!res.ok){ a.style.display='none'; return; }
    const items = await res.json();
    if(!Array.isArray(items) || !items.length){ a.style.display='none'; return; }
    a.href = items[0].url;
  }catch(e){ a.style.display='none'; }
}
document.addEventListener('DOMContentLoaded', ()=>{ loadHistory(); loadSnapshotLink(); });
const defaultGoals = {
  adherence: 90,
  qa: 90,
  csat: 90,
  csat_phone: 85,
  csat_msg: 90,
  csat_email: 65,
};

// Region helpers for QA goal overrides
function parseCountryFromName(name){
  try{
    if(!name) return '';
    const parts = String(name).split(' - ');
    const token = parts[parts.length-1].trim();
    return token;
  }catch(e){ return ''; }
}
function regionForCountry(countryToken){
  const t = String(countryToken||'').toUpperCase();
  const NA = new Set(['US','USA','UNITED STATES','CA','CAN','CANADA','MX','MEXICO']);
  const AU = new Set(['AU','AUS','AUSTRALIA']);
  const JP = new Set(['JP','JPN','JAPAN']);
  const EU = new Set([
    'PT','PRT','PORTUGAL','IE','IRL','IRELAND','ES','ESP','SPAIN','FR','FRA','FRANCE','DE','DEU','GERMANY','NL','NLD','NETHERLANDS','BE','BEL','BELGIUM','IT','ITA','ITALY','PL','POL','POLAND','RO','ROU','ROMANIA','CZ','CZE','CZECHIA','SK','SVK','SLOVAKIA','HU','HUN','HUNGARY','AT','AUT','AUSTRIA','SE','SWE','SWEDEN','DK','DNK','DENMARK','FI','FIN','FINLAND','NO','NOR','NORWAY','UK','GB','GBR','UNITED KINGDOM','ENGLAND','SCOTLAND','WALES','NI'
  ]);
  if(NA.has(t)) return 'NA';
  if(AU.has(t)) return 'AU';
  if(JP.has(t)) return 'JP';
  if(EU.has(t)) return 'EU';
  return 'OTHER';
}
function qaGoalForRow(row, key, fallback){
  const isAll = key && (String(key).toLowerCase().includes('all'));
  const nameKey = isAll ? 'site_country' : 'vendor_site';
  const nm = row && (row[nameKey] ?? row['site_country'] ?? row['vendor_site']);
  const country = parseCountryFromName(nm);
  const region = regionForCountry(country);
  if(region==='NA') return 90;
  if(region==='AU' || region==='EU' || region==='JP') return 85;
  return (fallback ?? 90);
}

function colorCls(metric, val, key, row){
  if(val==null) return '';
  const m = String(metric||'').toLowerCase();
  // Non-goal metric: CPH uses fixed thresholds (higher is better)
  if(m==='cph') return val>=3.5?'good':val>=2.5?'warn':'bad';
  // Determine goal
  let goal = defaultGoals[m];
  // For generic csat metric, infer channel from key
  const k = String(key||'').toLowerCase();
  if(m==='csat'){
    if(k.includes('email')) goal = defaultGoals.csat_email;
    else if(k.includes('phone')||k.includes('voice')) goal = defaultGoals.csat_phone;
    else if(k.includes('msg')||k.includes('message')) goal = defaultGoals.csat_msg;
  }
  if(m==='qa'){ goal = qaGoalForRow(row, key, goal); }
  if(goal==null) return '';
  if(val >= goal) return 'good';
  if(val >= goal - 5) return 'warn';
  return 'bad';
}
