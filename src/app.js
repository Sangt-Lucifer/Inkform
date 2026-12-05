import {
  BASE_LANGUAGE,
  LANGUAGE_KEY,
  addLanguages,
  builtinLanguage,
  isBuiltinLanguage,
  applyTexts,
  hasLanguage,
  language,
  languageCodes,
  markup,
  setCurrency,
  setLanguage,
  t,
  th,
  translator,
} from "./i18n.js";
import {
  contentIn,
  dropField,
  emptyTranslation,
  fieldLimit,
  fieldOf,
  hasAllTexts,
  languageMark,
  languageName,
  PACK_CODE,
  PACKS_MAX,
  PACK_TEXT_MAX,
  baseKeys,
  readTranslationFile,
  translationFile,
  formReady,
  isFormKey,
  languageProgress,
  newPack,
  packTextProblem,
  pluralForms,
  usePrintableCheck,
  validatePack,
  languageRegion,
  flagEmoji,
  markField,
  markStale,
  offeredLanguages,
  setField,
  settleField,
  staleCount,
  startLanguage,
  translatedFields,
  validateLocale,
  validateTranslations,
  withDefaultTranslations,
  withPackTranslations,
  keepLegalReview,
  legalTexts,
} from "./languages.js";
import { createAdminAccess } from "./access.js";
import { INCOME_KEY, createIncomeFeature, incomeId } from "./income.js";
import { PROFILE_LOCALE, STUDIO_DEFAULTS, DEFAULT_SETTINGS, SETTINGS_VERSION, migrateSettings } from "./defaults.js";
import { PDF_FONT, createPdfDocument, unsupportedPdfChars } from "./pdf-fonts.js";
import { createIndexedDbFiles, createPendingStore } from "./pending.js";
import { birthDateValid, fileSlug, moneyCents, studioInitials } from "./consent.js";
import {
  ARCHIVE_DB,
  EXPORT_LOG_KEY,
  PDF_REMOVED_KEY,
  addRemovedIds,
  createExportFeature,
  formatSize,
  readExportLog,
  readRemovedIds,
} from "./export.js";
import { isSample, sampleRecords } from "./sample.js";
import { ICON_EDGE, ICON_KEY, LOGO_DB, LOGO_EDGE, LOGO_KEY, checkIcon, checkLogo, pngSize, shrinkLogo, squareIcon } from "./logo.js";
import {
  BACKUP_INTERVALS,
  BACKUP_INTERVAL_KEY,
  BACKUP_KIND,
  STUDIO_KIND,
  applyRemovals,
  createFullBackup,
  createStudioSettings,
  fromBase64,
  readBackupDays,
  readFullBackup,
  readStudioSettings,
} from "./backup.js";
import {
  LAST_BACKUP_KEY,
  PENDING_REMINDER_DAYS,
  RETENTION_KEY,
  daysBetween,
  dueForPdfDeletion,
  readRetention,
  validateRetention,
  writeRetention,
} from "./retention.js";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
// Capture before input so HTML exports never include customer values.
const APP_SOURCE_HTML = "<!DOCTYPE html>\n" + document.documentElement.outerHTML;
let studio = { ...STUDIO_DEFAULTS };
let adminAccess = null,
  incomeFeature = null,
  exportFeature = null,
  pendingStore = null,
  consentIncomeId = incomeId();
const MEDICAL = clone(DEFAULT_SETTINGS.medical);
const LEGAL = clone(DEFAULT_SETTINGS.legal);
const SETTINGS_KEY = "inkform.settings.v1";
const OWNER_GUIDE_BASE64 = "__OWNER_GUIDE__";
const OWNER_GUIDE_PAGES = Number("__OWNER_GUIDE_PAGES__");
// Neutral edition without a studio: setup assistant, sample data, no owner guide.
const BLANK_EDITION = "__BLANK_EDITION__" === "true";
const THEME_KEY = "inkform.theme.v1";
// Language packs kept on this device (see validatePack in languages.js), there before any text is
// shown. A damaged pack is skipped, never shown half.
const PACKS_KEY = "inkform.sprachpakete.v1";
function storedPacks() {
  const packs = {};
  try {
    const raw = JSON.parse(localStorage.getItem(PACKS_KEY) || "{}");
    for (const [code, pack] of Object.entries(raw && typeof raw === "object" ? raw : {}))
      try {
        packs[code] = validatePack(code, pack);
      } catch (_) {}
  } catch (_) {}
  return packs;
}
// A standalone HTML file carries the packs its settings use; they join the device's packs (a pack
// the device already has wins) before any text is shown and before the settings are checked.
function embeddedPacks() {
  const packs = {};
  try {
    const config = JSON.parse(document.getElementById("inkform-config")?.textContent || "null");
    for (const [code, pack] of Object.entries(config?.languages && typeof config.languages === "object" ? config.languages : {}))
      try {
        packs[code] = validatePack(code, pack);
      } catch (_) {}
  } catch (_) {}
  return packs;
}
let installedPacks = { ...embeddedPacks(), ...storedPacks() };
addLanguages(installedPacks);
usePrintableCheck((text) => !unsupportedPdfChars(text).length);
// store false: only for this page (the Safari tab of the install page stores nothing).
function installPacks(packs, store = true) {
  const next = { ...installedPacks, ...packs };
  if (store) localStorage.setItem(PACKS_KEY, JSON.stringify(next));
  installedPacks = next;
  addLanguages(installedPacks);
}
// A language chosen on the install page goes along in the address (?sprache=en): the home screen
// app added from there has its own storage and starts setup in it until one is saved.
// "auto" follows the device language each time the app starts.
const AUTO = "auto";
const validChoice = (code) => (code === AUTO || hasLanguage(code) ? code : null);
const START_LANGUAGE = (() => {
  try {
    return validChoice(new URL(location.href).searchParams.get("sprache"));
  } catch (_) {
    return null;
  }
})();
const deviceTags = () => (navigator.languages?.length ? [...navigator.languages] : [navigator.language]).filter(Boolean).map(String);
// The device's first language as the app has it ("pt" for "pt-BR"), or null.
function inApp(tag) {
  if (hasLanguage(tag)) return tag;
  const base = String(tag).split("-")[0];
  return hasLanguage(base) ? base : null;
}
const firstDeviceMissing = () => !!deviceTags()[0] && !inApp(deviceTags()[0]);
// The first of the device's preferred languages the app has.
function deviceLanguage() {
  for (const tag of deviceTags()) if (inApp(tag)) return inApp(tag);
  return null;
}
// Without a match "auto" falls back to English (or the base language if that is missing).
const resolveLanguage = (code) => (code === AUTO ? (deviceLanguage() ?? (hasLanguage("en") ? "en" : null)) : code);
let chosenLanguage = null;
function storedLanguage() {
  try {
    return validChoice(localStorage.getItem(LANGUAGE_KEY));
  } catch (_) {
    return null;
  }
}
setLanguage(resolveLanguage(storedLanguage() ?? START_LANGUAGE));
function applyLanguage() {
  document.documentElement.lang = language().code;
  document.documentElement.dir = language().dir;
  applyTexts(document);
}
applyLanguage();
// The customer side shows the studio language or the one the customer chose for this consent;
// the admin area shows the language chosen on this device (kept out of every backup).
let customerLanguage = null,
  shown = null;
// The admin language as chosen (a code, "auto" or null) and as shown (always a code).
const operatorChoice = () => storedLanguage() ?? chosenLanguage ?? START_LANGUAGE;
function operatorLanguage() {
  return resolveLanguage(operatorChoice()) ?? settings.locale.studio;
}
// Flag buttons for the admin language, offered while setting up: on the install page, in the
// first PIN dialog and in the assistant. The install page (a Safari tab) stores nothing and
// passes the choice on in the address; everywhere else it is saved on this device.
// With "auto" and a device language the app lacks, a note says so next to the buttons (or as a
// message where there is no room for one): loading its pack, none there yet, or no connection.
let autoNote = "";
function fillOperatorLanguage(group, visible) {
  const codes = languageCodes(),
    auto = operatorChoice() === AUTO;
  group.hidden = !visible || codes.length < 2;
  group.innerHTML = group.hidden
    ? ""
    : languageButtons(codes, auto ? null : language().code, "operator-language") +
      `<button type="button" class="language-button language-auto" data-operator-language="${AUTO}" aria-pressed="${auto}" aria-label="${th("languages.autoLabel")}" title="${th("languages.autoLabel")}"><svg class="icon" aria-hidden="true"><use href="#i-globe" /></svg><span>${th("languages.auto")}</span></button>`;
  const note = document.getElementById(`${group.id}-note`);
  if (note) {
    note.textContent = auto ? autoNote : "";
    note.hidden = group.hidden || !auto || !autoNote;
  }
}
function deviceLanguageNote(key) {
  const tag = deviceTags()[0] || "";
  const name = (code) => {
    try {
      return new Intl.DisplayNames([language().locale], { type: "language" }).of(code) || code;
    } catch (_) {
      return code;
    }
  };
  return t(key, { sprache: name(tag), ersatz: name(language().code) });
}
// The pack of the device's first language from the app's own site (sprachen/), if there is one.
// Returns "installed", "none" (not translated yet) or "failed" (offline, or a broken file).
let packRequest = null;
function loadDevicePack() {
  return (packRequest ??= (async () => {
    try {
      const get = async (file) => {
        const response = await fetch(`sprachen/${file}`, { cache: "no-cache" });
        if (!response.ok) throw Error(String(response.status));
        return response.json();
      };
      const listed = (await get("index.json"))?.packs;
      const tag = deviceTags()[0],
        code = [tag, tag.split("-")[0]].find((c) => PACK_CODE.test(c) && listed && Object.hasOwn(listed, c));
      if (!code) return "none";
      installPacks({ [code]: validatePack(code, await get(`${code}.json`)) }, $("install-screen").hidden);
      if ($("install-screen").hidden && !settingsBroken) {
        const next = withPackTranslations(settings, installedPacks);
        if (next !== settings) {
          settings = next;
          try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
          } catch (_) {}
        }
        if (adminDraft) adminDraft = withPackTranslations(adminDraft, installedPacks);
      }
      return "installed";
    } catch (_) {
      return "failed";
    } finally {
      packRequest = null;
    }
  })());
}
// Shows the language now chosen everywhere it appears.
function showOperatorLanguage(code) {
  if (needsSetup() && customerLanguage !== formStartLanguage()) {
    customerLanguage = formStartLanguage();
    renderShown();
  }
  useLanguage(code);
  if (!$("install-screen").hidden) renderInstallScreen();
  if (!$("completion-screen").hidden) completionTexts();
  if ($("admin-pin-dialog")?.open) adminAccess.showTexts();
  if (adminOpen) {
    if (adminPage === "setup" && setupWay === "new") setupStudioLanguage(code);
    renderAdminSection();
  }
}
function chooseOperatorLanguage(choice) {
  if (!validChoice(choice)) return;
  chosenLanguage = choice;
  if (!$("install-screen").hidden) {
    const url = new URL(location.href);
    url.searchParams.set("sprache", choice);
    history.replaceState(history.state, "", url);
  } else
    try {
      localStorage.setItem(LANGUAGE_KEY, choice);
    } catch (_) {}
  const fetching = choice === AUTO && firstDeviceMissing();
  autoNote = fetching ? deviceLanguageNote("languages.packLoading") : "";
  showOperatorLanguage(resolveLanguage(choice));
  if (fetching) followDeviceLanguage(true);
}
// "Automatisch" with a device language the app lacks: fetch its pack and switch to it once there.
async function followDeviceLanguage(asked = false) {
  const result = await loadDevicePack();
  if (operatorChoice() !== AUTO) return;
  autoNote = result === "installed" ? "" : deviceLanguageNote(result === "none" ? "languages.autoMissing" : "languages.packFailed");
  // Without being asked (at start) only what the owner sees switches; the customer form never.
  const ownerView = adminOpen || $("admin-pin-dialog")?.open || !$("completion-screen").hidden || !$("install-screen").hidden;
  if (asked || (result === "installed" && ownerView)) {
    showOperatorLanguage(resolveLanguage(AUTO));
    if (asked && autoNote && adminOpen) toast(autoNote);
  }
}
// Until the neutral edition is set up, its form follows the language chosen for the setup.
function formStartLanguage() {
  const code = operatorLanguage();
  return needsSetup() && contentIn(settings, code) ? code : startLanguage(settings);
}
// A new studio starts in the language it is set up in (still changeable in the assistant).
function setupStudioLanguage(code) {
  if (!adminDraft || adminDraft.locale.studio === code || !hasAllTexts(adminDraft, code)) return;
  adminDraft.locale.studio = code;
  if (!adminDraft.locale.customer.includes(code)) adminDraft.locale.customer.unshift(code);
}
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-operator-language]");
  if (!button) return;
  const code = button.dataset.operatorLanguage;
  chooseOperatorLanguage(code);
  [...document.querySelectorAll(`[data-operator-language="${code}"]`)].find((el) => el.offsetParent)?.focus();
});
// Switches the interface language; texts the app sets itself are written again afterwards.
function useLanguage(code) {
  setLanguage(code);
  setCurrency(settings.locale.currency);
  applyLanguage();
  if (!shown) return;
  inLanguage(customerLanguage, () => {
    renderStudio();
    updateProgress();
    if (ink.signedAt) $("signature-time").textContent = timeFormat(ink.signedAt);
  });
  document.title = adminOpen ? pageTitle() : inLanguage(customerLanguage, () => pageTitle(shown.app.brand));
}
// Without a studio name yet (neutral edition before setup) the title starts with the brand.
function pageTitle(brand = null) {
  const name = studio.name.split(" · ")[0].trim();
  if (brand === null) return name ? t("meta.adminTitle", { studio: name }) : t("meta.adminTitleBare");
  return name ? t("meta.customerTitle", { studio: name, marke: brand }) : t("meta.customerTitleBare", { marke: brand });
}
function inLanguage(code, run) {
  const before = language().code;
  setLanguage(code);
  try {
    return run();
  } finally {
    setLanguage(before);
  }
}
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function validateSettings(input, packs) {
  if (packs) {
    addLanguages({ ...installedPacks, ...packs });
    try {
      return validateSettings(input);
    } finally {
      addLanguages(installedPacks);
    }
  }
  const value = migrateSettings(input);
  if (
    !value ||
    typeof value !== "object" ||
    value.schemaVersion !== SETTINGS_VERSION ||
    !value.studio ||
    !value.app
  )
    throw new Error(t("settings.unsupported"));
  function string(input, label, max, required = false) {
    if (typeof input !== "string" || input.length > max)
      throw new Error(t("settings.tooLong", { feld: label, max }));
    const result = input.normalize("NFC").trim();
    if (required && !result) throw new Error(t("settings.empty", { feld: label }));
    return result;
  }
  const studio = Object.fromEntries(
    Object.keys(STUDIO_DEFAULTS).map((key) => [
      key,
      string(
        value.studio[key],
        t("settings.studioField", { key }),
        key === "retention" || key === "recipients"
          ? 2000
          : key === "address"
            ? 300
            : key === "location"
              ? 100
              : 160,
      ),
    ]),
  );
  if (studio.contact && !EMAIL_PATTERN.test(studio.contact))
    throw new Error(t("settings.contactEmail"));
  const maxLengths = {
    brand: 24,
    formVersion: 50,
    documentTitle: 120,
    eyebrow: 120,
    headline: 160,
    description: 1200,
    defaultArtist: 100,
    photoText: 8000,
    photoDeniedText: 4000,
    signatureText: 2000,
    privacyTemplate: 18000,
  };
  const app = Object.fromEntries(
    Object.keys(DEFAULT_SETTINGS.app).map((key) => [
      key,
      string(value.app[key], t("settings.formField", { key }), maxLengths[key], key !== "defaultArtist"),
    ]),
  );
  function items(key) {
    const input = value[key],
      base = DEFAULT_SETTINGS[key];
    if (!Array.isArray(input) || input.length < base.length || input.length > 40)
      throw new Error(t(key === "medical" ? "settings.medicalCount" : "settings.legalCount"));
    const seen = new Set();
    const output = input.map((item) => {
      if (
        !item ||
        typeof item.id !== "string" ||
        (!base.some((b) => b.id === item.id) &&
          !/^custom(?:Medical|Legal)_[a-zA-Z0-9]+$/.test(item.id)) ||
        seen.has(item.id)
      )
        throw new Error(t("settings.badId"));
      seen.add(item.id);
      const result = { id: item.id, title: string(item.title, t("settings.itemTitle"), 250, true) };
      if (key === "medical") result.hint = string(item.hint, t("settings.itemHint"), 3000, true);
      else {
        result.text = string(item.text, t("settings.itemText"), 8000, true);
        result.review = !!item.review;
      }
      return result;
    });
    if (base.some((item) => !seen.has(item.id)))
      throw new Error(t("settings.missingDefaults"));
    return output;
  }
  const medical = items("medical"),
    legal = items("legal");
  const ids = [...medical, ...legal].map((item) => item.id);
  if (new Set(ids).size !== ids.length)
    throw new Error(t("settings.duplicateIds"));
  const locale = validateLocale(value.locale, PROFILE_LOCALE);
  const result = withDefaultTranslations({
    schemaVersion: SETTINGS_VERSION,
    savedAt:
      typeof value.savedAt === "string" && Number.isFinite(Date.parse(value.savedAt))
        ? value.savedAt
        : null,
    studio,
    app,
    medical,
    legal,
    locale,
    translations: validateTranslations(value.translations, { medical, legal }, locale.content),
    legalReviewed: value.legalReviewed === true,
  }, DEFAULT_SETTINGS);
  // The studio language needs all texts of the form, like every language offered to customers.
  if (!hasAllTexts(result, locale.studio)) {
    locale.studio = locale.content;
    locale.customer = [...new Set([locale.studio, ...locale.customer])];
  }
  return result;
}
// settingsBroken: the reason the stored settings cannot be read. They are then kept as they are,
// the customer form stays locked and only a restore or an import replaces them.
let embeddedConfig = null,
  settings = clone(DEFAULT_SETTINGS),
  configLoadError = "",
  settingsBroken = "";
try {
  embeddedConfig = JSON.parse(document.getElementById("inkform-config").textContent);
  if (embeddedConfig) settings = validateSettings(embeddedConfig);
} catch (_) {
  configLoadError = t("settings.embeddedInvalid");
}
try {
  const saved = localStorage.getItem(SETTINGS_KEY);
  if (saved !== null) {
    settings = validateSettings(JSON.parse(saved));
    // Adopt the studio profile only for a completely unconfigured older installation.
    // Existing studio details and individually edited form texts keep their values.
    const profileKeys = ["name", "address", "contact", "location"];
    if (profileKeys.every((key) => !settings.studio[key])) {
      for (const key of profileKeys) settings.studio[key] = STUDIO_DEFAULTS[key];
    }
  }
} catch (error) {
  settingsBroken = error.message;
}

const $ = (id) => document.getElementById(id);
const form = $("consent-form");
const localDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
// "20261114_1430": sorts by name in the Files app, local time like localDate.
const fileStamp = (date = new Date()) =>
  `${localDate(date).replaceAll("-", "")}_${String(date.getHours()).padStart(2, "0")}${String(date.getMinutes()).padStart(2, "0")}`;
const dateFormat = (value) => (value ? language().date(value) : t("common.notGiven"));
const timeFormat = (date) => language().dateTime(date, { dateStyle: "medium", timeStyle: "long" });
const fieldValue = (id) => $(id).value.trim();
const choiceValue = (name) => form.querySelector(`input[name="${name}"]:checked`)?.value || "";
const normalizeText = (value) =>
  String(value ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .trim();
let toastTimer,
  pdfArtifact = null,
  pendingConsent = null,
  dirty = false;

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
  );
}
function htmlNodes(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return [...template.content.childNodes];
}
function renderQuestionnaire() {
  $("medical-questions").innerHTML = MEDICAL.map(
    (q) =>
      /* HTML */ `<fieldset class="question" id="q-${q.id}" aria-labelledby="title-${q.id}">
        <div class="question-top">
          <h3 class="question-title" id="title-${q.id}">
            ${escapeHtml(q.title)}<small>${escapeHtml(q.hint)}</small>
          </h3>
          <div class="radio-pair">
            <label class="choice"
              ><input
                type="radio"
                name="${q.id}"
                value="yes"
                required
                aria-label="${th("health.answerYesLabel", { frage: q.title })}"
              /><span>${th("common.yes")}</span></label
            ><label class="choice"
              ><input
                type="radio"
                name="${q.id}"
                value="no"
                required
                aria-label="${th("health.answerNoLabel", { frage: q.title })}"
              /><span>${th("common.no")}</span></label
            >
          </div>
        </div>
        <div class="field details-field" id="details-${q.id}" hidden>
          <label for="note-${q.id}"
            >${th("health.detailsLabel")} <span class="optional">${th("common.optional")}</span></label
          ><textarea
            id="note-${q.id}"
            name="note-${q.id}"
            rows="2"
            maxlength="2000"
            placeholder="${th("health.detailsPlaceholder")}"
          ></textarea>
        </div>
      </fieldset>`,
  ).join("");
  $("legal-confirmations").innerHTML = LEGAL.map(
    (item) => {
      const markReview = item.review && !settings.legalReviewed;
      return /* HTML */ `<label class="check-row legal-row${markReview ? " review-row" : ""}"
        ><input type="checkbox" name="${item.id}" id="${item.id}" required /><span
          class="check-text"
          >${
            markReview ? `<span class="inline-review">${th("common.inlineReview")}</span>` : ""
          }<strong>${escapeHtml(item.title)}<span class="required">*</span></strong
          ><small>${escapeHtml(item.text)}</small></span
        ></label
      >`;
    },
  ).join("");
}
renderQuestionnaire();
$("photo-text").textContent = settings.app.photoText;
$("appointment").value = localDate();
$("birthDate").max = localDate();

function privacyText() {
  return (shown ?? settings).app.privacyTemplate.replace(
    /\{\{studio\.(name|address|contact|location|retention|recipients)\}\}/g,
    (_, key) => studio[key] || t("privacy.missingStudio"),
  );
}
function renderStudio() {
  $("privacy-text").textContent = privacyText();
  const reviewed = !!settings.legalReviewed;
  document.querySelectorAll("[data-legal-draft]").forEach((el) => (el.hidden = reviewed));
  document.querySelectorAll("[data-legal-review-box]").forEach((el) => el.classList.toggle("review", !reviewed));
  $("studio-button-label").textContent = t("customer.admin");
  $("customer-studio-name").textContent = studio.name.split(" · ")[0];
  $("customer-studio-contact").textContent = [studio.name, studio.address]
    .filter(Boolean)
    .join(" · ");
}
renderStudio();
const canvas = $("signature-canvas");
const ctx = canvas.getContext("2d");
const ink = { strokes: [], active: null, signedAt: null, width: 1, height: 1, ratio: 1 };
function hasSignature() {
  return ink.strokes.some(
    (stroke) =>
      stroke.length > 1 &&
      stroke.some(
        (p, i) =>
          i &&
          Math.hypot((p.x - stroke[i - 1].x) * ink.width, (p.y - stroke[i - 1].y) * ink.height) > 1,
      ),
  );
}
function point(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    pressure: event.pointerType === "pen" ? Math.max(0.15, event.pressure || 0.5) : 0.5,
  };
}
function drawStroke(context, stroke, width, height) {
  if (!stroke.length) return;
  context.strokeStyle = "#242825";
  context.fillStyle = "#242825";
  context.lineCap = "round";
  context.lineJoin = "round";
  const scale = Math.min(width / ink.width, height / ink.height);
  if (stroke.length === 1) {
    const p = stroke[0];
    context.beginPath();
    context.arc(p.x * width, p.y * height, 1.05 * scale, 0, Math.PI * 2);
    context.fill();
    return;
  }
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1],
      b = stroke[i];
    context.lineWidth = (1.25 + (a.pressure + b.pressure) * 1.25) * scale;
    context.beginPath();
    context.moveTo(a.x * width, a.y * height);
    context.lineTo(b.x * width, b.y * height);
    context.stroke();
  }
}
function redraw() {
  ctx.clearRect(0, 0, ink.width, ink.height);
  ink.strokes.forEach((stroke) => drawStroke(ctx, stroke, ink.width, ink.height));
  $("signature-placeholder").hidden = ink.strokes.length > 0;
}
// Store normalized strokes so rotating the iPad does not erase the signature.
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  ink.width = rect.width;
  ink.height = rect.height;
  ink.ratio = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(rect.width * ink.ratio);
  canvas.height = Math.round(rect.height * ink.ratio);
  ctx.setTransform(ink.ratio, 0, 0, ink.ratio, 0, 0);
  redraw();
}
new ResizeObserver(resizeCanvas).observe(canvas);
// Safari may reopen the blob URL after sharing; release it only on the next form.
function invalidatePdf() {
  if (!pdfArtifact) return;
  $("pdf-preview").removeAttribute("src");
  $("pdf-dialog").close();
  // Helper documents may be replaced; an unconfirmed consent stays available.
  if (pdfArtifact !== pendingConsent || pdfArtifact.confirmed) URL.revokeObjectURL(pdfArtifact.url);
  pdfArtifact = null;
  $("pdf-open").removeAttribute("href");
  $("pdf-download").removeAttribute("href");
}
function clearSignature(message = "") {
  ink.strokes = [];
  ink.active = null;
  ink.signedAt = null;
  redraw();
  $("signature-time").textContent = t("signature.timeAuto");
  $("signature-error").textContent = message;
  $("signature-wrap").removeAttribute("aria-invalid");
  canvas.removeAttribute("aria-invalid");
  invalidatePdf();
  updateProgress();
}
canvas.addEventListener("pointerdown", (event) => {
  if (
    ink.active !== null ||
    (event.pointerType === "mouse" && event.button !== 0) ||
    !event.isPrimary
  )
    return;
  event.preventDefault();
  ink.active = event.pointerId;
  canvas.setPointerCapture(event.pointerId);
  ink.strokes.push([point(event)]);
  $("signature-error").textContent = "";
  dirty = true;
  invalidatePdf();
  redraw();
});
canvas.addEventListener("pointermove", (event) => {
  if (event.pointerId !== ink.active) return;
  event.preventDefault();
  const samples = event.getCoalescedEvents?.() || [event];
  const stroke = ink.strokes[ink.strokes.length - 1];
  (samples.length ? samples : [event]).forEach((sample) => stroke.push(point(sample)));

  const count = (samples.length || 1) + 1;
  drawStroke(ctx, stroke.slice(-count), ink.width, ink.height);
});
function finishStroke(event) {
  if (event.pointerId !== ink.active) return;
  if (event.type === "pointerup") ink.strokes[ink.strokes.length - 1].push(point(event));
  ink.active = null;
  if (hasSignature()) {
    ink.signedAt = new Date();
    $("signature-time").textContent = timeFormat(ink.signedAt);
    $("signature-wrap").removeAttribute("aria-invalid");
  canvas.removeAttribute("aria-invalid");
  }
  redraw();
  updateProgress();
}
["pointerup", "pointercancel", "lostpointercapture"].forEach((type) =>
  canvas.addEventListener(type, finishStroke),
);
$("clear-signature").addEventListener("click", () => clearSignature());
function signatureImage() {
  const output = document.createElement("canvas");
  output.width = 1500;
  output.height = Math.round((1500 * ink.height) / ink.width);
  const context = output.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, output.width, output.height);
  ink.strokes.forEach((stroke) => drawStroke(context, stroke, output.width, output.height));
  return { data: output.toDataURL("image/png"), canvas: output, ratio: output.height / output.width };
}
function birthValid() {
  return birthDateValid(fieldValue("birthDate"), localDate(), fieldValue("appointment"));
}
function isSectionComplete(id) {
  if (id === "signature") return hasSignature() && !!ink.signedAt;
  const section = $(id);
  const inputs = [
    ...section.querySelectorAll('input[required],textarea[required],input[type="email"]'),
  ];
  return (
    inputs.every((input) => {
      if (input.type === "radio") return !!choiceValue(input.name);
      if (input.type === "checkbox") return input.checked;
      return input.checkValidity() && (!input.required || !!input.value.trim());
    }) &&
    (id !== "personal" || (birthValid() && priceErrors().length === 0))
  );
}
const formatMoney = (cents, currency) => language().money(cents, currency);
function priceErrors() {
  const total = moneyCents(fieldValue("totalPrice"));
  const deposit = moneyCents(fieldValue("depositPaid"));
  const errors = [];
  if (Number.isNaN(total))
    errors.push({
      id: "totalPrice",
      message: t("price.totalInvalid"),
    });
  if (Number.isNaN(deposit))
    errors.push({
      id: "depositPaid",
      message: t("price.depositInvalid"),
    });
  if (deposit !== null && total === null)
    errors.push({
      id: "totalPrice",
      message: t("price.depositWithoutTotal"),
    });
  if (Number.isFinite(total) && Number.isFinite(deposit) && deposit > total)
    errors.push({
      id: "depositPaid",
      message: t("price.depositTooHigh"),
    });
  return errors;
}
function updatePriceBalance() {
  const total = moneyCents(fieldValue("totalPrice"));
  const deposit = moneyCents(fieldValue("depositPaid"));
  const valid = Number.isFinite(total) && Number.isFinite(deposit) && deposit <= total;
  $("price-balance").hidden = !valid;
  $("price-balance").textContent = valid
    ? t("price.balance", { betrag: formatMoney(total - deposit) })
    : "";
}
function updateProgress() {
  updatePriceBalance();
  let complete = 0;
  ["personal", "health", "consent", "signature"].forEach((id) => {
    const done = isSectionComplete(id);
    if (done) complete++;
    const status = document.querySelector(`[data-status="${id}"]`);
    status.textContent = t(done ? "status.complete" : "status.open");
    status.classList.toggle("complete", done);
    document
      .querySelectorAll(`[data-step="${id}"]`)
      .forEach((link) => link.classList.toggle("done", done));
  });
  $("overall-label").textContent = t("customer.progressLabel", { anzahl: complete });
  $("progress-fill").style.width = `${complete * 25}%`;
  $("progress").setAttribute("aria-valuenow", complete);
  $("export-status").textContent =
    complete === 4 ? t("export.ready") : t("customer.progressLabel", { anzahl: complete });
  $("signature-name").textContent =
    [fieldValue("firstName"), fieldValue("lastName")].filter(Boolean).join(" ") ||
    t("signature.namePlaceholder");
}
form.addEventListener("input", (event) => {
  dirty = true;
  if (ink.strokes.length)
    clearSignature(t("signature.changed"));
  invalidatePdf();
  event.target.removeAttribute("aria-invalid");
  const q = event.target.closest(".question");
  q?.removeAttribute("aria-invalid");
  if (event.target.name === "photo") $("photo-fieldset").removeAttribute("aria-invalid");
  if (MEDICAL.some((q) => q.id === event.target.name)) {
    const value = choiceValue(event.target.name);
    const notes = $(`details-${event.target.name}`);
    notes.hidden = value !== "yes";

    if (value !== "yes") $(`note-${event.target.name}`).value = "";
  }
  $("medical-notice").hidden = !MEDICAL.some((q) => choiceValue(q.id) === "yes");
  updateProgress();
});

form.addEventListener("change", (event) => {
  if (event.target.type === "date") {
    if (ink.strokes.length)
      clearSignature(t("signature.changed"));
    dirty = true;
    invalidatePdf();
    updateProgress();
  }
});
// A page switch jumps to the top at once. A smooth scroll (html has scroll-behavior: smooth) is
// cancelled when the new page is shorter than the old scroll position, and the page then stays there.
function toPageTop() {
  window.scrollTo({ top: 0, behavior: "instant" });
}
function validate() {
  const errors = priceErrors();
  form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
  const requireText = (id, label) => {
    if (!fieldValue(id)) errors.push({ id, message: t("validate.required", { feld: t(label) }) });
  };
  requireText("firstName", "personal.firstName");
  requireText("lastName", "personal.lastName");
  if (!fieldValue("birthDate"))
    errors.push({ id: "birthDate", message: t("validate.birthDate") });
  else if (!birthValid())
    errors.push({
      id: "birthDate",
      message: t("validate.birthDateInvalid"),
    });
  requireText("appointment", "tattoo.appointment");
  requireText("artist", "tattoo.artist");
  requireText("placement", "tattoo.placement");
  requireText("motif", "tattoo.motif");
  if (fieldValue("email") && !$("email").checkValidity())
    errors.push({ id: "email", message: t("validate.email") });
  if (!$("sober").checked)
    errors.push({
      id: "sober",
      message: t("validate.sober"),
    });
  // Three or more open health questions give one entry instead of one each: the list stays short.
  // Every open question is still marked; the entry jumps to the first one.
  const openMedical = MEDICAL.filter((q) => !choiceValue(q.id));
  if (openMedical.length >= 3)
    errors.push({
      id: `q-${openMedical[0].id}`,
      also: openMedical.slice(1).map((q) => `q-${q.id}`),
      message: `${t("health.title")}: ${t("health.intro")}`,
    });
  else
    openMedical.forEach((q) => {
      errors.push({
        id: `q-${q.id}`,
        message: t("validate.medical", { frage: q.title }),
      });
    });
  LEGAL.forEach((item) => {
    if (!$(item.id).checked)
      errors.push({ id: item.id, message: t("validate.legal", { erklaerung: item.title }) });
  });
  if (!choiceValue("photo"))
    errors.push({
      id: "photo-fieldset",
      message: t("validate.photo"),
    });
  if (!hasSignature() || !ink.signedAt || ink.active !== null)
    errors.push({
      id: "signature-canvas",
      message: t("validate.signature"),
    });
  const box = $("error-summary");
  box.replaceChildren();
  if (errors.length) {
    const title = document.createElement("strong");
    title.textContent = t("validate.summary");
    box.append(title);
    const list = document.createElement("ul");
    errors.forEach((error) => {
      const target = $(error.id);
      target.setAttribute("aria-invalid", "true");
      error.also?.forEach((id) => $(id).setAttribute("aria-invalid", "true"));
      const li = document.createElement("li"),
        a = document.createElement("a");
      a.href = "#" + error.id;
      a.textContent = error.message;
      a.addEventListener("click", (event) => {
        event.preventDefault();
        const focus = target.matches("fieldset") ? target.querySelector("input") : target;
        focus.focus({ preventScroll: true });
        target.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      li.append(a);
      list.append(li);
    });
    box.append(list);
    box.hidden = false;
    box.focus();
    box.scrollIntoView({ block: "start", behavior: "smooth" });
    return false;
  }
  box.hidden = true;
  return true;
}
const sections = [...form.querySelectorAll("section.card")];
const observer = new IntersectionObserver(
  (entries) => {
    const visible = entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (!visible.length) return;
    document.querySelectorAll("[data-step]").forEach((link) => {
      if (link.dataset.step === visible[0].target.id) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    });
  },
  { rootMargin: "-10% 0px -55% 0px", threshold: 0 },
);
sections.forEach((section) => observer.observe(section));
updateProgress();
function showDialog(id) {
  if (id === "reset-dialog")
    $("reset-save-warning").hidden = !pdfArtifact || pdfArtifact.isTest || pdfArtifact.confirmed;
  // Older iPadOS throws when a dialog that is already open is opened again.
  if (!$(id).open) $(id).showModal();
}
// One window for every question before deleting or replacing data: resolves true only on the
// confirm button; cancel, Escape and any other close (e.g. locking) resolve false.
let confirmAnswer = null;
function askConfirm({ title, text, confirm, danger = true }) {
  answerConfirm(false);
  $("confirm-title").textContent = title;
  $("confirm-text").textContent = text;
  $("confirm-ok").textContent = confirm;
  $("confirm-ok").classList.toggle("danger", danger);
  if (!$("confirm-dialog").open) $("confirm-dialog").showModal();
  $("confirm-cancel").focus();
  return new Promise((resolve) => (confirmAnswer = resolve));
}
function answerConfirm(value) {
  const answer = confirmAnswer;
  confirmAnswer = null;
  answer?.(value);
}
$("confirm-ok").addEventListener("click", () => {
  answerConfirm(true);
  $("confirm-dialog").close();
});
$("confirm-dialog").addEventListener("close", () => {
  if (!$("confirm-dialog").open) answerConfirm(false);
});
document
  .querySelectorAll("[data-open]")
  .forEach((button) => button.addEventListener("click", () => showDialog(button.dataset.open)));
document
  .querySelectorAll("[data-close]")
  .forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
$("studio-open").addEventListener("click", openStudio);
function openStudio() {
  openAdmin("studio");
}
function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => ($("toast").hidden = true), 5000);
}
function resetCustomerForm() {
  if (pendingConsent && !pendingConsent.confirmed) {
    showCompletion();
    return;
  }
  if (pendingConsent) {
    if (pdfArtifact === pendingConsent) invalidatePdf();
    else URL.revokeObjectURL(pendingConsent.url);
    pendingConsent = null;
  }
  consentIncomeId = incomeId();
  form.reset();
  if (customerLanguage !== formStartLanguage()) {
    customerLanguage = formStartLanguage();
    useLanguage(customerLanguage);
    renderShown();
  }
  $("appointment").value = localDate();
  clearSignature();
  dirty = false;
  MEDICAL.forEach((q) => ($(`details-${q.id}`).hidden = true));
  $("medical-notice").hidden = true;
  $("error-summary").hidden = true;
  form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
  $("reset-dialog").close();
  // The app may run over midnight: the date picker follows the day for every new form.
  $("birthDate").max = localDate();
  updateProgress();
  window.scrollTo({ top: 0, behavior: "smooth" });
  toast(t("customer.newFormReady"));
}
$("reset-confirm").addEventListener("click", resetCustomerForm);
window.addEventListener("beforeunload", (event) => {
  if (resetting) return;
  // A submitted consent whose PDF is stored on this device survives the reload: no warning.
  const safe = pendingConsent && !pendingConsent.keepError && (pendingConsent.restored || pendingConsent.keptOk);
  if ((dirty && !safe) || adminChanged() || incomeFeature?.hasUnsavedChanges()) {
    event.preventDefault();
    event.returnValue = "";
  }
});
function gatherData() {
  const ids = [
    "firstName",
    "lastName",
    "birthDate",
    "street",
    "postalCode",
    "city",
    "phone",
    "email",
    "appointment",
    "artist",
    "placement",
    "motif",
    "size",
    "medicationNotes",
    "totalPrice",
    "depositPaid",
  ];
  return {
    fields: Object.fromEntries(ids.map((id) => [id, normalizeText(fieldValue(id))])),
    medical: MEDICAL.map((q) => ({
      ...q,
      value: choiceValue(q.id),
      note: choiceValue(q.id) === "yes" ? normalizeText(fieldValue(`note-${q.id}`)) : "",
    })),
    legal: LEGAL.map((item) => ({ ...item, checked: $(item.id).checked })),
    photo: choiceValue("photo"),
    sober: $("sober").checked,
    studio: { ...studio },
    template: { ...shown.app },
    language: customerLanguage,
    privacy: privacyText(),
    signedAt: new Date(ink.signedAt),
    createdAt: new Date(),
    signature: signatureImage(),
  };
}
function pdfUserText(data) {
  return [
    ...Object.values(data.fields),
    ...Object.values(data.studio),
    ...Object.values(data.template),
    ...data.medical.flatMap((q) => [q.title, q.hint, q.note]),
    ...data.legal.flatMap((item) => [item.title, item.text]),
    data.privacy,
    data.language && data.language !== settings.locale.content ? settings.locale.note[data.language] || "" : "",
  ].join("\n");
}
// Wraps text for canvas PDF pages: respects line breaks, word spaces and character-level CJK wrapping.
function wrapCanvasText(context, text, maxPx) {
  const lines = [];
  for (const raw of normalizeText(text).split("\n")) {
    if (!raw) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const part of raw.split(/(\s+)/)) {
      if (!part) continue;
      if (line && context.measureText(line + part).width <= maxPx) {
        line += part;
      } else if (!line && context.measureText(part).width <= maxPx) {
        line = part.trimStart();
      } else if (context.measureText(part.trimStart()).width <= maxPx) {
        if (line.trimEnd()) lines.push(line.trimEnd());
        line = part.trimStart();
      } else {
        for (const ch of part) {
          if (line && context.measureText(line + ch).width > maxPx) {
            lines.push(line.trimEnd());
            line = ch.trimStart();
          } else line += ch;
        }
      }
    }
    if (line.trimEnd() || !raw.trim()) lines.push(line.trimEnd());
  }
  return lines;
}
function createPdf(data) {
  const useCanvas =
    language().pdfFont === "system" ||
    unsupportedPdfChars(pdfUserText(data)).length > 0;
  const doc = useCanvas
    ? new window.jspdf.jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true })
    : createPdfDocument(window.jspdf.jsPDF, {
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
        putOnlyUsedFonts: true,
      });
  const margin = 18,
    width = 174,
    bottom = 274;
  let y = 0;
  const red = [177, 48, 51],
    black = [36, 36, 36],
    grey = [106, 111, 124];
  const f = data.fields;
  const version = data.template?.formVersion || settings.app.formVersion;
  const fullName = `${f.firstName} ${f.lastName}`;
  const stamp = `${timeFormat(data.createdAt)} | UTC ${data.createdAt.toISOString()}`;
  const reference = `IF-${data.createdAt.toISOString().replace(/\D/g, "").slice(0, 14)}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  doc.setProperties({
    title: t("pdf.docTitle", { name: fullName }),
    subject: t("pdf.docSubject", { version, referenz: reference }),
    author: data.studio.name,
    creator: t("pdf.docCreator"),
  });
  doc.setCreationDate(data.createdAt);
  const PX = 8,
    rtl = language().dir === "rtl",
    sysFont = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans", "Apple SD Gothic Neo", "Geeza Pro", "Noto Sans", "Segoe UI", sans-serif',
    rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`,
    canvases = [];
  let pageCtx = null;
  function newCanvasPage() {
    const c = document.createElement("canvas");
    c.width = 210 * PX;
    c.height = 297 * PX;
    const g = c.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, c.width, c.height);
    g.textBaseline = "alphabetic";
    g.direction = rtl ? "rtl" : "ltr";
    canvases.push(c);
    pageCtx = g;
  }
  if (useCanvas) newCanvasPage();
  function font(size = 10, bold = false, color = black) {
    if (useCanvas) {
      pageCtx.font = `${bold ? "700 " : ""}${size * 0.352778 * PX}px ${sysFont}`;
      pageCtx.fillStyle = rgb(color);
      return;
    }
    doc.setFont(language().pdfFont, bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
  }
  function header() {
    if (useCanvas) {
      const g = pageCtx;
      g.fillStyle = "rgb(244,245,248)";
      g.fillRect(0, 0, 210 * PX, 32 * PX);
      const logoImg = document.querySelector(".studio-logo");
      let left = margin;
      if (logoImg?.complete && logoImg.naturalWidth > 0) {
        const size = 22,
          inner = size * 0.88,
          scale = inner / Math.max(logoImg.naturalWidth, logoImg.naturalHeight),
          w = logoImg.naturalWidth * scale,
          h = logoImg.naturalHeight * scale;
        g.fillStyle = "#000000";
        g.beginPath();
        g.roundRect(margin * PX, 5 * PX, size * PX, size * PX, 1.5 * PX);
        g.fill();
        g.drawImage(logoImg, (margin + (size - w) / 2) * PX, (5 + (size - h) / 2) * PX, w * PX, h * PX);
        left = margin + 27;
      }
      g.direction = "ltr";
      g.textAlign = "left";
      font(16, true);
      g.fillText(data.template?.brand || settings.app.brand, left * PX, 15 * PX);
      font(8, false, grey);
      g.fillText(t("pdf.headerLabel"), left * PX, 22 * PX);
      g.textAlign = "right";
      font(8, false, grey);
      g.fillText(reference, 192 * PX, 15 * PX);
      g.fillText(t("pdf.formVersion", { version }), 192 * PX, 22 * PX);
      g.direction = rtl ? "rtl" : "ltr";
      g.textAlign = rtl ? "right" : "left";
      y = 42;
      return;
    }
    doc.setFillColor(244, 245, 248);
    doc.rect(0, 0, 210, 32, "F");
    const left = drawPdfLogo(doc, margin, 5, 22) ? margin + 27 : margin;
    font(16, true);
    doc.text(data.template?.brand || settings.app.brand, left, 15);
    font(8, false, grey);
    doc.text(t("pdf.headerLabel"), left, 22);
    font(8, false, grey);
    doc.text(reference, 192, 15, { align: "right" });
    doc.text(t("pdf.formVersion", { version }), 192, 22, { align: "right" });
    y = 42;
  }
  function ensure(height) {
    if (y + height > bottom) {
      if (useCanvas) newCanvasPage();
      else doc.addPage();
      header();
    }
  }
  function paragraph(text, { size = 10, bold = false, color = black, indent = 0, after = 3 } = {}) {
    font(size, bold, color);
    const lines = useCanvas
      ? wrapCanvasText(pageCtx, text, (width - indent) * PX)
      : doc.splitTextToSize(normalizeText(text), width - indent);
    const lineHeight = size * 0.352778 * 1.4;
    for (const line of lines) {
      ensure(lineHeight + 1);
      font(size, bold, color);
      if (useCanvas) {
        pageCtx.textAlign = rtl ? "right" : "left";
        pageCtx.fillText(line, (rtl ? 210 - margin - indent : margin + indent) * PX, y * PX);
      } else doc.text(line, margin + indent, y);
      y += lineHeight;
    }
    y += after;
  }
  function title(text) {
    ensure(17);
    y += 4;
    paragraph(text, { size: 12, bold: true, after: 4 });
  }
  function labelValue(label, value) {
    paragraph(t("pdf.labelValue", { feld: label, wert: value || t("common.notGiven") }), { size: 10, after: 2 });
  }
  function review(text) {
    paragraph(t("common.reviewLabel"), { size: 8, bold: true, color: red, after: 1 });
    paragraph(text, { size: 9, color: red, after: 4 });
  }
  const reviewed = !!settings.legalReviewed;
  header();
  paragraph(data.template?.documentTitle || settings.app.documentTitle, {
    size: 20,
    bold: true,
    after: 5,
  });
  paragraph(t("pdf.studio", { studio: data.studio.name }), { size: 10, bold: true });
  paragraph(`${data.studio.address} | ${data.studio.contact}`, { size: 9, color: grey });
  if (!reviewed) review(t("pdf.draftNotice"));
  if (data.language && data.language !== settings.locale.content) {
    paragraph(t("pdf.language", { sprache: translator(data.language).name }), { size: 9, color: grey, after: 1 });
    if (settings.locale.note[data.language]) paragraph(settings.locale.note[data.language], { size: 9, color: grey });
  }
  title(t("pdf.section1"));
  labelValue(t("pdf.fullName"), fullName);
  labelValue(t("personal.birthDate"), dateFormat(f.birthDate));
  labelValue(
    t("pdf.address"),
    [f.street, [f.postalCode, f.city].filter(Boolean).join(" ")].filter(Boolean).join(", "),
  );
  labelValue(t("pdf.phone"), f.phone);
  labelValue(t("pdf.email"), f.email);
  labelValue(t("pdf.appointment"), dateFormat(f.appointment));
  labelValue(t("tattoo.artist"), f.artist);
  labelValue(t("tattoo.placement"), f.placement);
  labelValue(t("tattoo.size"), f.size);
  labelValue(t("tattoo.motif"), f.motif);
  const total = moneyCents(f.totalPrice),
    deposit = moneyCents(f.depositPaid);
  if (Number.isFinite(total)) {
    ensure(30);
    paragraph(t("pdf.price"), { size: 11, bold: true });
    labelValue(t("pdf.priceTotal"), formatMoney(total));
    if (Number.isFinite(deposit)) {
      labelValue(t("pdf.priceDeposit"), formatMoney(deposit));
      labelValue(t("pdf.priceBalance"), formatMoney(total - deposit));
    }
  }
  title(t("pdf.section2"));
  paragraph(t("pdf.sober"), { size: 10, bold: true });
  data.medical.forEach((q) => {
    ensure(19);
    paragraph(t("pdf.answer", { frage: q.title, antwort: t(q.value === "yes" ? "pdf.yes" : "pdf.no") }), {
      size: 10,
      bold: true,
      after: 1,
    });
    paragraph(q.hint, { size: 9, color: grey, after: 2 });
    if (q.note) paragraph(t("pdf.note", { text: q.note }), { size: 9, indent: 3 });
  });
  labelValue(t("pdf.medication"), f.medicationNotes);
  if (data.medical.some((q) => q.value === "yes")) paragraph(t("pdf.yesNotice"), { size: 10, bold: true });
  title(t("pdf.section3"));
  data.legal.forEach((item) => {
    const markReview = item.review && !reviewed;
    ensure(22);
    paragraph(t("pdf.confirmed", { erklaerung: item.title }), {
      size: 10,
      bold: true,
      color: markReview ? red : black,
      after: 2,
    });
    if (markReview) review(item.text);
    else paragraph(item.text, { size: 10, after: 5 });
  });
  ensure(22);
  paragraph(t(data.photo === "yes" ? "pdf.photoYes" : "pdf.photoNo"), {
    size: 11,
    bold: true,
    color: reviewed ? black : red,
  });
  const photoBody =
    data.photo === "yes"
      ? data.template?.photoText || settings.app.photoText
      : data.template?.photoDeniedText || settings.app.photoDeniedText;
  if (reviewed) paragraph(photoBody, { size: 9, after: 4 });
  else review(photoBody);
  title(t("pdf.privacy"));
  if (reviewed) paragraph(data.privacy, { size: 9, after: 4 });
  else review(data.privacy);
  const imageWidth = 150,
    imageHeight = Math.min(60, imageWidth * data.signature.ratio);

  // Keep the consent statement and signature on the same PDF page.
  ensure(imageHeight + 100);
  title(t("pdf.section4"));
  paragraph(data.template?.signatureText || settings.app.signatureText, { size: 10 });

  ensure(imageHeight + 48);
  labelValue(t("pdf.place"), data.studio.location);
  const actualWidth = imageHeight / data.signature.ratio;
  if (useCanvas) {
    const g = pageCtx;
    g.strokeStyle = "rgb(218,225,209)";
    g.lineWidth = 0.35 * PX;
    g.beginPath();
    g.roundRect(margin * PX, y * PX, width * PX, (imageHeight + 3) * PX, 2 * PX);
    g.stroke();
    if (data.signature.canvas)
      g.drawImage(
        data.signature.canvas,
        (margin + (width - actualWidth) / 2) * PX,
        (y + 1) * PX,
        actualWidth * PX,
        imageHeight * PX,
      );
  } else {
    doc.setDrawColor(218, 225, 209);
    doc.roundedRect(margin, y, width, imageHeight + 3, 2, 2, "S");
    doc.addImage(
      data.signature.data,
      "PNG",
      margin + (width - actualWidth) / 2,
      y + 1,
      actualWidth,
      imageHeight,
      undefined,
      "FAST",
    );
  }
  y += imageHeight + 9;
  paragraph(fullName, { size: 11, bold: true, after: 2 });
  paragraph(t("pdf.signed", { zeit: timeFormat(data.signedAt) }), { size: 9, after: 2 });
  paragraph(t("pdf.signedUtc", { zeit: data.signedAt.toISOString() }), {
    size: 8,
    color: grey,
    after: 4,
  });
  paragraph(t("pdf.created", { zeit: stamp }), { size: 8, color: grey, after: 2 });
  paragraph(t("pdf.clockNotice"), { size: 8, color: grey });
  if (useCanvas) {
    const pages = canvases.length;
    canvases.forEach((c, index) => {
      const page = index + 1;
      pageCtx = c.getContext("2d");
      pageCtx.strokeStyle = "rgb(224,228,217)";
      pageCtx.lineWidth = 0.35 * PX;
      pageCtx.beginPath();
      pageCtx.moveTo(margin * PX, 282 * PX);
      pageCtx.lineTo(192 * PX, 282 * PX);
      pageCtx.stroke();
      pageCtx.direction = "ltr";
      font(7, false, grey);
      pageCtx.textAlign = "left";
      pageCtx.fillText(t("pdf.footer", { referenz: reference }), margin * PX, 287 * PX);
      pageCtx.textAlign = "right";
      pageCtx.fillText(t("pdf.page", { seite: page, seiten: pages }), 192 * PX, 287 * PX);
      if (!reviewed) {
        font(7, true, red);
        pageCtx.textAlign = rtl ? "right" : "left";
        pageCtx.direction = rtl ? "rtl" : "ltr";
        pageCtx.fillText(t("pdf.footerDraft"), (rtl ? 192 : margin) * PX, 292 * PX);
      }
      if (index > 0) doc.addPage();
      doc.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 210, 297, undefined, "FAST");
    });
    return { doc, pages };
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(224, 228, 217);
    doc.line(margin, 282, 192, 282);
    font(7, false, grey);
    doc.text(t("pdf.footer", { referenz: reference }), margin, 287);
    doc.text(t("pdf.page", { seite: page, seiten: pages }), 192, 287, { align: "right" });
    if (!reviewed) {
      font(7, true, red);
      doc.text(t("pdf.footerDraft"), margin, 292);
    }
  }
  return { doc, pages };
}
function libraryAvailable() {
  const ok = !!window.jspdf?.jsPDF;
  $("dependency-error").hidden = ok;
  return ok;
}
$("pdf-library").addEventListener("error", () => libraryAvailable());
window.addEventListener("load", libraryAvailable);
$("retry-library").addEventListener("click", () => {
  if (libraryAvailable()) return;
  toast(t("customer.libraryMissingToast"));
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (settingsBroken || !validate()) return;
  if (Object.values(studio).some((value) => !value.trim())) {
    toast(t("customer.studioMissing"));
    openStudio();
    return;
  }
  if (!libraryAvailable()) {
    $("dependency-error").scrollIntoView({ block: "center" });
    return;
  }
  const button = $("export-button");
  button.disabled = true;
  try {
    invalidatePdf();
    const data = gatherData();

    const missing = unsupportedPdfChars(pdfUserText(data));
    if (missing.length && !document.createElement("canvas").getContext?.("2d")) {
      toast(t("pdf.unsupportedChars", { zeichen: missing.join(" ") }));
      return;
    }
    const result = createPdf(data),
      blob = result.doc.output("blob");
    const slug = fileSlug(normalizeText(`${data.fields.lastName}_${data.fields.firstName}`));
    const clock = data.createdAt.toTimeString().slice(0, 8).replaceAll(":", "");
    const suffix = Math.random().toString(36).slice(2, 6).padEnd(4, "0").toUpperCase();
    const filename = `${translator(settings.locale.studio).t("file.consent")}_${slug}_${data.fields.appointment}_${clock}_${suffix}.pdf`;
    // Prepared now, booked only when the owner confirms the filing (pdf-next). The customer sees
    // only the thank-you screen: the owner saves the PDF after unlocking.
    const incomeEntry = incomeFeature.capture(data, filename, consentIncomeId);
    presentPdfArtifact(blob, filename, result.pages, { incomeEntry });
    showCompletion();
    keepPending(pendingConsent);
  } catch (error) {
    console.error("PDF-Erstellung fehlgeschlagen:", error);
    toast(t("pdf.createFailed"));
  } finally {
    button.disabled = false;
  }
});
let nativeShareInFlight = false;
function canSharePdf(file) {
  try {
    return !!(window.isSecureContext && navigator.share && navigator.canShare?.({ files: [file] }));
  } catch (_) {
    return false;
  }
}
function presentPdfArtifact(
  blob,
  filename,
  pages,
  {
    autoSave = false,
    isTest = false,
    isReport = false,
    incomeEntry = null,
    reportTitle = t("pdf.reportTitle"),
  } = {},
) {
  if (!isTest && !isReport && pendingConsent && !pendingConsent.confirmed)
    throw Error(t("pdf.pendingFirst"));
  invalidatePdf();
  const artifact = {
    blob,
    filename,
    url: URL.createObjectURL(blob),
    pages,
    isTest,
    isReport,
    reportTitle,
    incomeEntry,
    confirmed: false,
  };
  if (!isTest && !isReport) pendingConsent = artifact;
  const native = renderPdfArtifact(artifact);
  if (autoSave) {
    if (native) savePdfToFiles();
    else $("pdf-download").click();
  }
}
function renderPdfArtifact(artifact) {
  if (pdfArtifact && pdfArtifact !== artifact) invalidatePdf();
  pdfArtifact = artifact;
  const { blob, filename, pages, isTest, isReport, reportTitle } = artifact;
  // A consent restored after a reload whose PDF could not be read back from this device.
  const missing = !blob;
  $("pdf-title").textContent = isReport
    ? reportTitle
    : isTest
      ? t("pdf.testTitle")
      : missing
        ? t("pdf.missingTitle")
        : t("pdf.ready");
  $("pdf-filename").textContent = filename;
  $("pdf-meta").textContent = missing
    ? artifact.readError
      ? t("pdf.readFailedMeta", { fehler: artifact.readError })
      : t("pdf.missingMeta")
    : t(isReport ? "pdf.metaReport" : isTest ? "pdf.metaTest" : "pdf.metaConsent", {
        anzahl: pages,
        kb: Math.ceil(blob.size / 1024),
      });
  if (missing) {
    $("pdf-preview").removeAttribute("src");
    $("pdf-open").removeAttribute("href");
    $("pdf-download").removeAttribute("href");
  } else {
    $("pdf-preview").src = artifact.url;
    $("pdf-open").href = artifact.url;
    $("pdf-download").href = artifact.url;
    $("pdf-download").download = filename;
  }
  const consent = !isTest && !isReport;
  for (const id of ["pdf-preview-details", "pdf-open", "pdf-download", "pdf-archive-note"])
    $(id).hidden = missing;
  document.querySelector("#pdf-dialog .files-instructions").hidden = missing;
  $("pdf-next").hidden = !consent || missing;
  $("pdf-missing").hidden = !consent || !missing;
  // Only a read error (not a PDF that is really gone) can be tried again.
  $("pdf-retry-read").hidden = !consent || !missing || !artifact.readError;
  $("pdf-review-notice").hidden = !consent || missing || !!settings.legalReviewed;
  $("income-capture-note").hidden = !consent;
  $("income-capture-note").textContent = t(missing ? "pdf.captureMissing" : "pdf.capture");
  if (consent && artifact.keepError)
    $("income-capture-note").textContent = t("pdf.keepWarning", {
      fehler: artifact.keepError,
      hinweis: $("income-capture-note").textContent,
    });
  $("pdf-preview-details").open = false;
  const native =
    !missing && canSharePdf(new File([blob], filename, { type: "application/pdf" }));
  $("pdf-share").hidden = !native;
  $("share-status").textContent = missing
    ? ""
    : native
      ? t("share.native")
      : t("share.fallback");
  showDialog("pdf-dialog");
  return native;
}

async function savePdfToFiles() {
  if (!pdfArtifact || nativeShareInFlight) return;
  const artifact = pdfArtifact,
    file = new File([artifact.blob], artifact.filename, { type: "application/pdf" });
  nativeShareInFlight = true;
  // "Weiter" does nothing while the share sheet is open; shown as off instead of ignoring the tap.
  $("pdf-share").disabled = $("pdf-next").disabled = true;
  try {
    // Invoke before the first await to retain Safari user activation. Only the file: with a title
    // or text, "In Dateien sichern" on iPadOS also stores that as an extra .txt file.
    await navigator.share({ files: [file] });
    if (pdfArtifact === artifact)
      $("share-status").textContent = t("share.done");
  } catch (error) {
    if (pdfArtifact === artifact)
      $("share-status").textContent =
        error.name === "AbortError"
          ? t("share.aborted")
          : t("share.failed");
  } finally {
    nativeShareInFlight = false;
    $("pdf-share").disabled = $("pdf-next").disabled = false;
  }
}
$("pdf-share").addEventListener("click", savePdfToFiles);
$("pdf-download").addEventListener("click", () => {
  $("share-status").textContent = t("share.download");
});
// Keeps the unconfirmed consent on this device until the owner confirms the filing.
// Until the PDF is stored (keptOk), leaving the page asks for confirmation; if storing fails, the
// thank-you screen and the owner's PDF dialog say so: the consent then exists only in memory.
function keepPending(artifact) {
  if (!artifact?.incomeEntry || !pendingStore) return;
  const failed = (message) => {
    artifact.keepError = message;
    if (pendingConsent === artifact && !$("completion-screen").hidden)
      $("completion-copy").textContent = t("completion.notKept");
    // Only refresh a dialog the unlocked owner already has open; never open it for the customer.
    if (pdfArtifact === artifact && $("pdf-dialog").open && adminAccess.isUnlocked())
      renderPdfArtifact(artifact);
  };
  try {
    artifact.kept = pendingStore
      .save({
        id: artifact.incomeEntry.id,
        filename: artifact.filename,
        pages: artifact.pages,
        income: artifact.incomeEntry,
        blob: artifact.blob,
      })
      .then((stored) => {
        artifact.keptOk = stored;
        if (!stored) failed(t("pending.pdfNotKept"));
        return stored;
      });
  } catch (error) {
    console.error("Offene Einwilligung nicht gesichert:", error);
    artifact.kept = Promise.resolve(false);
    failed(t("pending.notKept", { fehler: error.message }));
  }
}
async function restorePending() {
  let saved;
  try {
    // Every start: delete PDFs left without metadata (e.g. interrupted cleanup).
    await pendingStore.sweep().catch((error) => console.error("Aufräumen fehlgeschlagen:", error));
    saved = await pendingStore.load();
  } catch (error) {
    toast(error.message);
    return false;
  }
  if (!saved) return false;
  pendingConsent = {
    blob: saved.blob,
    filename: saved.filename,
    url: saved.blob ? URL.createObjectURL(saved.blob) : "",
    pages: saved.pages,
    isTest: false,
    isReport: false,
    reportTitle: "",
    incomeEntry: saved.income,
    confirmed: false,
    restored: true,
    readError: saved.readError ? saved.readError.message || String(saved.readError) : "",
  };
  consentIncomeId = saved.income.id;
  return true;
}
// Confirming is repeatable per consent: booking is idempotent, and the PDF is kept for the ZIP
// export after the entry exists (keep() checks it). Only then is the open consent removed and the
// next customer allowed; a failed step keeps everything and offers to try again, also after a restart.
let bookingInFlight = false;
function setBookingBusy(busy) {
  for (const id of ["pdf-next", "pdf-missing", "pdf-share", "pdf-retry-read"]) $(id).disabled = busy;
}
async function bookPendingConsent(pdfMissing) {
  const artifact = pdfArtifact;
  if (!artifact || artifact !== pendingConsent || artifact.confirmed || nativeShareInFlight || bookingInFlight) return;
  if (!adminAccess.isUnlocked()) {
    adminAccess.request(() => bookPendingConsent(pdfMissing));
    return;
  }
  bookingInFlight = true;
  setBookingBusy(true);
  try {
    try {
      if (!artifact.incomeEntry) throw Error(t("pending.entryMissing"));
      // A repeated confirmation never adds a second entry.
      incomeFeature.book(artifact.incomeEntry, { pdfMissing });
    } catch (error) {
      $("share-status").textContent = t("pending.bookFailed", { fehler: error.message });
      toast(t("pending.bookFailedToast"));
      return;
    }
    if (!pdfMissing && artifact.blob)
      try {
        await exportFeature.keep(artifact.incomeEntry.id, artifact.blob);
      } catch (error) {
        console.error("PDF nicht für den Export gespeichert:", error);
        if (pdfArtifact === artifact)
          $("share-status").textContent = t("pending.archiveFailed", { fehler: error.message || String(error) });
        toast(t("pending.archiveFailedToast"));
        return;
      }
    artifact.confirmed = true;
    // The metadata goes at once, so the next customer can start; the pending PDF is deleted once a
    // write still in progress has finished. If that fails, the start-up sweep removes it.
    pendingStore
      .clear(artifact.incomeEntry.id)
      .catch((error) => console.error("PDF-Kopie nicht entfernt, wird beim nächsten Start gelöscht:", error));
    resetCustomerForm();
    finishAdminLeave();
  } finally {
    bookingInFlight = false;
    setBookingBusy(false);
  }
}
// The PDF of the open consent could not be read after a restart: read it again.
async function retryPendingRead() {
  const artifact = pendingConsent;
  if (!artifact || artifact.blob || bookingInFlight) return;
  setBookingBusy(true);
  try {
    const saved = await pendingStore.load();
    if (pendingConsent !== artifact || saved?.income?.id !== artifact.incomeEntry?.id) return;
    artifact.readError = saved.readError ? saved.readError.message || String(saved.readError) : "";
    if (saved.blob) {
      artifact.blob = saved.blob;
      artifact.url = URL.createObjectURL(saved.blob);
    }
  } catch (error) {
    artifact.readError = error.message;
  } finally {
    setBookingBusy(false);
  }
  if (pdfArtifact === artifact) {
    renderPdfArtifact(artifact);
    if (!artifact.blob) $("share-status").textContent = t("pdf.readFailedAgain", { fehler: artifact.readError || "–" });
  }
}
// Used by the service-worker registration: an app update may take over only while nothing is in
// progress (empty customer form, no unconfirmed consent, no unsaved admin changes, no open dialog).
// What keeps a waiting app update from taking over; empty when the app is idle.
function updateBlockers() {
  const dialog = document.querySelector("dialog[open]");
  return [
    dirty && "form",
    pendingConsent && "consent",
    adminChanged() && "settings",
    incomeFeature?.hasUnsavedChanges() && "income",
    dialog && `dialog#${dialog.id}`,
  ].filter(Boolean);
}
window.inkformIdle = () => !updateBlockers().length;
// The new version took over while input was being made: the page stays; tell only the owner.
window.addEventListener("inkform-update-deferred", () => {
  if (adminOpen) toast(t("ipad.updateBusy"));
  showOfflineDetails().catch(() => {});
});
async function offlineDetails() {
  const worker = (w) => (w ? `${w.state} ${new URL(w.scriptURL).pathname}` : "–");
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => null);
  // Without HTTPS (plain http in the local network) the browser has no "caches" at all.
  const copies = await globalThis.caches?.keys().catch(() => []);
  return [
    ["ipad.detailAddress", location.href],
    ["ipad.detailController", worker(navigator.serviceWorker?.controller)],
    ["ipad.detailActive", worker(registration?.active)],
    ["ipad.detailWaiting", worker(registration?.waiting || registration?.installing)],
    ["ipad.detailCopies", (copies || []).filter((k) => k.startsWith("inkform-app-")).join(", ") || "–"],
    ["ipad.detailBlockers", updateBlockers().join(", ") || "–"],
    [
      "ipad.detailChecks",
      (window.inkformUpdateChecks?.() || [])
        .map(
          (c) =>
            `${new Date(c.at).toLocaleTimeString()} ${c.reason} ${c.online ? "online" : "offline"}${c.asked ? "" : " –"}`,
        )
        .join(" · ") || "–",
    ],
  ];
}
async function showOfflineDetails() {
  const box = document.querySelector("[data-offline-details]");
  if (!box) return;
  const rows = await offlineDetails();
  box.replaceChildren(
    ...rows.map(([key, value]) => {
      const row = document.createElement("div"),
        label = document.createElement("span"),
        text = document.createElement("strong");
      label.textContent = t(key);
      text.textContent = value;
      row.append(label, text);
      return row;
    }),
  );
}
$("pdf-next").addEventListener("click", () => bookPendingConsent(false));
$("pdf-missing").addEventListener("click", () => bookPendingConsent(true));
$("pdf-retry-read").addEventListener("click", retryPendingRead);
function runFilesTest() {
  if (!libraryAvailable()) {
    toast(t("filesTest.libraryMissing"));
    return;
  }
  const doc = createPdfDocument(window.jspdf.jsPDF, { unit: "mm", format: "a4" });
  doc.setFont(PDF_FONT, "bold");
  doc.setFontSize(22);
  doc.text(t("filesTest.title"), 20, 30);
  doc.setFont(PDF_FONT, "normal");
  doc.setFontSize(12);
  doc.text(t("filesTest.line1"), 20, 48);
  doc.text(t("filesTest.line2"), 20, 61);
  doc.text(t("filesTest.line3"), 20, 69);
  doc.setFontSize(10);
  doc.text(timeFormat(new Date()), 20, 88);
  const clock = new Date().toTimeString().slice(0, 8).replaceAll(":", "");
  presentPdfArtifact(doc.output("blob"), `${t("file.filesTest")}_${localDate()}_${clock}.pdf`, 1, {
    autoSave: true,
    isTest: true,
  });
}
// Texts are keys of the language files.
const ADMIN_PAGES = {
  ...(BLANK_EDITION && {
    setup: {
      label: "admin.page.setup.label",
      icon: "settings",
      title: "admin.page.setup.title",
      description: "admin.page.setup.description",
    },
  }),
  overview: {
    label: "admin.page.overview.label",
    icon: "grid",
    title: "admin.page.overview.title",
    description: "admin.page.overview.description",
  },
  studio: {
    label: "admin.page.studio.label",
    icon: "building",
    title: "admin.page.studio.title",
    description: "admin.page.studio.description",
  },
  content: {
    label: "admin.page.content.label",
    icon: "pen",
    title: "admin.page.content.title",
    description: "admin.page.content.description",
  },
  medical: {
    label: "admin.page.medical.label",
    icon: "heart",
    title: "admin.page.medical.title",
    description: "admin.page.medical.description",
  },
  legal: {
    label: "admin.page.legal.label",
    icon: "doc",
    title: "admin.page.legal.title",
    description: "admin.page.legal.description",
  },
  income: {
    label: "admin.page.income.label",
    icon: "doc",
    title: "admin.page.income.title",
    description: "admin.page.income.description",
  },
  export: {
    label: "admin.page.export.label",
    icon: "download",
    title: "admin.page.export.title",
    description: "admin.page.export.description",
  },
  backup: {
    label: "admin.page.backup.label",
    icon: "share",
    title: "admin.page.backup.title",
    description: "admin.page.backup.description",
  },
  retention: {
    label: "admin.page.retention.label",
    icon: "lock",
    title: "admin.page.retention.title",
    description: "admin.page.retention.description",
  },
  privacy: {
    label: "admin.page.privacy.label",
    icon: "lock",
    title: "admin.page.privacy.title",
    description: "admin.page.privacy.description",
  },
  languages: {
    label: "admin.page.languages.label",
    icon: "globe",
    title: "admin.page.languages.title",
    description: "admin.page.languages.description",
  },
  ipad: {
    label: "admin.page.ipad.label",
    icon: "tablet",
    title: "admin.page.ipad.title",
    description: "admin.page.ipad.description",
  },
};
// The sidebar in groups. "texts" stands for the four text pages, which share one entry and switch
// with tabs above the page; the setup shows only while it is not finished.
const ADMIN_NAV = [
  ["", ["setup", "overview"]],
  ["admin.group.daily", ["income", "export"]],
  ["admin.group.form", ["studio", "texts", "languages"]],
  ["admin.group.data", ["backup", "retention"]],
  ["admin.group.device", ["ipad"]],
];
let adminDraft = null,
  // The legal texts as they were when the owner ticked "legal texts reviewed"; a later edit needs a new tick.
  legalReviewSnapshot = null,
  adminPage = "overview",
  editLanguage = null,
  adminOpen = false,
  storageWorking = true;
const adminIcon = (name) =>
  /* HTML */ `<svg class="icon" aria-hidden="true"><use href="#i-${name}" /></svg>`;
function adminChanged() {
  return !!adminDraft && JSON.stringify(adminDraft) !== JSON.stringify(settings);
}
function getDraft(path) {
  return path.split(".").reduce((value, key) => value[key], adminDraft);
}
function adminField(
  path,
  label,
  { area = false, rows = 3, placeholder = "", help = "", type = "text", max = 3000, required = false } = {},
) {
  const id = "admin-" + path.replaceAll(".", "-"),
    value = escapeHtml(getDraft(path));
  return /* HTML */ `<div class="ad-field${area ? " full" : ""}">
    <label for="${id}">${escapeHtml(label)}${required ? '<span class="required" aria-hidden="true">*</span>' : ""}</label>${
      area
        ? /* HTML */ `<textarea
            id="${id}"
            data-config-path="${path}"${required ? ' aria-required="true"' : ""}
            rows="${rows}"
            maxlength="${max}"
            placeholder="${escapeHtml(placeholder)}"
          >
${value}</textarea>`
        : /* HTML */ `<input
            id="${id}"
            data-config-path="${path}"${required ? ' aria-required="true"' : ""}
            type="${type}"
            maxlength="${max}"
            value="${value}"
            placeholder="${escapeHtml(placeholder)}"
          />`
    }${help ? /* HTML */ `<small>${help}</small>` : ""}
  </div>`;
}
function languageSelect(id, codes, selected, auto = false) {
  return `<select id="${id}">${auto ? `<option value="${AUTO}"${selected === AUTO ? " selected" : ""}>${th("languages.autoOption")}</option>` : ""}${codes
    .map(
      (code) =>
        `<option value="${code}" lang="${code}"${code === selected ? " selected" : ""}>${escapeHtml(translator(code).name)}</option>`,
    )
    .join("")}</select>`;
}
// Only languages with every text of the form can be the studio language.
function studioLanguageField() {
  const complete = languageCodes().filter((code) => hasAllTexts(adminDraft, code));
  if (complete.length < 2) return "";
  return /* HTML */ `<div class="ad-field">
    <label for="locale-studio">${th("languages.studio")}</label
    >${languageSelect("locale-studio", complete, adminDraft.locale.studio)}<small>${th("languages.studioHelp")}</small>
  </div>`;
}
// The languages customers may switch to; in the assistant only when there is a choice.
// The built-in languages first, then the packs.
const orderedLanguages = () => [...languageCodes().filter(isBuiltinLanguage), ...languageCodes().filter((code) => !isBuiltinLanguage(code))];
function customerLanguageField(setup = false) {
  const locale = adminDraft.locale;
  if (setup && languageCodes().filter((code) => hasAllTexts(adminDraft, code)).length < 2) return "";
  const boxes = orderedLanguages()
    .map((code) => {
      const complete = hasAllTexts(adminDraft, code),
        stale = staleCount(adminDraft, code),
        draft = complete && !!adminDraft.translations[code]?.draft;
      return /* HTML */ `<label class="income-check"
        ><input
          type="checkbox"
          data-locale-customer="${code}"
          ${locale.customer.includes(code) ? "checked" : ""}
          ${code === locale.studio || !complete ? "disabled" : ""}
        />
        <span lang="${code}">${escapeHtml(translator(code).name)}</span>${complete ? "" : ` <small>${th("languages.missingTexts")}</small>`}${complete && stale ? ` <small>${th("translate.staleShort", { anzahl: stale })}</small>` : ""}${draft ? ` <small>${th("languages.draft")}</small>` : ""}</label
      >${
        draft
          ? `<label class="income-check"
          ><input type="checkbox" data-locale-reviewed="${code}" />
          <span>${th("languages.markReviewed", { sprache: translator(code).name })}</span></label
        >`
          : ""
      }`;
    })
    .join("");
  return /* HTML */ `<fieldset class="ad-field full">
    <legend>${th("languages.customer")}</legend>
    ${boxes}<small>${th("languages.customerHelp")}</small>
  </fieldset>`;
}
function languagePanel() {
  const locale = adminDraft.locale;
  const notes = locale.customer
    .filter((code) => code !== locale.content)
    .map((code) =>
      adminField(`locale.note.${code}`, t("languages.noteFor", { sprache: translator(code).name }), {
        max: 500,
        help: th("languages.noteHelp"),
      }),
    )
    .join("");
  return adminPanel(
    th("languages.title"),
    /* HTML */ `${staleNotice()}<p class="ad-section-copy">${th("languages.copy")}</p>
      <div class="ad-fields">
        ${studioLanguageField()}${customerLanguageField()}
        ${adminField("locale.currency", t("languages.currency"), { max: 3, help: th("languages.currencyHelp") })}${notes}
      </div>`,
  );
}
// Languages of the app texts (page "Sprachen"): built in, loaded as a pack, or added here and
// translated by the studio itself. Packs are saved at once, like logo and icon, not with the draft.
let translateCode = null,
  translateGroup = null,
  translateMissing = false;
// Languages offered for adding: the ones with a flag plus other widely written ones.
const ADD_LANGUAGES = [
  ...new Set([
    "en", "de", "fr", "it", "pt", "nl", "pl", "tr", "ru", "uk", "cs", "sk", "hu", "ro", "bg", "el", "hr", "sr", "sl", "bs",
    "mk", "sq", "da", "sv", "nb", "fi", "is", "et", "lv", "lt", "ga", "mt", "ka", "hy", "az", "kk", "uz", "he", "fa", "zh",
    "ja", "ko", "vi", "th", "id", "ms", "tl", "hi", "bn", "ur", "ne", "si", "km", "lo", "my", "mn", "am", "sw", "es", "ar",
    "ca", "eu", "gl", "cy", "lb", "af", "zu", "xh", "ta", "te", "mr", "gu", "kn", "ml", "pa", "ps", "ku", "so", "ha", "yo",
    "ig", "be", "tg", "ky", "tk", "eo", "fy", "gd", "br", "co", "rm",
  ]),
];
let regionCodes = null,
  regionLocale = null;
function regionList() {
  // Names and order follow the language of the admin area; a language switch draws the list anew.
  if (regionCodes && regionLocale === language().locale) return regionCodes;
  regionLocale = language().locale;
  const names = new Intl.DisplayNames([language().locale], { type: "region", fallback: "none" }),
    letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    list = [];
  for (const a of letters)
    for (const b of letters) {
      const code = a + b;
      if (["EU", "EZ", "UN", "QO", "ZZ"].includes(code)) continue;
      let name;
      try {
        name = names.of(code);
      } catch (_) {}
      if (name && name !== code) list.push([code, name]);
    }
  return (regionCodes = list.sort((x, y) => x[1].localeCompare(y[1], language().locale)));
}
function storePacks(next) {
  localStorage.setItem(PACKS_KEY, JSON.stringify(next));
  installedPacks = next;
  addLanguages(installedPacks);
}
const formTextsOf = (code) => JSON.stringify(Object.entries(installedPacks[code]?.texts ?? {}).filter(([key]) => isFormKey(key)));
// Every change of the installed packs goes through here: stored first (throws if that fails), then
// the saved settings, the admin draft, the admin language and the customer form follow what is
// there. A form whose language is gone, or whose form texts changed, is shown again in the language
// it then has; entries and health answers stay, declarations, photo choice and signature are asked
// for again (as when the customer switches the language).
function changePacks(next) {
  const formBefore = customerLanguage ? formTextsOf(customerLanguage) : "";
  storePacks(next);
  const prune = (locale) => {
    const customer = locale.customer.filter((code) => hasLanguage(code)),
      studioGone = !hasLanguage(locale.studio);
    if (!studioGone && customer.length === locale.customer.length) return false;
    if (studioGone) locale.studio = locale.content;
    locale.customer = [...new Set([locale.studio, ...customer])];
    return true;
  };
  const withForms = settingsBroken ? settings : withPackTranslations(settings, installedPacks);
  const formsAdded = withForms !== settings;
  if (formsAdded) settings = withForms;
  if (!settingsBroken && (prune(settings.locale) || formsAdded))
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {}
  if (adminDraft) {
    adminDraft = withPackTranslations(adminDraft, installedPacks);
    prune(adminDraft.locale);
  }
  const choice = operatorChoice();
  if (!hasLanguage(language().code) || (choice && choice !== AUTO && !hasLanguage(choice)))
    chooseOperatorLanguage(hasLanguage("en") ? "en" : BASE_LANGUAGE);
  if (!customerLanguage) return;
  const target = offeredLanguages(settings).includes(customerLanguage) ? customerLanguage : formStartLanguage();
  if (target !== customerLanguage || formTextsOf(target) !== formBefore) switchCustomerLanguage(target, true);
  else renderLanguageChoice();
}
// The ready-made packs of this app (sprachen/index.json on its own site): null until asked,
// "loading", "failed" (offline, or the single HTML file) or { code: { name } }.
let packIndex = null;
async function loadPackIndex() {
  packIndex = "loading";
  try {
    // Asked once per visit of the page; not at all when the device reports no connection.
    if (location.protocol === "file:" || navigator.onLine === false) throw Error("offline");
    const response = await fetch("sprachen/index.json", { cache: "no-cache" });
    if (!response.ok) throw Error(String(response.status));
    const listed = (await response.json())?.packs;
    if (!listed || typeof listed !== "object") throw Error("index");
    packIndex = Object.fromEntries(
      Object.entries(listed)
        .filter(([code, entry]) => PACK_CODE.test(code) && !isBuiltinLanguage(code) && typeof entry?.name === "string")
        .map(([code, entry]) => [code, { name: entry.name.slice(0, 80) }]),
    );
  } catch (_) {
    packIndex = "failed";
  }
  if (adminOpen && adminPage === "languages" && !translationImport && !translateCode) renderAdminSection();
}
function packIndexPanel() {
  if (packIndex === null) loadPackIndex();
  let body;
  if (packIndex === null || packIndex === "loading") body = `<p class="ad-preview-note">${th("packList.loading")}</p>`;
  else if (packIndex === "failed")
    body = `<p class="ad-preview-note">${th("packList.failed")}</p><div class="ad-actions-row"><button type="button" class="ad-button" data-admin-action="pack-index-reload">${th("packList.retry")}</button></div>`;
  else {
    const codes = Object.keys(packIndex).sort((a, b) => packIndex[a].name.localeCompare(packIndex[b].name, language().locale));
    body = codes.length
      ? `<div class="app-lang-list" data-pack-index>${codes
          .map((code) => {
            const own = !!installedPacks[code];
            return /* HTML */ `<div class="app-lang-row">
              <span class="app-lang-mark">${languageMark(code)}</span>
              <div class="app-lang-text"><strong lang="${code}">${escapeHtml(packIndex[code].name)}</strong><small>${th(own ? "packList.onDevice" : "packList.available")}</small></div>
              <div class="ad-actions-row">${
                own
                  ? `<button type="button" class="ad-button" data-compare-pack="${code}">${adminIcon("upload")}${th("packList.compare")}</button>`
                  : `<button type="button" class="ad-button primary" data-install-pack="${code}">${adminIcon("download")}${th("packList.install")}</button>`
              }</div>
            </div>`;
          })
          .join("")}</div>`
      : `<p class="ad-preview-note">${th("packList.none")}</p>`;
  }
  return adminPanel(th("packList.title"), `<p class="ad-section-copy">${th("packList.copy")}</p>${body}`);
}
// Installs a listed pack; for a language with an own translation on this device, its texts are
// compared in the preview of the translation file instead and taken over only after "Übernehmen".
let packBusy = false;
async function installListedPack(code) {
  if (packBusy) return;
  packBusy = true;
  try {
    const response = await fetch(`sprachen/${code}.json`, { cache: "no-cache" });
    if (!response.ok) throw Error(String(response.status));
    const raw = await response.json();
    if (installedPacks[code]) {
      translationImport = { ...readTranslationFile(raw, code, installedPacks[code]), file: `sprachen/${code}.json` };
      renderAdminSection();
      toPageTop();
      return;
    }
    if (Object.keys(installedPacks).length >= PACKS_MAX) throw Error(t("pack.tooMany", { anzahl: PACKS_MAX }));
    changePacks({ ...installedPacks, [code]: validatePack(code, raw) });
  } catch (error) {
    toast(t("packList.installFailed", { fehler: error.message }));
    return;
  } finally {
    packBusy = false;
  }
  renderAdminSection();
  toast(t("packList.installed", { sprache: translator(code).name }));
}
const shownName = (code) => {
  try {
    return new Intl.DisplayNames([language().locale], { type: "language" }).of(code) || code;
  } catch (_) {
    return code;
  }
};
// Where the language settings were before: one line pointing to the page "Sprachen".
function languagesHint() {
  return `<div class="ad-notice">${th("appLanguages.moved", {
    link: markup(`<button class="text-button inline-link" type="button" data-admin-page="languages">${th("admin.page.languages.label")} ${adminIcon("arrow")}</button>`),
  })}</div>`;
}
function languagesPage() {
  if (translationImport) return translationImportPage();
  if (translateCode && installedPacks[translateCode]) return appTranslationPage();
  translateCode = null;
  const rows = orderedLanguages()
    .map((code) => {
      const p = languageProgress(code),
        builtin = isBuiltinLanguage(code),
        state = builtin
          ? th("appLanguages.builtin")
          : th("appLanguages.progress", { form: p.form, formTotal: p.formTotal, admin: p.admin, adminTotal: p.adminTotal }) +
            (formReady(code) ? ` · ${th("appLanguages.ready")}` : "") +
            (p.unprintable.length ? ` · ${th("appLanguages.unprintable")}` : "");
      return /* HTML */ `<div class="app-lang-row">
        <span class="app-lang-mark">${languageMark(code)}</span>
        <div class="app-lang-text"><strong lang="${code}">${escapeHtml(translator(code).name)}</strong><small>${state}</small></div>
        <div class="ad-actions-row">${
          builtin
            ? ""
            : `<button type="button" class="ad-button primary" data-translate-app="${code}">${adminIcon("pen")}${th("appLanguages.translate")}</button>`
        }${
          code === adminDraft.locale.content
            ? ""
            : `<button type="button" class="ad-button" data-edit-texts="${code}">${adminIcon("doc")}${th("appLanguages.studioTexts")}</button>`
        }${builtin ? "" : `<button type="button" class="ad-button" data-remove-language="${code}">${adminIcon("trash")}${th("appLanguages.remove")}</button>`}</div>
      </div>`;
    })
    .join("");
  const options = ADD_LANGUAGES.map((code) => [code, shownName(code)])
    .sort((a, b) => a[1].localeCompare(b[1], language().locale))
    .map(([code, name]) => {
      const region = languageRegion(code),
        own = languageName(code);
      return `<option value="${code}">${region ? flagEmoji(region) + " " : ""}${escapeHtml(name)}${own && own !== name ? ` · ${escapeHtml(own)}` : ""}</option>`;
    })
    .join("");
  const regions = regionList()
    .map(([code, name]) => `<option value="${code}">${flagEmoji(code)} ${escapeHtml(name)}</option>`)
    .join("");
  return (
    adminPanel(
      th("languages.operatorTitle"),
      /* HTML */ `<div class="ad-fields">
        <div class="ad-field">
          <label for="operator-language">${th("languages.operator")}</label
          >${languageSelect("operator-language", languageCodes(), operatorChoice() === AUTO ? AUTO : operatorLanguage(), true)}<small
            >${th("languages.operatorHelp")}</small
          >
        </div>
      </div>`,
    ) +
    languagePanel() +
    adminPanel(th("appLanguages.listTitle"), `<p class="ad-section-copy">${th("appLanguages.listCopy")}</p><div class="app-lang-list">${rows}</div>`) +
    packIndexPanel() +
    adminPanel(
      th("appLanguages.addTitle"),
      /* HTML */ `<p class="ad-section-copy">${th("appLanguages.addCopy")}</p>
        <div class="ad-fields">
          <div class="ad-field">
            <label for="add-language">${th("appLanguages.language")}</label><select id="add-language">${options}</select>
          </div>
          <div class="ad-field">
            <label for="add-region">${th("appLanguages.region")}</label
            ><select id="add-region"><option value="">${th("appLanguages.regionAuto")}</option>${regions}</select
            ><small>${th("appLanguages.regionHelp")}</small>
          </div>
        </div>
        <div class="ad-actions-row">
          <button type="button" class="ad-button primary" data-admin-action="language-add">${adminIcon("plus")}${th("appLanguages.add")}</button
          ><button type="button" class="ad-button" data-admin-action="translation-upload">${adminIcon("upload")}${th("translationFile.upload")}</button>
        </div>
        <p class="ad-preview-note">${th("translationFile.uploadCopy")}</p>`,
    )
  );
}
function addAppLanguage() {
  const lang = $("add-language").value,
    region = $("add-region").value,
    code = region && region !== languageRegion(lang) ? `${lang}-${region}` : lang;
  if (hasLanguage(code)) {
    toast(t("appLanguages.exists", { sprache: translator(code).name }));
    return;
  }
  try {
    if (Object.keys(installedPacks).length >= PACKS_MAX) throw Error(t("pack.tooMany", { anzahl: PACKS_MAX }));
    changePacks({ ...installedPacks, [code]: validatePack(code, newPack(code)) });
  } catch (error) {
    toast(t("appLanguages.failed", { fehler: error.message }));
    return;
  }
  translateCode = code;
  translateGroup = null;
  translateMissing = false;
  renderAdminSection();
  toPageTop();
  toast(t("appLanguages.added", { sprache: translator(code).name }));
}
async function removeAppLanguage(code) {
  const name = translator(code).name;
  if (code === settings.locale.content) {
    toast(t("appLanguages.contentLanguage"));
    return;
  }
  if (!(await askConfirm({ title: t("appLanguages.removeTitle", { sprache: name }), text: t("appLanguages.removeCopy"), confirm: t("appLanguages.remove") })))
    return;
  const next = { ...installedPacks };
  delete next[code];
  if (translateCode === code) translateCode = null;
  if (editLanguage === code) editLanguage = null;
  try {
    changePacks(next);
  } catch (error) {
    toast(t("appLanguages.failed", { fehler: error.message }));
    return;
  }
  renderAdminSection();
  toast(t("appLanguages.removed", { sprache: name }));
}
// The keys of the app grouped by their first part, the texts of the form first.
function translateGroups() {
  const groups = new Map();
  for (const key of baseKeys()) {
    const id = `${isFormKey(key) ? "f" : "a"}:${key.split(".")[0]}`;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(key);
  }
  return [...groups].sort((x, y) => (x[0][0] === y[0][0] ? 0 : x[0][0] === "f" ? -1 : 1));
}
const sourceText = (value) => (typeof value === "string" ? value : Object.entries(value).map(([form, text]) => `${form}: ${text}`).join("\n"));
const appTextId = (key, form) => `app-tr-${key.replaceAll(".", "-")}${form ? "-" + form : ""}`;
function translateProgress(code) {
  const p = languageProgress(code),
    name = translator(code).name;
  let note = "";
  if (p.unprintable.length) note = `<div class="ad-notice review">${th("appLanguages.unprintableNote")}</div>`;
  else if (p.form === p.formTotal) note = `<div class="ad-notice">${th("appLanguages.readyNote", { sprache: name })}</div>`;
  return `<p><strong>${th("appLanguages.progress", { form: p.form, formTotal: p.formTotal, admin: p.admin, adminTotal: p.adminTotal })}</strong></p>${note}`;
}
function appTranslationPage() {
  const code = translateCode,
    pack = installedPacks[code],
    groups = translateGroups(),
    has = (key) => Object.hasOwn(pack.texts, key);
  if (!groups.some(([id]) => id === translateGroup)) translateGroup = (groups.find(([, keys]) => keys.some((k) => !has(k))) ?? groups[0])[0];
  const keys = groups.find(([id]) => id === translateGroup)[1],
    shown = translateMissing ? keys.filter((k) => !has(k)) : keys,
    base = builtinLanguage(BASE_LANGUAGE).texts,
    english = builtinLanguage("en")?.texts ?? {},
    forms = pluralForms(pack.locale),
    form = translateGroup.startsWith("f:");
  const options = groups
    .map(([id, list]) => {
      const done = list.filter(has).length;
      return `<option value="${id}"${id === translateGroup ? " selected" : ""}>${th(id.startsWith("f:") ? "appLanguages.formGroup" : "appLanguages.adminGroup")} · ${id.slice(2)} (${done}/${list.length})</option>`;
    })
    .join("");
  const rows = shown
    .map((key) => {
      const model = base[key],
        own = pack.texts[key],
        inputs = (typeof model === "string" ? [null] : forms)
          .map((plural) => {
            const value = plural ? (own?.[plural] ?? "") : (own ?? "");
            return `${plural ? `<label class="app-tr-form" for="${appTextId(key, plural)}">${th("appLanguages.pluralForm", { form: plural })}</label>` : ""}<textarea id="${appTextId(key, plural)}" data-app-text="${key}" data-app-form="${plural ?? ""}" lang="${code}" dir="${pack.dir}" rows="${Math.min(8, Math.max(2, Math.ceil(sourceText(model).length / 70)))}">${escapeHtml(value)}</textarea>`;
          })
          .join("");
      return /* HTML */ `<div class="ad-field full app-tr${has(key) ? "" : " missing"}" data-app-key="${key}">
        <label for="${appTextId(key, typeof model === "string" ? null : forms[0])}"><code>${key}</code></label>
        <div class="app-tr-source"><p lang="de">${escapeHtml(sourceText(model))}</p>${english[key] ? `<p lang="en">${escapeHtml(sourceText(english[key]))}</p>` : ""}</div>
        ${inputs}
        <p class="ad-field-error" role="alert" hidden></p>
      </div>`;
    })
    .join("");
  return (
    /* HTML */ `<div class="ad-actions-row app-tr-back"><button type="button" class="ad-button" data-admin-action="translate-back">${th("appLanguages.back")}</button
      ><button type="button" class="ad-button" data-admin-action="translation-download">${adminIcon("download")}${th("translationFile.download")}</button
      ><button type="button" class="ad-button" data-admin-action="translation-upload">${adminIcon("upload")}${th("translationFile.upload")}</button></div>
      <p class="ad-preview-note app-tr-filenote">${th("translationFile.copy")}</p>` +
    adminPanel(
      th("appLanguages.editTitle", { sprache: pack.name }),
      /* HTML */ `<div class="ad-fields">
          <div class="ad-field">
            <label for="app-tr-name">${th("appLanguages.name")}</label
            ><input id="app-tr-name" type="text" maxlength="80" lang="${code}" dir="${pack.dir}" value="${escapeHtml(pack.name)}" />
          </div>
        </div>
        <div id="app-tr-progress">${translateProgress(code)}</div>`,
    ) +
    adminPanel(
      th("appLanguages.texts"),
      /* HTML */ `<div class="ad-fields">
          <div class="ad-field">
            <label for="app-tr-group">${th("appLanguages.group")}</label><select id="app-tr-group">${options}</select>
          </div>
          <label class="income-check"><input type="checkbox" id="app-tr-missing" ${translateMissing ? "checked" : ""} /><span>${th("appLanguages.onlyMissing")}</span></label>
        </div>
        <p class="ad-section-copy">${th(form ? "appLanguages.formHelp" : "appLanguages.adminHelp")}</p>
        ${typeof base[keys[0]] === "string" && !keys.some((k) => typeof base[k] !== "string") ? "" : `<p class="ad-preview-note">${th("appLanguages.pluralHelp")}</p>`}
        <div class="ad-fields">${rows || `<p class="ad-section-copy">${th("appLanguages.allDone")}</p>`}</div>`,
    )
  );
}
// One text written in the editor: checked like a pack text, saved at once; empty removes it.
function saveAppText(key) {
  const code = translateCode,
    pack = installedPacks[code],
    box = document.querySelector(`[data-app-key="${CSS.escape(key)}"]`),
    model = builtinLanguage(BASE_LANGUAGE).texts[key],
    error = box.querySelector(".ad-field-error");
  const fields = [...box.querySelectorAll("textarea[data-app-text]")],
    values = fields.map((el) => [el.dataset.appForm, el.value.normalize("NFC").trim()]);
  let value;
  if (values.every(([, v]) => !v)) value = undefined;
  else value = typeof model === "string" ? values[0][1] : Object.fromEntries(values);
  const problem = value === undefined ? null : packTextProblem(value, model, pluralForms(pack.locale));
  error.hidden = !problem;
  fields.forEach((el) => el.toggleAttribute("aria-invalid", !!problem));
  if (problem) {
    const placeholders = [...new Set(sourceText(model).match(/\{\w+\}/g) ?? [])].join(" ");
    const message = {
      empty: "appLanguages.problem.empty",
      form: "appLanguages.problem.form",
      long: "appLanguages.problem.long",
      markup: "appLanguages.problem.markup",
      placeholders: "appLanguages.problem.placeholders",
      plural: "appLanguages.problem.plural",
    }[problem];
    error.textContent = t(message, { platzhalter: placeholders || "–", max: PACK_TEXT_MAX });
    return;
  }
  const texts = { ...pack.texts };
  if (value === undefined) delete texts[key];
  else texts[key] = value;
  try {
    changePacks({ ...installedPacks, [code]: { ...pack, texts } });
  } catch (err) {
    error.hidden = false;
    error.textContent = t("appLanguages.failed", { fehler: err.message });
    return;
  }
  box.classList.toggle("missing", value === undefined);
  $("app-tr-progress").innerHTML = translateProgress(code);
  const option = $("app-tr-group").selectedOptions[0],
    list = translateGroups().find(([id]) => id === translateGroup)[1];
  option.textContent = option.textContent.replace(/\(\d+\/\d+\)$/, `(${list.filter((k) => Object.hasOwn(texts, k)).length}/${list.length})`);
}
function renameAppLanguage(input) {
  const pack = installedPacks[translateCode],
    name = input.value.normalize("NFC").trim();
  if (!name || name.length > 80) {
    input.value = pack.name;
    return;
  }
  try {
    changePacks({ ...installedPacks, [translateCode]: { ...pack, name } });
  } catch (error) {
    input.value = pack.name;
    toast(error.message);
    return;
  }
  renderAdminSection();
}
// Translation file (see translationFile in languages.js): download for one language, upload with a
// preview of what it changes; nothing is written before "Übernehmen".
let translationImport = null;
const translationPicker = document.createElement("input");
translationPicker.type = "file";
translationPicker.accept = ".json,application/json";
translationPicker.hidden = true;
translationPicker.id = "translation-file";
document.body.append(translationPicker);
let translationTarget = null;
function downloadTranslation() {
  const code = translateCode,
    pack = installedPacks[code];
  const file = new File([JSON.stringify(translationFile(code, pack, t("translationFile.note")), null, 2)], `${fileStamp()}_${t("file.translation")}_${code}.json`, {
    type: "application/json",
  });
  saveFile(file).catch((error) => {
    if (error?.name !== "AbortError") toast(error.message);
  });
}
translationPicker.addEventListener("change", async () => {
  const file = translationPicker.files[0];
  translationPicker.value = "";
  if (!file) return;
  try {
    if (file.size > STUDIO_MAX_BYTES) throw Error(t("import.tooLarge"));
    let value;
    try {
      value = JSON.parse(await file.text());
    } catch (_) {
      throw Error(t("import.badJson"));
    }
    const named = translationTarget ?? (typeof value?.code === "string" ? value.code : null);
    const result = readTranslationFile(value, translationTarget, named ? (installedPacks[named] ?? null) : null);
    if (result.isNew && Object.keys(installedPacks).length >= PACKS_MAX) throw Error(t("pack.tooMany", { anzahl: PACKS_MAX }));
    translationImport = { ...result, file: file.name };
    adminPage = "languages";
  } catch (error) {
    toast(t("translationFile.failed", { fehler: error.message }));
    return;
  }
  renderAdminSection();
  toPageTop();
});
function chooseTranslationFile(target) {
  translationTarget = target;
  translationPicker.click();
}
const shortText = (value) => {
  const text = typeof value === "string" ? value : Object.values(value ?? {}).join(" / ");
  return text.length > 140 ? text.slice(0, 139) + "…" : text;
};
function translationImportPage() {
  const r = translationImport,
    name = r.pack.name,
    reasons = {
      empty: "appLanguages.problem.empty",
      form: "appLanguages.problem.form",
      long: "appLanguages.problem.long",
      markup: "appLanguages.problem.markup",
      placeholders: "appLanguages.problem.placeholders",
      plural: "appLanguages.problem.plural",
    },
    base = builtinLanguage(BASE_LANGUAGE).texts,
    count = r.added.length + r.changed.length;
  const list = (items, render) =>
    items.length
      ? `<ul class="tr-import-list">${items.slice(0, 30).map(render).join("")}${items.length > 30 ? `<li>${th("translationFile.more", { anzahl: items.length - 30 })}</li>` : ""}</ul>`
      : "";
  const changed = list(
    r.changed,
    ({ key, before, after }) =>
      `<li><code>${key}</code><span class="tr-import-before" lang="${r.code}">${escapeHtml(shortText(before))}</span><span lang="${r.code}">${escapeHtml(shortText(after))}</span></li>`,
  );
  const refused = list(r.refused, ({ key, problem }) => {
    const placeholders = [...new Set(JSON.stringify(base[key]).match(/\{\w+\}/g) ?? [])].join(" ");
    return `<li><code>${key}</code><span>${th(reasons[problem], { platzhalter: placeholders || "–", max: PACK_TEXT_MAX })}</span></li>`;
  });
  return adminPanel(
    th("translationFile.previewTitle", { sprache: name }),
    /* HTML */ `<p class="ad-section-copy">${th(r.isNew ? "translationFile.previewNew" : "translationFile.previewCopy", { datei: r.file, sprache: name })}</p>
      <dl class="tr-import-stats">
        <div><dt>${th("translationFile.added")}</dt><dd>${r.added.length}</dd></div>
        <div><dt>${th("translationFile.changed")}</dt><dd>${r.changed.length}</dd></div>
        <div><dt>${th("translationFile.same")}</dt><dd>${r.same}</dd></div>
        <div${r.refused.length ? ' class="refused"' : ""}><dt>${th("translationFile.refused")}</dt><dd>${r.refused.length}</dd></div>
      </dl>
      ${r.unknown ? `<p class="ad-preview-note">${th("translationFile.unknown", { anzahl: r.unknown })}</p>` : ""}
      ${changed ? `<h3 class="tr-import-heading">${th("translationFile.changedTitle")}</h3>${changed}` : ""}
      ${refused ? `<div class="ad-notice review"><p><b>${th("translationFile.refusedTitle")}</b></p>${refused}</div>` : ""}
      <p class="ad-preview-note">${th("translationFile.emptyKept")}</p>
      <div class="ad-actions-row">
        <button type="button" class="ad-button primary" data-admin-action="translation-apply" ${count || r.isNew ? "" : "disabled"}>${adminIcon("check")}${th("translationFile.apply", { anzahl: count })}</button
        ><button type="button" class="ad-button" data-admin-action="translation-cancel">${th("common.cancel")}</button>
      </div>`,
  );
}
function applyTranslationImport() {
  const r = translationImport,
    count = r.added.length + r.changed.length;
  try {
    changePacks({ ...installedPacks, [r.code]: validatePack(r.code, r.pack) });
  } catch (error) {
    toast(t("appLanguages.failed", { fehler: error.message }));
    return;
  }
  translationImport = null;
  translateCode = r.code;
  translateGroup = null;
  renderAdminSection();
  toPageTop();
  toast(t("translationFile.applied", { anzahl: count, sprache: r.pack.name }));
}
function legalReviewedNotice(noticeKey) {
  const checked = !!adminDraft.legalReviewed;
  return /* HTML */ `<div class="ad-notice${checked ? "" : " review"}">
    <p style="margin:0 0 10px">${checked ? th("editor.legalReviewedDone") : th(noticeKey)}</p>
    <label class="income-check" style="margin:0"><input type="checkbox" id="legal-reviewed" data-legal-reviewed ${checked ? "checked" : ""} /> <span>${th("editor.legalReviewedLabel")}</span></label>
  </div>`;
}
function adminPanel(title, content, note = "") {
  return /* HTML */ `<section class="ad-panel">
    <div class="ad-panel-header">
      <h2>${title}</h2>
      ${note ? /* HTML */ `<small>${note}</small>` : ""}
    </div>
    <div class="ad-panel-body">${content}</div>
  </section>`;
}
function adminPreview() {
  const a = adminDraft.app;
  return /* HTML */ `<aside class="ad-preview-sticky">
    ${adminPanel(
      th("preview.title"),
      /* HTML */ `<div class="ad-preview">
          <div class="ad-preview-brand">
            <img
              class="studio-logo"
              src="${document.querySelector(".studio-logo").src}"
              alt="%%logoAlt%%"
              width="48"
              height="48"
            /><span data-preview="brand">${escapeHtml(a.brand)}</span>
          </div>
          <div class="ad-preview-kicker" data-preview="eyebrow">${escapeHtml(a.eyebrow)}</div>
          <h3 data-preview="headline">${escapeHtml(a.headline)}</h3>
          <p data-preview="description">${escapeHtml(a.description)}</p>
          <div class="ad-preview-field">${th("personal.firstName")}</div>
          <div class="ad-preview-field">${th("personal.lastName")}</div>
          <div class="ad-preview-field">${th("personal.birthDate")}</div>
          <div class="ad-preview-field" data-preview="defaultArtist">
            ${escapeHtml(a.defaultArtist || t("preview.artist"))}
          </div>
          <div class="ad-preview-button">${th("preview.button")} ${adminIcon("arrow")}</div>
        </div>
        <p class="ad-preview-note">${th("preview.note")}</p>`,
      th("preview.draft"),
    )}
    <div class="ad-notice review">
      <strong>${th("preview.legalTitle")}</strong><br />${th("preview.legalText")}
    </div>
  </aside>`;
}
function shortcuts() {
  return [
    ["studio", "building", th("admin.page.studio.label"), th("shortcut.studio")],
    ["content", "pen", th("admin.page.content.label"), th("shortcut.content")],
    ["medical", "heart", th("admin.page.medical.label"), th("shortcut.medical", { anzahl: adminDraft.medical.length })],
    ["legal", "doc", th("admin.page.legal.label"), th("shortcut.legal")],
    ["privacy", "lock", th("admin.page.privacy.title"), th("shortcut.privacy")],
  ]
    .map(
      ([page, icon, title, note]) =>
        /* HTML */ `<button class="ad-shortcut" type="button" data-admin-page="${page}">
          <span class="ad-shortcut-icon">${adminIcon(icon)}</span
          ><span><strong>${title}</strong><small>${note}</small></span
          >${adminIcon("arrow")}
        </button>`,
    )
    .join("");
}
// Overview: reminders about data that should not stay on the device unnoticed.
function privacyReminders() {
  const notes = [],
    buttons = [];
  // Only the storage reads may fail (blocked or damaged storage); then there is simply no reminder.
  let pending = null;
  try {
    pending = pendingStore?.read() ?? null;
  } catch (_) {}
  const age = pending ? daysBetween(pending.savedAt) : 0;
  if (pending && age >= PENDING_REMINDER_DAYS && pendingConsent && !pendingConsent.confirmed) {
    notes.push(t("reminder.pending", { anzahl: age }));
    buttons.push(`<button class="ad-button primary" type="button" data-admin-action="pending">${th("reminder.pendingButton")}</button>`);
  }
  let pdfYears = null,
    records = [];
  try {
    ({ pdfYears } = readRetention(localStorage));
    records = incomeFeature.list();
  } catch (_) {}
  const open = dueForPdfDeletion(records, pdfYears, localDate()).length;
  if (open) {
    notes.push(t("reminder.retention", { anzahl: open }));
    buttons.push(`<button class="ad-button" type="button" data-admin-page="retention">${th("reminder.retentionButton")}</button>`);
  }
  const backup = backupState();
  if (records.length && (backup.age === null || backup.age >= backup.days)) {
    notes.push(
      backup.age === null ? t("reminder.noBackup") : t("reminder.backupAge", { anzahl: backup.age }),
    );
    buttons.push(`<button class="ad-button" type="button" data-admin-action="backup-create">${th("reminder.backupButton")}</button>`);
  }
  let log = [];
  try {
    log = readExportLog(localStorage);
  } catch (_) {}
  const months = exportFeature.unexportedMonths(log);
  if (months.length) {
    const name = (month) => language().date(`${month}-15`, { month: "long", year: "numeric" });
    notes.push(t("reminder.unexported", { monate: months.map(name).join(", ") }));
    buttons.push(`<button class="ad-button" type="button" data-admin-page="export">${th("reminder.exportButton")}</button>`);
  }
  return notes.length
    ? `<div class="ad-notice ad-reminder" role="status">${notes.map((n) => `<p>${escapeHtml(n)}</p>`).join("")}<div class="ad-actions-row">${buttons.join("")}</div></div>`
    : "";
}
function backupState() {
  let last = null,
    days = 7;
  try {
    last = localStorage.getItem(LAST_BACKUP_KEY);
    days = readBackupDays(localStorage);
  } catch (_) {}
  return { age: last ? daysBetween(last) : null, today: !!last && localDate(new Date(last)) === localDate(), days };
}
let preparedBackup = null;
// "iPad & Einstellungen": settings of this device, the PIN and the original template.
function deviceSettings() {
  return `${adminPanel(
    th("appearance.title"),
    /* HTML */ `<p class="ad-section-copy">${th("appearance.copy")}</p>
      <div class="ad-theme-options">
        <button class="ad-theme-card" data-set-theme="light" type="button">
          <span class="ad-theme-swatch light"></span><strong>${th("theme.light")}</strong
          ><small>${th("appearance.lightNote")}</small></button
        ><button class="ad-theme-card" data-set-theme="dark" type="button">
          <span class="ad-theme-swatch dark"></span><strong>${th("theme.dark")}</strong
          ><small>${th("appearance.darkNote")}</small>
        </button>
      </div>`,
  )}${pinPanel()}${adminPanel(
    th("appearance.defaults"),
    /* HTML */ `<div class="ad-reset-row">
      <div>
        <strong>${th("appearance.defaultsTitle")}</strong>
        <p>${th("appearance.defaultsCopy")}</p>
      </div>
      <button class="ad-button danger" type="button" data-admin-action="defaults">
        ${adminIcon("reset")}${th("appearance.defaultsButton")}
      </button>
    </div>`,
  )}<div class="ad-notice">${th("appearance.pinNotice")}</div>`;
}
function textTabs() {
  return `<nav class="ad-tabs" aria-label="${th("admin.nav.texts")}">${TEXT_PAGES.map(
    (id) => `<button type="button" data-admin-page="${id}"${id === adminPage ? ' aria-current="page"' : ""}>${th(ADMIN_PAGES[id].label)}</button>`,
  ).join("")}</nav>`;
}
// PIN change: the current PIN is asked again, wrong ones count as failures.
function pinPanel() {
  const field = (id, label) =>
    `<div class="ad-field"><label for="${id}">${th(label)}</label><input id="${id}" type="password" inputmode="numeric" autocomplete="off" maxlength="12" required></div>`;
  return adminPanel(
    th("pin.changeTitle"),
    `<form id="pin-change-form" novalidate><p class="ad-section-copy">${th("pin.changeCopy")}</p>
    <div class="ad-fields">${field("pin-current", "pin.current")}${field("pin-new", "pin.new")}${field("pin-new-repeat", "pin.newRepeat")}</div>
    <p class="setup-error" id="pin-change-error" role="alert" hidden></p><p class="ad-preview-note" id="pin-change-status" role="status"></p>
    <div class="ad-actions-row"><button class="ad-button primary" type="submit">${th("pin.change")}</button></div></form>`,
  );
}
$("admin-app").addEventListener("submit", async (event) => {
  if (event.target.id !== "pin-change-form") return;
  event.preventDefault();
  const form = event.target,
    error = $("pin-change-error"),
    button = form.querySelector("button");
  if (button.disabled) return;
  button.disabled = true;
  error.hidden = true;
  $("pin-change-status").textContent = "";
  try {
    await adminAccess.changePin($("pin-current").value, $("pin-new").value, $("pin-new-repeat").value);
    form.reset();
    $("pin-change-status").textContent = t("pin.changed");
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
});
// Reset on "Aufbewahren & Löschen": everything of this app on this device, except the cached app.
function resetPanel() {
  return `<section class="ad-panel ad-danger-zone"><div class="ad-panel-header"><h2>${th("appReset.title")}</h2></div><div class="ad-panel-body">
    <p class="ad-section-copy">${th("appReset.copy")}</p>
    <div class="ad-actions-row"><button class="ad-button danger" type="button" data-admin-action="reset-open">${adminIcon("trash")}${th("appReset.button")}</button></div>
  </div></section>`;
}
let resetting = false;
const resetWord = () => t("appReset.word");
function openReset() {
  $("app-reset-word").value = "";
  $("app-reset-confirm").disabled = true;
  $("app-reset-error").hidden = true;
  $("app-reset-word-label").textContent = t("appReset.wordLabel", { wort: resetWord() });
  showDialog("app-reset-dialog");
}
$("app-reset-word").addEventListener("input", (event) => {
  $("app-reset-confirm").disabled = event.target.value.trim().toLocaleUpperCase() !== resetWord().toLocaleUpperCase();
});
$("app-reset-backup").addEventListener("click", () => {
  $("app-reset-dialog").close();
  openAdminAuthorized("backup");
});
const deleteDatabase = (name) =>
  new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return resolve();
    const request = indexedDB.deleteDatabase(name);
    let wait = null;
    request.onsuccess = () => {
      clearTimeout(wait);
      resolve();
    };
    request.onerror = () => {
      clearTimeout(wait);
      reject(request.error);
    };
    // Another window still holds the database: say so instead of waiting without end.
    request.onblocked = () => (wait = setTimeout(() => reject(Error(t("appReset.blocked"))), 3000));
  });
// Files first: if one cannot be deleted, settings, entries and PIN are still there.
async function resetApp() {
  if (!adminAccess.isUnlocked() || $("app-reset-confirm").disabled) return;
  $("app-reset-confirm").disabled = true;
  try {
    for (const name of [ARCHIVE_DB, LOGO_DB, "inkform-pending"]) await deleteDatabase(name);
    for (const storage of [localStorage, sessionStorage])
      for (const key of Object.keys(storage)) if (key.startsWith("inkform.")) storage.removeItem(key);
  } catch (error) {
    $("app-reset-error").textContent = t("appReset.failed", { fehler: error.message });
    $("app-reset-error").hidden = false;
    $("app-reset-confirm").disabled = false;
    return;
  }
  resetting = true;
  location.reload();
}
$("app-reset-confirm").addEventListener("click", resetApp);
function backupStatus() {
  const { age, today, days } = backupState();
  const text =
    age === null
      ? t("backup.none")
      : today && age < days
        ? t("backup.ageToday")
        : t(age >= days ? "backup.ageDue" : "backup.age", { anzahl: age });
  return `<p class="ad-section-copy${age === null || age >= days ? " ad-warn" : ""}">${escapeHtml(text)}</p>`;
}
// Overview: only the state, the work is done on "Sichern & Wiederherstellen".
function backupStatusPanel() {
  return adminPanel(
    th("backup.title"),
    `${backupStatus()}<div class="ad-actions-row"><button class="ad-button" type="button" data-admin-page="backup">${adminIcon("share")}${th("backup.open")}</button></div>`,
  );
}
function backupPanel() {
  const { days } = backupState();
  return adminPanel(
    th("backup.title"),
    `${backupStatus()}
    <p class="ad-section-copy">${th("backup.copy")}</p>
    <div class="income-filters"><label>${th("backup.interval")}<select id="backup-interval">${BACKUP_INTERVALS.map((d) => `<option value="${d}"${d === days ? " selected" : ""}>${th("backup.days", { anzahl: d })}</option>`).join("")}</select></label></div>
    <div class="backup-flow" id="backup-flow">
      <div class="ad-actions-row" data-backup-start><button class="ad-button primary" type="button" data-admin-action="backup-create">${adminIcon("download")}<span>${th("backup.create")}</span></button></div>
      <div class="backup-ready" data-backup-ready hidden>
        <strong id="backup-summary"></strong>
        <button class="ad-button primary" type="button" data-admin-action="backup-save">${adminIcon("share")}${th("backup.save")}</button>
        <p>${th("backup.saveHint")}</p>
      </div>
      <p class="ad-preview-note" id="backup-note" role="status"></p>
    </div>`,
  );
}
// One file picker for every kind of file; the app tells which one it is before anything changes.
function restorePanel() {
  return adminPanel(
    th("backup.restoreTitle"),
    `<p class="ad-section-copy">${th("backup.restoreCopy")}</p>
    <div class="ad-actions-row"><button class="ad-button primary" type="button" data-admin-action="backup-restore">${adminIcon("upload")}${th("backup.restore")}</button></div>
    <p class="setup-error" id="restore-error" role="alert" hidden></p>`,
  );
}
const BACKUP_WARN_BYTES = 150 * 1024 * 1024;
async function createBackup() {
  const note = $("backup-note"),
    start = document.querySelector("[data-backup-start] button"),
    ready = document.querySelector("[data-backup-ready]");
  preparedBackup = null;
  ready.hidden = true;
  note.textContent = "";
  // Without readable settings it would hold the fallback texts instead of the studio's.
  if (settingsBroken) {
    note.textContent = t("settingsLocked.noExport");
    return;
  }
  // The backup holds the saved state only; open edits would be missing without notice.
  if (adminChanged()) {
    note.textContent = t("backup.unsaved");
    return;
  }
  start.disabled = true;
  start.querySelector("span").textContent = t("backup.creating");
  $("backup-flow").scrollIntoView({ behavior: "instant", block: "nearest" });
  try {
    // PDFs first: entries and the list are read afterwards, so a copy deleted meanwhile is marked.
    // The whole backup is built in memory; a very large one can fail on the iPad, so the owner is
    // asked first. The question ends the tap, the share sheet then needs the second button.
    const bytes = await exportFeature.copyBytes();
    if (
      bytes >= BACKUP_WARN_BYTES &&
      (!(await askConfirm({
        title: t("ask.backupLarge.title"),
        text: t("ask.backupLarge.copy", { groesse: formatSize(bytes) }),
        confirm: t("backup.create"),
        danger: false,
      })) ||
        !adminAccess.isUnlocked())
    )
      return;
    const pdfs = await exportFeature.pdfs(),
      backup = createFullBackup({
        settings,
        theme: document.documentElement.dataset.theme,
        logo: (await storedLogo()) ?? (await loadBuiltInLogo()),
        icon: (await storedIcon()) ?? (await builtInIcon()),
        retention: readRetention(localStorage),
        backupDays: readBackupDays(localStorage),
        packs: installedPacks,
        exports: readExportLog(localStorage),
        pdfs,
        records: incomeFeature.list(),
        removed: readRemovedIds(localStorage),
      });
    preparedBackup = new File([JSON.stringify(backup)], `${fileStamp(new Date(backup.createdAt))}_${t("file.backup")}.json`, { type: "application/json" });
    $("backup-summary").textContent = t("backup.ready", {
      eintraege: backup.income.records.length,
      pdfs: backup.pdfs.length,
      groesse: formatSize(preparedBackup.size),
    });
    start.parentElement.hidden = true;
    ready.hidden = false;
    // Safari opens the share sheet only within a tap: if the backup was ready while the tap still
    // counts, it opens at once; otherwise the owner taps „Jetzt in Dateien sichern“.
    if (navigator.userActivation?.isActive) saveBackup();
    else ready.querySelector("button").focus();
  } catch (error) {
    note.textContent = t("backup.failed", { fehler: error.message });
  } finally {
    start.disabled = false;
    start.querySelector("span").textContent = t("backup.create");
  }
}
// A second tap while the share sheet opens would start a second one; it is refused and would show
// "failed" although the first one goes through.
let backupSaving = false;
function saveBackup() {
  const file = preparedBackup;
  if (!file || backupSaving) return;
  backupSaving = true;
  const button = document.querySelector('[data-admin-action="backup-save"]');
  if (button) button.disabled = true;
  const done = () => {
    backupSaving = false;
    // The page may have been drawn anew meanwhile: the button is looked up again.
    const shown = document.querySelector('[data-admin-action="backup-save"]');
    if (shown) shown.disabled = false;
  };
  saveFile(file).finally(done).then(
    (way) => {
      // The file is saved; a full storage must not hide that. Only the reminder date is lost then.
      try {
        localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
      } catch (_) {}
      preparedBackup = null;
      // The owner may have switched pages while the share sheet was open.
      if (adminOpen && (adminPage === "backup" || adminPage === "overview")) renderAdminSection();
      backupMessage(t(way === "download" ? "backup.downloaded" : "backup.shared", { datei: file.name }));
    },
    (error) => backupMessage(t(error.name === "AbortError" ? "save.aborted" : "save.failed")),
  );
}
function backupMessage(text) {
  const note = $("backup-note");
  if (note) note.textContent = text;
  else toast(text);
}
const backupPicker = document.createElement("input");
backupPicker.type = "file";
backupPicker.accept = ".json,application/json";
backupPicker.hidden = true;
backupPicker.id = "backup-file";
document.body.append(backupPicker);
// A chosen full backup or studio settings file, read and checked as a whole, shown with what it
// replaces and written after a yes; every picker takes both kinds and the file says what it is
// (over the studio file's size limit only a backup is read). Returns false if the owner cancels,
// else reloads the app.
const STUDIO_MAX_BYTES = 2 * 1024 * 1024;
async function applyChosenFile(file) {
  const blocker = replaceBlocker();
  if (blocker) throw Error(blocker);
  let value;
  try {
    value = JSON.parse(await file.text());
  } catch (_) {
    throw Error(t("import.badJson"));
  }
  const backup = file.size > STUDIO_MAX_BYTES || value?.kind === BACKUP_KIND;
  if (!backup && value?.kind !== undefined && value.kind !== STUDIO_KIND) throw Error(t("file.unknownKind"));
  if (!(await (backup ? restoreBackup(value) : importStudio(value)))) return false;
  location.reload();
  return true;
}
// The PDFs are written before the entries, so a failure leaves the current data in place (PDFs
// without an entry are removed by the next sync).
async function restoreBackup(value) {
  const data = readFullBackup(value, validateSettings),
    removals = () => applyRemovals(data, readRemovedIds(localStorage), incomeFeature.list(), localDate()),
    { skipped, protected: kept } = removals();
  await checkReadable(data.logo, "backup.invalidLogo");
  await checkReadable(data.icon, "backup.invalidIcon");
  const replace = await askConfirm({
    title: t("restore.question", { datum: timeFormat(new Date(data.createdAt)) }),
    text: [
      t("restore.contents", { eintraege: data.records.length, pdfs: data.pdfs.length }) +
        (kept ? " " + t("restore.protected", { anzahl: kept }) : "") +
        (skipped ? " " + t("restore.skipped", { anzahl: skipped }) : ""),
      customisationLines(data).join("\n"),
      t("restore.replaces", { eintraege: incomeFeature.list().length }),
      t("file.version", { version: data.version }),
    ].join("\n\n"),
    confirm: t("ask.restore.confirm"),
  });
  if (!replace || !adminAccess.isUnlocked()) return false;
  // Copies deleted in another window while the question was open stay deleted.
  const { removed, records, pdfs } = removals();
  await writeCustomisations(data, {
    after: () => {
      localStorage.setItem(PDF_REMOVED_KEY, JSON.stringify([...removed]));
      localStorage.setItem(EXPORT_LOG_KEY, JSON.stringify(data.exports));
      localStorage.setItem(INCOME_KEY, JSON.stringify({ schemaVersion: 1, records }));
      localStorage.setItem(LAST_BACKUP_KEY, data.createdAt);
    },
    files: () => exportFeature.restore(pdfs),
  });
  // The data is already replaced. A failed comparison of the PDF store must not stop the reload:
  // else the page would go on with the old state in memory and could write it over the restored one.
  // The comparison runs again at every start.
  try {
    await exportFeature.sync();
  } catch (error) {
    console.error("Export-Archiv nicht abgeglichen:", error);
  }
  sessionStorage.setItem("inkform.restored", data.createdAt);
  return true;
}
// Income, PDFs, export log and PIN stay as they are.
async function importStudio(value) {
  const data = readStudioSettings(value, validateSettings);
  await checkReadable(data.logo, "backup.invalidLogo");
  await checkReadable(data.icon, "backup.invalidIcon");
  if (!(await askConfirm({ ...studioPreview(data), confirm: t("ask.import.confirm"), danger: false })) || !adminAccess.isUnlocked())
    return false;
  await writeCustomisations(data);
  sessionStorage.setItem("inkform.studioImported", "1");
  return true;
}
backupPicker.addEventListener("change", async () => {
  const file = backupPicker.files[0];
  backupPicker.value = "";
  if (!file || !adminAccess.isUnlocked()) return;
  const line = $("restore-error");
  if (line) line.hidden = true;
  try {
    await applyChosenFile(file);
  } catch (error) {
    const message = t("restore.failed", { fehler: error.message });
    toast(message);
    if (line) {
      line.textContent = message;
      line.hidden = false;
    }
  }
});
// The studio logo chosen on this device (see logo.js); shown wherever the built-in one is.
const logoStore = createIndexedDbFiles(globalThis.indexedDB, LOGO_DB),
  BUILT_IN_LOGO = document.querySelector(".studio-logo").getAttribute("src");
let logoUrl = null,
  ownLogo = null,
  pdfLogo = null;
// The logo for PDFs as PNG bytes with its size; null if the built-in one is no complete PNG.
function logoForPdf(bytes) {
  const size = pngSize(bytes);
  return size && { bytes, ...size };
}
try {
  pdfLogo = logoForPdf(fromBase64(BUILT_IN_LOGO.split(",")[1]));
} catch (_) {}
const builtInPdfLogo = pdfLogo;
// A studio build carries its logo and icon in the app itself. Backups and studio settings take them
// along, so a device with another build (e.g. the neutral one) looks the same after restoring.
// A built-in logo above the limits for stored logos is shrunk on the device, like an uploaded one.
let builtInLogo = null;
async function loadBuiltInLogo() {
  if (BLANK_EDITION || builtInLogo) return builtInLogo;
  try {
    const bytes = fromBase64(BUILT_IN_LOGO.split(",")[1]);
    try {
      builtInLogo = checkLogo(bytes);
    } catch (_) {
      builtInLogo = checkLogo(new Uint8Array(await (await shrinkLogo(new Blob([bytes]))).arrayBuffer()));
    }
  } catch (error) {
    console.info("Eingebautes Logo nicht übernommen:", error.message);
  }
  return builtInLogo;
}
// On a black square, as in the app; returns whether a logo was drawn. Whether jsPDF can read the
// logo is tried once per logo, before anything is drawn: one it cannot read leaves the PDF
// without a logo rather than failing it or leaving an empty square.
function drawPdfLogo(doc, x, y, size) {
  if (!pdfLogo) return false;
  if (pdfLogo.readable === undefined) {
    try {
      doc.getImageProperties(pdfLogo.bytes);
      pdfLogo.readable = true;
    } catch (error) {
      pdfLogo.readable = false;
      console.info("Logo nicht im PDF:", error.message);
    }
  }
  if (!pdfLogo.readable) return false;
  const inner = size * 0.88,
    scale = inner / Math.max(pdfLogo.width, pdfLogo.height),
    width = pdfLogo.width * scale,
    height = pdfLogo.height * scale;
  doc.setFillColor(0, 0, 0);
  doc.roundedRect(x, y, size, size, 1.5, 1.5, "F");
  doc.addImage(pdfLogo.bytes, "PNG", x + (size - width) / 2, y + (size - height) / 2, width, height, "studio-logo", "FAST");
  return true;
}
// PNG bytes of the own logo, or null for the built-in one. Also redraws the logo panel, so its
// buttons match once the stored logo has loaded.
function showLogo(bytes) {
  if (logoUrl) URL.revokeObjectURL(logoUrl);
  logoUrl = bytes ? URL.createObjectURL(new Blob([bytes], { type: "image/png" })) : null;
  ownLogo = bytes;
  pdfLogo = bytes ? logoForPdf(bytes) : builtInPdfLogo;
  const src = logoUrl || BUILT_IN_LOGO;
  document.querySelectorAll(".studio-logo").forEach((img) => (img.src = src));
  document.querySelector('link[rel="icon"]')?.setAttribute("href", src);
  const panel = document.querySelector("[data-logo-panel]");
  if (panel) panel.outerHTML = logoPanel();
}
// undefined: leave the logo as it is; null: back to the built-in one; a Blob or PNG bytes.
async function writeLogo(logo) {
  if (logo === null) await logoStore.delete(LOGO_KEY);
  else if (logo) await logoStore.put(LOGO_KEY, logo instanceof Blob ? logo : new Blob([logo], { type: "image/png" }));
}
// Why the customisations or a whole backup cannot replace what is on the device right now, or "".
function replaceBlocker() {
  if ((pendingConsent && !pendingConsent.confirmed) || pendingStore.read()) return t("restore.pendingFirst");
  if (dirty) return t("restore.formFirst");
  if (adminChanged()) return t("restore.unsaved");
  return "";
}
// Writes the customisations of a studio settings file or a full backup; what is undefined stays
// as it is. A restore adds its PDFs and list of deleted copies (before) and its income list and
// log (after). Logo and icon first. If any step fails, logo, icon and every key written here are
// put back; PDFs already written stay in the app's store.
const REPLACED_KEYS = [PACKS_KEY, PDF_REMOVED_KEY, SETTINGS_KEY, THEME_KEY, RETENTION_KEY, BACKUP_INTERVAL_KEY, EXPORT_LOG_KEY, INCOME_KEY, LAST_BACKUP_KEY];
// Order: everything that can be rolled back first, the PDF files (`files`) last. A failure while
// writing the entries then leaves no restored PDFs behind.
async function writeCustomisations(data, { files = async () => {}, after = () => {} } = {}) {
  const previousLogo = data.logo === undefined ? undefined : await logoStore.get(LOGO_KEY),
    previousIcon = data.icon === undefined ? undefined : await logoStore.get(ICON_KEY),
    previous = REPLACED_KEYS.map((key) => [key, localStorage.getItem(key)]);
  // Packs from the file join those of the device (the page reloads afterwards). Checked before
  // anything is written.
  const packs = data.languages && { ...installedPacks, ...data.languages };
  if (packs && Object.keys(packs).length > PACKS_MAX) throw Error(t("pack.tooMany", { anzahl: PACKS_MAX }));
  try {
    await writeLogo(data.logo);
    await writeIcon(data.icon);
    if (packs) localStorage.setItem(PACKS_KEY, JSON.stringify(packs));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(data.settings));
    if (data.theme) localStorage.setItem(THEME_KEY, data.theme);
    if (data.retention) writeRetention(localStorage, data.retention);
    if (data.backupDays) localStorage.setItem(BACKUP_INTERVAL_KEY, String(data.backupDays));
    after();
    await files();
  } catch (error) {
    // Removing first frees space, so the old values fit back in even when the storage was full.
    const restore = [...previous].sort(([, a], [, b]) => (a === null ? 0 : 1) - (b === null ? 0 : 1));
    for (const [key, value] of restore)
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch (_) {}
    await writeLogo(previousLogo).catch(() => {});
    await writeIcon(previousIcon).catch(() => {});
    throw error;
  }
}
async function storedLogo() {
  const blob = await logoStore.get(LOGO_KEY);
  return blob && checkLogo(new Uint8Array(await blob.arrayBuffer()));
}
function loadLogo() {
  return storedLogo().then(
    (bytes) => showLogo(bytes),
    (error) => console.info("Eigenes Logo nicht geladen:", error.message),
  );
}
function logoPanel() {
  return `<div data-logo-panel>${adminPanel(
    th("logo.title"),
    /* HTML */ `<div class="logo-setting">
        <img class="studio-logo" src="${logoUrl || BUILT_IN_LOGO}" alt="" width="72" height="72" />
        <div>
          <p class="ad-section-copy">${th(logoUrl ? "logo.custom" : "logo.builtIn")}</p>
          <div class="ad-actions-row">
            <button class="ad-button primary" type="button" data-admin-action="logo-choose">
              ${adminIcon("upload")}${th("logo.choose")}</button
            >${logoUrl
              ? /* HTML */ `<button class="ad-button" type="button" data-admin-action="logo-remove">
                  ${th("logo.remove")}
                </button>`
              : ""}
          </div>
        </div>
      </div>
      <p class="ad-preview-note">${th("logo.note", { pixel: LOGO_EDGE })}</p>`,
  )}</div>`;
}
const logoPicker = document.createElement("input");
logoPicker.type = "file";
logoPicker.accept = "image/png,image/jpeg";
logoPicker.hidden = true;
logoPicker.id = "logo-file";
document.body.append(logoPicker);
logoPicker.addEventListener("change", async () => {
  const file = logoPicker.files[0];
  logoPicker.value = "";
  if (!file || !adminAccess.isUnlocked()) return;
  try {
    const blob = await shrinkLogo(file);
    await logoStore.put(LOGO_KEY, blob);
    showLogo(new Uint8Array(await blob.arrayBuffer()));
    toast(t("logo.saved"));
  } catch (error) {
    toast(t("logo.failed", { fehler: error.message }));
  }
});
async function removeLogo() {
  if (!(await askConfirm({ title: t("ask.logo.title"), text: t("ask.logo.copy"), confirm: t("ask.logo.confirm") })) || !adminAccess.isUnlocked())
    return;
  try {
    await logoStore.delete(LOGO_KEY);
    showLogo(null);
    toast(t("logo.removed"));
  } catch (error) {
    toast(t("logo.failed", { fehler: error.message }));
  }
}
// The home screen icon chosen on this device (see logo.js). iPadOS takes it from the page once,
// when the app is added to the home screen, and keeps it. Only as a data: address: a linked file
// it fetches from the server, past the service worker, so a stored icon would never reach it.
const BUILT_IN_ICON = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href") || BUILT_IN_LOGO;
let ownIcon = null,
  iconUrl = null,
  iconDraft = null,
  builtInIconBytes = null;
// The built-in icon of a studio build, from the offline copy (the page may not fetch files).
async function builtInIcon() {
  if (BLANK_EDITION || builtInIconBytes || !BUILT_IN_ICON.startsWith("./") || !globalThis.caches) return builtInIconBytes;
  try {
    const copy = await caches.match(new URL(BUILT_IN_ICON, location.href).href);
    if (copy) builtInIconBytes = checkIcon(new Uint8Array(await copy.arrayBuffer()));
  } catch (_) {}
  return builtInIconBytes;
}
const pngUrl = (blob) => URL.createObjectURL(blob);
async function touchIcon(bytes) {
  const image = await createImageBitmap(new Blob([bytes], { type: "image/png" })),
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = 180;
  canvas.getContext("2d").drawImage(image, 0, 0, 180, 180);
  image.close?.();
  return canvas.toDataURL("image/png");
}
// PNG bytes of the own icon, or null for the built-in one.
function showIcon(bytes) {
  if (iconUrl) URL.revokeObjectURL(iconUrl);
  iconUrl = bytes ? pngUrl(new Blob([bytes], { type: "image/png" })) : null;
  ownIcon = bytes;
  const link = !installIcon && document.querySelector('link[rel="apple-touch-icon"]');
  if (link) {
    link.href = BUILT_IN_ICON;
    if (bytes)
      touchIcon(bytes).then(
        (src) => ownIcon === bytes && (link.href = src),
        (error) => console.info("App-Symbol nicht gesetzt:", error.message),
      );
  }
  redrawIconPanel();
}
function redrawIconPanel() {
  const panel = document.querySelector("[data-icon-panel]");
  if (panel) panel.outerHTML = iconPanel();
}
async function writeIcon(icon) {
  if (icon === null) await logoStore.delete(ICON_KEY);
  else if (icon) await logoStore.put(ICON_KEY, icon instanceof Blob ? icon : new Blob([icon], { type: "image/png" }));
}
async function storedIcon() {
  const blob = await logoStore.get(ICON_KEY);
  return blob && checkIcon(new Uint8Array(await blob.arrayBuffer()));
}
function loadIcon() {
  return storedIcon().then(
    (bytes) => showIcon(bytes),
    (error) => console.info("Eigenes App-Symbol nicht geladen:", error.message),
  );
}
function iconPanel() {
  let body;
  if (iconDraft) {
    const choice = (background) =>
      `<button class="ad-button" type="button" data-admin-action="icon-background" data-background="${background}" aria-pressed="${iconDraft.background === background}">${th(background === "dark" ? "icon.dark" : "icon.light")}</button>`;
    body = /* HTML */ `<div class="logo-setting">
        <span class="icon-preview draft"><img src="${iconDraft.url}" alt="${th("icon.preview")}" width="120" height="120" /></span>
        <div>
          <p class="ad-section-copy">${th("icon.draft")}</p>
          <div class="ad-actions-row" role="group" aria-label="${th("icon.background")}">${choice("light")}${choice("dark")}</div>
          <div class="ad-actions-row">
            <button class="ad-button primary" type="button" data-admin-action="icon-accept">${adminIcon("check")}${th("icon.accept")}</button
            ><button class="ad-button" type="button" data-admin-action="icon-cancel">${th("icon.cancel")}</button>
          </div>
        </div>
      </div>`;
  } else
    body = /* HTML */ `<div class="logo-setting">
        <span class="icon-preview"><img src="${iconUrl || BUILT_IN_ICON}" alt="" width="72" height="72" /></span>
        <div>
          <p class="ad-section-copy">${th(iconUrl ? "icon.custom" : "icon.builtIn")}</p>
          <div class="ad-actions-row">
            <button class="ad-button primary" type="button" data-admin-action="icon-choose">${adminIcon("upload")}${th("icon.choose")}</button
            >${iconUrl ? `<button class="ad-button" type="button" data-admin-action="icon-remove">${th("icon.remove")}</button>` : ""}
          </div>
        </div>
      </div>`;
  return `<div data-icon-panel>${adminPanel(th("icon.title"), `${body}<p class="ad-preview-note">${th("icon.note", { pixel: ICON_EDGE })}</p>`)}</div>`;
}
// Only the latest choice counts: a slower conversion started before it, or before Cancel or
// locking the admin, is dropped.
let iconTurn = 0;
async function drawIconDraft(file, background) {
  const turn = ++iconTurn,
    blob = await squareIcon(file, background);
  if (turn !== iconTurn) return;
  if (iconDraft?.url) URL.revokeObjectURL(iconDraft.url);
  iconDraft = { file, background, blob, url: pngUrl(blob) };
  redrawIconPanel();
}
function dropIconDraft() {
  iconTurn++;
  if (iconDraft?.url) URL.revokeObjectURL(iconDraft.url);
  iconDraft = null;
}
// A logo or icon from a file must also be readable as an image, not only well-formed.
async function checkReadable(bytes, invalid) {
  if (!bytes) return;
  try {
    (await createImageBitmap(new Blob([bytes], { type: "image/png" }))).close?.();
  } catch (_) {
    throw Error(t(invalid, { fehler: t("logo.unreadable") }));
  }
}
const iconPicker = document.createElement("input");
iconPicker.type = "file";
iconPicker.accept = "image/png,image/jpeg";
iconPicker.hidden = true;
iconPicker.id = "icon-file";
document.body.append(iconPicker);
iconPicker.addEventListener("change", async () => {
  const file = iconPicker.files[0];
  iconPicker.value = "";
  if (!file || !adminAccess.isUnlocked()) return;
  try {
    await drawIconDraft(file, "light");
  } catch (error) {
    toast(t("icon.failed", { fehler: error.message }));
  }
});
async function iconAction(action, background) {
  if (action === "icon-choose") return iconPicker.click();
  if (action === "icon-background" && iconDraft) return drawIconDraft(iconDraft.file, background);
  if (action === "icon-cancel") {
    dropIconDraft();
    return redrawIconPanel();
  }
  if (action === "icon-accept" && iconDraft) {
    const { blob } = iconDraft;
    dropIconDraft();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await logoStore.put(ICON_KEY, blob);
    showIcon(bytes);
    return toast(t("icon.saved"));
  }
  if (
    action === "icon-remove" &&
    (await askConfirm({ title: t("ask.icon.title"), text: t("ask.icon.copy"), confirm: t("ask.icon.confirm") })) &&
    adminAccess.isUnlocked()
  ) {
    await logoStore.delete(ICON_KEY);
    showIcon(null);
    toast(t("icon.removed"));
  }
}
// In a Safari tab on the iPad, a fresh installation first only chooses the home screen icon: the
// app added from there has its own, separate storage, so the setup belongs in it. The tab stores
// nothing; the icon only goes into the page for iPadOS to take. navigator.standalone exists only
// in Safari on iPad and iPhone.
const INSTALL_FIRST = BLANK_EDITION && navigator.standalone === false && !!document.querySelector('link[rel="apple-touch-icon"]');
let installIcon = null,
  installError = "",
  installTurn = 0;
function renderInstallScreen() {
  const choice = (background) =>
    `<button type="button" data-install="background" data-background="${background}" aria-pressed="${installIcon?.background === background}">${th(background === "dark" ? "installPage.dark" : "installPage.light")}</button>`;
  $("install-screen").innerHTML = /* HTML */ `<div class="install-card">
    <div id="install-language" class="language-choice install-language" role="group" aria-label="${th("common.language")}"></div>
    <p id="install-language-note" class="install-language-note" role="status" hidden></p>
    <h1 id="install-screen-title" tabindex="-1">${th("installPage.title")}</h1>
    <p>${th("installPage.copy")}</p>
    <ol class="install-steps">
      <li>
        <strong>${th("installPage.step1")}</strong>
        <p>${th("installPage.step1Copy")}</p>
        <div class="install-actions">
          <button type="button" class="install-primary" data-install="studio">${th("installPage.studio")}</button
          ><button type="button" data-install="picture">${th("installPage.picture")}</button>
        </div>
        ${installIcon
          ? `<div class="install-preview"><span class="icon-preview"><img src="${installIcon.url}" alt="" width="96" height="96" /></span><div><p>${th("installPage.ready")}</p>${installIcon.file ? `<div class="install-actions">${choice("light")}${choice("dark")}</div>` : ""}</div></div>`
          : ""}
        <p class="install-error" role="alert"${installError ? "" : " hidden"}>${escapeHtml(installError)}</p>
      </li>
      <li><strong>${th("installPage.step2")}</strong><p>${th("installPage.step2Copy")}</p></li>
      <li><strong>${th("installPage.step3")}</strong><p>${th("installPage.step3Copy")}</p></li>
    </ol>
    <p class="install-note">${th("installPage.note")}</p>
    <button type="button" class="install-skip" data-install="skip">${th("installPage.skip")}</button>
  </div>`;
  fillOperatorLanguage($("install-language"), true);
}
async function useInstallIcon(turn, bytes, file = null, background = "light") {
  const src = await touchIcon(bytes);
  if (turn !== installTurn) return;
  if (installIcon) URL.revokeObjectURL(installIcon.url);
  installIcon = { url: pngUrl(new Blob([bytes], { type: "image/png" })), file, background };
  installError = "";
  document.querySelector('link[rel="apple-touch-icon"]').href = src;
  renderInstallScreen();
}
async function installFromPicture(turn, file, background) {
  await useInstallIcon(turn, new Uint8Array(await (await squareIcon(file, background)).arrayBuffer()), file, background);
}
async function installFromStudio(turn, file) {
  if (file.size > STUDIO_MAX_BYTES) throw Error(t("import.tooLarge"));
  let value;
  try {
    value = JSON.parse(await file.text());
  } catch (_) {
    throw Error(t("import.badJson"));
  }
  if (value?.kind === BACKUP_KIND) throw Error(t("installPage.isBackup"));
  const { icon } = readStudioSettings(value, validateSettings);
  if (!icon) throw Error(t("installPage.noIcon"));
  await checkReadable(icon, "backup.invalidIcon");
  await useInstallIcon(turn, icon);
}
function installPicker(id, read) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = id === "install-picture" ? "image/png,image/jpeg" : ".json,application/json";
  input.hidden = true;
  input.id = id;
  document.body.append(input);
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.value = "";
    if (file) installStep((turn) => read(turn, file));
  });
  return input;
}
// Only the latest choice counts: an earlier conversion finishing later is dropped, also its error.
async function installStep(run) {
  const turn = ++installTurn;
  try {
    await run(turn);
  } catch (error) {
    if (turn !== installTurn) return;
    installError = error.message;
    renderInstallScreen();
  }
}
const installPictures = installPicker("install-picture", (turn, file) => installFromPicture(turn, file, installIcon?.background || "light")),
  installStudios = installPicker("install-studio", installFromStudio);
$("install-screen").addEventListener("click", (event) => {
  const button = event.target.closest("[data-install]");
  if (!button) return;
  const action = button.dataset.install;
  if (action === "studio") installStudios.click();
  else if (action === "picture") installPictures.click();
  else if (action === "background" && installIcon?.file) {
    const file = installIcon.file;
    installStep((turn) => installFromPicture(turn, file, button.dataset.background));
  } else if (action === "skip") {
    sessionStorage.setItem("inkform.installSkipped", "1");
    $("install-screen").hidden = true;
    $("customer-app").inert = false;
    firstStart();
  }
});
// Whether the install page is shown; the PIN is asked for only once it is left.
function offerInstall() {
  if (!INSTALL_FIRST || adminAccess.configured() || sessionStorage.getItem("inkform.installSkipped")) return false;
  useLanguage(operatorLanguage());
  renderInstallScreen();
  $("install-screen").hidden = false;
  $("customer-app").inert = true;
  $("install-screen-title").focus({ preventScroll: true });
  return true;
}
function firstStart() {
  useLanguage(operatorLanguage());
  showCompletion(true);
  openAdmin("overview");
}
const SETUP_FIELDS = ["name", "contact", "address", "location"];
// The neutral edition is set up once all four studio details are saved.
// Deletes copies in the app only (entries: { id, updatedAt } as confirmed). The ids are recorded for
// good and the entries marked, both synchronously; if marking fails, the list is put back and
// nothing is deleted. Only then does the sync remove the PDFs (also at the next start if it fails).
async function removePdfCopies(entries) {
  recordRemoved(
    entries.map((e) => e.id),
    () => incomeFeature.markCopiesRemoved(entries, localDate()),
  );
  incomeFeature.refresh();
  await exportFeature.sync();
}
// Adds the ids to the permanent list, then runs write(); if write fails, the list is put back.
function recordRemoved(ids, write) {
  const before = localStorage.getItem(PDF_REMOVED_KEY);
  addRemovedIds(localStorage, ids);
  try {
    write();
  } catch (error) {
    if (before === null) localStorage.removeItem(PDF_REMOVED_KEY);
    else localStorage.setItem(PDF_REMOVED_KEY, before);
    throw error;
  }
}
// Entries marked "PDF nicht mehr in der App", also from an income import, are recorded for good.
function rememberRemoved() {
  const known = readRemovedIds(localStorage),
    marked = incomeFeature.list().filter((r) => r.pdfRemovedAt && !known.has(r.id));
  if (marked.length) addRemovedIds(localStorage, marked.map((r) => r.id));
}
function needsSetup() {
  return !settingsBroken && BLANK_EDITION && SETUP_FIELDS.some((key) => !settings.studio[key].trim());
}
// The assistant first offers three ways: set up here ("new"), or bring in a full backup or studio
// settings (one file picker; the file says which it is). A failed file keeps the choice open.
let setupWay = null,
  setupError = "",
  missingShown = false;
const setupPicker = document.createElement("input");
setupPicker.type = "file";
setupPicker.accept = ".json,application/json";
setupPicker.hidden = true;
setupPicker.id = "setup-file";
document.body.append(setupPicker);
setupPicker.addEventListener("change", async () => {
  const file = setupPicker.files[0];
  setupPicker.value = "";
  if (!file || !adminAccess.isUnlocked()) return;
  setupError = "";
  try {
    sessionStorage.setItem("inkform.fromSetup", "1");
    if (await applyChosenFile(file)) return;
  } catch (error) {
    setupError = t("setup.fileFailed", { fehler: error.message });
  }
  sessionStorage.removeItem("inkform.fromSetup");
  renderAdminSection();
});
// Deadlines typed in the assistant; kept across re-renders until the setup is finished.
let setupYears = null;
function setupYearsShown() {
  if (setupYears) return setupYears;
  const { pdfYears, incomeYears } = readRetention(localStorage);
  return { pdfYears: pdfYears ?? "", incomeYears: incomeYears ?? "" };
}
// In the assistant every save goes through finishing it, so it is never stored in parts.
function saveCurrent() {
  return adminPage === "setup" && setupWay === "new" ? finishSetup() : saveAdmin();
}
// Problems in the assistant are shown at each field: missing, a wrong e-mail address, a deadline that
// is not whole years. The message on top names every field as a button that jumps there, and the
// first one gets the focus; a mark goes as soon as the field is typed in.
function jumpToField(input) {
  input.scrollIntoView({ block: "center", behavior: "instant" });
  input.focus({ preventScroll: true });
}
function showFieldProblems(problems) {
  const found = problems.map(({ id, message }) => ({ input: $(id), message })).filter(({ input }) => input);
  for (const { input, message } of found) {
    input.setAttribute("aria-invalid", "true");
    input.parentElement.querySelector(".setup-required")?.remove();
    input.insertAdjacentHTML("afterend", `<small class="ad-field-error setup-required">${escapeHtml(message)}</small>`);
  }
  const name = (input) => document.querySelector(`label[for="${input.id}"]`)?.firstChild?.textContent.trim() || input.id;
  const box = $("admin-error");
  box.innerHTML = `<span>${th("setup.problems")}</span><span class="setup-jumps">${found
    .map(({ input }) => `<button class="ad-button" type="button" data-jump-field="${input.id}">${escapeHtml(name(input))}</button>`)
    .join("")}</span>`;
  box.hidden = false;
  if (found[0]) jumpToField(found[0].input);
}
function setupProblems() {
  const problems = SETUP_FIELDS.filter((key) => !adminDraft.studio[key].trim()).map((key) => ({
    id: `admin-studio-${key}`,
    message: t("setup.required"),
  }));
  const contact = adminDraft.studio.contact.trim();
  if (contact && !EMAIL_PATTERN.test(contact)) problems.push({ id: "admin-studio-contact", message: t("setup.invalidEmail") });
  const years = setupYearsShown();
  for (const [key, id] of [["pdfYears", "setup-pdf-years"], ["incomeYears", "setup-income-years"]]) {
    try {
      validateRetention({ [key]: years[key] });
    } catch (_) {
      problems.push({ id, message: t("setup.invalidYears") });
    }
  }
  return problems;
}
function finishSetup() {
  const problems = setupProblems();
  if (problems.length) {
    showFieldProblems(problems);
    return false;
  }
  let years;
  try {
    years = validateRetention(setupYearsShown());
  } catch (error) {
    configError(error.message);
    return false;
  }
  if (!saveAdmin()) return false;
  if (!storageWorking) {
    configError(t("setup.noStorage"));
    return false;
  }
  writeRetention(localStorage, years);
  setupYears = null;
  setupWay = null;
  adminPage = "overview";
  renderAdminSection();
  toPageTop();
  toast(t("setup.done"));
  return true;
}
function missingPanel() {
  return adminPanel(
    th("setup.missingTitle"),
    `<ul class="setup-missing">${["setup.missing1", "setup.missing2", "setup.missing3"].map((key) => `<li>${th(key)}</li>`).join("")}</ul>`,
  );
}
function samplePanel() {
  const loaded = incomeFeature.list().some(isSample);
  return adminPanel(
    th("sample.title"),
    `<p class="ad-section-copy">${th(loaded ? "sample.loaded" : "sample.offer")}</p><div class="ad-actions-row">${
      loaded
        ? `<button class="ad-button danger" type="button" data-admin-action="sample-remove">${adminIcon("trash")}${th("sample.remove")}</button>`
        : `<button class="ad-button" type="button" data-admin-action="sample-load">${adminIcon("plus")}${th("sample.load")}</button>`
    }</div>`,
  );
}
function samplePdf(record) {
  const doc = createPdfDocument(window.jspdf.jsPDF, { unit: "mm", format: "a4" });
  doc.setFont(PDF_FONT, "bold");
  doc.setFontSize(20);
  doc.text(t("sample.pdfTitle"), 20, 30);
  doc.setFont(PDF_FONT, "normal");
  doc.setFontSize(12);
  doc.text(t("sample.pdfName", { name: record.customer }), 20, 48);
  doc.text(t("sample.pdfDate", { datum: dateFormat(record.date) }), 20, 56);
  doc.text(t("sample.pdfArtist", { artist: record.artist || t("common.unassigned") }), 20, 64);
  doc.text(t("sample.pdfNote"), 20, 80);
  return doc.output("blob");
}
async function loadSamples() {
  if (!libraryAvailable()) return toast(t("sample.libraryMissing"));
  if (incomeFeature.list().some(isSample)) return;
  // All or nothing: after a failure every sample entry and PDF written so far is removed again.
  const records = sampleRecords(localDate());
  try {
    const pdfs = records.map(samplePdf);
    for (const record of records) incomeFeature.book(record);
    for (const [i, record] of records.entries()) await exportFeature.keep(record.id, pdfs[i]);
    toast(t("sample.loadedToast"));
  } catch (error) {
    try {
      incomeFeature.removeMany(records.map((r) => r.id));
      await exportFeature.sync();
    } catch (_) {}
    toast(t("sample.loadFailed", { fehler: error.message }));
  }
  renderAdminSection();
}
async function removeSamples() {
  try {
    incomeFeature.removeMany(incomeFeature.list().filter(isSample).map((r) => r.id));
    await exportFeature.sync();
    toast(t("sample.removedToast"));
  } catch (error) {
    toast(t("sample.removeFailed", { fehler: error.message }));
  }
  renderAdminSection();
}
function securityChecklist() {
  const items = [
    "security.passcode",
    "security.guidedAccess",
    "security.onMyIpad",
    "security.icloudBackup",
    "security.backup",
    "security.websiteData",
  ];
  return adminPanel(
    th("security.title"),
    `<ul class="ad-checklist">${items.map((key) => `<li>${th(key)}</li>`).join("")}</ul><div class="ad-actions-row"><button class="ad-button" type="button" data-admin-page="retention">${th("admin.page.retention.label")}</button></div>`,
    th("security.note"),
  );
}
// ---------- texts in other languages ----------
const TEXT_PAGES = ["content", "medical", "legal", "privacy"];
// Stale fields whose translation is being edited, with the base text they were marked against: going
// back to the saved translation before saving marks them again, so type-and-undo confirms nothing.
const parkedStale = new Map();
const pageOfField = (field) =>
  field.startsWith("medical.") ? "medical" : field.startsWith("legal.") ? "legal" : /^(studio\.|app\.privacyTemplate$)/.test(field) ? "privacy" : "content";
const fieldId = (code, field) => `admin-tr-${code}-${field.replaceAll(".", "-")}`;
function languageSwitch() {
  const content = adminDraft.locale.content,
    codes = languageCodes();
  if (codes.length < 2) return "";
  return /* HTML */ `<div class="ad-lang-switch" role="group" aria-label="${escapeHtml(t("translate.switch"))}">
    ${codes
      .map((code) => {
        const stale = code === content ? 0 : staleCount(adminDraft, code);
        return `<button type="button" class="ad-button" data-edit-language="${code}" lang="${code}" aria-pressed="${String((editLanguage ?? content) === code)}">${escapeHtml(translator(code).name)}${stale ? ` <span class="ad-chip">${stale}</span>` : ""}</button>`;
      })
      .join("")}
  </div>`;
}
function brokenNotice() {
  return settingsBroken
    ? /* HTML */ `<div class="ad-notice review ad-broken-notice" role="alert">
        <p><strong>${th("settingsLocked.title")}</strong></p>
        <p>${th("settingsLocked.adminCopy")}</p>
        <p class="ad-broken-reason">${escapeHtml(settingsBroken)}</p>
        <div class="ad-actions-row">
          <button type="button" class="ad-button primary" data-admin-page="backup">${th("settingsLocked.toBackup")}</button>
          <button type="button" class="ad-button" data-admin-action="broken-save">${th("settingsLocked.saveRaw")}</button>
        </div>
      </div>`
    : "";
}
function saveBrokenSettings() {
  const raw = localStorage.getItem(SETTINGS_KEY) ?? "";
  saveFile(new File([raw], `${fileStamp()}_${t("file.settingsRaw")}.json`, { type: "application/json" })).catch((error) => {
    if (error?.name !== "AbortError") toast(error.message);
  });
}
function staleNotice() {
  const buttons = languageCodes()
    .filter((code) => code !== adminDraft.locale.content && adminDraft.locale.customer.includes(code) && staleCount(adminDraft, code))
    .map(
      (code) =>
        `<button type="button" class="ad-button" data-stale-jump="${code}">${th("translate.staleNotice", { sprache: translator(code).name, anzahl: staleCount(adminDraft, code) })}</button>`,
    );
  return buttons.length
    ? /* HTML */ `<div class="ad-notice review ad-stale-notice" data-stale-notice><p>${th("translate.staleIntro")}</p>${buttons.join("")}</div>`
    : "";
}
function translationField(bases, field, label, rows = 3) {
  const code = editLanguage,
    content = translator(adminDraft.locale.content),
    tr = adminDraft.translations[code] ?? {},
    base = bases.get(field) ?? "",
    stale = !!tr.stale?.includes(field),
    id = fieldId(code, field);
  return /* HTML */ `<div class="ad-field full${stale ? " stale" : ""}">
    <label for="${id}">${escapeHtml(label)}</label
    ><textarea id="${id}" data-translation-field="${field}" lang="${code}" dir="${translator(code).dir}" rows="${rows}" maxlength="${fieldLimit(field)}">
${escapeHtml(fieldOf(tr, field) ?? "")}</textarea
    >${
      stale
        ? /* HTML */ `<div class="ad-notice review ad-stale">
            <p><b>${th("translate.staleTitle")}</b></p>
            <div class="ad-compare">
              <div><small>${th("translate.before", { sprache: content.name })}</small><p lang="${content.code}">${escapeHtml(tr.staleBase?.[field] ?? "")}</p></div>
              <div><small>${th("translate.now", { sprache: content.name })}</small><p lang="${content.code}">${escapeHtml(base)}</p></div>
            </div>
            <button type="button" class="ad-button" data-settle-field="${field}">${th("translate.fits")}</button>
          </div>`
        : /* HTML */ `<details class="ad-source"><summary>${th("translate.source", { sprache: content.name })}</summary><p lang="${content.code}">${base ? escapeHtml(base) : th("translate.sourceEmpty")}</p></details>`
    }
  </div>`;
}
function translationPage() {
  const bases = translatedFields(adminDraft),
    field = (...args) => translationField(bases, ...args);
  if (adminPage === "content")
    return (
      adminPanel(
        th("content.identity"),
        /* HTML */ `<div class="ad-fields">
          ${field("app.eyebrow", t("content.eyebrow"), 2)}${field("app.documentTitle", t("content.documentTitle"), 2)}${field("app.headline", t("content.headline"), 2)}${field("app.description", t("content.description"), 3)}
        </div><p class="ad-section-copy">${th("translate.shared")}</p>`,
      ) +
      adminPanel(th("content.photo"), `<div class="ad-fields">${field("app.photoText", t("content.photoText"), 7)}${field("app.photoDeniedText", t("content.photoDenied"), 4)}</div>`) +
      adminPanel(th("content.signature"), `<div class="ad-fields">${field("app.signatureText", t("content.signatureText"), 4)}</div>`)
    );
  if (adminPage === "privacy")
    return (
      adminPanel(th("privacyPage.retention"), `<div class="ad-fields">${field("studio.retention", t("privacyPage.retentionField"), 4)}${field("studio.recipients", t("privacyPage.recipients"), 4)}</div>`) +
      adminPanel(th("privacyPage.edit"), `<div class="ad-fields">${field("app.privacyTemplate", t("privacyPage.template"), 20)}</div>`)
    );
  const medical = adminPage === "medical",
    key = adminPage,
    tr = adminDraft.translations[editLanguage] ?? {};
  return `${medical ? "" : `<div class="ad-notice review">${th("editor.legalNotice")}</div>`}<div class="ad-panel"><div class="ad-panel-header"><h2>${th(medical ? "editor.medicalTitle" : "editor.legalTitle")}</h2></div><div class="ad-panel-body">${adminDraft[key]
    .map((item, index) => {
      const fields = [`${key}.${item.id}.title`, `${key}.${item.id}.${medical ? "hint" : "text"}`],
        open = index === 0 || fields.some((f) => tr.stale?.includes(f));
      return /* HTML */ `<details class="ad-editor" ${open ? "open" : ""}>
        <summary>
          <span class="ad-editor-num">${String(index + 1).padStart(2, "0")}</span
          ><span class="ad-editor-name">${escapeHtml(fieldOf(tr, fields[0]) || item.title)}</span>${adminIcon("chevron")}
        </summary>
        <div class="ad-editor-body">
          <div class="ad-fields">
            ${field(fields[0], t(medical ? "editor.question" : "settings.itemTitle"), 2)}${field(fields[1], t(medical ? "editor.hint" : "editor.text"), medical ? 3 : 5)}
          </div>
        </div>
      </details>`;
    })
    .join("")}</div></div>`;
}
function showTranslationField(code, field) {
  editLanguage = code;
  adminPage = pageOfField(field);
  renderAdminSection();
  const input = $(fieldId(code, field));
  if (!input) return;
  input.closest("details")?.setAttribute("open", "");
  input.closest(".ad-field").scrollIntoView({ block: "start", behavior: "instant" });
  input.focus({ preventScroll: true });
  return input;
}

function renderAdminSection() {
  const page = ADMIN_PAGES[adminPage];
  $("admin-page-title").textContent = t(page.title);
  $("admin-page-description").textContent = t(page.description);
  $("admin-breadcrumb").textContent = t(page.label);
  fillOperatorLanguage($("admin-language"), adminPage === "setup");
  $("admin-error").hidden = true;
  // Until the setup is finished, the other pages only explain why they are closed.
  const locked = needsSetup();
  const navButton = (target, icon, label, current) =>
    /* HTML */ `<button type="button" data-admin-page="${target}" ${current ? 'aria-current="page"' : ""}${locked && target !== "setup" ? ' aria-disabled="true"' : ""}>
      ${adminIcon(icon)}${th(label)}
    </button>`;
  $("admin-nav").innerHTML = ADMIN_NAV.map(([group, ids]) => {
    const buttons = ids
      .map((id) =>
        id === "texts"
          ? navButton("content", "pen", "admin.nav.texts", TEXT_PAGES.includes(adminPage))
          : ADMIN_PAGES[id] && (id !== "setup" || needsSetup() || adminPage === "setup")
            ? navButton(id, ADMIN_PAGES[id].icon, ADMIN_PAGES[id].label, id === adminPage)
            : "",
      )
      .join("");
    return buttons && (group ? `<div class="ad-nav-group">${th(group)}</div>` : "") + buttons;
  }).join("");
  let content = "";
  if (editLanguage && TEXT_PAGES.includes(adminPage)) {
    content = translationPage();
  } else if (adminPage === "languages") {
    content = languagesPage();
  } else if (adminPage === "income") {
    content = `<div id="income-content">${incomeFeature.view()}</div>`;
  } else if (adminPage === "setup" && setupWay !== "new") {
    const way = (action, title, copy) =>
      `<button class="setup-way" type="button" data-admin-action="${action}"><strong>${th(title)}</strong><span>${th(copy)}</span></button>`;
    content = adminPanel(
      th("setup.welcome"),
      /* HTML */ `<p class="ad-section-copy">${th("setup.ways")}</p>
        <div class="setup-ways">
          ${way("setup-new", "setup.new", "setup.newCopy")}${way("setup-file", "setup.restore", "setup.restoreCopy")}
        </div>
        <div class="ad-notice">${th("setup.health")}</div>
        <p class="ad-preview-note">${th("setup.fileNote")}</p>
        <p class="setup-error" id="setup-file-error" role="alert"${setupError ? "" : " hidden"}>${escapeHtml(setupError)}</p>`,
    );
  } else if (adminPage === "setup") {
    content = `${adminPanel(
      th("setup.welcome"),
      `<p class="ad-section-copy">${th("setup.copy")}</p>
      <div class="ad-fields">${studioLanguageField()}${customerLanguageField(true)}${adminField("studio.name", t("studioPage.name"), { placeholder: t("studioPage.namePlaceholder"), max: 160, required: true })}${adminField("studio.contact", t("studioPage.contact"), { type: "email", placeholder: t("studioPage.contactPlaceholder"), max: 160, required: true })}${adminField("studio.address", t("studioPage.address"), { area: true, rows: 2, placeholder: t("studioPage.addressPlaceholder"), max: 300, required: true })}${adminField("studio.location", t("studioPage.location"), { placeholder: t("studioPage.locationPlaceholder"), max: 100, required: true })}
      <div class="ad-field"><label for="setup-pdf-years">${th("setup.pdfYears")}</label><input id="setup-pdf-years" inputmode="numeric" maxlength="2" value="${escapeHtml(String(setupYearsShown().pdfYears))}"></div>
      <div class="ad-field"><label for="setup-income-years">${th("setup.incomeYears")}</label><input id="setup-income-years" inputmode="numeric" maxlength="2" value="${escapeHtml(String(setupYearsShown().incomeYears))}"></div></div>
      <p class="ad-preview-note">${th("setup.note")}</p>
      <div class="ad-actions-row"><button class="ad-button" type="button" data-admin-action="setup-back">${th("setup.back")}</button></div>`,
    )}${logoPanel()}${iconPanel()}${samplePanel()}`;
  } else if (adminPage === "export") {
    content = `<div id="export-content">${exportFeature.view()}</div>`;
  } else if (adminPage === "retention") {
    content = `<div id="retention-content">${incomeFeature.retentionView()}</div>${resetPanel()}`;
  } else if (adminPage === "overview") {
    const filled = Object.values(adminDraft.studio).filter((v) => v.trim()).length;
    content = /* HTML */ `<div class="ad-stats">
        <div class="ad-stat">
          <div class="ad-stat-top">${th("overview.profile")} ${adminIcon("building")}</div>
          <strong>${filled}<span style="font-size:14px;color:var(--ad-muted)"> / 6</span></strong
          ><small
            ><span class="ad-dot"></span>${th(filled === 6 ? "overview.profileReady" : "overview.profileIncomplete")}</small
          >
        </div>
        <div class="ad-stat">
          <div class="ad-stat-top">${th("admin.page.medical.label")} ${adminIcon("heart")}</div>
          <strong>${adminDraft.medical.length}</strong><small>${th("overview.medicalNote")}</small>
        </div>
        <div class="ad-stat">
          <div class="ad-stat-top">${th("admin.page.legal.label")} ${adminIcon("doc")}</div>
          <strong>${adminDraft.legal.length}</strong><small>${th("overview.legalNote")}</small>
        </div>
      </div>
      ${missingShown ? missingPanel() : ""}${privacyReminders()}${backupStatusPanel()}${BLANK_EDITION ? samplePanel() : ""}
      <div class="ad-columns">
        <div>
          ${securityChecklist()}
          <section class="ad-panel">
            <div class="ad-panel-header">
              <h2>${th("overview.configure")}</h2>
              <span class="ad-chip">${th("overview.sections")}</span>
            </div>
            ${shortcuts()}
          </section>
          ${adminPanel(
            th("overview.transfer"),
            /* HTML */ `<p class="ad-section-copy">${th("overview.transferCopy")}</p>
              <div class="ad-actions-row">
                <button class="ad-button" type="button" data-admin-page="backup">
                  ${adminIcon("share")}${th("admin.page.backup.label")}</button
                ><button class="ad-button" type="button" data-admin-action="preview">
                  ${adminIcon("external")}${th("overview.viewForm")}
                </button>
              </div>`,
          )}
        </div>
        ${adminPreview()}
      </div>`;
  } else if (adminPage === "studio") {
    content = /* HTML */ `<div class="ad-columns">
      <div>
        ${adminPanel(
          th("admin.page.studio.title"),
          /* HTML */ `<div class="ad-fields">
            ${adminField("studio.name", t("studioPage.name"), {
              placeholder: t("studioPage.namePlaceholder"),
              max: 160,
              help: th("studioPage.nameHelp"),
            })}${adminField("studio.contact", t("studioPage.contact"), {
              type: "email",
              placeholder: t("studioPage.contactPlaceholder"),
              max: 160,
            })}${adminField("studio.address", t("studioPage.address"), {
              area: true,
              rows: 2,
              placeholder: t("studioPage.addressPlaceholder"),
              max: 300,
            })}${adminField("studio.location", t("studioPage.location"), {
              placeholder: t("studioPage.locationPlaceholder"),
              max: 100,
            })}${adminField("app.defaultArtist", t("studioPage.defaultArtist"), {
              placeholder: t("tattoo.artistPlaceholder"),
              max: 100,
              help: th("studioPage.defaultArtistHelp"),
            })}
          </div>`,
        )}
        ${logoPanel()}${iconPanel()}
        <div class="ad-notice">
          ${th("studioPage.privacyHint", {
            link: markup(`<button
            class="text-button inline-link"
            type="button"
            data-admin-page="privacy"
          >
            ${th("admin.page.privacy.label")} ${adminIcon("arrow")}</button
          >`),
          })}
        </div>
      </div>
      ${adminPreview()}
    </div>`;
    content += languagesHint();
  } else if (adminPage === "content") {
    content = /* HTML */ `<div class="ad-columns">
      <div>
        ${adminPanel(
          th("content.identity"),
          /* HTML */ `<div class="ad-fields">
            ${adminField("app.brand", t("content.brand"), {
              max: 24,
              placeholder: "NEEDLEPASS",
            })}${adminField("app.formVersion", t("content.formVersion"), {
              max: 50,
              help: th("content.formVersionHelp"),
            })}${adminField("app.eyebrow", t("content.eyebrow"), { max: 120 })}${adminField(
              "app.documentTitle",
              t("content.documentTitle"),
              { max: 120 },
            )}${adminField("app.headline", t("content.headline"), {
              area: true,
              rows: 2,
              max: 160,
            })}${adminField("app.description", t("content.description"), { area: true, rows: 3, max: 1200 })}
          </div>`,
        )}${adminPanel(
          th("content.photo"),
          /* HTML */ `<div class="ad-notice review">${th("content.photoNotice")}</div>
            <div class="ad-fields">
              ${adminField("app.photoText", t("content.photoText"), {
                area: true,
                rows: 7,
                max: 8000,
              })}${adminField("app.photoDeniedText", t("content.photoDenied"), {
                area: true,
                rows: 4,
                max: 4000,
                help: th("content.photoDeniedHelp"),
              })}
            </div>`,
        )}${adminPanel(
          th("content.signature"),
          adminField("app.signatureText", t("content.signatureText"), {
            area: true,
            rows: 4,
            max: 2000,
            help: th("content.signatureHelp"),
          }),
        )}
      </div>
      ${adminPreview()}
    </div>`;
  } else if (adminPage === "medical" || adminPage === "legal") {
    const medical = adminPage === "medical",
      key = medical ? "medical" : "legal",
      items = adminDraft[key];
    content = `${!medical ? legalReviewedNotice("editor.legalNotice") : ""}<div class="ad-panel"><div class="ad-panel-header"><h2>${th(medical ? "editor.medicalTitle" : "editor.legalTitle")}</h2><span class="ad-chip">${th(medical ? "editor.medicalCount" : "editor.legalCount", { anzahl: items.length })}</span></div><div class="ad-panel-body">${items
      .map(
        (item, index) =>
          /* HTML */ `<details class="ad-editor" ${index === 0 ? "open" : ""}>
            <summary>
              <span class="ad-editor-num">${String(index + 1).padStart(2, "0")}</span
              ><span class="ad-editor-name">${escapeHtml(item.title)}</span>${adminIcon("chevron")}
            </summary>
            <div class="ad-editor-body">
              <div class="ad-fields">
                ${adminField(`${key}.${index}.title`, t(medical ? "editor.question" : "settings.itemTitle"), {
                  area: true,
                  rows: 2,
                  max: 250,
                })}${adminField(
                  `${key}.${index}.${medical ? "hint" : "text"}`,
                  t(medical ? "editor.hint" : "editor.text"),
                  { area: true, rows: medical ? 3 : 5, max: medical ? 3000 : 8000 },
                )}
              </div>
              <div class="ad-editor-footer">
                ${
                  medical
                    ? `<span>${th("editor.answerFormat")}</span>`
                    : /* HTML */ `<label
                        ><input
                          type="checkbox"
                          data-config-path="${key}.${index}.review"
                          ${item.review ? "checked" : ""}
                        />${th("editor.reviewMark")}</label
                      >`
                }${
                  item.id.startsWith("custom")
                    ? /* HTML */ `<button
                        class="ad-button danger"
                        type="button"
                        data-remove-kind="${key}"
                        data-remove-index="${index}"
                      >
                        ${adminIcon("trash")}${th("editor.remove")}
                      </button>`
                    : `<span>${th("editor.default")}</span>`
                }
              </div>
            </div>
          </details>`,
      )
      .join(
        "",
      )}<button class="ad-button" type="button" data-add-kind="${key}">${adminIcon("plus")}${th(medical ? "editor.addMedical" : "editor.addLegal")}</button></div></div>`;
  } else if (adminPage === "privacy") {
    content = /* HTML */ `${legalReviewedNotice("privacyPage.notice")}
      ${adminPanel(
        th("privacyPage.retention"),
        /* HTML */ `<div class="ad-fields">
          ${adminField("studio.retention", t("privacyPage.retentionField"), {
            area: true,
            rows: 4,
            max: 2000,
            placeholder: t("privacyPage.retentionPlaceholder"),
          })}${adminField("studio.recipients", t("privacyPage.recipients"), {
            area: true,
            rows: 4,
            max: 2000,
            placeholder: t("privacyPage.recipientsPlaceholder"),
          })}
        </div>`,
      )}${adminPanel(
        th("privacyPage.edit"),
        `${adminField("app.privacyTemplate", t("privacyPage.template"), { area: true, rows: 20, max: 18000, help: th("privacyPage.templateHelp") })}<div class="ad-notice" style="margin:20px 0 0">${th("privacyPage.generalOnly")}</div>`,
      )}`;
  } else if (adminPage === "ipad") {
    const secure = window.isSecureContext,
      ready = !!window.jspdf?.jsPDF;
    const testFile = new File(["INKFORM"], "test.pdf", { type: "application/pdf" });
    const native = canSharePdf(testFile),
      standalone =
        !!navigator.standalone || window.matchMedia("(display-mode: standalone)").matches;
    content =
      languagesHint() +
      adminPanel(
        th("ipad.check"),
        /* HTML */ `<div class="ipad-checks">
          <div>
            <span>${th("ipad.start")}</span
            ><strong
              >${th(location.protocol === "file:" ? "ipad.startFile" : secure ? "ipad.startSecure" : "ipad.startPreview")}</strong
            >
          </div>
          <div>
            <span>${th("ipad.pdf")}</span><strong>${th(ready ? "ipad.pdfReady" : "ipad.pdfLoading")}</strong>
          </div>
          <div>
            <span>${th("ipad.share")}</span
            ><strong>${th(native ? "ipad.shareAvailable" : "ipad.shareFallback")}</strong>
          </div>
          <div>
            <span>${th("ipad.offline")}</span>
            <strong data-offline-status
              >${th(location.protocol === "file:" ? "ipad.offlineFile" : document.documentElement.dataset.offlineReady === "true" ? "offline.ready" : "ipad.offlinePending")}</strong
            >
          </div>
          <div>
            <span>${th("ipad.home")}</span
            ><strong>${th(standalone ? "ipad.homeActive" : "ipad.homeSetup")}</strong>
          </div>
        </div>`,
      ) +
      adminPanel(
        th("ipad.details"),
        /* HTML */ `<div class="ipad-checks ipad-details" data-offline-details></div>
          <div class="ad-actions-row" style="margin-top:20px">
            <button class="ad-button" type="button" data-admin-action="look-for-update">
              ${adminIcon("download")}${th("ipad.lookForUpdate")}
            </button>
          </div>`,
      ) +
      adminPanel(
        th("ipad.step1"),
        /* HTML */ `<p class="ad-section-copy">${th("ipad.step1Copy")}</p>
          <div class="ad-actions-row">
            <button class="ad-button" type="button" data-admin-action="copy-link">
              ${adminIcon("external")}${th("ipad.copyLink")}
            </button>
            <button class="ad-button" type="button" data-admin-action="install">
              ${adminIcon("tablet")}${th("admin.home")}
            </button>
          </div>`,
      ) +
      adminPanel(
        th("ipad.step2"),
        /* HTML */ `<p class="ad-section-copy">${th("ipad.step2Copy")}</p>
          <div class="ad-notice" style="margin:0">${th("ipad.step2Notice")}</div>`,
      ) +
      adminPanel(
        th("ipad.step3"),
        /* HTML */ `<p class="ad-section-copy">${th("ipad.step3Copy")}</p>
          <button class="ad-button primary" type="button" data-admin-action="test-files">
            ${adminIcon("download")}${th("ipad.test")}
          </button>`,
      ) +
      adminPanel(
        th("ipad.daily"),
        /* HTML */ `<ol class="ipad-steps">
            <li>${th("ipad.daily1")}</li>
            <li>${th("ipad.daily2")}</li>
            <li>${th("ipad.daily3")}</li>
            <li>${th("ipad.daily4")}</li>
            <li>${th("ipad.daily5")}</li>
          </ol>
          <p class="ad-preview-note">${th("ipad.dailyNote")}</p>`,
      ) + deviceSettings();
  } else if (adminPage === "backup") {
    content = `${backupPanel()}${restorePanel()}${adminPanel(
      th("appearance.transfer"),
      /* HTML */ `<p class="ad-section-copy">${th("appearance.transferCopy")}</p>
        <div class="ad-actions-row">
          <button class="ad-button" type="button" data-admin-action="export-json">
            ${adminIcon("download")}${th("appearance.exportJson")}</button
          ><button class="ad-button" type="button" data-admin-action="export-html">
            ${adminIcon("doc")}${th("appearance.exportHtml")}
          </button>
        </div>
        <p class="ad-preview-note">${th("appearance.transferNote")}</p>`,
    )}${adminPanel(
      th("contents.title"),
      /* HTML */ `<dl class="contents-list">
          <dt>${th("contents.backup")}</dt>
          <dd>${th("contents.backupItems")}</dd>
          <dt>${th("contents.studio")}</dt>
          <dd>${th("contents.studioItems")}</dd>
          <dt>${th("contents.nowhere")}</dt>
          <dd>${th("contents.nowhereItems")}</dd>
        </dl>`,
    )}`;
  }
  if (TEXT_PAGES.includes(adminPage)) content = textTabs() + staleNotice() + languageSwitch() + content;
  else if (adminPage === "overview") content = staleNotice() + content;
  $("admin-section").innerHTML = brokenNotice() + content;
  if (adminPage === "export") {
    exportFeature.preview();
    exportFeature.usage();
  }
  if (adminPage === "ipad") showOfflineDetails().catch(() => {});
  updateAdminChrome();
  updateThemeButtons();
}
// In the assistant the bar holds only "finish"; the setup is saved as a whole, never in parts.
function updateAdminChrome() {
  const changed = adminChanged(),
    setup = adminPage === "setup",
    finishing = setup && setupWay === "new";
  $("admin-savebar").hidden = !!settingsBroken || (setup && !finishing) || (["income", "retention", "languages"].includes(adminPage) && !changed);
  $("admin-savebar").classList.toggle("unsaved", changed || finishing);
  $("admin-discard").hidden = $("admin-save").hidden = finishing;
  $("admin-setup-finish").hidden = !finishing;
  $("admin-save-state").textContent = t(finishing ? "setup.barState" : changed ? "savebar.unsaved" : "savebar.saved");
  $("admin-save-detail").textContent = finishing
    ? t("setup.barDetail")
    : changed
    ? t("savebar.unsavedDetail")
    : storageWorking
      ? settings.savedAt
        ? t("savebar.savedAt", { zeit: timeFormat(new Date(settings.savedAt)) })
        : t("savebar.local")
      : t("savebar.session");
  $("admin-discard").disabled = !changed;
  const name = (adminDraft?.studio.name || settings.studio.name).trim();
  $("admin-workspace-name").textContent = name || t("admin.workspaceDefault");
  $("admin-avatar").textContent = studioInitials(name);
}
function configError(message) {
  $("admin-error").textContent = message;
  $("admin-error").hidden = false;
  $("admin-error").focus();
  $("admin-error").scrollIntoView({ block: "center" });
}
function applySettings(next, { initial = false } = {}) {
  const previous = settings;
  const medicalAnswers = new Map(
    MEDICAL.map((q) => [
      q.id,
      {
        definition: JSON.stringify(q),
        value: choiceValue(q.id),
        note: $(`note-${q.id}`)?.value || "",
      },
    ]),
  );
  const legalAnswers = new Map(
    LEGAL.map((item) => [
      item.id,
      {
        definition: JSON.stringify({ ...item, review: !!item.review }),
        checked: !!$(item.id)?.checked,
      },
    ]),
  );
  const privacyChanged =
    JSON.stringify(previous.studio) !== JSON.stringify(next.studio) ||
    previous.app.privacyTemplate !== next.app.privacyTemplate;
  if (!initial) {
    // The note stays in the customer form, so it is written in the customer's language.
    clearSignature(inLanguage(customerLanguage, () => t("signature.settingsChanged")));
    invalidatePdf();
  }
  settings = next;
  setCurrency(next.locale.currency);
  if (!customerLanguage || ![...offeredLanguages(next), formStartLanguage()].includes(customerLanguage)) customerLanguage = formStartLanguage();
  const previousShown = shown ?? previous;
  renderShown();
  if (initial || !dirty || $("artist").value === previous.app.defaultArtist)
    $("artist").value = next.app.defaultArtist;
  $("artist").defaultValue = next.app.defaultArtist;
  if (!initial) {
    MEDICAL.forEach((q) => {
      const answer = medicalAnswers.get(q.id);
      if (answer && answer.definition === JSON.stringify(q) && answer.value) {
        form.querySelector(`input[name="${q.id}"][value="${answer.value}"]`).checked = true;
        $(`note-${q.id}`).value = answer.note;
        $(`details-${q.id}`).hidden = answer.value !== "yes";
      }
    });
    LEGAL.forEach((item) => {
      const answer = legalAnswers.get(item.id);
      if (
        answer &&
        answer.definition === JSON.stringify({ ...item, review: !!item.review }) &&
        !(item.id === "privacy" && privacyChanged)
      )
        $(item.id).checked = answer.checked;
    });
    if (previousShown.app.photoText !== shown.app.photoText)
      form.querySelectorAll('input[name="photo"]').forEach((input) => (input.checked = false));
    $("error-summary").hidden = true;
    $("medical-notice").hidden = !MEDICAL.some((q) => choiceValue(q.id) === "yes");
    inLanguage(customerLanguage, updateProgress);
  }
}
// The form's own texts in the customer language, rendered with that language's interface texts.
function renderShown() {
  shown = contentIn(settings, customerLanguage);
  studio = { ...shown.studio };
  MEDICAL.splice(0, MEDICAL.length, ...clone(shown.medical));
  LEGAL.splice(0, LEGAL.length, ...clone(shown.legal));
  inLanguage(customerLanguage, () => {
    renderQuestionnaire();
    renderStudio();
    renderLanguageChoice();
    $("customer-brand").textContent = shown.app.brand;
    document.title = pageTitle(shown.app.brand);
    $("customer-headline").textContent = shown.app.headline;
    $("customer-description").textContent = shown.app.description;
    $("customer-eyebrow").textContent = shown.app.eyebrow;
    $("signature-confirmation").textContent = shown.app.signatureText;
    $("photo-text").textContent = shown.app.photoText;
  });
}
// Up to three languages as flag buttons side by side, from four on a list (flag and name).
const LANGUAGE_BUTTONS_MAX = 3;
function renderLanguageChoice(offered = offeredLanguages(settings)) {
  const group = $("customer-language");
  group.hidden = offered.length < 2;
  group.innerHTML =
    offered.length > LANGUAGE_BUTTONS_MAX
      ? `<select class="language-select" id="customer-language-select" aria-label="${th("customer.language")}">${offered
          .map((code) => {
            const region = languageRegion(code);
            return `<option value="${escapeHtml(code)}" lang="${escapeHtml(code)}"${code === customerLanguage ? " selected" : ""}>${region ? flagEmoji(region) + " " : ""}${escapeHtml(languageName(code))}</option>`;
          })
          .join("")}</select>`
      : languageButtons(offered, customerLanguage, "customer-language");
}
function languageButtons(codes, current, attribute) {
  return codes
    .map((code) => {
      const name = escapeHtml(languageName(code));
      return `<button type="button" class="language-button" data-${attribute}="${escapeHtml(code)}" lang="${escapeHtml(code)}" aria-pressed="${code === current}" aria-label="${name}" title="${name}">${languageMark(code)}</button>`;
    })
    .join("");
}
// A new language mid-form keeps the entries and health answers; declarations, the photo choice
// and the signature must be given again in the language the customer now reads.
// force: shown again although the code stays (its texts changed, see changePacks).
function switchCustomerLanguage(code, force = false) {
  if (!(offeredLanguages(settings).includes(code) || (force && code === formStartLanguage()))) return;
  if (code === customerLanguage && !force) return;
  const answers = MEDICAL.map((q) => [q.id, choiceValue(q.id), $(`note-${q.id}`)?.value ?? ""]);
  const touched = dirty;
  customerLanguage = code;
  if (adminOpen) useLanguage(language().code);
  else useLanguage(code);
  renderShown();
  for (const [id, value, note] of answers) {
    if (!value) continue;
    form.querySelector(`input[name="${id}"][value="${value}"]`).checked = true;
    $(`note-${id}`).value = note;
    $(`details-${id}`).hidden = value !== "yes";
  }
  form.querySelectorAll('input[name="photo"]').forEach((input) => (input.checked = false));
  $("sober").checked = false;
  clearSignature(touched ? inLanguage(code, () => t("signature.languageChanged")) : "");
  $("medical-notice").hidden = !MEDICAL.some((q) => choiceValue(q.id) === "yes");
  updatePriceBalance();
  updateProgress();
}
$("customer-language").addEventListener("change", (event) => {
  if (event.target.id !== "customer-language-select") return;
  switchCustomerLanguage(event.target.value);
  $("customer-language-select")?.focus();
});
$("customer-language").addEventListener("click", (event) => {
  const button = event.target.closest("[data-customer-language]");
  if (!button) return;
  const code = button.dataset.customerLanguage;
  switchCustomerLanguage(code);
  $("customer-language").querySelector(`[data-customer-language="${code}"]`)?.focus();
});
const PRIVACY_REQUIRED = ["retention", "recipients"];
function saveAdmin() {
  let next;
  if (settingsBroken) {
    configError(t("settingsLocked.noSave"));
    return false;
  }
  // Retention and recipients are part of the privacy notice. Left empty, the customer form refuses
  // to create the PDF and asks for the PIN in front of the customer, so they are refused here instead.
  const missing = PRIVACY_REQUIRED.filter((key) => !adminDraft.studio[key].trim());
  if (missing.length) {
    if (adminPage !== "privacy" || editLanguage) {
      editLanguage = null;
      adminPage = "privacy";
      renderAdminSection();
    }
    showFieldProblems(missing.map((key) => ({ id: `admin-studio-${key}`, message: t("setup.required") })));
    return false;
  }
  // Compared on the raw draft, like the snapshot taken when the box was ticked.
  const reviewConfirmed = legalReviewSnapshot !== null && legalReviewSnapshot === legalTexts(adminDraft);
  try {
    next = validateSettings(markStale(validateSettings(adminDraft), settings, DEFAULT_SETTINGS));
  } catch (error) {
    const input = error.translation && showTranslationField(error.translation.code, error.translation.field);
    if (!input) configError(error.message);
    else {
      input.setAttribute("aria-invalid", "true");
      input.insertAdjacentHTML("afterend", `<small class="ad-field-error" role="alert">${escapeHtml(error.message)}</small>`);
    }
    return false;
  }
  parkedStale.clear();
  const reviewWithdrawn = next.legalReviewed && !keepLegalReview(settings, next, reviewConfirmed);
  if (reviewWithdrawn) next.legalReviewed = false;
  legalReviewSnapshot = null;
  const changed = JSON.stringify(next) !== JSON.stringify(settings);
  if (changed) next.savedAt = new Date().toISOString();
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    storageWorking = true;
  } catch (_) {
    storageWorking = false;
  }
  if (changed) applySettings(next);
  else settings = next;
  adminDraft = clone(settings);
  // The page may still show the ticked box: draw it anew without the mark.
  if (reviewWithdrawn) renderAdminSection();
  updateAdminChrome();
  $("admin-error").hidden = true;
  // Not stored for good weighs more than the withdrawn mark; the box on the page shows that anyway.
  toast(
    !storageWorking
      ? t("savebar.sessionToast")
      : reviewWithdrawn
        ? t("editor.legalReviewWithdrawn")
        : t("savebar.savedToast"),
  );
  return true;
}
function openAdmin(page = "overview") {
  adminAccess.request(() => openAdminAuthorized(page));
}
function openAdminAuthorized(page = "overview") {
  if (!adminAccess.isUnlocked()) return;
  useLanguage(operatorLanguage());
  $("completion-screen").hidden = true;
  if (!adminOpen) {
    adminDraft = clone(settings);
    editLanguage = null;
  }
  adminPage = needsSetup() ? "setup" : ADMIN_PAGES[page] ? page : "overview";
  adminOpen = true;
  $("customer-app").hidden = true;
  $("admin-app").hidden = false;
  document.title = pageTitle();
  history.replaceState(null, "", "#admin");
  renderAdminSection();
  toPageTop();
  $("admin-page-title").tabIndex = -1;
  $("admin-page-title").focus({ preventScroll: true });
}
function finishAdminLeave() {
  if (pendingConsent && !pendingConsent.confirmed) {
    showCompletion();
    return;
  }
  try {
    sessionStorage.removeItem("inkform.completion");
  } catch (_) {}
  $("completion-screen").hidden = true;
  adminAccess?.lock();
  dropIconDraft();
  missingShown = false;
  incomeFeature?.lock();
  adminOpen = false;
  $("admin-app").hidden = true;
  $("customer-app").hidden = false;
  adminDraft = null;
  useLanguage(customerLanguage);
  history.replaceState(null, "", "#start");
  document.title = pageTitle(settings.app.brand);
  toPageTop();
  resizeCanvas();
  $("studio-open").focus({ preventScroll: true });
}
let completionSetup = false;
function completionTexts() {
  const setup = completionSetup;
  $("completion-title").textContent = t(setup ? "completion.setupTitle" : "completion.title");
  $("completion-copy").textContent = t(setup ? "completion.setupCopy" : "completion.copy");
  $("completion-unlock").textContent = t(setup ? "completion.setupUnlock" : "completion.unlock");
}
function showCompletion(setup = false) {
  document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
  if (adminOpen) useLanguage(customerLanguage);
  adminOpen = false;
  adminDraft = null;
  adminAccess?.lock();
  dropIconDraft();
  missingShown = false;
  incomeFeature?.lock();
  $("customer-app").hidden = true;
  $("admin-app").hidden = true;
  $("completion-screen").hidden = false;
  completionSetup = setup;
  completionTexts();
  if (!setup)
    try {
      sessionStorage.setItem("inkform.completion", "true");
    } catch (_) {}
  $("completion-title").focus();
}
$("completion-unlock").addEventListener("click", () => {
  adminAccess.request(() =>
    restoring.then(() => {
      openAdminAuthorized("overview");
      if (pendingConsent && !pendingConsent.confirmed) renderPdfArtifact(pendingConsent);
    }),
  );
});
function requestAdminLeave() {
  if (adminChanged()) showDialog("admin-leave-dialog");
  else finishAdminLeave();
}
// Share sheet ("In Dateien sichern") where available, otherwise a browser download. Call it
// synchronously from the tap, so Safari keeps the user activation.
function saveFile(file) {
  let native = false;
  try {
    native = !!(window.isSecureContext && navigator.share && navigator.canShare?.({ files: [file] }));
  } catch (_) {}
  if (!native) {
    downloadFile(file, file.name);
    return Promise.resolve("download");
  }
  return navigator.share({ files: [file] }).then(() => "share");
}
function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// The studio settings file is built synchronously (the logo is kept in memory), so the share
// sheet opens within the tap, as Safari requires.
function exportStudioSettings() {
  if (settingsBroken) {
    configError(t("settingsLocked.noExport"));
    return;
  }
  if (adminChanged()) {
    configError(t("exportSettings.unsaved"));
    return;
  }
  const file = new File(
    [
      JSON.stringify(
        createStudioSettings({
          settings: validateSettings(settings),
          theme: document.documentElement.dataset.theme,
          logo: ownLogo ?? builtInLogo,
          icon: ownIcon ?? builtInIconBytes,
          retention: readRetention(localStorage),
          backupDays: readBackupDays(localStorage),
          packs: installedPacks,
        }),
        null,
        2,
      ),
    ],
    `${t("file.studioSettings")}_${localDate()}.json`,
    { type: "application/json" },
  );
  saveFile(file).then(
    () => toast(t("studioFile.saved", { datei: file.name })),
    (error) => toast(t(error.name === "AbortError" ? "save.aborted" : "save.failed")),
  );
}
// The app as one HTML file with the saved settings; it keeps the built-in logo (an own logo travels
// in the studio settings file).
function exportHtml() {
  if (settingsBroken) {
    configError(t("settingsLocked.noExport"));
    return;
  }
  if (adminChanged()) {
    configError(t("exportSettings.unsaved"));
    return;
  }
  // The packs of the languages the file shows, so it starts with them in a fresh browser, offline.
  const used = [settings.locale.content, settings.locale.studio, ...settings.locale.customer, ...Object.keys(settings.translations ?? {}), operatorLanguage()];
  const languages = Object.fromEntries([...new Set(used)].filter((code) => installedPacks[code]).map((code) => [code, installedPacks[code]]));
  const payload = { ...clone(settings), theme: document.documentElement.dataset.theme, languages };
  const doc = new DOMParser().parseFromString(APP_SOURCE_HTML, "text/html");
  doc.getElementById("inkform-config").textContent = JSON.stringify(payload).replace(
    /</g,
    "\\u003c",
  );
  doc.documentElement.dataset.theme = payload.theme;
  doc.querySelectorAll("[data-hosted-only]").forEach((node) => node.remove());
  downloadFile(
    new Blob(["<!DOCTYPE html>\n" + doc.documentElement.outerHTML], {
      type: "text/html;charset=utf-8",
    }),
    `${t("file.studioHtml")}_${localDate()}.html`,
  );
  toast(t("exportSettings.html"));
}
function setTheme(theme, persist = true) {
  if (!["light", "dark"].includes(theme)) theme = "dark";
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content =
    theme === "dark" ? "#141414" : "#f6f6f6";
  if (persist)
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (_) {}
  updateThemeButtons();
}
function updateThemeButtons() {
  const theme = document.documentElement.dataset.theme || "dark";
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    button.innerHTML =
      adminIcon(theme === "dark" ? "sun" : "moon") +
      /* HTML */ `<span>${th(theme === "dark" ? "theme.light" : "theme.dark")}</span>`;
    button.setAttribute("aria-label", t(theme === "dark" ? "theme.lightOn" : "theme.darkOn"));
  });
  document
    .querySelectorAll("[data-set-theme]")
    .forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.setTheme === theme)),
    );
}
document
  .querySelectorAll("[data-theme-toggle]")
  .forEach((button) =>
    button.addEventListener("click", () =>
      setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"),
    ),
  );
$("admin-preview").addEventListener("click", requestAdminLeave);
$("admin-save").addEventListener("click", saveAdmin);
$("admin-discard").addEventListener("click", () => showDialog("admin-discard-dialog"));
$("admin-discard-confirm").addEventListener("click", () => {
  $("admin-discard-dialog").close();
  if (adminPage === "setup") {
    setupWay = null;
    setupYears = null;
    setupError = "";
  }
  adminDraft = clone(settings);
  renderAdminSection();
  toast(t("savebar.discarded"));
});
$("admin-leave-discard").addEventListener("click", () => {
  $("admin-leave-dialog").close();
  finishAdminLeave();
});
$("admin-leave-save").addEventListener("click", () => {
  if (saveCurrent()) {
    $("admin-leave-dialog").close();
    finishAdminLeave();
  } else $("admin-leave-dialog").close();
});
$("admin-defaults-confirm").addEventListener("click", () => {
  adminDraft = clone(DEFAULT_SETTINGS);
  $("admin-defaults-dialog").close();
  renderAdminSection();
  toast(t("defaults.loaded"));
});
$("admin-app").addEventListener("change", (event) => {
  if (event.target.id !== "backup-interval" || !adminAccess.isUnlocked()) return;
  try {
    localStorage.setItem(BACKUP_INTERVAL_KEY, event.target.value);
  } catch (_) {}
  renderAdminSection();
});
$("admin-app").addEventListener("change", (event) => {
  const el = event.target;
  if (!adminAccess.isUnlocked()) return;
  if (el.id === "operator-language") {
    chooseOperatorLanguage(el.value);
  } else if (el.dataset.appText && translateCode) {
    saveAppText(el.dataset.appText);
    return;
  } else if (el.id === "app-tr-name" && translateCode) {
    renameAppLanguage(el);
    return;
  } else if (el.id === "app-tr-group" || el.id === "app-tr-missing") {
    if (el.id === "app-tr-group") translateGroup = el.value;
    else translateMissing = el.checked;
    renderAdminSection();
    $(el.id)?.focus();
    return;
  } else if (adminDraft && el.id === "locale-studio") {
    adminDraft.locale.studio = el.value;
    if (!adminDraft.locale.customer.includes(el.value)) adminDraft.locale.customer.unshift(el.value);
  } else if (adminDraft && el.dataset.localeCustomer) {
    const code = el.dataset.localeCustomer,
      others = adminDraft.locale.customer.filter((c) => c !== code);
    adminDraft.locale.customer = el.checked ? [...others, code] : others;
  } else if (adminDraft && el.dataset.localeReviewed && el.checked) {
    delete adminDraft.translations[el.dataset.localeReviewed].draft;
  } else if (adminDraft && el.dataset.legalReviewed !== undefined) {
    adminDraft.legalReviewed = el.checked;
    legalReviewSnapshot = el.checked ? legalTexts(adminDraft) : null;
    renderAdminSection();
    updateAdminChrome();
    $("legal-reviewed")?.focus();
    return;
  } else return;
  renderAdminSection();
  updateAdminChrome();
});
$("admin-app").addEventListener("input", (event) => {
  if (event.target.getAttribute("aria-invalid") === "true" && event.target.parentElement.querySelector(".setup-required")) {
    event.target.removeAttribute("aria-invalid");
    event.target.parentElement.querySelector(".setup-required").remove();
    document.querySelector(`#admin-error [data-jump-field="${event.target.id}"]`)?.remove();
    if (!document.querySelector("#admin-error [data-jump-field]")) $("admin-error").hidden = true;
  }
  if (["setup-pdf-years", "setup-income-years"].includes(event.target.id))
    setupYears = { pdfYears: $("setup-pdf-years").value, incomeYears: $("setup-income-years").value };
  const translated = event.target.dataset.translationField;
  if (translated) {
    const tr = (adminDraft.translations[editLanguage] ??= emptyTranslation());
    if (event.target.value.trim()) setField(tr, translated, event.target.value);
    else dropField(tr, translated);
    const key = `${editLanguage}|${translated}`,
      edited = event.target.value.normalize("NFC").trim() !== (fieldOf(settings.translations[editLanguage], translated) ?? ""),
      box = event.target.closest(".ad-field");
    box.querySelector(".ad-field-error")?.remove();
    event.target.removeAttribute("aria-invalid");
    let changed = false;
    if (edited && tr.stale?.includes(translated)) {
      parkedStale.set(key, tr.staleBase[translated]);
      settleField(tr, translated);
      changed = true;
    } else if (!edited && parkedStale.has(key)) {
      markField(tr, translated, parkedStale.get(key));
      parkedStale.delete(key);
      changed = true;
    }
    if (changed) {
      const stale = !!tr.stale?.includes(translated);
      const notice = box.querySelector(".ad-stale");
      box.classList.toggle("stale", stale);
      if (notice) notice.hidden = !stale;
      else if (stale) {
        renderAdminSection();
        $(event.target.id)?.focus();
      }
      document.querySelectorAll("[data-stale-notice]").forEach((n) => n.replaceWith(...htmlNodes(staleNotice())));
      document.querySelector(".ad-lang-switch")?.replaceWith(...htmlNodes(languageSwitch()));
    }
    updateAdminChrome();
    $("admin-error").hidden = true;
    return;
  }
  const path = event.target.dataset.configPath;
  if (!path) return;
  const keys = path.split("."),
    last = keys.pop();
  let target = adminDraft;
  for (const key of keys) target = target[key];
  target[last] = event.target.type === "checkbox" ? event.target.checked : event.target.value;
  const editor = event.target.closest(".ad-editor");
  if (editor && last === "title")
    editor.querySelector(".ad-editor-name").textContent = event.target.value;
  if (path.startsWith("app."))
    document
      .querySelectorAll(`[data-preview="${last}"]`)
      .forEach(
        (node) =>
          (node.textContent =
            event.target.value || (last === "defaultArtist" ? t("preview.artist") : "")),
      );
  updateAdminChrome();
  if (!document.querySelector("#admin-error [data-jump-field]")) $("admin-error").hidden = true;
});
$("admin-app").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.jumpField && $(button.dataset.jumpField)) return jumpToField($(button.dataset.jumpField));
  if (button.dataset.adminPage) {
    // The sidebar and the tabs are drawn anew: keep the focus on the same entry, else on the heading.
    const area = button.closest("#admin-nav") ? "#admin-nav" : button.closest(".ad-tabs") ? ".ad-tabs" : null;
    if (needsSetup() && button.dataset.adminPage !== "setup") {
      toast(t("setup.finishFirst"));
      return;
    }
    adminPage = button.dataset.adminPage;
    translationImport = null;
    renderAdminSection();
    toPageTop();
    (area && document.querySelector(`${area} [data-admin-page="${button.dataset.adminPage}"]`) || $("admin-page-title")).focus({ preventScroll: true });
  }
  if (button.dataset.setTheme) setTheme(button.dataset.setTheme);
  if (button.dataset.translateApp) {
    adminPage = "languages";
    translationImport = null;
    translateCode = button.dataset.translateApp;
    translateGroup = null;
    translateMissing = false;
    renderAdminSection();
    toPageTop();
  }
  if (button.dataset.removeLanguage) removeAppLanguage(button.dataset.removeLanguage);
  if (button.dataset.installPack) installListedPack(button.dataset.installPack);
  if (button.dataset.comparePack) installListedPack(button.dataset.comparePack);
  if (button.dataset.editTexts) {
    editLanguage = button.dataset.editTexts;
    adminPage = "content";
    renderAdminSection();
    toPageTop();
  }
  if (button.dataset.editLanguage) {
    editLanguage = button.dataset.editLanguage === adminDraft.locale.content ? null : button.dataset.editLanguage;
    renderAdminSection();
  }
  if (button.dataset.staleJump) {
    const field = adminDraft.translations[button.dataset.staleJump]?.stale?.[0];
    if (field) showTranslationField(button.dataset.staleJump, field);
  }
  if (button.dataset.settleField) {
    const field = button.dataset.settleField;
    parkedStale.delete(`${editLanguage}|${field}`);
    settleField(adminDraft.translations[editLanguage], field);
    renderAdminSection();
    $(fieldId(editLanguage, field))?.closest(".ad-field").scrollIntoView({ block: "center", behavior: "instant" });
    updateAdminChrome();
  }
  if (button.dataset.addKind) {
    const key = button.dataset.addKind;
    if (adminDraft[key].length >= 40) {
      configError(t("editor.max"));
      return;
    }
    const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    adminDraft[key].push(
      key === "medical"
        ? {
            id: "customMedical_" + suffix,
            title: t("editor.newMedicalTitle"),
            hint: t("editor.newMedicalHint"),
          }
        : {
            id: "customLegal_" + suffix,
            title: t("editor.newLegalTitle"),
            text: t("editor.newLegalText"),
            review: true,
          },
    );
    renderAdminSection();
    const editor = $("admin-section").querySelector(".ad-editor:last-of-type");
    editor.open = true;
    editor.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  if (button.dataset.removeKind) {
    const key = button.dataset.removeKind,
      index = Number(button.dataset.removeIndex);
    const item = adminDraft[key][index];
    if (item?.id.startsWith("custom"))
      askConfirm({
        title: t("ask.item.title", { titel: item.title?.trim() || t("editor.remove") }),
        text: t("ask.item.copy"),
        confirm: t("editor.remove"),
      }).then((yes) => {
        // Looked up again: the list may have changed while the question was open.
        const at = adminDraft[key].indexOf(item);
        if (!yes || at < 0 || !adminAccess.isUnlocked()) return;
        adminDraft[key].splice(at, 1);
        renderAdminSection();
      });
  }
  switch (button.dataset.adminAction) {
    case "language-add":
      addAppLanguage();
      break;
    case "translation-download":
      downloadTranslation();
      break;
    case "translation-upload":
      chooseTranslationFile(adminPage === "languages" && translateCode && installedPacks[translateCode] && !translationImport ? translateCode : null);
      break;
    case "translation-apply":
      applyTranslationImport();
      break;
    case "translation-cancel":
      translationImport = null;
      renderAdminSection();
      break;
    case "translate-back":
      translateCode = null;
      renderAdminSection();
      toPageTop();
      break;
    case "setup-finish":
      finishSetup();
      break;
    case "setup-back":
      if (adminChanged() || setupYears) {
        showDialog("admin-discard-dialog");
        break;
      }
    // falls through
    case "setup-new":
      setupWay = button.dataset.adminAction === "setup-new" ? "new" : null;
      setupError = "";
      if (!setupWay) {
        adminDraft = clone(settings);
        setupYears = null;
      } else setupStudioLanguage(language().code);
      renderAdminSection();
      break;
    case "setup-file":
      setupPicker.click();
      break;
    case "sample-load":
      loadSamples();
      break;
    case "sample-remove":
      removeSamples();
      break;
    case "backup-create":
      if (adminPage !== "backup") openAdminAuthorized("backup");
      createBackup();
      break;
    case "backup-save":
      saveBackup();
      break;
    case "backup-restore":
      backupPicker.click();
      break;
    case "broken-save":
      saveBrokenSettings();
      break;
    case "logo-choose":
      logoPicker.click();
      break;
    case "logo-remove":
      removeLogo();
      break;
    case "icon-choose":
    case "icon-background":
    case "icon-accept":
    case "icon-cancel":
    case "icon-remove":
      iconAction(button.dataset.adminAction, button.dataset.background).catch((error) => toast(t("icon.failed", { fehler: error.message })));
      break;
    case "pending":
      if (pendingConsent && !pendingConsent.confirmed) renderPdfArtifact(pendingConsent);
      break;
    case "guide": {
      const bytes = Uint8Array.from(atob(OWNER_GUIDE_BASE64), (ch) => ch.charCodeAt(0));
      presentPdfArtifact(
        new Blob([bytes], { type: "application/pdf" }),
        `${t("file.guide")}.pdf`,
        OWNER_GUIDE_PAGES,
        { isReport: true, reportTitle: t("guide.title") },
      );
      break;
    }
    case "preview":
      requestAdminLeave();
      break;
    case "test-files":
      runFilesTest();
      break;
    case "pack-index-reload":
      loadPackIndex();
      renderAdminSection();
      break;
    case "look-for-update":
      if (!window.inkformLookForUpdate) toast(t("ipad.updateUnavailable"));
      else
        window
          .inkformLookForUpdate()
          .then((result) =>
            toast(t({ loading: "ipad.updateLoading", busy: "ipad.updateBusy" }[result] ?? "ipad.updateNone")),
          )
          .catch(() => toast(t("ipad.updateFailed")))
          .finally(showOfflineDetails);
      break;
    case "install":
      showDialog("install-dialog");
      break;
    case "copy-link":
      if (location.protocol === "https:")
        navigator.clipboard
          ?.writeText(location.origin + location.pathname)
          .then(() => toast(t("ipad.linkCopied")))
          .catch(() => toast(t("ipad.linkManual")));
      else toast(t("ipad.noLink"));
      break;
    case "export-json":
      exportStudioSettings();
      break;
    case "export-html":
      exportHtml();
      break;
    case "defaults":
      showDialog("admin-defaults-dialog");
      break;
    case "reset-open":
      openReset();
      break;
  }
});
// What the customisations of a file replace: studio, texts, languages, then one line per part.
function customisationLines(data) {
  const s = data.settings,
    unchanged = t("studioFile.unchanged"),
    years = (n) => (n ? t("studioFile.years", { anzahl: n }) : t("studioFile.noYears"));
  return [
    t("studioFile.replaces", {
      studio: s.studio.name || "–",
      fragen: s.medical.length,
      texte: s.legal.length,
      sprachen: s.locale.customer.map((code) => (hasLanguage(code) ? translator(code).name : (data.languages?.[code]?.name ?? code))).join(", "),
    }),
    [
      t("studioFile.theme", { wert: data.theme ? t(data.theme === "dark" ? "studioFile.themeDark" : "studioFile.themeLight") : unchanged }),
      t("studioFile.logo", { wert: data.logo === undefined ? unchanged : t(data.logo ? "studioFile.logoOwn" : "studioFile.logoBuiltIn") }),
      t("studioFile.icon", { wert: data.icon === undefined ? unchanged : t(data.icon ? "studioFile.iconOwn" : "studioFile.iconBuiltIn") }),
      t("studioFile.retention", {
        wert: data.retention ? t("studioFile.retentionYears", { pdf: years(data.retention.pdfYears), namen: years(data.retention.incomeYears) }) : unchanged,
      }),
      t("studioFile.interval", { wert: data.backupDays ? t("backup.days", { anzahl: data.backupDays }) : unchanged }),
    ].join("\n"),
  ];
}
function studioPreview(data) {
  return {
    title: data.createdAt ? t("studioFile.question", { datum: timeFormat(new Date(data.createdAt)) }) : t("studioFile.questionOld"),
    text: [...customisationLines(data), t("studioFile.untouched"), ...(data.version ? [t("file.version", { version: data.version })] : [])].join("\n\n"),
  };
}
window.addEventListener("keydown", (event) => {
  if (adminOpen && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    saveCurrent();
  }
});
window.addEventListener("hashchange", () => {
  if (location.hash === "#admin" && !adminOpen) openAdmin();
  else if (adminOpen && location.hash !== "#admin") {
    history.replaceState(null, "", "#admin");
    requestAdminLeave();
  }
});
adminAccess = createAdminAccess({
  onShow: (group, configured) => fillOperatorLanguage(group, !configured),
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  },
  onExternalLock: () => {
    if (adminOpen) showCompletion();
  },
});
incomeFeature = createIncomeFeature({
  isUnlocked: () => adminAccess.isUnlocked(),
  createPdf: (options) => createPdfDocument(window.jspdf.jsPDF, options),
  drawLogo: drawPdfLogo,
  unsupportedChars: unsupportedPdfChars,
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  },
  escape: escapeHtml,
  money: formatMoney,
  parseMoney: moneyCents,
  currency: () => settings.locale.currency,
  today: localDate,
  notify: toast,
  download: downloadFile,
  showReport: (blob, name, pages) => presentPdfArtifact(blob, name, pages, { isReport: true }),
  onChange: () => {
    try {
      rememberRemoved();
    } catch (error) {
      toast(t("copies.recordFailed", { fehler: error.message }));
    }
    exportFeature?.sync().catch((error) => console.error("Export-Archiv nicht abgeglichen:", error));
  },
  copies: () => exportFeature?.copies() ?? new Set(),
  hasCopy: (id) => exportFeature.hasCopy(id),
  recordRemoved,
  // An entry marked "PDF nicht mehr in der App" is removed only once its id is in the permanent list.
  beforeRemove: (rows) => {
    const marked = rows.filter((r) => r.pdfRemovedAt).map((r) => r.id);
    if (marked.length) addRemovedIds(localStorage, marked);
  },
  ask: (options) => askConfirm(options),
  removeCopy: async (row) => {
    const remove = await askConfirm({
      title: t("ask.copy.title", { name: row.customer, datum: dateFormat(row.date) }),
      text: t("ask.copy.copy"),
      confirm: t("ask.copy.confirm"),
    });
    if (remove && adminAccess.isUnlocked())
      removePdfCopies([{ id: row.id, updatedAt: row.updatedAt }]).then(
        () => toast(t("copies.removedOne")),
        (error) => toast(t("copies.removeOneFailed", { fehler: error.message })),
      );
  },
});
exportFeature = createExportFeature({
  archive: createIndexedDbFiles(globalThis.indexedDB, ARCHIVE_DB),
  records: () => incomeFeature.list(),
  incomeReport: (rows, scope) => incomeFeature.reportPdf(rows, scope),
  isUnlocked: () => adminAccess.isUnlocked(),
  escape: escapeHtml,
  notify: toast,
  save: saveFile,
  exportLog: () => readExportLog(localStorage),
  removedIds: () => readRemovedIds(localStorage),
  removeCopies: removePdfCopies,
  ask: (options) => askConfirm(options),
  logExport: (entry) => {
    try {
      localStorage.setItem(EXPORT_LOG_KEY, JSON.stringify([...readExportLog(localStorage), entry].slice(-1000)));
    } catch (error) {
      console.error("Export-Protokoll nicht gespeichert:", error);
    }
  },
  today: localDate,
});
try {
  rememberRemoved();
} catch (error) {
  console.error("Gelöschte PDF-Kopien nicht vermerkt:", error);
}
exportFeature.sync().catch((error) => console.error("Export-Archiv nicht abgeglichen:", error));
applySettings(settings, { initial: true });
useLanguage(customerLanguage);
let initialTheme = embeddedConfig?.theme || "dark";
try {
  initialTheme = localStorage.getItem(THEME_KEY) || initialTheme;
} catch (_) {}
setTheme(initialTheme, false);
loadLogo();
loadIcon();
loadBuiltInLogo();
builtInIcon();
// At the first start the offline copy with the icon is only complete once the worker reports it.
navigator.serviceWorker?.addEventListener("message", (event) => {
  if (event.data?.type === "INKFORM_OFFLINE_READY") builtInIcon();
});
if (configLoadError) toast(configLoadError);
$("settings-locked").hidden = !settingsBroken;
$("start").hidden = !!settingsBroken;
document.querySelector("#customer-app > .bottom-bar").hidden = !!settingsBroken;
$("settings-locked-open").addEventListener("click", () => openAdmin());
if (BLANK_EDITION) document.querySelectorAll("[data-studio-only]").forEach((node) => (node.hidden = true));
if (!OWNER_GUIDE_BASE64) document.querySelectorAll('[data-admin-action="guide"]').forEach((node) => (node.hidden = true));
const installing = offerInstall();
const imported = sessionStorage.getItem("inkform.studioImported"),
  restored = sessionStorage.getItem("inkform.restored"),
  fromSetup = sessionStorage.getItem("inkform.fromSetup");
for (const key of ["inkform.studioImported", "inkform.restored", "inkform.fromSetup"]) sessionStorage.removeItem(key);
if (imported) toast(t("studioFile.done"));
if (restored) toast(t("restore.done"));
// Brought in from the assistant: straight on to the overview (after the PIN); after studio
// settings it says what is still to do on this device.
const afterSetup = !!(fromSetup && (imported || restored));
missingShown = afterSetup && !!imported;
pendingStore = createPendingStore({
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: (key) => localStorage.removeItem(key),
  },
  files: createIndexedDbFiles(),
});
let hasPending = false,
  restoring = Promise.resolve(false);
try {
  hasPending = !!pendingStore.read();
} catch (error) {
  toast(error.message);
}
try {
  if (!adminAccess.configured()) {
    if (!installing) firstStart();
  } else if (hasPending || sessionStorage.getItem("inkform.completion")) showCompletion();
  else if (afterSetup) openAdmin("overview");
  else if (location.hash === "#admin" || needsSetup() || settingsBroken) openAdmin();
} catch (error) {
  showCompletion(true);
  toast(error.message);
}
// "Automatisch" on a device whose language came later than this page: look for its pack.
if (operatorChoice() === AUTO && firstDeviceMissing()) followDeviceLanguage();
// An unconfirmed consent from before a reload: keep the thank-you screen and restore it for
// the owner (PDF from this device, or "PDF fehlt" if it cannot be read back).
restoring = restorePending();
