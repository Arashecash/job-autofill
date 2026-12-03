/**
 * Job Autofill → Google Sheets tracker.
 *
 * Paste this into your sheet (Extensions → Apps Script), then
 * Deploy → New deployment → Web app, "Execute as: Me", "Who has access: Anyone".
 * Copy the web app URL into the extension's settings.
 *
 * It only reads and writes the tab named in SHEET_NAME. Columns are found by
 * their header text, so you can reorder or rename them within the aliases below.
 */
const SHEET_NAME = '2027 Tracker';
const SECRET = '__SECRET__'; // the extension's settings page fills this in when you copy the script

const COLUMNS = {
  number: ['#', 'no', 'number'],
  date: ['date applied', 'applied on', 'date'],
  company: ['company', 'employer'],
  role: ['role', 'position', 'job title', 'title'],
  link: ['job link', 'link', 'url', 'job url'],
  source: ['source'],
  location: ['country / remote type', 'location / remote type', 'location', 'country', 'remote type'],
  salary: ['salary range', 'salary'],
  status: ['status'],
  lastUpdate: ['last update', 'updated'],
  notes: ['notes', 'note'],
};

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return out({ ok: false, error: 'Bad request' });
  }
  const secret = PropertiesService.getScriptProperties().getProperty('SECRET') || SECRET;
  if (!secret || secret === '__SECRET__' || body.secret !== secret) return out({ ok: false, error: 'Wrong secret' });

  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  if (!sheet) return out({ ok: false, error: 'No tab named "' + SHEET_NAME + '"' });
  const cols = headerMap(sheet);
  if (!cols.company) return out({ ok: false, error: 'No "Company" column in ' + SHEET_NAME });

  if (body.action === 'ping') return out({ ok: true, sheet: SHEET_NAME, spreadsheet: SpreadsheetApp.getActive().getName() });

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const job = body.job || {};
    const existing = findRow(sheet, cols, job);
    if (body.action === 'lookup') {
      if (!existing) return out({ ok: true, found: false });
      return out({ ok: true, found: true, row: existing, values: readRow(sheet, cols, existing) });
    }
    if (body.action !== 'save') return out({ ok: false, error: 'Unknown action' });

    const today = new Date();
    if (existing) {
      // Update: fill blanks, and change status if one was given.
      const cur = readRow(sheet, cols, existing);
      for (const key of ['company', 'role', 'link', 'source', 'location', 'salary', 'notes']) {
        if (job[key] && !cur[key]) setCell(sheet, existing, cols[key], job[key]);
      }
      if (job.status) setCell(sheet, existing, cols.status, job.status);
      setCell(sheet, existing, cols.lastUpdate, today);
      return out({ ok: true, updated: true, row: existing });
    }

    const row = firstFreeRow(sheet, cols);
    setCell(sheet, row, cols.number, nextNumber(sheet, cols, row));
    setCell(sheet, row, cols.date, job.date ? new Date(job.date + 'T12:00:00') : today);
    for (const key of ['company', 'role', 'link', 'source', 'location', 'salary', 'status', 'notes']) {
      if (job[key]) setCell(sheet, row, cols[key], job[key]);
    }
    setCell(sheet, row, cols.lastUpdate, today);
    return out({ ok: true, added: true, row: row });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return out({ ok: true, info: 'Job Autofill tracker endpoint. Use POST.' });
}

// ------------------------------------------------------------------ helpers
function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function norm(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function headerMap(sheet) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(norm);
  const map = {};
  for (const key in COLUMNS) {
    for (const alias of COLUMNS[key]) {
      const i = headers.indexOf(alias);
      if (i >= 0) { map[key] = i + 1; break; }
    }
  }
  return map;
}

function normLink(u) {
  u = String(u || '').trim();
  if (!u) return '';
  const li = u.match(/linkedin\.com\/jobs\/(?:view\/|.*[?&]currentJobId=)(\d+)/);
  if (li) return 'linkedin:' + li[1];
  return u.replace(/#.*$/, '').replace(/[?&](utm_[^=&]+|gh_src|lever-source|source|ref)=[^&]*/g, '').replace(/[?&]$/, '').replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/, '').toLowerCase();
}

function dataRows(sheet) {
  return Math.max(sheet.getLastRow() - 1, 0);
}

function findRow(sheet, cols, job) {
  const n = dataRows(sheet);
  if (!n) return 0;
  if (job.link && cols.link) {
    const want = normLink(job.link);
    const links = sheet.getRange(2, cols.link, n, 1).getValues();
    for (let i = 0; i < n; i++) if (want && normLink(links[i][0]) === want) return i + 2;
  }
  if (job.company && job.role && cols.role) {
    const vals = sheet.getRange(2, 1, n, sheet.getLastColumn()).getValues();
    for (let i = 0; i < n; i++) {
      if (norm(vals[i][cols.company - 1]) === norm(job.company) && norm(vals[i][cols.role - 1]) === norm(job.role)) return i + 2;
    }
  }
  return 0;
}

/** First row whose Company and Job link cells are empty (rows may be pre-formatted with checkboxes). */
function firstFreeRow(sheet, cols) {
  const n = dataRows(sheet);
  if (n) {
    const comp = sheet.getRange(2, cols.company, n, 1).getValues();
    const link = cols.link ? sheet.getRange(2, cols.link, n, 1).getValues() : null;
    for (let i = 0; i < n; i++) {
      if (!String(comp[i][0]).trim() && (!link || !String(link[i][0]).trim())) return i + 2;
    }
  }
  return sheet.getLastRow() + 1;
}

function nextNumber(sheet, cols, row) {
  if (!cols.number || row <= 2) return 1;
  const nums = sheet.getRange(2, cols.number, row - 2, 1).getValues().map((r) => Number(r[0]) || 0);
  return Math.max(0, ...nums) + 1;
}

function readRow(sheet, cols, row) {
  const vals = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const res = {};
  for (const key in cols) res[key] = vals[cols[key] - 1];
  return res;
}

/** Write a value; for dropdown cells, snap to an allowed option (or "Other"). */
function setCell(sheet, row, col, value) {
  if (!col || value === undefined || value === null || value === '') return;
  const cell = sheet.getRange(row, col);
  const rule = cell.getDataValidation();
  if (rule && rule.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST && typeof value === 'string') {
    const allowed = rule.getCriteriaValues()[0] || [];
    const hit = allowed.find((a) => norm(a) === norm(value)) ||
      allowed.find((a) => norm(value).indexOf(norm(a)) >= 0 || norm(a).indexOf(norm(value)) >= 0) ||
      allowed.find((a) => norm(a) === 'other');
    if (!hit) return;
    value = hit;
  }
  cell.setValue(value);
}
