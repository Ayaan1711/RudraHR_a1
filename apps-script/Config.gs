/**
 * Rudra Construction Co. — recruitment configuration.
 *
 * Every other file reads its vocabulary from here: the form builder, the sheet
 * schema, the dashboard and the WhatsApp messages. Change a value here, then
 * re-run installRecruitmentForm() for form changes; the sheet schema is
 * refreshed by setupRecruitmentSystem().
 *
 * Nothing in this file is a secret. The HR PIN lives only as a salted SHA-256
 * hash in Script Properties (see Auth.gs).
 */

var CONFIG = {
  COMPANY_NAME: 'Rudra Construction Co.',
  DASHBOARD_NAME: 'Recruitment Dashboard',

  // HR WhatsApp for click-to-chat. Country code + number, digits only.
  HR_WHATSAPP_NUMBER: '918283000704',
  HR_WHATSAPP_DISPLAY: '+91 82830 00704',

  // The eight open positions. The form's position list and the dashboard
  // filter are both built from this array — do not add postings anywhere else.
  POSITIONS: [
    'Site Engineer',
    'Civil Engineer',
    'Site Supervisor',
    'Surveyor',
    'Safety Officer',
    'Store Keeper',
    'Foreman (Civil Works)',
    'Accounts Assistant'
  ],

  // The two hiring locations.
  LOCATIONS: [
    'Rohtak, Haryana',
    'Chakrata, District Dehradun'
  ],

  // The six candidate statuses, in pipeline order. The dashboard shows them in
  // this order and the API rejects anything that is not one of these values.
  STATUSES: [
    'New',
    'Shortlisted',
    'Interview Scheduled',
    'Selected',
    'Rejected',
    'On Hold'
  ],
  DEFAULT_STATUS: 'New',

  // Qualification choices used by the form.
  QUALIFICATIONS: [
    'ITI / Trade Certificate',
    'Diploma (Civil)',
    'B.E. / B.Tech (Civil)',
    'M.E. / M.Tech (Civil)',
    'Graduate (other stream)',
    'Post Graduate'
  ],

  NOTICE_PERIODS: [
    'Immediate',
    'Within 15 days',
    'Within 30 days',
    'More than 30 days'
  ],

  REFERENCE_SOURCES: [
    'WhatsApp / Referral',
    'Job portal',
    'Site notice board',
    'Walk-in',
    'Other'
  ],

  /**
   * The exact form: 12 fields, 8 of them required.
   * key      — the property name used by the sheet, the API and the dashboard
   * label    — the question text in the Google Form (matched on form submit)
   * type     — text | paragraph | list
   * required — 8 fields are true: fullName, mobile, position, location,
   *            experienceYears, qualification, expectedSalary, noticePeriod
   * choices  — for list fields: an array, or the name of an array above
   */
  FIELDS: [
    { key: 'fullName', label: 'Full Name', type: 'text', required: true, help: 'As printed on your ID proof.' },
    { key: 'mobile', label: 'Mobile Number', type: 'text', required: true, help: '10-digit Indian mobile number, for example 9828300070. We contact candidates on WhatsApp.' },
    { key: 'email', label: 'Email Address', type: 'text', required: false, help: 'Optional — WhatsApp is our first channel.' },
    { key: 'position', label: 'Position Applied For', type: 'list', required: true, choices: 'POSITIONS', help: 'Open positions at Rudra Construction Co.' },
    { key: 'location', label: 'Preferred Hiring Location', type: 'list', required: true, choices: 'LOCATIONS', help: 'Both sites are hiring.' },
    { key: 'experienceYears', label: 'Total Years of Experience', type: 'text', required: true, help: 'Numbers only, for example 4.5. Freshers write 0.' },
    { key: 'qualification', label: 'Highest Qualification', type: 'list', required: true, choices: 'QUALIFICATIONS' },
    { key: 'currentEmployer', label: 'Current / Last Employer', type: 'text', required: false, help: 'Optional.' },
    { key: 'keySkills', label: 'Key Skills', type: 'paragraph', required: false, help: 'Optional — AutoCAD, RCC, site billing, surveying, safety audits …' },
    { key: 'expectedSalary', label: 'Expected Monthly Salary (INR)', type: 'text', required: true, help: 'Numbers only, for example 45000.' },
    { key: 'noticePeriod', label: 'Notice Period', type: 'list', required: true, choices: 'NOTICE_PERIODS' },
    { key: 'referenceSource', label: 'How Did You Hear About Us', type: 'list', required: false, choices: 'REFERENCE_SOURCES' }
  ],

  FORM_DESCRIPTION: 'Rudra Construction Co. is hiring for Rohtak, Haryana and Chakrata, District Dehradun. ' +
    'One form per applicant. Shortlisted candidates are contacted on WhatsApp from ' + '+91 82830 00704.',

  // Candidate IDs count up from RCC-0001.
  CANDIDATE_ID_PREFIX: 'RCC-',
  CANDIDATE_ID_PAD: 4,

  // HR remarks are capped server-side and in the dashboard.
  REMARKS_MAX_LENGTH: 2000,

  // Custom fields HR adds from the dashboard: a question on the Google Form,
  // a column in the sheet, a detail in every candidate card.
  FIELD_TYPES: ['text', 'paragraph', 'list'],
  FIELD_LABEL_MAX_LENGTH: 80,
  FIELD_CHOICE_MAX_LENGTH: 60,

  AUTH: {
    PIN_LENGTH: 6,
    SALT_BYTES: 16,
    SESSION_TTL_SECONDS: 6 * 60 * 60, // sliding; CacheService's maximum TTL
    SESSION_TOKEN_BYTES: 32,          // 32 bytes -> 64 hex characters
    MAX_FAILED_ATTEMPTS: 5,           // wrong PINs per visitor …
    FAILURE_WINDOW_SECONDS: 15 * 60,  // … inside this window
    DEPLOYMENT_MAX_FAILURES: 50       // failsafe across every visitor
  },

  /**
   * The account that owns the form, the Sheet and the deployment. Sign in as
   * this account before running setHrPin(), setupRecruitmentSystem() and
   * installRecruitmentForm(), so the form and its responses belong to it.
   *
   * Admin utilities run only for these Google accounts. Leave the array empty
   * to allow the deployment owner (the effective user running the script) alone.
   */
  OWNER_EMAIL: 'Monga.ayaan@gmail.com',

  EDITOR_ALLOW_LIST: ['Monga.ayaan@gmail.com'],

  PROPERTIES: {
    PIN_HASH: 'rcc.pin.hash',
    PIN_SALT: 'rcc.pin.salt',
    PIN_UPDATED_AT: 'rcc.pin.updatedAt',
    SPREADSHEET_ID: 'rcc.sheet.id',
    CANDIDATE_SEQUENCE: 'rcc.sheet.sequence',
    FORM_ID: 'rcc.form.id',
    FORM_EDIT_URL: 'rcc.form.editUrl',
    FORM_PUBLISHED_URL: 'rcc.form.publishedUrl',
    CUSTOM_FIELDS: 'rcc.form.customFields'
  },

  CACHE: {
    SESSION_PREFIX: 'rcc.session.',
    LOGIN_FAILURE_PREFIX: 'rcc.login.fail.',
    DEPLOYMENT_FAILURES: 'rcc.login.fail.deployment'
  }
};
