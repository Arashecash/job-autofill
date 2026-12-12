# Job Application Autofill

A Chrome extension that fills job application forms in one click from a profile you set once.

It reads each field the way a person would (label, placeholder, the question around it, `autocomplete`, Workday's `data-automation-id`) and works out what it means, so it handles more than exact label matches:

- **Address splitting:** a form that asks for *Street* and *House number* gets them separately; one that asks for *Address line 1* gets "street + number"; a lone *Address* box gets the whole address.
- **Names:** *Name* next to *Surname* is the first name; a lone *Name* is the full name; *Who referred you? (name)* is left alone.
- **Phones:** next to a country-code picker you get the national number, otherwise `+90 …`. Country-code dropdowns like `Turkey (+90)` are picked from `+90`.
- **Dropdowns, radios and yes/no buttons:** `Turkey` matches `Türkiye`, `Türkei` or `TR`; `Male` matches `Man` or `Männlich`; `12` years matches `10+ years`; "Decline to answer" matches "I don't wish to answer".
- **Languages:** English, German, Dutch, Turkish, French and Spanish field names.
- **Works with** plain HTML forms, React/Vue controlled inputs, `role="combobox"` autocompletes (Greenhouse location), Ant Design dropdowns (Dayforce country, province, phone dialing code), Workday list buttons, LinkedIn Easy Apply, Lever and Ashby-style yes/no buttons, and forms inside iframes.

Resume upload, consent checkboxes and signatures are left for you.

## Use

| How | What it does |
| --- | --- |
| Toolbar button → **Fill this form** | Fills the page |
| `Alt+Shift+F` | Same, without opening the popup (change it at `chrome://extensions/shortcuts`) |
| Right-click → **Job Autofill** | Fill the form, or insert one profile value / saved answer into the field under the cursor |
| Type `/l`, `/g`, `/e`, `/ph`, `/n`, `/a`, `/pf` | Expands to LinkedIn, GitHub, email, phone, name, address, portfolio (Text Blaze style). Add your own on the settings page. |

After filling, fields are outlined: **green** from your profile, **purple** suggested by Claude (review these), **yellow** required and still empty. Click a field and its outline goes away. Fields that already have a value are kept unless you turn on *Replace values already in fields*.

## Install (unpacked)

1. Download or clone this folder (or unzip the release zip).
2. Open `chrome://extensions`, turn on **Developer mode**.
3. **Load unpacked** → pick the folder that contains `manifest.json`.
4. The settings page opens. Fill in your profile, or **Import JSON** from a backup.
5. Pin the extension to the toolbar.

## Saved answers

On the settings page, *Saved answers & shortcuts* holds reusable text. Each answer can have:

- a **shortcut** (e.g. `/why`) that expands while you type;
- **keywords** (comma-separated) — when a form question contains one, that answer fills it, e.g. keywords `why do you want, why are you interested` for a standard "Why us?" answer;
- `{{key}}` placeholders, e.g. `{{fullName}}`, `{{linkedin}}`, `{{fullAddress}}`, `{{location}}`, `{{phone}}`.

## Job tracker (Google Sheets)

Log each application to a Google Sheet in one click. **+ Add this job to tracker** is in the popup, the right-click menu and the message after a fill. You can also turn on a prompt that appears when you press *Submit application*.

The form is pre-filled from the page: company and role from the job posting's structured data, page title or URL (Greenhouse, Lever, Ashby, Workday, LinkedIn), plus the job link, source (LinkedIn, Wellfound, Company site, …), remote/location, salary, today's date and status *Applied*. You check it and click **Save to sheet**. If the job link (or company + role) is already in the sheet, that row is updated instead of a new one being added.

Setup, once (the settings page walks you through it):

1. Settings → **Job tracker** → **Copy script**. The copy already includes your secret key.
2. In your sheet: **Extensions → Apps Script**, paste over `Code.gs`, and set `SHEET_NAME` to your tab name. Save.
3. **Deploy → New deployment → Web app**. Execute as *Me*. Who has access: *Anyone*.
4. Paste the `/exec` URL into settings and click **Test connection**.

The script ([`tracker/Code.gs`](tracker/Code.gs)) finds columns by their header text (`Date applied`, `Company`, `Role`, `Job link`, `Source`, `Status`, …). It writes into the first row with no company, so rows pre-formatted with checkboxes are reused. Dropdown cells snap to an allowed option. It rejects any request without the secret key.

## Optional AI (Claude)

Everything above runs offline. If you add an [Anthropic API key](https://console.anthropic.com/) on the settings page and turn on *Ask Claude about fields the rules could not fill*:

- fields the rules couldn't place (e.g. "Years of Kotlin experience?", "Do you have experience with gRPC?") are sent to Claude with your profile, saved answers and the page text;
- with *Let Claude draft answers to open questions* on, empty textareas get a first-person draft;
- Claude is told to skip anything it can't support from your profile, and never to answer consent or attestation fields. Its answers are outlined in purple.

The key is stored in `chrome.storage.local` in this browser and sent only to `api.anthropic.com`. Calls use the Messages API with JSON-schema output. Opus and Sonnet requests turn on server-side model fallback (`fallbacks: "default"`) so a declined request is retried on another model.

## Privacy

Your profile lives in `chrome.storage.local`. Nothing leaves the browser unless the AI option is on. Export (on the settings page) leaves the API key out.

## Develop

No build step: the extension is plain JavaScript.

```
src/shared/fields.js   field catalogue: patterns, settings-page layout, derived values
src/content/detect.js  find controls and the text that describes them
src/content/match.js   score fields, resolve by context (address/name/phone rules)
src/content/fill.js    set values React-safely, pick options, drive dropdowns
src/content/ui.js      outlines and the result toast
src/content/tracker.js job info from the page, the tracker dialog, submit prompt
tracker/Code.gs        Google Apps Script web app that writes to your sheet
src/content/main.js    run(), insert(), shortcut expansion
src/background.js      toolbar/shortcut/menu entry points, Claude API call
```

To teach it a new field, add an entry to `FIELDS` in `src/shared/fields.js`; the settings page picks it up.

### Tests

End-to-end tests load the real extension in Chrome and fill fixture pages modelled on Greenhouse, Lever, Workday, Dayforce (Ant Design selects), LinkedIn Easy Apply, a German address form, a React controlled form and a generic contact form, plus the AI path with a stubbed API.

```
npm install
CHROME=/path/to/chrome-for-testing npm test
```

Branded Google Chrome ignores `--load-extension` since version 137, so point `CHROME` at [Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/) or Chromium.

## License

MIT
