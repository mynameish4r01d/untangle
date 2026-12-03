/* ============================================================
   Untangle — hackathon demo build
   Voice → notes (OpenAI transcription + Claude), auto-filing,
   deadline/event extraction, calendar, ask-your-notes, start nudges.
   All data stays in this browser (localStorage).
   ============================================================ */

const $ = s => document.querySelector(s);
const app = $('#app');
const ic = (id, cls = 'i') => `<svg class="${cls}"><use href="#${id}"/></svg>`;
const esc = s =>
    String(s ?? '').replace(
        /[&<>"']/g,
        c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
/* ---------- mascot ----------
   Black rounded triangle, two white pill eyes, no pupils. viewBox 0 0 200 200.
   mascot(size, mood): moods only show at 48px and up; smaller always uses the default. */
const M_INK = '#111';
const mBody = (tf = '') =>
    `<polygon points="100,54 40,160 160,160" fill="${M_INK}" stroke="${M_INK}" stroke-width="64" stroke-linejoin="round"${tf ? ` transform="${tf}"` : ''}/>`;
const mPill = (cx, cy, w, h, rot) =>
    `<rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="${w / 2}" fill="#fff" transform="rotate(${rot} ${cx} ${cy})"/>`;
const mArc = d => `<path d="${d}" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>`;
const mFit = (inner, k = 0.86) =>
    `<g transform="translate(100 104) scale(${k}) translate(-100 -104)">${inner}</g>`;
const M_EYES = mPill(73, 130, 19, 39, -11) + mPill(128, 118, 19, 39, -15);
const MOODS = {
    default: () => mBody() + M_EYES,
    listening: () =>
        mFit(
            `<g transform="rotate(8 100 120) translate(100 188) scale(.93 1.07) translate(-100 -188)">${mBody()}` +
                `<ellipse cx="75" cy="128" rx="13" ry="17" fill="#fff"/><ellipse cx="129" cy="117" rx="13" ry="17" fill="#fff"/></g>`,
            0.9,
        ),
    thinking: () =>
        mFit(
            `<g transform="rotate(-12 100 120)">${mBody()}${mPill(70, 112, 15, 29, -11)}${mPill(124, 101, 15, 29, -15)}</g>` +
                `<g class="tdots" fill="${M_INK}"><circle cx="160" cy="36" r="7"/><circle cx="180" cy="20" r="8.5"/><circle cx="202" cy="2" r="10"/></g>`,
            0.82,
        ),
    happy: () =>
        mFit(
            mBody('translate(0 188) scale(1 1.1) translate(0 -188)') +
                mArc('M62 132 q11 -16 22 0') +
                mArc('M117 120 q11 -16 22 0'),
            0.9,
        ),
    celebrate: () =>
        mFit(
            `<ellipse cx="100" cy="196" rx="58" ry="7" fill="rgba(17,17,17,.13)"/>` +
                `<g transform="translate(0 -16)">${mBody('translate(100 188) scale(.94 1.08) translate(-100 -188)')}${mArc('M62 128 q11 -16 22 0')}${mArc('M117 116 q11 -16 22 0')}</g>` +
                `<g stroke="${M_INK}" stroke-width="7" stroke-linecap="round"><path d="M24 34 l14 14"/><path d="M4 76 h20"/><path d="M176 34 l-14 14"/><path d="M196 76 h-20"/><path d="M100 -14 v16"/></g>`,
            0.84,
        ),
    confused: () =>
        mFit(
            mBody('translate(100 0) scale(.8 1) translate(-100 0)') +
                mPill(112, 126, 17, 36, -12) +
                `<path d="M136 118 h22" stroke="#fff" stroke-width="8" stroke-linecap="round"/>` +
                `<text x="176" y="56" font-family="Inter, sans-serif" font-weight="700" font-size="54" fill="${M_INK}">?</text>`,
        ),
    sleepy: () =>
        mFit(
            mBody('translate(100 188) scale(1.14 .78) translate(-100 -188)') +
                `<path d="M58 140 q11 10 22 0" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>` +
                `<path d="M121 132 q11 10 22 0" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>` +
                `<text x="150" y="56" font-family="Inter, sans-serif" font-weight="700" font-size="28" fill="${M_INK}">z</text>` +
                `<text x="176" y="30" font-family="Inter, sans-serif" font-weight="700" font-size="22" fill="${M_INK}">z</text>`,
        ),
};
/* Idle mode: a large (48px+) default mascot plays a transparent looping video instead.
   The static SVG stays underneath and is only hidden once the video is actually playing,
   so a failed/blocked video never shows a black box. Skipped for reduced motion and for
   Safari/iOS (WebKit renders VP9 alpha as opaque black). */
const IDLE_VIDEO = 'assets/untangle_mascot_idle.webm';
const idleVideoOK = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const ua = navigator.userAgent;
    const iOS =
        /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const safari = /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(ua);
    if (iOS || safari) return false;
    return !!document.createElement('video').canPlayType?.('video/webm; codecs="vp9"');
};
function mascot(size = 24, mood = 'default', cls = '') {
    if (size < 48 || !MOODS[mood]) mood = 'default';
    const svg = `<svg class="mascot m-${mood} ${cls}" width="${size}" height="${size}" viewBox="0 0 200 200" aria-hidden="true">${MOODS[mood]()}</svg>`;
    if (size < 48 || mood !== 'default' || !idleVideoOK()) return svg;
    return `<span class="mascot mvid ${cls}" style="width:${size}px;height:${size}px" aria-hidden="true">${svg}<video src="${IDLE_VIDEO}" autoplay loop muted playsinline preload="auto" disablepictureinpicture disableremoteplayback tabindex="-1" onplaying="this.parentNode.classList.add('on')" onerror="this.remove()"></video></span>`;
}
function cheer() {
    const el = document.createElement('div');
    el.className = 'cheer';
    el.innerHTML = mascot(120, 'celebrate');
    app.appendChild(el);
    setTimeout(() => el.remove(), 1300);
}
const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = s => {
    if (!s) return null;
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
};
const today = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
};
const addDays = (d, n) => {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
};
const daysFrom = s => Math.round((parseISO(s) - today()) / 864e5);
const fmtDay = s =>
    parseISO(s)?.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
    }) ?? '';
const fmtLong = s =>
    parseISO(s)?.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) ??
    '';
const fmtTime = t => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    const ap = h >= 12 ? 'PM' : 'AM';
    return `${((h + 11) % 12) + 1}:${pad(m || 0)} ${ap}`;
};
const fmtWkLong = s =>
    parseISO(s)?.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) ?? '';
// "Mon" within the coming week, otherwise "Dec 14"
const wkShort = s => {
    const n = daysFrom(s);
    const d = parseISO(s);
    return n >= 0 && n < 7
        ? d.toLocaleDateString('en-US', { weekday: 'short' })
        : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
// For past dates (notes): Today, Yesterday, Mon, then Nov 19
const noteDay = s => {
    const n = daysFrom(s);
    if (n === 0) return 'Today';
    if (n === -1) return 'Yesterday';
    const d = parseISO(s);
    return n > -7 && n < 0
        ? d.toLocaleDateString('en-US', { weekday: 'short' })
        : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const inDays = s => {
    const n = daysFrom(s);
    return n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`;
};
const nudgeWhen = d => {
    const s = d.startBy || d.due || d.date;
    const n = daysFrom(s);
    return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : wkShort(s);
};
const relDay = s => {
    const n = daysFrom(s);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    if (n > 1 && n < 7) return parseISO(s).toLocaleDateString('en-US', { weekday: 'long' });
    return fmtDay(s);
};

/* ---------- storage ---------- */
const KEY = 'untangle.v1';
// Your Cloudflare Worker address (public, safe to commit). The API keys live there as secrets.
const API_URL = 'https://untangle-api.harold-untangle.workers.dev';
const AI = () => !API_URL.includes('YOUR-SUBDOMAIN');
const defaultSettings = {
    name: 'Harold',
    claudeModel: 'claude-sonnet-5-5',
    sttModel: 'gpt-transcribe',
    demoMode: false,
    reminderStyle: 'Gentle',
    quiet: '10 PM – 7 AM',
    language: 'Taglish',
    localOnly: true,
    vocab: '',
};
function seed() {
    const t = today();
    const n1 = {
        id: uid(),
        createdAt: addDays(t, -3).toISOString(),
        subject: 'ENT 102',
        title: 'Business model canvas basics',
        bullets: [
            'A business model canvas has 9 blocks; start with customer segments and value proposition.',
            'Our group picked a solar-powered phone charging kiosk for the case.',
            "Ma'am wants real local numbers, not guesses — cite sources.",
        ],
        transcript:
            "Sa ENT kanina, ano, we did the business model canvas. Nine blocks siya, start daw sa customer segments tsaka value proposition. Yung group namin, solar charging kiosk yung idea. Si Ma'am, gusto niya real numbers, hindi hula, so dapat may sources. Draft due next Wednesday.",
        deadlines: [
            {
                id: uid(),
                title: 'Business model canvas draft',
                due: iso(addDays(t, ((3 - t.getDay() + 7) % 7) + 7)),
                time: '',
                startBy: iso(addDays(t, ((3 - t.getDay() + 7) % 7) + 4)),
                quote: 'Draft due next Wednesday.',
                done: false,
            },
        ],
        events: [],
    };
    const n2 = {
        id: uid(),
        createdAt: addDays(t, -1).toISOString(),
        subject: 'ENV 101',
        title: 'Carbon footprint of campus energy',
        bullets: [
            'Electricity is the biggest share of the campus carbon footprint.',
            'Solar panels on the library roof could cut daytime grid use.',
            'Bring an electric bill sample next meeting.',
        ],
        todos: [
            {
                id: uid(),
                title: 'Bring a sample electric bill',
                quote: 'Next meeting, bring a sample electric bill.',
                createdAt: addDays(t, -1).toISOString(),
                added: true,
                done: false,
            },
        ],
        transcript:
            'ENV notes. Yung biggest part ng carbon footprint ng campus is electricity. Parang yung solar panels sa library roof could cut the daytime grid use. Next meeting, magdala ng sample electric bill.',
        deadlines: [],
        events: [],
    };
    const evDate = new Date(2026, 11, 3);
    const evIso = iso(evDate) >= iso(t) ? iso(evDate) : iso(addDays(t, 3));
    const n0 = {
        id: uid(),
        createdAt: addDays(t, -5).toISOString(),
        subject: 'Unsorted',
        title: 'NeuroBuild hackathon reminders',
        bullets: [
            'Hackathon at Mapúa Makati, 8 AM to 5 PM.',
            'Bring laptop and charger.',
            'Submission is at 3:45 PM, pitch at 4 PM.',
        ],
        transcript:
            'Reminder lang, NeuroBuild sa Mapúa Makati, 8 to 5. Dalhin yung laptop tsaka charger. Submission 3:45, then pitch at 4.',
        deadlines: [],
        events: [
            {
                id: uid(),
                title: 'NeuroBuild AI Challenge',
                date: evIso,
                time: '08:00',
                location: 'Mapúa Makati',
                added: true,
            },
        ],
    };
    return {
        v: 3,
        settings: { ...defaultSettings },
        subjects: ['OPM 101', 'ENT 102', 'ENV 101', 'BA 103'],
        notes: [n2, n1, n0],
        todos: [],
    };
}
function emptyDB() {
    return { v: 3, settings: { ...defaultSettings }, subjects: [], notes: [], todos: [] };
}
let db;
try {
    db = JSON.parse(localStorage.getItem(KEY));
} catch (e) {}
if (!db || !db.notes) db = emptyDB();
if (db.v !== 2 && db.v !== 3) {
    const k = db.settings || {};
    db = emptyDB();
    ['vocab', 'name'].forEach(x => {
        if (k[x]) db.settings[x] = k[x];
    });
} // one-time clean start for older versions
if (db.v === 2) db.settings.demoMode = false;
db.v = 3;
delete db.settings.openaiKey;
delete db.settings.claudeKey; // keys now live on the server, never in the browser
db.settings = { ...defaultSettings, ...db.settings };
if (!Array.isArray(db.todos)) db.todos = []; // to-dos typed in by hand (ones from recordings live on their note)
if (db.settings.sttModel === 'gpt-4o-transcribe') db.settings.sttModel = 'gpt-transcribe';
const save = () => {
    try {
        localStorage.setItem(KEY, JSON.stringify(db));
    } catch (e) {}
};
save();
const S = () => db.settings;

/* ---------- helpers on data ---------- */
const noteById = id => db.notes.find(n => n.id === id);
function allDeadlines() {
    return db.notes.flatMap(n =>
        (n.deadlines || []).map(d => ({
            ...d,
            kind: 'deadline',
            noteId: n.id,
            subject: n.subject,
            date: d.due,
        })),
    );
}
function allEvents() {
    return db.notes.flatMap(n =>
        (n.events || [])
            .filter(e => e.added)
            .map(e => ({ ...e, kind: 'event', noteId: n.id, subject: n.subject })),
    );
}
function agenda() {
    return [...allDeadlines(), ...allEvents()]
        .filter(x => x.date)
        .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
}
// Every to-do on the list: typed-in ones plus ones from recordings the student chose to add.
function allTodos() {
    return [
        ...db.todos,
        ...db.notes.flatMap(n =>
            (n.todos || [])
                .filter(x => x.added)
                .map(x => ({ ...x, noteId: n.id, subject: n.subject, noteTitle: n.title })),
        ),
    ];
}
function findTodo(noteId, id) {
    const list = noteId ? noteById(noteId)?.todos || [] : db.todos;
    return list.find(x => x.id === id);
}
function findItem(noteId, itemId) {
    const n = noteById(noteId);
    if (!n) return {};
    return {
        note: n,
        d: (n.deadlines || []).find(x => x.id === itemId),
        e: (n.events || []).find(x => x.id === itemId),
    };
}

/* ---------- toast / speech ---------- */
let toastT;
function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 2600);
}
function speak(text) {
    if (!('speechSynthesis' in window)) return toast('Read-aloud is not supported on this browser');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.98;
    u.lang = 'en-US';
    speechSynthesis.speak(u);
    toast('Reading aloud… tap again to stop');
}
function toggleSpeak(text) {
    if (speechSynthesis.speaking) {
        speechSynthesis.cancel();
        return;
    }
    speak(text);
}

/* ---------- router ---------- */
let state = { screen: 'home', params: {} };
const history_ = [];
// How the next screen should come in: 'fwd' slides from the right, 'back' from the left,
// 'tab' fades up, 'fade' just fades. Empty = an in-place refresh, so no animation.
let navAnim = '';
function go(screen, params = {}, push = true) {
    if (push) {
        history_.push(state);
        navAnim = 'fwd';
    }
    state = { screen, params };
    render();
}
function back() {
    navAnim = 'back';
    const prev = history_.pop();
    if (prev) {
        state = prev;
        render();
    } else go('home', {}, false);
}
function tabGo(screen) {
    if (state.screen !== screen) navAnim = 'tab';
    history_.length = 0;
    go(screen, {}, false);
}

const TABS = ['home', 'subjects', 'todos', 'calendar', 'ask'];
let lastTab = -1;
function tabbar(active) {
    // Selected tab shows the filled version of its icon (e.g. a solid black mic).
    const t = (id, icon, label) =>
        `<button class="tab ${active === id ? 'on' : ''}" onclick="tabGo('${id}')" aria-label="${label}"${active === id ? ' aria-current="page"' : ''}>${icon ? ic(active === id ? icon + '-f' : icon) : mascot(26)}</button>`;
    // The gray pill glides from the previously selected tab to this one.
    const to = TABS.indexOf(active);
    const from = lastTab < 0 ? to : lastTab;
    lastTab = to;
    return `<nav class="tabbar"><span class="tabpill" style="--from:${from};--to:${to}"></span>${t('home', 'mic', 'Talk')}${t('subjects', 'folder', 'Subjects')}${t('todos', 'list', 'To-dos')}${t('calendar', 'cal', 'Calendar')}${t('ask', '', 'Ask')}</nav>`;
}
const profileBtn = () =>
    `<button class="avatar tap" onclick="go('profile')" aria-label="Profile">${ic('user')}</button>`;
const backBtn = (fn = 'back()') =>
    `<button class="iconbtn" onclick="${fn}" aria-label="Back">${ic('back')}</button>`;
const backTitle = (title, fn) =>
    `<div class="row" style="gap:2px">${backBtn(fn)}<span class="toptitle">${esc(title)}</span></div>`;
const openItem = x =>
    x.kind === 'event'
        ? `go('note',{id:'${x.noteId}'})`
        : `go('nudge',{noteId:'${x.noteId}',id:'${x.id}'})`;

function render() {
    stopWaveIfLeaving();
    const fn = screens[state.screen] || screens.home;
    app.innerHTML = fn(state.params);
    if (navAnim) app.firstElementChild?.classList.add('anim-' + navAnim);
    navAnim = '';
    const sc = app.querySelector('.scroll');
    if (sc) sc.scrollTop = 0;
    afterRender[state.screen]?.(state.params);
}
const afterRender = {};

/* ============================================================
   SCREENS
   ============================================================ */
const screens = {};

/* B1 Home / Talk */
// During quiet hours, returns when they end (e.g. "7 AM"); otherwise ''.
function quietUntil() {
    const m = String(S().quiet || '').match(
        /(\d{1,2})(?::(\d\d))?\s*(AM|PM)\s*[–—-]\s*(\d{1,2})(?::(\d\d))?\s*(AM|PM)/i,
    );
    if (!m) return '';
    const mins = (h, mm, ap) => ((+h % 12) + (/pm/i.test(ap) ? 12 : 0)) * 60 + (+mm || 0);
    const a = mins(m[1], m[2], m[3]),
        b = mins(m[4], m[5], m[6]);
    const d = new Date(),
        now = d.getHours() * 60 + d.getMinutes();
    const inside = a <= b ? now >= a && now < b : now >= a || now < b;
    return inside ? `${m[4]}${m[5] ? ':' + m[5] : ''} ${m[6].toUpperCase()}` : '';
}
screens.home = () => {
    const hr = new Date().getHours();
    const greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    const up = agenda()
        .filter(x => daysFrom(x.date) >= 0 && !x.done)
        .slice(0, 2);
    const quiet = quietUntil();
    return `<div class="screen"><div class="scroll home">
    <div class="topbar page"><span></span>${profileBtn()}</div>
    <p class="muted" style="margin:0 0 4px">${greet}, ${esc(S().name)}</p>
    <h1 class="display">What’s on your mind?</h1>
    ${quiet ? `<div class="li">${mascot(48, 'sleepy')}<span class="small muted">Quiet hours. I’ll hold nudges until ${esc(quiet)}.</span></div>` : ''}
    ${S().demoMode ? `<div class="li"><span class="small grow"><b>Demo mode is on.</b> Recording uses the sample.</span><button class="link" onclick="setMode(false)">Go live</button></div>` : ''}
    ${up.length ? `<div class="label row between"><span>Coming up</span><button class="link" onclick="tabGo('calendar')">See all</button></div>${up.map((x, i) => itemRow(x, i === 0)).join('')}` : ''}
    <div class="recwrap">
      <button class="recbig" onclick="startRecording()" aria-label="Start recording"><span>${ic('mic')}</span></button>
      <p class="rectitle">Tap to ramble</p>
      <p class="muted" style="margin:4px 0 0">Taglish is fine. We’ll clean it up.</p>
    </div>
  </div>${tabbar('home')}</div>`;
};

// Deadline/event row with a date box. The most urgent one is inverted (black box, white text).
function itemRow(x, urgent) {
    const isEv = x.kind === 'event';
    const dd = parseISO(x.date);
    const n = daysFrom(x.date);
    const due = n <= 0 ? 'Due today' : `Due ${n === 1 ? 'tomorrow' : relDay(x.date)}`;
    const sub = isEv
        ? [fmtTime(x.time), x.location].filter(Boolean).join(' · ') || x.subject
        : x.done
          ? 'Done'
          : n > 0 && x.startBy && x.startBy <= iso(today())
            ? `Start today · ${lc1(due)}`
            : due;
    return `<button class="li tap" onclick="${openItem(x)}">
    <span class="datebox ${urgent ? 'inv' : ''}"><span>${dd.toLocaleDateString('en-US', { weekday: 'short' })}</span><b>${dd.getDate()}</b></span>
    <span class="grow"><span class="t">${esc(x.title)}</span><span class="s">${esc(sub)}</span></span>${ic('chev', 'i chev')}</button>`;
}

/* B2 Recording */
screens.recording = () => `<div class="screen"><div class="scroll recscreen">
    <div class="topbar"><button class="iconbtn" onclick="cancelRecording()" aria-label="Cancel">${ic('close')}</button></div>
    <div class="recmid">
      <div id="recMascot">${mascot(150, 'listening')}</div>
      <div class="timer" id="timer">00:00</div>
      <canvas id="wave" width="640" height="120" aria-hidden="true"></canvas>
      <div class="live" id="live"></div>
    </div>
    <div class="recctl"><button class="pausebtn" id="pauseBtn" onclick="togglePause()" aria-label="Pause">${ic('pause')}</button><button class="stopbtn" onclick="stopRecording()" aria-label="Stop and untangle"><i></i></button><span></span></div>
  </div></div>`;

/* Processing */
screens.processing = p => {
    const st = p.step || 0;
    const row = (i, text) =>
        `<div class="step ${st === i ? 'on' : st > i ? 'done' : ''}">${st > i ? `<span class="check">${ic('ok')}</span>` : st === i ? '<span class="spin"></span>' : '<span class="pend"></span>'}<span>${text}</span></div>`;
    const mood = p.error ? 'confused' : st >= 3 ? 'happy' : 'thinking';
    return `<div class="screen"><div class="scroll procscreen">
    <div class="procmascot">${mascot(120, mood)}</div>
    <h1 style="text-align:center">${st >= 3 ? 'All untangled' : 'Untangling…'}</h1>
    <p class="muted" style="margin:6px 0 0;text-align:center">${p.seconds ? `${p.seconds} seconds of thoughts` : 'Working on it'}</p>
    <div class="steps">${row(0, 'Turning your voice into text')}${row(1, 'Removing fillers and fixing corrections')}${row(2, 'Filing it and finding deadlines')}</div>
    ${
        p.error
            ? `<div class="err">${esc(p.error)}</div>
      <div style="display:grid;gap:10px;margin-top:14px">
        ${p.transcript ? `<button class="btn" onclick="retryOrganize()">Try again</button>` : ''}
        <button class="btn ${p.transcript ? 'soft' : ''}" onclick="useSample()">Use the sample recording instead</button>
        <button class="textbtn" onclick="tabGo('home')">Back to home</button></div>`
            : ''
    }
  </div></div>`;
};

/* B3 Notes result */
screens.note = p => {
    const n = noteById(p.id);
    if (!n) return screens.home();
    const editing = p.edit;
    const ds = n.deadlines || [],
        es = n.events || [],
        ts = n.todos || [];
    const found = [
        ...ds.map(
            d => `<button class="li found tap" onclick="go('nudge',{noteId:'${n.id}',id:'${d.id}'})"><span class="fic">${ic('cal')}</span>
        <span class="grow"><span class="t">Deadline found · ${esc(fmtWkLong(d.due))}</span><span class="s">${esc(d.title)} · ${d.done ? 'done' : 'nudge ' + esc(nudgeWhen(d))}</span></span></button>`,
        ),
        ...es.map(
            e => `<div class="li found col"><div class="row" style="gap:14px"><span class="fic">${ic('cal')}</span>
        <span class="grow"><span class="t">Event found · ${esc(fmtDay(e.date))}</span><span class="s">${[e.title, fmtTime(e.time), e.location].filter(Boolean).map(esc).join(' · ')}</span></span></div>
        ${
            e.added
                ? `<div class="foundnote">${ic('ok')}Added to your calendar · <button class="link" onclick="go('calendar',{focus:'${e.date}',sel:'${e.date}'})">View</button></div>`
                : `<button class="btn soft mid" onclick="addEvent('${n.id}','${e.id}')">Add to calendar</button>`
        }</div>`,
        ),
        ...ts.map(
            x => `<div class="li found col"><div class="row" style="gap:14px"><span class="fic">${ic('list')}</span>
        <span class="grow"><span class="t">To-do found</span><span class="s">${esc(x.title)}</span></span></div>
        ${
            x.added
                ? `<div class="foundnote">${ic('ok')}${x.done ? 'Done' : 'On your to-do list'} · <button class="link" onclick="tabGo('todos')">View</button></div>`
                : `<button class="btn soft mid" onclick="addTodo('${n.id}','${x.id}')">Add to my to-dos</button>`
        }</div>`,
        ),
    ].join('');
    return `<div class="screen"><div class="scroll">
    <div class="topbar">${backTitle(p.fresh ? 'New note' : 'Note')}</div>
    <div class="chips"><button class="chip tap" onclick="openFolderSheet('${n.id}')">${ic('folder')}Filed in ${esc(n.subject)} · Change</button><span class="chip">${mascot(16)}Cleaned up</span></div>
    ${
        editing
            ? `<input class="field" id="edTitle" value="${esc(n.title)}" style="font-family:var(--serif);font-size:22px;height:56px;margin-top:16px">
      <div class="tiny" style="margin:12px 0 6px">One point per line</div>
      <textarea class="edit" id="edBullets">${esc((n.bullets || []).join('\n'))}</textarea>
      <div style="display:grid;gap:4px;margin-top:12px"><button class="btn" onclick="saveEdit('${n.id}')">Save</button><button class="textbtn" onclick="go('note',{id:'${n.id}'},false)">Cancel</button></div>`
            : `<h1 style="margin-top:18px">${esc(n.title)}</h1>
      <ul class="notes">${(n.bullets || []).map(b => `<li>${esc(b)}</li>`).join('')}</ul>
      ${found ? `<div class="foundlist">${found}</div>` : ''}
      <details class="tx"><summary>Show what I actually said ›</summary><p>${esc(n.transcript || '—')}</p></details>`
    }
  </div>
  ${
      editing
          ? ''
          : `<div class="footer"><div class="actions3">
      <button class="act" onclick="go('note',{id:'${n.id}',edit:1},false)">${ic('edit')}Edit</button>
      <button class="act" onclick="toggleSpeak(noteSpeech('${n.id}'))">${ic('speaker')}Listen</button>
      <button class="act" onclick="go('askNote',{id:'${n.id}'})">${mascot(20)}Ask</button>
    </div><button class="btn" onclick="tabGo('subjects')">Looks good</button></div>`
  }</div>`;
};
function lc1(t) {
    return /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
}
function whenPhrase(s) {
    const n = daysFrom(s);
    if (n <= 0) return 'today';
    if (n === 1) return 'tomorrow';
    return 'on ' + relDay(s);
}
function noteSpeech(id) {
    const n = noteById(id);
    return `${n.title}. ${(n.bullets || []).join('. ')}`;
}
function saveEdit(id) {
    const n = noteById(id);
    n.title = $('#edTitle').value.trim() || n.title;
    n.bullets = $('#edBullets')
        .value.split('\n')
        .map(s => s.replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean);
    save();
    go('note', { id }, false);
    toast('Saved');
}
function addEvent(nid, eid) {
    const { e } = findItem(nid, eid);
    e.added = true;
    e.dismissed = false;
    save();
    toast('Added to your calendar');
    go('note', { ...state.params, id: nid }, false);
}
function dismissEvent(nid, eid) {
    const { e } = findItem(nid, eid);
    e.dismissed = true;
    save();
    go('note', { ...state.params, id: nid }, false);
}

/* B3a File in folder (sheet) */
function openFolderSheet(noteId) {
    const n = noteById(noteId);
    let sel = n.subject;
    const count = s =>
        db.notes.filter(x => (s === 'Unsorted' ? !db.subjects.includes(x.subject) : x.subject === s))
            .length;
    const draw = () => {
        const list = [...db.subjects, 'Unsorted'];
        const guess = n.aiSubject && n.aiSubject !== 'Unsorted';
        ov.innerHTML = `<div class="sheet" onclick="event.stopPropagation()"><div class="grab"></div>
      <h2 class="sheet-h">File this note</h2>
      <p class="small muted" style="margin:4px 0 8px">${guess ? 'Untangle picked a folder for you. Tap to change it.' : 'Pick where this note should live.'}</p>
      ${guess ? `<div class="row small" style="gap:6px;font-weight:600">${mascot(16)}Sounds like ${esc(n.aiSubject)}</div>` : ''}
      ${list
          .map(s => {
              const c = count(s);
              return `<button class="li opt" data-s="${esc(s)}">${ic('folder')}<span class="grow"><span class="t">${esc(s)}</span><span class="s">${s === n.aiSubject ? 'Suggested · ' : ''}${c} note${c === 1 ? '' : 's'}</span></span>${s === sel ? ic('ok') : ''}</button>`;
          })
          .join('')}
      <div class="li newf">${ic('plus')}<input id="newF" placeholder="New folder, e.g. MATH 101"><button class="link" id="addF">Add</button></div>
      <button class="btn" id="saveF">Save in ${esc(sel)}</button></div>`;
        ov.querySelectorAll('.opt').forEach(
            b =>
                (b.onclick = () => {
                    sel = b.dataset.s;
                    draw();
                }),
        );
        const add = () => {
            const v = ov.querySelector('#newF').value.trim();
            if (v && !db.subjects.includes(v)) {
                db.subjects.push(v);
                save();
            }
            if (v) sel = v;
            draw();
        };
        ov.querySelector('#addF').onclick = add;
        ov.querySelector('#newF').onkeydown = e => e.key === 'Enter' && add();
        ov.querySelector('#saveF').onclick = () => {
            n.subject = sel;
            save();
            ov.remove();
            toast(`Filed in ${sel}`);
            render();
        };
    };
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.onclick = () => ov.remove();
    app.appendChild(ov);
    draw();
}

/* B4 Subjects */
screens.subjects = () => {
    const unsorted = db.notes.filter(n => !db.subjects.includes(n.subject));
    const tile = s => {
        const c = db.notes.filter(n => n.subject === s).length;
        const nd = allDeadlines()
            .filter(d => d.subject === s && !d.done && daysFrom(d.date) >= 0)
            .sort((a, b) => a.date.localeCompare(b.date))[0];
        return `<button class="tile tap" onclick="go('subject',{s:'${esc(s)}'})"><span class="circ">${ic('folder')}</span>
      <span class="t">${esc(s)}</span><span class="s">${c} note${c === 1 ? '' : 's'}</span>
      <span class="s due">${nd ? `${ic('cal')}<span>${esc(nd.title)} · ${esc(wkShort(nd.date))}</span>` : '<span class="muted">No deadlines</span>'}</span></button>`;
    };
    return `<div class="screen"><div class="scroll">
    <div class="topbar page"><span></span>${profileBtn()}</div><h1>Subjects</h1><p class="sub">Sorted for you · add your own anytime</p>
    ${db.subjects.length ? `<div class="grid2">${db.subjects.map(tile).join('')}</div>` : `<div class="empty">${mascot(64, 'confused')}<span>No folders yet. Record your first class and I’ll make one for you.</span></div>`}
    ${unsorted.length ? `<button class="li tap" style="border-top:1px solid var(--line)" onclick="go('subject',{s:'Unsorted'})"><span class="circ">${ic('note')}</span><span class="grow"><span class="t">Unsorted</span><span class="s">${unsorted.length} note${unsorted.length === 1 ? '' : 's'} we couldn’t place yet</span></span>${ic('chev', 'i chev')}</button>` : ''}
    <button class="textbtn" onclick="newFolder()">${ic('plus')}New folder</button>
  </div>${tabbar('subjects')}</div>`;
};
function newFolder() {
    const v = prompt('Folder name (e.g. MATH 101)');
    if (v && v.trim() && !db.subjects.includes(v.trim())) {
        db.subjects.push(v.trim());
        save();
        render();
        toast('Folder created');
    }
}

/* B5 Subject detail */
screens.subject = p => {
    const s = p.s;
    const match = n => (s === 'Unsorted' ? !db.subjects.includes(n.subject) : n.subject === s);
    const ns = db.notes.filter(match).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const ds = agenda().filter(x => match({ subject: x.subject }) && daysFrom(x.date) >= 0 && !x.done);
    const groups = {};
    ns.forEach(n => {
        const ago = -daysFrom(iso(new Date(n.createdAt)));
        const g = ago < 7 ? 'This week' : ago < 14 ? 'Last week' : 'Earlier';
        (groups[g] = groups[g] || []).push(n);
    });
    return `<div class="screen"><div class="scroll">
    <div class="topbar">${backTitle('Subjects')}</div>
    <h1>${esc(s)}</h1><p class="sub">${ns.length} note${ns.length === 1 ? '' : 's'}</p>
    ${
        ds.length
            ? `<div class="label">Pinned deadlines</div>${ds
                  .map(
                      x =>
                          `<button class="li tap" onclick="${openItem(x)}">${ic(x.kind === 'event' ? 'cal' : 'tack')}<span class="grow"><span class="t">${esc(x.title)}</span><span class="s">${esc(fmtWkLong(x.date))}</span></span><span class="tag">${inDays(x.date)}</span></button>`,
                  )
                  .join('')}`
            : ''
    }
    ${
        ns.length
            ? Object.entries(groups)
                  .map(
                      ([g, list]) =>
                          `<div class="label">${g}</div>${list.map(n => `<button class="li tap" onclick="go('note',{id:'${n.id}'})"><span class="grow"><span class="t">${esc(n.title)}</span><span class="s">${esc(noteDay(iso(new Date(n.createdAt))))}</span></span>${ic('chev', 'i chev')}</button>`).join('')}`,
                  )
                  .join('')
            : `<div class="empty">${mascot(64, 'confused')}<span>No notes here yet.<br>Record one and I’ll file it.</span></div>`
    }
    ${s !== 'Unsorted' && !ns.length ? `<button class="textbtn" onclick="if(confirm('Delete folder ${esc(s)}?')){db.subjects=db.subjects.filter(x=>x!=='${esc(s)}');save();back();}">Delete folder</button>` : ''}
  </div>${tabbar('subjects')}</div>`;
};

/* To-dos */
function openTodos() {
    return allTodos()
        .filter(x => !x.done)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
function todoRow(x) {
    const nid = x.noteId || '';
    return `<div class="li todo ${x.done ? 'done' : ''}">
    <button class="tick" onclick="toggleTodo('${nid}','${x.id}')" aria-label="${x.done ? 'Mark as not done' : 'Mark as done'}">${x.done ? ic('ok') : ''}</button>
    <span class="grow"><span class="t">${esc(x.title)}</span>
      ${x.noteId ? `<button class="s src" onclick="go('note',{id:'${x.noteId}'})">${esc(x.subject)} · ${esc(x.noteTitle)}</button>` : ''}</span>
    ${!x.done && /\b(e-?mail|message|reply|write to)\b/i.test(x.title) ? `<button class="chip" onclick="draftFromTodo(${esc(JSON.stringify(x.title))})">Draft it</button>` : ''}
    <button class="iconbtn rm" onclick="removeTodo('${nid}','${x.id}')" aria-label="Remove">${ic('close')}</button>
  </div>`;
}
screens.todos = () => {
    const open = openTodos();
    const done = allTodos()
        .filter(x => x.done)
        .sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
    return `<div class="screen"><div class="scroll">
    <div class="topbar page"><span></span>${profileBtn()}</div><h1>To-dos</h1><p class="sub">Things you said you’d do</p>
    <form class="addrow" onsubmit="addManualTodo();return false">
      <input class="field" id="todoInput" placeholder="Add a to-do…" autocomplete="off" enterkeyhint="done">
      <button class="btn soft sm" style="height:48px" aria-label="Add">${ic('plus')}</button>
    </form>
    ${
        open.length
            ? `<div class="label">${open.length} to do</div>${open.map(todoRow).join('')}`
            : `<div class="empty">${mascot(64)}<span>Nothing on your list.<br><span class="small">When you mention something you need to do in a recording, I’ll ask if you want it here.</span></span></div>`
    }
    ${done.length ? `<details class="donelist"><summary class="label">Done (${done.length})</summary>${done.map(todoRow).join('')}</details>` : ''}
  </div>${tabbar('todos')}</div>`;
};
afterRender.todos = p => p.focus && $('#todoInput')?.focus();
function rerender() {
    go(state.screen, state.params, false);
}
function addManualTodo() {
    const title = $('#todoInput').value.trim();
    if (!title) return;
    db.todos.push({ id: uid(), title, createdAt: new Date().toISOString(), done: false });
    save();
    go('todos', { focus: 1 }, false);
}
function toggleTodo(nid, id) {
    const x = findTodo(nid, id);
    if (!x) return;
    x.done = !x.done;
    x.doneAt = x.done ? new Date().toISOString() : '';
    save();
    rerender();
    if (x.done) cheer();
}
function removeTodo(nid, id) {
    if (nid) {
        const x = findTodo(nid, id);
        if (x) Object.assign(x, { added: false, dismissed: true });
    } else db.todos = db.todos.filter(x => x.id !== id);
    save();
    toast('Removed from your to-dos');
    rerender();
}
function addTodo(nid, id) {
    const x = findTodo(nid, id);
    Object.assign(x, { added: true, dismissed: false, createdAt: new Date().toISOString() });
    save();
    toast('Added to your to-dos');
    rerender();
}

/* B9 Calendar (weeks start on Monday) */
const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));
screens.calendar = p => {
    const items = agenda();
    const focus = p.focus ? parseISO(p.focus) : today();
    const wkStart = mondayOf(focus);
    const selIso = p.sel || null;
    const days = [...Array(7)].map((_, i) => addDays(wkStart, i));
    const t = iso(today());
    const shown = selIso ? items.filter(x => x.date === selIso) : items.filter(x => x.date >= t);
    const endWk = iso(addDays(mondayOf(today()), 6));
    const groups = {};
    shown.forEach(x => {
        const g = selIso || x.date <= endWk ? fmtLong(x.date) : 'Later';
        (groups[g] = groups[g] || []).push(x);
    });
    return `<div class="screen"><div class="scroll">
    <div class="topbar page"><span></span>${profileBtn()}</div><h1>Calendar</h1><p class="sub">Found in what you said</p>
    <div class="row between monthrow"><b>${wkStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b>
      <div class="row" style="gap:0;margin-right:-11px"><button class="iconbtn" aria-label="Previous week" onclick="go('calendar',{focus:'${iso(addDays(wkStart, -7))}'},false)">${ic('back')}</button><button class="iconbtn" aria-label="Next week" onclick="go('calendar',{focus:'${iso(addDays(wkStart, 7))}'},false)">${ic('chev')}</button></div></div>
    <div class="week">${days
        .map(d => {
            const di = iso(d);
            const has = items.some(x => x.date === di);
            return `<button class="day ${di === t ? 'today' : ''} ${di === selIso ? 'sel' : ''}" onclick="go('calendar',{focus:'${di}',sel:'${di === selIso ? '' : di}'},false)"><span>${d.toLocaleDateString('en-US', { weekday: 'short' })}</span><b>${d.getDate()}</b><span class="dots">${has ? '<i></i>' : ''}</span></button>`;
        })
        .join('')}</div>
    ${
        Object.keys(groups).length
            ? Object.entries(groups)
                  .map(([g, xs]) => `<div class="label">${esc(g)}</div>${xs.map(x => calRow(x, g === 'Later')).join('')}`)
                  .join('')
            : `<div class="empty">${mascot(64, 'confused')}<span>${selIso ? 'Nothing on this day.' : 'Nothing coming up. Record a class and I’ll find the dates.'}</span></div>`
    }
    ${selIso ? `<button class="textbtn" onclick="go('calendar',{},false)">Show everything coming up</button>` : ''}
  </div>${tabbar('calendar')}</div>`;
};
function calRow(x, withDate) {
    const isEv = x.kind === 'event';
    const parts = isEv
        ? [fmtTime(x.time), x.location || x.subject]
        : [x.done ? x.subject : `Deadline · start nudge ${nudgeWhen(x)}`];
    if (withDate) parts.unshift(fmtDay(x.date));
    return `<button class="li tap" onclick="${openItem(x)}">${ic(isEv ? 'cal' : 'tack')}
    <span class="grow"><span class="t">${esc(x.title)}</span><span class="s">${parts.filter(Boolean).map(esc).join(' · ')}</span></span>
    <span class="tag">${x.done ? 'Done' : isEv ? 'Event' : 'Due'}</span></button>`;
}

/* B7 Nudge */
screens.nudge = p => {
    const { note, d } = findItem(p.noteId, p.id);
    if (!d) return screens.home();
    const now = new Date();
    const n = daysFrom(d.due);
    const when =
        n <= 0
            ? 'today'
            : n === 1
              ? 'tomorrow'
              : n < 7
                ? parseISO(d.due).toLocaleDateString('en-US', { weekday: 'long' })
                : fmtDay(d.due);
    return `<div class="screen lock"><div class="scroll">
    <div class="topbar">${backBtn()}<span class="small" style="color:#8f8a84">Preview of a start nudge</span><span style="width:44px"></span></div>
    <div class="date">${now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
    <div class="clock">${now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/ (AM|PM)/, '')}</div>
    <div class="notif">
      <div class="app"><span class="appic">${mascot(18)}</span>Untangle<span class="now">now</span></div>
      <div class="ntitle">Start ${esc(lc1(d.title))}?</div>
      <div class="nbody">You said: “${esc(d.quote || d.title)}” Due ${esc(when)}.</div>
      <div class="nbtns"><button class="go" onclick="nudgeStart('${note.id}')">Start now</button><button onclick="nudgeSnooze()">Snooze 1h</button><button onclick="nudgeDone('${note.id}','${d.id}')">Done</button></div>
    </div>
  </div></div>`;
};
function nudgeStart(nid) {
    toast('Timer started · 10 minutes. You got this.');
    go('note', { id: nid });
}
function nudgeSnooze() {
    toast("Okay — I'll nudge you again in 1 hour");
    back();
}
function nudgeDone(nid, id) {
    const { d } = findItem(nid, id);
    d.done = true;
    save();
    tabGo('home');
    cheer();
}

/* B6 Ask (everything) and B6a Ask this note */
const chats = { all: [] };
screens.ask = () => askScreen(null);
screens.askNote = p => askScreen(p.id);
function askScreen(noteId) {
    const n = noteId ? noteById(noteId) : null;
    const key = noteId || 'all';
    const msgs = chats[key] || (chats[key] = []);
    const chipsList = n
        ? ['Summarize this', 'Make a checklist']
        : ['I’m stuck. Help me start', 'What’s due this week?'];
    return `<div class="screen ask"><div class="scroll" id="chat">
    ${n ? `<div class="topbar">${backTitle(n.title)}${profileBtn()}</div><h1>Ask about this note</h1>` : `<div class="topbar page"><span></span>${profileBtn()}</div><h1>Talk it out</h1>`}
    <p class="sub">${n ? 'Anything about this note: explain it, quiz you, plan it' : 'Ask me anything. I know your notes too.'}</p>
    <div id="msgs">${msgs.length ? '' : `<div class="msg-a">${mascot(28)}<div class="grow"><div class="atext">${n ? `What do you want to do with “${esc(n.title)}”?` : `Hi ${esc(S().name)}! What’s on your mind? Ask me anything: what’s due, what Sir said in class, how to start that report, or just how your day’s going.`}</div></div></div>`}${msgs.map(m => msgHTML(m, noteId)).join('')}</div>
  </div>
  <div class="askdock">
    <div class="chips">${chipsList.map(c => `<button class="chip line tap" onclick="ask('${key}', this.textContent)">${esc(c)}</button>`).join('')}</div>
    <div class="askbox"><input id="askIn" placeholder="${n ? 'Ask about this note…' : 'Say anything…'}" oninput="askBtnState()" onkeydown="if(event.key==='Enter')ask('${key}',this.value)"><button class="mic" id="askMic" onclick="askGo('${key}')" aria-label="Ask by voice">${ic('mic')}</button></div>
  </div>
  ${tabbar('ask')}</div>`;
}
// One round button: voice when the box is empty, send when there's text.
function askBtnState() {
    const b = $('#askMic');
    if (!b || b.dataset.rec) return;
    const has = !!$('#askIn').value.trim();
    b.innerHTML = ic(has ? 'send' : 'mic');
    b.setAttribute('aria-label', has ? 'Send' : 'Ask by voice');
}
function askGo(key) {
    const v = $('#askIn').value.trim();
    if (v) ask(key, v);
    else askVoice(key);
}
function msgHTML(m, noteId) {
    if (m.role === 'q') return `<div class="msg-q">${esc(m.text)}</div>`;
    if (m.pending)
        return `<div class="msg-a">${mascot(28)}<span class="typing"><span></span><span></span><span></span></span></div>`;
    const srcs = (m.sources || []).map(noteById).filter(Boolean);
    const miss =
        !srcs.length && /didn.t mention|doesn.t mention|not in (your|this) note/i.test(m.text || '');
    return `<div class="msg-a">${mascot(28)}<div class="grow">
    <div class="atext">${esc(m.text)}</div>
    ${m.email ? mailCard(m.email) : ''}
    <div class="arow">${srcs.map(s => `<button class="chip" onclick="go('note',{id:'${s.id}'})">${ic('note')}Source: ${noteId ? 'this note' : `${esc(s.title)} · ${esc(noteDay(iso(new Date(s.createdAt))))}`}</button>`).join('')}
      ${miss ? `<button class="chip line" onclick="startRecording()">${ic('mic')}Record note</button>` : `<button class="spk" onclick="toggleSpeak(${esc(JSON.stringify(m.text))})" aria-label="Listen">${ic('speaker')}</button>`}</div>
  </div></div>`;
}
/* Email drafts: Untangle writes, you check and send from Gmail (it never sends by itself). */
const drafts = {};
function mailCard(d) {
    return `<div class="mailcard">
    <label class="mrow"><span>To</span><input type="email" inputmode="email" autocomplete="email" placeholder="name@school.edu.ph" value="${esc(d.to)}" oninput="draftSet('${d.id}','to',this.value)"></label>
    <label class="mrow"><span>Subject</span><input value="${esc(d.subject)}" oninput="draftSet('${d.id}','subject',this.value)"></label>
    <textarea rows="9" aria-label="Email body" oninput="draftSet('${d.id}','body',this.value)">${esc(d.body)}</textarea>
    <div class="mbtns"><button class="btn mid" onclick="openGmail('${d.id}')">${ic('send')}Open in Gmail</button><button class="btn soft mid" onclick="copyDraft('${d.id}')">Copy</button></div>
    <button class="link small" style="margin-top:10px;color:var(--ink2)" onclick="openMailApp('${d.id}')">Use another mail app</button>
  </div>`;
}
function draftSet(id, k, v) {
    if (drafts[id]) drafts[id][k] = v;
}
const enc = encodeURIComponent;
function openGmail(id) {
    const d = drafts[id];
    if (!d) return;
    // Gmail's compose window, pre-filled. You review it there and press Send yourself.
    const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(d.to.trim())}&su=${enc(d.subject)}&body=${enc(d.body)}`;
    window.open(url, '_blank', 'noopener');
    toast('Opening Gmail. Check it, then tap Send.');
}
function openMailApp(id) {
    const d = drafts[id];
    if (!d) return;
    location.href = `mailto:${d.to.trim().replace(/\s+/g, '')}?subject=${enc(d.subject)}&body=${enc(d.body)}`;
}
async function copyDraft(id) {
    const d = drafts[id];
    if (!d) return;
    try {
        await navigator.clipboard.writeText(`Subject: ${d.subject}\n\n${d.body}`);
        toast('Copied');
    } catch (e) {
        toast("Couldn't copy on this browser");
    }
}
// From a to-do like "Email Sir about my absence": jump to the chat and ask for a draft.
function draftFromTodo(title) {
    tabGo('ask');
    ask('all', `Help me write an email: ${title}`);
}
afterRender.ask = afterRender.askNote = () => {
    const c = $('#chat');
    if (c) c.scrollTop = c.scrollHeight;
};

async function ask(key, text) {
    text = (text || '').trim();
    if (!text) return;
    const msgs = chats[key];
    const history = msgs.slice();
    msgs.push({ role: 'q', text });
    const pending = { role: 'a', pending: true };
    msgs.push(pending);
    render();
    try {
        const res = await answerQuestion(key === 'all' ? null : key, text, history);
        Object.assign(pending, { pending: false, text: res.answer, sources: res.sources });
        if (res.email) pending.email = drafts[(res.email.id = uid())] = res.email;
    } catch (e) {
        Object.assign(pending, {
            pending: false,
            text: "Sorry — I couldn't reach the AI. " + e.message,
            sources: [],
        });
    }
    if (state.screen === 'ask' || state.screen === 'askNote') render();
}
async function askVoice(key) {
    const btn = $('#askMic');
    try {
        const text = await quickListen(btn);
        if (text) ask(key, text);
    } catch (e) {
        toast(e.message);
    }
}

/* B8 Profile / settings */
screens.profile = () => {
    const s = S();
    const seg = (field, opts) =>
        `<div class="seg">${opts.map(o => `<button class="${s[field] === o ? 'on' : ''}" onclick="setS('${field}','${o}')">${o}</button>`).join('')}</div>`;
    const tog = field =>
        `<button class="toggle ${s[field] ? 'on' : ''}" onclick="setS('${field}',${!s[field]})" aria-label="Toggle"></button>`;
    const ready = AI();
    return `<div class="screen"><div class="scroll">
    <div class="topbar">${backTitle('Profile')}</div>
    <div class="row" style="gap:16px;margin:6px 0 4px"><div class="avatar big">${esc((s.name || 'U')[0])}</div><div><h2>${esc(s.name)}</h2><div class="small muted">${db.notes.length} notes · ${db.subjects.length} subjects</div></div></div>
    <div class="label">Recording</div>
    <div class="set"><span class="row">${ic('mic')}Mode</span><div class="seg"><button class="${s.demoMode ? '' : 'on'}" onclick="setMode(false)">Live · my voice</button><button class="${s.demoMode ? 'on' : ''}" onclick="setMode(true)">Demo</button></div></div>
    <div class="set small muted" id="micStatus">${s.demoMode ? 'Stop uses the sample Taglish recording. Works with no internet and no mic.' : 'Records your real voice.'}</div>
    <div class="label">Reminders</div>
    <div class="set"><span class="row">${ic('bell')}Reminder style</span>${seg('reminderStyle', ['Gentle', 'Standard', 'Firm'])}</div>
    <div class="set"><span class="row">${ic('moon')}Quiet hours</span><input class="field inl" value="${esc(s.quiet)}" onchange="setS('quiet',this.value,true)"></div>
    <div class="label">Notes</div>
    <div class="set"><span class="row">${ic('chat')}I talk in</span>${seg('language', ['English', 'Filipino', 'Taglish'])}</div>
    <div class="label">Privacy</div>
    <div class="set"><span class="row">${ic('lock')}<span><div>Keep notes on this phone only</div><div class="tiny">Audio is sent only to transcribe, never stored.</div></span></span>${tog('localOnly')}</div>
    <div class="label">AI connection</div>
    <div class="set"><span><b>${ready ? 'Ready for live AI' : 'Not connected yet'}</b><div class="tiny">${ready ? 'Connected through the Untangle server. No keys needed on this device.' : "The server address isn't set in the app yet (API_URL in app.js)."}</div></span><span class="tag soft">${ready ? 'Live' : s.demoMode ? 'Demo mode' : 'Setup'}</span></div>
    <div class="set" style="display:block"><div class="small" style="margin-bottom:6px">Words to listen for (profs, course codes)</div>
      <input class="field" placeholder="e.g. Sir Martillano, EOQ, safety stock" value="${esc(s.vocab)}" onchange="setS('vocab',this.value,true)"></div>
    <details class="set adv" style="display:block"><summary class="small muted">Advanced</summary>
      <div class="small" style="margin:10px 0 4px">Claude model</div><input class="field" value="${esc(s.claudeModel)}" onchange="setS('claudeModel',this.value.trim(),true)">
      <div class="small" style="margin:10px 0 4px">Transcription model</div><input class="field" value="${esc(s.sttModel)}" onchange="setS('sttModel',this.value.trim(),true)">
      <button class="btn soft sm" style="margin-top:12px" onclick="testAI()">Test connection</button>
    </details>
    <div class="label">Demo tools</div>
    <button class="li tap" onclick="useSample(true)">${ic('spark')}<span class="grow">Load sample recording now</span></button>
    <button class="li tap" onclick="pasteTranscript()">${ic('edit')}<span class="grow">Type a transcript instead</span></button>
    <button class="li tap" onclick="showBanner()">${ic('bell')}<span class="grow">Show a nudge banner</span></button>
    <button class="li tap" onclick="resetApp(false)">${ic('close')}<span class="grow">Start fresh (clear everything)</span></button>
    <button class="li tap" onclick="resetApp(true)">${ic('note')}<span class="grow">Load demo examples</span></button>
    <p class="tiny" style="text-align:center;margin-top:24px">Untangle · NeuroBuild AI Challenge 2026 demo</p>
  </div></div>`;
};
function resetApp(withDemo) {
    if (
        !confirm(
            withDemo
                ? 'Replace everything with the demo examples?'
                : 'Delete all notes, folders and calendar items?',
        )
    )
        return;
    const keep = { ...db.settings };
    db = withDemo ? seed() : emptyDB();
    [
        'vocab',
        'claudeModel',
        'sttModel',
        'name',
        'reminderStyle',
        'quiet',
        'language',
        'localOnly',
    ].forEach(k => (db.settings[k] = keep[k]));
    db.settings.demoMode = false;
    save();
    for (const c in chats) delete chats[c];
    chats.all = [];
    tabGo('home');
    toast(withDemo ? 'Demo examples loaded' : 'All clear — fresh start');
}
async function setMode(demo) {
    setS('demoMode', demo);
    if (demo) return toast('Demo mode on — Stop uses the sample');
    await checkMic(true);
}
async function checkMic(ask) {
    const el = () => $('#micStatus');
    const say = t => {
        const e = el();
        if (e) e.innerHTML = t;
    };
    if (!navigator.mediaDevices?.getUserMedia)
        return say(
            window.isSecureContext
                ? "This browser can't record audio."
                : '<b style="color:#9B2C1F">Mic blocked on this link.</b> Phones only allow the mic on https:// links — open the GitHub Pages link instead.',
        );
    try {
        const p = await navigator.permissions?.query({ name: 'microphone' }).catch(() => null);
        if (p?.state === 'granted')
            return say(
                '<b>✓ Microphone allowed.</b> Records your real voice.',
            );
        if (p?.state === 'denied')
            return say(
                '<b style="color:#9B2C1F">Microphone blocked.</b> Allow it in your browser\'s site settings, then switch to Live again.',
            );
        if (!ask) return say('Records your real voice. Tap Live to allow the mic now.');
        const st = await navigator.mediaDevices.getUserMedia({ audio: true });
        st.getTracks().forEach(t => t.stop());
        say('<b>✓ Microphone allowed.</b> Records your real voice.');
        toast('Mic ready — live mode on');
    } catch (e) {
        say(
            '<b style="color:#9B2C1F">Microphone blocked.</b> Allow it in your browser\'s site settings, then switch to Live again.',
        );
    }
}
afterRender.profile = () => {
    if (!S().demoMode) checkMic(false);
};
function setS(k, v, quiet) {
    db.settings[k] = v;
    save();
    if (!quiet) render();
}
function hasWebSpeech() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}
async function testAI() {
    toast('Testing…');
    try {
        const r = await claude('Reply with the single word: ready', 'You are a test.', 20);
        toast('Claude says: ' + r.trim());
    } catch (e) {
        toast('Claude: ' + e.message);
    }
}
function showBanner() {
    const d = allDeadlines()
        .filter(x => !x.done && daysFrom(x.date) >= 0)
        .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!d) return toast('No upcoming deadlines yet');
    const b = document.createElement('div');
    b.className = 'banner tap';
    b.innerHTML = `<div class="row"><span class="appic">${mascot(18)}</span><span class="small muted">Untangle · now</span></div>
    <div style="font-weight:600;margin-top:6px">Start ${esc(lc1(d.title))}?</div>
    <div class="small muted">“${esc(d.quote || d.title)}”</div>`;
    b.onclick = () => {
        b.remove();
        go('nudge', { noteId: d.noteId, id: d.id });
    };
    tabGo('home');
    setTimeout(() => {
        app.appendChild(b);
        setTimeout(() => b.remove(), 7000);
    }, 600);
}
function micHelp(insecure) {
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.onclick = () => ov.remove();
    ov.innerHTML = `<div class="sheet" onclick="event.stopPropagation()"><div class="grab"></div>
    <h2>I can't hear you yet</h2>
    <p class="muted" style="margin:8px 0 16px">${
        insecure
            ? 'Phones only let websites use the microphone on secure <b>https://</b> links. This link starts with http://, so the mic is blocked. Open the app from its https link (GitHub Pages), or test on your Mac at <b>localhost</b>.'
            : 'The microphone is blocked. Allow microphone access for this site in your browser settings, then try again.'
    }</p>
    <div style="display:grid;gap:10px">
      <button class="btn" id="mhType">Type what you'd say instead</button>
      <button class="btn soft" id="mhSample">Use the sample recording</button>
      <button class="textbtn" id="mhClose">Close</button></div></div>`;
    app.appendChild(ov);
    ov.querySelector('#mhType').onclick = () => {
        ov.remove();
        pasteTranscript();
    };
    ov.querySelector('#mhSample').onclick = () => {
        ov.remove();
        useSample();
    };
    ov.querySelector('#mhClose').onclick = () => ov.remove();
}
function pasteTranscript() {
    const t = prompt('Type or paste what you would have said:');
    if (t && t.trim()) {
        go('processing', { step: 1 });
        organizeAndSave(t.trim(), 0);
    }
}

/* ============================================================
   RECORDING
   ============================================================ */
let rec = null; // {stream, mr, chunks, ctx, analyser, raf, t0, timerI, sr, srText}
const recElapsed = () => (rec ? rec.acc + (rec.paused ? 0 : Date.now() - rec.t0) : 0);
function togglePause() {
    if (!rec || rec.stopping) return;
    const b = $('#pauseBtn');
    if (rec.paused) {
        rec.paused = false;
        rec.t0 = Date.now();
        if (rec.mr?.state === 'paused') rec.mr.resume();
        try {
            rec.sr?.start();
        } catch (e) {}
    } else {
        rec.acc = recElapsed();
        rec.paused = true;
        if (rec.mr?.state === 'recording') rec.mr.pause();
        try {
            rec.sr?.stop();
        } catch (e) {}
    }
    b.innerHTML = ic(rec.paused ? 'play' : 'pause');
    b.setAttribute('aria-label', rec.paused ? 'Resume' : 'Pause');
    $('#recMascot')?.classList.toggle('paused', rec.paused);
}
async function startRecording() {
    if (!S().demoMode && !navigator.mediaDevices?.getUserMedia)
        return micHelp(!window.isSecureContext);
    go('recording');
    rec = { chunks: [], srText: '', t0: Date.now(), acc: 0, paused: false };
    levels.fill(0);
    level = 0;
    try {
        if (!S().demoMode && navigator.mediaDevices?.getUserMedia) {
            rec.stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true },
            });
            setupWave(rec.stream);
            if (!S().demoMode && AI()) {
                const type =
                    ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'].find(t =>
                        window.MediaRecorder?.isTypeSupported?.(t),
                    ) || '';
                rec.mr = new MediaRecorder(rec.stream, type ? { mimeType: type } : undefined);
                rec.mr.ondataavailable = e => e.data.size && rec.chunks.push(e.data);
                rec.mr.start(1000);
            }
        } else fakeWave();
    } catch (e) {
        if (!S().demoMode) {
            cleanupRec();
            rec = null;
            tabGo('home');
            return micHelp(false);
        }
        fakeWave();
    }
    // live captions + fallback transcript via browser speech recognition
    if (!S().demoMode && hasWebSpeech()) startSR();
    rec.timerI = setInterval(() => {
        const s = Math.floor(recElapsed() / 1000);
        const el = $('#timer');
        if (el) el.textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
    }, 250);
    if (S().demoMode) typeLiveDemo();
}
function startSR() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const sr = new SR();
    rec.sr = sr;
    sr.lang = S().language === 'English' ? 'en-US' : 'fil-PH';
    sr.continuous = true;
    sr.interimResults = true;
    let finalT = '';
    sr.onresult = e => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) finalT += r[0].transcript + ' ';
            else interim += r[0].transcript;
        }
        rec.srText = finalT;
        const el = $('#live');
        if (el) el.textContent = (finalT + interim).slice(-140) || '…';
    };
    sr.onend = () => {
        if (rec && rec.sr === sr && !rec.stopping && !rec.paused) {
            try {
                sr.start();
            } catch (e) {}
        }
    };
    sr.onerror = () => {};
    try {
        sr.start();
    } catch (e) {}
}
function typeLiveDemo() {
    const words = SAMPLE.transcript.split(' ');
    let i = 0;
    rec.demoI = setInterval(() => {
        const el = $('#live');
        if (!el || !rec || rec.paused) return;
        i = Math.min(words.length, i + 1);
        el.textContent = words.slice(Math.max(0, i - 18), i).join(' ');
    }, 260);
}
function setupWave(stream) {
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        rec.ctx = new AC();
        const src = rec.ctx.createMediaStreamSource(stream);
        rec.analyser = rec.ctx.createAnalyser();
        rec.analyser.fftSize = 256;
        src.connect(rec.analyser);
        drawWave();
    } catch (e) {
        fakeWave();
    }
}
// While recording, the waveform scrolls and the mascot bobs with your voice.
let level = 0;
const levels = new Array(40).fill(0);
let waveTick = 0;
function paintWave(cv) {
    const g = cv.getContext('2d');
    const W = cv.width,
        H = cv.height;
    g.clearRect(0, 0, W, H);
    const step = W / levels.length;
    const bw = step * 0.5;
    levels.forEach((l, i) => {
        const h = Math.max(bw, l * H);
        // older bars (left) fade out; newest (right) are solid ink
        g.globalAlpha = 0.18 + 0.82 * (i / (levels.length - 1));
        g.fillStyle = '#111';
        const x = i * step + (step - bw) / 2;
        if (g.roundRect) {
            g.beginPath();
            g.roundRect(x, (H - h) / 2, bw, h, bw / 2);
            g.fill();
        } else g.fillRect(x, (H - h) / 2, bw, h);
    });
    g.globalAlpha = 1;
}
function drawWave() {
    const m = $('#recMascot');
    if (!m || !rec) return;
    let v = 0;
    if (rec.paused) v = 0;
    else if (rec.analyser) {
        const a = new Uint8Array(rec.analyser.fftSize);
        rec.analyser.getByteTimeDomainData(a);
        let s = 0;
        for (const x of a) s += ((x - 128) / 128) ** 2;
        v = Math.min(1, Math.sqrt(s / a.length) * 4.5);
    } else v = 0.1 + Math.abs(Math.sin(Date.now() / 180)) * 0.4 * Math.random();
    level = level * 0.75 + v * 0.25;
    m.style.transform = `translateY(${(-level * 12).toFixed(1)}px) scale(${(1 + level * 0.06).toFixed(3)})`;
    // add a new bar every 3rd frame (~20 per second) so the wave scrolls at a calm pace
    if (++waveTick % 3 === 0) {
        levels.push(rec.paused ? 0 : Math.min(1, v * 1.1));
        levels.shift();
    }
    const cv = $('#wave');
    if (cv) paintWave(cv);
    rec.raf = requestAnimationFrame(drawWave);
}
function fakeWave() {
    drawWave();
}
function cleanupRec() {
    if (!rec) return;
    rec.stopping = true;
    clearInterval(rec.timerI);
    clearInterval(rec.demoI);
    cancelAnimationFrame(rec.raf);
    try {
        rec.sr?.stop();
    } catch (e) {}
    rec.stream?.getTracks().forEach(t => t.stop());
    try {
        rec.ctx?.close();
    } catch (e) {}
}
function stopWaveIfLeaving() {
    if (rec && state.screen !== 'recording' && !rec.stopping) cleanupRec();
}
function cancelRecording() {
    const r = rec;
    if (r?.mr && r.mr.state !== 'inactive') r.mr.stop();
    cleanupRec();
    rec = null;
    tabGo('home');
}

async function stopRecording() {
    const r = rec;
    if (!r) return;
    const seconds = Math.max(1, Math.round(recElapsed() / 1000));
    let blob = null;
    if (r.mr && r.mr.state !== 'inactive') {
        blob = await new Promise(res => {
            r.mr.onstop = () => res(new Blob(r.chunks, { type: r.mr.mimeType || 'audio/webm' }));
            r.mr.stop();
        });
    }
    r.stopping = true;
    await new Promise(res => setTimeout(res, 350)); // let speech recognition flush its last words
    const srText = r.srText.trim();
    cleanupRec();
    rec = null;
    history_.length = 0;
    go('processing', { step: 0, seconds }, false);
    if (S().demoMode) return useSample();
    try {
        let transcript = '';
        if (blob && AI()) transcript = await transcribe(blob);
        else if (srText) transcript = srText;
        else
            throw new Error(
                AI()
                    ? 'No audio was captured.'
                    : "The AI server isn't set up yet (or use Chrome for browser speech).",
            );
        if (!transcript.trim())
            throw new Error("I didn't catch any words. Try again a bit closer to the mic.");
        await organizeAndSave(transcript, seconds);
    } catch (e) {
        go('processing', { step: 0, seconds, error: e.message }, false);
    }
}

/* ============================================================
   AI
   ============================================================ */
async function transcribe(blob) {
    const ext =
        blob.type.includes('mp4') || blob.type.includes('aac')
            ? 'mp4'
            : blob.type.includes('ogg')
              ? 'ogg'
              : 'webm';
    const fd = new FormData();
    fd.append('file', blob, `ramble.${ext}`);
    fd.append(
        'prompt',
        `A Filipino college student talking in Taglish (mixed English and Filipino) after class. Subjects: ${db.subjects.join(', ')}. ${S().vocab || ''}`,
    );
    const send = async model => {
        fd.set('model', model);
        const r = await fetch(`${API_URL}/transcribe`, { method: 'POST', body: fd });
        return { r, j: await r.json().catch(() => ({})) };
    };
    const main = S().sttModel || 'gpt-transcribe';
    let { r, j } = await send(main);
    if (!r.ok && r.status !== 401 && r.status !== 429 && main !== 'gpt-4o-transcribe')
        ({ r, j } = await send('gpt-4o-transcribe')); // backup model
    if (!r.ok) throw new Error('Transcription failed: ' + (j.error?.message || r.status));
    return j.text || '';
}

async function claude(user, system, max_tokens = 1500, history = []) {
    if (!AI()) throw new Error("The AI server isn't set up yet.");
    const r = await fetch(`${API_URL}/claude`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            model: S().claudeModel,
            max_tokens,
            system,
            messages: [...history, { role: 'user', content: user }],
        }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message || `Claude error ${r.status}`);
    return (j.content || [])
        .filter(c => c.type === 'text')
        .map(c => c.text)
        .join('');
}
// Pull the first complete {...} object out of the AI's reply, ignoring anything before or after it
// (code fences, a second object, a trailing note).
function parseJSON(t) {
    for (let a = t.indexOf('{'); a >= 0; a = t.indexOf('{', a + 1)) {
        let depth = 0,
            inStr = false,
            esc = false;
        for (let i = a; i < t.length; i++) {
            const c = t[i];
            if (inStr) {
                if (esc) esc = false;
                else if (c === '\\') esc = true;
                else if (c === '"') inStr = false;
                continue;
            }
            if (c === '"') inStr = true;
            else if (c === '{') depth++;
            else if (c === '}' && --depth === 0) {
                try {
                    return JSON.parse(t.slice(a, i + 1));
                } catch (e) {
                    break;
                }
            }
        }
    }
    throw new Error('The AI reply was not in the expected format.');
}

const ORGANIZE_SYSTEM = `You are Untangle, a note-taking assistant for college students with ADHD in the Philippines.
The student rambled out loud (often Taglish: mixed English and Filipino). Turn it into clean, short notes.
Rules:
- Remove fillers (ano, parang, kasi, yung, ganun, um, uh, like, you know) and false starts.
- Apply self-corrections: "Thursday — ay hindi, Friday pala" means Friday. Keep only the corrected version.
- Write notes in simple, clear English. Keep Filipino names, terms and course codes as they are.
- 3 to 7 bullets, each one short idea. Keep related details together (a meeting's day, time and place go in ONE bullet). No fluff. Never invent facts that weren't said.
- The title names the main topic in natural words (e.g. "Marketing mix and group reporting"), not a comma list of everything said.
- Don't put the course code in the title, bullets or deadline/event titles — the folder already shows it.
- Pick the best folder from the list given. If none fit but the student names a class or subject, create a new short folder name: the course code if they said one (e.g. "BA 103"), otherwise the subject (e.g. "Math"). Use "Unsorted" only if no class or subject is clear.
- Deadlines = things the student must submit, study for or finish (quizzes, exams, assignments). Events = meetings or things to attend with a date (and time/place if said).
- Convert relative dates ("next Friday", "bukas") into real dates using today's date. Dates as YYYY-MM-DD, times as 24h HH:MM, or "" if not said.
- To-dos = small things the student said they need to do that have NO date (e.g. "ako yung gagawa ng intro slides", "email Sir about my absence", "bring an extension cord"). Write each as a short action starting with a verb. If it has a due date it is a deadline, not a to-do; never list the same thing as both. Include "quote": their own words, cleaned of fillers, under 15 words. Use [] if there are none.
- For each deadline, set startBy = a sensible day to START working (usually 1–3 days before, never before today). Include "quote": the student's own words about it, cleaned of fillers, under 15 words.
Reply with JSON only, no other text:
{"title": "short title, max 7 words", "subject": "folder name", "bullets": ["..."], "deadlines": [{"title": "...", "due": "YYYY-MM-DD", "time": "", "startBy": "YYYY-MM-DD", "quote": "..."}], "events": [{"title": "...", "date": "YYYY-MM-DD", "time": "HH:MM", "location": ""}], "todos": [{"title": "...", "quote": "..."}]}`;

let lastTranscript = null,
    lastSeconds = 0;
async function organizeAndSave(transcript, seconds) {
    lastTranscript = transcript;
    lastSeconds = seconds;
    go('processing', { step: 1, seconds }, false);
    const t = today();
    const user = `Today is ${t.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} (${iso(t)}).
Folders: ${db.subjects.length ? db.subjects.join(', ') : '(none yet)'}
Transcript:
"""${transcript}"""`;
    try {
        const stepT = setTimeout(
            () => state.screen === 'processing' && go('processing', { step: 2, seconds }, false),
            1800,
        );
        const out = parseJSON(await claude(user, ORGANIZE_SYSTEM, 1500));
        clearTimeout(stepT);
        saveNote(out, transcript);
    } catch (e) {
        go('processing', { step: 1, seconds, error: e.message, transcript: true }, false);
    }
}
function retryOrganize() {
    if (lastTranscript) organizeAndSave(lastTranscript, lastSeconds);
}

function saveNote(out, transcript) {
    let subj = String(out.subject || '').trim() || 'Unsorted';
    const match = db.subjects.find(x => x.toLowerCase() === subj.toLowerCase());
    if (match) subj = match;
    else if (subj.toLowerCase() !== 'unsorted') {
        db.subjects.push(subj);
        toast(`New folder made: ${subj}`);
    } else subj = 'Unsorted';
    const tIso = iso(today());
    const n = {
        id: uid(),
        createdAt: new Date().toISOString(),
        subject: subj,
        aiSubject: subj,
        title: out.title || 'Untitled note',
        bullets: (out.bullets || []).filter(Boolean),
        transcript,
        deadlines: (out.deadlines || [])
            .filter(d => d.due)
            .map(d => ({
                id: uid(),
                title: d.title,
                due: d.due,
                time: d.time || '',
                startBy:
                    d.startBy && d.startBy >= tIso && d.startBy <= d.due
                        ? d.startBy
                        : iso(addDays(parseISO(d.due), -1)) >= tIso
                          ? iso(addDays(parseISO(d.due), -1))
                          : tIso,
                quote: d.quote || '',
                done: false,
            })),
        events: (out.events || [])
            .filter(e => e.date)
            .map(e => ({
                id: uid(),
                title: e.title,
                date: e.date,
                time: e.time || '',
                location: e.location || '',
                added: false,
            })),
        todos: (out.todos || [])
            .filter(x => x && String(x.title || '').trim())
            .map(x => ({
                id: uid(),
                title: String(x.title).trim(),
                quote: x.quote || '',
                added: false,
                done: false,
            })),
    };
    db.notes.unshift(n);
    save();
    go('processing', { step: 3 }, false);
    setTimeout(() => {
        history_.length = 0;
        history_.push({ screen: 'home', params: {} });
        navAnim = 'fade';
        go('note', { id: n.id, fresh: 1 }, false);
    }, 900);
}

/* ---------- sample (offline / backup) ---------- */
const SAMPLE = {
    transcript:
        'Okay so sa OPM 101 kanina, si Sir, ano, discussed niya yung inventory management, parang EOQ tsaka safety stock. Tapos may quiz daw sa Thursday — ay hindi, Friday pala, December 4, about EOQ. Kailangan i-review yung chapter 5 tsaka yung practice problems. Tsaka yung group meeting namin for the case study, January 5, 12 noon, sa Room 301. Ako yung gagawa ng intro slides.',
    build() {
        const t = today();
        let quiz = new Date(2026, 11, 4);
        if (quiz < t) quiz = addDays(t, (5 - t.getDay() + 7) % 7 || 7);
        let meet = new Date(2027, 0, 5);
        if (meet < t) meet = addDays(t, 14);
        const start = addDays(quiz, -2) < t ? t : addDays(quiz, -2);
        return {
            title: 'Inventory management: EOQ and safety stock',
            subject: 'OPM 101',
            bullets: [
                'Covered inventory management: EOQ (economic order quantity) and safety stock.',
                'Quiz on EOQ this Friday — not Thursday.',
                'Review Chapter 5 and the practice problems before the quiz.',
                "Group case study meeting: I'm in charge of the intro slides.",
            ],
            deadlines: [
                {
                    title: 'EOQ quiz',
                    due: iso(quiz),
                    time: '',
                    startBy: iso(start),
                    quote: 'Quiz on Friday about EOQ. Review chapter 5 and practice problems.',
                },
            ],
            events: [
                {
                    title: 'Case study group meeting',
                    date: iso(meet),
                    time: '12:00',
                    location: 'Room 301',
                },
            ],
            todos: [
                {
                    title: 'Make the intro slides for the case study',
                    quote: "I'm the one making the intro slides.",
                },
            ],
        };
    },
};
function useSample(fromProfile) {
    history_.length = 0;
    go('processing', { step: 0, seconds: 34 }, false);
    setTimeout(() => go('processing', { step: 1, seconds: 34 }, false), 900);
    setTimeout(() => go('processing', { step: 2, seconds: 34 }, false), 1900);
    setTimeout(() => saveNote(SAMPLE.build(), SAMPLE.transcript), 2800);
}

/* ---------- Ask ---------- */
const ASK_SYSTEM = `You are Untangle, a warm, upbeat companion for a college student in the Philippines who has ADHD. You're like a kind, practical friend, not a search engine for their notes.
- Talk about anything they bring up: school, planning their day, feeling stuck or overwhelmed, explaining a concept, brainstorming, or just chatting. Use your general knowledge freely.
- You also see the student's notes, deadlines, events and to-dos as background. Use them only when they actually help (e.g. "what's due?", "what did Sir say about EOQ?", "help me plan today"). Never steer the conversation toward their notes, and don't bring notes up when the question isn't about them.
- If they ask about something they recorded and it isn't in their notes, say so simply, then help anyway if you can.
- ADHD-friendly: keep replies short (1–4 sentences, or a short list with "•"). One clear next step beats a long plan. Suggest tiny starts ("just 10 minutes"). Never guilt-trip or lecture.
- Match their language: if they write in Taglish or Filipino, reply in the same casual mix.
- If they sound really distressed or mention hurting themselves, be gentle and take it seriously, and encourage them to reach out to someone they trust or the NCMH Crisis Hotline (1553).
- Plain text only: no emojis or emoticons, no markdown headers or bold. Say dates like "Friday, Dec 4".
- "Quiz me": ask 3 short questions, then the answers at the end. "Make a checklist": use "☐" items.
- Emails: when they want to write, draft or reply to an email (e.g. to a prof, org or classmate), also return "email" with the draft. Write it in clear, polite English even if they asked in Taglish. For profs, be respectful ("Good day, Sir/Ma'am ..."), brief and specific, and sign off with the student's name. Only fill "to" with an address they actually gave you; never invent one. Keep "answer" to one short line like "Here's a draft. Check it, then open it in Gmail." If they ask for changes to a draft, return the whole updated email.
Reply with JSON only: {"answer": "...", "sources": ["note id", ...], "email": {"to": "", "subject": "...", "body": "..."}}. List only the ids of notes you actually used (usually none). Leave out "email" unless they want an email.`;
// Safety net in case the AI uses emojis anyway. Keeps "•" and "☐" list markers.
const noEmoji = t =>
    String(t)
        .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\u20E3]/gu, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/ +([.,!?])/g, '$1')
        .trim();
async function answerQuestion(noteId, q, history = []) {
    const notes = noteId ? [noteById(noteId)] : db.notes;
    if (S().demoMode || !AI()) return localAnswer(notes, q);
    const t = today();
    const pack = notes.map(n => ({
        id: n.id,
        subject: n.subject,
        recorded: iso(new Date(n.createdAt)),
        title: n.title,
        notes: n.bullets,
        deadlines: (n.deadlines || []).map(d => ({ title: d.title, due: d.due, done: d.done })),
        events: (n.events || []).map(e => ({
            title: e.title,
            date: e.date,
            time: e.time,
            location: e.location,
            inCalendar: e.added,
        })),
        todos: (n.todos || [])
            .filter(x => x.added)
            .map(x => ({ title: x.title, done: x.done })),
    }));
    const typed = noteId ? [] : db.todos.map(x => ({ title: x.title, done: x.done }));
    // The student's data goes in the system prompt as background, so the chat itself stays a normal conversation.
    const system = `${ASK_SYSTEM}

Today is ${t.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} (${iso(t)}). The student's name is ${S().name}.
${noteId ? 'They opened this chat from one note, so focus on it. You can still explain ideas in it with general knowledge.' : 'Background: their notes (use only when relevant).'}
${JSON.stringify(pack)}
${typed.length ? `To-dos they typed in: ${JSON.stringify(typed)}` : ''}`;
    // Earlier turns of this chat (must start with the student and alternate)
    const turns = history
        .filter(m => !m.pending && m.text)
        .slice(-12)
        .map(m => ({
            role: m.role === 'q' ? 'user' : 'assistant',
            content: m.email
                ? `${m.text}\n\n[Email draft]\nTo: ${m.email.to}\nSubject: ${m.email.subject}\n\n${m.email.body}`
                : m.text,
        }));
    while (turns.length && turns[0].role !== 'user') turns.shift();
    const raw = await claude(q, system, 900, turns);
    let out;
    try {
        out = parseJSON(raw);
    } catch (e) {
        out = { answer: raw.trim() }; // a plain-text reply is fine too
    }
    const valid = new Set(notes.map(n => n.id));
    const e = out.email;
    return {
        answer: noEmoji(out.answer || '') || '…',
        sources: (out.sources || []).filter(id => valid.has(id)),
        email:
            e && (e.subject || e.body)
                ? {
                      to: String(e.to || '').trim(),
                      subject: noEmoji(e.subject || ''),
                      body: noEmoji(e.body || ''),
                  }
                : null,
    };
}
function localAnswer(notes, q) {
    return new Promise(res =>
        setTimeout(() => {
            const ql = q.toLowerCase();
            if (/\be-?mail\b/.test(ql))
                return res({
                    answer: "I'm offline, so here's a starter draft. Fill in the details, then open it in Gmail.",
                    sources: [],
                    email: {
                        to: '',
                        subject: 'Quick question',
                        body: `Good day, Sir/Ma'am,\n\nI hope you're doing well. I'm writing to ...\n\nThank you,\n${S().name}`,
                    },
                });
            if (/due|deadline|this week|quiz|exam/.test(ql)) {
                const end = iso(addDays(today(), 7));
                const ds = notes
                    .flatMap(n => (n.deadlines || []).map(d => ({ ...d, n })))
                    .filter(
                        d =>
                            !d.done &&
                            d.due >= iso(today()) &&
                            (/week/.test(ql) ? d.due <= end : true),
                    )
                    .sort((a, b) => a.due.localeCompare(b.due));
                if (!ds.length)
                    return res({
                        answer: 'Nothing is due in the next 7 days based on your notes.',
                        sources: [],
                    });
                return res({
                    answer:
                        `Here's what's due:\n` +
                        ds
                            .map(
                                d =>
                                    `• ${d.title} — ${fmtDay(d.due)} (${d.n.subject}). Start by ${relDay(d.startBy)}.`,
                            )
                            .join('\n'),
                    sources: [...new Set(ds.map(d => d.n.id))],
                });
            }
            if (/summar/.test(ql)) {
                const n = notes[0];
                return res({
                    answer:
                        notes.length === 1
                            ? `${n.title}: ` + n.bullets.slice(0, 3).join(' ')
                            : notes
                                  .slice(0, 3)
                                  .map(n => `• ${n.subject}: ${n.title}`)
                                  .join('\n'),
                    sources: notes.slice(0, 3).map(n => n.id),
                });
            }
            if (/checklist/.test(ql)) {
                const n = notes[0];
                return res({ answer: n.bullets.map(b => '☐ ' + b).join('\n'), sources: [n.id] });
            }
            const words = ql
                .replace(/[^a-z0-9 ]/g, ' ')
                .split(/\s+/)
                .filter(
                    w =>
                        w.length > 3 &&
                        ![
                            'what',
                            'about',
                            'did',
                            'say',
                            'that',
                            'this',
                            'with',
                            'have',
                            'from',
                            'when',
                            'where',
                            'notes',
                        ].includes(w),
                );
            const hit = notes
                .map(n => ({
                    n,
                    b: (n.bullets || []).filter(b => words.some(w => b.toLowerCase().includes(w))),
                }))
                .filter(x => x.b.length);
            if (!hit.length)
                return res({
                    answer: "I'm offline right now, so I can't really chat yet. I can still tell you what's due, summarize your notes, or make a checklist.",
                    sources: [],
                });
            res({
                answer: hit
                    .flatMap(x => x.b)
                    .slice(0, 3)
                    .map(b => '• ' + b)
                    .join('\n'),
                sources: hit.map(x => x.n.id).slice(0, 2),
            });
        }, 700),
    );
}

/* quick voice for Ask (browser speech, or record→transcribe) */
function quickListen(btn) {
    return new Promise(async (resolve, reject) => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (AI() && navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
            if (btn.dataset.rec) {
                btn._stop();
                return;
            }
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                const mr = new MediaRecorder(stream);
                const ch = [];
                mr.ondataavailable = e => e.data.size && ch.push(e.data);
                mr.onstop = async () => {
                    stream.getTracks().forEach(t => t.stop());
                    btn.classList.remove('rec');
                    delete btn.dataset.rec;
                    try {
                        toast('Got it…');
                        resolve(await transcribe(new Blob(ch, { type: mr.mimeType })));
                    } catch (e) {
                        reject(e);
                    }
                };
                btn._stop = () => mr.state !== 'inactive' && mr.stop();
                mr.start();
                btn.classList.add('rec');
                btn.dataset.rec = 1;
                toast('Listening… tap the mic again when done');
                setTimeout(() => btn._stop(), 15000);
            } catch (e) {
                reject(new Error('Microphone blocked'));
            }
        } else if (SR) {
            const sr = new SR();
            sr.lang = S().language === 'English' ? 'en-US' : 'fil-PH';
            sr.interimResults = false;
            btn.classList.add('rec');
            toast('Listening…');
            sr.onresult = e => resolve(e.results[0][0].transcript);
            sr.onerror = e => reject(new Error('Voice input error: ' + e.error));
            sr.onend = () => btn.classList.remove('rec');
            sr.start();
        } else
            reject(new Error('Voice input needs the AI server or Chrome. You can type instead.'));
    });
}

/* boot */
if (!AI() && !S().demoMode)
    setTimeout(() => toast('AI server not set up yet. Demo mode still works.'), 800);
render();
if ('serviceWorker' in navigator && location.protocol === 'https:')
    navigator.serviceWorker.register('sw.js').catch(() => {});
