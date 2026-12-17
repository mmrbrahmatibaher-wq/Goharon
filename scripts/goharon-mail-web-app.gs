/**
 * Goharon mail web app. Paste into a Google Apps Script project owned by
 * goharon.team@gmail.com. Do not deploy it from this repository.
 *
 * Script properties (Project settings, not this file):
 *   APPS_SCRIPT_SECRET   same value as the website server env, 24+ characters
 *
 * Deploy later, by hand: Execute as Me, Who has access: Anyone.
 * Apps Script does not receive Authorization headers, so the secret travels
 * in the POST body from the website server only. GET is refused.
 * The sender is always the account that owns this script. The request cannot
 * choose From, Cc, or Bcc, and cannot name an event the house queue does not use.
 */
var KINDS = { signin: 1, win: 1, forfeit: 1, verify: 1, welcome: 1, approved: 1, payment: 1 };
var MAX_PER_MINUTE = 20;
var MAX_PER_DAY = 80;
var SENT_LIMIT = 180;

function doGet() {
  return respond_({ ok: false, retry: false, error: "method" });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var held = false;
  try {
    held = lock.tryLock(10000);
    if (!held) return respond_({ ok: false, retry: true, error: "unavailable" });
    var body = parse_(e);
    if (!body) return respond_({ ok: false, retry: false, error: "rejected" });
    var expected = PropertiesService.getScriptProperties().getProperty("APPS_SCRIPT_SECRET");
    if (!secretMatch_(body.secret, expected)) return respond_({ ok: false, retry: true, error: "unavailable" });
    if (alreadySent_(body.id)) return respond_({ ok: true, duplicate: true, providerId: "apps-script:duplicate" });
    if (!withinRate_()) return respond_({ ok: false, retry: true, error: "rate" });
    MailApp.sendEmail({
      to: body.to,
      subject: body.subject,
      body: body.text,
      htmlBody: body.html,
      name: "Goharon",
    });
    remember_(body.id);
    return respond_({ ok: true, providerId: "apps-script" });
  } catch (err) {
    return respond_({ ok: false, retry: true, error: "unavailable" });
  } finally {
    if (held) lock.releaseLock();
  }
}

function parse_(e) {
  if (!e || !e.postData || e.postData.type !== "application/json") return null;
  var raw;
  try {
    raw = JSON.parse(e.postData.contents);
  } catch (err) {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  var keys = Object.keys(raw).sort().join(",");
  if (keys !== "html,id,kind,secret,subject,text,to") return null;
  if (typeof raw.secret !== "string" || typeof raw.id !== "string") return null;
  if (!KINDS[raw.kind]) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw.id)) return null;
  if (typeof raw.to !== "string" || raw.to.length > 254) return null;
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/.test(raw.to)) return null;
  if (typeof raw.subject !== "string" || raw.subject.length < 1 || raw.subject.length > 180) return null;
  if (typeof raw.text !== "string" || raw.text.length < 1 || raw.text.length > 50000) return null;
  if (typeof raw.html !== "string" || raw.html.length < 1 || raw.html.length > 400000) return null;
  if (/[\r\n]/.test(raw.to) || /[\r\n]/.test(raw.subject)) return null;
  if (/<script|javascript:/i.test(raw.html)) return null;
  return raw;
}

function secretMatch_(given, expected) {
  if (!expected || expected.length < 24 || !given) return false;
  var a = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, given, Utilities.Charset.UTF_8);
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, expected, Utilities.Charset.UTF_8);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function alreadySent_(id) {
  var sent = sentIds_();
  for (var i = 0; i < sent.length; i++) if (sent[i] === id) return true;
  return false;
}

function remember_(id) {
  var sent = sentIds_();
  sent.push(id);
  if (sent.length > SENT_LIMIT) sent = sent.slice(sent.length - SENT_LIMIT);
  PropertiesService.getScriptProperties().setProperty("goharon-mail-sent", JSON.stringify(sent));
}

function sentIds_() {
  var raw = PropertiesService.getScriptProperties().getProperty("goharon-mail-sent");
  if (!raw) return [];
  try {
    var parsed = JSON.parse(raw);
    return parsed && parsed.length ? parsed : [];
  } catch (err) {
    return [];
  }
}

function withinRate_() {
  var now = new Date();
  var day = Utilities.formatDate(now, "Etc/UTC", "yyyyMMdd");
  var minute = Utilities.formatDate(now, "Etc/UTC", "yyyyMMddHHmm");
  var props = PropertiesService.getScriptProperties();
  var dayKey = "goharon-mail-day-" + day;
  var dayCount = Number(props.getProperty(dayKey) || "0") + 1;
  if (dayCount > MAX_PER_DAY) return false;
  var cache = CacheService.getScriptCache();
  var minuteCount = Number(cache.get("goharon-mail-min-" + minute) || "0") + 1;
  if (minuteCount > MAX_PER_MINUTE) return false;
  props.setProperty(dayKey, String(dayCount));
  cache.put("goharon-mail-min-" + minute, String(minuteCount), 120);
  return true;
}

function respond_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
