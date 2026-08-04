/* ==========================================================================
   SETTINGS: CSV IMPORT + PHARMACOGENOMIC PROFILE
   ========================================================================== */
import { S, UI, esc, $, active, save } from '../../state/store.js';
import { METRICS } from '../../engine/goal-layer.js';
import { parseCSV, suggestMetricMapping, suggestLabMapping, importMetrics, importLabs } from '../../engine/import.js';
import { PGX_ENZYMES, PGX_STATUS, pgxProfile, setPgx, pgxStackReport } from '../../engine/pgx.js';
import { ico } from '../icons.js';
import { modal, closeModal } from './editor-labs-journal.js';
import { render } from './today.js';

UI.importDraft = UI.importDraft || null;

export function renderImportPanel(){
  const el = $('#importPanel'); if (!el) return;
  el.innerHTML =
    '<p style="font-size:12.5px;color:var(--ink-2);margin:0 0 14px;line-height:1.6">Every engine in this app (energy model, causal inference, hypothesis testing) is only as good as what gets logged. Import a CSV export from a wearable or a lab portal instead of typing days in by hand — works with any CSV, since export column names vary by device and app version. You confirm the column mapping before anything is imported.</p>' +
    '<div class="row"><button class="btn pri" id="btnImportMetrics">' + ico('up') + 'Import metrics CSV</button>' +
    '<button class="btn" id="btnImportLabs">' + ico('up') + 'Import lab results CSV</button></div>' +
    '<div class="hint">Metrics CSV: one row per day, one column per metric (sleep, HRV, steps, ...). Lab CSV: one row per result (date, marker, value, unit).</div>';
  $('#btnImportMetrics').onclick = () => openImportModal('metrics');
  $('#btnImportLabs').onclick = () => openImportModal('labs');
}

function openImportModal(kind){
  UI.importDraft = { kind, parsed: null, mapping: null };
  modal(
    '<div class="row" style="align-items:flex-start"><div style="flex:1"><h3>' + (kind === 'metrics' ? 'Import metrics CSV' : 'Import lab results CSV') + '</h3>' +
    '<div class="msub">' + (kind === 'metrics' ? 'One row per day, any number of metric columns' : 'One row per result: date, marker, value, and optionally unit') + '</div></div>' +
    '<button class="mclose" aria-label="Close" onclick="closeModal()">' + ico('x') + '</button></div>' +
    '<div class="field"><label>CSV file</label><input type="file" id="imp_file" accept=".csv,text/csv"></div>' +
    '<div id="imp_body"></div>'
  );
  $('#imp_file').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCSV(String(reader.result || ''));
      if (!parsed.headers.length){ $('#imp_body').innerHTML = '<div class="empty" style="padding:16px">Could not find any columns in that file.</div>'; return; }
      UI.importDraft.parsed = parsed;
      renderMappingStep();
    };
    reader.readAsText(f);
  };
}

function renderMappingStep(){
  const { kind, parsed } = UI.importDraft;
  const { headers, rows } = parsed;
  let mappingHtml, initialMapping;
  if (kind === 'metrics'){
    const sug = suggestMetricMapping(headers);
    initialMapping = { dateCol: sug.dateCol, map: sug.map };
    const metricOptions = k => METRICS.map(m => '<option value="' + m.k + '"' + (sug.map[k] === m.k ? ' selected' : '') + '>' + esc(m.n) + '</option>').join('');
    mappingHtml =
      '<div class="field"><label>Date column</label><select id="imp_date">' +
      headers.map(h => '<option value="' + esc(h) + '"' + (h === sug.dateCol ? ' selected' : '') + '>' + esc(h) + '</option>').join('') + '</select></div>' +
      '<div class="lbl2" style="margin-top:14px">Metric columns</div>' +
      headers.filter(h => h !== sug.dateCol).map(h =>
        '<div class="row" style="margin-bottom:6px"><span style="min-width:160px;font-size:12.5px;color:var(--ink-2)">' + esc(h) + '</span>' +
        '<select class="imp_metric_col" data-col="' + esc(h) + '" style="flex:1"><option value="">(ignore this column)</option>' + metricOptions(h) + '</select></div>'
      ).join('');
  } else {
    const sug = suggestLabMapping(headers);
    initialMapping = sug;
    const sel = (id, chosen) => '<select id="' + id + '"><option value="">(none)</option>' +
      headers.map(h => '<option value="' + esc(h) + '"' + (h === chosen ? ' selected' : '') + '>' + esc(h) + '</option>').join('') + '</select>';
    mappingHtml =
      '<div class="grid g2" style="gap:0 14px">' +
      '<div class="field"><label>Date column</label>' + sel('imp_lab_date', sug.dateCol) + '</div>' +
      '<div class="field"><label>Marker column</label>' + sel('imp_lab_marker', sug.markerCol) + '</div>' +
      '<div class="field"><label>Value column</label>' + sel('imp_lab_value', sug.valueCol) + '</div>' +
      '<div class="field"><label>Unit column (optional)</label>' + sel('imp_lab_unit', sug.unitCol) + '</div>' +
      '</div>';
  }
  const previewRows = rows.slice(0, 5);
  $('#imp_body').innerHTML =
    '<div class="hint" style="margin:10px 0">' + rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' found. First few, for a sanity check:</div>' +
    '<div style="overflow-x:auto"><table><thead><tr>' + headers.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
    previewRows.map(r => '<tr>' + headers.map(h => '<td class="num">' + esc(r[h]) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>' +
    '<div class="lbl2" style="margin-top:16px">Column mapping — check this before importing</div>' +
    mappingHtml +
    '<div class="row" style="margin-top:16px"><button class="btn pri" id="imp_go">Import ' + rows.length + ' row' + (rows.length === 1 ? '' : 's') + '</button>' +
    '<span class="sp"></span><button class="btn" onclick="closeModal()">Cancel</button></div>' +
    '<div id="imp_result"></div>';
  $('#imp_go').onclick = () => runImport(kind, headers);
}

function runImport(kind, headers){
  const { parsed } = UI.importDraft;
  let summary;
  if (kind === 'metrics'){
    const dateCol = $('#imp_date').value;
    const mapping = {};
    document.querySelectorAll('.imp_metric_col').forEach(sel => { if (sel.value) mapping[sel.dataset.col] = sel.value; });
    if (!Object.keys(mapping).length){ $('#imp_result').innerHTML = '<div class="disc" style="margin-top:12px">Map at least one column to a metric first.</div>'; return; }
    summary = importMetrics(parsed.rows, dateCol, mapping);
    $('#imp_result').innerHTML = '<div class="disc" style="margin-top:14px"><b>Imported.</b> ' + summary.imported + ' day(s) updated across ' + summary.days + ' date(s).' +
      (summary.warnings.length ? '<br>' + summary.warnings.map(esc).join('<br>') : '') + '</div>' +
      '<div class="row" style="margin-top:10px"><button class="btn pri" onclick="closeModal()">Done</button></div>';
  } else {
    const cols = { dateCol: $('#imp_lab_date').value, markerCol: $('#imp_lab_marker').value, valueCol: $('#imp_lab_value').value, unitCol: $('#imp_lab_unit').value };
    summary = importLabs(parsed.rows, cols);
    $('#imp_result').innerHTML = '<div class="disc" style="margin-top:14px"><b>Imported.</b> ' + summary.imported + ' result(s) added.' +
      (summary.warnings.length ? '<br>' + summary.warnings.map(esc).join('<br>') : '') + '</div>' +
      '<div class="row" style="margin-top:10px"><button class="btn pri" onclick="closeModal()">Done</button></div>';
  }
  render();
}

/* ── pharmacogenomic profile form ─────────────────────────────────────── */
export function renderPgxForm(){
  const el = $('#pgxForm'); if (!el) return;
  const profile = pgxProfile();
  el.innerHTML =
    '<p style="font-size:12.5px;color:var(--ink-2);margin:0 0 14px;line-height:1.6">If you know your metaboliser status for any of these — from a clinical pharmacogenomic panel, not a consumer ancestry report — recording it here turns the generic caution already written into a compound\'s monograph into a note that says specifically why it applies to you. This adds nothing beyond what is already in the library text; it just surfaces the relevant part more prominently. Leave anything you do not know as "Not recorded".</p>' +
    PGX_ENZYMES.map(e =>
      '<div class="row" style="margin-bottom:8px"><span style="min-width:90px;font-weight:600;font-size:12.5px">' + esc(e.n) + '</span>' +
      '<select id="pgx_' + e.k + '" style="flex:1">' +
      PGX_STATUS.map(s => '<option value="' + s.k + '"' + ((profile[e.k] || 'unknown') === s.k ? ' selected' : '') + '>' + esc(s.n) + '</option>').join('') +
      '</select></div>'
    ).join('') +
    '<div class="hint">' + PGX_ENZYMES.map(e => '<b>' + esc(e.n) + '</b> — ' + esc(e.d)).join('<br><br>') + '</div>' +
    pgxSummaryHtml();
  PGX_ENZYMES.forEach(e => {
    $('#pgx_' + e.k).onchange = ev => { setPgx(e.k, ev.target.value); renderPgxForm(); };
  });
}

function pgxSummaryHtml(){
  const report = pgxStackReport();
  if (!report.declared.length) return '';
  if (!report.items.length) return '<div class="disc" style="margin-top:14px"><b>Nothing in your current stack is affected.</b> None of your active compounds are tagged as metabolised by an enzyme you have recorded a non-normal status for.</div>';
  return '<div class="lbl2" style="margin-top:18px">Relevant to your current stack</div>' +
    report.items.map(({ item, matches }) =>
      '<div class="drv"><span><b style="color:var(--ink)">' + esc(item.name) + '</b> — ' +
      matches.map(m => esc(m.enzyme) + ' (' + esc(m.statusLabel).toLowerCase() + ')').join(', ') +
      '</span></div>'
    ).join('') +
    '<div class="hint" style="margin-top:8px">Open each compound\'s monograph — the Overview tab now includes a note pointing back at the relevant part of its Cautions.</div>';
}
