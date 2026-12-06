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
  CONFIG.FIELDS.forEach(function (field) {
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
