/**
 * SheetDb.gs
 * Generic CRUD helpers so every sheet is treated like a table.
 * Every row's first column is always `id`.
 */

function getSheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error('Unknown sheet: ' + name);
  return sheet;
}

function getHeaders_(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) return [];
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0];
}

function rowToObject_(headers, row) {
  const obj = {};
  headers.forEach(function (h, i) { obj[h] = row[i] !== undefined ? row[i] : ''; });
  return obj;
}

function objectToRow_(headers, obj) {
  return headers.map(function (h) {
    return obj[h] !== undefined && obj[h] !== null ? obj[h] : '';
  });
}

function newId_() {
  return Utilities.getUuid();
}

/** Returns all rows in a sheet as an array of objects */
function dbGetAll(sheetName) {
  const sheet = getSheet_(sheetName);
  const headers = getHeaders_(sheet);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  return values
    .filter(function (row) { return row.join('') !== ''; })
    .map(function (row) { return rowToObject_(headers, row); });
}

/** Returns a single row by id, or null */
function dbGetById(sheetName, id) {
  const all = dbGetAll(sheetName);
  return all.find(function (r) { return String(r.id) === String(id); }) || null;
}

/** Returns rows matching a predicate object, e.g. {unitId: 'xxx'} */
function dbFind(sheetName, matchObj) {
  const all = dbGetAll(sheetName);
  return all.filter(function (row) {
    return Object.keys(matchObj).every(function (k) {
      return String(row[k]) === String(matchObj[k]);
    });
  });
}

/** Inserts a new row, auto-generating id + createdAt when those columns exist */
function dbInsert(sheetName, obj) {
  const sheet = getSheet_(sheetName);
  const headers = getHeaders_(sheet);
  if (!obj.id) obj.id = newId_();
  if (headers.indexOf('createdAt') !== -1 && !obj.createdAt) {
    obj.createdAt = new Date().toISOString();
  }
  assertFieldsMatchHeaders_(sheetName, headers, obj);
  const row = objectToRow_(headers, obj);
  sheet.appendRow(row);
  return obj;
}

/** Updates an existing row by id with the given partial object. Returns updated object or null */
/**
 * Throws a clear, actionable error if `obj` has a field that isn't a
 * column in `headers` — instead of objectToRow_() just silently dropping
 * it. Found during a bug report: adding new fields to the schema
 * (ttsText/ttsLang/ttsRate on Questions, vocabulary on Units) requires a
 * manual step (re-run setupAllSheets + redeploy) — when that step gets
 * missed, writes to the new field used to come back looking successful
 * (the response echoes the patch object straight from memory) while the
 * actual sheet row silently never got it. That's a landmine: the UI says
 * "saved" and then it's gone on reload. Failing loudly here means the
 * caller finds out immediately, with a fix they can act on.
 */
function assertFieldsMatchHeaders_(sheetName, headers, obj) {
  const unknown = Object.keys(obj).filter(function (k) { return headers.indexOf(k) === -1; });
  if (unknown.length) {
    throw new Error(
      'Sheet "' + sheetName + '" is missing column(s): ' + unknown.join(', ') + '. ' +
      'Re-run setupAllSheets() in the Apps Script editor (Extensions > Apps Script > run setupAllSheets), ' +
      'then redeploy (Deploy > Manage deployments > Edit > New version > Deploy), and try again. ' +
      'Nothing was lost — this write was refused rather than silently dropping ' + unknown.join(', ') + '.'
    );
  }
}

function dbUpdate(sheetName, id, patch) {
  const sheet = getSheet_(sheetName);
  const headers = getHeaders_(sheet);
  assertFieldsMatchHeaders_(sheetName, headers, patch);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const idCol = headers.indexOf('id') + 1;
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][idCol - 1]) === String(id)) {
      const current = rowToObject_(headers, values[i]);
      const updated = Object.assign({}, current, patch);
      if (headers.indexOf('updatedAt') !== -1) {
        updated.updatedAt = new Date().toISOString();
      }
      const newRow = objectToRow_(headers, updated);
      sheet.getRange(i + 2, 1, 1, headers.length).setValues([newRow]);
      return updated;
    }
  }
  return null;
}

/**
 * Inserts MANY rows in a single Sheets write (one getRange().setValues()
 * call instead of N appendRow() calls). This is the difference between
 * "1000 students submitting" costing 1000 Sheets writes vs a handful of
 * batched writes — appendRow() re-reads the sheet's last row and headers
 * on every single call, so doing it N times is far more expensive than
 * one N-row range write.
 */
function dbBatchInsert(sheetName, objs) {
  if (!objs || !objs.length) return [];
  const sheet = getSheet_(sheetName);
  const headers = getHeaders_(sheet);
  const hasCreatedAt = headers.indexOf('createdAt') !== -1;
  const now = new Date().toISOString();

  const finalized = objs.map(function (obj) {
    const withId = Object.assign({}, obj);
    if (!withId.id) withId.id = newId_();
    if (hasCreatedAt && !withId.createdAt) withId.createdAt = now;
    return withId;
  });

  const rows = finalized.map(function (obj) { return objectToRow_(headers, obj); });
  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rows.length, headers.length).setValues(rows);
  return finalized;
}

/**
 * Atomically replaces every row matching `matchObj` with `newRecords`, in
 * ONE read + ONE write, instead of "read all, delete matches one row at a
 * time, then insert new ones one at a time" (which is O(matches) Sheets
 * operations). Used to rebuild a per-exam Rankings snapshot in a single
 * Apps Script execution no matter how many students are ranked.
 */
function dbReplaceMatching(sheetName, matchObj, newRecords) {
  const sheet = getSheet_(sheetName);
  const headers = getHeaders_(sheet);
  const lastRow = sheet.getLastRow();
  const existingValues = lastRow >= 2
    ? sheet.getRange(2, 1, lastRow - 1, headers.length).getValues()
    : [];

  const matchKeys = Object.keys(matchObj || {});
  const kept = existingValues.filter(function (row) {
    if (row.join('') === '') return false; // skip blank rows
    const obj = rowToObject_(headers, row);
    const isMatch = matchKeys.every(function (k) { return String(obj[k]) === String(matchObj[k]); });
    return !isMatch; // keep everything that does NOT match (i.e. other exams' rankings)
  });

  const hasCreatedAt = headers.indexOf('createdAt') !== -1;
  const now = new Date().toISOString();
  const finalizedNew = (newRecords || []).map(function (obj) {
    const withId = Object.assign({}, obj);
    if (!withId.id) withId.id = newId_();
    if (hasCreatedAt && !withId.createdAt) withId.createdAt = now;
    return withId;
  });

  const newRows = finalizedNew.map(function (obj) { return objectToRow_(headers, obj); });
  const allRows = kept.concat(newRows);

  // Clear the old data body, then write the merged result in one shot.
  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (allRows.length > 0) {
    sheet.getRange(2, 1, allRows.length, headers.length).setValues(allRows);
  }

  return finalizedNew;
}

/**
 * Applies MANY id -> patch updates in ONE read + ONE write, instead of one
 * getRange/setValues round trip per row (which is what dbUpdate() does).
 * This is what lets a batch of queued submissions (finishTime/score/status
 * for N attempts) turn into a single Sheets operation no matter how many
 * students are in the batch.
 *
 * patches: [{ id, patch }, ...]
 * Returns the updated objects, in the same order as `patches`. Any id that
 * doesn't exist in the sheet is skipped and returned as null so the caller
 * can detect and log it instead of silently losing the submission.
 */
function dbBatchUpdate(sheetName, patches) {
  if (!patches || !patches.length) return [];
  const sheet = getSheet_(sheetName);
  const headers = getHeaders_(sheet);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return patches.map(function () { return null; });

  const idCol = headers.indexOf('id');
  const hasUpdatedAt = headers.indexOf('updatedAt') !== -1;
  const now = new Date().toISOString();
  const range = sheet.getRange(2, 1, lastRow - 1, headers.length);
  const values = range.getValues();

  // id -> row index within `values`
  const rowIndexById = {};
  for (let i = 0; i < values.length; i++) {
    rowIndexById[String(values[i][idCol])] = i;
  }

  const results = patches.map(function (p) {
    const rowIdx = rowIndexById[String(p.id)];
    if (rowIdx === undefined) return null; // unknown id — caller should log this, not silently drop it
    const current = rowToObject_(headers, values[rowIdx]);
    const updated = Object.assign({}, current, p.patch);
    if (hasUpdatedAt) updated.updatedAt = now;
    values[rowIdx] = objectToRow_(headers, updated);
    return updated;
  });

  // Single write for the whole sheet body, regardless of how many of its
  // rows changed — this is the "N submissions = 1 Sheets write" property.
  range.setValues(values);
  return results;
}

/** Deletes a row by id. Returns true/false */
function dbDelete(sheetName, id) {
  const sheet = getSheet_(sheetName);
  const headers = getHeaders_(sheet);
  const idCol = headers.indexOf('id') + 1;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][idCol - 1]) === String(id)) {
      sheet.deleteRow(i + 2);
      return true;
    }
  }
  return false;
}
