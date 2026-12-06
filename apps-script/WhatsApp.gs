/**
 * WhatsApp click-to-chat links.
 *
 * HR talks to candidates from the company number, so every link is built here,
 * on the server, from the candidate's normalised mobile number and the HR number
 * in CONFIG. The dashboard only ever renders the finished URL.
 */

var WHATSAPP_LINK_BASE = 'https://wa.me/';
var WHATSAPP_COUNTRY_CODE = '91';

/** Status-aware opening line, matched on the six configured statuses. */
function whatsappStageLine_(status) {
  switch (status) {
    case 'New':
      return 'We have received your application and will review it shortly.';
    case 'Shortlisted':
      return 'You are shortlisted. Our HR team will call you to fix an interview slot.';
    case 'Interview Scheduled':
      return 'Your interview is being scheduled. Please keep this number reachable.';
    case 'Selected':
      return 'Congratulations — you are selected. We will share the joining details next.';
    case 'Rejected':
      return 'Thank you for applying. We are not moving ahead with this application.';
    case 'On Hold':
      return 'Your application is on hold for now. We will update you when this position reopens.';
    default:
      return 'We will update you on the next step shortly.';
  }
}

/** The message HR sends to a candidate about their own application. */
function buildCandidateWhatsAppMessage_(candidate) {
  var name = cleanText_(candidate && candidate.fullName, 120) || 'Candidate';
  var position = cleanText_(candidate && candidate.position, 120);
  var location = cleanText_(candidate && candidate.location, 120);
  var status = isValidStatus_(candidate && candidate.status) ? candidate.status : CONFIG.DEFAULT_STATUS;

  var lines = [
    'Namaste ' + name + ',',
    '',
    'This is HR at ' + CONFIG.COMPANY_NAME + ' (' + CONFIG.HR_WHATSAPP_DISPLAY + ').',
    'Application: ' + (position || 'open position') + (location ? ' — ' + location : '') + '.',
    'Status: ' + status + '.',
    whatsappStageLine_(status)
  ];
  return lines.join('\n');
}

/**
 * wa.me link for a candidate mobile. Returns '' when the number cannot
 * receive WhatsApp, so the dashboard hides the button instead of linking out.
 */
function buildWhatsAppLink_(mobile, message) {
  var digits = normaliseMobile_(mobile);
  if (!isValidMobile_(digits)) return '';
  var url = WHATSAPP_LINK_BASE + WHATSAPP_COUNTRY_CODE + digits;
  var text = cleanText_(message, 1000);
  if (!text) return url;
  return url + '?text=' + encodeURIComponent(text);
}

/** Full link for a candidate row: candidate number + prefilled HR message. */
function buildCandidateWhatsAppUrl_(candidate) {
  if (!candidate) return '';
  return buildWhatsAppLink_(candidate.mobile, buildCandidateWhatsAppMessage_(candidate));
}
