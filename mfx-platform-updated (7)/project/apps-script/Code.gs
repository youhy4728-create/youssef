/**
 * Code.gs
 * Single Web App entry point. The Express backend sends every request here
 * as a POST with a JSON body: { apiKey, action, payload }.
 *
 * Deploy: Deploy > New deployment > type "Web app" > Execute as "Me" >
 * Who has access "Anyone". Copy the /exec URL into the backend's .env as
 * GAS_ENDPOINT_URL. Set a strong random string in Settings-like constant
 * below (API_SECRET) and put the same value in the backend .env as
 * GAS_API_KEY.
 *
 * Only these sheet names may be accessed generically, to stop an attacker
 * who somehow forges a request from touching Settings/Admins directly
 * through generic CRUD (Admins is only ever read via getAdminByUsername).
 */

const API_SECRET = 'MFX_GAS_2026_8Kp4Lm9Qx7Rt2Vz6Nw!@';

// SECURITY: this Web App is deployed with "Anyone" access — the API key
// above is the ONLY thing standing between the public internet and full
// read/write access to every sheet in this spreadsheet (students' phone
// numbers, exam answers, admin password hashes, everything). If this file
// is ever deployed with the placeholder still in place, that placeholder
// string is public (it's sitting in this exact comment in every copy of
// this template), so anyone could authenticate as the backend. Refuse to
// serve ANY request until a real secret has been set, rather than silently
// running wide open.
function assertApiSecretConfigured_() {
  if (!API_SECRET || API_SECRET === 'REPLACE_WITH_A_LONG_RANDOM_STRING' || API_SECRET.length < 20) {
    throw new Error(
      'GAS_API_KEY is not configured: API_SECRET in Code.gs is still the placeholder (or too short). ' +
      'Generate a long random string, put it here AND in the backend .env as GAS_API_KEY, then redeploy. ' +
      'Refusing all requests until this is fixed.'
    );
  }
}

const ALLOWED_TABLES = [
  'Students', 'Units', 'Lessons', 'Videos', 'Books', 'Exams', 'Questions',
  'Attempts', 'Rankings', 'Codes', 'VideoProgress', 'BookProgress',
  'Notifications', 'AuditLogs',
  // New: video comments, PowerPoint/presentation files, teacher<->student chat
  'Comments', 'Presentations', 'Messages'
];

const WRITE_ACTIONS = [
  'insert', 'update', 'delete', 'batchInsert', 'batchUpdate', 'replaceMatching', 'insertAdmin', 'generateCodes',
  'updateSetting', 'uploadFile', 'deleteFile', 'updateAdminPassword', 'publishExamResults'
];

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonOutput_({ ok: false, error: 'Invalid JSON body' });
  }

  try {
    assertApiSecretConfigured_();
  } catch (err) {
    // Logged server-side (visible in Apps Script executions log) so the
    // deployer sees it — but the response to the caller stays generic,
    // same as a normal auth failure, so it doesn't advertise WHY.
    console.error(err.message);
    return jsonOutput_({ ok: false, error: 'Unauthorized' });
  }

  if (body.apiKey !== API_SECRET) {
    return jsonOutput_({ ok: false, error: 'Unauthorized' });
  }

  // Only writes need mutual exclusion (to avoid two requests racing on the
  // same row). Reads (getAll/find/getById/...) skip the lock entirely —
  // previously EVERY request, including plain reads, waited on one global
  // lock, which made the whole site feel slow under any concurrent load.
  const needsLock = WRITE_ACTIONS.indexOf(body.action) !== -1;
  const lock = needsLock ? LockService.getScriptLock() : null;
  if (lock) lock.waitLock(10000);

  try {
    const result = routeAction_(body.action, body.payload || {});
    return jsonOutput_({ ok: true, data: result });
  } catch (err) {
    return jsonOutput_({ ok: false, error: err.message });
  } finally {
    if (lock) lock.releaseLock();
  }
}

function doGet(e) {
  return jsonOutput_({ ok: true, data: 'GAS endpoint is alive. Use POST.' });
}

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function assertAllowedTable_(table) {
  if (ALLOWED_TABLES.indexOf(table) === -1) {
    throw new Error('Table not allowed via generic CRUD: ' + table);
  }
}

function routeAction_(action, payload) {
  switch (action) {
    // ---------- Generic CRUD ----------
    case 'getAll':
      assertAllowedTable_(payload.table);
      return dbGetAll(payload.table);

    case 'getById':
      assertAllowedTable_(payload.table);
      return dbGetById(payload.table, payload.id);

    case 'find':
      assertAllowedTable_(payload.table);
      return dbFind(payload.table, payload.match || {});

    case 'insert':
      assertAllowedTable_(payload.table);
      return dbInsert(payload.table, payload.record || {});

    case 'update':
      assertAllowedTable_(payload.table);
      return dbUpdate(payload.table, payload.id, payload.patch || {});

    case 'delete':
      assertAllowedTable_(payload.table);
      return { deleted: dbDelete(payload.table, payload.id) };

    case 'batchInsert':
      assertAllowedTable_(payload.table);
      return dbBatchInsert(payload.table, payload.records || []);

    case 'batchUpdate':
      assertAllowedTable_(payload.table);
      return dbBatchUpdate(payload.table, payload.patches || []);

    // Combines "rewrite the Rankings snapshot for this exam" + "flip
    // Exams.resultsPublished = true" into ONE Apps Script execution
    // instead of two separate HTTP round trips from the backend — each
    // round trip to this Web App has real, unavoidable network latency
    // (cold starts, Google's own overhead), so merging two writes that
    // always happen together into one call is a genuine speed win, not
    // just a cosmetic one. The two sheet writes still happen in the same
    // order as before (rankings first, then the publish flag) so a
    // student can never see resultsPublished=true with stale rankings.
    case 'publishExamResults':
      dbReplaceMatching('Rankings', { examId: payload.examId }, payload.rankingRecords || []);
      return dbUpdate('Exams', payload.examId, { resultsPublished: true });

    case 'replaceMatching':
      assertAllowedTable_(payload.table);
      return dbReplaceMatching(payload.table, payload.match || {}, payload.records || []);

    // ---------- Auth support ----------
    case 'getAdminByUsername':
      return dbFind('Admins', { username: payload.username })[0] || null;

    case 'countAdmins':
      return dbGetAll('Admins').length;

    case 'insertAdmin':
      return dbInsert('Admins', payload.record || {});

    case 'updateAdminPassword':
      return dbUpdate('Admins', payload.id, { passwordHash: payload.passwordHash });

    case 'getStudentByCode':
      return dbFind('Students', { code: payload.code })[0] || null;

    // ---------- Drive ----------
    case 'uploadFile':
      return driveUploadFile(payload);

    case 'deleteFile':
      return { deleted: driveDeleteFile(payload.fileId) };

    // ---------- Access codes ----------
    case 'generateCodes':
      return generateCodesForUnit_(payload.unitId, payload.count, payload.prefix);

    // ---------- Settings ----------
    case 'getSettings':
      return dbGetAll('Settings');

    case 'updateSetting':
      return upsertSetting_(payload.key, payload.value);

    default:
      throw new Error('Unknown action: ' + action);
  }
}

/** Generates `count` unique, unused access codes for a unit and inserts them. */
function generateCodesForUnit_(unitId, count, prefix) {
  const sheet = getSheet_('Codes');
  const existing = dbGetAll('Codes').map(function (c) { return c.code; });
  const generated = [];
  const usedPrefix = (prefix || 'MFX').toUpperCase();

  while (generated.length < count) {
    const candidate = usedPrefix + '-' + Utilities.getUuid().split('-')[0].toUpperCase();
    if (existing.indexOf(candidate) === -1 && generated.indexOf(candidate) === -1) {
      generated.push(candidate);
    }
  }

  const records = generated.map(function (code) {
    return dbInsert('Codes', {
      code: code,
      unitId: unitId,
      studentId: '',
      studentName: '',
      status: 'unused',
      activationDate: ''
    });
  });

  return records;
}

function upsertSetting_(key, value) {
  const sheet = getSheet_('Settings');
  const all = dbGetAll('Settings');
  const rowIndex = all.findIndex(function (s) { return s.key === key; });
  if (rowIndex === -1) {
    sheet.appendRow([key, value]);
  } else {
    sheet.getRange(rowIndex + 2, 2).setValue(value);
  }
  return { key: key, value: value };
}
