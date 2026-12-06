/**
 * Builds the Google Form from CONFIG.FIELDS — labels, required flags, choice
 * lists and help text all come from Config.gs.
 *
 * Run installRecruitmentForm() (Code.gs) once from the editor. It creates the
 * form, stores its links in Script Properties and installs the onFormSubmit
 * trigger. Re-running it is refused while a form is already installed.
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
 * Creates the form and returns { form, summary }.
 * summary is plain data: formId, editUrl, publishedUrl, itemCount, requiredCount.
 */
function createRecruitmentForm_() {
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

  return {
    form: form,
    summary: {
      formId: form.getId(),
      editUrl: form.getEditUrl(),
      publishedUrl: form.getPublishedUrl(),
      itemCount: itemCount,
      requiredCount: requiredCount
    }
  };
}
