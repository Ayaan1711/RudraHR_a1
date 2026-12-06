/**
 * The candidate sheet: schema, ID sequence, appends and updates.
 *
 * Rows are written once per form submission and only ever changed by the
 * dashboard. Column order in SHEET_SCHEMA is the single source of truth for
 * reading and writing, so the sheet stays readable for HR.
 */

var SHEET_SCHEMA = {
  CANDIDATES: {
    NAME: 'Candidates',
    COLUMNS: [
      { key: 'id', label: 'Candidate ID', text: true },
      { key: 'appliedAt', label: 'Applied At', text: true },
      { key: 'responseId', label: 'Form Response ID', text: true },
      { key: 'contentHash', label: 'Content Hash', text: true },
      { key: 'fullName', label: 'Full Name' },
      { key: 'mobile', label: 'Mobile', text: true },
      { key: 'email', label: 'Email' },
      { key: 'position', label: 'Position' },
      { key: 'location', label: 'Location' },
      { key: 'experienceYears', label: 'Experience (years)' },
      { key: 'qualification', label: 'Qualification' },
      { key: 'currentEmployer', label: 'Current / Last Employer' },
      { key: 'keySkills', label: 'Key Skills' },
      { key: 'expectedSalary', label: 'Expected Salary (INR/month)' },
      { key: 'noticePeriod', label: 'Notice Period' },
      { key: 'referenceSource', label: 'Source' },
      { key: 'status', label: 'Status' },
      { key: 'remarks', label: 'Remarks' },
      { key: 'updatedAt', label: 'Updated At', text: true },
      { key: 'updatedBy', label: 'Updated By' },
      { key: 'whatsappNumber', label: 'WhatsApp Number', text: true },
      { key: 'mobileValid', label: 'Mobile Valid' }
    ]
  }
};

/* ------------------------------------------------------------- Workbook --- */

function getSpreadsheet_() {
  var properties = PropertiesService.getScriptProperties();
  var storedId = properties.getProperty(CONFIG.PROPERTIES.SPREADSHEET_ID);
  if (storedId) return SpreadsheetApp.openById(storedId);
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('No spreadsheet is available. Bind the script to the recruitment Sheet and run setupRecruitmentSystem().');
  }
  return active;
}

function getCandidateSheet_() {
  var spreadsheet = getSpreadsheet_();
  var name = SHEET_SCHEMA.CANDIDATES.NAME;
  var sheet = spreadsheet.getSheetByName(name);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(name);
    applySheetSchema_(sheet);
  } else if (sheet.getLastRow() === 0) {
    applySheetSchema_(sheet);
  }
  return sheet;
}

/**
 * The twelve fixed columns followed by one column per custom field, in the order
 * HR added them. Everything that reads or writes a row uses this list.
 */
function getCandidateColumns_() {
  var custom = readCustomFields_().map(function (field) {
    return { key: field.key, label: field.label };
  });
  return SHEET_SCHEMA.CANDIDATES.COLUMNS.concat(custom);
}

/** Grows the sheet so a new rightmost column fits, without touching data. */
function ensureColumnCapacity_(sheet, needed) {
  var missing = Number(needed) - sheet.getMaxColumns();
  if (missing > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), missing);
  return sheet;
}

/** Adds one header cell for a new custom field and returns its column number. */
function appendCustomColumn_(field) {
  var sheet = getCandidateSheet_();
  var columnIndex = getCandidateColumns_().length + 1;
  ensureColumnCapacity_(sheet, columnIndex);
  sheet.getRange(1, columnIndex).setValue(field.label).setFontWeight('bold');
  return columnIndex;
}

/** Header row, frozen, bold, with the ID/date/mobile columns forced to text. */
function applySheetSchema_(sheet) {
  var columns = getCandidateColumns_();
  ensureColumnCapacity_(sheet, columns.length);
  var headers = columns.map(function (column) { return column.label; });
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);

  var lastRow = Math.max(sheet.getMaxRows() - 1, 1);
  columns.forEach(function (column, index) {
    if (column.text) sheet.getRange(2, index + 1, lastRow, 1).setNumberFormat('@');
  });
  return sheet;
}

/* --------------------------------------------------------------- Reading -- */

/**
 * Maps one sheet row to a candidate. Always sets whatsappNumber and
 * mobileValid from the current mobile value, so a hand-edited row can never
 * leave a link pointing at a broken number.
 */
function rowToCandidate_(row) {
  var columns = getCandidateColumns_();
  var candidate = {};
  for (var i = 0; i < columns.length; i += 1) {
    var raw = row && row[i] !== undefined && row[i] !== null ? row[i] : '';
    candidate[columns[i].key] = raw instanceof Date ? raw.toISOString() : String(raw);
  }
  hydrateCandidateDerived_(candidate);
  return candidate;
}

/** Recomputes the fields that are derived from the mobile number. */
function hydrateCandidateDerived_(candidate) {
  candidate.mobile = normaliseMobile_(candidate.mobile);
  candidate.mobileValid = isValidMobile_(candidate.mobile);
  candidate.whatsappNumber = candidate.mobileValid ? WHATSAPP_COUNTRY_CODE + candidate.mobile : '';
  if (!isValidStatus_(candidate.status)) candidate.status = CONFIG.DEFAULT_STATUS;
  candidate.remarks = truncateRemarks_(candidate.remarks);
  return candidate;
}

function readAllCandidates_() {
  var sheet = getCandidateSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var width = getCandidateColumns_().length;
  ensureColumnCapacity_(sheet, width);
  var values = sheet.getRange(2, 1, lastRow - 1, width).getValues();
  var candidates = [];
  for (var i = 0; i < values.length; i += 1) {
    var candidate = rowToCandidate_(values[i]);
    if (!candidate.id) continue;
    candidates.push(candidate);
  }
  return candidates;
}

function findCandidateRowIndex_(sheet, candidateId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
  var wanted = String(candidateId).trim();
  for (var i = 0; i < ids.length; i += 1) {
    if (String(ids[i][0]).trim() === wanted) return i + 2;
  }
  return 0;
}

/* --------------------------------------------------------------- Writing -- */

/** `RCC-0001`, `RCC-0002`, … sequenced under a script lock. */
function nextCandidateId_() {
  var properties = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var current = Number(properties.getProperty(CONFIG.PROPERTIES.CANDIDATE_SEQUENCE) || '0');
    var next = (isNaN(current) ? 0 : current) + 1;
    properties.setProperty(CONFIG.PROPERTIES.CANDIDATE_SEQUENCE, String(next));
    return CONFIG.CANDIDATE_ID_PREFIX + padNumber_(next, CONFIG.CANDIDATE_ID_PAD);
  } finally {
    lock.releaseLock();
  }
}

function candidateToRow_(candidate) {
  return getCandidateColumns_().map(function (column) {
    var value = candidate[column.key];
    return value === undefined || value === null ? '' : value;
  });
}

function appendCandidate_(candidate) {
  var sheet = getCandidateSheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    sheet.appendRow(candidateToRow_(candidate));
  } finally {
    lock.releaseLock();
  }
  return candidate;
}

/**
 * Applies a validated patch to one row and stamps Updated At / Updated By.
 * Returns the stored candidate, or null when the ID does not exist.
 */
function updateCandidate_(candidateId, changes, editorLabel) {
  var sheet = getCandidateSheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var rowIndex = findCandidateRowIndex_(sheet, candidateId);
    if (!rowIndex) return null;
    var width = getCandidateColumns_().length;
    ensureColumnCapacity_(sheet, width);
    var range = sheet.getRange(rowIndex, 1, 1, width);
    var candidate = rowToCandidate_(range.getValues()[0]);

    Object.keys(changes || {}).forEach(function (key) {
      candidate[key] = changes[key];
    });
    candidate.updatedAt = new Date().toISOString();
    candidate.updatedBy = cleanText_(editorLabel, 120) || 'HR';
    hydrateCandidateDerived_(candidate);

    range.setValues([candidateToRow_(candidate)]);
    return candidate;
  } finally {
    lock.releaseLock();
  }
}

/* ---------------------------------------------------------- Form intake --- */

/** Builds a candidate from a Google Form response, matching answers by label. */
function candidateFromFormResponse_(formResponse) {
  var answers = {};
  var fields = allFormFields_();
  var itemResponses = formResponse.getItemResponses() || [];
  for (var i = 0; i < itemResponses.length; i += 1) {
    var item = itemResponses[i].getItem();
    var title = String(item.getTitle() || '').trim();
    var field = fields.filter(function (entry) { return entry.label === title; })[0];
    if (!field) continue;
    var value = itemResponses[i].getResponse();
    answers[field.key] = Array.isArray(value) ? value.join(', ') : value;
  }

  var timestamp = formResponse.getTimestamp();
  var appliedAt = timestamp instanceof Date ? timestamp.toISOString() : new Date().toISOString();

  var candidate = {
    id: '',
    appliedAt: appliedAt,
    responseId: cleanText_(formResponse.getId(), 120),
    contentHash: '',
    fullName: cleanText_(answers.fullName, 120),
    mobile: normaliseMobile_(answers.mobile),
    email: cleanText_(answers.email, 160),
    position: cleanText_(answers.position, 120),
    location: cleanText_(answers.location, 120),
    experienceYears: cleanText_(answers.experienceYears, 20),
    qualification: cleanText_(answers.qualification, 120),
    currentEmployer: cleanText_(answers.currentEmployer, 120),
    keySkills: cleanText_(answers.keySkills, CONFIG.REMARKS_MAX_LENGTH),
    expectedSalary: cleanText_(answers.expectedSalary, 20),
    noticePeriod: cleanText_(answers.noticePeriod, 60),
    referenceSource: cleanText_(answers.referenceSource, 80),
    status: CONFIG.DEFAULT_STATUS,
    remarks: '',
    updatedAt: appliedAt,
    updatedBy: 'Google Form',
    whatsappNumber: '',
    mobileValid: false
  };
  readCustomFields_().forEach(function (field) {
    candidate[field.key] = cleanText_(answers[field.key], CONFIG.REMARKS_MAX_LENGTH);
  });

  candidate.contentHash = contentHash_(candidate.mobile, candidate.position, candidate.location, appliedAt);
  hydrateCandidateDerived_(candidate);
  return candidate;
}

/**
 * Records one form response: duplicate check first by response ID, then by the
 * content hash, then a fresh row with the next candidate ID.
 */
function recordFormResponse_(formResponse) {
  var candidate = candidateFromFormResponse_(formResponse);
  var existing = readAllCandidates_();
  var duplicate = findDuplicateCandidate_(existing, candidate);
  if (duplicate) return { status: 'duplicate', id: duplicate.id };

  candidate.id = nextCandidateId_();
  appendCandidate_(candidate);
  return { status: 'created', id: candidate.id };
}

function findDuplicateCandidate_(existing, candidate) {
  if (candidate.responseId) {
    var byResponse = existing.filter(function (row) { return row.responseId === candidate.responseId; })[0];
    if (byResponse) return byResponse;
  }
  if (candidate.contentHash) {
    return existing.filter(function (row) { return row.contentHash === candidate.contentHash; })[0] || null;
  }
  return null;
}
