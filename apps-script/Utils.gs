/**
 * Shared helpers: candidate input, hashing, identifiers, cache keys and the
 * response envelope every dashboard endpoint returns.
 */

var MOBILE_PATTERN = /^[6-9]\d{9}$/;
var HEX_64_PATTERN = /^[0-9a-f]{64}$/;
var CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/;

/**
 * Returns the bare 10-digit Indian mobile number inside any reasonable way of
 * writing it, or '' when no 10-digit number can be recovered.
 * Accepts +91XXXXXXXXXX, 91XXXXXXXXXX, 0XXXXXXXXXX, 0091XXXXXXXXXX,
 * and numbers with spaces, dashes, dots or brackets.
 */
function normaliseMobile_(value) {
  var digits = String(value === null || value === undefined ? '' : value).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 14 && digits.slice(0, 4) === '0091') digits = digits.slice(4);
  else if (digits.length === 13 && digits.slice(0, 3) === '091') digits = digits.slice(3);
  else if (digits.length === 12 && digits.slice(0, 2) === '91') digits = digits.slice(2);
  else if (digits.length === 11 && digits.charAt(0) === '0') digits = digits.slice(1);
  if (digits.length !== 10) return '';
  return digits;
}

/** True only for a normalised mobile that can receive WhatsApp (starts 6-9). */
function isValidMobile_(value) {
  return MOBILE_PATTERN.test(normaliseMobile_(value));
}

/** Trims, collapses runs of whitespace and caps the length of free text. */
function cleanText_(value, maxLength) {
  var text = String(value === null || value === undefined ? '' : value)
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim();
  var limit = maxLength === null || maxLength === undefined ? text.length : maxLength;
  if (limit > 0 && text.length > limit) text = text.slice(0, limit);
  return text;
}

/** Hex SHA-256 of a UTF-8 string. */
function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text),
    Utilities.Charset.UTF_8
  );
  var hex = '';
  for (var i = 0; i < bytes.length; i += 1) {
    var value = (bytes[i] + 256) % 256;
    hex += (value < 16 ? '0' : '') + value.toString(16);
  }
  return hex;
}

/** Random lowercase hex string of byteLength bytes (2 characters each). */
function randomHex_(byteLength) {
  var hex = '';
  while (hex.length < byteLength * 2) {
    hex += String(Utilities.getUuid()).replace(/-/g, '').toLowerCase();
  }
  return hex.slice(0, byteLength * 2);
}

/**
 * Duplicate protection fingerprint:
 * normalised mobile | position | location | timestamp.
 */
function contentHash_(mobile, position, location, timestamp) {
  var parts = [
    normaliseMobile_(mobile),
    cleanText_(position, 120).toLowerCase(),
    cleanText_(location, 120).toLowerCase(),
    cleanText_(timestamp, 40)
  ];
  return sha256Hex_(parts.join('|'));
}

/** Status must be one of the six configured values, exact spelling. */
function isValidStatus_(status) {
  return CONFIG.STATUSES.indexOf(String(status === null || status === undefined ? '' : status).trim()) !== -1;
}

/** Remarks are capped at CONFIG.REMARKS_MAX_LENGTH characters. */
function truncateRemarks_(value) {
  return cleanText_(value, CONFIG.REMARKS_MAX_LENGTH);
}

/** Success envelope: every dashboard endpoint answers in this shape. */
function ok_(data) {
  return { ok: true, data: data === undefined ? null : data };
}

/** Failure envelope; the message is shown to HR, never a stack trace. */
function fail_(code, message) {
  return { ok: false, error: { code: String(code || 'ERROR'), message: String(message || 'Something went wrong.') } };
}

function parseJson_(text, fallback) {
  if (!text) return fallback;
  try {
    var parsed = JSON.parse(text);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch (error) {
    return fallback;
  }
}

function padNumber_(value, width) {
  var text = String(value);
  while (text.length < width) text = '0' + text;
  return text;
}
