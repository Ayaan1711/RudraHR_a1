/* Rudra Construction Co. — recruitment dashboard client.
   Inlined into Index.html by include('JavaScript'); copied to preview/app.js
   by build-preview.sh. Every call goes through google.script.run; the session
   token lives in this closure only and is never written to storage. */

(function () {
  'use strict';

  var CLIENT_ID_KEY = 'rcc.recruitment.clientId';
  var THEME_KEY = 'rcc.recruitment.theme';
  var THEMES = ['site-office', 'hard-hat', 'dossier'];
  var TOAST_MS = 4200;

  var state = {
    token: '',
    candidates: [],
    meta: null,
    visible: [],
    editingId: '',
    confirmAction: null
  };

  var memoryClientId = '';
  var memoryTheme = '';
  var toastTimer = 0;

  /* Apps Script writes the page into its sandbox after load, so DOMContentLoaded
     may already have fired here: boot now if the document is ready. */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    window.setTimeout(boot, 0);
  }

  function boot() {
    bindTheme();
    bindLogin();
    bindDashboard();
    bindOverlays();
    bindFieldModal();
    document.getElementById('pin-input').focus();
  }

  /* --------------------------------------------------------- Transport --- */

  /** Stable visitor id: localStorage, memoised in memory for blocked browsers. */
  function clientId() {
    if (memoryClientId) return memoryClientId;
    var stored = '';
    try {
      stored = String(window.localStorage.getItem(CLIENT_ID_KEY) || '');
    } catch (error) {
      stored = '';
    }
    if (!/^[0-9a-f]{32}$/.test(stored)) stored = randomHex32();
    memoryClientId = stored;
    try {
      window.localStorage.setItem(CLIENT_ID_KEY, stored);
    } catch (error) {
      /* Storage blocked: the in-memory copy still keeps one bucket per tab. */
    }
    return memoryClientId;
  }

  function randomHex32() {
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    var hex = '';
    for (var j = 0; j < bytes.length; j += 1) hex += ('0' + bytes[j].toString(16)).slice(-2);
    return hex;
  }

  /** Calls one Apps Script endpoint and unwraps the { ok, data } envelope. */
  function callServer(method) {
    var args = Array.prototype.slice.call(arguments, 1);
    return new Promise(function (resolve, reject) {
      if (!window.google || !google.script || !google.script.run) {
        reject({ code: 'NO_BRIDGE', message: 'The dashboard is not connected to Apps Script.' });
        return;
      }
      var runner = google.script.run
        .withSuccessHandler(function (envelope) {
          if (envelope && envelope.ok) {
            resolve(envelope.data);
            return;
          }
          var error = envelope && envelope.error ? envelope.error : { code: 'UNEXPECTED', message: 'Unexpected server response.' };
          if (error.code === 'SESSION_EXPIRED') handleSessionLost(error.message);
          reject(error);
        })
        .withFailureHandler(function (error) {
          reject({ code: 'NETWORK', message: (error && error.message) || 'Could not reach the dashboard service.' });
        });
      var fn = runner[method];
      if (typeof fn !== 'function') {
        reject({ code: 'NO_METHOD', message: 'The dashboard endpoint ' + method + ' is missing.' });
        return;
      }
      fn.apply(runner, args);
    });
  }

  /* ------------------------------------------------------------- Theme --- */

  /** Applies Site Office, Hard Hat or Dossier and remembers the choice here. */
  function applyTheme(name) {
    var theme = THEMES.indexOf(name) === -1 ? 'site-office' : name;
    memoryTheme = theme;
    document.documentElement.setAttribute('data-theme', theme);

    var selects = document.querySelectorAll('[data-theme-select]');
    for (var i = 0; i < selects.length; i += 1) selects[i].value = theme;

    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch (error) {
      /* Storage blocked: the choice still lasts for this page view. */
    }
  }

  function savedTheme() {
    if (memoryTheme) return memoryTheme;
    try {
      var stored = String(window.localStorage.getItem(THEME_KEY) || '');
      if (THEMES.indexOf(stored) !== -1) return stored;
    } catch (error) {
      /* Storage blocked: the default theme stays. */
    }
    return 'site-office';
  }

  function bindTheme() {
    var selects = document.querySelectorAll('[data-theme-select]');
    for (var i = 0; i < selects.length; i += 1) {
      selects[i].addEventListener('change', function (event) {
        applyTheme(event.target.value);
      });
    }
    applyTheme(savedTheme());
  }

  /* ------------------------------------------------------------- Login --- */

  function bindLogin() {
    document.getElementById('login-form').addEventListener('submit', handleLogin);
    document.getElementById('pin-input').addEventListener('input', function (event) {
      event.target.value = digitsOnly(event.target.value).slice(0, 6);
    });
  }

  function handleLogin(event) {
    event.preventDefault();
    var input = document.getElementById('pin-input');
    var pin = digitsOnly(input.value).slice(0, 6);
    var button = document.getElementById('login-submit');
    input.value = pin;
    hideLoginError();
    if (pin.length !== 6) {
      showLoginError('Enter the 6-digit HR PIN.');
      input.focus();
      return;
    }

    setBusy(button, true, 'Checking…');
    callServer('apiLogin', pin, clientId())
      .then(function (data) {
        state.token = data.token || '';
        input.value = '';
        enterDashboard();
        return loadCandidates();
      })
      .catch(function (error) {
        showLoginError(error.message || 'Sign-in failed.');
        input.select();
      })
      .then(function () {
        setBusy(button, false);
      });
  }

  function enterDashboard() {
    document.getElementById('login-view').hidden = true;
    document.getElementById('dashboard-view').hidden = false;
    hideLoginError();
    clearToast();
    window.scrollTo(0, 0);
  }

  function showLoginError(message) {
    var node = document.getElementById('login-error');
    node.textContent = String(message || '');
    node.hidden = false;
  }

  function hideLoginError() {
    var node = document.getElementById('login-error');
    node.textContent = '';
    node.hidden = true;
  }

  function handleSessionLost(message) {
    state.token = '';
    state.candidates = [];
    state.visible = [];
    closeConfirm();
    closeModal();
    clearToast();
    document.getElementById('dashboard-view').hidden = true;
    document.getElementById('login-view').hidden = false;
    showLoginError(message || 'Your session expired. Sign in again.');
    document.getElementById('pin-input').value = '';
    document.getElementById('pin-input').focus();
  }

  /* ----------------------------------------------------------- Dashboard -- */

  function bindDashboard() {
    document.getElementById('refresh-btn').addEventListener('click', function () {
      if (!state.token) return;
      loadCandidates().then(function (ok) {
        if (ok) toast('Dashboard refreshed.', 'success');
      });
    });
    document.getElementById('logout-btn').addEventListener('click', askLogout);
    document.getElementById('add-field-btn').addEventListener('click', openFieldModal);

    document.getElementById('filter-search').addEventListener('input', render);
    ['filter-position', 'filter-location', 'filter-status', 'filter-sort'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', render);
    });
    document.getElementById('clear-filters').addEventListener('click', resetFilters);

    document.getElementById('stats').addEventListener('click', function (event) {
      var card = event.target.closest ? event.target.closest('[data-status]') : null;
      if (!card) return;
      var select = document.getElementById('filter-status');
      var wanted = card.getAttribute('data-status');
      select.value = wanted;
      if (select.value !== wanted) select.value = '';
      render();
    });

    document.getElementById('candidate-rows').addEventListener('click', function (event) {
      var trigger = event.target.closest ? event.target.closest('[data-open]') : null;
      if (!trigger) return;
      openCandidate(trigger.getAttribute('data-open'));
    });
  }

  function resetFilters() {
    document.getElementById('filter-search').value = '';
    ['filter-position', 'filter-location', 'filter-status'].forEach(function (id) {
      document.getElementById(id).value = '';
    });
    document.getElementById('filter-sort').value = 'newest';
    render();
  }

  function loadCandidates() {
    var button = document.getElementById('refresh-btn');
    setBusy(button, true, 'Loading…');
    return callServer('apiListCandidates', state.token)
      .then(function (data) {
        state.candidates = Array.isArray(data.candidates) ? data.candidates : [];
        state.meta = data.meta || state.meta;
        applyMeta();
        render();
        setBusy(button, false);
        return true;
      })
      .catch(function (error) {
        setBusy(button, false);
        toast(error.message || 'Could not load candidates.', 'error');
        return false;
      });
  }

  /** Fills the filter selects and the footer from the server's metadata. */
  function applyMeta() {
    var meta = state.meta || {};
    fillSelect('filter-position', meta.positions || [], 'All positions');
    fillSelect('filter-location', meta.locations || [], 'All locations');
    fillSelect('filter-status', meta.statuses || [], 'All statuses');

    var hr = document.getElementById('footer-hr');
    if (hr && meta.hrWhatsAppNumber) hr.textContent = meta.hrWhatsAppNumber;
  }

  function fillSelect(id, values, allLabel) {
    var select = document.getElementById(id);
    var signature = values.join('|');
    if (select.getAttribute('data-filled') === signature) return;

    var current = select.value;
    select.innerHTML = '';
    var all = document.createElement('option');
    all.value = '';
    all.textContent = allLabel;
    select.appendChild(all);
    values.forEach(function (value) {
      var option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      select.appendChild(option);
    });
    select.setAttribute('data-filled', signature);
    select.value = values.indexOf(current) !== -1 ? current : '';
  }

  function readFilters() {
    return {
      search: document.getElementById('filter-search').value.trim().toLowerCase(),
      position: document.getElementById('filter-position').value,
      location: document.getElementById('filter-location').value,
      status: document.getElementById('filter-status').value,
      sort: document.getElementById('filter-sort').value
    };
  }

  function selectVisible() {
    var filters = readFilters();
    var list = state.candidates.filter(function (candidate) {
      if (filters.position && candidate.position !== filters.position) return false;
      if (filters.location && candidate.location !== filters.location) return false;
      if (filters.status && candidate.status !== filters.status) return false;
      if (filters.search) {
        var haystack = [candidate.fullName, candidate.mobile, candidate.id, candidate.position, candidate.email]
          .join(' ')
          .toLowerCase();
        if (haystack.indexOf(filters.search) === -1) return false;
      }
      return true;
    });
    list.sort(comparator(filters.sort));
    return list;
  }

  function comparator(sort) {
    var order = (state.meta && state.meta.statuses) || [];
    return function (a, b) {
      if (sort === 'name') return String(a.fullName).localeCompare(String(b.fullName));
      if (sort === 'oldest') return String(a.appliedAt).localeCompare(String(b.appliedAt));
      if (sort === 'status') {
        var delta = order.indexOf(a.status) - order.indexOf(b.status);
        return delta !== 0 ? delta : String(a.fullName).localeCompare(String(b.fullName));
      }
      return String(b.appliedAt).localeCompare(String(a.appliedAt));
    };
  }

  function render() {
    state.visible = selectVisible();
    renderStats();
    renderRows();
    renderCount();
  }

  function renderStats() {
    var container = document.getElementById('stats');
    var statuses = (state.meta && state.meta.statuses) || [];
    var counts = countByStatus(state.candidates);
    var activeStatus = document.getElementById('filter-status').value;

    container.innerHTML = '';
    container.appendChild(statCard('Total applications', state.candidates.length, '', !activeStatus));
    statuses.forEach(function (status) {
      container.appendChild(statCard(status, counts[status] || 0, status, activeStatus === status));
    });
  }

  function countByStatus(candidates) {
    var counts = {};
    ((state.meta && state.meta.statuses) || []).forEach(function (status) { counts[status] = 0; });
    candidates.forEach(function (candidate) {
      counts[candidate.status] = (counts[candidate.status] || 0) + 1;
    });
    return counts;
  }

  function statCard(label, value, status, isActive) {
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'stat' + (status === '' ? ' stat--total' : '') + (isActive ? ' is-active' : '');
    card.setAttribute('data-status', status);

    var number = document.createElement('div');
    number.className = 'stat__value';
    number.textContent = String(value);
    card.appendChild(number);

    var text = document.createElement('div');
    text.className = 'stat__label';
    text.textContent = label;
    card.appendChild(text);
    return card;
  }

  function renderRows() {
    var tbody = document.getElementById('candidate-rows');
    tbody.innerHTML = '';
    state.visible.forEach(function (candidate) {
      tbody.appendChild(buildRow(candidate));
    });
    document.getElementById('empty-state').hidden = state.visible.length > 0;
  }

  function buildRow(candidate) {
    var row = document.createElement('tr');

    var applicant = document.createElement('td');
    var applicantBox = document.createElement('div');
    applicantBox.className = 'applicant';
    var name = document.createElement('span');
    name.className = 'applicant__name';
    name.textContent = candidate.fullName || 'Unnamed applicant';
    var id = document.createElement('span');
    id.className = 'applicant__id';
    id.textContent = candidate.id;
    applicantBox.appendChild(name);
    applicantBox.appendChild(id);
    applicant.appendChild(applicantBox);
    row.appendChild(applicant);

    var role = document.createElement('td');
    var roleBox = document.createElement('div');
    roleBox.className = 'role';
    var roleName = document.createElement('span');
    roleName.className = 'role__name';
    roleName.textContent = candidate.position || '—';
    var place = document.createElement('span');
    place.className = 'role__place';
    place.textContent = candidate.location || '—';
    roleBox.appendChild(roleName);
    roleBox.appendChild(place);
    role.appendChild(roleBox);
    row.appendChild(role);

    var experience = document.createElement('td');
    experience.className = 'col-exp';
    experience.textContent = experienceLabel(candidate.experienceYears);
    row.appendChild(experience);

    var applied = document.createElement('td');
    applied.className = 'nowrap';
    applied.textContent = formatDate(candidate.appliedAt, false);
    row.appendChild(applied);

    var status = document.createElement('td');
    var badge = document.createElement('span');
    badge.className = 'badge badge--' + slug(candidate.status);
    badge.textContent = candidate.status || 'New';
    status.appendChild(badge);
    row.appendChild(status);

    var actions = document.createElement('td');
    actions.className = 'col-actions';
    var box = document.createElement('div');
    box.className = 'rowactions';

    var open = document.createElement('button');
    open.type = 'button';
    open.className = 'btn btn--ghost btn--small';
    open.textContent = 'Open';
    open.setAttribute('data-open', candidate.id);
    box.appendChild(open);

    if (candidate.whatsappUrl) {
      var link = document.createElement('a');
      link.className = 'wa-mini';
      link.href = candidate.whatsappUrl;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'WhatsApp';
      box.appendChild(link);
    } else {
      var off = document.createElement('span');
      off.className = 'wa-mini wa-mini--off';
      off.textContent = 'No WhatsApp';
      off.title = 'The mobile number cannot receive WhatsApp';
      box.appendChild(off);
    }

    actions.appendChild(box);
    row.appendChild(actions);
    return row;
  }

  function renderCount() {
    var total = state.candidates.length;
    var shown = state.visible.length;
    var node = document.getElementById('result-count');
    if (shown === total) {
      node.textContent = total + (total === 1 ? ' application' : ' applications');
    } else {
      node.textContent = 'Showing ' + shown + ' of ' + total + ' applications';
    }
  }

  function experienceLabel(value) {
    var text = String(value === null || value === undefined ? '' : value).trim();
    if (!text) return '—';
    var numeric = Number(text);
    if (text === '0' || numeric === 0) return 'Fresher';
    if (!isNaN(numeric)) return numeric + ' yr' + (numeric === 1 ? '' : 's');
    return text;
  }

  function formatDate(iso, withTime) {
    var date = new Date(iso);
    if (isNaN(date.getTime())) return '—';
    var options = withTime
      ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { day: '2-digit', month: 'short', year: 'numeric' };
    try {
      return date.toLocaleString('en-IN', options);
    } catch (error) {
      return date.toISOString().slice(0, 10);
    }
  }

  function formatMobile(mobile) {
    var digits = String(mobile === null || mobile === undefined ? '' : mobile);
    if (digits.length !== 10) return digits || '—';
    return digits.slice(0, 5) + ' ' + digits.slice(5);
  }

  function slug(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  }

  function digitsOnly(value) {
    return String(value === null || value === undefined ? '' : value).replace(/\D/g, '');
  }

  /* --------------------------------------------------------------- Modal --- */

  function findCandidate(id) {
    return state.candidates.filter(function (candidate) { return candidate.id === id; })[0] || null;
  }

  function bindOverlays() {
    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-save').addEventListener('click', saveCandidateChanges);
    document.getElementById('modal').addEventListener('click', function (event) {
      if (event.target === event.currentTarget) closeModal();
    });

    document.getElementById('confirm-ok').addEventListener('click', acceptConfirm);
    document.getElementById('confirm-cancel').addEventListener('click', closeConfirm);
    document.getElementById('confirm').addEventListener('click', function (event) {
      if (event.target === event.currentTarget) closeConfirm();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (!document.getElementById('confirm').hidden) {
        closeConfirm();
        return;
      }
      if (!document.getElementById('field-modal').hidden) {
        closeFieldModal();
        return;
      }
      if (!document.getElementById('modal').hidden) closeModal();
    });
  }

  function openCandidate(id) {
    var candidate = findCandidate(id);
    if (!candidate) {
      toast('That candidate is no longer in the list. Refresh and try again.', 'error');
      return;
    }
    state.editingId = id;

    document.getElementById('modal-title').textContent = candidate.fullName || 'Candidate';
    document.getElementById('modal-sub').textContent =
      candidate.id + ' · ' + (candidate.position || 'Position not recorded') +
      ' · ' + (candidate.location || 'Location not recorded');

    var body = document.getElementById('modal-body');
    body.innerHTML = '';
    body.appendChild(buildDetails(candidate));
    body.appendChild(buildEditor(candidate));

    var whatsapp = document.getElementById('modal-whatsapp');
    if (candidate.whatsappUrl) {
      whatsapp.href = candidate.whatsappUrl;
      whatsapp.hidden = false;
      whatsapp.classList.remove('is-disabled');
    } else {
      whatsapp.href = '#';
      whatsapp.hidden = true;
      whatsapp.classList.add('is-disabled');
    }

    document.getElementById('modal').hidden = false;
    syncBodyLock();
    var status = document.getElementById('modal-status');
    if (status) status.focus();
  }

  function closeModal() {
    var modal = document.getElementById('modal');
    if (modal.hidden) return;
    modal.hidden = true;
    state.editingId = '';
    syncBodyLock();
  }

  function syncBodyLock() {
    var locked = !document.getElementById('modal').hidden ||
      !document.getElementById('confirm').hidden ||
      !document.getElementById('field-modal').hidden;
    document.body.classList.toggle('is-locked', locked);
  }

  function buildDetails(candidate) {
    var grid = document.createElement('div');
    grid.className = 'details';
    var rows = [
      ['Mobile', formatMobile(candidate.mobile) + (candidate.mobileValid ? '' : ' — cannot receive WhatsApp')],
      ['Email', candidate.email || '—'],
      ['Experience', experienceLabel(candidate.experienceYears)],
      ['Qualification', candidate.qualification || '—'],
      ['Current / last employer', candidate.currentEmployer || '—'],
      ['Expected salary', candidate.expectedSalary ? '₹' + candidate.expectedSalary + ' / month' : '—'],
      ['Notice period', candidate.noticePeriod || '—'],
      ['Source', candidate.referenceSource || '—'],
      ['Applied', formatDate(candidate.appliedAt, true)],
      ['Last updated', candidate.updatedAt
        ? formatDate(candidate.updatedAt, true) + (candidate.updatedBy ? ' · ' + candidate.updatedBy : '')
        : '—']
    ];

    ((state.meta && state.meta.fields) || []).filter(function (field) {
      return field.custom;
    }).forEach(function (field) {
      var value = candidate[field.key];
      rows.push([field.label, value === undefined || value === null || value === '' ? '—' : String(value)]);
    });

    rows.forEach(function (entry) {
      var item = document.createElement('div');
      var label = document.createElement('div');
      label.className = 'detail__label';
      label.textContent = entry[0];
      var value = document.createElement('div');
      value.className = 'detail__value';
      value.textContent = entry[1];
      item.appendChild(label);
      item.appendChild(value);
      grid.appendChild(item);
    });

    if (candidate.keySkills) {
      var wide = document.createElement('div');
      wide.className = 'detail--wide';
      var skillLabel = document.createElement('div');
      skillLabel.className = 'detail__label';
      skillLabel.textContent = 'Key skills';
      var skillValue = document.createElement('div');
      skillValue.className = 'detail__value detail__value--block';
      skillValue.textContent = candidate.keySkills;
      wide.appendChild(skillLabel);
      wide.appendChild(skillValue);
      grid.appendChild(wide);
    }
    return grid;
  }

  function buildEditor(candidate) {
    var wrap = document.createElement('div');
    var maxLength = (state.meta && state.meta.remarksMaxLength) || 2000;
    var statuses = (state.meta && state.meta.statuses) || [candidate.status];

    var statusField = document.createElement('label');
    statusField.className = 'field';
    statusField.setAttribute('for', 'modal-status');
    var statusLabel = document.createElement('span');
    statusLabel.className = 'field__label';
    statusLabel.textContent = 'Status';
    var statusSelect = document.createElement('select');
    statusSelect.id = 'modal-status';
    statusSelect.className = 'field__input';
    statuses.forEach(function (status) {
      var option = document.createElement('option');
      option.value = status;
      option.textContent = status;
      statusSelect.appendChild(option);
    });
    statusSelect.value = candidate.status;
    statusField.appendChild(statusLabel);
    statusField.appendChild(statusSelect);
    wrap.appendChild(statusField);

    var remarksField = document.createElement('label');
    remarksField.className = 'field';
    remarksField.setAttribute('for', 'modal-remarks');
    var remarksLabel = document.createElement('span');
    remarksLabel.className = 'field__label';
    remarksLabel.textContent = 'HR remarks';
    remarksField.appendChild(remarksLabel);

    var box = document.createElement('div');
    box.className = 'remarks';
    var remarks = document.createElement('textarea');
    remarks.id = 'modal-remarks';
    remarks.className = 'field__input';
    remarks.maxLength = maxLength;
    remarks.placeholder = 'Interview slot, documents pending, site preference …';
    remarks.value = candidate.remarks || '';
    box.appendChild(remarks);
    remarksField.appendChild(box);

    var counter = document.createElement('p');
    counter.id = 'modal-remark-count';
    counter.className = 'remarks__count';
    counter.textContent = remarks.value.length + ' / ' + maxLength;
    remarksField.appendChild(counter);
    wrap.appendChild(remarksField);

    remarks.addEventListener('input', function () {
      counter.textContent = remarks.value.length + ' / ' + maxLength;
      counter.className = 'remarks__count' + (remarks.value.length >= maxLength ? ' is-full' : '');
    });

    return wrap;
  }

  function saveCandidateChanges() {
    var candidate = findCandidate(state.editingId);
    if (!candidate) return;

    var statusSelect = document.getElementById('modal-status');
    var remarksInput = document.getElementById('modal-remarks');
    var maxLength = (state.meta && state.meta.remarksMaxLength) || 2000;
    var nextStatus = statusSelect ? statusSelect.value : candidate.status;
    var nextRemarks = remarksInput ? remarksInput.value : (candidate.remarks || '');

    if (nextRemarks.length > maxLength) {
      toast('Remarks are capped at ' + maxLength + ' characters.', 'error');
      return;
    }

    var statusChanged = nextStatus !== candidate.status;
    var remarksChanged = nextRemarks.trim() !== String(candidate.remarks || '').trim();
    if (!statusChanged && !remarksChanged) {
      toast('Nothing has changed yet.', 'info');
      return;
    }

    var summary = [];
    if (statusChanged) summary.push('status to "' + nextStatus + '"');
    if (remarksChanged) summary.push('new HR remarks');

    openConfirm({
      title: 'Save ' + candidate.id + '?',
      body: 'Updating ' + summary.join(' and ') + ' for ' + (candidate.fullName || 'this candidate') +
        '. The Sheet is the only copy of this record.',
      confirmLabel: 'Yes, save',
      onConfirm: function () {
        commitChanges(candidate, statusChanged ? nextStatus : '', remarksChanged ? nextRemarks : null);
      }
    });
  }

  function commitChanges(candidate, nextStatus, nextRemarks) {
    var button = document.getElementById('modal-save');
    setBusy(button, true, 'Saving…');

    var chain = Promise.resolve(null);
    if (nextStatus) {
      chain = chain.then(function () {
        return callServer('apiUpdateStatus', state.token, candidate.id, nextStatus);
      });
    }
    if (nextRemarks !== null) {
      chain = chain.then(function () {
        return callServer('apiUpdateRemarks', state.token, candidate.id, nextRemarks);
      });
    }

    chain
      .then(function () {
        closeModal();
        toast('Saved ' + candidate.id + '.', 'success');
        return loadCandidates();
      })
      .catch(function (error) {
        setBusy(button, false);
        toast(error.message || 'The change could not be saved.', 'error');
      });
  }

  /* ----------------------------------------------------------- New field --- */

  function bindFieldModal() {
    document.getElementById('field-close').addEventListener('click', closeFieldModal);
    document.getElementById('field-cancel').addEventListener('click', closeFieldModal);
    document.getElementById('field-save').addEventListener('click', saveNewField);
    document.getElementById('field-type').addEventListener('change', syncFieldChoices);
    document.getElementById('field-modal').addEventListener('click', function (event) {
      if (event.target === event.currentTarget) closeFieldModal();
    });
  }

  function syncFieldChoices() {
    var isList = document.getElementById('field-type').value === 'list';
    document.getElementById('field-choices-wrap').hidden = !isList;
  }

  function openFieldModal() {
    document.getElementById('field-label').value = '';
    document.getElementById('field-type').value = 'text';
    document.getElementById('field-required').checked = false;
    document.getElementById('field-choices').value = '';
    hideFieldError();
    syncFieldChoices();
    document.getElementById('field-modal').hidden = false;
    syncBodyLock();
    document.getElementById('field-label').focus();
  }

  function closeFieldModal() {
    var modal = document.getElementById('field-modal');
    if (modal.hidden) return;
    modal.hidden = true;
    setBusy(document.getElementById('field-save'), false);
    syncBodyLock();
  }

  function hideFieldError() {
    var node = document.getElementById('field-error');
    node.textContent = '';
    node.hidden = true;
  }

  function showFieldError(message) {
    var node = document.getElementById('field-error');
    node.textContent = String(message || '');
    node.hidden = false;
  }

  function readFieldSpec() {
    var label = document.getElementById('field-label').value.trim();
    if (!label) throw new Error('Give the question a label.');
    if (label.length > 80) throw new Error('The label is capped at 80 characters.');

    var type = document.getElementById('field-type').value;
    var required = document.getElementById('field-required').checked;
    var choices = [];

    if (type === 'list') {
      var seen = {};
      choices = document.getElementById('field-choices').value
        .split('\n')
        .map(function (line) { return line.trim(); })
        .filter(function (line) {
          if (!line) return false;
          var fingerprint = line.toLowerCase();
          if (seen[fingerprint]) return false;
          seen[fingerprint] = true;
          return true;
        });
      if (!choices.length) throw new Error('A choice list needs at least one choice, one per line.');
    }

    return { label: label, type: type, required: required, choices: choices };
  }

  function saveNewField() {
    var spec;
    try {
      spec = readFieldSpec();
    } catch (error) {
      showFieldError(error.message);
      return;
    }
    hideFieldError();

    openConfirm({
      title: 'Add "' + spec.label + '"?',
      body: 'This appends a question to the Google Form and a column to the Sheet. Existing candidates show a blank value until someone fills it in.',
      confirmLabel: 'Add field',
      onConfirm: function () { commitNewField(spec); }
    });
  }

  function commitNewField(spec) {
    var button = document.getElementById('field-save');
    setBusy(button, true, 'Adding…');
    callServer('apiAddField', state.token, spec)
      .then(function (data) {
        if (data.meta) state.meta = data.meta;
        applyMeta();
        closeFieldModal();
        toast(data.formUpdated
          ? 'Field "' + data.field.label + '" added to the form, the Sheet and the dashboard.'
          : 'Field "' + data.field.label + '" added to the Sheet and the dashboard. Install the form to publish it as a question.', 'success');
        return loadCandidates();
      })
      .catch(function (error) {
        setBusy(button, false);
        showFieldError(error.message || 'The field could not be added.');
      });
  }

  /* ------------------------------------------------------------- Confirm --- */

  function openConfirm(options) {
    state.confirmAction = options && typeof options.onConfirm === 'function' ? options.onConfirm : null;
    document.getElementById('confirm-title').textContent = options.title || 'Confirm';
    document.getElementById('confirm-body').textContent = options.body || '';
    document.getElementById('confirm-ok').textContent = options.confirmLabel || 'Confirm';
    document.getElementById('confirm').hidden = false;
    syncBodyLock();
    document.getElementById('confirm-cancel').focus();
  }

  function closeConfirm() {
    var confirm = document.getElementById('confirm');
    if (confirm.hidden) return;
    confirm.hidden = true;
    state.confirmAction = null;
    syncBodyLock();
    if (state.editingId) {
      var save = document.getElementById('modal-save');
      if (save) setBusy(save, false);
    }
  }

  function acceptConfirm() {
    var action = state.confirmAction;
    closeConfirm();
    if (action) action();
  }

  /* -------------------------------------------------------------- Logout --- */

  function askLogout() {
    openConfirm({
      title: 'Sign out?',
      body: 'The session token is discarded and the PIN screen returns. Unsaved edits are lost.',
      confirmLabel: 'Sign out',
      onConfirm: function () {
        var token = state.token;
        state.token = '';
        state.candidates = [];
        state.visible = [];
        clearToast();
        document.getElementById('dashboard-view').hidden = true;
        document.getElementById('login-view').hidden = false;
        document.getElementById('pin-input').value = '';
        document.getElementById('pin-input').focus();
        if (token) {
          callServer('apiLogout', token).catch(function () {
            /* The session also expires on its own after six idle hours. */
          });
        }
      }
    });
  }

  /* --------------------------------------------------------------- Toast --- */

  function toast(message, kind) {
    var node = document.getElementById('toast');
    node.textContent = String(message || '');
    node.className = 'toast' + (kind ? ' toast--' + kind : '');
    node.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      node.hidden = true;
    }, TOAST_MS);
  }

  function clearToast() {
    window.clearTimeout(toastTimer);
    var node = document.getElementById('toast');
    if (!node) return;
    node.hidden = true;
    node.textContent = '';
  }

  function setBusy(button, busy, label) {
    if (!button) return;
    if (busy) {
      if (!button.hasAttribute('data-idle-label')) {
        button.setAttribute('data-idle-label', button.textContent);
      }
      button.disabled = true;
      if (label) button.textContent = label;
      return;
    }
    button.disabled = false;
    var idle = button.getAttribute('data-idle-label');
    if (idle) button.textContent = idle;
  }
})();
