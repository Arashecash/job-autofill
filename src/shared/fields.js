/*
 * Field catalogue: every piece of profile data the extension knows about,
 * how it is shown on the settings page, and how it is recognised on a form.
 *
 * Matching works on normalised text (lower case, camelCase and _-./ split
 * into words) taken from a control's label, aria attributes, placeholder,
 * name/id, Workday's data-automation-id and the question around it.
 *
 *   re    strong pattern: a hit is a confident match
 *   weak  weak pattern: a hit only counts if nothing stronger matches
 *   not   veto pattern: if the text matching re/weak also matches this, skip
 *   ac    HTML autocomplete tokens that map straight to this field
 *
 * Patterns include English, Turkish, German, Dutch, French and Spanish words
 * because job sites in Europe often ship translated forms.
 */
(function (root) {
  'use strict';

  const YESNO = ['', 'yes', 'no'];
  const DECLINE = 'Decline to answer';

  const FIELDS = [
    // ---------------------------------------------------------------- Personal
    { key: 'firstName', label: 'First name', group: 'Personal', ac: ['given-name'],
      re: /\b(first|given|fore|christian)\s*name\b|\bfname\b|\bvorname\b|\bad[ıi]n[ıi]z?\b|\bisim\b|\bvoornaam\b|\bpr[ée]nom\b|\bnombre\b/,
      not: /\b(last|family|sur|middle|preferred|nick|company|user|account|file|display)\b/ },
    { key: 'middleName', label: 'Middle name', group: 'Personal', ac: ['additional-name'],
      re: /\bmiddle\s*(name|initial)s?\b|\bm\.?i\.?\b/ },
    { key: 'lastName', label: 'Last name', group: 'Personal', ac: ['family-name'],
      re: /\b(last|family|sur)\s*name\b|\bsurname\b|\blname\b|\bnachname\b|\bfamilienname\b|\bsoyad[ıi]?\b|\bachternaam\b|\bnom de famille\b|\bapellidos?\b/,
      not: /\bpreferred\b/ },
    { key: 'preferredName', label: 'Preferred name', group: 'Personal', ac: ['nickname'],
      re: /\b(preferred|nick)\s*(first\s*)?name\b|\bgoes by\b|\bknown as\b|\bnickname\b/ },
    { key: 'fullName', label: 'Full name', group: 'Personal', derived: true, ac: ['name'],
      re: /\bfull\s*name\b|\byour name\b|\b(full\s*)?legal name\b|\bad\s*soyad\b|\bname and surname\b|\bvoll(st[äa]ndiger)?\s*name\b|\bnom complet\b|\bnombre completo\b/,
      weak: /^\s*(your\s*)?name\s*\*?\s*$|\bname\b/,
      not: /\b(company|employer|school|university|user|file|reference|referee|manager|recruiter|emergency|contact person|refer|referr(al|er|ed)|employee|recommend|account|domain|project|business|org|organi[sz]ation|street|city|country|job|position|role|hiring)\b/ },
    { key: 'pronouns', label: 'Pronouns', group: 'Personal', re: /\bpronouns?\b/ },
    { key: 'gender', label: 'Gender', group: 'Personal', input: 'select',
      options: ['', 'Male', 'Female', 'Non-binary', DECLINE],
      re: /\bgender\b|\bsex\b|\bcinsiyet\b|\bgeschlecht\b|\bgeslacht\b|\bsexe\b|\bg[ée]nero\b/,
      not: /\btransgender\b|\bsexual orientation\b/ },
    { key: 'dateOfBirth', label: 'Date of birth', group: 'Personal', input: 'date', ac: ['bday'],
      re: /\b(date of birth|birth\s*date|birthday|dob)\b|\bdo[ğg]um tarihi\b|\bgeburtsdatum\b|\bgeboortedatum\b|\bdate de naissance\b|\bfecha de nacimiento\b/ },
    { key: 'age', label: 'Age (leave blank to work it out from date of birth)', group: 'Personal', input: 'number', derived: true,
      re: /\bage(\s*(range|group|bracket))?\b|\bhow old\b|\byas[ıi]n[ıi]z?\b|\byas aral[ıi]g[ıi]\b|\balter\b|\bleeftijd\b|\bedad\b/,
      not: /\b(average|minimum age|legal age|18)\b/ },
    { key: 'nationality', label: 'Nationality / citizenship', group: 'Personal',
      re: /\bnationality\b|\bcitizenship\b|\buyru[ğg]u?\b|\bstaatsangeh[öo]rigkeit\b|\bnationaliteit\b|\bnationalit[ée]\b|\bnacionalidad\b/ },

    // ----------------------------------------------------------------- Contact
    { key: 'email', label: 'Email', group: 'Contact', input: 'email', ac: ['email'],
      re: /\be-?\s?mail\b|\be-?posta\b|\bcorreo\b|\bcourriel\b/ },
    { key: 'phoneCountryCode', label: 'Phone country code', group: 'Contact', placeholder: '+90', ac: ['tel-country-code'],
      re: /\b(country|dial(l?ing)?|international)\s*(calling\s*)?code\b|\bphone\b.*\b(prefix|country)\b|\bl[äa]ndervorwahl\b|\b[üu]lke kodu\b|\bphone code\b/ },
    { key: 'phoneNumber', label: 'Phone number (without country code)', group: 'Contact', input: 'tel', placeholder: '5321234567', ac: ['tel-national', 'tel-local'] },
    { key: 'phone', label: 'Phone (full)', group: 'Contact', derived: true, ac: ['tel'],
      re: /\b(phone|mobile|cell(ular)?|telephone|tel|telefon(nummer)?|gsm|handy|cep|telefoonnummer|t[ée]l[ée]phone|tel[ée]fono|whats\s*app)\b/,
      not: /\b(country|code|extension|ext|type|device|prefix|kind)\b/ },
    { key: 'phoneType', label: 'Phone type', group: 'Contact', input: 'select', options: ['', 'Mobile', 'Home', 'Work'],
      re: /\bphone\b.*\b(type|device)\b|\bdevice type\b/ },

    // ----------------------------------------------------------------- Address
    { key: 'street', label: 'Street', group: 'Address', placeholder: 'Main Street',
      re: /\bstreet(\s*name)?\b|\bstra(ß|ss)e\b|\bstraat(naam)?\b|\bsokak\b|\bcadde(si)?\b|\bmahalle\b|\bcalle\b|\brue\b|\bvoie\b/,
      not: /\b(number|no|nr|num|line\s*2)\b|\bhaus\s*n/ },
    { key: 'houseNumber', label: 'House / building number', group: 'Address',
      re: /\b(house|building|street|home|door)\s*(no|number|num|nr|#)\b|\bhausnummer\b|\bhuisnummer\b|\bhausnr\b|\bnr\b|\bbina\s*no\b|\bkap[ıi]\s*no\b|\bn[úu]mero\b|\bnum[ée]ro\b|\bno\.?\s*$/,
      not: /\b(phone|mobile|tel|id|passport|tax|account|apartment|apt|suite|unit|flat)\b/ },
    { key: 'addressLine1', label: 'Address line 1 (leave blank to use street + number)', group: 'Address', derived: true,
      ac: ['address-line1', 'street-address'],
      re: /\baddress\s*(line)?\s*(1|one)\b|\bstreet address\b|\bhome address\b|\bmailing address\b|\banschrift\b|\badres(iniz)?\b|\badresse\b|\bdirecci[óo]n\b|\badres\b/,
      weak: /\baddress\b/,
      not: /\b(e-?\s?mail|ip|web|url|line\s*(2|two)|ethereum|wallet|mac)\b/ },
    { key: 'addressLine2', label: 'Address line 2 (apartment, suite)', group: 'Address', ac: ['address-line2'],
      re: /\baddress\s*(line)?\s*(2|two)\b|\bapartment\b|\bapt\b|\bsuite\b|\bunit\b|\bflat\b|\bdaire\b|\bwohnung\b|\bappartement\b/ },
    { key: 'district', label: 'District / neighbourhood', group: 'Address', ac: ['address-level3'],
      re: /\bdistrict\b|\bneighbou?rhood\b|\bil[çc]e\b|\bsemt\b|\bstadtteil\b|\bwijk\b|\bbarrio\b|\bborough\b/ },
    { key: 'city', label: 'City', group: 'Address', ac: ['address-level2'],
      re: /\b(city|town|municipality|locality)\b|\bstadt\b|\bort\b|\bwohnort\b|\bplaats\b|\bwoonplaats\b|\b[şs]ehir\b|\bil\b|\bciudad\b|\bville\b|\bcity\s*\/\s*town\b/,
      not: /\b(ethnic|capacity|electricity|birth)\b|\bcountry\b.*\bcity\b.*,/ },
    { key: 'state', label: 'State / province / region', group: 'Address', ac: ['address-level1'],
      re: /\b(state|province|region|prefecture|county|bundesland|provincie|provincia|r[ée]gion)\b/,
      not: /\b(please state|state (your|why|how|the|any|whether)|statement|united states|marital|status)\b/ },
    { key: 'postalCode', label: 'Postal / ZIP code', group: 'Address', ac: ['postal-code'],
      re: /\b(zip|postal|post)\s*code\b|\bzip\b|\bpostcode\b|\bplz\b|\bpostleitzahl\b|\bposta kodu\b|\bc[óo]digo postal\b|\bcode postal\b/ },
    { key: 'country', label: 'Country', group: 'Address', placeholder: 'Turkey', ac: ['country', 'country-name'],
      re: /\bcountry\b|\bland\b|\b[üu]lke\b|\bpa[íi]s\b|\bpays\b|\bcountry of residence\b/,
      not: /\b(code|phone|dial|calling|citizenship|nationality|birth|issu|passport|work (in|from))\b/ },
    { key: 'location', label: 'Location (shown as "City, Country" if blank)', group: 'Address', derived: true,
      re: /\blocation\b|\bwhere are you (based|located|living)\b|\bcurrent(ly)?\s*(based|located|location|city)\b|\bbased in\b|\bcity\s*(,|and|&|\/)\s*country\b|\bstandort\b|\bkonum\b/,
      not: /\b(relocat|preferred|desired|work location|office|willing|open to|job location|position location)\b/ },
    { key: 'timezone', label: 'Time zone', group: 'Address', placeholder: 'GMT+3 (Istanbul)', re: /\btime\s*zone\b|\btimezone\b/ },

    // ------------------------------------------------------------------- Links
    { key: 'linkedin', label: 'LinkedIn URL', group: 'Links', input: 'url', re: /\blinked\s*-?in\b/ },
    { key: 'github', label: 'GitHub URL', group: 'Links', input: 'url', re: /\bgit\s*hub\b/ },
    { key: 'portfolio', label: 'Portfolio URL', group: 'Links', input: 'url', re: /\bportf[oó]li[oe]\b/ },
    { key: 'website', label: 'Personal website', group: 'Links', input: 'url', ac: ['url'],
      re: /\b(personal\s*)?(website|web site|web page|homepage|home page|blog|web\s*sitesi)\b/,
      weak: /\burl\b|\blink\b/,
      not: /\b(linked\s*in|git\s*hub|twitter|facebook|instagram|company|employer)\b/ },
    { key: 'twitter', label: 'X / Twitter URL', group: 'Links', input: 'url', re: /\btwitter\b|\bx\.com\b|\bx\s*\(twitter\)/ },
    { key: 'stackoverflow', label: 'Stack Overflow URL', group: 'Links', input: 'url', re: /\bstack\s*overflow\b/ },
    { key: 'pubDev', label: 'pub.dev publisher URL', group: 'Links', input: 'url', re: /\bpub\s*\.?\s*dev\b/ },

    // -------------------------------------------------------------------- Work
    { key: 'currentTitle', label: 'Current job title', group: 'Work', ac: ['organization-title'],
      re: /\b(current|present|most recent|latest)\s*(job\s*)?(title|position|role|designation)\b|\bjob\s*title\b|^\s*title\s*\*?\s*$|\bunvan\b|\bberufsbezeichnung\b/,
      not: /\b(desired|applying|apply|preferred|target)\b/ },
    { key: 'currentCompany', label: 'Current company', group: 'Work', ac: ['organization'],
      re: /\b(current|present|most recent|latest)\s*(company|employer|organi[sz]ation|workplace)\b|\bemployer\b|^\s*company(\s*name)?\s*\*?\s*$|\borg\b|\b[şs]irket\b|\barbeitgeber\b|\bwerkgever\b/,
      not: /\b(previous|former|why|about|reference|referee|apply|this company|our company)\b/ },
    { key: 'yearsExperience', label: 'Years of professional experience', group: 'Work', input: 'number', placeholder: '12',
      re: /\byears?\b.{0,30}\bexperience\b|\bexperience\b.{0,30}\byears?\b|\bhow many years\b|\bberufserfahrung\b|\bdeneyim\b|\btecr[üu]be\b|\bjaren ervaring\b/,
      not: /\bflutter\b|\bdart\b|\bkotlin\b|\bswift\b|\bandroid\b|\bios\b|\breact\b|\bjava\b|\bmanag|\blead/ },
    { key: 'yearsFlutter', label: 'Years of Flutter / Dart experience', group: 'Work', input: 'number', placeholder: '6',
      re: /\b(flutter|dart)\b.{0,40}\byears?\b|\byears?\b.{0,40}\b(flutter|dart)\b/ },
    { key: 'yearsLeadership', label: 'Years leading people / teams', group: 'Work', input: 'number',
      re: /\byears?\b.{0,40}\b(lead|leading|leadership|manag(ing|ement|er))\b|\b(lead|leading|leadership|manag(ing|ement))\b.{0,40}\byears?\b/ },
    { key: 'noticePeriod', label: 'Notice period / earliest start', group: 'Work', placeholder: '2 weeks',
      re: /\bnotice period\b|\bhow soon\b|\bearliest (possible )?start\b|\bwhen (can|could) you start\b|\bavailab(le|ility) to start\b|\bstart date\b|\bk[üu]ndigungsfrist\b|\bopzegtermijn\b|\bpreavis\b/ },
    { key: 'salaryExpectation', label: 'Salary expectation', group: 'Work', placeholder: 'EUR 70,000 / year',
      re: /\b(salary|compensation|remuneration|pay|rate|ctc)\b.{0,30}\b(expect|expectation|requirement|desired|range|target)|\b(expected|desired|target)\b.{0,15}\b(salary|compensation|pay|ctc|rate)\b|\bgehaltsvorstellung\b|\bmaa[şs] beklenti\b|\bsalariswens\b|\bpr[ée]tentions salariales\b/,
      weak: /\bsalary\b|\bcompensation\b/,
      not: /\bcurrent\b|\bcurrency\b/ },
    { key: 'currentSalary', label: 'Current salary', group: 'Work',
      re: /\bcurrent\s*(salary|compensation|ctc|pay|package)\b/ },
    { key: 'salaryCurrency', label: 'Salary currency', group: 'Work', placeholder: 'EUR', re: /\bcurrency\b|\bw[äa]hrung\b|\bpara birimi\b/ },
    { key: 'howDidYouHear', label: 'How did you hear about us?', group: 'Work', placeholder: 'LinkedIn',
      re: /\bhow did you (hear|find|learn|come across)\b|\b(where|how) did you (see|find|hear)\b|\breferral source\b|\bsource of (application|referral)\b|\bhow did you discover\b|\bwie sind sie auf\b/ },

    // -------------------------------------------------------- Eligibility (yes/no)
    { key: 'workAuthorization', label: 'Authorised to work where the job is? (default answer)', group: 'Eligibility', input: 'select', options: YESNO,
      re: /\b(legally\s*)?(authori[sz]ed|eligible|permitted|allowed|entitled)\b.{0,30}\bwork\b|\bright to work\b|\bwork (permit|authori[sz]ation|visa)\b|\barbeitserlaubnis\b/,
      not: /\bsponsor/ },
    { key: 'requiresSponsorship', label: 'Need visa sponsorship?', group: 'Eligibility', input: 'select', options: YESNO,
      re: /\bsponsor(ship)?\b|\bvisa\b.{0,30}\b(support|require|need)/ },
    { key: 'willingToRelocate', label: 'Willing to relocate?', group: 'Eligibility', input: 'select', options: YESNO,
      re: /\brelocat(e|ion|ing)\b|\bumzug\b|\bta[şs][ıi]nma\b|\bverhuiz/ },
    { key: 'remoteOk', label: 'Open to remote work?', group: 'Eligibility', input: 'select', options: YESNO,
      re: /\b(open to|comfortable with|willing to|ok with)\b.{0,20}\bremote(ly)?\b|\bremote(ly)?\b.{0,20}\b(ok|okay|comfortable)\b|\bwork(ing)? remotely\b/ },
    { key: 'over18', label: 'At least 18 years old?', group: 'Eligibility', input: 'select', options: YESNO,
      re: /\b(18|eighteen)\b.{0,20}\b(years|older|age)\b|\blegal age\b/ },

    // -------------------------------------------------------------- Education
    { key: 'degree', label: 'Highest degree', group: 'Education', placeholder: "Bachelor's degree",
      re: /\bdegree\b|\beducation level\b|\bhighest (level of )?(education|qualification)\b|\bqualification\b|\babschluss\b|\b[öo][ğg]renim durumu\b|\bopleidingsniveau\b/,
      not: /\bfield\b|\bmajor\b|\bdiscipline\b|\bsubject\b/ },
    { key: 'school', label: 'School / university', group: 'Education',
      re: /\b(school|university|college|institution|institute|universit[äa]t|[üu]niversite|universiteit|universit[ée])\b/,
      not: /\bhigh school diploma\b|\bdegree\b/ },
    { key: 'fieldOfStudy', label: 'Field of study', group: 'Education', placeholder: 'Software Engineering',
      re: /\bfield of study\b|\bmajor\b|\bdiscipline\b|\barea of study\b|\bstudienfach\b|\bb[öo]l[üu]m\b|\bstudy\b/ },
    { key: 'graduationYear', label: 'Graduation year', group: 'Education', input: 'number',
      re: /\bgraduat(ion|ed)\b.{0,15}\b(year|date)?\b|\byear of (completion|graduation)\b|\bmezuniyet\b|\babschlussjahr\b/ },
    { key: 'languages', label: 'Languages spoken', group: 'Education', placeholder: 'English (C1), Turkish (native)',
      re: /\blanguages?\s*(spoken|you speak|skills)?\b|\bsprachen\b|\bdiller\b|\btalen\b/,
      not: /\bprogramming\b|\bcoding\b|\bpreferred language\b|\bmodel\b/ },
    { key: 'englishLevel', label: 'English level', group: 'Education', placeholder: 'C1 / Professional',
      re: /\benglish\b.{0,20}\b(level|proficiency|fluency|skills)\b|\b(level|proficiency|fluency)\b.{0,20}\benglish\b|\bhow (well|fluent)\b.{0,30}\benglish\b/ },

    // -------------------------------------------------------------- Diversity
    { key: 'veteranStatus', label: 'Veteran status', group: 'Diversity (EEO)', placeholder: DECLINE, re: /\bveteran\b|\bmilitary service\b/ },
    { key: 'disabilityStatus', label: 'Disability status', group: 'Diversity (EEO)', placeholder: DECLINE, re: /\bdisabilit(y|ies)\b/ },
    { key: 'ethnicity', label: 'Race / ethnicity', group: 'Diversity (EEO)', placeholder: DECLINE, re: /\b(race|racial|ethnicity|ethnic)\b/ },
    { key: 'sexualOrientation', label: 'Sexual orientation', group: 'Diversity (EEO)', placeholder: DECLINE, re: /\bsexual orientation\b/ },

    // -------------------------------------------------------------- Free text
    { key: 'summary', label: 'Short professional summary', group: 'About you', input: 'textarea',
      re: /\b(professional )?summary\b|\babout (you|yourself)\b|\btell us about yourself\b|\bintroduce yourself\b|\bbio\b|\b[üu]ber (sie|dich)\b/ },
    { key: 'coverLetter', label: 'Default cover letter text', group: 'About you', input: 'textarea',
      re: /\bcover\s*letter\b|\bmotivation(al)?\s*letter\b|\banschreiben\b|\bmotivatiebrief\b|\b[öo]n yaz[ıi]\b|\blettre de motivation\b/ },
    // Never matched to a field: only sent to Claude (when AI is on) so it can answer open questions.
    { key: 'resumeText', label: 'Resume / experience notes (only used by the optional AI)', group: 'About you', input: 'textarea' },
  ];

  const BY_KEY = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

  const DEFAULT_PROFILE = Object.fromEntries(FIELDS.map((f) => [f.key, '']));
  Object.assign(DEFAULT_PROFILE, {
    veteranStatus: DECLINE, disabilityStatus: DECLINE, ethnicity: DECLINE, sexualOrientation: DECLINE,
    phoneType: 'Mobile', over18: 'yes', remoteOk: 'yes', howDidYouHear: 'LinkedIn',
  });

  const DEFAULT_SNIPPETS = [
    { id: 's-li', title: 'LinkedIn URL', shortcut: '/l', text: '{{linkedin}}', keywords: '' },
    { id: 's-gh', title: 'GitHub URL', shortcut: '/g', text: '{{github}}', keywords: '' },
    { id: 's-pf', title: 'Portfolio URL', shortcut: '/pf', text: '{{portfolio}}', keywords: '' },
    { id: 's-em', title: 'Email', shortcut: '/e', text: '{{email}}', keywords: '' },
    { id: 's-ph', title: 'Phone', shortcut: '/ph', text: '{{phone}}', keywords: '' },
    { id: 's-nm', title: 'Full name', shortcut: '/n', text: '{{fullName}}', keywords: '' },
    { id: 's-ad', title: 'Full address', shortcut: '/a', text: '{{fullAddress}}', keywords: '' },
    { id: 's-why', title: 'Why this company?', shortcut: '', keywords: 'why do you want, why are you interested, why join, what interests you, why this',
      text: '' },
  ];

  const DEFAULT_SETTINGS = {
    overwrite: false,          // replace values already present in a field
    highlight: true,           // outline filled / unfilled fields
    expandShortcuts: true,     // Text Blaze style /l expansion while typing
    useAI: false,              // ask Claude about fields the rules could not map
    draftFreeText: true,       // let Claude draft answers to open questions (needs useAI)
    apiKey: '',
    model: 'claude-opus-5-5',
    trackerUrl: '',            // Google Apps Script web app URL (see tracker/Code.gs)
    trackerSecret: '',         // shared secret, also pasted into the script
    trackerAskOnSubmit: false, // offer "Add to tracker" when you press Submit on a form
  };

  /** Values derived from other profile values, used when the user left them blank. */
  function derive(p) {
    const v = (k) => (p[k] || '').trim();
    const join = (parts, sep) => parts.filter(Boolean).join(sep);
    const d = Object.assign({}, p);
    d.fullName = v('fullName') || join([v('firstName'), v('middleName'), v('lastName')], ' ');
    d.streetOnly = v('street');
    d.addressLine1 = v('addressLine1') || join([v('street'), v('houseNumber')], ' ');
    d.cityLine = join([v('postalCode'), v('city')], ' ');
    d.fullAddress = join([d.addressLine1, v('addressLine2'), v('district'), d.cityLine, v('state'), v('country')], ', ');
    d.location = v('location') || join([v('city'), v('country')], ', ');
    const cc = v('phoneCountryCode');
    const num = v('phoneNumber');
    d.phoneNational = num;
    d.phone = num ? join([cc, num], ' ') : '';
    d.preferredName = v('preferredName') || v('firstName');
    d.age = v('age');
    const dob = v('dateOfBirth').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!d.age && dob) {
      const now = new Date();
      let a = now.getFullYear() - +dob[1];
      if (now.getMonth() + 1 < +dob[2] || (now.getMonth() + 1 === +dob[2] && now.getDate() < +dob[3])) a--;
      d.age = String(a);
    }
    return d;
  }

  /** Replace {{key}} placeholders in snippet text with profile values. */
  function render(text, profile) {
    const d = derive(profile || {});
    return String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (d[k] != null ? d[k] : ''));
  }

  root.JA = Object.assign(root.JA || {}, {
    FIELDS, BY_KEY, DEFAULT_PROFILE, DEFAULT_SNIPPETS, DEFAULT_SETTINGS, DECLINE, derive, render,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
