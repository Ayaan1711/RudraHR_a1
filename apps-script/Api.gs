/**
 * Dashboard endpoints.
 *
 * Every endpoint except apiLogin needs a valid session token, and every one of
 * them answers with the same envelope:
 *   { ok: true, data: … }  |  { ok: false, error: { code, message } }
 *
 * The candidate sheet never talks to the browser directly: this file is the only
 * way in, and it is behind the PIN session.
 */

function sessionExpired_() {
  return fail_('SESSION_EXPIRED', 'Your session expired. Please sign in with the HR PIN again.');
}

/** Returns the session record, or null after a token check. */
function requireSession_(token) {
  return validateSession_(token);
}

function buildDashboardMeta_() {
  return {
    companyName: CONFIG.COMPANY_NAME,
    dashboardName: CONFIG.DASHBOARD_NAME,
    hrWhatsAppNumber: CONFIG.HR_WHATSAPP_DISPLAY,
    statuses: CONFIG.STATUSES.slice(),
    positions: CONFIG.POSITIONS.slice(),
    locations: CONFIG.LOCATIONS.slice(),
    remarksMaxLength: CONFIG.REMARKS_MAX_LENGTH,
    sessionTtlSeconds: CONFIG.AUTH.SESSION_TTL_SECONDS,
    fields: allFormFields_().map(function (field) {
      return {
        key: field.key,
        label: field.label,
        type: field.type,
        required: Boolean(field.required),
        custom: Boolean(field.custom),
        choices: (field.choices || []).slice()
      };
    }),
    generatedAt: new Date().toISOString()
  };
}

/** Only the fields HR needs, plus the server-built WhatsApp link. */
function toDashboardCandidate_(candidate) {
  var view = {
    id: candidate.id,
    appliedAt: candidate.appliedAt,
    fullName: candidate.fullName,
    mobile: candidate.mobile,
    mobileValid: Boolean(candidate.mobileValid),
    whatsappUrl: buildCandidateWhatsAppUrl_(candidate),
    email: candidate.email,
    position: candidate.position,
    location: candidate.location,
    experienceYears: candidate.experienceYears,
    qualification: candidate.qualification,
    currentEmployer: candidate.currentEmployer,
    keySkills: candidate.keySkills,
    expectedSalary: candidate.expectedSalary,
    noticePeriod: candidate.noticePeriod,
    referenceSource: candidate.referenceSource,
    status: candidate.status,
    remarks: candidate.remarks,
    updatedAt: candidate.updatedAt,
    updatedBy: candidate.updatedBy
  };

  readCustomFields_().forEach(function (field) {
    view[field.key] = candidate[field.key] === undefined ? '' : candidate[field.key];
  });
  return view;
}

function countCandidatesByStatus_(candidates) {
  var byStatus = {};
  CONFIG.STATUSES.forEach(function (status) { byStatus[status] = 0; });
  candidates.forEach(function (candidate) {
    var key = isValidStatus_(candidate.status) ? candidate.status : CONFIG.DEFAULT_STATUS;
    byStatus[key] = (byStatus[key] || 0) + 1;
  });
  return { total: candidates.length, byStatus: byStatus };
}

/* ------------------------------------------------------------- Endpoints -- */

/**
 * The only endpoint without a session. Sends the PIN once, receives a token.
 * The PIN and its hash are never sent back to the browser.
 */
function apiLogin(pin, clientId) {
  try {
    if (!isPinConfigured_()) {
      return fail_('PIN_NOT_CONFIGURED',
        'No HR PIN is set yet. The deployment owner must run setHrPin() once from the Apps Script editor.');
    }

    var visitorKey = visitorKeyFor_(clientId);
    var gate = beginLogin_(visitorKey);
    if (!gate.allowed) return fail_(gate.code, gate.message);

    if (!verifyPin_(pin)) {
      var outcome = registerLoginFailure_(visitorKey);
      return fail_('INVALID_PIN', 'Incorrect PIN. ' + outcome.attemptsLeft + ' attempt' +
        (outcome.attemptsLeft === 1 ? '' : 's') + ' left before this visitor is locked for 15 minutes.');
    }

    clearLoginFailures_(visitorKey);
    var session = createSession_(visitorKey, actorLabelFor_(visitorKey));
    return ok_({
      token: session.token,
      expiresAt: session.expiresAt,
      expiresInSeconds: session.expiresInSeconds
    });
  } catch (error) {
    return fail_('LOGIN_FAILED', 'Sign-in could not be completed. Please try again.');
  }
}

/** Everything the dashboard needs in one round trip. */
function apiListCandidates(token) {
  try {
    var session = requireSession_(token);
    if (!session) return sessionExpired_();

    var candidates = readAllCandidates_().map(toDashboardCandidate_);
    return ok_({
      candidates: candidates,
      stats: countCandidatesByStatus_(candidates),
      meta: buildDashboardMeta_(),
      session: { expiresAt: new Date(session.expiresAt).toISOString() }
    });
  } catch (error) {
    return fail_('LIST_FAILED', 'Candidates could not be loaded. Please refresh the dashboard.');
  }
}

function apiUpdateStatus(token, candidateId, status) {
  try {
    var session = requireSession_(token);
    if (!session) return sessionExpired_();

    if (!isValidStatus_(status)) {
      return fail_('INVALID_STATUS', 'Status must be one of: ' + CONFIG.STATUSES.join(', ') + '.');
    }
    var id = cleanText_(candidateId, 20);
    if (!id) return fail_('INVALID_ID', 'A candidate ID is required.');

    var updated = updateCandidate_(id, { status: String(status).trim() }, session.actor);
    if (!updated) return fail_('NOT_FOUND', 'No candidate with ID ' + id + '.');
    return ok_({ candidate: toDashboardCandidate_(updated) });
  } catch (error) {
    return fail_('UPDATE_FAILED', 'The status could not be saved. Please try again.');
  }
}

function apiUpdateRemarks(token, candidateId, remarks) {
  try {
    var session = requireSession_(token);
    if (!session) return sessionExpired_();

    var raw = String(remarks === null || remarks === undefined ? '' : remarks);
    if (raw.length > CONFIG.REMARKS_MAX_LENGTH) {
      return fail_('REMARKS_TOO_LONG', 'Remarks are capped at ' + CONFIG.REMARKS_MAX_LENGTH + ' characters.');
    }
    var id = cleanText_(candidateId, 20);
    if (!id) return fail_('INVALID_ID', 'A candidate ID is required.');

    var updated = updateCandidate_(id, { remarks: truncateRemarks_(raw) }, session.actor);
    if (!updated) return fail_('NOT_FOUND', 'No candidate with ID ' + id + '.');
    return ok_({ candidate: toDashboardCandidate_(updated) });
  } catch (error) {
    return fail_('UPDATE_FAILED', 'The remarks could not be saved. Please try again.');
  }
}

/**
 * Adds a custom field: a question at the end of the form, a column at the end of
 * the sheet, and a detail on every candidate card from the next refresh.
 */
function apiAddField(token, spec) {
  try {
    var session = requireSession_(token);
    if (!session) return sessionExpired_();

    var result = addCustomField_(spec || {});
    return ok_({
      field: result.field,
      formUpdated: result.formUpdated,
      meta: buildDashboardMeta_()
    });
  } catch (error) {
    return fail_('FIELD_NOT_ADDED', error && error.message ? error.message : 'The field could not be added.');
  }
}

function apiLogout(token) {
  try {
    destroySession_(token);
    return ok_({ loggedOut: true });
  } catch (error) {
    return fail_('LOGOUT_FAILED', 'Sign-out could not be completed, but the session will expire on its own.');
  }
}
