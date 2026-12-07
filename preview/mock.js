/*
 * Offline demo only — hand-maintained.
 *
 * Mocks the Apps Script backend behind google.script.run so preview/index.html
 * runs with no Google account: demo PIN 123456 (shown on the page itself), 12 sample
 * candidates, the same
 * endpoint names and the same { ok, data } / { ok, error } envelope as Api.gs.
 *
 * This file is NOT part of the Apps Script project and is never deployed.
 */
(function () {
  'use strict';

  var PIN = '123456';
  var MAX_ATTEMPTS = 5;
  var REMARKS_MAX = 2000;
  var COMPANY = 'Rudra Construction Co.';
  var HR_DISPLAY = '+91 82830 00704';
  var LATENCY_MS = 140;

  var STATUSES = ['New', 'Shortlisted', 'Interview Scheduled', 'Selected', 'Rejected', 'On Hold'];
  var POSITIONS = [
    'Site Engineer',
    'Civil Engineer',
    'Site Supervisor',
    'Surveyor',
    'Safety Officer',
    'Store Keeper',
    'Foreman (Civil Works)',
    'Accounts Assistant'
  ];
  var LOCATIONS = ['Rohtak, Haryana', 'Chakrata, District Dehradun'];

  var failures = 0;
  var sessions = {};
  var customFields = [];

  var FIXED_FIELDS = [
    { key: 'fullName', label: 'Full Name', type: 'text', required: true },
    { key: 'mobile', label: 'Mobile Number', type: 'text', required: true },
    { key: 'email', label: 'Email Address', type: 'text', required: false },
    { key: 'position', label: 'Position Applied For', type: 'list', required: true },
    { key: 'location', label: 'Preferred Hiring Location', type: 'list', required: true },
    { key: 'experienceYears', label: 'Total Years of Experience', type: 'text', required: true },
    { key: 'qualification', label: 'Highest Qualification', type: 'list', required: true },
    { key: 'currentEmployer', label: 'Current / Last Employer', type: 'text', required: false },
    { key: 'keySkills', label: 'Key Skills', type: 'paragraph', required: false },
    { key: 'expectedSalary', label: 'Expected Monthly Salary (INR)', type: 'text', required: true },
    { key: 'noticePeriod', label: 'Notice Period', type: 'list', required: true },
    { key: 'referenceSource', label: 'How Did You Hear About Us', type: 'list', required: false }
  ];

  var candidates = [
    sample('RCC-0001', 'Sunil Kumar', '9828300070', 'sunil.kumar@example.com', 'Site Engineer',
      'Rohtak, Haryana', '6', 'B.E. / B.Tech (Civil)', 'Shree Infra Projects',
      'RCC, site billing, AutoCAD', '55000', 'Within 30 days', 'WhatsApp / Referral', 'Shortlisted',
      'Strong RCC background. Interview slot offered for Monday.', '2025-11-18T05:20:00.000Z'),
    sample('RCC-0002', 'Pooja Rathi', '9812345678', 'pooja.rathi@example.com', 'Civil Engineer',
      'Chakrata, District Dehradun', '3.5', 'Diploma (Civil)', 'Himalaya Builders',
      'AutoCAD, quantity surveying', '42000', 'Within 15 days', 'Job portal', 'Interview Scheduled',
      'Telephonic round cleared. Site visit on 12 Dec.', '2025-11-21T09:05:00.000Z'),
    sample('RCC-0003', 'Manoj Yadav', '6398765432', '', 'Site Supervisor',
      'Rohtak, Haryana', '9', 'ITI / Trade Certificate', 'Rudra Construction Co. (contract)',
      'Shuttering, labour supervision, safety briefings', '38000', 'Immediate', 'Site notice board', 'Selected',
      'Documents verified. Joining 20 Dec.', '2025-11-24T04:40:00.000Z'),
    sample('RCC-0004', 'Ritu Sharma', '7001234567', 'ritu.sharma@example.com', 'Accounts Assistant',
      'Rohtak, Haryana', '4', 'Graduate (other stream)', 'Ganpati Traders',
      'Tally, site petty cash, GST returns', '32000', 'Within 30 days', 'WhatsApp / Referral', 'New',
      '', '2025-11-26T11:15:00.000Z'),
    sample('RCC-0005', 'Devender Singh', '8587896541', '', 'Surveyor',
      'Chakrata, District Dehradun', '7', 'Diploma (Civil)', 'Uttarakhand Roads Ltd',
      'Total station, levelling, road alignment', '45000', 'More than 30 days', 'Walk-in', 'Shortlisted',
      'Asked about travel allowance for the hill site.', '2025-11-28T06:05:00.000Z'),
    sample('RCC-0006', 'Arjun Nair', '9123456780', 'arjun.nair@example.com', 'Safety Officer',
      'Chakrata, District Dehradun', '5', 'B.E. / B.Tech (Civil)', 'SafeBuild Consultancy',
      'Toolbox talks, PPE audits, incident reporting', '48000', 'Within 15 days', 'Job portal', 'On Hold',
      'Awaiting the site safety budget approval.', '2025-11-29T08:30:00.000Z'),
    sample('RCC-0007', 'Kavita Devi', '8899001122', '', 'Store Keeper',
      'Rohtak, Haryana', '6.5', 'Graduate (other stream)', 'Krishna Hardware',
      'Store ledgers, material issue slips, stock audits', '30000', 'Immediate', 'Job portal', 'New',
      '', '2025-12-01T04:10:00.000Z'),
    sample('RCC-0008', 'Sandeep Hooda', '7356124098', '', 'Foreman (Civil Works)',
      'Rohtak, Haryana', '12', 'ITI / Trade Certificate', 'Hooda Labour Contractors',
      'Masonry, bar bending, gang supervision', '40000', 'Within 15 days', 'Site notice board', 'Rejected',
      'Wants a supervisory role only; no current fit at Rohtak.', '2025-12-01T10:45:00.000Z'),
    sample('RCC-0009', 'Neha Bansal', '9845123670', 'neha.bansal@example.com', 'Civil Engineer',
      'Rohtak, Haryana', '2', 'M.E. / M.Tech (Civil)', '',
      'STAAD Pro, AutoCAD, structural detailing', '45000', 'Immediate', 'WhatsApp / Referral', 'Shortlisted',
      'Good structural basics; portfolio shared on WhatsApp.', '2025-12-02T05:35:00.000Z'),
    sample('RCC-0010', 'Imran Khan', '9711223344', 'imran.khan@example.com', 'Site Engineer',
      'Chakrata, District Dehradun', '8', 'B.E. / B.Tech (Civil)', 'Hill Roads JV',
      'Hill road construction, retaining walls, billing', '52000', 'Within 30 days', 'Job portal', 'Interview Scheduled',
      'Interview on 13 Dec, 11:00, Chakrata site office.', '2025-12-03T07:20:00.000Z'),
    sample('RCC-0011', 'Bhupinder Kaur', '8123456789', '', 'Site Supervisor',
      'Rohtak, Haryana', '5', 'ITI / Trade Certificate', 'Kaur Constructions',
      'Finishing works, contractor coordination', '34000', 'Within 15 days', 'Walk-in', 'New',
      '', '2025-12-04T09:00:00.000Z'),
    sample('RCC-0012', 'Rakesh Chauhan', '12345', '', 'Surveyor',
      'Rohtak, Haryana', '4', 'Diploma (Civil)', 'Chauhan Survey Works',
      'Dumpy level, chain survey', '36000', 'Within 30 days', 'Other', 'New',
      'Form carried a short mobile number; HR to collect it by call.', '2025-12-05T06:15:00.000Z')
  ];

  /* ------------------------------------------------------------ helpers --- */

  function sample(id, fullName, mobile, email, position, location, experienceYears, qualification,
    currentEmployer, keySkills, expectedSalary, noticePeriod, referenceSource, status, remarks, appliedAt) {
    var valid = /^[6-9]\d{9}$/.test(mobile);
    var candidate = {
      id: id,
      appliedAt: appliedAt,
      fullName: fullName,
      mobile: mobile,
      mobileValid: valid,
      email: email,
      position: position,
      location: location,
      experienceYears: experienceYears,
      qualification: qualification,
      currentEmployer: currentEmployer,
      keySkills: keySkills,
      expectedSalary: expectedSalary,
      noticePeriod: noticePeriod,
      referenceSource: referenceSource,
      status: status,
      remarks: remarks,
      updatedAt: appliedAt,
      updatedBy: 'Google Form'
    };
    candidate.whatsappUrl = valid ? whatsappUrl(candidate) : '';
    return candidate;
  }

  function stageLine(status) {
    switch (status) {
      case 'New': return 'We have received your application and will review it shortly.';
      case 'Shortlisted': return 'You are shortlisted. Our HR team will call you to fix an interview slot.';
      case 'Interview Scheduled': return 'Your interview is being scheduled. Please keep this number reachable.';
      case 'Selected': return 'Congratulations — you are selected. We will share the joining details next.';
      case 'Rejected': return 'Thank you for applying. We are not moving ahead with this application.';
      case 'On Hold': return 'Your application is on hold for now. We will update you when this position reopens.';
      default: return 'We will update you on the next step shortly.';
    }
  }

  function whatsappUrl(candidate) {
    var message = [
      'Namaste ' + candidate.fullName + ',',
      '',
      'This is HR at ' + COMPANY + ' (' + HR_DISPLAY + ').',
      'Application: ' + candidate.position + ' — ' + candidate.location + '.',
      'Status: ' + candidate.status + '.',
      stageLine(candidate.status)
    ].join('\n');
    return 'https://wa.me/91' + candidate.mobile + '?text=' + encodeURIComponent(message);
  }

  function refreshWhatsApp(candidate) {
    candidate.whatsappUrl = candidate.mobileValid ? whatsappUrl(candidate) : '';
    return candidate;
  }

  function publicCandidate(candidate) {
    var copy = {};
    Object.keys(candidate).forEach(function (key) { copy[key] = candidate[key]; });
    return copy;
  }

  function stats() {
    var byStatus = {};
    STATUSES.forEach(function (status) { byStatus[status] = 0; });
    candidates.forEach(function (candidate) { byStatus[candidate.status] += 1; });
    return { total: candidates.length, byStatus: byStatus };
  }

  function meta() {
    return {
      companyName: COMPANY,
      dashboardName: 'Recruitment Dashboard',
      hrWhatsAppNumber: HR_DISPLAY,
      statuses: STATUSES.slice(),
      positions: POSITIONS.slice(),
      locations: LOCATIONS.slice(),
      remarksMaxLength: REMARKS_MAX,
      sessionTtlSeconds: 21600,
      fields: FIXED_FIELDS.concat(customFields).map(function (field) {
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

  function ok(data) { return { ok: true, data: data }; }
  function fail(code, message) { return { ok: false, error: { code: code, message: message } }; }

  function randomToken() {
    var bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    var hex = '';
    for (var i = 0; i < bytes.length; i += 1) hex += ('0' + bytes[i].toString(16)).slice(-2);
    return hex;
  }

  function find(id) {
    return candidates.filter(function (candidate) { return candidate.id === id; })[0] || null;
  }

  /* ---------------------------------------------------------- endpoints --- */

  function apiLogin(pin, clientId) {
    if (failures >= MAX_ATTEMPTS) {
      return fail('LOCKED_OUT', 'Too many incorrect PIN attempts from this visitor. Try again in 15 minute(s).');
    }
    if (String(pin) !== PIN) {
      failures += 1;
      var left = Math.max(0, MAX_ATTEMPTS - failures);
      return fail('INVALID_PIN', 'Incorrect PIN. ' + left + ' attempt' + (left === 1 ? '' : 's') +
        ' left before this visitor is locked for 15 minutes.');
    }
    failures = 0;
    var token = randomToken();
    sessions[token] = true;
    return ok({
      token: token,
      expiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
      expiresInSeconds: 21600
    });
  }

  function apiListCandidates(token) {
    if (!sessions[token]) return expired();
    return ok({
      candidates: candidates.map(publicCandidate),
      stats: stats(),
      meta: meta(),
      session: { expiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString() }
    });
  }

  function apiUpdateStatus(token, candidateId, status) {
    if (!sessions[token]) return expired();
    if (STATUSES.indexOf(status) === -1) {
      return fail('INVALID_STATUS', 'Status must be one of: ' + STATUSES.join(', ') + '.');
    }
    var candidate = find(candidateId);
    if (!candidate) return fail('NOT_FOUND', 'No candidate with ID ' + candidateId + '.');
    candidate.status = status;
    candidate.updatedAt = new Date().toISOString();
    candidate.updatedBy = 'Demo HR';
    return ok({ candidate: publicCandidate(refreshWhatsApp(candidate)) });
  }

  function apiUpdateRemarks(token, candidateId, remarks) {
    if (!sessions[token]) return expired();
    var text = String(remarks === null || remarks === undefined ? '' : remarks);
    if (text.length > REMARKS_MAX) {
      return fail('REMARKS_TOO_LONG', 'Remarks are capped at ' + REMARKS_MAX + ' characters.');
    }
    var candidate = find(candidateId);
    if (!candidate) return fail('NOT_FOUND', 'No candidate with ID ' + candidateId + '.');
    candidate.remarks = text.trim();
    candidate.updatedAt = new Date().toISOString();
    candidate.updatedBy = 'Demo HR';
    return ok({ candidate: publicCandidate(refreshWhatsApp(candidate)) });
  }

  function apiAddField(token, spec) {
    if (!sessions[token]) return expired();
    var source = spec || {};
    var label = String(source.label === null || source.label === undefined ? '' : source.label).trim();
    if (!label) return fail('FIELD_NOT_ADDED', 'A field needs a label.');
    if (label.length > 80) return fail('FIELD_NOT_ADDED', 'The label is capped at 80 characters.');

    var type = String(source.type || 'text').toLowerCase();
    if (['text', 'paragraph', 'list'].indexOf(type) === -1) {
      return fail('FIELD_NOT_ADDED', 'The answer type must be one of: text, paragraph, list.');
    }

    var taken = FIXED_FIELDS.concat(customFields).some(function (field) {
      return field.label.toLowerCase() === label.toLowerCase();
    });
    if (taken) return fail('FIELD_NOT_ADDED', 'A field named "' + label + '" already exists.');

    var choices = [];
    if (type === 'list') {
      var seen = {};
      (Array.isArray(source.choices) ? source.choices : []).forEach(function (choice) {
        var value = String(choice || '').trim().slice(0, 60);
        if (!value || seen[value.toLowerCase()]) return;
        seen[value.toLowerCase()] = true;
        choices.push(value);
      });
      if (!choices.length) return fail('FIELD_NOT_ADDED', 'A choice list needs at least one choice.');
    }

    var field = {
      key: 'custom' + (customFields.length + 1),
      label: label,
      type: type,
      required: Boolean(source.required),
      choices: choices,
      custom: true
    };
    customFields.push(field);

    return ok({ field: publicCandidate(field), formUpdated: true, meta: meta() });
  }

  function apiLogout(token) {
    delete sessions[token];
    return ok({ loggedOut: true });
  }

  function expired() {
    return fail('SESSION_EXPIRED', 'Your session expired. Please sign in with the HR PIN again.');
  }

  /* ------------------------------------------------------------- bridge --- */

  function createRunner() {
    var runner = {
      _success: null,
      _failure: null,
      withSuccessHandler: function (handler) { runner._success = handler; return runner; },
      withFailureHandler: function (handler) { runner._failure = handler; return runner; },
      withUserObject: function () { return runner; }
    };

    var endpoints = {
      apiLogin: apiLogin,
      apiListCandidates: apiListCandidates,
      apiUpdateStatus: apiUpdateStatus,
      apiUpdateRemarks: apiUpdateRemarks,
      apiAddField: apiAddField,
      apiLogout: apiLogout
    };

    Object.keys(endpoints).forEach(function (name) {
      runner[name] = function () {
        var payload = endpoints[name].apply(null, Array.prototype.slice.call(arguments));
        window.setTimeout(function () {
          if (runner._success) runner._success(payload);
        }, LATENCY_MS);
        return runner;
      };
    });

    return runner;
  }

  /* Say out loud that this page is the demo, and which PIN belongs to it, so nobody
     types the live dashboard PIN here. */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', labelDemo);
  } else {
    window.setTimeout(labelDemo, 0);
  }

  function labelDemo() {
    var hint = document.getElementById('login-hint');
    if (hint) hint.textContent = 'Demo PIN: 123456 — a display harness with 12 sample candidates. Nothing is saved.';
    var foot = document.querySelector('.login__foot');
    if (foot) foot.textContent = 'Public demo only. The live dashboard uses the HR PIN set with setHrPin(), never stored here.';
  }

  window.google = {
    script: {
      run: null,
      host: { close: function () {} }
    }
  };

  Object.defineProperty(window.google.script, 'run', {
    get: function () { return createRunner(); }
  });
})();
