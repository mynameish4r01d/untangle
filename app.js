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
const M_INK = 'var(--accent)'; // the student's chosen color, set by paintMascot()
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
// Tangee's video for the big spots (Talk it out, recording, untangling, settings), one per mascot color. It has a white background, which the "solid"
// style blends into the page, so it also plays on Safari. (Not precached in sw.js: Safari needs Range replies.)
const tangeeVideo = () => `assets/tangee-${S().mascotColor.slice(1)}.mp4`;
function mascot(size = 24, mood = 'default', cls = '', video) {
    if (size < 48 || !MOODS[mood]) mood = 'default';
    const svg = `<svg class="mascot m-${mood} ${cls}" width="${size}" height="${size}" viewBox="0 0 200 200" aria-hidden="true">${MOODS[mood]()}</svg>`;
    if (size < 48 || mood !== 'default') return svg;
    video ??= idleVideoOK() && IDLE_VIDEO;
    if (!video) return svg;
    return `<span class="mascot mvid ${cls}" style="width:${size}px;height:${size}px" aria-hidden="true">${svg}<video src="${video}" autoplay loop muted playsinline preload="auto" disablepictureinpicture disableremoteplayback tabindex="-1" onplaying="this.parentNode.classList.add('on')" onerror="this.remove()"></video></span>`;
}
const tangee = () => mascot(140, 'default', 'solid', tangeeVideo());
// Recording and untangling share one Tangee, so the video keeps playing when those screens redraw.
let sharedTangee;
function keepTangee() {
    const now = app.querySelector('.solid'),
        src = x => x?.querySelector('video')?.src;
    if (!src(now)) return;
    if (src(sharedTangee) === src(now)) {
        now.replaceWith(sharedTangee);
        sharedTangee.querySelector('video').play().catch(() => {});
    } else sharedTangee = now;
}
// Tap a big Tangee and it wiggles
app.addEventListener('click', e => {
    const t = e.target.closest('.mascot');
    if (!t || t.closest('button') || t.getBoundingClientRect().width < 48) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = (deg, x = 1, y = 1) => ({ transform: `rotate(${deg}deg) scale(${x}, ${y})`, transformOrigin: '50% 95%' });
    t.animate([to(0), to(0, 1.1, 0.88), to(-10, 0.96, 1.05), to(9), to(-6), to(3), to(0)], {
        duration: 700,
        easing: 'ease-in-out',
    });
});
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
// Simulated data lives under its own key, so the student's real notes are never touched.
// If that key exists, the simulation is on.
const SIM_KEY = 'untangle.sim';
let KEY = 'untangle.v1';
try {
    if (localStorage.getItem(SIM_KEY)) KEY = SIM_KEY;
} catch (e) {}
const simOn = () => KEY === SIM_KEY;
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
    learning: false,
    packSubject: 'English',
    mascotColor: '#111111',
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
        v: 5,
        settings: { ...defaultSettings },
        subjects: ['OPM 101', 'ENT 102', 'ENV 101', 'BA 103'],
        notes: [n2, n1, n0],
        todos: [],
        packs: {},
        wins: {},
    };
}
function emptyDB() {
    return {
        v: 5,
        settings: { ...defaultSettings },
        subjects: [],
        notes: [],
        todos: [],
        packs: {},
        wins: {},
    };
}
let db;
try {
    db = JSON.parse(localStorage.getItem(KEY));
} catch (e) {}
if (!db || !db.notes) db = emptyDB();
if (![2, 3, 4, 5].includes(db.v)) {
    const k = db.settings || {};
    db = emptyDB();
    ['vocab', 'name'].forEach(x => {
        if (k[x]) db.settings[x] = k[x];
    });
} // one-time clean start for older versions
if (db.v === 2) db.settings.demoMode = false;
db.v = 5;
if (!db.packs) db.packs = {}; // learning packages and best scores (new in v4)
delete db.settings.openaiKey;
delete db.settings.claudeKey; // keys now live on the server, never in the browser
db.settings = { ...defaultSettings, ...db.settings };
if (!Array.isArray(db.todos)) db.todos = []; // to-dos typed in by hand (ones from recordings live on their note)
if (!db.wins) {
    // finished tasks, as { id: when } (new in v5). Start with what's already ticked off.
    db.wins = {};
    allTodos().forEach(x => x.done && (db.wins[x.id] = x.doneAt || x.createdAt || ''));
    db.notes.forEach(n =>
        (n.deadlines || []).forEach(d => d.done && (db.wins[d.id] = n.createdAt)),
    );
}
if (db.settings.sttModel === 'gpt-4o-transcribe') db.settings.sttModel = 'gpt-transcribe';
delete db.settings.grade; // learning packages no longer use grade levels
const save = () => {
    try {
        localStorage.setItem(KEY, JSON.stringify(db));
    } catch (e) {}
};
save();
const S = () => db.settings;

/* ---------- color mode ---------- */
const MASCOT_COLORS = {
    Black: '#111111',
    Indigo: '#4C00FF',
    Purple: '#A100FF',
    Orange: '#FF9900',
    Red: '#FF0000',
};
// Colors every mascot and filled box (buttons, progress bars...) at once. The idle video is black, so a filter (in index.html) turns its black
// into the chosen color and keeps the white eyes.
function paintMascot() {
    const c = S().mascotColor,
        rgb = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)),
        light = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 150,
        root = document.documentElement.style;
    root.setProperty('--accent', c);
    root.setProperty('--on-accent', light ? '#111111' : '#ffffff'); // white is unreadable on orange
    root.setProperty('--mascot-tint', c === MASCOT_COLORS.Black ? 'none' : 'url(#mtint)');
    ['R', 'G', 'B'].forEach((ch, i) =>
        $('#mtint feFunc' + ch)?.setAttribute('tableValues', `${rgb[i] / 255} 1`),
    );
}
paintMascot();
function setMascotColor(c) {
    if (c === S().mascotColor) return;
    setS('mascotColor', c, true); // no redraw, so the page stays put
    paintMascot();
    const v = app.querySelector('.solid video');
    if (v) {
        v.parentNode.classList.remove('on'); // the still Tangee covers the switch
        v.src = tangeeVideo();
    }
    app.querySelectorAll('.swatch').forEach(b =>
        b.setAttribute('aria-pressed', b.style.getPropertyValue('--c') === c),
    );
}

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
    ${simOn() ? `<div class="li"><span class="small grow"><b>Showing simulated data.</b> Your own notes are safe.</span><button class="link" onclick="toggleSim()">Turn off</button></div>` : ''}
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
      <div id="recMascot">${tangee()}</div>
      <div class="timer" id="timer">00:00</div>
      <canvas id="wave" width="640" height="120" aria-hidden="true"></canvas>
      <div class="live" id="live"></div>
    </div>
    <div class="recctl"><button class="pausebtn" id="pauseBtn" onclick="togglePause()" aria-label="Pause">${ic('pause')}</button><button class="stopbtn" onclick="stopRecording()" aria-label="Stop and untangle"><i></i></button><span></span></div>
  </div></div>`;

/* Processing */
afterRender.recording = afterRender.processing = keepTangee;
screens.processing = p => {
    const st = p.step || 0;
    const row = (i, text) =>
        `<div class="step ${st === i ? 'on' : st > i ? 'done' : ''}">${st > i ? `<span class="check">${ic('ok')}</span>` : st === i ? '<span class="spin"></span>' : '<span class="pend"></span>'}<span>${text}</span></div>`;
    return `<div class="screen"><div class="scroll procscreen">
    <div class="procmascot">${p.error ? mascot(140, 'confused') : st >= 3 ? mascot(140, 'happy') : tangee()}</div>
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
    // its learning packages no longer match
    Object.keys(db.packs).forEach(k => k.split(':')[1] === id && delete db.packs[k]);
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
    ${winCard()}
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
    if (x.done) db.wins[id] = x.doneAt;
    else delete db.wins[id];
    save();
    rerender();
    if (x.done) winPop(x.title);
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

/* Achievements: every finished task counts, and some totals earn a badge.
   db.wins keeps the count, so removing a finished to-do or its note never takes progress away. */
const BADGES = [
    { n: 1, name: 'First step' },
    { n: 3, name: 'Warming up' },
    { n: 5, name: 'On a roll' },
    { n: 10, name: 'In the zone' },
    { n: 25, name: 'Untangled' },
    { n: 50, name: 'Unstoppable' },
];
const winCount = () => Object.keys(db.wins).length;
const nextBadge = () => BADGES.find(b => b.n > winCount());
const tasks = n => `${n} task${n === 1 ? '' : 's'}`;
const winBar = (n, of, label = 'Tasks done') =>
    `<span class="winbar" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${of}" aria-valuenow="${n}"><i style="--from:${(Math.max(0, n - 1) / of) * 100}%;width:${(n / of) * 100}%"></i></span>`;
const badgeTile = (b, earned) => `<span class="badge ${earned ? 'on' : ''}">${b.n}</span>`;

// Progress toward the next badge, shown on To-dos
function winCard() {
    const n = winCount(),
        next = nextBadge();
    return `<button class="wincard tap" onclick="go('achievements')">
      <span class="row between"><b>${next ? `Next badge: ${next.name}` : 'All badges earned'}</b><span class="small muted">${next ? `${n} of ${next.n}` : `${tasks(n)} done`}</span></span>
      ${next ? winBar(n, next.n) : ''}</button>`;
}
// Pops up each time a task is finished. Tap it to see all badges.
let winT;
function winPop(title) {
    const n = winCount(),
        earned = BADGES.find(b => b.n === n),
        goal = earned || nextBadge();
    app.querySelector('.winpop')?.remove();
    const b = document.createElement('button');
    b.className = 'banner winpop';
    b.innerHTML = `${earned ? badgeTile(earned, true) : mascot(56, 'celebrate')}
    <span class="grow"><span class="t">${earned ? `New badge: ${earned.name}` : 'Nice, that’s done!'}</span>
      <span class="s">${esc(title)}</span>
      ${goal ? `${winBar(n, goal.n)}<span class="s">${earned ? `${tasks(n)} done` : `${n} of ${goal.n} to ${goal.name}`}</span>` : `<span class="s">${tasks(n)} done</span>`}</span>`;
    b.onclick = () => go('achievements');
    app.appendChild(b);
    clearTimeout(winT);
    winT = setTimeout(() => b.remove(), earned ? 5000 : 3000);
    if (earned) cheer();
}
screens.achievements = () => {
    const n = winCount(),
        next = nextBadge(),
        days = Object.values(db.wins).map(w => (w ? iso(new Date(w)) : '')),
        monday = iso(mondayOf(today())),
        stat = (v, label) => `<div><b>${v}</b><span class="small muted">${label}</span></div>`;
    return `<div class="screen"><div class="scroll">
    <div class="topbar">${backBtn()}</div>
    <h1>Achievements</h1>
    <div class="nextbadge">${next ? badgeTile(next, false) : mascot(64, 'celebrate')}<div class="grow">${
        next
            ? `<span class="small muted">Next badge</span><div class="row between"><b>${next.name}</b><span class="small muted">${n} of ${next.n}</span></div>${winBar(n, next.n)}`
            : '<b>You earned every badge!</b>'
    }</div></div>
    <div class="label row between"><span>Badges</span><span>${BADGES.filter(b => b.n <= n).length} of ${BADGES.length}</span></div>
    <div class="badges">${BADGES.map(b => `<div>${badgeTile(b, b.n <= n)}<b class="small">${b.name}</b><span class="tiny">${b.n <= n ? 'Earned' : `Finish ${tasks(b.n)}`}</span></div>`).join('')}</div>
    <div class="label">Tasks done</div>
    <div class="winstats">${stat(days.filter(d => d === iso(today())).length, 'Today')}${stat(days.filter(d => d >= monday).length, 'This week')}${stat(n, 'All time')}</div>
  </div><div class="askdock"><button class="btn" onclick="openRecap()">${ic('play')}Play my recap</button></div></div>`;
};

/* Recap: full-screen slides about how the student has used the app. Tap right for next, left for back. */
function openRecap() {
    if (!db.notes.length && !winCount()) return toast('Record a note or finish a task first');
    go('recap', { i: 0 });
}
// The most common values in a list, as [value, count], biggest first
const topOf = list =>
    Object.entries(list.reduce((m, x) => ({ ...m, [x]: (m[x] || 0) + 1 }), {})).sort(
        (a, b) => b[1] - a[1],
    );
const recapBig = (top, n, text) =>
    `<p>${top}</p><div class="rbig">${n.toLocaleString('en-US')}</div><p>${text}</p>`;
const recapLine = (k, v) => `<div class="row between"><span>${k}</span><b>${v}</b></div>`;
const recapBars = (list, label) =>
    `<div class="rsubs">${list.map(([name, n]) => `<div><span class="row between"><b>${esc(name)}</b><span>${label(n)}</span></span><i style="width:${(n / list[0][1]) * 100}%"></i></div>`).join('')}</div>`;
function recapSlides() {
    const notes = db.notes,
        won = winCount(),
        times = n => `${n} time${n === 1 ? '' : 's'}`,
        when = Object.values(db.wins).filter(Boolean),
        since = [...notes.map(n => n.createdAt), ...when].sort()[0],
        words = notes.reduce((t, n) => t + (n.transcript || '').split(/\s+/).filter(Boolean).length, 0),
        subjects = topOf(notes.map(n => n.subject).filter(x => x !== 'Unsorted')).slice(0, 4),
        [bestDay] = topOf(when.map(w => new Date(w).toLocaleDateString('en-US', { weekday: 'long' }))),
        badges = BADGES.filter(b => b.n <= won),
        badge = badges[badges.length - 1];
    const slides = [
        `${mascot(170, 'happy')}<h1>${esc(S().name)}, look how far you’ve come</h1>${since ? `<p>Your recap since ${new Date(since).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</p>` : ''}`,
    ];
    if (notes.length)
        slides.push(
            recapBig('You talked it out', notes.length, `${notes.length === 1 ? 'time' : 'times'}. That’s ${words.toLocaleString('en-US')} words you didn’t have to keep in your head.`),
        );
    if (subjects.length)
        slides.push(
            `<p>Most on your mind</p><h1>${esc(subjects[0][0])}</h1>${recapBars(subjects, times)}`,
        );
    if (won)
        slides.push(
            recapBig('You finished', won, `${won === 1 ? 'task' : 'tasks'}.${bestDay && won > 2 ? ` ${bestDay[0]} was your best day.` : ''}`),
        );
    if (badge)
        slides.push(
            `${mascot(150, 'celebrate')}<p>Your top badge</p><h1>${badge.name}</h1><p>${badges.length} of ${BADGES.length} badges earned</p>`,
        );
    slides.push(
        `<h1>That’s you, untangled</h1><div class="rsum">${recapLine('Notes', notes.length)}${subjects.length ? recapLine('Top subject', esc(subjects[0][0])) : ''}${recapLine('Tasks done', won)}${badge ? recapLine('Top badge', badge.name) : ''}</div><button class="btn" onclick="back()">Done</button>`,
    );
    return slides;
}
// The same kind of recap, for learning packages
const LEARNER = { English: 'Word explorer', Math: 'Number explorer', Science: 'World explorer' };
function learnSlides() {
    const done = finishedPacks(),
        right = done.reduce((t, p) => t + p.best, 0),
        perfect = done.filter(p => p.best === p.quiz.length).length,
        subjects = topOf(done.map(p => p.subject)).slice(0, 4),
        top = subjects[0][0],
        title = LEARNER[top] || 'Note explorer',
        packs = n => `${n} package${n === 1 ? '' : 's'}`;
    return [
        `${mascot(170, 'happy')}<h1>${esc(S().name)}, look what you’ve learned</h1><p>Your learning recap</p>`,
        recapBig('You finished', done.length, `learning package${done.length === 1 ? '' : 's'}.`),
        `<p>Your learner type</p><h1>${title}</h1>${recapBars(subjects, packs)}`,
        ...(right
            ? [recapBig('You got', right, `${right === 1 ? 'answer' : 'answers'} right.${perfect ? ` ${packs(perfect)} with a perfect score!` : ''}`)]
            : []),
        `<h1>That’s your learning, untangled</h1><div class="rsum">${recapLine('Finished', packs(done.length))}${recapLine('Top subject', esc(top))}${recapLine('Right answers', right)}${recapLine('Perfect scores', perfect)}</div><button class="btn" onclick="back()">Done</button>`,
    ];
}
screens.recap = p => {
    const slides = p.learn ? learnSlides() : recapSlides(),
        to = i => `go('recap',{i:${i},learn:${!!p.learn}},false)`,
        last = slides.length - 1,
        dark = p.i % 2 && !slides[p.i].includes('class="mascot'); // the mascot is black, so it needs a light slide
    return `<div class="screen recap ${dark ? 'dark' : ''}">
    <div class="rprog" role="img" aria-label="Slide ${p.i + 1} of ${slides.length}">${slides.map((_, k) => `<i class="${k <= p.i ? 'on' : ''}"></i>`).join('')}</div>
    ${p.i ? `<button class="rnav prev" onclick="${to(p.i - 1)}" aria-label="Previous"></button>` : ''}
    ${p.i < last ? `<button class="rnav next" onclick="${to(p.i + 1)}" aria-label="Next"></button>` : ''}
    <button class="iconbtn rclose" onclick="back()" aria-label="Close">${ic('close')}</button>
    <div class="rbody" aria-live="polite">${slides[p.i]}</div>
    ${p.i ? '' : '<p class="small rhint">Tap to continue</p>'}
  </div>`;
};
afterRender.recap = () => (app.querySelector('.rnav.next') || app.querySelector('.rbody .btn')).focus(); // so Enter moves on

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
    db.wins[id] = new Date().toISOString();
    save();
    tabGo('home');
    winPop(d.title);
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
    <div id="msgs">${n ? (msgs.length ? '' : `<div class="msg-a">${mascot(28)}<div class="grow"><div class="atext">What do you want to do with “${esc(n.title)}”?</div></div></div>`) : helloHTML(!msgs.length)}${msgs.map(m => msgHTML(m, noteId)).join('')}</div>
  </div>
  <div class="askdock">
    <div class="chips">${chipsList.map(c => `<button class="chip line tap" onclick="ask('${key}', this.textContent)">${esc(c)}</button>`).join('')}</div>
    <div class="askbox"><input id="askIn" placeholder="${n ? 'Ask about this note…' : 'Say anything…'}" oninput="askBtnState()" onkeydown="if(event.key==='Enter')ask('${key}',this.value)"><button class="mic" id="askMic" onclick="askGo('${key}')" aria-label="Ask by voice">${ic('mic')}</button></div>
  </div>
  ${tabbar('ask')}</div>`;
}
// Tangee's greeting in "Talk it out": big and centered until the student starts talking, then the first chat message.
const helloHTML = hero =>
    `<div id="hello" class="${hero ? 'hero' : 'msg-a'}">${hero ? tangee() : mascot(28)}<div class="atext">Hi ${esc(S().name)}! What’s on your mind?</div></div>`;
// Runs change() (which puts the greeting in its chat spot) and glides Tangee there from the center.
function settleHello(change) {
    const old = $('#hello.hero');
    if (!old || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
    const [m, t] = [...old.children].map(x => x.getBoundingClientRect());
    change();
    const now = $('#hello');
    if (!now) return;
    const [face, text] = now.children,
        f = face.getBoundingClientRect(),
        x = text.getBoundingClientRect(),
        opts = { duration: 550, easing: 'cubic-bezier(.3, 0, .1, 1)', fill: 'backwards' },
        mid = r => [r.left + r.width / 2, r.top + r.height / 2],
        [mx, my] = mid(m),
        [fx, fy] = mid(f);
    face.animate(
        [{ transform: `translate(${mx - fx}px, ${my - fy}px) scale(${m.width / f.width})` }, {}],
        opts,
    );
    text.animate([{ opacity: 0, transform: `translateY(${t.top - x.top}px)` }, {}], opts);
    [...now.parentNode.children].slice(1).forEach(el =>
        el.animate([{ opacity: 0, transform: 'translateY(16px)' }, {}], {
            ...opts,
            duration: 350,
            delay: 250,
        }),
    );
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
    if (c && !$('#hello.hero')) c.scrollTop = c.scrollHeight;
};

async function ask(key, text) {
    text = (text || '').trim();
    if (!text) return;
    const msgs = chats[key];
    const history = msgs.slice();
    msgs.push({ role: 'q', text });
    const pending = { role: 'a', pending: true };
    msgs.push(pending);
    settleHello(render);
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
    // Swap just the greeting: a full render would replace the mic button while it's recording.
    const hello = hero => {
        if (key === 'all' && $('#hello') && !chats.all.length) $('#hello').outerHTML = helloHTML(hero);
    };
    settleHello(() => hello(false));
    try {
        const text = await quickListen(btn);
        if (text?.trim()) ask(key, text);
        else hello(true);
    } catch (e) {
        hello(true);
        toast(e.message);
    }
}

/* Learning packages (turned on in Profile): flashcards, then a short quiz */
// Ready-made packages work offline. Ones made from notes are saved in db.packs under 'note:<id>'.
// Topics and skill codes follow DepEd's Functional Academics Package (K to 12 Transition Curriculum
// for Learners with Disabilities). It is non-graded, so there are no grade levels. Codes are written
// as printed in its tables; the questions are our own. One item per line:
//   subject | title | skill codes                 starts a package
//   question | answer                             flashcard
//   question | right | wrong | wrong | why        quiz question
//   activity                                      "Try it" step
//   match | instruction | left=right | ...        puzzle: match the pairs
//   order | instruction | first | second | ...    puzzle: tap in order
//   sort | instruction | group: item, item | ...  puzzle: sort into groups
const PACK_SUBJECTS = { English: 'EFP', Math: 'MFP', Science: 'SFP' };
const READY_PACKS = `
English|Talking about me|ol-1 ol-2 ol-4
match|Match the parts to make sentences.|My name=is Ana.|I like=mangoes.|I am=happy.
How do you tell someone your name?|Say “Hello, my name is…”
How do you tell someone what you like?|Say “I like…”
You meet someone new. What do you say?|“Hello, I am Ben.”|“Goodbye.”|“I am full.”|Say hello, then your name.
Which one tells what you like?|“I like mangoes.”|“Where is my bag?”|“Sit down.”|“I like” tells what you enjoy.
Your sister helps everyone. Which word describes her?|Helpful|Salty|Square|A helpful person helps others.
Tell someone your name and one thing you like.
English|Polite words|ol-5 ol-6
match|What do you say?|Someone helps you=Thank you|You bump someone=Sorry|You meet someone=Hello|You are leaving=Goodbye
When do you say “thank you”?|When someone helps you or gives you something.
When do you say “sorry”?|When you hurt or bother someone.
A friend gives you food. What do you say?|“Thank you.”|“Goodbye.”|“I’m sorry.”|We thank people who give us something.
You want to leave the room. What do you ask?|“May I go out, please?”|“Go away.”|“You’re welcome.”|“May I” asks for permission.
Someone says “Thank you.” What do you say?|“You’re welcome.”|“I’m sorry.”|“Good night.”|It is the polite answer to “thank you.”
Say “thank you” to someone who helps you today.
English|Sounds around us|apd-1 apd-2 apd-3
match|Match each animal to its sound.|🐱=Meow|🐶=Woof|🐮=Moo|🐦=Tweet
What sound does a cat make?|Meow.
What letter makes the first sound in “ball”?|B
Which one says “tweet”?|A bird|A dog|A cow|Birds tweet.
Which word starts with the M sound?|Moon|Sun|Fish|Moon starts with M.
You hear a fire alarm. What do you do?|Go outside calmly|Go to sleep|Hide under the bed|An alarm tells you to leave safely.
Stay quiet and listen. Copy one sound you hear.
English|Sounds in words|pa-2 pa-3 pa-4
sort|Which letter does it start with?|B: Ball, Bag, Bed|S: Sun, Soap, Sock
Do “sun” and “soap” start with the same sound?|Yes. Both start with the S sound.
How many parts does “table” have?|Two: ta-ble.
Which word starts like “ball”?|Bag|Cat|Sun|Ball and bag start with B.
How many parts does “banana” have?|3|2|1|Ba-na-na has three parts.
Which two words start with the same sound?|Dog and door|Cat and pen|Sun and map|Dog and door start with D.
Say your name slowly. Clap once for each part.
English|Listening and following|l-1 l-3 l-4
order|“First stand, next clap, then sit.” Tap the steps in order.|Stand|Clap|Sit
Why do we listen until the end?|So we know all the steps.
What can you say if you did not understand?|“Please say that again.”
“Get your bag, then close the door.” What do you do first?|Get your bag|Close the door|Sit down|“Then” tells you what comes next.
Someone shouts “Stop!” What do you do?|Stop right away|Run faster|Keep walking|A loud “Stop!” can mean danger.
“Tell Ana to bring water.” What do you tell Ana?|“Please bring water.”|“Please bring paper.”|“Please go home.”|Pass on the same message.
Ask someone to give you two steps. Do them in order.
English|Everyday words|0lf-1 0lf-4 0lf-7
match|What do you need?|I am hungry=🍚|I am thirsty=💧|I am sleepy=🛏️|It is raining=☂️
What can you say when you need someone?|“Help, please.”
What can you say when you want food?|“I am hungry.”
You are in danger. What do you shout?|“Help!”|“Welcome!”|“Eat!”|“Help!” tells people you need them.
You are at the clinic. What do you tell the nurse?|“My head hurts.”|“How much is the fare?”|“One soap, please.”|Tell the nurse what you feel.
You want to get off the jeepney. What do you say?|“Please stop here.”|“Good night.”|“I am hungry.”|It tells the driver where to stop.
Pretend to buy something at a store with a partner.
English|The alphabet|ak-1 ak-2 ak-3
order|Tap the letters in order.|A|B|C|D|E
What letter comes after A?|B
What is the first letter of “mother”?|M
What letter comes after C?|D|F|B|A, B, C, D.
What is the first letter of “pencil”?|P|B|N|Pencil starts with P.
Which one is a letter?|K|4|+|4 is a number and + is a sign.
Find your name written on something. Point to its first letter.
English|Reading short words|pwr-1 pwr-2 pwr-3
match|Match each word to its picture.|cat=🐱|dog=🐶|sun=☀️|bed=🛏️
What word do the letters P, E, N make?|Pen
What word do the letters D, O, G make?|Dog
What word do the letters C, A, T make?|Cat|Cut|Cot|The middle letter is A.
Which word has the same middle sound as “hot”?|Dog|Cat|Pen|Hot and dog have the short O sound.
Which word completes “I ___ a pen”?|have|the|is|I have a pen.
Read three short words on labels or signs.
English|Spelling|v-1 v-2 v-4
order|Spell “hand” ✋.|H|A|N|D
How do you spell “bed”?|B-E-D
How do you spell “hand”?|H-A-N-D
Which word names something you sleep on?|Bed|Bad|Bid|Bed has an E in the middle.
Which word names an animal that meows?|Cat|Cot|Cut|Cat has an A in the middle.
Your fingers are on your “ha__”. Which letters are missing?|nd|st|mp|H-A-N-D spells hand.
Write “bed” on paper. Say each letter.
English|Word meanings|vd-3 vd-4
match|Match each word to its meaning.|unsafe=not safe|unhappy=not happy|teacher=someone who teaches|helpful=gives help
What does “un” mean in “unhappy”?|Not.
What is the root word of “helpful”?|Help.
What does “unsafe” mean?|Not safe|Very safe|Safe again|“Un” means not.
What is the root word of “teacher”?|Teach|Tea|Each|A teacher is someone who teaches.
“The soup is scalding, so let it cool.” What does “scalding” mean?|Very hot|Very cold|Very sweet|“Let it cool” is the clue.
Find a new word. Guess its meaning from the words around it.
English|Building sentences|ga-3
order|Make a sentence.|She|is|my|friend.
What is a noun?|A word that names a person, place, animal or thing.
What is a verb?|A word that shows an action, like “run”.
Which one is a complete sentence?|The dog runs.|The big dog|Under the table|It tells who and what they do.
What is the action word in “Ana eats rice”?|eats|Ana|rice|Eating is what Ana does.
Which sentence is correct?|She is happy.|She are happy.|She am happy.|Use “is” with “she”.
Say one sentence about what you did today.
English|Parts of a book|bpk-1 bpk-3
match|Match each part of a book.|Title=Name of the book|Pages=The parts you turn|Front cover=The outside front|Back cover=The outside back
What is the front cover?|The outside front of a book.
What is the title?|The name of the book.
Where do you usually find the title?|Front cover|Last page|Middle page|The front cover shows the book’s name.
What do you turn when you read a book?|Pages|Covers|Titles|The story continues on the next page.
What is at the very back of a book?|Back cover|Title|First page|It protects the last pages.
Get a book. Point to the front cover, title, pages and back cover.
English|Understanding a story|rc-1 rc-2 rc-5
order|Put the story in order.|Ben woke up.|Ben went to school.|Ben came home from school.|Ben went to bed.
What is a character?|A person or animal in a story.
What is the setting?|Where and when a story happens.
“Ben ate rice. Then he went to school.” What did Ben eat?|Rice|Bread|Fish|The first sentence tells you.
“Ben ate rice. Then he went to school.” What happened last?|He went to school|He ate rice|He went to sleep|“Then” shows what came next.
“Dark clouds filled the sky.” What may happen next?|It may rain|It may get sunnier|The clouds may sing|Dark clouds often bring rain.
Tell someone a short story. Say what happened first and last.
English|Writing letters|w-1 w-2
sort|Look at the lines in each letter.|Only straight: E, L, T|Has a curve: O, S, C
What lines make the letter L?|Two straight lines.
What kind of line makes the letter O?|A curved line.
Which letter has only straight lines?|E|O|S|O and S are curved.
Which letter has a curved line?|C|L|T|L and T have straight lines.
Which letter has slanting lines?|V|L|H|The two lines of V lean.
Trace the first letter of your name with your finger. Then write it.
English|Writing sentences|ws-1 ws-2
order|Make a sentence. End with a period.|We|eat|rice|.
How does a sentence start?|With a capital letter.
What goes at the end of a telling sentence?|A period.
What goes at the end of a question?|Question mark|Period|Comma|A question mark shows you are asking.
Which sentence is written correctly?|I like fish.|i like fish.|I like fish|It has a capital letter and a period.
You want to thank a friend. What do you write?|“Thank you for your help.”|“Where is the bus?”|“Please open the door.”|The message should match your purpose.
Write a short thank-you note to someone.
Math|Numbers up to 20|nv-1 nv-2 nv-3 nv-4
order|Tap from smallest to biggest.|3|8|12|19
What number comes after 12?|13
How do you write “eight” as a number?|8
What number comes after 15?|16|14|17|Count 14, 15, 16.
Which number is “eleven”?|11|12|10|Eleven is one more than ten.
Which word means 20?|Twenty|Twelve|Two|Twenty is two tens.
Count 10 spoons or pencils. Touch each one as you count.
Math|Numbers up to 50|nv-5 nv-6 nv-8.1 nv-9
order|Count by 10s.|10|20|30|40|50
Count by 10s up to 50.|10, 20, 30, 40, 50
What does the sign > mean?|More than.
5, 10, 15. What comes next?|20|16|25|Add 5 each time.
Which number is “thirty-five”?|35|53|30|It has 3 tens and 5 ones.
Which one is true?|40 > 30|30 > 40|40 = 30|40 is more than 30.
Count 30 small things. Put them in groups of 5.
Math|Numbers up to 100|nv-10 nv-11 nv-11.1 nv-13
match|Match each number.|64=6 tens and 4 ones|46=4 tens and 6 ones|90=9 tens|9=9 ones
What is 64 made of?|6 tens and 4 ones.
How do you write “ninety” as a number?|90
What do 50 and 7 make?|57|75|12|5 tens and 7 ones is 57.
Which number is “eighty-two”?|82|28|80|It has 8 tens and 2 ones.
Which goes from smallest to biggest?|20, 45, 90|90, 45, 20|45, 20, 90|20 is the smallest and 90 is the biggest.
Find a number on a page, sign or label. Read it out loud.
Math|Numbers up to 1,000|nv-21 nv-21.1 nv-22.1 nv-23
order|Tap from smallest to biggest.|100|250|500|980
Count by 100s from 100 to 500.|100, 200, 300, 400, 500
What is 325 made of?|3 hundreds, 2 tens and 5 ones.
600, 700, 800. What comes next?|900|810|1,000|Add 100 each time.
What do 400, 50 and 2 make?|452|425|542|4 hundreds, 5 tens and 2 ones.
Which number is the biggest?|980|890|908|It has the most hundreds and tens.
Write a number with 3 digits. Say its hundreds, tens and ones.
Math|More, less and equal|nv-25 nv-26 nv-27
sort|Is it more or less than 5?|Less than 5: 2, 4, 1|More than 5: 7, 9, 6
What is one more than 5?|6
What does “equal” mean?|The same amount.
Ana has 4 eggs. Ben has 7. Who has more?|Ben|Ana|They are equal|7 is more than 4.
What is one less than 9?|8|10|7|Count back one from 9.
Which goes from greatest to least?|9, 6, 2|2, 6, 9|6, 9, 2|9 is the greatest, so it goes first.
Make two groups of things. Tell which group has more.
Math|First, second, third|nv-28 nv-28.1 nv-28.2
match|Match each word to its short form.|first=1st|second=2nd|third=3rd|fifth=5th
What comes after “first”?|Second.
What is the short way to write “third”?|3rd
Ana, Ben, then Carlo are in line. Who is second?|Ben|Ana|Carlo|Ben comes right after Ana.
What is the short way to write “fifth”?|5th|5st|5rd|Fifth ends in “th”.
What comes after 19th?|20th|18th|12th|20 comes after 19.
Say what you did first, second and third this morning.
Math|Money up to ₱100|nv-35.2 nv-36
match|How much money is it?|₱5 + ₱5=₱10|₱20 + ₱5=₱25|₱20 + ₱20=₱40|₱50 + ₱50=₱100
How much are two ₱5 coins?|₱10
Which is more, ₱20 or ₱50?|₱50
How much are ₱20, ₱20 and ₱10 together?|₱50|₱40|₱30|20 + 20 + 10 = 50.
How much are ₱50 and ₱5 together?|₱55|₱45|₱60|50 + 5 = 55.
Which one is worth the most?|₱100|₱50|₱20|100 is more than 50 and 20.
Ask an adult for some coins. Count how much they make.
Math|Money up to ₱1,000|nv-39.2 nv-40
order|Tap from the smallest to the biggest amount.|₱50|₱100|₱500|₱1,000
How much are two ₱500 bills?|₱1,000
How much are five ₱100 bills?|₱500
How much are ₱500 and ₱200 together?|₱700|₱300|₱520|500 + 200 = 700.
How much are three ₱100 bills and one ₱50 bill?|₱350|₱150|₱400|300 + 50 = 350.
Which one is worth more than ₱500?|₱1,000|₱200|₱100|1,000 is more than 500.
Look at two prices in a store or ad. Tell which is higher.
Math|Adding|fo-1 fo-2 fo-4 fo-7
match|Match each one to its answer.|2 + 3=5|5 + 1=6|4 + 4=8|6 + 3=9
What does adding mean?|Putting things together.
Which sign means add?|+
What is 6 + 3?|9|8|3|Start at 6 and count 3 more.
What is 12 + 5?|17|15|7|Start at 12 and count 5 more.
Bread is ₱10 and juice is ₱15. How much are both?|₱25|₱5|₱20|10 + 15 = 25.
Put 4 things and 3 things together. Count them all.
Math|Taking away|fo-8 fo-9 fo-11 fo-14
match|Match each one to its answer.|10 − 8=2|5 − 2=3|8 − 4=4|9 − 2=7
What does subtracting mean?|Taking away.
Which sign means subtract?|−
What is 8 − 3?|5|11|6|Start at 8 and count back 3.
What is 15 − 4?|11|19|10|Start at 15 and count back 4.
You have ₱50 and spend ₱20. How much is left?|₱30|₱70|₱20|50 − 20 = 30.
Get 10 things. Take away 4. Count what is left.
Math|Multiplying|fo-15 fo-17 fo-19
match|Match each one to its answer.|2 × 3=6|4 × 2=8|3 × 3=9|5 × 2=10
What does 3 × 2 mean?|3 groups of 2.
What is 2 + 2 + 2?|6, the same as 3 × 2.
What is 4 × 2?|8|6|42|2 + 2 + 2 + 2 = 8.
What is 5 × 3?|15|8|53|3 + 3 + 3 + 3 + 3 = 15.
One egg is ₱10. How much are 4 eggs?|₱40|₱14|₱30|4 × 10 = 40.
Make 3 groups with 2 things in each. Count them all.
Math|Dividing|fo-20 fo-21 fo-22 fo-25
match|Match each one to its answer.|4 ÷ 2=2|6 ÷ 2=3|8 ÷ 2=4|10 ÷ 2=5
What does dividing mean?|Sharing equally.
Share 6 candies between 2 people. How many each?|3
What is 8 ÷ 2?|4|6|10|8 shared by 2 is 4 each.
How many times can you take 5 from 15 until none is left?|3|5|10|15, 10, 5, 0 is three times.
Share ₱20 equally with 4 people. How much does each get?|₱5|₱16|₱4|20 ÷ 4 = 5.
Share 8 small things equally between two plates.
Math|Fractions|fr-1 fr-3 fr-5
match|Match each fraction to its name.|1/2=one half|1/4=one fourth|3/4=three fourths
What is one half?|One of 2 equal parts.
What is one fourth?|One of 4 equal parts.
You cut bread into 2 equal parts and eat 1. How much did you eat?|1/2|1/4|3/4|You ate 1 of 2 equal parts.
A pizza has 4 equal slices. 3 are left. How much is left?|3/4|1/4|1/2|3 of 4 parts are left.
Which one is bigger?|1/2|1/4|They are equal|Half is bigger than one fourth.
Fold a paper in half. Fold it again to make fourths.
Math|Decimals|de-3 de-4 de-7
match|Match each decimal to its fraction.|0.5=1/2|0.75=3/4|0.125=1/8
What is 0.5 as a fraction?|1/2
What is 0.75 as a fraction?|3/4
Which one is bigger?|0.75|0.5|0.125|0.75 is the closest to 1 whole.
What is 0.5 + 0.5?|1|0.10|0.55|Two halves make one whole.
What is 0.125 as a fraction?|1/8|1/2|3/4|1 ÷ 8 = 0.125.
Find a number with a decimal point on a price or label.
Math|Percent|pe-1 pe-2
match|Match each percent.|25%=1/4|50%=1/2|75%=3/4|100%=1 whole
What does percent mean?|Out of 100.
What is 1/2 as a percent?|50%
What is 1/4 as a percent?|25%|40%|14%|100 shared by 4 is 25.
What is 75% as a fraction?|3/4|1/2|1/4|75 out of 100 is three fourths.
What is the whole of something?|100%|50%|10%|100 out of 100 is all of it.
Find a % sign on a label, ad or phone battery. Read it.
Math|Ratio and proportion|rp-1 rp-2
match|1 bag holds 3 balls. Match the bags and balls.|1 bag=3 balls|2 bags=6 balls|3 bags=9 balls|4 bags=12 balls
What is a ratio?|A way to compare two amounts.
There are 2 cups and 3 spoons. What is the ratio?|2 cups to 3 spoons, or 2:3.
There are 4 boys and 5 girls. What is the ratio of boys to girls?|4:5|5:4|4:9|Say boys first, then girls.
1 bag holds 3 balls. How many balls are in 2 bags?|6|5|4|Twice the bags, twice the balls.
2 pens cost ₱20. How much are 4 pens?|₱40|₱22|₱30|Twice the pens, twice the price.
Count the spoons and cups on a table. Say the ratio.
Math|Shapes|ge-1 ge-2 ge-5.1
match|Match each shape to its name.|🔺=Triangle|🔵=Circle|🟥=Square
What shape has 3 sides?|Triangle.
What shape is round with no corners?|Circle.
Which shape has 4 equal sides and 4 square corners?|Square|Triangle|Circle|A square has 4 equal sides.
What shape is a coin when you look at its face?|Circle|Square|Triangle|It is round.
Which one is a solid object?|A ball|A drawn circle|A drawn square|You can hold a ball. Drawings are flat.
Find a circle, a square and a rectangle around you.
Math|Order and patterns|sp-1 sp-2.1 sp-3
order|Make this pattern: red, blue, red, blue.|🔴|🔵|🔴|🔵
What number is between 5 and 7?|6
What comes next: A, B, C…?|D
Red, blue, red, blue. What comes next?|Red|Blue|Green|The colors take turns.
1, 2, blank, 4. What is missing?|3|5|2|Count 1, 2, 3, 4.
You take a bath. What do you do right after?|Dry yourself|Go to sleep wet|Put soap on again|Drying comes after washing.
Make a pattern with two kinds of things, like spoon, fork, spoon, fork.
Math|Missing numbers|al-1
match|Match the numbers that make 10.|9=1|8=2|7=3|6=4
2 + what = 5?|3
What − 1 = 4?|5
3 + what = 10?|7|13|6|3 + 7 = 10.
What × 2 = 8?|4|6|10|4 × 2 = 8.
12 ÷ what = 4?|3|8|2|12 shared by 3 is 4 each.
Hide some of 10 things. Ask a partner how many are hidden.
Math|Telling time|me-1 me-2 me-3 me-4
sort|Is it AM or PM?|AM: Sunrise, Breakfast|PM: Sunset, Dinner
What do we use to tell time?|A clock or a watch.
How many minutes are in an hour?|60
Which time is in the morning?|8:00 AM|8:00 PM|3:00 PM|AM is from midnight until noon.
How many hours are in a day?|24|12|60|Day and night together are 24 hours.
Class starts at 8:00 and lasts 1 hour. When does it end?|9:00|7:00|10:00|One hour after 8:00 is 9:00.
Look at a clock. Say what time it is now.
Math|Days and months|me-5 me-6 me-7
order|Tap the days in order.|Monday|Tuesday|Wednesday|Thursday|Friday
How many days are in a week?|7
How many months are in a year?|12
What day comes after Monday?|Tuesday|Sunday|Friday|Monday, then Tuesday.
What is the first month of the year?|January|June|December|The year starts in January.
When do most people eat breakfast?|Morning|Afternoon|Night|Breakfast is the first meal of the day.
Say all the days of the week. Then say what day it is today.
Math|Size and weight|me-9 me-10
order|Tap from smallest to biggest.|🐜 Ant|🐈 Cat|🐃 Carabao|🐘 Elephant
Big, bigger… What comes next?|Biggest.
What does “heavier” mean?|It weighs more.
Which one is heaviest?|Carabao|Cat|Chick|A carabao weighs the most.
Which one is longest?|Bus|Pencil|Shoe|A bus is much longer.
Which one is lighter than a book?|Feather|Table|Refrigerator|A feather weighs very little.
Hold two things. Tell which one is heavier.
Math|Measuring|me-11 me-12 me-13
match|What does each one measure?|Ruler=Length|Weighing scale=Weight|Measuring cup=Liquid|Clock=Time
What tool measures how long something is?|A ruler.
What do we use kilograms for?|To measure how heavy something is.
Which unit can you use for rice in a sack?|Kilograms|Meters|Hours|Kilograms measure weight.
Which unit can you use for water in a bottle?|Liters|Centimeters|Minutes|Liters measure liquids.
Which one is longer?|1 meter|1 centimeter|They are equal|1 meter is 100 centimeters.
Measure a book or table with a ruler. Say the number.
Math|Data and chance|dp-3.1 dp-7 dp-8
order|Tap from the fewest to the most stars.|⭐|⭐⭐|⭐⭐⭐|⭐⭐⭐⭐
What is a pictograph?|A chart that uses pictures to show how many.
What does “unlikely” mean?|It will probably not happen.
One star means one vote. Mango has 5 stars. How many votes?|5|1|6|Each star is one vote.
Mango has 5 votes. Banana has 3. How many more does mango have?|2|8|3|5 − 3 = 2.
You flip a fair coin. How likely are heads and tails?|Equally likely|Only heads is likely|Only tails is likely|Each side has the same chance.
Ask 5 people for their favorite fruit. Draw one star for each answer.
Science|My body|bp-1 bp-2 bp-3
match|What does each part help you do?|👁️=See|👂=Hear|👃=Smell|✋=Touch
What do we see with?|Our eyes.
What do our legs help us do?|Stand, walk and run.
Which body part do you hear with?|Ears|Nose|Knees|Ears hear sounds.
Which body part do you smell with?|Nose|Eyes|Elbows|Your nose smells things.
Which body part holds a ball?|Hands|Ears|Hair|Your fingers help you hold things.
Throw and catch a ball. Name the body parts you used.
Science|What my body needs|bn-1 bn-2 pn-1 pn-2
sort|Does your body need it to live?|Needs it: Water, Food, Air|Does not need it: Toys, Television, Jewelry
Name three things your body needs.|Food, water and air.
Why do we need sleep?|It helps the body rest and grow.
You feel thirsty. What does your body need?|Water|Toys|Shoes|Thirst means you need to drink.
Which one does your body need to stay alive?|Air|Television|Candy|We breathe air all the time.
Why do we eat food?|To get energy|To get sleepy|To get taller in one day|Food gives the body energy.
Draw or list the things your body needs each day.
Science|Growing up|pd-1 pd-2
order|Tap from youngest to oldest.|👶 Baby|🧒 Child|🧑 Adult|🧓 Grandparent
What changes as a child grows?|They get taller and heavier.
Does everyone grow at the same speed?|No. Every body is different.
Which comes first?|Baby|Teenager|Adult|We all start as babies.
What happens to a child’s baby teeth?|They fall out and new ones grow|They turn into bones|They stay forever|Adult teeth take their place.
Your body is changing and you have questions. Who can you ask?|An adult you trust|A stranger|No one|A parent, teacher or nurse can help.
Look at an old photo of yourself. Tell what has changed.
Science|Keeping clean|ph-1 ph-2 ph-3
order|How do you wash your hands?|Wet your hands|Rub with soap|Rinse off the soap|Dry your hands
When should you wash your hands?|Before eating and after using the toilet.
Why do we brush our teeth?|To keep them clean and healthy.
What do you use to wash your hands?|Soap and water|Only a towel|Juice|Soap helps remove germs.
You need to cough. What do you do?|Cover your mouth|Cough on a friend|Cough on the food|Covering helps stop germs from spreading.
Which one should you not share?|Toothbrush|Ball|Book|A toothbrush can carry germs.
Wash your hands with soap for 20 seconds.
Science|Animals around us|ae-1 ae-2 ae-3
sort|Where does it live?|Water: 🐟 Fish, 🐙 Octopus, 🦐 Shrimp|Land: 🐐 Goat, 🐕 Dog, 🐈 Cat
Name an animal you may see at home.|A cat or a dog.
Which animal has feathers?|A bird.
Which animal lives in water?|Fish|Goat|Chicken|Fish breathe in water.
Which animal can fly?|Maya bird|Carabao|Pig|A maya has wings for flying.
Which animal has 4 legs?|Dog|Chicken|Fish|Chickens have 2 legs and fish have none.
Look around your home or school. Name two animals you see.
Science|What animals need|na-1 na-2
match|Match each animal to its home.|🐦 Bird=Nest|🐝 Bee=Hive|🐟 Fish=Water|🐕 Dog=Doghouse
What do animals need to live?|Food, water, air and a safe place.
Why do animals need shelter?|To stay safe from heat, rain and danger.
Your dog is thirsty. What do you give it?|Clean water|Soda|Soap|Animals need clean water.
Which one is a home for a bird?|Nest|Shoe|Cup|Many birds build nests.
Which one does a goat eat?|Grass|Stones|Plastic|Goats eat plants.
Draw an animal with its food, water and home.
Science|How animals help us|bd-1 ia-1
match|How does each animal help us?|🐔 Hen=Eggs|🐄 Cow=Milk|🐝 Bee=Honey|🐃 Carabao=Plows the field
What food do we get from hens?|Eggs.
How do bees help plants?|They carry pollen from flower to flower.
Which animal gives us milk?|Cow|Fish|Frog|People drink milk from cows.
Which animal helps farmers plow the field?|Carabao|Cat|Chick|A carabao is strong.
How do earthworms help plants?|They loosen the soil|They eat the sun|They paint leaves|Loose soil helps roots grow.
Name one food you ate that came from an animal.
Science|Being safe with animals|wh-1 wh-2 hp-1
sort|Is it safe?|Safe: Pet it gently, Ask its owner first|Not safe: Pull its tail, Take its food
How do you touch a pet?|Gently, with a soft hand.
What do you do before petting someone’s dog?|Ask its owner.
A dog is eating. What do you do?|Leave it alone|Pull its tail|Take its food|A dog may bite if you bother it.
A dog or cat bites you. What do you do first?|Wash the bite with soap and water|Hide it|Put dirt on it|Then tell an adult and see a doctor right away.
What do you do after playing with a pet?|Wash your hands|Rub your eyes|Eat right away|Washing removes germs.
Show how to pet an animal gently, using a toy or pillow.
Science|Plants and their parts|pe-1 ap-1 ap-2
match|What does each part do?|Roots=Take in water|Stem=Holds the plant up|Leaves=Make food|Flower=Makes seeds
What do plants need?|Sunlight, water and air.
Which part of most plants is under the soil?|The roots.
Which part takes in water from the soil?|Roots|Flower|Fruit|Roots take in water.
Which part makes most of the plant’s food?|Leaves|Roots|Seeds|Leaves use sunlight to make food.
Which part holds up the leaves?|Stem|Seed|Petal|The stem supports the plant.
Draw a plant with roots, a stem, leaves and a flower.
Science|Caring for plants|pr-1 pp-1 pp-2
order|How do you plant a seed?|Fill a pot with soil|Put the seed in|Cover the seed with soil|Water it
How do you care for a plant?|Give it water and sunlight.
How do you protect a young plant?|Do not step on it or pull it.
The soil is very dry. What do you do?|Water the plant|Cut the roots|Hide it in a box|Plants need water.
Which one helps plants?|Pulling out weeds|Breaking branches|Throwing trash on them|Weeds take water and space.
Where does a vegetable plant grow well?|A sunny place|A closed cabinet|A freezer|Vegetables need sunlight.
Water a plant at home or school.
Science|Why plants matter|dp-1 ip-1
sort|Where does it come from?|Plants: Rice, Banana, Paper|Animals: Egg, Milk, Fish
What do plants give us to eat?|Fruits, vegetables and rice.
What do plants add to the air?|Oxygen.
Which food comes from a plant?|Rice|Egg|Fish|Rice is the seed of a plant.
Which one is made from trees?|Paper|Glass|A coin|Most paper is made from wood.
How do trees help on a hot day?|They give shade|They make noise|They block all air|Shade helps us stay cool.
Name three foods you eat that come from plants.
Science|Describing objects|po-1 po-2 po-3
sort|How does it feel?|Soft: Pillow, Cotton, Blanket|Hard: Stone, Spoon, Brick
What can you say about how an object looks?|Its color, shape and size.
What is texture?|How something feels, like rough or smooth.
Which one feels soft?|Pillow|Stone|Nail|A pillow is soft.
Which one is round?|Ball|Book|Door|A ball is round.
A leaf, grass and a green mango go together. Why?|Same color|Same size|Same sound|They are all green.
Gather some things. Group them by color.
Science|Solids, liquids and gases|ps-1 ps-2 ps-3 ps-4
sort|What kind of matter is it?|Solid: Stone, Spoon|Liquid: Water, Milk|Gas: Air, Oxygen
What is a solid?|Something that keeps its own shape, like a stone.
What is a liquid?|Something you can pour, like water.
Which one is a solid?|Spoon|Milk|Air|A spoon keeps its shape.
Which one is a liquid?|Juice|Chair|Air|You can pour juice.
What is inside a blown-up balloon?|Gas|Solid|Liquid|Air is a mix of gases.
Find one solid and one liquid in the kitchen.
Science|Changes in matter|cm-1 cm-2 cm-3
match|What happens?|Ice in the sun=Melts|Water in the freezer=Freezes|Wet clothes in the sun=Dry
What is melting?|A solid turning into a liquid.
What is freezing?|A liquid turning into a solid.
You leave ice in the sun. What happens?|It melts|It freezes more|It gets bigger|Heat turns ice into water.
You put water in the freezer. What does it become?|Ice|Steam|Juice|Cold turns water into ice.
Wet clothes dry in the sun. Where does the water go?|Into the air|Into the sun|Into the hanger|The water turns into vapor.
Put an ice cube on a plate. Watch it change.
Science|Measuring things safely|ms-1 ms-2 sp-1
match|What does each tool tell you?|Weighing scale=How heavy|Tape measure=How long|Measuring cup=How much liquid
What does a weighing scale measure?|How heavy something is.
What does a measuring cup measure?|How much liquid there is.
What do you use to measure a table’s length?|Tape measure|Thermometer|Cup|A tape measure shows length.
A glass measuring cup breaks. What do you do?|Tell an adult|Pick it up with bare hands|Step on it|Broken glass can cut you.
What do you do with a measuring tool after using it?|Clean it and put it away|Throw it|Leave it on the floor|This keeps people and tools safe.
Measure one cup of water. Pour it slowly.
Science|Moving and directions|md-1 md-2 md-3 fd-1
sort|Is it a push or a pull?|Push: Press a button, Kick a ball|Pull: Tug a rope, Pick a fruit off a tree
What can make things move?|People, wind, water and magnets.
What is a push?|Moving something away from you.
What makes a kite fly?|Wind|A magnet|A spoon|Moving air lifts the kite.
You open a drawer toward you. What are you doing?|Pulling|Pushing|Dropping|A pull brings it closer.
How does a spinning wheel move?|In a circle|Up and down|In a straight line|A wheel turns around its center.
Take 3 steps forward, 1 step back, then turn left.
Science|Weather|tw-1 tw-2 tw-3
match|Match each picture to the weather.|☀️=Sunny|🌧️=Rainy|💨=Windy|☁️=Cloudy
What is weather?|What the air outside is like today.
Name three kinds of weather.|Sunny, rainy and windy.
Water is falling from the clouds. What is the weather?|Rainy|Sunny|Dry|Rain falls from clouds.
The trees are moving a lot. What is the weather?|Windy|Calm|Foggy|Wind moves the branches.
What tells us how hot or cold the air is?|Temperature|Color|Shape|Temperature is part of weather.
Look outside. Tell someone what the weather is.
Science|Safe in any weather|sw-1 sw-2
match|What do you do?|☀️ Very hot=Drink water|🌧️ Light rain=Use an umbrella|⛈️ Lightning=Stay indoors|🌊 Flood=Go to higher ground
What do you bring when it may rain?|An umbrella or raincoat.
What do you do on a very hot day?|Drink water and stay in the shade.
You see lightning. What do you do?|Go inside|Stand under a tree|Swim|Inside a building is safer.
The street is flooded. What do you do?|Stay out of the water|Play in it|Swim across|Floodwater can be deep, dirty and dangerous.
A strong typhoon is coming. What do you do?|Stay inside and listen to the news|Go to the beach|Fly a kite|Leave if officials tell you to.
Show what you would wear or bring on a rainy day.
Science|Caring for our surroundings|ce-1 ce-2 ce-3 tc-1 tc-2 ie-1
sort|Does it help or harm?|Helps: Plant a tree, Use a trash bin, Save water|Harms: Litter, Burn plastic, Waste water
Why do we need clean surroundings?|They help people, animals and plants stay healthy.
What can make a river dirty?|Trash and chemicals.
Where does trash go?|Trash bin|River|Street|Trash in a bin keeps places clean.
Which one helps save water?|Closing the faucet|Leaving it open|Playing with the hose|Closed faucets do not waste water.
Which place is cleaner?|A park with no litter|A canal full of plastic|A street with trash|Litter makes places dirty.
Pick up one piece of clean, dry trash. Put it in the bin.
Science|Warnings and emergencies|sd-1
order|What do you do in an earthquake?|Duck|Cover|Hold|Go out after the shaking stops
What does a fire alarm tell you?|There may be a fire. Leave calmly.
What can you use to call for help?|A whistle, a bell or a phone.
What emergency number can you call in the Philippines?|911|123|000|Call 911 in an emergency.
The ground shakes and you are inside. What do you do?|Duck, cover and hold|Run down the stairs|Stand by the window|Protect your head until it stops.
You are trapped and cannot call out. What can you use?|A whistle|A pillow|A book|A loud sound helps people find you.
Practice duck, cover and hold with an adult.
`
    .trim()
    .split('\n')
    .reduce((packs, line) => {
        const f = line.split('|');
        const p = packs[packs.length - 1];
        if (['match', 'order', 'sort'].includes(f[0])) p.puzzle = parsePuzzle(f);
        else if (f.length === 3) {
            const [subject, title, codes] = f;
            packs.push({
                id: `${subject} ${title}`,
                subject,
                title,
                codes: codes
                    .split(' ')
                    .map(c => `TP_${PACK_SUBJECTS[subject]}-${c.replace('-', '-NG-')}`),
                cards: [],
                quiz: [],
            });
        } else if (f.length === 2) p.cards.push({ q: f[0], a: f[1] });
        else if (f.length === 1) p.tryIt = line;
        else {
            const [q, right, w1, w2, why] = f;
            const options = [w1, w2];
            const answer = (packs.length + p.quiz.length) % 3; // vary where the right answer sits
            options.splice(answer, 0, right);
            p.quiz.push({ q, options, answer, why });
        }
        return packs;
    }, []);
function getPack(id) {
    const ready = READY_PACKS.find(x => x.id === id);
    if (ready) return { ...ready, best: db.packs[id]?.best };
    const n = noteById(id.split(':')[1]);
    const saved = db.packs[id];
    return n && saved ? { ...saved, id, title: n.title, subject: n.subject } : null;
}
// A package is finished once its quiz has a score
const finishedPacks = () =>
    Object.keys(db.packs)
        .map(id => getPack(id))
        .filter(p => p?.best != null);
// Progress through a subject's ready-made packages, plus the recap once there is something to show
function packProgress(subject) {
    const all = READY_PACKS.filter(p => p.subject === subject),
        n = all.filter(p => db.packs[p.id]?.best != null).length;
    return `${
        all.length
            ? `<div class="wincard"><span class="row between"><b>${n === all.length ? `You finished all of ${subject}!` : `${subject} progress`}</b><span class="small muted">${n} of ${all.length}</span></span>${winBar(n, all.length, `${subject} packages finished`)}</div>`
            : ''
    }${finishedPacks().length ? `<button class="btn soft" style="margin-top:12px" onclick="go('recap',{i:0,learn:true})">${ic('play')}Play my learning recap</button>` : ''}`;
}
/* Puzzles: tap only, no dragging. Wrong taps just ask you to try again; they never lower the score. */
// Same mixed-up order on every render, and never the already-solved order.
function mixUp(list) {
    const h = s => [...s].reduce((a, c) => (a * 31 + c.codePointAt(0)) % 9973, 7);
    const out = [...list].sort((a, b) => h(a) - h(b));
    return out.join() === list.join() ? [...out.slice(1), out[0]] : out;
}
function parsePuzzle([type, ask, ...parts]) {
    if (type === 'match') return { type, ask, pairs: parts.map(x => x.split('=')) };
    if (type === 'order') return { type, ask, items: parts };
    const groups = parts.map(x => x.split(': ')[0]);
    const items = parts.flatMap((x, g) =>
        x
            .split(': ')[1]
            .split(', ')
            .map(name => ({ name, g })),
    );
    return { type, ask, groups, items };
}
// Tiles in the order they are shown
const puzzleTiles = z =>
    z.type === 'match'
        ? mixUp(z.pairs.map(x => x[1]))
        : z.type === 'order'
          ? mixUp(z.items)
          : mixUp(z.items.map(x => x.name));
const puzzleSolved = (z, got) => got.length === (z.pairs || z.items).length;
const puzzleSpeech = z =>
    [z.ask, ...(z.type === 'match' ? z.pairs.map(x => x[0]) : z.groups || []), ...puzzleTiles(z)].join('. ');

// got = solved so far, sel = chosen left tile (match), oops = last tap was wrong
function puzzleBody(z, { got = [], sel = null, oops }) {
    const tiles = puzzleTiles(z);
    const solved = puzzleSolved(z, got);
    const tile = (text, tap, cls = '', off = false) =>
        `<button class="ptile ${cls} ${/\p{L}/u.test(text) || !/\p{Extended_Pictographic}/u.test(text) ? '' : 'pic'}" ${off ? 'disabled' : ''} onclick="${tap}">${esc(text)}</button>`;
    let play;
    if (z.type === 'match') {
        const right = tiles.map(t => {
            const k = z.pairs.findIndex(x => x[1] === t);
            const n = got.indexOf(k);
            return tile(n < 0 ? t : `${n + 1}. ${t}`, `puzzleTap(${k})`, n < 0 ? '' : 'done', n >= 0);
        });
        const left = z.pairs.map(([t], k) => {
            const n = got.indexOf(k);
            return tile(
                n < 0 ? t : `${n + 1}. ${t}`,
                `lessonSet({sel:${k},oops:false})`,
                n >= 0 ? 'done' : sel === k ? 'sel' : '',
                n >= 0,
            );
        });
        play = `<div class="pmatch"><div>${left.join('')}</div><div>${right.join('')}</div></div>`;
    } else if (z.type === 'order') {
        const slots = z.items.map((t, k) => `<span class="pslot ${k < got.length ? 'done' : ''}">${k < got.length ? esc(t) : k + 1}</span>`);
        play = `<div class="pslots">${slots.join('')}</div><div class="ptiles">${tiles.map((t, k) => (got.includes(k) ? '' : tile(t, `puzzleTap(${k})`))).join('')}</div>`;
    } else {
        const at = t => z.items.find(x => x.name === t).g;
        play = `${solved ? '' : `<div class="pnow">${esc(tiles[got.length])}</div>`}
      <div class="pgroups">${z.groups
          .map(
              (g, k) =>
                  `<button class="ptile pgroup" ${solved ? 'disabled' : ''} onclick="puzzleTap(${k})"><b>${esc(g)}</b><span class="small">${tiles
                      .slice(0, got.length)
                      .filter(t => at(t) === k)
                      .map(esc)
                      .join(', ')}</span></button>`,
          )
          .join('')}</div>`;
    }
    const help =
        z.type === 'match'
            ? sel == null
                ? 'Tap one on the left.'
                : 'Now tap its match on the right.'
            : z.type === 'order'
              ? 'Tap what comes next.'
              : 'Tap the group where it belongs.';
    return `<div class="label">Puzzle</div><h2 style="margin:8px 0 18px">${esc(z.ask)}</h2>${play}
      <p role="status" class="${oops ? 'poops' : ''}">${solved ? '<b>You solved it!</b>' : oops ? '<b>Not that one.</b> Try again.' : help}</p>`;
}
function puzzleTap(k) {
    const z = getPack(state.params.id).puzzle;
    const { got = [], sel = null } = state.params;
    if (z.type === 'match' && sel == null) return toast('Tap one on the left first');
    const tiles = puzzleTiles(z);
    const ok =
        z.type === 'match'
            ? k === sel
            : z.type === 'order'
              ? tiles[k] === z.items[got.length]
              : z.items.find(x => x.name === tiles[got.length]).g === k;
    if (!ok) return lessonSet({ oops: true });
    const now = [...got, k];
    lessonSet({ got: now, sel: null, oops: false });
    if (puzzleSolved(z, now)) cheer();
}
// Steps in a lesson: cards, puzzle, quiz, then "Try it"
function lessonSteps({ cards, quiz, puzzle, tryIt }) {
    const quizStart = cards.length + (puzzle ? 1 : 0);
    const quizEnd = quizStart + quiz.length;
    return { quizStart, quizEnd, total: quizEnd + (tryIt ? 1 : 0) };
}

function toggleLearning() {
    const top = $('.scroll').scrollTop;
    setS('learning', !S().learning);
    $('.scroll').scrollTop = top; // stay put so the new row is visible
}

const makingPacks = new Set();
screens.learn = () => {
    const row = (p, tap) =>
        `<button class="li tap" onclick="${tap}"><span class="circ">${ic(p.done ? 'ok' : 'spark')}</span><span class="grow"><span class="t">${esc(p.title)}</span><span class="s">${p.info}</span></span>${ic('chev', 'i chev')}</button>`;
    const info = p =>
        `${p.codes ? '' : esc(p.subject) + ' · '}${p.cards.length} cards · ${p.puzzle ? '1 puzzle · ' : ''}${p.quiz.length} questions${p.best != null ? ` · Best ${p.best}/${p.quiz.length}` : ''}`;
    const open = p => row({ title: p.title, info: info(p), done: p.best != null }, `go('lesson',{id:'${p.id}'})`);
    const notes = db.notes
        .filter(n => n.bullets?.length)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return `<div class="screen"><div class="scroll">
    <div class="topbar">${backTitle('Profile')}</div>
    <h1>Learning packages</h1><p class="sub">Based on topics in DepEd’s Functional Academics Package</p>
    <div class="seg wide" role="group" aria-label="Subject">${Object.keys(PACK_SUBJECTS)
        .map(x => `<button class="${x === S().packSubject ? 'on' : ''}" aria-pressed="${x === S().packSubject}" onclick="setS('packSubject','${x}')">${x}</button>`)
        .join('')}</div>
    ${packProgress(S().packSubject)}
    <div class="label">Topics</div>
    ${READY_PACKS.filter(p => p.subject === S().packSubject)
        .map(p => open(getPack(p.id)))
        .join('')}
    <div class="label">From your notes</div>
    ${
        notes
            .map(n => {
                const id = 'note:' + n.id;
                const p = getPack(id);
                if (p) return open(p);
                const s = makingPacks.has(id) ? 'Making your package…' : 'Tap to make a package';
                return row({ title: n.title, info: `${esc(n.subject)} · ${s}` }, `makePack('${n.id}')`);
            })
            .join('') ||
        '<p class="small muted">Record a class and you can turn it into a package here.</p>'
    }
  </div></div>`;
};

const PACK_SYSTEM = `You make short study packages for students with ADHD in the Philippines.
Turn the student's note into flashcards and a quiz.
- 4 to 5 cards and exactly 3 quiz questions. Simple, clear English. Each answer is under 25 words.
- Teach the ideas in the note. You may add well-known facts about the topic, but never invent what the professor said.
- Match the difficulty of the note. Use everyday examples.
- Skip deadlines and logistics unless the note has nothing else.
- Each quiz question has one right answer and two believable wrong ones. "why" is one short sentence.
- "pairs" is a matching puzzle: 3 to 4 pairs of a short term and its meaning, under 6 words each. Each meaning fits only one term.
- Plain text only: no emojis, no markdown.
Reply with JSON only:
{"cards": [{"q": "...", "a": "..."}], "pairs": [["term", "meaning"]], "quiz": [{"q": "...", "right": "...", "wrong": ["...", "..."], "why": "..."}]}`;
async function makePack(noteId) {
    const id = 'note:' + noteId;
    const n = noteById(noteId);
    if (!n || makingPacks.has(id)) return;
    if (S().demoMode || !AI())
        return toast('This needs live AI. Try a ready-made package.');
    makingPacks.add(id);
    rerender();
    const source = JSON.stringify({ subject: n.subject, title: n.title, notes: n.bullets });
    let made = false;
    try {
        const out = parseJSON(await claude(source, PACK_SYSTEM, 2000));
        const cards = (out.cards || []).filter(c => c.q && c.a);
        const quiz = (out.quiz || [])
            .filter(x => x.q && x.right && x.wrong?.length >= 2)
            .map(x => {
                const options = x.wrong.slice(0, 2);
                const answer = Math.floor(Math.random() * 3);
                options.splice(answer, 0, x.right);
                return { q: x.q, options, answer, why: x.why || '' };
            });
        if (!cards.length || !quiz.length) throw new Error('That package came back empty. Try again.');
        // The note may have been edited or cleared while the AI was working.
        const now = noteById(noteId);
        if (
            now &&
            JSON.stringify({ subject: now.subject, title: now.title, notes: now.bullets }) === source
        ) {
            const pairs = (Array.isArray(out.pairs) ? out.pairs : [])
                .filter(x => x?.[0] && x[1])
                .slice(0, 4)
                .map(x => [String(x[0]), String(x[1])]);
            const usable = pairs.length > 1 && new Set(pairs.map(x => x[1])).size === pairs.length;
            db.packs[id] = { cards, quiz };
            if (usable)
                db.packs[id].puzzle = { type: 'match', ask: 'Match each one to its meaning.', pairs };
            save();
            made = true;
        }
    } catch (e) {
        toast(e.message);
    }
    makingPacks.delete(id);
    if (state.screen === 'learn') {
        const top = $('.scroll').scrollTop;
        rerender();
        $('.scroll').scrollTop = top;
    }
    if (made) toast('Your package is ready');
}

// i = current step (cards first, then quiz), flip = answer showing, pick = chosen option
screens.lesson = p => {
    const pack = getPack(p.id);
    if (!pack) return screens.learn();
    const { cards, quiz } = pack;
    const i = p.i || 0,
        { quizStart, quizEnd, total } = lessonSteps(pack),
        puzzle = i === cards.length && pack.puzzle,
        trying = pack.tryIt && i === quizEnd,
        score = p.score || 0;
    const card = cards[i],
        x = quiz[i - quizStart],
        picked = p.pick != null;
    const say = card ? (p.flip ? card.a : card.q) : x ? (picked ? x.why : [x.q, ...x.options].join('. ')) : trying ? pack.tryIt : puzzle ? puzzleSpeech(puzzle) : '';
    let body, footer;
    if (card) {
        body = `<div class="label">Card ${i + 1} of ${cards.length}</div>
      <button class="flash ${p.flip ? 'inv' : ''}" onclick="lessonSet({flip:${!p.flip}})"><span class="small">${p.flip ? 'Answer' : 'Question'}</span><span class="ftext">${esc(p.flip ? card.a : card.q)}</span><span class="small">Tap to flip</span></button>
      ${!i && pack.codes ? `<p class="tiny">DepEd skills: ${pack.codes.join(', ')}</p>` : ''}`;
        footer = p.flip
            ? `<button class="btn" onclick="lessonNext()">${i + 1 < cards.length ? 'Next card' : pack.puzzle ? 'Play the puzzle' : 'Start the quiz'}</button>`
            : `<button class="btn" onclick="lessonSet({flip:true})">Show answer</button>`;
    } else if (puzzle) {
        body = puzzleBody(puzzle, p);
        footer = puzzleSolved(puzzle, p.got || [])
            ? `<button class="btn" onclick="lessonNext()">Start the quiz</button>`
            : `<button class="textbtn" onclick="lessonNext()">Skip puzzle</button>`;
    } else if (x) {
        const opt = (o, k) => {
            const right = picked && k === x.answer,
                wrong = picked && k === p.pick && !right;
            return `<button class="quizopt ${right ? 'right' : ''}" ${picked ? 'disabled' : ''} onclick="lessonPick(${k})"><span class="grow">${esc(o)}</span>${right ? ic('ok') : wrong ? ic('close') : ''}</button>`;
        };
        body = `<div class="label">Question ${i - quizStart + 1} of ${quiz.length}</div>
      <h2 style="margin:8px 0 18px">${esc(x.q)}</h2>${x.options.map(opt).join('')}
      ${picked ? `<p role="status"><b>${p.pick === x.answer ? 'Correct.' : 'Not quite.'}</b> ${esc(x.why)}</p>` : ''}`;
        footer = picked
            ? `<button class="btn" onclick="lessonNext()">${i + 1 < quizEnd ? 'Next question' : pack.tryIt ? 'Next' : 'See my score'}</button>`
            : '';
    } else if (trying) {
        body = `<div class="label">Try it</div><h2 style="margin:8px 0 18px">${esc(pack.tryIt)}</h2>`;
        footer = `<button class="btn" onclick="lessonNext()">I tried it</button><button class="textbtn" onclick="lessonNext()">Skip for now</button>`;
    } else {
        body = `<div class="empty">${mascot(96, 'celebrate')}<h1>${score} of ${quiz.length} correct</h1><span>Nice work finishing this one.</span></div>${packProgress(pack.codes ? pack.subject : '')}`;
        footer = `<button class="btn" onclick="back()">Done</button><button class="textbtn" onclick="go('lesson',{id:'${p.id}'},false)">Play again</button>`;
    }
    return `<div class="screen"><div class="scroll">
    <div class="topbar">${backTitle(pack.title)}${say ? `<button class="iconbtn" onclick="toggleSpeak(${esc(JSON.stringify(say))})" aria-label="Read aloud">${ic('speaker')}</button>` : ''}</div>
    <div class="lessonbar"><span style="width:${(i / total) * 100}%"></span></div>
    ${body}</div>${footer ? `<div class="footer">${footer}</div>` : ''}</div>`;
};
function lessonSet(change) {
    const top = $('.scroll').scrollTop;
    go('lesson', { ...state.params, ...change }, false);
    if (!('i' in change)) $('.scroll').scrollTop = top; // same step, so stay put
}
function lessonPick(k) {
    const { id, i, score = 0 } = state.params;
    const pack = getPack(id);
    const right = pack.quiz[i - lessonSteps(pack).quizStart].answer;
    lessonSet({ pick: k, score: score + (k === right ? 1 : 0) });
}
function lessonNext() {
    const { id, i = 0, score = 0 } = state.params;
    const pack = getPack(id);
    if (i + 1 === lessonSteps(pack).quizEnd) {
        db.packs[id] = { ...db.packs[id], best: Math.max(pack.best || 0, score) };
        save();
    }
    lessonSet({ i: i + 1, flip: false, pick: null, got: [], sel: null, oops: false });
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
    <div class="label">Progress</div>
    <button class="li tap" onclick="go('achievements')">${ic('spark')}<span class="grow">Achievements</span><span class="small muted">${BADGES.filter(b => b.n <= winCount()).length} of ${BADGES.length} badges</span>${ic('chev', 'i chev')}</button>
    <div class="label">Color mode</div>
    <div class="set colormode">${tangee()}<div class="swatches" role="group" aria-label="App color">${Object.entries(MASCOT_COLORS)
        .map(
            ([name, c]) =>
                `<button class="swatch" style="--c:${c}" onclick="setMascotColor('${c}')" aria-label="${name}" aria-pressed="${s.mascotColor === c}"></button>`,
        )
        .join('')}</div></div>
    <div class="label">Recording</div>
    <div class="set"><span class="row">${ic('mic')}Mode</span><div class="seg"><button class="${s.demoMode ? '' : 'on'}" onclick="setMode(false)">Live · my voice</button><button class="${s.demoMode ? 'on' : ''}" onclick="setMode(true)">Demo</button></div></div>
    <div class="set small muted" id="micStatus">${s.demoMode ? 'Stop uses the sample Taglish recording. Works with no internet and no mic.' : 'Records your real voice.'}</div>
    <div class="label">Reminders</div>
    <div class="set"><span class="row">${ic('bell')}Reminder style</span>${seg('reminderStyle', ['Gentle', 'Standard', 'Firm'])}</div>
    <div class="set"><span class="row">${ic('moon')}Quiet hours</span><input class="field inl" value="${esc(s.quiet)}" onchange="setS('quiet',this.value,true)"></div>
    <div class="label">Notes</div>
    <div class="set"><span class="row">${ic('chat')}I talk in</span>${seg('language', ['English', 'Filipino', 'Taglish'])}</div>
    <div class="label">Learning</div>
    <div class="set"><span class="row">${ic('spark')}<span><div>Learning packages</div><div class="tiny">Flashcards and short quizzes</div></span></span><button class="toggle ${s.learning ? 'on' : ''}" role="switch" aria-checked="${!!s.learning}" aria-label="Learning packages" onclick="toggleLearning()"></button></div>
    ${s.learning ? `<button class="li tap" onclick="go('learn')">${ic('note')}<span class="grow">Open learning packages</span>${ic('chev', 'i chev')}</button>` : ''}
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
    <div class="set"><span class="row">${ic('clock')}<span><div>Simulate 2 months of use</div><div class="tiny">Fake notes and progress. Your own come back when you turn this off.</div></span></span><button class="toggle ${simOn() ? 'on' : ''}" role="switch" aria-checked="${simOn()}" aria-label="Simulate 2 months of use" onclick="toggleSim()"></button></div>
    <button class="li tap" onclick="useSample(true)">${ic('spark')}<span class="grow">Load sample recording now</span></button>
    <button class="li tap" onclick="pasteTranscript()">${ic('edit')}<span class="grow">Type a transcript instead</span></button>
    <button class="li tap" onclick="showBanner()">${ic('bell')}<span class="grow">Show a nudge banner</span></button>
    <button class="li tap" onclick="resetApp(false)">${ic('close')}<span class="grow">Start fresh (clear everything)</span></button>
    <button class="li tap" onclick="resetApp(true)">${ic('note')}<span class="grow">Load demo examples</span></button>
    <p class="tiny" style="text-align:center;margin-top:24px">Untangle · NeuroBuild AI Challenge 2026 demo</p>
  </div></div>`;
};
// Two months of made-up notes. Every day is counted from today, so it never looks old.
//   days ago | subject | title | bullet; bullet; ...     starts a note
//   due <day> <title>                                    deadline (past ones are done)
//   event <day> <HH:MM> <place>, <title>
//   todo <day finished, or "open"> <title>               with no note above it, it's a typed-in to-do
const SIM_NOTES = `
todo 0 Pack my bag for tomorrow
todo -2 Pay org membership fee
todo -3 Charge my power bank
todo -8 Buy index cards
todo -11 Message my groupmates
todo -18 Print my registration form
todo open Return library book
todo open Ask Bea for her slides
1|OPM 101|Inventory management basics|EOQ is the order size that keeps total cost lowest.; Safety stock covers surprise demand or late deliveries.; Too much stock ties up cash.
due 3 EOQ quiz
todo open Email Sir about the missed seatwork
3|ENV 101|Climate action plan for campus|Each group picks one building to study.; Our group got the library.; Suggest two low-cost ways to save energy.
due 9 Climate action poster
event 4 13:00 Room 301, Poster group meeting
todo open Take photos of the library lights
5|STAT 101|Hypothesis testing|Start with a null hypothesis: no effect or no difference.; A small p-value means the data would be surprising if the null were true.; Always state the conclusion in plain words.
due 6 Hypothesis testing worksheet
7|BA 103|Break-even analysis|Break-even is where total sales equal total costs.; Divide fixed costs by price minus variable cost per unit.; Show the solution, not just the answer.
due 2 Break-even problem set
todo -5 Borrow a scientific calculator
9|ENT 102|Pricing our product|Check what students already pay for something similar.; Price must cover costs and still feel fair.; Try two prices and compare interest.
event 8 10:00 AVR 2, Pitch practice
12|OPM 101|Quality control|Find problems early, when they're cheap to fix.; Check sheets show which defects happen most.
due -6 Quality control case
15|ENV 101|Sorting waste on campus|Sort into biodegradable, recyclable and residual.; Most canteen waste can be composted.
17|STAT 101|Sampling methods|Random sampling gives everyone an equal chance.; Asking only friends makes the results biased.
due -10 Sampling plan
20|BA 103|Cash flow statement|A business can be profitable and still run out of cash.; Three parts: operating, investing and financing.
due -13 Cash flow exercise
22|ENT 102|Value proposition|Say who it's for, what it solves and why it's better.; Keep it to one sentence.
todo -20 Send Bea my draft sentence
27|OPM 101|Midterm review|Covers forecasting, process charts and capacity.; One page of handwritten notes is allowed.
due -25 OPM midterm
29|STAT 101|Normal distribution|The curve is centered on the mean.; About 68% of values are within one standard deviation.
due -26 STAT midterm
31|ENV 101|Midterm coverage|Ecosystems, water quality and energy.; Half of the exam is essay questions.
due -28 ENV midterm
34|Unsorted|Org meeting about the acquaintance party|Our committee handles registration.; Doors open at 5 PM.
todo -32 Make the registration form
36|BA 103|Adjusting entries|Record income when earned, not when paid.; Do these before making the statements.
38|OPM 101|Process flow charts|Draw each step in order, then look for waiting time.; The slowest step limits the whole process.
due -33 Canteen flow chart
41|STAT 101|Standard deviation|It shows how spread out the data is.; A small number means values are close to the mean.
43|ENT 102|Customer interviews|Ask what people did before, not what they might do.; Each member interviews five students.
due -37 Interview summary
45|ENV 101|Water quality|Fish need enough dissolved oxygen to survive.; Wash the sample bottle before using it.
todo -44 Bring a clean bottle for the lab
48|BA 103|Journal entries|Every entry needs equal debits and credits.; Write a short explanation under each one.
due -42 Journal entry exercises
50|OPM 101|Forecasting demand|A moving average smooths out random ups and downs.; Compare the forecast with what really happened.
due -46 Forecasting quiz
53|STAT 101|Mean, median and mode|Use the median when there are extreme values.; The mode is the most common value.
due -48 STAT problem set 1
55|ENT 102|Finding a problem worth solving|Start with a problem, not a product.; Look for things students complain about every week.
due -50 Problem statement
58|ENV 101|Ecosystems and food chains|Energy moves from plants to the animals that eat them.; Only about 10% passes to the next level.
60|BA 103|Intro to financial statements|The balance sheet shows what a business owns and owes.; Assets equal liabilities plus equity.
todo -58 Print the chart of accounts
62|OPM 101|What operations managers do|They turn inputs into products and services.; The main goals are cost, quality and speed.
due -56 Reflection on a local business`;
function simData() {
    const out = { ...emptyDB(), settings: { ...db.settings }, simAt: new Date().toISOString() };
    // No classes on Sundays. Past days get an afternoon time.
    const day = n => {
        const d = addDays(today(), +n);
        return d.getDay() || !+n ? d : addDays(d, n < 0 ? -1 : 1);
    };
    const at = n => {
        const d = day(n);
        d.setHours(15);
        return (+n ? d : new Date()).toISOString();
    };
    let n = null;
    for (const line of SIM_NOTES.trim().split('\n')) {
        const [, kind, when, rest] = line.match(/^(due|event|todo) (\S+) (.+)$/) || [];
        if (kind === 'todo') {
            const done = when !== 'open';
            const x = { id: uid(), title: rest, quote: '', added: true, done };
            x.createdAt = n ? n.createdAt : at(done ? when - 1 : -1);
            x.doneAt = done ? at(when) : '';
            if (done) out.wins[x.id] = x.doneAt;
            (n ? n.todos : out.todos).push(x);
        } else if (kind === 'due') {
            const due = day(when),
                done = when < 0,
                start = addDays(due, -2);
            const x = { id: uid(), title: rest, due: iso(due), time: '', quote: '', done };
            x.startBy = iso(!done && start < today() ? today() : start);
            if (done) out.wins[x.id] = at(when - 1);
            n.deadlines.push(x);
        } else if (kind === 'event') {
            const [, time, location, title] = rest.match(/^(\S+) (.+?), (.+)$/);
            n.events.push({ id: uid(), title, date: iso(day(when)), time, location, added: true });
        } else {
            const [ago, subject, title, text] = line.split('|');
            const bullets = text.split('; ');
            n = { id: uid(), createdAt: at(-ago), subject, aiSubject: subject, title, bullets };
            n.transcript = `Okay so kanina, ano, ${bullets.join(' Tapos, ')} Yun lang.`;
            Object.assign(n, { deadlines: [], events: [], todos: [] });
            out.notes.push(n);
            if (subject !== 'Unsorted' && !out.subjects.includes(subject)) out.subjects.push(subject);
        }
    }
    return out;
}
function toggleSim() {
    if (simOn()) {
        const added = [...db.notes, ...db.todos].filter(x => x.createdAt > (db.simAt || '')).length;
        if (
            added &&
            !confirm('Turn off simulated data? Notes and to-dos you added while it was on will be deleted.')
        )
            return;
        localStorage.removeItem(SIM_KEY);
    } else {
        try {
            localStorage.setItem(SIM_KEY, JSON.stringify(simData()));
        } catch (e) {
            return toast("Couldn't save the simulated data on this browser");
        }
    }
    location.reload(); // start again with the other set of data
}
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
        'learning',
        'packSubject',
        'mascotColor',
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
    const v = $('#recMascot video');
    if (rec.paused) v?.pause();
    else v?.play().catch(() => {});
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
        g.fillStyle = S().mascotColor;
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
