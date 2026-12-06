/**
 * PIN verification, login throttling and dashboard sessions.
 *
 * The PIN itself never leaves this file. Only a salted SHA-256 hash is stored in
 * Script Properties, and only an opaque session token ever reaches the browser.
 * Every dashboard endpoint validates that token (see Api.gs).
 */

/* ------------------------------------------------------------------ PIN --- */

function hashPin_(pin, salt) {
  return sha256Hex_(String(salt) + ':' + String(pin));
}

function savePinHash_(pin) {
  var properties = PropertiesService.getScriptProperties();
  var salt = randomHex_(CONFIG.AUTH.SALT_BYTES);
  var updatedAt = new Date().toISOString();
  var values = {};
  values[CONFIG.PROPERTIES.PIN_SALT] = salt;
  values[CONFIG.PROPERTIES.PIN_HASH] = hashPin_(pin, salt);
  values[CONFIG.PROPERTIES.PIN_UPDATED_AT] = updatedAt;
  properties.setProperties(values);
  return { updatedAt: updatedAt };
}

function isPinConfigured_() {
  var properties = PropertiesService.getScriptProperties();
  return Boolean(properties.getProperty(CONFIG.PROPERTIES.PIN_SALT) &&
    properties.getProperty(CONFIG.PROPERTIES.PIN_HASH));
}

/** Constant-time-ish string compare, used for the PIN hash only. */
function secureEquals_(left, right) {
  var a = String(left);
  var b = String(right);
  if (a.length !== b.length) return false;
  var difference = 0;
  for (var i = 0; i < a.length; i += 1) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

/** True only when `pin` hashes to the stored value with the stored salt. */
function verifyPin_(pin) {
  var properties = PropertiesService.getScriptProperties();
  var salt = properties.getProperty(CONFIG.PROPERTIES.PIN_SALT);
  var stored = properties.getProperty(CONFIG.PROPERTIES.PIN_HASH);
  if (!salt || !stored) return false;
  return secureEquals_(hashPin_(pin, salt), stored);
}

/**
 * Admin utility: set or rotate the HR PIN.
 * Run from the Apps Script editor (or a temporary menu), never from the web app.
 */
function setHrPin(pin) {
  assertEditor_();
  var candidate = String(pin === null || pin === undefined ? '' : pin).trim();
  if (!new RegExp('^\\d{' + CONFIG.AUTH.PIN_LENGTH + '}$').test(candidate)) {
    throw new Error('The HR PIN must be exactly ' + CONFIG.AUTH.PIN_LENGTH + ' digits.');
  }
  var saved = savePinHash_(candidate);
  clearLoginThrottle_();
  return 'HR PIN updated at ' + saved.updatedAt + '.';
}

/* -------------------------------------------------------------- Editors --- */

function currentUserEmail_() {
  try {
    return String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  } catch (error) {
    return '';
  }
}

function effectiveUserEmail_() {
  try {
    return String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  } catch (error) {
    return '';
  }
}

/**
 * Admin utilities are for the allow-list only. An empty allow-list means the
 * deployment owner alone, which keeps a fresh copy safe by default.
 */
function assertEditor_() {
  var email = currentUserEmail_();
  var allowList = (CONFIG.EDITOR_ALLOW_LIST || []).map(function (entry) {
    return String(entry).trim().toLowerCase();
  }).filter(Boolean);

  if (!email) {
    throw new Error('Admin utilities need a signed-in Google account.');
  }
  if (allowList.length) {
    if (allowList.indexOf(email) === -1) {
      throw new Error('This account (' + email + ') is not in CONFIG.EDITOR_ALLOW_LIST.');
    }
    return email;
  }
  if (email !== effectiveUserEmail_()) {
    throw new Error('CONFIG.EDITOR_ALLOW_LIST is empty, so only the deployment owner may run admin utilities.');
  }
  return email;
}

/* -------------------------------------------------------------- Visitors --- */

function normaliseClientId_(clientId) {
  var value = String(clientId === null || clientId === undefined ? '' : clientId).trim().toLowerCase();
  return CLIENT_ID_PATTERN.test(value) ? value : '';
}

/**
 * Who is attempting a login, as a bucket for the throttle:
 *   1. the signed-in Google account, hashed, when the email is visible;
 *   2. else the browser's 32-hex client id (kept in localStorage and in memory);
 *   3. else one shared anonymous bucket.
 */
function visitorKeyFor_(clientId) {
  var email = currentUserEmail_();
  if (email) return 'g:' + sha256Hex_(email).slice(0, 32);
  var browser = normaliseClientId_(clientId);
  if (browser) return 'c:' + browser;
  return 'anon';
}

function actorLabelFor_(visitorKey) {
  var email = currentUserEmail_();
  if (email) return email;
  return 'HR session ' + String(visitorKey || '').slice(0, 10);
}

/* --------------------------------------------------------- Cache keys ------ */

function loginFailureKey_(visitorKey) {
  return CONFIG.CACHE.LOGIN_FAILURE_PREFIX + String(visitorKey);
}

function deploymentFailureKey_() {
  return CONFIG.CACHE.DEPLOYMENT_FAILURES;
}

function sessionKey_(token) {
  return CONFIG.CACHE.SESSION_PREFIX + String(token);
}

/* ------------------------------------------------------------- Throttle --- */

function readAttemptRecord_(raw, now) {
  var record = parseJson_(raw, null);
  if (!record || typeof record.count !== 'number' || typeof record.resetAt !== 'number') {
    return { count: 0, resetAt: now + CONFIG.AUTH.FAILURE_WINDOW_SECONDS * 1000 };
  }
  if (record.resetAt <= now) {
    return { count: 0, resetAt: now + CONFIG.AUTH.FAILURE_WINDOW_SECONDS * 1000 };
  }
  return record;
}

/** Gate checked before the PIN is even compared. */
function beginLogin_(visitorKey) {
  var cache = CacheService.getScriptCache();
  var now = Date.now();
  var visitor = readAttemptRecord_(cache.get(loginFailureKey_(visitorKey)), now);
  var deployment = readAttemptRecord_(cache.get(deploymentFailureKey_()), now);

  if (visitor.count >= CONFIG.AUTH.MAX_FAILED_ATTEMPTS) {
    var minutes = Math.max(1, Math.ceil((visitor.resetAt - now) / 60000));
    return {
      allowed: false,
      code: 'LOCKED_OUT',
      message: 'Too many incorrect PIN attempts from this visitor. Try again in ' + minutes + ' minute(s).'
    };
  }
  if (deployment.count >= CONFIG.AUTH.DEPLOYMENT_MAX_FAILURES) {
    var backstopMinutes = Math.max(1, Math.ceil((deployment.resetAt - now) / 60000));
    return {
      allowed: false,
      code: 'LOCKED_OUT',
      message: 'The dashboard is locked for ' + backstopMinutes + ' minute(s) after a burst of failed attempts. ' +
        'The deployment owner can run clearLoginThrottle() to unlock it sooner.'
    };
  }
  return { allowed: true, code: 'OK', message: '' };
}

/** Records one wrong PIN against the visitor and the deployment ceiling. */
function registerLoginFailure_(visitorKey) {
  var cache = CacheService.getScriptCache();
  var now = Date.now();
  var ttl = CONFIG.AUTH.FAILURE_WINDOW_SECONDS;

  var visitor = readAttemptRecord_(cache.get(loginFailureKey_(visitorKey)), now);
  visitor.count += 1;
  cache.put(loginFailureKey_(visitorKey), JSON.stringify(visitor), ttl);

  var deployment = readAttemptRecord_(cache.get(deploymentFailureKey_()), now);
  deployment.count += 1;
  cache.put(deploymentFailureKey_(), JSON.stringify(deployment), ttl);

  return {
    attempts: visitor.count,
    attemptsLeft: Math.max(0, CONFIG.AUTH.MAX_FAILED_ATTEMPTS - visitor.count),
    locked: visitor.count >= CONFIG.AUTH.MAX_FAILED_ATTEMPTS
  };
}

function clearLoginFailures_(visitorKey) {
  CacheService.getScriptCache().remove(loginFailureKey_(visitorKey));
}

/** Admin utility: drop the deployment-wide failure counter. */
function clearLoginThrottle() {
  assertEditor_();
  clearLoginThrottle_();
  return 'Login throttle cleared.';
}

function clearLoginThrottle_() {
  var cache = CacheService.getScriptCache();
  cache.remove(deploymentFailureKey_());
  return true;
}

/* ------------------------------------------------------------- Sessions --- */

/**
 * 64-character random token, kept in CacheService under a 6-hour TTL.
 * validateSession_() renews that TTL, so an active HR user stays signed in.
 */
function createSession_(visitorKey, actorLabel) {
  var token = randomHex_(CONFIG.AUTH.SESSION_TOKEN_BYTES);
  var now = Date.now();
  var ttlMs = CONFIG.AUTH.SESSION_TTL_SECONDS * 1000;
  var record = {
    visitorKey: String(visitorKey),
    actor: String(actorLabel || 'HR'),
    createdAt: now,
    renewedAt: now,
    expiresAt: now + ttlMs
  };
  CacheService.getScriptCache().put(sessionKey_(token), JSON.stringify(record), CONFIG.AUTH.SESSION_TTL_SECONDS);
  return {
    token: token,
    expiresAt: new Date(record.expiresAt).toISOString(),
    expiresInSeconds: CONFIG.AUTH.SESSION_TTL_SECONDS
  };
}

/** Returns the session record and slides its expiry, or null when invalid. */
function validateSession_(token) {
  var clean = String(token === null || token === undefined ? '' : token).trim();
  if (!HEX_64_PATTERN.test(clean)) return null;

  var cache = CacheService.getScriptCache();
  var record = parseJson_(cache.get(sessionKey_(clean)), null);
  if (!record || !record.visitorKey) return null;

  var now = Date.now();
  record.renewedAt = now;
  record.expiresAt = now + CONFIG.AUTH.SESSION_TTL_SECONDS * 1000;
  cache.put(sessionKey_(clean), JSON.stringify(record), CONFIG.AUTH.SESSION_TTL_SECONDS);
  return record;
}

function destroySession_(token) {
  var clean = String(token === null || token === undefined ? '' : token).trim();
  if (!clean) return false;
  CacheService.getScriptCache().remove(sessionKey_(clean));
  return true;
}
