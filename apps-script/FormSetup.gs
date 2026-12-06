/**
 * Builds the Google Form from CONFIG.FIELDS — labels, required flags, choice
 * lists and help text all come from Config.gs.
 *
 * Run installRecruitmentForm() (Code.gs) once from the editor. It creates the
 * form, attaches its responses to the recruitment spreadsheet, stores its links in
 * Script Properties and installs the onFormSubmit trigger. Re-running it is
 * refused while a form is already installed.
 */

function resolveFieldChoices_(field) {
  if (!field.choices) return [];
  if (Array.isArray(field.choices)) return field.choices.slice();
  var configured = CONFIG[field.choices];
  if (!Array.isArray(configured) || !configured.length) {
    throw new Error('No choices are configured for field "' + field.key + '".');
  }
  return configured.slice();
}

function addFormField_(form, field) {
  switch (field.type) {
    case 'text':
      return form.addTextItem();
    case 'paragraph':
      return form.addParagraphTextItem();
    case 'list':
      var item = form.addListItem();
      item.setChoices(resolveFieldChoices_(field).map(function (choice) {
        return item.createChoice(choice);
      }));
      return item;
    default:
      throw new Error('Unsupported field type "' + field.type + '" on field "' + field.key + '".');
  }
}

/**
 * Attaches the form to the recruitment spreadsheet, so its raw responses and the
 * Candidates sheet live in the same private file. Google adds a response tab; the
 * onFormSubmit trigger then writes the normalised row into Candidates.
 */
function attachFormToSpreadsheet_(form, spreadsheetId) {
  var wanted = String(spreadsheetId === null || spreadsheetId === undefined ? '' : spreadsheetId).trim();
  if (!wanted) return { attached: false, changed: false, destinationId: '' };

  var current = '';
  try {
    current = String(form.getDestinationId() || '');
  } catch (error) {
    current = '';
  }
  if (current === wanted) return { attached: true, changed: false, destinationId: current };

  try {
    form.setDestination(FormApp.DestinationType.SPREADSHEET, wanted);
  } catch (error) {
    var afterFailure = '';
    try {
      afterFailure = String(form.getDestinationId() || '');
    } catch (innerError) {
      afterFailure = '';
    }
    if (afterFailure === wanted) return { attached: true, changed: false, destinationId: afterFailure };
    throw new Error('The form could not be attached to the recruitment spreadsheet: ' +
      (error && error.message ? error.message : error));
  }

  return { attached: true, changed: true, destinationId: String(form.getDestinationId() || '') };
}

/**
 * Creates the form, attaches it to `spreadsheetId` and returns { form, summary }.
 * summary is plain data: formId, editUrl, publishedUrl, itemCount, requiredCount,
 * destinationId, destinationAttached.
 */
function createRecruitmentForm_(spreadsheetId) {
  if (!CONFIG.FIELDS.length) throw new Error('CONFIG.FIELDS is empty.');

  var form = FormApp.create(CONFIG.COMPANY_NAME + ' — Job Application');
  form.setDescription(CONFIG.FORM_DESCRIPTION);
  form.setCollectEmail(false);
  form.setProgressBar(false);

  var itemCount = 0;
  var requiredCount = 0;
  allFormFields_().forEach(function (field) {
    var item = addFormField_(form, field);
    item.setTitle(field.label);
    if (field.help) item.setHelpText(field.help);
    item.setRequired(Boolean(field.required));
    itemCount += 1;
    if (field.required) requiredCount += 1;
  });

  var attachment = attachFormToSpreadsheet_(form, spreadsheetId);

  return {
    form: form,
    summary: {
      formId: form.getId(),
      editUrl: form.getEditUrl(),
      publishedUrl: form.getPublishedUrl(),
      itemCount: itemCount,
      requiredCount: requiredCount,
      destinationId: attachment.destinationId,
      destinationAttached: attachment.attached
    }
  };
}

/* ------------------------------------------------------- Custom fields --- */

/* One PropertiesService read per execution: reading rows asks for these often. */
var CUSTOM_FIELDS_CACHE = null;

/**
 * Fields HR adds from the dashboard, stored as JSON in Script Properties.
 * Each one is a question on the form, a column in the sheet and a detail in
 * every candidate card. The twelve configured fields stay in Config.gs.
 */
function readCustomFields_() {
  if (!CUSTOM_FIELDS_CACHE) CUSTOM_FIELDS_CACHE = readStoredCustomFields_();
  return CUSTOM_FIELDS_CACHE.map(function (field) {
    return {
      key: field.key,
      label: field.label,
      type: field.type,
      required: field.required,
      choices: field.choices.slice(),
      custom: true
    };
  });
}

function forgetCustomFields_() {
  CUSTOM_FIELDS_CACHE = null;
}

function readStoredCustomFields_() {
  var raw = PropertiesService.getScriptProperties().getProperty(CONFIG.PROPERTIES.CUSTOM_FIELDS);
  var stored = parseJson_(raw, []);
  if (!Array.isArray(stored)) return [];

  return stored.map(function (entry) {
    return {
      key: cleanText_(entry && entry.key, 40),
      label: cleanText_(entry && entry.label, CONFIG.FIELD_LABEL_MAX_LENGTH),
      type: CONFIG.FIELD_TYPES.indexOf(entry && entry.type) === -1 ? 'text' : entry.type,
      required: Boolean(entry && entry.required),
      choices: Array.isArray(entry && entry.choices) ? entry.choices.slice() : [],
      custom: true
    };
  }).filter(function (field) {
    return Boolean(field.key && field.label);
  });
}

/** The twelve configured fields followed by the custom ones, in added order. */
function allFormFields_() {
  return CONFIG.FIELDS.concat(readCustomFields_());
}

function normaliseFieldChoices_(choices) {
  var list = Array.isArray(choices) ? choices : String(choices === null || choices === undefined ? '' : choices).split(/[\n,]/);
  var seen = {};
  var cleaned = [];
  list.forEach(function (choice) {
    var value = cleanText_(choice, CONFIG.FIELD_CHOICE_MAX_LENGTH);
    if (!value) return;
    var fingerprint = value.toLowerCase();
    if (seen[fingerprint]) return;
    seen[fingerprint] = true;
    cleaned.push(value);
  });
  return cleaned;
}

/**
 * Validates one custom field and gives it its `customN` key.
 * Throws a message meant for HR when the spec cannot be used.
 */
function prepareCustomField_(spec, existingFields) {
  var source = spec && typeof spec === 'object' ? spec : {};
  var rawLabel = String(source.label === null || source.label === undefined ? '' : source.label).trim();
  if (!rawLabel) throw new Error('A field needs a label.');
  if (rawLabel.length > CONFIG.FIELD_LABEL_MAX_LENGTH) {
    throw new Error('The label is capped at ' + CONFIG.FIELD_LABEL_MAX_LENGTH + ' characters.');
  }

  var type = String(source.type === null || source.type === undefined ? 'text' : source.type).trim().toLowerCase();
  if (CONFIG.FIELD_TYPES.indexOf(type) === -1) {
    throw new Error('The answer type must be one of: ' + CONFIG.FIELD_TYPES.join(', ') + '.');
  }

  var fields = existingFields || [];
  var clash = fields.filter(function (field) {
    return cleanText_(field && field.label, CONFIG.FIELD_LABEL_MAX_LENGTH).toLowerCase() === rawLabel.toLowerCase();
  })[0];
  if (clash) throw new Error('A field named "' + rawLabel + '" already exists.');

  var choices = [];
  if (type === 'list') {
    choices = normaliseFieldChoices_(source.choices);
    if (!choices.length) throw new Error('A choice list needs at least one choice.');
  }

  var serial = fields.filter(function (field) { return field && field.custom; }).length + 1;

  return {
    key: 'custom' + serial,
    label: rawLabel,
    type: type,
    required: Boolean(source.required),
    choices: choices,
    custom: true
  };
}

/** Appends one custom field as a question at the end of the installed form. */
function appendFieldToForm_(form, field) {
  var item = addFormField_(form, field);
  item.setTitle(field.label);
  item.setRequired(Boolean(field.required));
  return item;
}

/**
 * Adds a custom field end to end: form question, sheet column, registry entry.
 * All or nothing — a failure removes the question again and clears the header
 * it may have written, so no half-installed field is left behind.
 */
function addCustomField_(spec) {
  var properties = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);

  var form = null;
  var createdItem = null;
  var columnIndex = 0;

  try {
    var field = prepareCustomField_(spec, allFormFields_());

    var formId = properties.getProperty(CONFIG.PROPERTIES.FORM_ID);
    if (formId) {
      form = FormApp.openById(formId);
      createdItem = appendFieldToForm_(form, field);
    }

    columnIndex = appendCustomColumn_(field);

    var stored = readCustomFields_();
    stored.push(field);
    properties.setProperty(CONFIG.PROPERTIES.CUSTOM_FIELDS, JSON.stringify(stored));
    forgetCustomFields_();

    return { field: field, formUpdated: Boolean(createdItem) };
  } catch (error) {
    forgetCustomFields_();
    if (createdItem && form) {
      try {
        form.deleteItem(createdItem);
      } catch (rollbackError) {
        // The question stays on the form; HR can remove it by hand.
      }
    }
    if (columnIndex) {
      try {
        getCandidateSheet_().getRange(1, columnIndex).clearContent();
      } catch (rollbackError) {
        // The header stays; the next add reuses the same column.
      }
    }
    throw error;
  } finally {
    lock.releaseLock();
  }
}
