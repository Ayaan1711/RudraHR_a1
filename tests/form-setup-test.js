'use strict';

/**
 * Checks the Google Form builder against CONFIG.FIELDS.
 *
 * FormSetup.gs runs against a small FormApp stand-in that records every field,
 * its type, required flag, help text and choices. Run: node tests/form-setup-test.js
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SOURCE = path.join(__dirname, '..', 'apps-script');

let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    return true;
  }
  failures.push(detail ? name + ' — ' + detail : name);
  return false;
}

function loadFormBuilder() {
  const items = [];
  const properties = new Map();

  function createItem(type) {
    const item = {
      type: type,
      title: '',
      helpText: '',
      required: false,
      choices: [],
      setTitle: (value) => { item.title = value; return item; },
      setHelpText: (value) => { item.helpText = value; return item; },
      setRequired: (value) => { item.required = Boolean(value); return item; },
      createChoice: (value) => ({ value: value }),
      setChoices: (choices) => {
        item.choices = choices.map((choice) => (choice && choice.value !== undefined ? choice.value : String(choice)));
        return item;
      }
    };
    items.push(item);
    return item;
  }

  const form = {
    title: '',
    description: '',
    destinationId: '',
    destinationType: '',
    getId: () => 'mock-form-id',
    getDestinationId: () => form.destinationId,
    setDestination: (type, id) => {
      form.destinationType = type;
      form.destinationId = id;
      return form;
    },
    getEditUrl: () => 'https://docs.google.com/forms/d/mock-form-id/edit',
    getPublishedUrl: () => 'https://docs.google.com/forms/d/e/mock-form-id/viewform',
    setTitle: (value) => { form.title = value; return form; },
    setDescription: (value) => { form.description = value; return form; },
    setCollectEmail: () => form,
    setProgressBar: () => form,
    addTextItem: () => createItem('text'),
    addParagraphTextItem: () => createItem('paragraph'),
    addListItem: () => createItem('list')
  };

  const sandbox = {
    console,
    JSON,
    String,
    Number,
    Boolean,
    Object,
    Array,
    Error,
    isNaN,
    RegExp,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => (properties.has(key) ? properties.get(key) : null),
        setProperty: (key, value) => properties.set(key, String(value))
      })
    },
    FormApp: {
      DestinationType: { SPREADSHEET: 'SPREADSHEET' },
      create: (title) => { form.title = title; return form; }
    }
  };
  vm.createContext(sandbox);

  ['Config.gs', 'Utils.gs', 'FormSetup.gs'].forEach((file) => {
    const code = fs.readFileSync(path.join(SOURCE, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  });

  const build = (spreadsheetId) => sandbox.createRecruitmentForm_(spreadsheetId);
  const built = build('mock-sheet-id');
  return { app: sandbox, items, form, properties, build, built };
}

const { app, items, form, properties, build, built } = loadFormBuilder();
const config = app.CONFIG;
const summary = built.summary;
const byLabel = (label) => items.filter((item) => item.title === label)[0] || null;

/* ------------------------------------------------------------------ form --- */

check('the form is titled after the company',
  form.title === config.COMPANY_NAME + ' — Job Application', form.title);

check('the description names both hiring locations',
  form.description.indexOf(config.LOCATIONS[0]) !== -1 &&
  form.description.indexOf(config.LOCATIONS[1]) !== -1);

check('the form is created with 12 fields', items.length === 12 && summary.itemCount === 12,
  String(items.length));

check('exactly 8 fields are required',
  items.filter((item) => item.required).length === 8 && summary.requiredCount === 8,
  String(items.filter((item) => item.required).length));

check('field labels follow the configured order and are unique',
  items.map((item) => item.title).join('|') === config.FIELDS.map((field) => field.label).join('|') &&
  new Set(items.map((item) => item.title)).size === items.length);

const expectedRequired = config.FIELDS.filter((field) => field.required).map((field) => field.label).join('|');
check('the required fields are the configured eight',
  items.filter((item) => item.required).map((item) => item.title).join('|') === expectedRequired,
  items.filter((item) => item.required).map((item) => item.title).join('|'));

/* -------------------------------------------------------------- choices --- */

const listItems = items.filter((item) => item.type === 'list');
check('every list field carries choices',
  listItems.length > 0 && listItems.every((item) => item.choices.length > 0),
  String(listItems.length) + ' list fields');

const positionItem = byLabel('Position Applied For');
check('the position list offers the eight open positions',
  Boolean(positionItem) && positionItem.choices.join('|') === config.POSITIONS.join('|') &&
  positionItem.choices.length === 8);

const locationItem = byLabel('Preferred Hiring Location');
check('the location list offers the two hiring locations',
  Boolean(locationItem) && locationItem.choices.join('|') === config.LOCATIONS.join('|') &&
  locationItem.choices.length === 2);

/* --------------------------------------------------------------- fields --- */

const mobileItem = byLabel('Mobile Number');
check('the mobile field is required and asks for 10 digits',
  Boolean(mobileItem) && mobileItem.required === true && mobileItem.helpText.indexOf('10-digit') !== -1,
  mobileItem ? mobileItem.helpText : 'missing');

const skillsItem = byLabel('Key Skills');
check('the key skills field is an optional paragraph',
  Boolean(skillsItem) && skillsItem.type === 'paragraph' && skillsItem.required === false);

check('the form is attached to the recruitment spreadsheet',
  form.destinationId === 'mock-sheet-id' && form.destinationType === 'SPREADSHEET' &&
  summary.destinationAttached === true && summary.destinationId === 'mock-sheet-id',
  form.destinationId + ' / ' + form.destinationType);

/* -------------------------------------------------------------- summary --- */

check('the summary reports the form ID, both links, the counts and the destination',
  summary.formId === form.getId() &&
  summary.editUrl.indexOf('https://') === 0 &&
  summary.publishedUrl.indexOf('https://') === 0 &&
  summary.itemCount === 12 && summary.requiredCount === 8 &&
  summary.destinationId === 'mock-sheet-id');

/* ------------------------------------------------- custom fields in a form - */

properties.set(app.CONFIG.PROPERTIES.CUSTOM_FIELDS, JSON.stringify([
  { key: 'custom1', label: 'Blood group', type: 'list', required: true, choices: ['A+', 'B+'], custom: true }
]));
app.forgetCustomFields_(); // a new execution reads Script Properties again

const itemsBefore = items.length;
const withCustom = build('mock-sheet-id');
const customItems = items.slice(itemsBefore);

check('a saved custom field becomes the next form question',
  customItems.length === 13 && withCustom.summary.itemCount === 13 &&
  customItems[12].title === 'Blood group' && customItems[12].type === 'list',
  customItems.length + ' new items');

check('the custom question keeps its required flag and choices',
  Boolean(customItems[12]) && customItems[12].required === true &&
  customItems[12].choices.join('|') === 'A+|B+',
  customItems[12] ? customItems[12].choices.join('|') : 'missing');

/* --------------------------------------------------------------- report --- */

console.log('');
console.log(passed + ' passed, ' + failures.length + ' failed');
if (failures.length) {
  failures.forEach((name) => console.log('  FAIL ' + name));
  process.exitCode = 1;
}
