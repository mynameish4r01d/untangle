/* ============================================================
   Untangle — hackathon demo build
   Voice → notes (OpenAI transcription + Claude), auto-filing,
   deadline/event extraction, calendar, ask-your-notes, start nudges.
   All data stays in this browser (localStorage).
   ============================================================ */

const $ = s => document.querySelector(s);
const app = $('#app');
const ic = (id, cls='i') => `<svg class="${cls}"><use href="#${id}"/></svg>`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2,'0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseISO = s => { if(!s) return null; const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const today = () => { const d = new Date(); d.setHours(0,0,0,0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate()+n); return x; };
const daysFrom = s => Math.round((parseISO(s) - today()) / 864e5);
const fmtDay = s => parseISO(s)?.toLocaleDateString('en-US', {weekday:'short', month:'short', day:'numeric'}) ?? '';
const fmtLong = s => parseISO(s)?.toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric'}) ?? '';
const fmtTime = t => { if(!t) return ''; const [h,m] = t.split(':').map(Number); const ap = h>=12?'PM':'AM'; return `${((h+11)%12)+1}:${pad(m||0)} ${ap}`; };
const relDay = s => { const n = daysFrom(s); if(n===0) return 'Today'; if(n===1) return 'Tomorrow'; if(n===-1) return 'Yesterday'; if(n>1 && n<7) return parseISO(s).toLocaleDateString('en-US',{weekday:'long'}); return fmtDay(s); };

/* ---------- storage ---------- */
const KEY = 'untangle.v1';
// Your Cloudflare Worker address (public, safe to commit). The API keys live there as secrets.
const API_URL = 'https://untangle-api.harold-untangle.workers.dev';
const AI = () => !API_URL.includes('YOUR-SUBDOMAIN');
const defaultSettings = {
  name: 'Harold',
  claudeModel: 'claude-sonnet-5-5', sttModel: 'gpt-transcribe',
  demoMode: false, reminderStyle: 'Gentle', quiet: '10 PM – 7 AM',
  language: 'Taglish', localOnly: true, vocab: ''
};
function seed() {
  const t = today();
  const n1 = {
    id: uid(), createdAt: addDays(t,-3).toISOString(), subject: 'ENT 102',
    title: 'Business model canvas basics',
    bullets: ['A business model canvas has 9 blocks; start with customer segments and value proposition.','Our group picked a solar-powered phone charging kiosk for the case.','Ma\'am wants real local numbers, not guesses — cite sources.'],
    transcript: 'Sa ENT kanina, ano, we did the business model canvas. Nine blocks siya, start daw sa customer segments tsaka value proposition. Yung group namin, solar charging kiosk yung idea. Si Ma\'am, gusto niya real numbers, hindi hula, so dapat may sources. Draft due next Wednesday.',
    deadlines: [{ id: uid(), title: 'Business model canvas draft', due: iso(addDays(t, ((3 - t.getDay() + 7) % 7) + 7)), time: '', startBy: iso(addDays(t, ((3 - t.getDay() + 7) % 7) + 4)), quote: 'Draft due next Wednesday.', done:false }],
    events: []
  };
  const n2 = {
    id: uid(), createdAt: addDays(t,-1).toISOString(), subject: 'ENV 101',
    title: 'Carbon footprint of campus energy',
    bullets: ['Electricity is the biggest share of the campus carbon footprint.','Solar panels on the library roof could cut daytime grid use.','Bring an electric bill sample next meeting.'],
    transcript: 'ENV notes. Yung biggest part ng carbon footprint ng campus is electricity. Parang yung solar panels sa library roof could cut the daytime grid use. Next meeting, magdala ng sample electric bill.',
    deadlines: [], events: []
  };
  const evDate = new Date(2026, 11, 3);
  const evIso = iso(evDate) >= iso(t) ? iso(evDate) : iso(addDays(t, 3));
  const n0 = {
    id: uid(), createdAt: addDays(t,-5).toISOString(), subject: 'Unsorted',
    title: 'NeuroBuild hackathon reminders',
    bullets: ['Hackathon at Mapúa Makati, 8 AM to 5 PM.','Bring laptop and charger.','Submission is at 3:45 PM, pitch at 4 PM.'],
    transcript: 'Reminder lang, NeuroBuild sa Mapúa Makati, 8 to 5. Dalhin yung laptop tsaka charger. Submission 3:45, then pitch at 4.',
    deadlines: [],
    events: [{ id: uid(), title: 'NeuroBuild AI Challenge', date: evIso, time: '08:00', location: 'Mapúa Makati', added: true }]
  };
  return {
    v: 3, settings: {...defaultSettings},
    subjects: ['OPM 101','ENT 102','ENV 101','BA 103'],
    notes: [n2, n1, n0]
  };
}
function emptyDB() { return { v: 3, settings: {...defaultSettings}, subjects: [], notes: [] }; }
let db;
try { db = JSON.parse(localStorage.getItem(KEY)); } catch(e) {}
if (!db || !db.notes) db = emptyDB();
if (db.v !== 2 && db.v !== 3) { const k = db.settings || {}; db = emptyDB(); ['vocab','name'].forEach(x => { if (k[x]) db.settings[x] = k[x]; }); } // one-time clean start for older versions
if (db.v === 2) db.settings.demoMode = false;
db.v = 3;
delete db.settings.openaiKey; delete db.settings.claudeKey; // keys now live on the server, never in the browser
db.settings = {...defaultSettings, ...db.settings};
if (db.settings.sttModel === 'gpt-4o-transcribe') db.settings.sttModel = 'gpt-transcribe';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch(e) {} };
save();
const S = () => db.settings;

/* ---------- helpers on data ---------- */
const noteById = id => db.notes.find(n => n.id === id);
function allDeadlines() {
  return db.notes.flatMap(n => (n.deadlines||[]).map(d => ({...d, kind:'deadline', noteId:n.id, subject:n.subject, date:d.due})));
}
function allEvents() {
  return db.notes.flatMap(n => (n.events||[]).filter(e => e.added).map(e => ({...e, kind:'event', noteId:n.id, subject:n.subject})));
}
function agenda() {
  return [...allDeadlines(), ...allEvents()].filter(x => x.date).sort((a,b) => (a.date+(a.time||'99')).localeCompare(b.date+(b.time||'99')));
}
function findItem(noteId, itemId) {
  const n = noteById(noteId); if (!n) return {};
  return { note: n, d: (n.deadlines||[]).find(x => x.id === itemId), e: (n.events||[]).find(x => x.id === itemId) };
}

/* ---------- toast / speech ---------- */
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
function speak(text) {
  if (!('speechSynthesis' in window)) return toast('Read-aloud is not supported on this browser');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.rate = 0.98; u.lang = 'en-US';
  speechSynthesis.speak(u); toast('Reading aloud… tap again to stop');
}
function toggleSpeak(text) { if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; } speak(text); }

/* ---------- router ---------- */
let state = { screen: 'home', params: {} };
const history_ = [];
function go(screen, params = {}, push = true) {
  if (push) history_.push(state);
  state = { screen, params };
  render();
}
function back() { const prev = history_.pop(); if (prev) { state = prev; render(); } else go('home', {}, false); }
function tabGo(screen) { history_.length = 0; go(screen, {}, false); }

function tabbar(active) {
  const t = (id, icon, label) => `<button class="tab ${active===id?'on':''}" onclick="tabGo('${id}')">${ic(icon)}<span>${label}</span></button>`;
  return `<nav class="tabbar">${t('home','mic','Talk')}${t('subjects','folder','Subjects')}${t('calendar','cal','Calendar')}${t('ask','spark','Ask')}</nav>`;
}
const profileBtn = () => `<button class="avatar tap" onclick="go('profile')" aria-label="Profile">${esc((S().name||'U')[0])}</button>`;
const backBtn = (fn='back()') => `<button class="iconbtn" onclick="${fn}" aria-label="Back">${ic('back')}</button>`;

function render() {
  stopWaveIfLeaving();
  const fn = screens[state.screen] || screens.home;
  app.innerHTML = fn(state.params);
  const sc = app.querySelector('.scroll'); if (sc) sc.scrollTop = 0;
  afterRender[state.screen]?.(state.params);
}
const afterRender = {};

/* ============================================================
   SCREENS
   ============================================================ */
const screens = {};

/* B1 Home / Talk */
screens.home = () => {
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const up = agenda().filter(x => daysFrom(x.date) >= 0 && !x.done).slice(0, 2);
  const recent = [...db.notes].sort((a,b) => b.createdAt.localeCompare(a.createdAt))[0];
  return `<div class="screen">
  <div class="scroll">
    <div class="topbar"><span class="tiny">${new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}</span>${profileBtn()}</div>
    <h1 class="display">${greet},<br>${esc(S().name)}.</h1>
    <p class="muted" style="margin:8px 0 0">Your brain is full. Untangle it.</p>
    ${up.length ? `<div class="label">Coming up</div>${up.map(itemCard).join('')}` : ''}
    ${S().demoMode ? `<div class="card row between" style="margin-top:20px;background:var(--soft);border-color:#FFD4B8"><span class="small"><b>Demo mode is on</b><br>Recording uses the sample, not your mic.</span><button class="btn sm" onclick="setMode(false)">Go live</button></div>` : ''}
    <button class="recbig" onclick="startRecording()" aria-label="Start recording">${ic('mic')}</button>
    <p style="text-align:center;margin:0;font-weight:600">Tap and just talk</p>
    <p class="small muted" style="text-align:center;margin:2px 0 0">English, Filipino, or both. Ramble — I'll sort it out.</p>
    ${recent ? `<div class="label">Recent note</div>${noteCard(recent)}` : `<div class="card" style="margin-top:26px"><b>Try it after your next class</b><div class="small muted" style="margin-top:4px">Say what you learned, what's due and any meetings. I'll make the notes, folders and reminders for you.</div></div>`}
  </div>
  ${tabbar('home')}
  </div>`;
};

function itemCard(x) {
  const isEv = x.kind === 'event';
  const dd = parseISO(x.date);
  return `<button class="card tap deadline" style="width:100%;text-align:left" onclick="${isEv ? `go('note',{id:'${x.noteId}'})` : `go('nudge',{noteId:'${x.noteId}',id:'${x.id}'})`}">
    <div class="datebox" style="${isEv?'background:#E8EEFB;color:#2C56AE':''}"><span>${dd.toLocaleDateString('en-US',{month:'short'})}</span><b>${dd.getDate()}</b></div>
    <div style="flex:1;min-width:0">
      <div class="row between"><span class="tag ${isEv?'ev':''} ${x.done?'done':''}">${x.done ? 'Done' : isEv ? 'Event' : 'Due ' + relDay(x.date)}</span><span class="tiny">${esc(x.subject)}</span></div>
      <div style="font-weight:600;margin-top:6px">${esc(x.title)}</div>
      <div class="small muted">${isEv ? [fmtTime(x.time), x.location].filter(Boolean).map(esc).join(' · ') : x.startBy && !x.done ? 'Start by ' + esc(relDay(x.startBy)) : esc(fmtDay(x.date))}</div>
    </div></button>`;
}
function noteCard(n) {
  return `<button class="card tap notecard" onclick="go('note',{id:'${n.id}'})">
    <div class="row between" style="margin-bottom:6px"><span class="chip grey" style="height:24px;font-size:12px">${ic('folder')}${esc(n.subject)}</span><span class="tiny">${esc(relDay(iso(new Date(n.createdAt))))}</span></div>
    <h3>${esc(n.title)}</h3>
    <div class="small muted" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc((n.bullets||[]).join(' · '))}</div>
  </button>`;
}

/* B2 Recording */
screens.recording = () => `<div class="screen recscreen">
  <div class="scroll" style="display:flex;flex-direction:column">
    <div class="topbar"><button class="iconbtn" onclick="cancelRecording()" aria-label="Cancel">${ic('close')}</button><span class="small muted" id="recmode"></span><span style="width:44px"></span></div>
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center">
      <p class="muted" style="text-align:center;margin:0">Listening…</p>
      <div class="timer" id="timer">0:00</div>
      <canvas id="wave" width="760" height="280"></canvas>
      <div class="live" id="live">Talk about your class, what's due, anything on your mind.</div>
    </div>
    <button class="stopbtn" onclick="stopRecording()" aria-label="Stop">${'<i></i>'}</button>
    <p class="small muted" style="text-align:center;margin:12px 0 10px">Tap to stop and untangle</p>
  </div></div>`;

/* Processing */
screens.processing = p => {
  const st = p.step || 0;
  const row = (i, text) => `<div class="step ${st===i?'on':st>i?'done':''}">${st>i?`<span class="check">${ic('ok')}</span>`:st===i?'<span class="spin"></span>':'<span class="pend"></span>'}<span>${text}</span></div>`;
  return `<div class="screen"><div class="scroll" style="display:flex;flex-direction:column;justify-content:center">
    <h1>Untangling…</h1>
    <p class="muted" style="margin-top:6px">${p.seconds ? `${p.seconds} seconds of thoughts` : 'Working on it'}</p>
    <div class="steps">${row(0,'Turning your voice into text')}${row(1,'Removing fillers and fixing corrections')}${row(2,'Filing it and finding deadlines')}</div>
    ${p.error ? `<div class="err">${esc(p.error)}</div>
      <div style="display:grid;gap:10px;margin-top:14px">
        ${p.transcript ? `<button class="btn" onclick="retryOrganize()">Try again</button>` : ''}
        <button class="btn ghost" onclick="useSample()">Use the sample recording instead</button>
        <button class="btn ghost" onclick="tabGo('home')">Back to home</button></div>` : ''}
  </div></div>`;
};

/* B3 Notes result */
screens.note = p => {
  const n = noteById(p.id); if (!n) return screens.home();
  const editing = p.edit;
  const ds = (n.deadlines||[]), es = (n.events||[]);
  return `<div class="screen"><div class="scroll">
    <div class="topbar">${backBtn()}<button class="chip tap" onclick="openFolderSheet('${n.id}')">${ic('folder')}Filed in ${esc(n.subject)} · <u>Change</u></button></div>
    ${editing ? `<input class="field" id="edTitle" value="${esc(n.title)}" style="font-family:var(--serif);font-size:22px;height:56px">
      <div class="tiny" style="margin:12px 0 6px">One point per line</div>
      <textarea class="edit" id="edBullets">${esc((n.bullets||[]).join('\n'))}</textarea>
      <div class="row" style="margin-top:12px"><button class="btn" onclick="saveEdit('${n.id}')">Save</button><button class="btn ghost" onclick="go('note',{id:'${n.id}'},false)">Cancel</button></div>`
    : `<p class="tiny" style="margin:0 0 6px">${esc(new Date(n.createdAt).toLocaleString('en-US',{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}${p.fresh ? ' · just now' : ''}</p>
      <h1>${esc(n.title)}</h1>
      <ul class="notes">${(n.bullets||[]).map(b => `<li>${esc(b)}</li>`).join('')}</ul>`}
    ${ds.map(d => `<div class="card found" style="margin-top:16px">
        <div class="k">${ic('bell')}Deadline found</div>
        <h3>${esc(d.title)}</h3>
        <div class="small muted">Due ${esc(fmtLong(d.due))}${d.time ? ' · ' + fmtTime(d.time) : ''}</div>
        ${d.quote ? `<div class="quote">“${esc(d.quote)}”</div>` : ''}
        <div class="row between" style="margin-top:12px">
          <span class="small" style="color:var(--green);font-weight:500">${d.done ? 'Marked done' : `Reminder set · I'll nudge you to start ${esc(whenPhrase(d.startBy || d.due))}`}</span>
          <button class="small muted" style="text-decoration:underline" onclick="go('nudge',{noteId:'${n.id}',id:'${d.id}'})">Preview</button>
        </div></div>`).join('')}
    ${es.map(e => `<div class="card found" style="margin-top:12px;${e.added?'':'border-color:#C9D7F5;background:#F7F9FE'}">
        <div class="k" style="color:#2C56AE">${ic('cal')}Event found</div>
        <h3>${esc(e.title)}</h3>
        <div class="small muted">${[fmtLong(e.date), fmtTime(e.time), e.location].filter(Boolean).map(esc).join(' · ')}</div>
        ${e.added ? `<div class="row between" style="margin-top:12px"><span class="small" style="color:var(--green);font-weight:500">${ic('ok')} Added to your calendar</span><button class="small muted" style="text-decoration:underline" onclick="go('calendar',{focus:'${e.date}',sel:'${e.date}'})">View</button></div>`
        : e.dismissed ? `<div class="row between" style="margin-top:12px"><span class="small muted">Not added</span><button class="small" style="text-decoration:underline" onclick="addEvent('${n.id}','${e.id}')">Add anyway</button></div>`
        : `<div class="row" style="margin-top:12px"><button class="btn sm" onclick="addEvent('${n.id}','${e.id}')">Add to calendar</button><button class="btn sm ghost" onclick="dismissEvent('${n.id}','${e.id}')">Not now</button></div>`}
      </div>`).join('')}
    ${editing ? '' : `<div class="actions3">
      <button class="act tap" onclick="go('note',{id:'${n.id}',edit:1},false)">${ic('edit')}Edit</button>
      <button class="act tap" onclick="toggleSpeak(noteSpeech('${n.id}'))">${ic('speaker')}Listen</button>
      <button class="act tap" style="border-color:#FFD4B8;background:#FFF8F3;color:#B84600" onclick="go('askNote',{id:'${n.id}'})">${ic('spark')}Ask AI</button>
    </div>
    <details class="tx"><summary>Show what I actually said ›</summary><p>${esc(n.transcript || '—')}</p></details>
    <div style="margin-top:20px"><button class="btn" onclick="tabGo('subjects')">Looks good</button></div>`}
  </div></div>`;
};
function lc1(t) { return /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t; }
function whenPhrase(s) { const n = daysFrom(s); if (n <= 0) return 'today'; if (n === 1) return 'tomorrow'; return 'on ' + relDay(s); }
function noteSpeech(id) { const n = noteById(id); return `${n.title}. ${(n.bullets||[]).join('. ')}`; }
function saveEdit(id) {
  const n = noteById(id);
  n.title = $('#edTitle').value.trim() || n.title;
  n.bullets = $('#edBullets').value.split('\n').map(s => s.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
  save(); go('note', {id}, false); toast('Saved');
}
function addEvent(nid, eid) { const {e} = findItem(nid, eid); e.added = true; e.dismissed = false; save(); toast('Added to your calendar'); go('note', {...state.params, id:nid}, false); }
function dismissEvent(nid, eid) { const {e} = findItem(nid, eid); e.dismissed = true; save(); go('note', {...state.params, id:nid}, false); }

/* B3a File in folder (sheet) */
function openFolderSheet(noteId) {
  const n = noteById(noteId);
  let sel = n.subject;
  const draw = () => {
    const list = [...db.subjects, 'Unsorted'];
    ov.innerHTML = `<div class="sheet" onclick="event.stopPropagation()"><div class="grab"></div>
      <h2>File in folder</h2>
      <p class="small muted" style="margin:4px 0 8px">${n.aiSubject && n.aiSubject !== 'Unsorted' ? `Sounds like <b style="color:var(--ink)">${esc(n.aiSubject)}</b> — change it if I'm wrong.` : 'Pick where this note should live.'}</p>
      ${list.map(s => `<button class="opt" style="width:100%" data-s="${esc(s)}"><span class="row">${ic('folder')}<span>${esc(s)}</span>${s===n.aiSubject?'<span class="tag">Suggested</span>':''}</span><span class="radio ${s===sel?'on':''}"></span></button>`).join('')}
      <div class="row" style="margin:14px 0"><input class="field" id="newF" placeholder="New folder, e.g. MATH 101"><button class="btn sm ghost" id="addF" style="height:48px">${ic('plus')}</button></div>
      <button class="btn" id="saveF">Save</button></div>`;
    ov.querySelectorAll('.opt').forEach(b => b.onclick = () => { sel = b.dataset.s; draw(); });
    ov.querySelector('#addF').onclick = () => { const v = ov.querySelector('#newF').value.trim(); if (v && !db.subjects.includes(v)) { db.subjects.push(v); save(); } if (v) sel = v; draw(); };
    ov.querySelector('#saveF').onclick = () => { n.subject = sel; save(); ov.remove(); toast(`Filed in ${sel}`); render(); };
  };
  const ov = document.createElement('div'); ov.className = 'overlay'; ov.onclick = () => ov.remove();
  app.appendChild(ov); draw();
}

/* B4 Subjects */
screens.subjects = () => {
  const list = [...db.subjects]; if (db.notes.some(n => !db.subjects.includes(n.subject))) list.push('Unsorted');
  return `<div class="screen"><div class="scroll">
    <div class="topbar"><h1>Subjects</h1>${profileBtn()}</div>
    <p class="muted" style="margin:0 0 16px">I file every recording for you. Move anything with one tap.</p>
    ${list.length ? '' : `<div class="card" style="margin-bottom:12px;text-align:center;color:var(--ink2)">No folders yet. Record your first class and I'll make one for you — or add your own below.</div>`}
    <div class="grid2">
      ${list.map(s => { const ns = db.notes.filter(n => s==='Unsorted' ? !db.subjects.includes(n.subject) : n.subject===s);
        const nd = allDeadlines().filter(d => (s==='Unsorted' ? !db.subjects.includes(d.subject) : d.subject===s) && !d.done && daysFrom(d.date)>=0).sort((a,b)=>a.date.localeCompare(b.date))[0];
        return `<button class="folder tap" onclick="go('subject',{s:'${esc(s)}'})"><span class="ic">${ic('folder')}</span><span><b>${esc(s)}</b><div class="tiny">${ns.length} note${ns.length===1?'':'s'}${nd ? ` · <span style="color:#B84600">due ${esc(relDay(nd.date))}</span>` : ''}</div></span></button>`; }).join('')}
      <button class="folder new tap" onclick="newFolder()">${ic('plus')}<span class="small">New folder</span></button>
    </div>
  </div>${tabbar('subjects')}</div>`;
};
function newFolder() { const v = prompt('Folder name (e.g. MATH 101)'); if (v && v.trim() && !db.subjects.includes(v.trim())) { db.subjects.push(v.trim()); save(); render(); toast('Folder created'); } }

/* B5 Subject detail */
screens.subject = p => {
  const s = p.s; const match = n => s==='Unsorted' ? !db.subjects.includes(n.subject) : n.subject===s;
  const ns = db.notes.filter(match).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  const ds = agenda().filter(x => match({subject:x.subject}) && daysFrom(x.date) >= 0);
  return `<div class="screen"><div class="scroll">
    <div class="topbar">${backBtn()}<span></span></div>
    <h1>${esc(s)}</h1><p class="muted" style="margin:4px 0 0">${ns.length} note${ns.length===1?'':'s'}</p>
    ${ds.length ? `<div class="label">Pinned · coming up</div>${ds.map(itemCard).join('')}` : ''}
    <div class="label">Notes</div>
    ${ns.length ? ns.map(noteCard).join('') : `<div class="empty">No notes here yet.<br>Record one and I'll file it.</div>`}
    ${s!=='Unsorted' && !ns.length ? `<button class="btn ghost" style="margin-top:8px" onclick="if(confirm('Delete folder ${esc(s)}?')){db.subjects=db.subjects.filter(x=>x!=='${esc(s)}');save();back();}">Delete folder</button>` : ''}
  </div></div>`;
};

/* B9 Calendar */
screens.calendar = p => {
  const items = agenda();
  const focus = p.focus ? parseISO(p.focus) : today();
  const wkStart = addDays(focus, -focus.getDay());
  const selIso = p.sel || null;
  const days = [...Array(7)].map((_, i) => addDays(wkStart, i));
  const t = iso(today());
  const upcoming = items.filter(x => x.date >= t);
  const shown = selIso ? items.filter(x => x.date === selIso) : upcoming;
  const endWk = iso(addDays(today(), 6 - today().getDay()));
  const groups = {};
  shown.forEach(x => { const g = selIso ? fmtLong(selIso) : x.date <= endWk ? 'This week' : 'Later'; (groups[g] = groups[g] || []).push(x); });
  return `<div class="screen"><div class="scroll">
    <div class="topbar"><h1>Calendar</h1>${profileBtn()}</div>
    <div class="row between"><h2 style="font-size:20px">${wkStart.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h2>
      <div class="row" style="gap:0"><button class="iconbtn" onclick="go('calendar',{focus:'${iso(addDays(wkStart,-7))}'},false)">${ic('back')}</button><button class="iconbtn" onclick="go('calendar',{focus:'${iso(addDays(wkStart,7))}'},false)">${ic('chev')}</button></div></div>
    <div class="week">${days.map(d => { const di = iso(d); const its = items.filter(x => x.date===di);
      return `<button class="day ${di===t?'today':''} ${di===selIso?'sel':''}" onclick="go('calendar',{focus:'${di}',sel:'${di===selIso?'':di}'},false)"><span>${d.toLocaleDateString('en-US',{weekday:'narrow'})}</span><b>${d.getDate()}</b><span class="dots">${its.slice(0,3).map(x => `<i class="${x.kind==='event'?'ev':''}"></i>`).join('')}</span></button>`; }).join('')}</div>
    ${Object.keys(groups).length ? Object.entries(groups).map(([g, xs]) => `<div class="label">${esc(g)}</div>${xs.map(calRow).join('')}`).join('')
      : `<div class="empty">${selIso ? 'Nothing on this day.' : 'Nothing coming up. Record a class and I\'ll find the dates.'}</div>`}
    ${selIso ? `<button class="btn ghost" style="margin-top:16px" onclick="go('calendar',{},false)">Show everything coming up</button>` : ''}
  </div>${tabbar('calendar')}</div>`;
};
function calRow(x) {
  const isEv = x.kind === 'event';
  return `<button class="card tap item" onclick="${isEv ? `go('note',{id:'${x.noteId}'})` : `go('nudge',{noteId:'${x.noteId}',id:'${x.id}'})`}">
    <span class="bar ${isEv?'ev':''}"></span>
    <span style="flex:1;min-width:0"><span class="row between"><span class="tag ${isEv?'ev':''} ${x.done?'done':''}">${x.done?'Done':isEv?'Event':'Deadline'}</span><span class="tiny">${esc(fmtDay(x.date))}${x.time?' · '+fmtTime(x.time):''}</span></span>
    <div style="font-weight:600;margin-top:6px">${esc(x.title)}</div>
    <div class="small muted">${isEv ? esc(x.location || x.subject) : x.done ? esc(x.subject) : 'Start by ' + esc(relDay(x.startBy || x.date)) + ' · ' + esc(x.subject)}</div>
    <div class="tiny" style="margin-top:4px">${ic('mic','i" style="width:12px;height:12px;vertical-align:-2px')} From a recording</div></span></button>`;
}

/* B7 Nudge */
screens.nudge = p => {
  const {note, d} = findItem(p.noteId, p.id); if (!d) return screens.home();
  const now = new Date();
  const n = daysFrom(d.due);
  const when = n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `on ${parseISO(d.due).toLocaleDateString('en-US',{weekday:'long'})}`;
  return `<div class="screen lock"><div class="scroll">
    <div class="topbar">${backBtn()}<span class="small" style="color:#CFC7BF">Preview of a start nudge</span><span style="width:44px"></span></div>
    <div class="clock">${now.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}).replace(/ (AM|PM)/,'')}</div>
    <div class="date">${now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}</div>
    <div class="notif">
      <div class="app"><span class="appic">${ic('mic')}</span>Untangle · now</div>
      <div style="font-weight:600;margin-top:8px">Start ${esc(lc1(d.title))} — just 10 minutes?</div>
      <div class="small muted" style="margin-top:2px">It's due ${esc(when)}. You said:</div>
      <div class="quote" style="margin-top:6px">“${esc(d.quote || d.title)}”</div>
      <div class="nbtns"><button class="go" onclick="nudgeStart('${note.id}')">Start now</button><button onclick="nudgeSnooze()">Snooze</button><button onclick="nudgeDone('${note.id}','${d.id}')">Done</button></div>
    </div>
    <p class="small" style="color:#9F978F;text-align:center;margin-top:24px;line-height:1.5">${esc(S().reminderStyle)} style: a few well-timed nudges to <i>start</i>, not constant pings.<br>Quiet hours ${esc(S().quiet)}.</p>
  </div></div>`;
};
function nudgeStart(nid) { toast('Timer started · 10 minutes. You got this.'); go('note', {id:nid}); }
function nudgeSnooze() { toast("Okay — I'll nudge you again in 30 minutes"); back(); }
function nudgeDone(nid, id) { const {d} = findItem(nid, id); d.done = true; save(); toast('Nice. Marked as done.'); tabGo('home'); }

/* B6 Ask (everything) and B6a Ask this note */
const chats = { all: [] };
screens.ask = () => askScreen(null);
screens.askNote = p => askScreen(p.id);
function askScreen(noteId) {
  const n = noteId ? noteById(noteId) : null;
  const key = noteId || 'all';
  const msgs = chats[key] || (chats[key] = []);
  const chipsList = n ? ['Summarize this','Make a checklist','Quiz me'] : ["What's due this week?","What did I say about EOQ?","Summarize my OPM notes"];
  return `<div class="screen"><div class="scroll" id="chat">
    <div class="topbar">${n ? backBtn() : '<span></span>'}${n ? '<span></span>' : profileBtn()}</div>
    ${n ? `<span class="chip grey">${ic('note')}${esc(n.title)}</span><h1 style="margin-top:12px">Ask this note</h1>
      <p class="muted" style="margin:6px 0 0">I'll only answer from this note.</p>`
      : `<h1>Ask your notes</h1><p class="muted" style="margin:6px 0 0">I only answer from what you've recorded — and I'll show you where.</p>`}
    ${msgs.length ? '' : `<div class="chips" style="margin-top:18px">${chipsList.map(c => `<button class="chip line tap" onclick="ask('${key}', this.textContent)">${esc(c)}</button>`).join('')}</div>`}
    <div id="msgs">${msgs.map(m => msgHTML(m)).join('')}</div>
  </div>
  <div class="askbox"><button class="mic" id="askMic" onclick="askVoice('${key}')" aria-label="Ask by voice">${ic('mic')}</button><input id="askIn" placeholder="${n ? 'Ask about this note…' : 'Ask anything about your notes…'}" onkeydown="if(event.key==='Enter')ask('${key}',this.value)"><button class="send" onclick="ask('${key}',$('#askIn').value)" aria-label="Send">${ic('send')}</button></div>
  ${n ? '' : tabbar('ask')}</div>`;
}
function msgHTML(m) {
  if (m.role === 'q') return `<div class="msg-q">${esc(m.text)}</div>`;
  if (m.pending) return `<div class="card msg-a"><span class="typing"><span></span><span></span><span></span></span></div>`;
  const srcs = (m.sources||[]).map(noteById).filter(Boolean);
  return `<div class="card msg-a"><div style="white-space:pre-wrap">${esc(m.text)}</div>
    <div class="src"><button style="color:var(--ink2);text-decoration:none" onclick="toggleSpeak(${esc(JSON.stringify(m.text))})">${ic('speaker','i" style="width:16px;height:16px;vertical-align:-3px')} Listen</button>
    ${srcs.length ? `<span>·</span><span>From:</span>${srcs.map(s => `<button onclick="go('note',{id:'${s.id}'})">${esc(s.title)}</button>`).join(', ')}` : ''}</div></div>`;
}
afterRender.ask = afterRender.askNote = () => { const c = $('#chat'); if (c) c.scrollTop = c.scrollHeight; };

async function ask(key, text) {
  text = (text||'').trim(); if (!text) return;
  const msgs = chats[key];
  msgs.push({role:'q', text}); const pending = {role:'a', pending:true}; msgs.push(pending);
  render();
  try {
    const res = await answerQuestion(key === 'all' ? null : key, text);
    Object.assign(pending, {pending:false, text: res.answer, sources: res.sources});
  } catch (e) {
    Object.assign(pending, {pending:false, text: 'Sorry — I couldn\'t reach the AI. ' + e.message, sources: []});
  }
  if (state.screen === 'ask' || state.screen === 'askNote') render();
}
async function askVoice(key) {
  const btn = $('#askMic');
  try {
    const text = await quickListen(btn);
    if (text) ask(key, text);
  } catch (e) { toast(e.message); }
}

/* B8 Profile / settings */
screens.profile = () => {
  const s = S();
  const seg = (field, opts) => `<div class="seg">${opts.map(o => `<button class="${s[field]===o?'on':''}" onclick="setS('${field}','${o}')">${o}</button>`).join('')}</div>`;
  const tog = field => `<button class="toggle ${s[field]?'on':''}" onclick="setS('${field}',${!s[field]})"></button>`;
  const ready = AI();
  return `<div class="screen"><div class="scroll">
    <div class="topbar">${backBtn()}<span></span></div>
    <div class="row"><div class="avatar" style="width:56px;height:56px;border-radius:28px;font-size:22px">${esc((s.name||'U')[0])}</div><div><h2>${esc(s.name)}</h2><div class="small muted">${db.notes.length} notes · ${db.subjects.length} subjects</div></div></div>
    <div class="label">Recording mode</div>
    <div class="card" style="padding:14px">
      <div class="seg" style="width:100%"><button style="flex:1;padding:10px" class="${s.demoMode?'':'on'}" onclick="setMode(false)">Live · my voice</button><button style="flex:1;padding:10px" class="${s.demoMode?'on':''}" onclick="setMode(true)">Demo · sample</button></div>
      <div class="small muted" style="margin-top:10px" id="micStatus">${s.demoMode ? 'Stop uses the sample Taglish recording. Works with no internet and no mic.' : 'Records your real voice.'}</div>
    </div>
    <div class="label">Reminders</div>
    <div class="set"><span>Reminder style</span>${seg('reminderStyle',['Gentle','Standard','Firm'])}</div>
    <div class="set"><span>Quiet hours</span><input class="field" style="width:150px;height:38px;text-align:right" value="${esc(s.quiet)}" onchange="setS('quiet',this.value,true)"></div>
    <div class="label">Language</div>
    <div class="set"><span>I talk in</span>${seg('language',['English','Filipino','Taglish'])}</div>
    <div class="label">Privacy</div>
    <div class="set"><span><div>Keep notes on this phone only</div><div class="tiny">Audio is sent only to transcribe, never stored.</div></span>${tog('localOnly')}</div>
    <div class="label">AI connection</div>
    <div class="card" style="padding:14px">
      <div class="row between"><b>${ready ? 'Ready for live AI' : 'Not connected yet'}</b><span class="tag ${ready?'done':''}">${ready ? 'Live' : s.demoMode ? 'Demo mode' : 'Setup'}</span></div>
      <div class="tiny" style="margin:4px 0 12px">${ready ? 'Connected through the Untangle server. No keys needed on this device.' : 'The server address isn\'t set in the app yet (API_URL in app.js).'}</div>
      <div class="small" style="margin:12px 0 4px">Words to listen for (profs, course codes)</div>
      <input class="field" placeholder="e.g. Sir Martillano, EOQ, safety stock" value="${esc(s.vocab)}" onchange="setS('vocab',this.value,true)">
      <details style="margin-top:12px"><summary class="small muted">Advanced</summary>
        <div class="small" style="margin:10px 0 4px">Claude model</div><input class="field" value="${esc(s.claudeModel)}" onchange="setS('claudeModel',this.value.trim(),true)">
        <div class="small" style="margin:10px 0 4px">Transcription model</div><input class="field" value="${esc(s.sttModel)}" onchange="setS('sttModel',this.value.trim(),true)">
        <button class="btn ghost sm" style="margin-top:12px" onclick="testAI()">Test connection</button>
      </details>
    </div>
    <div class="label">Demo tools</div>
    <div style="display:grid;gap:10px">
      <button class="btn ghost" onclick="useSample(true)">Load sample recording now</button>
      <button class="btn ghost" onclick="pasteTranscript()">Type a transcript instead</button>
      <button class="btn ghost" onclick="showBanner()">Show a nudge banner</button>
      <button class="btn ghost" onclick="resetApp(false)">Start fresh (clear everything)</button>
      <button class="btn ghost" onclick="resetApp(true)">Load demo examples</button>
    </div>
    <p class="tiny" style="text-align:center;margin-top:24px">Untangle · NeuroBuild AI Challenge 2026 demo</p>
  </div></div>`;
};
function resetApp(withDemo) {
  if (!confirm(withDemo ? 'Replace everything with the demo examples?' : 'Delete all notes, folders and calendar items?')) return;
  const keep = {...db.settings};
  db = withDemo ? seed() : emptyDB();
  ['vocab','claudeModel','sttModel','name','reminderStyle','quiet','language','localOnly'].forEach(k => db.settings[k] = keep[k]);
  db.settings.demoMode = false;
  save(); for (const c in chats) delete chats[c]; chats.all = [];
  tabGo('home'); toast(withDemo ? 'Demo examples loaded' : 'All clear — fresh start');
}
async function setMode(demo) {
  setS('demoMode', demo);
  if (demo) return toast('Demo mode on — Stop uses the sample');
  await checkMic(true);
}
async function checkMic(ask) {
  const el = () => $('#micStatus');
  const say = (t) => { const e = el(); if (e) e.innerHTML = t; };
  if (!navigator.mediaDevices?.getUserMedia) return say(window.isSecureContext ? 'This browser can\'t record audio.' : '<b style="color:#9B2C1F">Mic blocked on this link.</b> Phones only allow the mic on https:// links — open the GitHub Pages link instead.');
  try {
    const p = await navigator.permissions?.query({ name: 'microphone' }).catch(() => null);
    if (p?.state === 'granted') return say('<b style="color:var(--green)">✓ Microphone allowed.</b> Records your real voice.');
    if (p?.state === 'denied') return say('<b style="color:#9B2C1F">Microphone blocked.</b> Allow it in your browser\'s site settings, then switch to Live again.');
    if (!ask) return say('Records your real voice. Tap Live to allow the mic now.');
    const st = await navigator.mediaDevices.getUserMedia({ audio: true }); st.getTracks().forEach(t => t.stop());
    say('<b style="color:var(--green)">✓ Microphone allowed.</b> Records your real voice.'); toast('Mic ready — live mode on');
  } catch (e) { say('<b style="color:#9B2C1F">Microphone blocked.</b> Allow it in your browser\'s site settings, then switch to Live again.'); }
}
afterRender.profile = () => { if (!S().demoMode) checkMic(false); };
function setS(k, v, quiet) { db.settings[k] = v; save(); if (!quiet) render(); }
function hasWebSpeech() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
async function testAI() {
  toast('Testing…');
  try { const r = await claude('Reply with the single word: ready', 'You are a test.', 20); toast('Claude says: ' + r.trim()); }
  catch (e) { toast('Claude: ' + e.message); }
}
function showBanner() {
  const d = allDeadlines().filter(x => !x.done && daysFrom(x.date) >= 0).sort((a,b)=>a.date.localeCompare(b.date))[0];
  if (!d) return toast('No upcoming deadlines yet');
  const b = document.createElement('div'); b.className = 'banner tap';
  b.innerHTML = `<div class="row"><span class="appic">${ic('mic')}</span><span class="small muted">Untangle · now</span></div>
    <div style="font-weight:600;margin-top:6px">Start ${esc(lc1(d.title))} — just 10 minutes?</div>
    <div class="small muted">“${esc(d.quote || d.title)}”</div>`;
  b.onclick = () => { b.remove(); go('nudge', {noteId:d.noteId, id:d.id}); };
  tabGo('home'); setTimeout(() => { app.appendChild(b); setTimeout(() => b.remove(), 7000); }, 600);
}
function micHelp(insecure) {
  const ov = document.createElement('div'); ov.className = 'overlay'; ov.onclick = () => ov.remove();
  ov.innerHTML = `<div class="sheet" onclick="event.stopPropagation()"><div class="grab"></div>
    <h2>I can't hear you yet</h2>
    <p class="muted" style="margin:8px 0 16px">${insecure
      ? 'Phones only let websites use the microphone on secure <b>https://</b> links. This link starts with http://, so the mic is blocked. Open the app from its https link (GitHub Pages), or test on your Mac at <b>localhost</b>.'
      : 'The microphone is blocked. Allow microphone access for this site in your browser settings, then try again.'}</p>
    <div style="display:grid;gap:10px">
      <button class="btn" id="mhType">Type what you'd say instead</button>
      <button class="btn ghost" id="mhSample">Use the sample recording</button>
      <button class="btn ghost" id="mhClose">Close</button></div></div>`;
  app.appendChild(ov);
  ov.querySelector('#mhType').onclick = () => { ov.remove(); pasteTranscript(); };
  ov.querySelector('#mhSample').onclick = () => { ov.remove(); useSample(); };
  ov.querySelector('#mhClose').onclick = () => ov.remove();
}
function pasteTranscript() {
  const t = prompt('Type or paste what you would have said:');
  if (t && t.trim()) { go('processing', {step:1}); organizeAndSave(t.trim(), 0); }
}

/* ============================================================
   RECORDING
   ============================================================ */
let rec = null; // {stream, mr, chunks, ctx, analyser, raf, t0, timerI, sr, srText}
async function startRecording() {
  if (!S().demoMode && !navigator.mediaDevices?.getUserMedia) return micHelp(!window.isSecureContext);
  go('recording');
  rec = { chunks: [], srText: '', t0: Date.now() };
  $('#recmode').textContent = S().demoMode ? 'Demo mode' : (AI() ? '' : hasWebSpeech() ? 'Browser speech' : '');
  try {
    if (!S().demoMode && navigator.mediaDevices?.getUserMedia) {
      rec.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      setupWave(rec.stream);
      if (!S().demoMode && AI()) {
        const type = ['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/aac'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
        rec.mr = new MediaRecorder(rec.stream, type ? { mimeType: type } : undefined);
        rec.mr.ondataavailable = e => e.data.size && rec.chunks.push(e.data);
        rec.mr.start(1000);
      }
    } else fakeWave();
  } catch (e) {
    if (!S().demoMode) { cleanupRec(); rec = null; tabGo('home'); return micHelp(false); }
    fakeWave();
  }
  // live captions + fallback transcript via browser speech recognition
  if (!S().demoMode && hasWebSpeech()) startSR();
  rec.timerI = setInterval(() => { const s = Math.floor((Date.now() - rec.t0)/1000); const el = $('#timer'); if (el) el.textContent = `${Math.floor(s/60)}:${pad(s%60)}`; }, 250);
  if (S().demoMode) typeLiveDemo();
}
function startSR() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const sr = new SR(); rec.sr = sr;
  sr.lang = S().language === 'English' ? 'en-US' : 'fil-PH';
  sr.continuous = true; sr.interimResults = true;
  let finalT = '';
  sr.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]; if (r.isFinal) finalT += r[0].transcript + ' '; else interim += r[0].transcript;
    }
    rec.srText = finalT;
    const el = $('#live'); if (el) el.textContent = (finalT + interim).slice(-140) || '…';
  };
  sr.onend = () => { if (rec && rec.sr === sr && !rec.stopping) { try { sr.start(); } catch(e){} } };
  sr.onerror = () => {};
  try { sr.start(); } catch(e) {}
}
function typeLiveDemo() {
  const words = SAMPLE.transcript.split(' '); let i = 0;
  rec.demoI = setInterval(() => { const el = $('#live'); if (!el || !rec) return; i = Math.min(words.length, i + 1); el.textContent = words.slice(Math.max(0, i-18), i).join(' '); }, 260);
}
function setupWave(stream) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; rec.ctx = new AC();
    const src = rec.ctx.createMediaStreamSource(stream); rec.analyser = rec.ctx.createAnalyser(); rec.analyser.fftSize = 256;
    src.connect(rec.analyser); drawWave();
  } catch (e) { fakeWave(); }
}
const levels = new Array(48).fill(0.05);
function drawWave() {
  const cv = $('#wave'); if (!cv || !rec) return;
  const g = cv.getContext('2d'); const W = cv.width, H = cv.height;
  let v = 0.05;
  if (rec.analyser) { const a = new Uint8Array(rec.analyser.fftSize); rec.analyser.getByteTimeDomainData(a); let s = 0; for (const x of a) s += ((x-128)/128)**2; v = Math.min(1, Math.sqrt(s/a.length) * 4.5 + 0.04); }
  else v = 0.15 + Math.abs(Math.sin(Date.now()/180)) * 0.5 * Math.random();
  levels.push(v); levels.shift();
  g.clearRect(0,0,W,H);
  const bw = W / levels.length;
  levels.forEach((l, i) => { const h = Math.max(8, l * H * 0.9); g.fillStyle = i > levels.length - 4 ? '#FF6200' : `rgba(255,${140+Math.round(l*60)},${80},${0.35 + l*0.65})`; const x = i*bw + bw*0.2; roundRect(g, x, (H-h)/2, bw*0.6, h, bw*0.3); });
  rec.raf = requestAnimationFrame(drawWave);
}
function fakeWave() { drawWave(); }
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x+r, y); g.arcTo(x+w, y, x+w, y+h, r); g.arcTo(x+w, y+h, x, y+h, r); g.arcTo(x, y+h, x, y, r); g.arcTo(x, y, x+w, y, r); g.fill(); }
function cleanupRec() {
  if (!rec) return;
  rec.stopping = true;
  clearInterval(rec.timerI); clearInterval(rec.demoI); cancelAnimationFrame(rec.raf);
  try { rec.sr?.stop(); } catch(e){}
  rec.stream?.getTracks().forEach(t => t.stop());
  try { rec.ctx?.close(); } catch(e){}
}
function stopWaveIfLeaving() { if (rec && state.screen !== 'recording' && !rec.stopping) cleanupRec(); }
function cancelRecording() { const r = rec; if (r?.mr && r.mr.state !== 'inactive') r.mr.stop(); cleanupRec(); rec = null; tabGo('home'); }

async function stopRecording() {
  const r = rec; if (!r) return;
  const seconds = Math.max(1, Math.round((Date.now() - r.t0)/1000));
  let blob = null;
  if (r.mr && r.mr.state !== 'inactive') {
    blob = await new Promise(res => { r.mr.onstop = () => res(new Blob(r.chunks, { type: r.mr.mimeType || 'audio/webm' })); r.mr.stop(); });
  }
  r.stopping = true;
  await new Promise(res => setTimeout(res, 350)); // let speech recognition flush its last words
  const srText = r.srText.trim();
  cleanupRec(); rec = null;
  history_.length = 0;
  go('processing', { step: 0, seconds }, false);
  if (S().demoMode) return useSample();
  try {
    let transcript = '';
    if (blob && AI()) transcript = await transcribe(blob);
    else if (srText) transcript = srText;
    else throw new Error(AI() ? 'No audio was captured.' : 'The AI server isn\'t set up yet (or use Chrome for browser speech).');
    if (!transcript.trim()) throw new Error("I didn't catch any words. Try again a bit closer to the mic.");
    await organizeAndSave(transcript, seconds);
  } catch (e) { go('processing', { step: 0, seconds, error: e.message }, false); }
}

/* ============================================================
   AI
   ============================================================ */
async function transcribe(blob) {
  const ext = blob.type.includes('mp4') || blob.type.includes('aac') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm';
  const fd = new FormData();
  fd.append('file', blob, `ramble.${ext}`);
  fd.append('prompt', `A Filipino college student talking in Taglish (mixed English and Filipino) after class. Subjects: ${db.subjects.join(', ')}. ${S().vocab || ''}`);
  const send = async model => { fd.set('model', model); const r = await fetch(`${API_URL}/transcribe`, { method: 'POST', body: fd }); return { r, j: await r.json().catch(() => ({})) }; };
  const main = S().sttModel || 'gpt-transcribe';
  let { r, j } = await send(main);
  if (!r.ok && r.status !== 401 && r.status !== 429 && main !== 'gpt-4o-transcribe') ({ r, j } = await send('gpt-4o-transcribe')); // backup model
  if (!r.ok) throw new Error('Transcription failed: ' + (j.error?.message || r.status));
  return j.text || '';
}

async function claude(user, system, max_tokens = 1500) {
  if (!AI()) throw new Error('The AI server isn\'t set up yet.');
  const r = await fetch(`${API_URL}/claude`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: S().claudeModel, max_tokens, system, messages: [{ role: 'user', content: user }] })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `Claude error ${r.status}`);
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
}
function parseJSON(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < 0) throw new Error('The AI reply was not in the expected format.');
  return JSON.parse(t.slice(a, b + 1));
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
- For each deadline, set startBy = a sensible day to START working (usually 1–3 days before, never before today). Include "quote": the student's own words about it, cleaned of fillers, under 15 words.
Reply with JSON only, no other text:
{"title": "short title, max 7 words", "subject": "folder name", "bullets": ["..."], "deadlines": [{"title": "...", "due": "YYYY-MM-DD", "time": "", "startBy": "YYYY-MM-DD", "quote": "..."}], "events": [{"title": "...", "date": "YYYY-MM-DD", "time": "HH:MM", "location": ""}]}`;

let lastTranscript = null, lastSeconds = 0;
async function organizeAndSave(transcript, seconds) {
  lastTranscript = transcript; lastSeconds = seconds;
  go('processing', { step: 1, seconds }, false);
  const t = today();
  const user = `Today is ${t.toLocaleDateString('en-US',{weekday:'long',year:'numeric',month:'long',day:'numeric'})} (${iso(t)}).
Folders: ${db.subjects.length ? db.subjects.join(', ') : '(none yet)'}
Transcript:
"""${transcript}"""`;
  try {
    const stepT = setTimeout(() => state.screen === 'processing' && go('processing', { step: 2, seconds }, false), 1800);
    const out = parseJSON(await claude(user, ORGANIZE_SYSTEM, 1500));
    clearTimeout(stepT);
    saveNote(out, transcript);
  } catch (e) {
    go('processing', { step: 1, seconds, error: e.message, transcript: true }, false);
  }
}
function retryOrganize() { if (lastTranscript) organizeAndSave(lastTranscript, lastSeconds); }

function saveNote(out, transcript) {
  let subj = String(out.subject || '').trim() || 'Unsorted';
  const match = db.subjects.find(x => x.toLowerCase() === subj.toLowerCase());
  if (match) subj = match; else if (subj.toLowerCase() !== 'unsorted') { db.subjects.push(subj); toast(`New folder made: ${subj}`); } else subj = 'Unsorted';
  const tIso = iso(today());
  const n = {
    id: uid(), createdAt: new Date().toISOString(), subject: subj, aiSubject: subj,
    title: out.title || 'Untitled note', bullets: (out.bullets || []).filter(Boolean), transcript,
    deadlines: (out.deadlines || []).filter(d => d.due).map(d => ({ id: uid(), title: d.title, due: d.due, time: d.time || '', startBy: (d.startBy && d.startBy >= tIso && d.startBy <= d.due) ? d.startBy : (iso(addDays(parseISO(d.due), -1)) >= tIso ? iso(addDays(parseISO(d.due), -1)) : tIso), quote: d.quote || '', done: false })),
    events: (out.events || []).filter(e => e.date).map(e => ({ id: uid(), title: e.title, date: e.date, time: e.time || '', location: e.location || '', added: false }))
  };
  db.notes.unshift(n); save();
  go('processing', { step: 3 }, false);
  setTimeout(() => { history_.length = 0; history_.push({screen:'home', params:{}}); go('note', { id: n.id, fresh: 1 }, false); }, 500);
}

/* ---------- sample (offline / backup) ---------- */
const SAMPLE = {
  transcript: "Okay so sa OPM 101 kanina, si Sir, ano, discussed niya yung inventory management, parang EOQ tsaka safety stock. Tapos may quiz daw sa Thursday — ay hindi, Friday pala, December 4, about EOQ. Kailangan i-review yung chapter 5 tsaka yung practice problems. Tsaka yung group meeting namin for the case study, January 5, 12 noon, sa Room 301. Ako yung gagawa ng intro slides.",
  build() {
    const t = today();
    let quiz = new Date(2026, 11, 4); if (quiz < t) quiz = addDays(t, ((5 - t.getDay() + 7) % 7) || 7);
    let meet = new Date(2027, 0, 5); if (meet < t) meet = addDays(t, 14);
    const start = addDays(quiz, -2) < t ? t : addDays(quiz, -2);
    return {
      title: 'Inventory management: EOQ and safety stock', subject: 'OPM 101',
      bullets: ['Covered inventory management: EOQ (economic order quantity) and safety stock.','Quiz on EOQ this Friday — not Thursday.','Review Chapter 5 and the practice problems before the quiz.','Group case study meeting: I\'m in charge of the intro slides.'],
      deadlines: [{ title: 'EOQ quiz', due: iso(quiz), time: '', startBy: iso(start), quote: 'Quiz on Friday about EOQ. Review chapter 5 and practice problems.' }],
      events: [{ title: 'Case study group meeting', date: iso(meet), time: '12:00', location: 'Room 301' }]
    };
  }
};
function useSample(fromProfile) {
  history_.length = 0;
  go('processing', { step: 0, seconds: 34 }, false);
  setTimeout(() => go('processing', { step: 1, seconds: 34 }, false), 900);
  setTimeout(() => go('processing', { step: 2, seconds: 34 }, false), 1900);
  setTimeout(() => saveNote(SAMPLE.build(), SAMPLE.transcript), 2800);
}

/* ---------- Ask ---------- */
const ASK_SYSTEM = `You are Untangle's assistant for a college student with ADHD. Answer ONLY using the student's notes provided.
- If the notes don't contain the answer, say so plainly, e.g. "You didn't mention that in your notes." Do not use outside knowledge to fill gaps (you may explain a term only if the notes mention it, and say it's a general explanation).
- Be short and friendly: 1–4 sentences, or a short list with "•" bullets when listing. No markdown headers or bold.
- Dates: today is given. Say days like "Friday, Dec 4".
- For "Quiz me": ask 3 short questions from the note, then the answers at the end.
- For "Make a checklist": use "☐" items.
Reply with JSON only: {"answer": "...", "sources": ["note id", ...]} listing the ids of notes you used (empty if none).`;
async function answerQuestion(noteId, q) {
  const notes = noteId ? [noteById(noteId)] : db.notes;
  if (S().demoMode || !AI()) return localAnswer(notes, q);
  const t = today();
  const pack = notes.map(n => ({ id: n.id, subject: n.subject, recorded: iso(new Date(n.createdAt)), title: n.title, notes: n.bullets,
    deadlines: (n.deadlines||[]).map(d => ({ title: d.title, due: d.due, done: d.done })), events: (n.events||[]).map(e => ({ title: e.title, date: e.date, time: e.time, location: e.location, inCalendar: e.added })) }));
  const user = `Today is ${t.toLocaleDateString('en-US',{weekday:'long',year:'numeric',month:'long',day:'numeric'})} (${iso(t)}).
${noteId ? 'Answer only from this one note.' : 'All of the student\'s notes:'}
${JSON.stringify(pack)}
Question: ${q}`;
  const out = parseJSON(await claude(user, ASK_SYSTEM, 900));
  const valid = new Set(notes.map(n => n.id));
  return { answer: out.answer || '…', sources: (out.sources || []).filter(id => valid.has(id)) };
}
function localAnswer(notes, q) {
  return new Promise(res => setTimeout(() => {
    const ql = q.toLowerCase();
    if (/due|deadline|this week|quiz|exam/.test(ql)) {
      const end = iso(addDays(today(), 7));
      const ds = notes.flatMap(n => (n.deadlines||[]).map(d => ({...d, n}))).filter(d => !d.done && d.due >= iso(today()) && (/week/.test(ql) ? d.due <= end : true)).sort((a,b)=>a.due.localeCompare(b.due));
      if (!ds.length) return res({ answer: "Nothing is due in the next 7 days based on your notes. 🎉", sources: [] });
      return res({ answer: `Here's what's due:\n` + ds.map(d => `• ${d.title} — ${fmtDay(d.due)} (${d.n.subject}). Start by ${relDay(d.startBy)}.`).join('\n'), sources: [...new Set(ds.map(d => d.n.id))] });
    }
    if (/summar/.test(ql)) { const n = notes[0]; return res({ answer: notes.length === 1 ? `${n.title}: ` + n.bullets.slice(0,3).join(' ') : notes.slice(0,3).map(n => `• ${n.subject}: ${n.title}`).join('\n'), sources: notes.slice(0,3).map(n=>n.id) }); }
    if (/checklist/.test(ql)) { const n = notes[0]; return res({ answer: n.bullets.map(b => '☐ ' + b).join('\n'), sources: [n.id] }); }
    const words = ql.replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w => w.length > 3 && !['what','about','did','say','that','this','with','have','from','when','where','notes'].includes(w));
    const hit = notes.map(n => ({ n, b: (n.bullets||[]).filter(b => words.some(w => b.toLowerCase().includes(w))) })).filter(x => x.b.length);
    if (!hit.length) return res({ answer: "You didn't mention that in your notes.", sources: [] });
    res({ answer: hit.flatMap(x => x.b).slice(0,3).map(b => '• ' + b).join('\n'), sources: hit.map(x => x.n.id).slice(0,2) });
  }, 700));
}

/* quick voice for Ask (browser speech, or record→transcribe) */
function quickListen(btn) {
  return new Promise(async (resolve, reject) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (AI() && navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
      if (btn.dataset.rec) { btn._stop(); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream); const ch = [];
        mr.ondataavailable = e => e.data.size && ch.push(e.data);
        mr.onstop = async () => { stream.getTracks().forEach(t => t.stop()); btn.classList.remove('rec'); delete btn.dataset.rec;
          try { toast('Got it…'); resolve(await transcribe(new Blob(ch, { type: mr.mimeType }))); } catch (e) { reject(e); } };
        btn._stop = () => mr.state !== 'inactive' && mr.stop();
        mr.start(); btn.classList.add('rec'); btn.dataset.rec = 1; toast('Listening… tap the mic again when done');
        setTimeout(() => btn._stop(), 15000);
      } catch (e) { reject(new Error('Microphone blocked')); }
    } else if (SR) {
      const sr = new SR(); sr.lang = S().language === 'English' ? 'en-US' : 'fil-PH'; sr.interimResults = false;
      btn.classList.add('rec'); toast('Listening…');
      sr.onresult = e => resolve(e.results[0][0].transcript);
      sr.onerror = e => reject(new Error('Voice input error: ' + e.error));
      sr.onend = () => btn.classList.remove('rec');
      sr.start();
    } else reject(new Error('Voice input needs the AI server or Chrome. You can type instead.'));
  });
}

/* boot */
if (!AI() && !S().demoMode) setTimeout(() => toast('AI server not set up yet. Demo mode still works.'), 800);
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
