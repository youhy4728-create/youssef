/**
 * SheetsSetup.gs
 * Run setupAllSheets() once (from the Apps Script editor, select the function
 * and press Run) to create every tab this platform needs, with the correct
 * header row. Safe to re-run: it will NOT wipe a sheet that already exists
 * with data - it only creates missing sheets and makes sure headers match.
 */

const SHEET_DEFINITIONS = {
  Admins: ['id', 'username', 'passwordHash', 'name', 'role', 'createdAt'],

  Students: [
    'id', 'name', 'phone', 'guardianPhone', 'code', 'unitIds', 'createdAt', 'lastLoginAt'
  ],

  Units: [
    'id', 'title', 'description', 'order', 'status', // draft|published|hidden
    'coverImageUrl', 'createdAt', 'updatedAt',
    'vocabulary' // JSON array of {text, lang, rate} — words/phrases the AI reads aloud (Web Speech API), no audio files
  ],

  Lessons: [
    'id', 'unitId', 'title', 'order', 'status', 'createdAt'
  ],

  Videos: [
    'id', 'unitId', 'lessonId', 'title', 'driveFileId', 'driveUrl',
    'order', 'durationSeconds', 'status', 'createdAt'
  ],

  Books: [
    'id', 'unitId', 'lessonId', 'title', 'driveFileId', 'driveUrl',
    'order', 'pageCount', 'status', 'createdAt'
  ],

  Exams: [
    'id', 'unitId', 'title', 'description', 'timerMinutes', 'maxAttempts',
    'passingScore', 'shuffleQuestions', 'negativeMarking',
    'negativeMarkValue', 'status', 'order', 'createdAt',
    'resultsPublished' // 'true' only after the teacher hits "اعتماد وإظهار النتائج"
  ],

  Questions: [
    'id', 'examId', 'type', // mcq|truefalse|multi|fillblank|essay|image|listening
    'text', 'imageUrl', 'audioUrl', 'options', // JSON string array for mcq/multi
    'correctAnswer', // JSON encoded (string, array, or bool)
    'points', 'order',
    'ttsText', 'ttsLang', 'ttsRate' // AI-read-aloud alternative to audioUrl for listening questions (Web Speech API, no audio file)
  ],

  Attempts: [
    'id', 'examId', 'studentId', 'attemptNumber', 'answers', // JSON
    'score', 'maxScore', 'percentage', 'passed',
    'startTime', 'finishTime', 'durationSeconds',
    'status', // in_progress|submitted|graded
    'needsManualGrading'
  ],

  Rankings: [
    'id', 'examId', 'studentId', 'attemptId', 'score', 'percentage',
    'durationSeconds', 'rank', 'updatedAt'
  ],

  Codes: [
    'id', 'code', 'unitId', 'studentId', 'studentName', 'status', // unused|active
    'activationDate', 'createdAt'
  ],

  VideoProgress: [
    'id', 'studentId', 'videoId', 'status', // not_started|watching|finished
    'watchPercentage', 'watchSeconds', 'startedAt', 'lastUpdatedAt', 'finishedAt'
  ],

  BookProgress: [
    'id', 'studentId', 'bookId', 'status', // not_opened|reading|finished
    'openedAt', 'lastUpdatedAt', 'finishedAt'
  ],

  Notifications: [
    'id', 'audience', // admin|student
    'studentId', 'title', 'message', 'type', 'isRead', 'createdAt'
  ],

  Settings: ['key', 'value'],

  AuditLogs: ['id', 'actor', 'action', 'details', 'createdAt'],

  // PowerPoint (or PDF slide decks) attached to a unit, shown/embedded like Books/Videos
  Presentations: [
    'id', 'unitId', 'lessonId', 'title', 'driveFileId', 'driveUrl',
    'order', 'slideCount', 'status', 'createdAt'
  ],

  // Comments students (and the teacher) leave under a specific video
  Comments: [
    'id', 'videoId', 'authorId', 'authorName', 'authorRole', // student|admin
    'text', 'createdAt'
  ],

  // Private 1-to-1 chat thread between a student and the teacher/admin.
  // One row per message; studentId always identifies which thread it belongs to.
  Messages: [
    'id', 'studentId', 'senderRole', // student|admin
    'text', 'isReadByAdmin', 'isReadByStudent', 'createdAt'
  ]
};

function setupAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEET_DEFINITIONS).forEach(function (sheetName) {
    let sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }
    const headers = SHEET_DEFINITIONS[sheetName];
    const range = sheet.getRange(1, 1, 1, headers.length);
    range.setValues([headers]);
    range.setFontWeight('bold');
    sheet.setFrozenRows(1);
  });

  // Remove the default empty "Sheet1" if it's still there and unused
  const defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1) {
    const isEmpty = defaultSheet.getLastRow() <= 1 && defaultSheet.getLastColumn() <= 1;
    if (isEmpty) ss.deleteSheet(defaultSheet);
  }

  // Seed default settings
  const settingsSheet = ss.getSheetByName('Settings');
  const lastSettingsRow = settingsSheet.getLastRow();
  const existingKeys = lastSettingsRow > 1
    ? settingsSheet.getRange(2, 1, lastSettingsRow - 1, 1).getValues().flat()
    : [];
  const defaults = {
    platformName: 'Mamdouh Fakhry Platform',
    defaultDarkMode: 'false',
    driveUploadFolderId: '' // fill with the Drive folder ID you want uploads stored in
  };
  Object.keys(defaults).forEach(function (key) {
    if (existingKeys.indexOf(key) === -1) {
      settingsSheet.appendRow([key, defaults[key]]);
    }
  });

  Logger.log('All sheets created/verified successfully.');
}
