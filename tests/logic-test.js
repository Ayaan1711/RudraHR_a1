'use strict';

/**
 * Unit tests for the pure logic in the Apps Script sources.
 *
 * The .gs files are loaded into a vm context with small stand-ins for the Apps
 * Script services they touch (Utilities, PropertiesService, CacheService,
 * Session), so no Google account is needed. Run: node tests/logic-test.js
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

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

function throws(action) {
  try {
    action();
    return false;
  } catch (error) {
    return true;
  }
}

function loadApp() {
  const properties = new Map();
  const cache = new Map();
  const cacheStats = { puts: 0, removes: 0 };
  const env = { email: '', ownerEmail: 'owner@rudra.example' };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    String,
    Number,
    Boolean,
    Object,
    Array,
    RegExp,
    Error,
    isNaN,
    parseInt,
    encodeURIComponent,
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (algorithm, text) => {
        const digest = crypto.createHash('sha256').update(String(text), 'utf8').digest();
        return Array.from(digest).map((byte) => (byte > 127 ? byte - 256 : byte));
      },
      getUuid: () => crypto.randomUUID()
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => (properties.has(key) ? properties.get(key) : null),
        setProperty: (key, value) => properties.set(key, String(value)),
        setProperties: (values) => Object.keys(values).forEach((key) => properties.set(key, String(values[key]))),
        deleteProperty: (key) => properties.delete(key)
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (key) => (cache.has(key) ? cache.get(key).value : null),
        put: (key, value, seconds) => {
          cacheStats.puts += 1;
          cache.set(key, { value: String(value), seconds: seconds });
        },
        remove: (key) => {
          cacheStats.removes += 1;
          cache.delete(key);
        }
      })
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => env.email }),
      getEffectiveUser: () => ({ getEmail: () => env.ownerEmail })
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  ['Config.gs', 'Utils.gs', 'WhatsApp.gs', 'Auth.gs', 'FormSetup.gs'].forEach((file) => {
    const code = fs.readFileSync(path.join(SOURCE, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  });

  return { app: sandbox, env, properties, cache, cacheStats };
}

const { app, env, properties, cache, cacheStats } = loadApp();

/* ------------------------------------------------------------- mobile --- */

check('bare 10 digits are kept', app.normaliseMobile_('8283000704') === '8283000704');
check('+91 with spaces is reduced to 10 digits', app.normaliseMobile_('+91 82830 00704') === '8283000704');
check('a 91 prefix is dropped', app.normaliseMobile_('918283000704') === '8283000704');
check('a leading 0 is dropped', app.normaliseMobile_('08283000704') === '8283000704');
check('0091 with dashes is reduced to 10 digits', app.normaliseMobile_('0091-8283-000704') === '8283000704');
check('a short number is rejected', app.normaliseMobile_('82830') === '');
check('surrounding words do not break normalisation', app.normaliseMobile_('call 98283 00070 now') === '9828300070');

check('a 9-series mobile is valid', app.isValidMobile_('9828300070') === true);
check('a 6-series mobile is valid', app.isValidMobile_('6283000704') === true);
check('a 5-series mobile is not a valid Indian mobile', app.isValidMobile_('5283000704') === false);

/* ------------------------------------------------------------ hashing --- */

const digest = app.sha256Hex_('abc');
check('sha256Hex_ returns 64 hex characters', /^[0-9a-f]{64}$/.test(digest), digest);
check('sha256Hex_ matches the known sha256("abc") vector',
  digest === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', digest);
check('sha256Hex_ is deterministic', app.sha256Hex_('Rudra') === app.sha256Hex_('Rudra'));

const baseHash = app.contentHash_('8283000704', 'Site Engineer', 'Rohtak, Haryana', '2025-12-05T06:15:00.000Z');
check('the content hash is stable for the same input',
  baseHash === app.contentHash_('8283000704', 'Site Engineer', 'Rohtak, Haryana', '2025-12-05T06:15:00.000Z'));
check('the content hash ignores the +91 form of the same mobile',
  baseHash === app.contentHash_('+91 82830 00704', 'Site Engineer', 'Rohtak, Haryana', '2025-12-05T06:15:00.000Z'));
check('the content hash ignores position case and padding',
  baseHash === app.contentHash_('8283000704', '  site engineer ', 'Rohtak, Haryana', '2025-12-05T06:15:00.000Z'));
check('the content hash changes with the timestamp',
  baseHash !== app.contentHash_('8283000704', 'Site Engineer', 'Rohtak, Haryana', '2025-12-05T06:16:00.000Z'));

/* --------------------------------------------------------- status/limits -- */

check('all six configured statuses are accepted',
  app.CONFIG.STATUSES.length === 6 && app.CONFIG.STATUSES.every((status) => app.isValidStatus_(status)));
check('an unknown status is rejected', app.isValidStatus_('Hired') === false);
check('status matching is exact, not case-insensitive', app.isValidStatus_('selected') === false);

check('remarks of exactly the cap are kept', app.truncateRemarks_('x'.repeat(2000)).length === 2000);
check('longer remarks are truncated to the cap', app.truncateRemarks_('x'.repeat(2600)).length === 2000);

/* ------------------------------------------------------ visitor/cache keys - */

const visitorA = 'g:' + app.sha256Hex_('hr.lead@rudra.co.in').slice(0, 32);
const failureKey = app.loginFailureKey_(visitorA);
check('the login throttle key is namespaced per visitor',
  failureKey === app.CONFIG.CACHE.LOGIN_FAILURE_PREFIX + visitorA);
check('two visitors get two throttle buckets',
  app.loginFailureKey_('c:' + 'a'.repeat(32)) !== app.loginFailureKey_('c:' + 'b'.repeat(32)));
check('the deployment ceiling has its own key',
  app.deploymentFailureKey_() === app.CONFIG.CACHE.DEPLOYMENT_FAILURES &&
  app.deploymentFailureKey_() !== failureKey);
check('the session key embeds the token',
  app.sessionKey_('abc123') === app.CONFIG.CACHE.SESSION_PREFIX + 'abc123');

env.email = 'HR.Lead@Rudra.co.in';
const emailKey = app.visitorKeyFor_('a'.repeat(32));
check('a visible email is hashed, never stored raw',
  emailKey.indexOf('hr.lead@rudra.co.in') === -1 && emailKey.indexOf('g:') === 0);
check('the email bucket is stable regardless of case', app.visitorKeyFor_('') === emailKey);

env.email = '';
check('a browser client id is used when no email is visible',
  app.visitorKeyFor_('b'.repeat(32)) === 'c:' + 'b'.repeat(32));
check('a malformed client id falls back to the shared bucket',
  app.visitorKeyFor_('not-a-client-id') === 'anon' && app.visitorKeyFor_('') === 'anon');

/* ------------------------------------------------------------ sessions --- */

const first = app.createSession_('c:' + 'a'.repeat(32), 'hr@rudra.co.in');
check('the session token is 64 lowercase hex characters', /^[0-9a-f]{64}$/.test(first.token), first.token);
const second = app.createSession_('c:' + 'b'.repeat(32), 'hr@rudra.co.in');
check('every login gets a fresh token', first.token !== second.token);

const putsBefore = cacheStats.puts;
const record = app.validateSession_(first.token);
const storedSession = cache.get(app.CONFIG.CACHE.SESSION_PREFIX + first.token);
check('a valid token is accepted and its 6-hour expiry slides',
  Boolean(record) && record.visitorKey === 'c:' + 'a'.repeat(32) &&
  cacheStats.puts > putsBefore && storedSession.seconds === 21600,
  storedSession ? 'ttl ' + storedSession.seconds : 'no cached session');
check('an unknown token is rejected', app.validateSession_('f'.repeat(64)) === null);

/* ------------------------------------------------------------------ PIN --- */

app.savePinHash_('123456');
check('the configured PIN verifies', app.verifyPin_('123456') === true);
check('a wrong PIN is rejected', app.verifyPin_('654321') === false);

const storedHash = properties.get(app.CONFIG.PROPERTIES.PIN_HASH);
check('only a 64-char hash is stored, never the PIN',
  /^[0-9a-f]{64}$/.test(storedHash) && storedHash.indexOf('123456') === -1, String(storedHash));

const firstSalt = properties.get(app.CONFIG.PROPERTIES.PIN_SALT);
app.savePinHash_('123456');
check('re-saving the same PIN uses a new salt and a new hash',
  properties.get(app.CONFIG.PROPERTIES.PIN_SALT) !== firstSalt &&
  properties.get(app.CONFIG.PROPERTIES.PIN_HASH) !== storedHash);

/* ----------------------------------------------------------- custom fields - */

const bloodGroup = app.prepareCustomField_({
  label: '  Blood group ',
  type: 'list',
  required: true,
  choices: ['A+', 'B+', 'A+', ' ']
}, app.CONFIG.FIELDS);
check('a custom field is trimmed, keyed and its choices deduplicated',
  bloodGroup.label === 'Blood group' && bloodGroup.key === 'custom1' &&
  bloodGroup.choices.join('|') === 'A+|B+' && bloodGroup.required === true &&
  bloodGroup.custom === true);
check('a custom field cannot reuse an existing label',
  throws(function () { app.prepareCustomField_({ label: 'mobile number', type: 'text' }, app.CONFIG.FIELDS); }));
check('a custom field type must be one of the three supported types',
  throws(function () { app.prepareCustomField_({ label: 'Blood group', type: 'date' }, app.CONFIG.FIELDS); }));
check('a choice list needs at least one real choice',
  throws(function () { app.prepareCustomField_({ label: 'Blood group', type: 'list', choices: ['   '] }, app.CONFIG.FIELDS); }));

/* ------------------------------------------------------------- envelopes -- */

const success = app.ok_({ total: 3 });
check('the success envelope carries ok and data', success.ok === true && success.data.total === 3);
const failure = app.fail_('INVALID_STATUS', 'Status must be one of the six.');
check('the failure envelope carries a code and a message',
  failure.ok === false && failure.error.code === 'INVALID_STATUS' && failure.error.message.length > 0);

/* -------------------------------------------------------------- WhatsApp -- */

const link = app.buildWhatsAppLink_('8283000704', 'Namaste Sunil,\nHR at Rudra Construction Co. (+91 82830 00704)');
check('the WhatsApp link is wa.me with the 91 country code',
  link.indexOf('https://wa.me/918283000704?text=') === 0, link);
check('the prefilled message is URL encoded',
  link.indexOf('\n') === -1 && link.indexOf(' ') === -1 && link.indexOf('%0A') !== -1);

const message = app.buildCandidateWhatsAppMessage_({
  fullName: 'Sunil Kumar',
  position: 'Site Engineer',
  location: 'Rohtak, Haryana',
  status: 'Shortlisted'
});
check('the canned message names the company and the HR number',
  message.indexOf('Rudra Construction Co.') !== -1 && message.indexOf(app.CONFIG.HR_WHATSAPP_DISPLAY) !== -1 &&
  message.indexOf('Shortlisted') !== -1, message);

check('an unusable mobile produces no link', app.buildWhatsAppLink_('12345', 'hi') === '');

/* --------------------------------------------------------------- report --- */

console.log('');
console.log(passed + ' passed, ' + failures.length + ' failed');
if (failures.length) {
  failures.forEach((name) => console.log('  FAIL ' + name));
  process.exitCode = 1;
}
