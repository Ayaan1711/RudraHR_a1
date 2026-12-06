/**
 * Web entry point, form submit trigger and admin utilities.
 */

/** Serves the dashboard shell. The PIN screen lives inside Index.html. */
function doGet() {
  // Frame policy: Apps Script's default stays in place on purpose.
  // Never call setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL):
  // it would let any third-party page frame the PIN screen and clickjack HR
  // into typing the PIN — or read the session token afterwards.
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(CONFIG.COMPANY_NAME + ' — ' + CONFIG.DASHBOARD_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Inlines Stylesheet.html and JavaScript.html into Index.html. */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Trigger handler: one call per Google Form submission.
 * Never throws back into the candidate's form — a failure is logged for HR.
 */
function onFormSubmit(event) {
  try {
    var response = event && event.response;
    if (!response) {
      console.error('onFormSubmit: the event carried no form response.');
      return;
    }
    var result = recordFormResponse_(response);
    console.log('onFormSubmit: ' + result.status + (result.id ? ' (' + result.id + ')' : ''));
  } catch (error) {
    console.error('onFormSubmit failed: ' + (error && error.message ? error.message : error));
  }
}

/* ------------------------------------------------------ Admin utilities --- */

/**
 * One-time setup: remembers the bound spreadsheet, creates or refreshes the
 * Candidates sheet schema, and aligns the ID sequence with existing rows.
 */
function setupRecruitmentSystem() {
  assertEditor_();

  var properties = PropertiesService.getScriptProperties();
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (spreadsheet) {
    properties.setProperty(CONFIG.PROPERTIES.SPREADSHEET_ID, spreadsheet.getId());
  }

  var sheet = getCandidateSheet_();
  applySheetSchema_(sheet);

  var existing = readAllCandidates_();
  var highest = existing.reduce(function (max, candidate) {
    var serial = Number(String(candidate.id).replace(CONFIG.CANDIDATE_ID_PREFIX, ''));
    return isNaN(serial) ? max : Math.max(max, serial);
  }, 0);
  var stored = Number(properties.getProperty(CONFIG.PROPERTIES.CANDIDATE_SEQUENCE) || '0');
  if (highest > stored) {
    properties.setProperty(CONFIG.PROPERTIES.CANDIDATE_SEQUENCE, String(highest));
  }

  return 'Recruitment system ready: sheet "' + SHEET_SCHEMA.CANDIDATES.NAME + '" with ' +
    SHEET_SCHEMA.CANDIDATES.COLUMNS.length + ' columns and ' + existing.length + ' candidate row(s). ' +
    'Next candidate ID: ' + CONFIG.CANDIDATE_ID_PREFIX +
    padNumber_((highest > stored ? highest : stored) + 1, CONFIG.CANDIDATE_ID_PAD) + '.';
}

/**
 * Creates the Google Form, installs the onFormSubmit trigger and logs the links
 * it just created (they do not exist before this runs).
 */
function installRecruitmentForm() {
  assertEditor_();

  var properties = PropertiesService.getScriptProperties();
  var installedId = properties.getProperty(CONFIG.PROPERTIES.FORM_ID);
  if (installedId) {
    throw new Error('A recruitment form is already installed (' + installedId + '). ' +
      'Delete it and clear the "' + CONFIG.PROPERTIES.FORM_ID + '" script property to build a new one.');
  }

  var spreadsheet = getSpreadsheet_();
  var built = createRecruitmentForm_(spreadsheet.getId());
  if (!built.summary.destinationAttached || built.summary.destinationId !== spreadsheet.getId()) {
    throw new Error('The form was created but is not attached to "' + spreadsheet.getName() +
      '". Open the form\'s Responses tab, link the spreadsheet by hand, then add the onFormSubmit trigger.');
  }

  var values = {};
  values[CONFIG.PROPERTIES.FORM_ID] = built.summary.formId;
  values[CONFIG.PROPERTIES.FORM_EDIT_URL] = built.summary.editUrl;
  values[CONFIG.PROPERTIES.FORM_PUBLISHED_URL] = built.summary.publishedUrl;
  properties.setProperties(values);

  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'onFormSubmit') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('onFormSubmit')
    .forForm(FormApp.openById(built.summary.formId))
    .onSubmit()
    .create();

  console.log('Recruitment form created with ' + built.summary.itemCount + ' fields (' +
    built.summary.requiredCount + ' required).');
  console.log('Responses  : attached to "' + spreadsheet.getName() + '" (' + spreadsheet.getId() + ')');
  console.log('Edit form  : ' + built.summary.editUrl);
  console.log('Applicant  : ' + built.summary.publishedUrl);
  return built.summary;
}

/** Logs the form links that installRecruitmentForm() actually created. */
function showInstalledFormLinks() {
  assertEditor_();
  var properties = PropertiesService.getScriptProperties();
  var formId = properties.getProperty(CONFIG.PROPERTIES.FORM_ID);
  if (!formId) {
    throw new Error('No form is installed yet. Run installRecruitmentForm() first.');
  }
  return {
    formId: formId,
    editUrl: properties.getProperty(CONFIG.PROPERTIES.FORM_EDIT_URL),
    publishedUrl: properties.getProperty(CONFIG.PROPERTIES.FORM_PUBLISHED_URL)
  };
}
