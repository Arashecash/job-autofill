// Runs tracker/Code.gs in Node against a fake Google Sheet that looks like
// the real tracker: header row, 500 pre-formatted rows with a FALSE checkbox,
// dropdown validation on Source and Status.
//   node tests/tracker-script.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(here, '..', 'tracker', 'Code.gs'), 'utf8').replace('__SECRET__', 's3cret');

const HEADERS = ['#', 'Date applied', 'Company', 'Role', 'Job link', 'Source', 'Country / Remote type', 'Salary range', 'Status',
  'Contact name', 'Contact LinkedIn', 'Outreach sent?', 'Next follow-up', 'Last update', 'Notes'];
const SOURCES = ['LinkedIn', 'LinkedIn post', 'Himalayas', 'Company site', 'Referral', 'Other'];
const STATUSES = ['To apply', 'Applied', 'HR screen', 'Rejected'];

function makeSheet() {
  const rows = [HEADERS.slice()];
  for (let i = 0; i < 500; i++) rows.push(HEADERS.map((_, c) => (c === 11 ? false : '')));
  const validation = { 6: SOURCES, 9: STATUSES };
  const display = (v) => (Object.prototype.toString.call(v) === '[object Date]' ? v.toISOString().slice(0, 10) : v === false ? 'FALSE' : String(v));
  const range = (r, c, nr = 1, nc = 1) => ({
    getValues: () => rows.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
    getDisplayValues: () => rows.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc).map(display)),
    setValue: (v) => { while (rows.length < r) rows.push(HEADERS.map(() => '')); rows[r - 1][c - 1] = v; },
    getDataValidation: () => (validation[c] ? { getCriteriaType: () => 'VALUE_IN_LIST', getCriteriaValues: () => [validation[c]] } : null),
  });
  return {
    rows,
    getRange: range,
    getLastRow: () => rows.length,
    getLastColumn: () => HEADERS.length,
  };
}

const sheet = makeSheet();
const ctx = {
  SpreadsheetApp: {
    getActive: () => ({ getSheetByName: (n) => (n === '2027 Tracker' ? sheet : null), getName: () => 'Job Apply 2027' }),
    DataValidationCriteria: { VALUE_IN_LIST: 'VALUE_IN_LIST' },
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: { createTextOutput: (s) => ({ setMimeType() { return JSON.parse(s); } }), MimeType: { JSON: 'json' } },
};
vm.createContext(ctx);
vm.runInContext(code, ctx);
const post = (body) => ctx.doPost({ postData: { contents: JSON.stringify(body) } });

let fails = 0;
const check = (name, cond, extra) => { console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : '  ' + JSON.stringify(extra)}`); if (!cond) fails++; };

check('wrong secret refused', post({ secret: 'nope', action: 'ping' }).ok === false);
const ping = post({ secret: 's3cret', action: 'ping' });
check('ping', ping.ok && ping.spreadsheet === 'Job Apply 2027', ping);

const job = { company: 'Acme', role: 'Senior Flutter Engineer', link: 'https://boards.greenhouse.io/acme/jobs/123?gh_src=abc', source: 'Company site', location: 'Remote · EU', status: 'Applied', date: '2026-12-03' };
let r = post({ secret: 's3cret', action: 'save', job });
check('first save lands in row 2 (not after the 500 checkbox rows)', r.ok && r.added && r.row === 2, r);
check('row 2 values', sheet.rows[1][0] === 1 && sheet.rows[1][2] === 'Acme' && sheet.rows[1][5] === 'Company site' && sheet.rows[1][8] === 'Applied' && Object.prototype.toString.call(sheet.rows[1][1]) === '[object Date]', sheet.rows[1]);
check('checkbox column untouched', sheet.rows[1][11] === false);

r = post({ secret: 's3cret', action: 'lookup', job: { link: 'https://boards.greenhouse.io/acme/jobs/123' } });
check('lookup finds it by link (ignoring gh_src)', r.found && r.row === 2 && r.values.status === 'Applied', r);

r = post({ secret: 's3cret', action: 'save', job: { link: 'https://boards.greenhouse.io/acme/jobs/123', company: 'Acme', status: 'HR screen' } });
check('saving same job updates the row', r.updated && r.row === 2 && sheet.rows[1][8] === 'HR screen', r);

r = post({ secret: 's3cret', action: 'save', job: { company: 'Beta', role: 'Lead Mobile', link: 'https://www.linkedin.com/jobs/view/999/', source: 'Glassdoor', status: 'Applied' } });
check('second job goes to row 3 with # = 2', r.added && r.row === 3 && sheet.rows[2][0] === 2, r);
check('unknown source snaps to "Other"', sheet.rows[2][5] === 'Other', sheet.rows[2][5]);

r = post({ secret: 's3cret', action: 'lookup', job: { link: 'https://www.linkedin.com/jobs/search/?currentJobId=999&keywords=flutter' } });
check('LinkedIn search URL matches the saved /jobs/view/ link', r.found && r.row === 3, r);

console.log(fails ? `\n${fails} failed` : '\nAll tracker script checks passed');
process.exit(fails ? 1 : 0);
