// 옹기종기 모임 프로토타입
const app = document.querySelector('#app');
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const money = n => Number(Math.round(n || 0)).toLocaleString('ko-KR') + '원';

const ANIMALS = [
  { key: 'chick', label: '병아리', emoji: '🐥' },
  { key: 'bear', label: '곰', emoji: '🐻' },
  { key: 'rabbit', label: '토끼', emoji: '🐰' },
  { key: 'dog', label: '강아지', emoji: '🐶' },
  { key: 'cat', label: '고양이', emoji: '🐱' }
];

let uid = '';

let rooms = JSON.parse(localStorage.getItem('ongiProtoRooms') || '{}');
let currentUser = JSON.parse(localStorage.getItem('ongiProtoAuth') || 'null');
if (currentUser && (!currentUser.id || !currentUser.nick)) currentUser = null;
let r = null;
let page = 'landing';
let filterTab = 'all';

function save() {
  localStorage.setItem('ongiProtoRooms', JSON.stringify(rooms));
}

function normalizeRoom(room) {
  if (!room.token) room.token = 'ongi-' + Math.random().toString(36).slice(2, 10);
  if (!Array.isArray(room.people)) room.people = [];
  if (!Array.isArray(room.slots)) room.slots = [];
  if (!Array.isArray(room.attendees)) room.attendees = [];
  if (!Array.isArray(room.rounds)) room.rounds = [];
  if (!Array.isArray(room.editors)) room.editors = [];
  if (!Array.isArray(room.notices)) room.notices = [];
  if (!room.paidMap || typeof room.paidMap !== 'object') room.paidMap = {};
  if (room.rounds.length) room.settlementStarted=true;
  if (!room.updatedAt) room.updatedAt = new Date().toISOString();
  return room;
}

function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2400);
}

function getRoomProgress(room) {
  const votedCount = room.people.filter(p=>!p.settlementOnly).filter(p => p.responded || (p.slots && p.slots.length)).length;
  const totalExpenses = room.rounds.reduce((sum, rd) => sum + (rd.expenses || []).reduce((s, e) => s + Number(e.amount || 0), 0), 0);
  let step = 1;
  if (room.done) step = 4;
  else if (room.rounds.length > 0 || room.confirmed) step = 3;
  else if (room.slots.length > 0 || votedCount > 0) step = 2;

  const statusText = room.done ? '정산 완료' : room.rounds.length ? '정산 진행 중' : room.confirmed ? '일정 확정됨' : '일정 조율 중';
  const badgeClass = room.done ? 'badge-mint' : room.confirmed ? 'badge-blue' : 'badge-yellow';
  return { step, statusText, badgeClass, votedCount, totalExpenses };
}

function formatTimeAgo(iso) {
  if (!iso) return '방금 전';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return '방금 전';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}분 전`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}시간 전`;
  return `${Math.floor(diffSec / 86400)}일 전`;
}

// ---------- UI Helpers ----------
function avatarHtml(key) {
  const found = ANIMALS.find(a => a.key === key) || ANIMALS[0];
  return `<span class="avatar"><img src="assets/${found.key}.png" alt="${found.label}" onerror="this.parentElement.textContent='${found.emoji}'" style="width:100%;height:100%;border-radius:50%;object-fit:cover;"></span>`;
}
function pickerHtml(selected = 'chick') {
  return `<fieldset><legend>프로필 캐릭터 선택</legend><div class="picker">${ANIMALS.map(a =>
    `<label><input type="radio" name="avatar" value="${a.key}" ${a.key === selected ? 'checked' : ''}><span class="pick-img"><img src="assets/${a.key}.png" alt="${a.label}" onerror="this.parentElement.textContent='${a.emoji}'"></span><span>${a.label}</span></label>`
  ).join('')}</div></fieldset>`;
}
function chosenAvatar() { return document.querySelector('[name=avatar]:checked')?.value || 'chick'; }
function btn(text, onclick, variant = 'primary', extra = '') {
  const cls = variant === 'primary' ? '' : variant;
  return `<button class="${cls} ${extra}" onclick="${onclick}">${text}</button>`;
}
function personName(id) { return esc(r?.people.find(p => p.id === id)?.name || '알 수 없음'); }
function isAdmin() { return Boolean(r && r.owner === uid); }
function isEditor() { return Boolean(r && (isAdmin() || r.editors.includes(uid))); }
async function copyText(text, msg = '복사 완료!') {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { prompt('아래 내용을 복사하세요', text); }
}
function smartPage(room) { return room.done ? 'result' : room.rounds.length ? 'settle' : room.confirmed ? 'status' : 'schedule'; }

// ---------- Actions ----------
// ---------- Schedule / Notice / Settlement ----------
function addSlot() {
  if (!isAdmin() || r.confirmed) return;
  const d = $('date').value, t = $('time').value;
  if (!d || !t) return toast('날짜와 시간을 선택하세요.');
  const s = `${d} ${t}`;
  if (!r.slots.includes(s)) { r.slots.push(s); r.slots.sort(); }
  r.updatedAt = new Date().toISOString(); save(); render();
}
function removeSlot(i) {
  if (!isAdmin() || r.confirmed) return;
  const target = r.slots[i]; r.slots.splice(i, 1);
  r.people.forEach(p => { p.slots = p.slots.filter(s => s !== target); });
  r.updatedAt = new Date().toISOString(); save(); render();
}
function respondSlots() {
  if (r.confirmed) return;
  const me = r.people.find(p => p.id === uid) || r.people[0];
  if (!me) return;
  me.responded = true; me.slots = [...document.querySelectorAll('.availability:checked')].map(x => x.value);
  r.updatedAt = new Date().toISOString(); save(); render(); toast('내 가능 일정이 저장되었습니다!');
}
function confirmSlot(i) {
  if (!isAdmin() || r.confirmed) return;
  const slot=r.slots[i];
  const attendees=meetingPeople().filter(p=>p.slots.includes(slot)).map(p=>p.id);
  if (!slot || !attendees.length) return toast('해당 일정에 응답한 참석자가 없어요.');
  r.confirmed=slot; r.attendees=attendees;
  r.updatedAt = new Date().toISOString(); save(); toast('최종 일정이 확정되었습니다!'); go('status');
}
function reopenSchedule() {
  if (!isAdmin() || r.settlementStarted || r.rounds.length) return;
  r.confirmed = null; r.attendees=[]; r.updatedAt = new Date().toISOString(); save(); go('schedule');
}
function toggleAttendee(id, on) {
  if (on) { if (!r.attendees.includes(id)) r.attendees.push(id); }
  else r.attendees = r.attendees.filter(x => x !== id);
  r.updatedAt = new Date().toISOString(); save(); render();
}
function toggleRoundMember(i, id, on) {
  if (!isAdmin()) return;
  const round = r.rounds[i];
  if (on) { if (!round.members.includes(id)) round.members.push(id); }
  else {
    if (round.expenses.some(e => e.members.includes(id) || e.payer===id)) { toast('먼저 해당 지출의 부담 인원 또는 결제자를 수정하세요.'); return render(); }
    round.members = round.members.filter(x => x !== id);
  }
  r.done = false; r.updatedAt = new Date().toISOString(); save(); render();
}
function removeExpense(i,j) {
  if (!isAdmin()) return;
  showDialog('지출 삭제','이 지출을 삭제하고 정산을 다시 계산할까요?','삭제',true,()=>{
    r.rounds[i].expenses.splice(j,1); r.done=false; r.paidMap={};
    expenseDrafts={}; expenseEdit=null; r.updatedAt=new Date().toISOString(); save(); render();
  });
}

const ICONS = {
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',
  wallet: '<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9h18m0 4h-5v4h5"/>',
  link: '<path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  home: '<path d="m3 10 9-7 9 7v10H5V10m5 10v-7h4v7"/>',
  spark: '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/>',
  chat: '<path d="M21 11a9 7 0 0 1-9 7l-4 3 1-4a8 8 0 0 1-6-6 9 7 0 0 1 18 0z"/>'
};
function icon(name, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}
function mascot(key, cls = '') {
  const a = ANIMALS.find(x => x.key === key) || ANIMALS[0];
  return `<img class="mascot ${cls}" src="assets/${a.key}.png" alt="${a.label}">`;
}
function action(label, handler, cls = 'primary', ico = '') {
  return `<button type="button" class="btn ${cls}" onclick="${handler}">${ico ? icon(ico) : ''}${label}</button>`;
}
function titleBlock(kicker, title, desc = '') {
  return `<div class="page-heading"><span class="eyebrow">${kicker}</span><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}</div>`;
}
function updateHeaderUI() {
  const nav = $('headerNav');
  nav.innerHTML = currentUser
    ? `<button class="nav-link" onclick="go('home')">내 모임</button><button class="profile-button" onclick="go('profile')">${mascot(currentUser.avatar)}<span>${esc(currentUser.nick)}님</span></button>`
    : `<button class="nav-link" onclick="go('landing');document.getElementById('how')?.scrollIntoView({behavior:'smooth'})">이용 방법</button><button class="btn outline small" onclick="go('login')">로그인</button><button class="btn primary small" onclick="go('signup')">시작하기 ${icon('arrow',16)}</button>`;
}
$('brandLink').addEventListener('click', e => { e.preventDefault(); go('landing'); });
let authDraft = null;
let pendingInvite = null;
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selectedDates = [];
function go(p) {
  if (!currentUser && !['landing','login','signup'].includes(p)) p = 'login';
  page = p;
  if (p === 'create') {
    selectedDates = [];
    createTimes = ['18:00'];
    calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  }
  if (p === 'schedule') voteRoom = null;
  if (p === 'settle') { activeRound=0; guestRound=-1; expenseEdit=null; expenseDrafts={}; }
  if (p === 'result') resultPersonId='';
  if (location.hash !== '#' + p) history.pushState(null, '', '#' + p);
  render();
  window.scrollTo({top: 0, behavior: 'instant'});
}
function routeFromHash() {
  const p = location.hash.slice(1);
  const publicPages = ['landing','login','signup'];
  const memberPages = ['home','create','join','share','status','schedule','settle','result','profile','complete','edit'];
  page = publicPages.includes(p) ? p : memberPages.includes(p) && currentUser && (['home','create','profile'].includes(p) || r) ? p : 'landing';
  render();
}
window.addEventListener('popstate', routeFromHash);
window.addEventListener('hashchange', routeFromHash);

function socialChoices() {
  return `<div class="social-stack">
    <button type="button" class="social kakao" onclick="providerDemo('카카오')">${icon('chat')} 카카오로 계속하기</button>
    <button type="button" class="social naver" onclick="providerDemo('네이버')"><b class="naver-mark" aria-hidden="true">N</b> 네이버로 계속하기</button>
    <button type="button" class="social google" onclick="providerDemo('Google')"><b class="google-mark" aria-hidden="true">G</b> Google로 계속하기</button>
  </div>`;
}
function authView(mode) {
  const signup=mode==='signup';
  return `<div class="auth-wrap"><div class="auth-card">
    <button class="back-link" onclick="go('landing')">${icon('back',18)} 뒤로</button>
    <div class="auth-brand"><img src="assets/wordmark.png" alt="옹기종기"></div>
    <div class="auth-title"><h1>${signup?'옹기종기에 오신 걸 환영해요':'다시 만나서 반가워요!'}</h1>
      <p>${pendingInvite?'초대받은 모임으로 돌아가요.':'사용할 계정을 선택해 주세요.'}</p></div>
    ${socialChoices()}
    <p class="demo-note">현재는 소셜 로그인 체험 모드예요.</p>
    <div class="auth-switch">${signup?'이미 계정이 있나요?':'처음 이용하나요?'} <button onclick="go('${signup?'login':'signup'}')">${signup?'로그인':'회원가입'}</button></div>
  </div></div>`;
}
function updateProfilePreview() {
  const nick = $('previewNick');
  if (nick) nick.textContent = $('signupNick').value.trim() || '닉네임';
  const image = document.querySelector('.profile-preview img');
  const animal = ANIMALS.find(a => a.key === chosenAvatar());
  if (image && animal) { image.src = 'assets/' + animal.key + '.png'; image.alt = animal.label; }
}
function accounts() { return JSON.parse(localStorage.getItem('ongiDemoAccounts') || '{}'); }
function sessionStart(user) {
  currentUser = user;
  uid = user.id;
  localStorage.setItem('ongiProtoAuth', JSON.stringify(user));
  authDraft = null;
  if (pendingInvite && pendingResult) {
    r=rooms[pendingInvite.id] ? normalizeRoom(rooms[pendingInvite.id]) : pendingInvite;
    pendingInvite=null; pendingResult=false;
    if (!r.people.some(p=>p.id===uid && !p.settlementOnly)) { r=null; go('home'); toast('참여한 모임의 정산 결과만 볼 수 있어요.'); return; }
    rooms[r.id]=r; save(); rememberRoom(); go('result'); return;
  }
  if (pendingInvite) { r = pendingInvite; if (r.people.some(p => p.id === uid)) { rooms[r.id] = r; save(); rememberRoom(); pendingInvite = null; go('status'); } else go('join'); }
  else go('home');
  toast('옹기종기에 오신 걸 환영해요!');
}
const PREVIEW_OWNER={id:'preview-owner-v3',nick:'효빈',avatar:'chick',previewRole:'owner'};
const PREVIEW_PARTICIPANT={id:'preview-participant-v3',nick:'지희',avatar:'rabbit',previewRole:'participant'};
function startRolePreview(role) {
  pendingInvite=null; pendingResult=false; r=null;
  sessionStart(role==='owner'?PREVIEW_OWNER:PREVIEW_PARTICIPANT);
}
function startOwnerPreview() { startRolePreview('owner'); }
function startParticipantPreview() { startRolePreview('participant'); }
function providerDemo(provider) {
  const demoEmails = {'카카오':'kakao@ongi-demo.local', '네이버':'naver@ongi-demo.local', 'Google':'google@ongi-demo.local'};
  const email=demoEmails[provider];
  if (!email) return;
  const list=accounts();
  if (list[email]) return sessionStart(list[email]);
  const user={id:'user-'+Math.random().toString(36).slice(2,12),email,nick:provider+' 사용자',avatar:'chick'};
  list[email]=user;
  localStorage.setItem('ongiDemoAccounts',JSON.stringify(list));
  sessionStart(user);
}
function emailLogin() {
  const email = $('loginEmail').value.trim().toLowerCase();
  const user = accounts()[email];
  if (!user) { authDraft = {email}; toast('처음 사용하는 이메일이에요. 가입을 완료해 주세요.'); return go('signup'); }
  sessionStart(user);
}
function completeSignup() {
  const email = $('signupEmail').value.trim().toLowerCase();
  const nick = $('signupNick').value.trim();
  if (!nick) return toast('닉네임을 입력하세요.');
  const list = accounts();
  if (list[email]) { authDraft = null; toast('이미 가입된 이메일이에요. 로그인해 주세요.'); return go('login'); }
  const user = {id: 'user-' + Math.random().toString(36).slice(2, 12), email, nick, avatar: chosenAvatar()};
  list[email] = user;
  localStorage.setItem('ongiDemoAccounts', JSON.stringify(list));
  sessionStart(user);
}
function signOutDemo() {
  currentUser = null; uid = ''; r = null; pendingInvite = null;
  localStorage.removeItem('ongiProtoAuth');
  go('landing'); toast('로그아웃했어요.');
}

function dateKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function displayDate(s) {
  const d = new Date(s.slice(0,10) + 'T12:00:00');
  return (d.getMonth()+1) + '/' + d.getDate() + ' (' + ['일','월','화','수','목','금','토'][d.getDay()] + ')' + (s.length > 10 ? ' ' + s.slice(11) : '');
}
function shiftMonth(n) {
  calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth()+n, 1);
  refreshCalendar();
}
function refreshCalendar() {
  const el = $('calendarWidget');
  if (el) el.innerHTML = calendarHtml();
  const summary = $('dateSummary');
  if (summary) summary.textContent = selectedDates.length ? selectedDates.map(displayDate).join(' · ') : '날짜를 선택해 주세요.';
}
function pickDate(key) {
  selectedDates = selectedDates.includes(key) ? selectedDates.filter(d => d !== key) : [...selectedDates, key].sort();
  refreshCalendar();
}
function quickDates(kind) {
  const y = calendarMonth.getFullYear(), m = calendarMonth.getMonth();
  selectedDates = [];
  for (let day=1; day<=new Date(y,m+1,0).getDate(); day++) {
    const d = new Date(y,m,day);
    if (dateKey(d) < dateKey(new Date())) continue;
    if (kind === 'all' || (kind === 'weekend' ? [0,6].includes(d.getDay()) : ![0,6].includes(d.getDay()))) selectedDates.push(dateKey(d));
  }
  refreshCalendar();
}
function calendarHtml() {
  const y = calendarMonth.getFullYear(), m = calendarMonth.getMonth();
  const start = new Date(y,m,1).getDay(), days = new Date(y,m+1,0).getDate();
  return `<div class="calendar-head">
    <button class="icon-btn" type="button" aria-label="이전 달" onclick="shiftMonth(-1)">${icon('back',18)}</button>
    <strong>${y}년 ${m+1}월</strong>
    <button class="icon-btn" type="button" aria-label="다음 달" onclick="shiftMonth(1)">${icon('arrow',18)}</button>
  </div><div class="calendar-grid">
    ${['일','월','화','수','목','금','토'].map(d => `<span class="weekday">${d}</span>`).join('')}
    ${'<span></span>'.repeat(start)}
    ${Array.from({length:days}, (_,i) => {
      const key = dateKey(new Date(y,m,i+1)), selected = selectedDates.includes(key);
      return `<button type="button" class="day ${selected ? 'selected' : ''}" aria-pressed="${selected}" onclick="pickDate('${key}')">${i+1}</button>`;
    }).join('')}
  </div>`;
}
function rememberRoom() {
  if (r) localStorage.setItem('ongiActiveRoom',r.id);
}
function openRoom(id, p) {
  if (!rooms[id]) return;
  r = normalizeRoom(rooms[id]); rememberRoom(); go(p || smartPage(r));
}
function previewInviteUrl() {
  const bytes = new TextEncoder().encode(JSON.stringify(r));
  const encoded = btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  return location.href.split(/[?#]/)[0] + '?invite=' + encoded;
}
function readInvite() {
  const params = new URLSearchParams(location.search);
  const encoded = params.get('invite');
  pendingResult = params.get('view') === 'result';
  if (!encoded) return;
  try {
    const bytes = Uint8Array.from(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
    const incoming = normalizeRoom(JSON.parse(new TextDecoder().decode(bytes)));
    if (!incoming.id || !incoming.name || !incoming.people.length || JSON.parse(localStorage.getItem('ongiRemovedRooms') || '[]').includes(incoming.id)) {
      toast('유효하지 않거나 삭제된 모임 링크예요.'); return;
    }
    r = pendingResult ? incoming : rooms[incoming.id] ? normalizeRoom(rooms[incoming.id]) : incoming;
    if (currentUser) {
      rooms[r.id] = r; save(); rememberRoom();
      if (pendingResult && !r.people.some(p=>p.id===uid && !p.settlementOnly)) {
        page='home'; r=null; toast('참여한 모임의 정산 결과만 볼 수 있어요.');
      } else page = pendingResult ? 'result' : r.people.some(p => p.id === uid) ? smartPage(r) : 'join';
      pendingResult=false;
    } else pendingInvite = r;
    history.replaceState(null,'', location.pathname + location.hash);
    return true;
  } catch { toast('초대 링크를 읽을 수 없어요.'); }
}
function joinNow() {
  if (!currentUser || !r) return;
  if (!r.people.some(p => p.id === uid)) {
    r.people.push({id:uid,name:currentUser.nick,avatar:currentUser.avatar,slots:[],responded:false});
    r.count = Math.max(r.count,r.people.length);
  }
  rooms[r.id] = r; r.updatedAt = new Date().toISOString(); save(); rememberRoom(); pendingInvite = null;
  go('schedule'); toast('모임에 참여했어요.');
}
function shareView() {
  return `<div class="auth-wrap"><div class="auth-card center">
    <button class="back-link" onclick="go('status')">${icon('back',18)} 모임으로</button>
    ${mascot('bear','celebration-mascot')}<span class="eyebrow">INVITATION</span><h1>모임이 만들어졌어요!</h1>
    <p><strong>${esc(r.name)}</strong>에 친구를 초대해 보세요.</p>
    <label class="field-label" for="inviteUrl">초대 링크</label><input id="inviteUrl" readonly value="${esc(previewInviteUrl())}">
    ${action('초대 링크 복사','copyText(previewInviteUrl(), "초대 링크를 복사했어요.")','primary full','copy')}
    <div class="spacer"></div>${action('모임 홈으로',"go('status')",'outline full','arrow')}
    <p class="demo-note">링크에는 현재 모임 정보가 담겨요. 이 데모는 기기 간 실시간 동기화를 지원하지 않아요.</p>
  </div></div>`;
}
function joinView() {
  return `<div class="auth-wrap"><div class="auth-card center">
    <span class="eyebrow">GROUP INVITE</span><h1>모임에 초대됐어요</h1>
    <div class="invite-card"><div class="avatar-stack centered">${r.people.slice(0,5).map(p => mascot(p.avatar)).join('')}</div>
      <h2>${esc(r.name)}</h2><p>${esc(r.people.find(p => p.id === r.owner)?.name || '모임장')}님이 초대했어요.</p><span class="status-pill">참여 ${r.people.length}명</span>
    </div>
    <div class="join-profile">${mascot(currentUser.avatar)} <span>${esc(currentUser.nick)}님으로 참여</span></div>
    ${action('모임 참여하기','joinNow()','primary full','arrow')}
    ${action('내 모임으로',"go('home')",'text full')}
  </div></div>`;
}

function roomNav() {
  return `<div class="room-heading"><div><button class="back-link" onclick="go('home')">${icon('back',18)} 내 모임</button>
    <span class="eyebrow">GROUP SPACE</span><h1>${esc(r.name)}</h1></div>
    ${isAdmin()?action('초대 링크',"go('share')",'outline','link'):''}</div>
    <nav class="room-tabs" aria-label="모임 메뉴">${[['status','모임 홈'],['schedule','일정 조율'],...(isAdmin()||r.rounds.some(rd=>rd.expenses.some(e=>e.payer===uid))?[['settle','정산하기']]:[]),['result','정산 결과']].map(([p,l]) => `<button class="${page===p || page==='complete' && p==='result' ? 'active':''}" onclick="go('${p}')">${l}</button>`).join('')}</nav>`;
}
function statusView() {
  const prog = getRoomProgress(r);
  return `<div class="stack">
    <section class="group-banner"><div><span class="status-pill">${prog.statusText}</span><h2>함께하는 모임</h2><p>멤버 ${meetingPeople().length}명 · 예상 ${r.count}명</p>
      <div class="avatar-stack">${r.people.slice(0,8).map(p => mascot(p.avatar)).join('')}</div></div>${mascot('bear','banner-mascot')}</section>
    <div class="two-panels">
      <section class="panel"><span class="feature-icon">${icon('calendar',24)}</span><h2>일정 조율</h2>
        <p class="subtle">${r.confirmed ? '확정 일정 · ' + esc(displayDate(r.confirmed)) : '후보 날짜 ' + r.slots.length + '개 · 함께 가능한 시간을 골라요.'}</p>
        ${action(r.confirmed?'일정 확인':'일정 조율하기',"go('schedule')",'outline','arrow')}
        ${r.confirmed && isAdmin() && !r.settlementStarted && !r.rounds.length ? action('확정 취소하고 다시 조율','reopenSchedule()','outline full'):''}
        ${r.confirmed && isAdmin() && r.settlementStarted ? '<p class="subtle">정산을 시작해 확정 일정은 변경할 수 없어요.</p>':''}</section>
      <section class="panel"><span class="feature-icon">${icon('wallet',24)}</span><h2>모임 정산</h2>
        <p class="subtle">등록된 지출 ${money(prog.totalExpenses)} · ${r.rounds.length}개 차수</p>
        ${r.done ? action('정산 결과 보기',"go('result')",'outline','arrow') : isAdmin() && r.confirmed && !r.settlementStarted ? action('정산 시작','startSettlement()','outline','arrow') : isAdmin() || r.rounds.some(rd=>rd.expenses.some(e=>e.payer===uid)) ? action('정산 관리하기',"go('settle')",'outline','arrow') : action('정산 결과 보기',"go('result')",'outline','arrow')}</section>
    </div>
    <section class="panel"><h2>${icon('users')} 모임 멤버</h2><div class="member-list">
      ${meetingPeople().map(p => `<div class="member-row">${mascot(p.avatar)}<strong>${esc(p.name)}</strong><span class="subtle">${p.id===r.owner?'모임장':'멤버'}</span></div>`).join('')}
    </div></section>
    ${isAdmin()? `<div class="button-row">${action('모임·일정 수정',`startGroupEdit('${r.id}')`,'outline small')}${action('모임 삭제',`deleteRoom('${r.id}')`,'text small')}</div>`:''}
  </div>`;
}
function profileView() {
  return `<div class="auth-wrap"><div class="auth-card"><button class="back-link" onclick="go('home')">${icon('back',18)} 내 모임</button>
    ${titleBlock('MY PROFILE','내 프로필','모임에서 사용할 닉네임과 캐릭터예요.')}
    <form onsubmit="event.preventDefault();saveProfile()"><label class="field-label" for="profileNick">닉네임</label>
    <input id="profileNick" required maxlength="20" value="${esc(currentUser.nick)}">${pickerHtml(currentUser.avatar)}
    <button class="btn primary full" type="submit">프로필 저장</button></form>
    ${action('로그아웃','signOutDemo()','text full')}</div></div>`;
}
function saveProfile() {
  const nick = $('profileNick').value.trim(); if (!nick) return;
  currentUser.nick = nick; currentUser.avatar = chosenAvatar();
  const list = accounts(); list[currentUser.email] = currentUser;
  localStorage.setItem('ongiDemoAccounts',JSON.stringify(list));
  localStorage.setItem('ongiProtoAuth',JSON.stringify(currentUser));
  render(); toast('프로필을 저장했어요.');
}
function render() {
  updateHeaderUI();
  document.body.classList.toggle('is-landing',page==='landing');
  document.body.classList.toggle('is-auth', ['login','signup'].includes(page));
  let html = '';
  if (page==='landing') html = landingView();
  else if (page==='login' || page==='signup') html = authView(page);
  else if (!currentUser) html = authView('login');
  else if (page==='home') html = homeView();
  else if (page==='create') html = createView();
  else if (page==='profile') html = profileView();
  else if (page==='edit' && r) html = editGroupView();
  else if (page==='join' && r) html = joinView();
  else if (page==='share' && r) html = shareView();
  else if (page==='complete' && r) html = completeView();
  else if (r && ['status','schedule','settle','result'].includes(page)) {
    const views = {status:statusView,schedule:scheduleView,settle:settleView,result:resultView};
    html = `<div class="workspace room-workspace">${roomNav()}${views[page]()}</div>`;
  } else html = homeView();
  app.innerHTML = html;
}

function landingView() {
  const days = Array.from({length: 35}, (_,i) => i < 2 || i > 32 ? '<span></span>' : `<span class="${[25,27,28].includes(i) ? 'sample-selected' : ''}">${i-1}</span>`).join('');
  return `<div class="landing landing-final">
    <section class="landing-intro">
      <h1>일정부터 정산까지,<br><strong>옹기종기 여기서!</strong></h1>
      <p>친구들과 링크 하나로 모여요.</p>
    </section>
    <div class="landing-preview" aria-label="일정 선택 화면 예시">
      <div class="preview-screen">
        <div class="preview-top"><span>뒤로</span><strong>가능한 일정 선택</strong><span></span></div>
        <h2>우리들의 연말 모임</h2><p>참석할 수 있는 날짜와 시간을 모두 골라 주세요.</p>
        <div class="preview-calendar"><div class="calendar-head"><span>이전</span><strong>2026년 12월</strong><span>다음</span></div>
        <div class="sample-grid">${['일','월','화','수','목','금','토'].map(d=>`<small>${d}</small>`).join('')}${days}</div></div>
        <div class="sample-time"><strong>12월 26일 (토)</strong><span>✓ 18:00</span><span>✓ 19:00</span></div>
        <div class="sample-time"><strong>12월 27일 (일)</strong><span>✓ 19:00</span></div>
      </div>
    </div>
    <div class="landing-cta">${action('모임장으로 체험 시작하기','startOwnerPreview()', 'primary full', 'arrow')}
      ${action('참여자로 체험하기','startParticipantPreview()', 'outline full', 'users')}
      <p>역할을 골라 예시 모임 두 개를 체험해요.</p>
      <button class="link-button" onclick="go('login')">간편 로그인으로 시작</button></div>
  </div>`;
}

function displayClock(value) {
  const [h,m]=String(value || '18:00').split(':').map(Number);
  return (h<12?'오전 ':'오후 ')+(h%12 || 12)+':'+String(m).padStart(2,'0');
}
function timeField(id,value='18:00') {
  return `<div class="clock-field"><input type="hidden" id="${id}" value="${value}">
    <button type="button" class="clock-trigger" id="${id}Button" onclick="openTimePicker('${id}')" aria-haspopup="dialog">
      ${icon('clock',19)} <span>${displayClock(value)}</span></button></div>`;
}
function openTimePicker(id) {
  const field=$(id), trigger=$(id+'Button');
  if (!field || !trigger) return;
  const [hour,minute]=field.value.split(':').map(Number);
  const row=40;
  const dialog=document.createElement('dialog');
  dialog.className='clock-dialog';
  const lists=[
    {label:'오전 또는 오후',items:['오전','오후'],selected:hour<12?0:1},
    {label:'시',items:Array.from({length:12},(_,i)=>String(i+1)),selected:(hour%12 || 12)-1},
    {label:'분',items:Array.from({length:60},(_,i)=>String(i).padStart(2,'0')),selected:minute}
  ];
  dialog.innerHTML=`<div class="clock-heading"><button type="button" class="btn text small" data-cancel>취소</button>
    <strong>시간 선택</strong><button type="button" class="btn primary small" data-confirm>완료</button></div>
    <div class="clock-wheels"><div class="clock-highlight"></div>
    ${lists.map((list,i)=>`<div class="clock-wheel" tabindex="0" role="listbox" aria-label="${list.label}" data-wheel="${i}">
      ${list.items.map((item,j)=>`<button type="button" role="option" aria-selected="false" data-index="${j}">${item}</button>`).join('')}</div>`).join('')}
    </div><p class="clock-hint">위아래로 밀어 시간을 선택하세요.</p>`;
  document.body.append(dialog);
  const wheels=[...dialog.querySelectorAll('.clock-wheel')];
  const selected=[...lists.map(l=>l.selected)];
  function update(i) {
    const wheel=wheels[i];
    selected[i]=Math.max(0,Math.min(lists[i].items.length-1,Math.round(wheel.scrollTop/row)));
    [...wheel.children].forEach((el,j)=>el.setAttribute('aria-selected',String(j===selected[i])));
  }
  wheels.forEach((wheel,i)=>{
    wheel.addEventListener('scroll',()=>update(i),{passive:true});
    wheel.addEventListener('click',e=>{
      const option=e.target.closest('[data-index]');
      if (option) wheel.scrollTo({top:Number(option.dataset.index)*row,behavior:'smooth'});
    });
    wheel.addEventListener('keydown',e=>{
      if (e.key==='ArrowUp' || e.key==='ArrowDown') {
        e.preventDefault();
        wheel.scrollTo({top:Math.max(0,Math.min(lists[i].items.length-1,selected[i]+(e.key==='ArrowDown'?1:-1)))*row,behavior:'smooth'});
      }
    });
  });
  dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
  dialog.querySelector('[data-confirm]').onclick=()=>{
    wheels.forEach((_,i)=>update(i));
    const h=(selected[1]+1)%12+(selected[0]===1?12:0);
    field.value=String(h).padStart(2,'0')+':'+String(selected[2]).padStart(2,'0');
    trigger.querySelector('span').textContent=displayClock(field.value);
    field.dispatchEvent(new Event('change',{bubbles:true}));
    dialog.close();
  };
  dialog.addEventListener('close',()=>{dialog.remove();trigger.focus();},{once:true});
  dialog.showModal();
  wheels.forEach((wheel,i)=>{wheel.scrollTop=selected[i]*row;update(i);});
}

let createTimes = ['18:00'];
function refreshTimeChips() {
  const el = $('timeChips');
  if (el) el.innerHTML = createTimes.map(t=>`<button class="time-chip selected" type="button" onclick="removeCandidateTime('${t}')" aria-label="${t} 삭제">✓ ${t} ×</button>`).join('');
}
function addCandidateTime() {
  const time = $('createTime').value;
  if (!time) return toast('시간을 선택해 주세요.');
  if (!createTimes.includes(time)) createTimes = [...createTimes,time].sort();
  refreshTimeChips();
}
function removeCandidateTime(t) {
  createTimes = createTimes.filter(x=>x!==t); refreshTimeChips();
}
function createView() {
  return `<div class="workspace narrow"><button class="back-link" onclick="go('home')">${icon('back',18)} 내 모임</button>
    ${titleBlock('NEW GROUP','모임 만들기','후보 날짜와 시간을 정하고 초대 링크를 만들어요.')}
    <form onsubmit="event.preventDefault();createRoom()"><div class="form-layout"><div class="stack">
      <section class="panel"><h2>${icon('users')} 모임 이름</h2>
      <input id="name" required maxlength="40" placeholder="예: 우리들의 연말 모임">
      <label class="field-label" for="count">예상 인원</label><input id="count" type="number" min="1" max="100" value="4" required></section>
      <section class="panel"><h2>${icon('calendar')} 후보 날짜</h2><p class="subtle">투표할 날짜를 여러 개 골라 주세요.</p>
      <div id="calendarWidget">${calendarHtml()}</div><p class="date-summary" id="dateSummary">날짜를 선택해 주세요.</p></section>
    </div><aside class="stack"><section class="panel"><h2>${icon('clock')} 후보 시간</h2>
      <div class="time-chips" id="timeChips">${createTimes.map(t=>`<button class="time-chip selected" type="button" onclick="removeCandidateTime('${t}')">✓ ${t} ×</button>`).join('')}</div>
      <label class="field-label" for="createTimeButton">시간 추가</label>${timeField('createTime','19:00')}
      <button type="button" class="btn outline full" onclick="addCandidateTime()">시간 추가</button>
      <p class="subtle">선택한 날짜마다 모든 후보 시간이 적용돼요.</p></section>
      <button class="btn primary full" type="submit">초대 링크 만들기 ${icon('arrow')}</button>
    </aside></div></form></div>`;
}
function createRoom() {
  const name = $('name').value.trim(), count = Number($('count').value);
  if (!name || !Number.isInteger(count) || count<1 || !selectedDates.length || !createTimes.length) return toast('모임 이름, 날짜, 시간을 확인해 주세요.');
  const id = 'room-' + Math.random().toString(36).slice(2,12);
  r = normalizeRoom({id,name,owner:uid,count,people:[{id:uid,name:currentUser.nick,avatar:currentUser.avatar,slots:[],responded:false}],
    slots:selectedDates.flatMap(d=>createTimes.map(t=>d+' '+t)),confirmed:null,attendees:[],rounds:[],editors:[],notices:[],paidMap:{},done:false});
  rooms[id]=r; save(); rememberRoom(); go('share');
}

let voteRoom = null, voteMonth = null, voteDay = '', voteSlots = new Set(), noAvailability=false;
function prepareVote() {
  if (voteRoom === r.id) return;
  voteRoom = r.id;
  const me = r.people.find(p=>p.id===uid);
  voteSlots = new Set(me?.slots || []);
  noAvailability=Boolean(me?.responded && !me.slots.length);
  voteDay = r.slots[0]?.slice(0,10) || dateKey(new Date());
  const d = new Date(voteDay+'T12:00:00');
  voteMonth = new Date(d.getFullYear(),d.getMonth(),1);
}
function moveVoteMonth(n) {
  voteMonth = new Date(voteMonth.getFullYear(),voteMonth.getMonth()+n,1); render();
}
function selectVoteDay(day) { voteDay=day; render(); }
function toggleVote(slot) {
  if (voteSlots.has(slot)) voteSlots.delete(slot); else { voteSlots.add(slot); noAvailability=false; }
  render();
}
function saveCalendarVote() {
  if (r.confirmed) return;
  const me = r.people.find(p=>p.id===uid);
  if (!me || r.confirmed) return;
  if (!voteSlots.size && !noAvailability) return toast('시간을 선택하거나 참석 가능한 일정 없음을 선택해 주세요.');
  me.slots = [...voteSlots].filter(s=>r.slots.includes(s)).sort();
  me.responded = true; r.updatedAt = new Date().toISOString(); save();
  toast('가능한 일정을 제출했어요.'); go('status');
}
function cancelCalendarVote() {
  const me=r.people.find(p=>p.id===uid);
  if (!me || r.confirmed) return;
  me.slots=[]; me.responded=false; voteSlots.clear();
  r.updatedAt=new Date().toISOString(); save(); go('status'); toast('응답을 취소했어요.');
}
function chooseNoAvailability(on) {
  noAvailability=on;
  if (on) voteSlots.clear();
  render();
}
function voteCalendarHtml() {
  const y=voteMonth.getFullYear(), m=voteMonth.getMonth(), start=new Date(y,m,1).getDay(), days=new Date(y,m+1,0).getDate();
  const dates = new Set(r.slots.map(s=>s.slice(0,10)));
  return `<div class="calendar-head">
    <button class="icon-btn" aria-label="이전 달" onclick="moveVoteMonth(-1)">${icon('back',18)}</button>
    <strong>${y}년 ${m+1}월</strong>
    <button class="icon-btn" aria-label="다음 달" onclick="moveVoteMonth(1)">${icon('arrow',18)}</button></div>
    <div class="calendar-grid">${['일','월','화','수','목','금','토'].map(d=>`<span class="weekday">${d}</span>`).join('')}
    ${'<span></span>'.repeat(start)}
    ${Array.from({length:days},(_,i)=>{
      const key=dateKey(new Date(y,m,i+1)), candidate=dates.has(key), chosen=[...voteSlots].some(s=>s.startsWith(key+' '));
      return `<button class="day ${candidate?'candidate':''} ${chosen?'selected':''} ${key===voteDay?'current-day':''}" ${candidate?'':'disabled'} onclick="selectVoteDay('${key}')">${i+1}</button>`;
    }).join('')}</div>`;
}
function scheduleView() {
  prepareVote();
  const times = r.slots.filter(s=>s.startsWith(voteDay+' '));
  const ranked = r.slots.map(s=>({s, people:meetingPeople().filter(p=>p.slots.includes(s))})).sort((a,b)=>b.people.length-a.people.length || a.s.localeCompare(b.s));
  return `<div class="stack"><section class="panel"><span class="eyebrow">SHARED CALENDAR</span>
    <h2>가능한 일정 선택</h2><p class="subtle">공유 캘린더에서 참석할 수 있는 날짜와 시간을 모두 골라요.</p>
    ${voteCalendarHtml()}
    <div class="vote-times"><strong>${esc(displayDate(voteDay))}</strong><div class="time-chips">
      ${times.map(s=>`<button class="time-chip ${voteSlots.has(s)?'selected':''}" aria-pressed="${voteSlots.has(s)}" ${r.confirmed?'disabled':''} onclick="toggleVote('${s}')">${voteSlots.has(s)?'✓ ':''}${s.slice(11)}</button>`).join('') || '<span class="subtle">시간 후보가 없어요.</span>'}
    </div></div>
    ${!r.confirmed ? `<label class="availability-none"><input type="checkbox" id="noAvailability" ${noAvailability?'checked':''} onchange="chooseNoAvailability(this.checked)"> 참석 가능한 일정 없음</label>` : ''}
    ${r.confirmed ? `<div class="notice-box">확정 일정 · ${esc(displayDate(r.confirmed))}</div>` : action('일정 제출하기','saveCalendarVote()','primary full','check')}
    ${!r.confirmed && meetingPeople().some(p=>p.id===uid && p.responded) ? action('응답 취소','cancelCalendarVote()','outline full'):''}
    ${r.confirmed && isAdmin() && !r.settlementStarted && !r.rounds.length ? action('확정 취소하고 다시 조율','reopenSchedule()','outline full'):''}
    ${r.confirmed && isAdmin() && r.settlementStarted ? '<p class="notice-box">정산을 시작해 확정 일정은 변경할 수 없어요.</p>':''}
  </section>
  <section class="panel"><h2>응답 현황</h2><p class="subtle">${meetingPeople().filter(p=>p.responded).length} / ${meetingPeople().length}명 응답</p>
     ${meetingPeople().map(p=>`<div class="member-row">${mascot(p.avatar)}<strong>${esc(p.name)}</strong><span class="subtle">${p.responded?(p.slots.length?p.slots.map(displayDate).join(' · '):'가능한 일정 없음'):'미응답'}</span></div>`).join('')}
  </section>
  ${!r.confirmed ? `<section class="panel"><h2>${isAdmin()?'후보 비교 및 일정 확정':'후보별 참석 가능 인원'}</h2>
    ${ranked.map(({s,people})=>`<div class="list-row"><div><strong>${esc(displayDate(s))}</strong><div class="subtle">${people.map(p=>esc(p.name)).join(', ') || '응답 없음'}</div></div>
    ${isAdmin()?action(people.length+'명 · 확정',`confirmSlot(${r.slots.indexOf(s)})`,'outline small'):`<strong>${people.length}명</strong>`}</div>`).join('')}
    ${isAdmin() ? `<form class="candidate-form" onsubmit="event.preventDefault();addSlot()"><h3>후보 일정 추가</h3>
      <div class="grid-2"><input type="date" id="date" required aria-label="후보 날짜">${timeField('time','18:00')}</div>
      <button class="btn outline full" type="submit">후보 추가</button></form>` : ''}
  </section>`:''}
  </div>`;
}

function joinByLink() {
  const input=$('joinLinkInput').value.trim();
  try {
    const link=new URL(input);
    const invite=link.searchParams.get('invite');
    if (!invite) throw new Error();
    location.href=location.href.split(/[?#]/)[0]+'?invite='+encodeURIComponent(invite)+(link.searchParams.get('view')==='result'?'&view=result':'');
  } catch { toast('옹기종기 초대 링크를 입력해 주세요.'); }
}
let linkEntryOpen = false;
function toggleLinkEntry() { linkEntryOpen=!linkEntryOpen; render(); }
function homeView() {
  ensureExamples();
  const mine=visibleHomeRooms();
  return `<div class="workspace home-final">
    <div class="home-title"><span class="eyebrow">MY GROUPS</span><h1>내 모임</h1>
      ${currentUser.previewRole?`<p class="owner-preview-note">${esc(currentUser.nick)}님 · ${currentUser.previewRole==='owner'?'모임장':'참여자'} 체험 중</p>`:''}</div>
    ${mine.length ? `<div class="home-list">${mine.map(a=>{
      const prog=getRoomProgress(a);
      return `<article class="home-card"><div class="home-card-main"><span class="home-card-icon">${icon(a.done?'wallet':'calendar',22)}</span>
        <div><h3>${esc(a.name)}</h3><p>${a.confirmed?esc(displayDate(a.confirmed))+' · '+a.people.length+'명':a.people.filter(p=>!p.settlementOnly && p.responded).length+'명 응답 · '+a.people.filter(p=>!p.settlementOnly).length+'명 참여'}</p></div>
        <span class="status-pill">${prog.statusText}</span></div>
        <button class="home-card-link" onclick="openRoom('${a.id}','${a.rounds.length?(a.owner===uid?'settle':'result'):a.confirmed?'status':'schedule'}')">${a.rounds.length?(a.owner===uid?'정산하기':'정산 결과 보기'):a.confirmed?'모임 홈 보기':'일정 조율 참여'} ${icon('chevron',16)}</button>
        ${a.rounds.length && a.owner===uid ? `<button class="home-card-link" onclick="openRoom('${a.id}','result')">정산 결과 보기 ${icon('chevron',16)}</button>` : ''}
        ${a.owner===uid ? `<div class="card-management"><button onclick="startGroupEdit('${a.id}')">모임·일정 수정</button><button onclick="deleteRoom('${a.id}')">삭제</button></div>` : ''}</article>`;
    }).join('')}</div>` : `<div class="home-empty"><img class="empty-home-art" src="assets/empty_meeting.png" alt="">
      <h2>아직 모임이 없어요</h2><p>새 모임을 만들거나 받은 링크로 참여해 보세요.</p></div>`}
    <div class="home-actions">
      ${linkEntryOpen ? `<form class="link-entry" onsubmit="event.preventDefault();joinByLink()"><label class="field-label" for="joinLinkInput">초대 링크</label>
      <input id="joinLinkInput" type="url" required placeholder="받은 초대 링크 붙여넣기"><button class="btn primary full">링크 열기</button></form>` : ''}
      ${action('새 모임 만들기',"go('create')",'primary full','plus')}
      ${action(linkEntryOpen?'링크 입력 닫기':'초대 링크로 참여','toggleLinkEntry()','outline full','link')}
      ${currentUser.previewRole ? action('빠진 예시 다시 불러오기','ensureRoleExamples(true)','text full','plus') : action('예시 모임 추가','addExampleGroups()','text full','plus')}
      ${currentUser.previewRole ? action('체험 역할 바꾸기',"go('landing')",'outline full') : ''}
    </div>
  </div>`;
}

function exampleDate(days) {
  const d=new Date(); d.setDate(d.getDate()+days); return dateKey(d);
}
function ensureRoleExamples(showMessage=false) {
  const owner=PREVIEW_OWNER, participant=PREVIEW_PARTICIPANT;
  const a=owner.id, b=participant.id, c='preview-friend-seoyeon', d='preview-friend-minji';
  const people=[
    {id:a,name:owner.nick,avatar:owner.avatar,responded:true},
    {id:b,name:participant.nick,avatar:participant.avatar,responded:true},
    {id:c,name:'서연',avatar:'cat',responded:true},
    {id:d,name:'민지',avatar:'dog',responded:false}
  ];
  const slots=[exampleDate(3)+' 18:00',exampleDate(3)+' 19:00',exampleDate(5)+' 19:00'];
  const confirmed=exampleDate(1)+' 18:00';
  let added=0;
  if (!rooms['preview-v3-schedule']) {
    rooms['preview-v3-schedule']=normalizeRoom({id:'preview-v3-schedule',name:'우리들의 연말 모임',owner:a,count:4,exampleGroup:true,
      people:people.map((p,i)=>({...p,slots:i===0?[slots[0],slots[1]]:i===1?[slots[1],slots[2]]:i===2?[slots[1]]:[]})),
      slots,confirmed:null,attendees:[],rounds:[],done:false,updatedAt:new Date().toISOString()});
    added++;
  }
  if (!rooms['preview-v3-settlement']) {
    rooms['preview-v3-settlement']=normalizeRoom({id:'preview-v3-settlement',name:'주말 독서 모임',owner:a,count:4,exampleGroup:true,
      people:people.map(p=>({...p,slots:[confirmed],responded:true})),slots:[confirmed],confirmed,attendees:[a,b,c,d],done:false,
      rounds:[{title:'1차',members:[a,b,c,d],expenses:[{name:'식사',amount:80000,payer:a,members:[a,b,c,d]}]},
        {title:'2차',members:[a,b,c],expenses:[{name:'카페',amount:18000,payer:b,members:[a,b,c]}]}],updatedAt:new Date().toISOString()});
    added++;
  }
  if (added) save();
  if (showMessage) { render(); toast(added?'빠진 예시 모임을 불러왔어요.':'예시 모임 두 개가 있어요.'); }
}
function addExampleGroups(showMessage=true) {
  if (!currentUser) return;
  const existing=Object.values(rooms).some(a=>a.owner===uid && a.exampleGroup);
  if (existing) {
    if (showMessage) toast('이미 예시 모임이 있어요.');
    return;
  }
  const prefix='example-'+Math.random().toString(36).slice(2,9);
  const a=prefix+'-a', b=prefix+'-b', c=prefix+'-c';
  const people=[
    {id:uid,name:currentUser.nick,avatar:currentUser.avatar,slots:[],responded:true},
    {id:a,name:'지희',avatar:'rabbit',slots:[],responded:true},
    {id:b,name:'서연',avatar:'cat',slots:[],responded:true},
    {id:c,name:'민지',avatar:'dog',slots:[],responded:false}
  ];
  const slots=[exampleDate(3)+' 18:00',exampleDate(3)+' 19:00',exampleDate(5)+' 19:00'];
  const voting=normalizeRoom({id:prefix+'-v',name:'우리들의 연말 모임',owner:uid,count:4,exampleGroup:true,
    people:people.map((p,i)=>({...p,slots:i===0?[slots[0],slots[1]]:i===1?[slots[1],slots[2]]:i===2?[slots[1]]:[]})),
    slots,confirmed:null,attendees:[],rounds:[],editors:[],paidMap:{},done:false});
  const confirmed=exampleDate(1)+' 18:00';
  const settled=normalizeRoom({id:prefix+'-s',name:'주말 독서 모임',owner:uid,count:4,exampleGroup:true,
    people:people.map(p=>({...p,slots:[confirmed],responded:true})),slots:[confirmed],confirmed,
    attendees:[uid,a,b,c],editors:[],paidMap:{},done:false,
    rounds:[
      {title:'1차',members:[uid,a,b,c],expenses:[{name:'저녁 식사',amount:80000,payer:uid,members:[uid,a,b,c]}]},
      {title:'2차',members:[uid,a,b],expenses:[{name:'커피와 디저트',amount:18000,payer:a,members:[uid,a,b]}]}
    ]});
  rooms[voting.id]=voting; rooms[settled.id]=settled; save();
  if (showMessage) { go('home'); toast('일정 조율과 정산 예시 모임을 추가했어요.'); }
}
function ensureExamples() {
  if (!currentUser || currentUser.previewRole) return;
  const key='ongiExamplesSeen-'+uid;
  if (!localStorage.getItem(key)) {
    localStorage.setItem(key,'1'); addExampleGroups(false);
  }
}

let groupDraft=null;
function startGroupEdit(id) {
  const room=rooms[id];
  if (!room || room.owner!==uid) return;
  r=normalizeRoom(room); rememberRoom();
  groupDraft={id:r.id,name:r.name,count:r.count,slots:[...r.slots]};
  go('edit');
}
function ensureGroupDraft() {
  if (!r) return;
  if (!groupDraft || groupDraft.id!==r.id)
    groupDraft={id:r.id,name:r.name,count:r.count,slots:[...r.slots]};
}
function editGroupView() {
  ensureGroupDraft();
  if (!groupDraft || !isAdmin()) return '<p>모임장만 수정할 수 있어요.</p>';
  return `<div class="workspace narrow">
    <button class="back-link" onclick="go('status')">${icon('back',18)} 모임 홈</button>
    ${titleBlock('EDIT GROUP','모임 수정','모임 정보와 일정 후보를 수정해요.')}
    <form class="stack" onsubmit="event.preventDefault();saveGroupEdit()">
      <section class="panel">
        <label class="field-label" for="editName">모임 이름</label>
        <input id="editName" required maxlength="40" value="${esc(groupDraft.name)}" oninput="groupDraft.name=this.value">
        <label class="field-label" for="editCount">예상 인원</label>
        <input id="editCount" type="number" min="${meetingPeople().length}" max="100" required value="${groupDraft.count}" oninput="groupDraft.count=Number(this.value)">
      </section>
      <section class="panel"><h2>${icon('calendar')} 후보 날짜와 시간</h2>
        ${r.confirmed ? `<p class="notice-box">확정 일정 · ${esc(displayDate(r.confirmed))}${r.settlementStarted?' · 정산이 있어 확정 일정은 유지해야 해요.':''}</p>` : ''}
        <div class="draft-slots">${groupDraft.slots.map((s,i)=>`<div class="list-row"><strong>${esc(displayDate(s))}</strong>
          <button type="button" class="btn text small" onclick="removeDraftSlot(${i})">삭제</button></div>`).join('') || '<p class="subtle">후보 일정이 없어요.</p>'}</div>
        <div class="candidate-form"><h3>후보 일정 추가</h3>
          <div class="grid-2"><div><label class="field-label" for="editDate">날짜</label><input type="date" id="editDate"></div>
          <div><label class="field-label" for="editTimeButton">시간</label>${timeField('editTime','18:00')}</div></div>
          <button type="button" class="btn outline full" onclick="addDraftSlot()">후보 추가</button>
        </div>
      </section>
      <button class="btn primary full" type="submit">변경사항 저장</button>
      <button class="btn outline full" type="button" onclick="groupDraft=null;go('status')">취소</button>
    </form>
    <div class="delete-group-area"><button class="btn text" onclick="deleteRoom('${r.id}')">모임 삭제</button></div>
  </div>`;
}
function removeDraftSlot(i) {
  if (r.confirmed) return toast('일정 확정을 먼저 취소해 주세요.');
  groupDraft.slots.splice(i,1); render();
}
function addDraftSlot() {
  if (r.confirmed) return toast('일정 확정을 먼저 취소해 주세요.');
  const date=$('editDate').value, time=$('editTime').value;
  if (!date || !time) return toast('날짜와 시간을 선택해 주세요.');
  const slot=date+' '+time;
  if (!groupDraft.slots.includes(slot)) groupDraft.slots.push(slot);
  groupDraft.slots.sort(); render();
}
function saveGroupEdit() {
  if (!r || !groupDraft || !isAdmin()) return;
  const name=groupDraft.name.trim(), count=Number(groupDraft.count), slots=groupDraft.slots;
  if (!name || !Number.isInteger(count) || count<meetingPeople().length || !slots.length)
    return toast('모임 이름, 인원과 후보 일정을 확인해 주세요.');
  if (r.confirmed && !slots.includes(r.confirmed) && r.settlementStarted)
    return toast('정산이 있는 모임의 확정 일정은 삭제할 수 없어요.');
  if (r.confirmed && !slots.includes(r.confirmed)) { r.confirmed=null; r.attendees=[]; }
  r.name=name; r.count=count; r.slots=[...slots].sort();
  r.people.forEach(p=>{p.slots=(p.slots||[]).filter(s=>r.slots.includes(s));});
  r.updatedAt=new Date().toISOString(); save();
  groupDraft=null; voteRoom=null; go('status'); toast('모임과 일정을 수정했어요.');
}

let activeRound=0, guestRound=-1, expenseEdit=null, expenseDrafts={}, pendingResult=false, resultPersonId='';
function meetingPeople() { return r.people.filter(p=>!p.settlementOnly); }
function showDialog(title, message, label, danger, onConfirm, initialValue=null, fieldLabel="차수 이름") {
  const dialog=document.createElement('dialog');
  dialog.className='app-dialog';
  dialog.innerHTML=`<form method="dialog"><h2></h2><p></p>
    ${initialValue!==null?'<label class="field-label" for="dialogValue"></label><input id="dialogValue" maxlength="40">':''}
    <div class="dialog-actions"><button class="btn outline" value="cancel">취소</button>
    <button class="btn ${danger?'danger':'primary'}" value="confirm"></button></div></form>`;
  dialog.querySelector('h2').textContent=title;
  dialog.querySelector('p').textContent=message;
  dialog.querySelector('[value="confirm"]').textContent=label;
  const input=dialog.querySelector('input');
  if (input) { input.value=initialValue; dialog.querySelector('label[for=dialogValue]').textContent=fieldLabel; }
  dialog.addEventListener('close',()=>{
    if (dialog.returnValue==='confirm') onConfirm(input?.value);
    dialog.remove();
  },{once:true});
  document.body.append(dialog); dialog.showModal();
  if (input) input.focus();
}
function deleteRoom(id) {
  const target=rooms[id];
  if (!target || !currentUser || !target.people.some(p=>p.id===uid)) return;
  const owner=target.owner===uid;
  showDialog(owner?'모임 삭제':'내 목록에서 삭제',
    owner?'"'+target.name+'" 모임과 일정, 정산 내역을 삭제할까요?':'"'+target.name+'" 모임을 내 목록에서 삭제할까요? 다른 참여자의 모임은 유지돼요.',
    owner?'모임 삭제':'목록에서 삭제',true,()=>{
    if (owner) {
      delete rooms[id];
      const removed=JSON.parse(localStorage.getItem('ongiRemovedRooms') || '[]');
      localStorage.setItem('ongiRemovedRooms',JSON.stringify([...new Set([...removed,id])]));
      save();
    } else {
      const key='ongiHiddenRooms-'+uid;
      const hidden=JSON.parse(localStorage.getItem(key)||'[]');
      localStorage.setItem(key,JSON.stringify([...new Set([...hidden,id])]));
    }
    localStorage.setItem(currentUser.previewRole?'ongiPreviewExamplesSeeded':'ongiExamplesSeeded-'+uid,'1');
    if (r?.id===id) r=null;
    go('home'); toast(owner?'모임을 삭제했어요.':'내 목록에서 삭제했어요.');
  });
}
function roundTitle(i) { return (i+1)+'차'; }
function renameRound(i) {
  if (!isAdmin()) return;
  const round=r.rounds[i];
  showDialog(roundTitle(i)+' 수정','차수 이름을 입력할 수 있어요.','저장',false,value=>{
    round.label=String(value||'').trim().slice(0,40);
    r.updatedAt=new Date().toISOString(); save(); render(); toast('차수 이름을 저장했어요.');
  },round.label||'');
}
function startSettlement() {
  if (!isAdmin() || !r.confirmed) return;
  if (!r.rounds.length) addRound();
  go('settle');
}
function addRound() {
  if (!isAdmin() || !r.confirmed || r.rounds.length>=10) return toast('차수는 최대 10차까지 추가할 수 있어요.');
  r.settlementStarted=true;
  r.rounds.push({title:roundTitle(r.rounds.length),label:'',members:[...r.attendees],expenses:[]});
  activeRound=r.rounds.length-1; r.done=false; r.updatedAt=new Date().toISOString(); save(); render();
}
function removeRound(i) {
  if (!isAdmin()) return;
  showDialog(roundTitle(i)+' 삭제','이 차수의 지출 내역도 함께 삭제돼요.','삭제',true,()=>{
    r.rounds.splice(i,1);
    r.rounds.forEach((a,j)=>a.title=roundTitle(j));
    activeRound=Math.max(0,Math.min(i,r.rounds.length-1));
    expenseDrafts={}; expenseEdit=null; r.done=false; r.updatedAt=new Date().toISOString(); save(); render();
  });
}
function toggleRound(i) { activeRound=activeRound===i?-1:i; guestRound=-1; render(); }
function toggleGuestForm(i) { guestRound=guestRound===i?-1:i; render(); }
function addRoundGuest(i) {
  if (!isAdmin()) return;
  const name=$('guestName'+i).value.trim();
  if (!name) return toast('추가할 참석자 이름을 입력해 주세요.');
  const existing=r.people.find(p=>p.settlementOnly && p.name===name);
  const person=existing || {id:'guest-'+Math.random().toString(36).slice(2,10),name,avatar:'chick',slots:[],responded:false,settlementOnly:true};
  if (!existing) r.people.push(person);
  if (!r.rounds[i].members.includes(person.id)) r.rounds[i].members.push(person.id);
  guestRound=-1; r.done=false; r.updatedAt=new Date().toISOString(); save(); render();
  toast('해당 차수에 참석자를 추가했어요.');
}
function editGuest(id) {
  if (!isAdmin()) return;
  const person=r.people.find(p=>p.id===id && p.settlementOnly);
  if (!person) return;
  showDialog('추가 참석자 수정','모든 차수에 같은 이름이 적용돼요.','저장',false,value=>{
    const name=String(value || '').trim().slice(0,20);
    if (!name) return toast('이름을 입력해 주세요.');
    if (r.people.some(p=>p.id!==id && p.name===name)) return toast('같은 이름의 참석자가 있어요.');
    person.name=name; r.updatedAt=new Date().toISOString(); save(); render(); toast('참석자 이름을 수정했어요.');
  },person.name,'참석자 이름');
}
function deleteGuest(id) {
  if (!isAdmin()) return;
  const person=r.people.find(p=>p.id===id && p.settlementOnly);
  if (!person) return;
  if (r.rounds.some(rd=>rd.expenses.some(e=>e.payer===id || e.members.includes(id))))
    return toast('먼저 이 참석자가 포함된 지출의 결제자와 부담 인원을 수정해 주세요.');
  showDialog('추가 참석자 삭제',person.name+'님을 모든 차수의 정산 명단에서 삭제할까요?','삭제',true,()=>{
    r.rounds.forEach(rd=>{rd.members=rd.members.filter(x=>x!==id);});
    r.people=r.people.filter(p=>p.id!==id); r.done=false;
    r.updatedAt=new Date().toISOString(); save(); render(); toast('추가 참석자를 삭제했어요.');
  });
}
function loadConfirmed(i) {
  if (!isAdmin()) return;
  r.rounds[i].members=[...new Set([...r.rounds[i].members,...r.attendees])];
  r.updatedAt=new Date().toISOString(); save(); render(); toast('확정 참석자를 불러왔어요.');
}
function captureExpense(i) {
  if (!$('item'+i)) return;
  expenseDrafts[i]={name:$('item'+i).value,amount:$('amount'+i).value,payer:$('payer'+i).value,
    members:[...document.querySelectorAll('.cost'+i+':checked')].map(x=>x.value)};
}
function editExpense(i,j) {
  const e=r.rounds[i].expenses[j];
  if (!e || !(isAdmin() || e.payer===uid)) return;
  expenseEdit={i,j}; activeRound=i;
  expenseDrafts[i]={name:e.name,amount:e.amount,payer:e.payer,members:[...e.members]};
  render();
  document.querySelector('.expense-form')?.scrollIntoView({block:'nearest'});
}
function cancelExpenseEdit(i) { expenseEdit=null; delete expenseDrafts[i]; render(); }
function addExpense(i) {
  captureExpense(i);
  const d=expenseDrafts[i], round=r.rounds[i];
  if (!d || !d.name.trim() || !Number.isSafeInteger(Number(d.amount)) || Number(d.amount)<=0 || !d.payer || !d.members.length)
    return toast('지출 제목, 금액, 결제자와 부담 인원을 확인해 주세요.');
  const value={name:d.name.trim(),amount:Number(d.amount),payer:d.payer,members:d.members};
  if (expenseEdit?.i===i) {
    const old=round.expenses[expenseEdit.j];
    if (!old || !(isAdmin() || old.payer===uid)) return;
    round.expenses[expenseEdit.j]=isAdmin()?value:{...old,amount:value.amount};
    expenseEdit=null;
  } else {
    if (!isAdmin()) return;
    round.expenses.push(value);
  }
  delete expenseDrafts[i]; r.done=false; r.paidMap={}; r.updatedAt=new Date().toISOString(); save(); render();
  toast('지출을 저장했어요.');
}
function expenseForm(i,round) {
  const editing=expenseEdit?.i===i, restricted=editing && !isAdmin();
  const d=expenseDrafts[i] || {name:'',amount:'',payer:round.members.includes(uid)?uid:(round.members[0]||''),members:[...round.members]};
  const payers=r.people.filter(p=>round.members.includes(p.id) || p.id===d.payer);
  return `<form class="expense-form" oninput="captureExpense(${i})" onchange="captureExpense(${i})" onsubmit="event.preventDefault();addExpense(${i})">
    <h3>${icon('wallet',18)} ${editing?'지출 수정':'지출 추가'}</h3>
    <label class="field-label" for="item${i}">지출 제목</label><input id="item${i}" required value="${esc(d.name)}" ${restricted?'readonly':''} placeholder="지출 제목">
    <label class="field-label" for="amount${i}">결제 금액</label><input id="amount${i}" type="number" min="1" required value="${esc(d.amount)}" placeholder="원">
    <label class="field-label" for="payer${i}">결제자</label><select id="payer${i}" ${restricted?'disabled':''}>
      ${payers.map(p=>`<option value="${p.id}" ${p.id===d.payer?'selected':''}>${esc(p.name)}</option>`).join('')}</select>
    <span class="field-label">비용을 나눌 사람</span><div class="check-list">
      ${[...new Set([...round.members,...d.members])].map(id=>`<label><input class="cost${i}" type="checkbox" value="${id}" ${d.members.includes(id)?'checked':''} ${restricted?'disabled':''}>${personName(id)}</label>`).join('')}
    </div><button class="btn primary full" type="submit">${editing?'수정 저장':'지출 등록'}</button>
    ${editing?`<button class="btn text full" type="button" onclick="cancelExpenseEdit(${i})">취소</button>`:''}
  </form>`;
}
function settleView() {
  if (!r.confirmed) return `<section class="panel"><h2>먼저 일정을 확정해 주세요</h2>
    ${action('일정 조율하기',"go('schedule')",'primary full','arrow')}</section>`;
  return `<div class="stack settlement">
    <section class="panel"><span class="eyebrow">SETTLEMENT</span><h2>차수별 정산</h2>
      <p class="subtle">확정 참석자를 불러와 차수별 참석자와 지출을 조정해요.</p>
      ${isAdmin()?`<button class="btn primary full" ${r.rounds.length>=10?'disabled':''} onclick="addRound()">${icon('plus')} 차수 추가 · ${r.rounds.length}/10</button>`:''}</section>
    ${isAdmin() && r.people.some(p=>p.settlementOnly) ? `<section class="panel"><h2>추가 참석자 관리</h2>
      <p class="subtle">이름 수정은 모든 차수에 적용돼요. 삭제는 정산 명단 전체에서 제거해요.</p>
      ${r.people.filter(p=>p.settlementOnly).map(p=>`<div class="guest-manage"><span>${esc(p.name)}</span>
        <button type="button" class="btn outline small" onclick="editGuest('${p.id}')">수정</button>
        <button type="button" class="btn danger small" onclick="deleteGuest('${p.id}')">삭제</button></div>`).join('')}
    </section>`:''}
    ${r.rounds.map((round,i)=>`<section class="panel round-panel">
      <div class="panel-title"><button class="round-toggle" onclick="toggleRound(${i})" aria-expanded="${activeRound===i}">${roundTitle(i)} ${icon('chevron',17)}</button>
        ${isAdmin()?`<div class="button-row">${action('수정',`renameRound(${i})`,'outline small')}${action('삭제',`removeRound(${i})`,'danger small')}</div>`:''}</div>
      ${round.label?`<p class="round-label">${esc(round.label)}</p>`:''}
      ${activeRound===i?`<div class="round-content">
        <span class="field-label">차수별 참석자 · ${round.members.length}명</span>
        <p class="subtle">확정 참석자도 차수마다 체크를 해제할 수 있어요. 지출에 포함된 경우 해당 지출을 먼저 수정해 주세요.</p>
        <div class="check-list">${r.people.map(p=>`<label><input type="checkbox" ${round.members.includes(p.id)?'checked':''} ${isAdmin()?'':'disabled'}
          onchange="toggleRoundMember(${i},'${p.id}',this.checked)">${esc(p.name)}${p.settlementOnly?' · 추가':''}</label>`).join('')}</div>
        ${isAdmin()?`<div class="button-row">${action('확정 참석자 불러오기',`loadConfirmed(${i})`,'outline small')}
          ${action('참석자 추가',`toggleGuestForm(${i})`,'outline small','plus')}</div>
          ${guestRound===i?`<form class="inline-form guest-form" onsubmit="event.preventDefault();addRoundGuest(${i})">
            <input id="guestName${i}" required maxlength="20" placeholder="추가 참석자 이름"><button class="btn primary small">추가</button></form>`:''}`:''}
        <div class="expense-list">${round.expenses.map((e,j)=>`<div class="list-row"><div><strong>${esc(e.name)} · ${money(e.amount)}</strong>
          <div class="subtle">${personName(e.payer)} 결제 · ${e.members.map(personName).join(', ')}</div></div>
          <div class="button-row">${isAdmin() || e.payer===uid?action('수정',`editExpense(${i},${j})`,'outline small'):''}
          ${isAdmin()?action('삭제',`removeExpense(${i},${j})`,'danger small'):''}</div></div>`).join('')}</div>
        ${isAdmin() || expenseEdit?.i===i ? expenseForm(i,round):''}
      </div>`:''}
    </section>`).join('')}
    ${r.rounds.some(a=>a.expenses.length)?action('정산 결과 확인',"go('result')",'primary full','arrow'):''}
  </div>`;
}
function calculate() {
  const paid={}, owed={}, balance={}, pairs={}; let total=0;
  r.people.forEach(p=>{paid[p.id]=0; owed[p.id]=0;});
  r.rounds.forEach(round=>round.expenses.forEach(e=>{
    total+=e.amount; paid[e.payer]=(paid[e.payer]||0)+e.amount;
    const members=[...e.members], q=Math.floor(e.amount/members.length), rem=e.amount%members.length;
    members.forEach((id,i)=>{
      const share=q+(i<rem?1:0);
      owed[id]=(owed[id]||0)+share;
      if (id===e.payer || !share) return;
      const [a,b]=[id,e.payer].sort(), key=a+'|'+b;
      pairs[key] ||= {a,b,amount:0};
      pairs[key].amount+=id===a?share:-share;
    });
  }));
  r.people.forEach(p=>balance[p.id]=(paid[p.id]||0)-(owed[p.id]||0));
  const transfers=Object.values(pairs).filter(p=>p.amount!==0).map(p=>{
    const from=p.amount>0?p.a:p.b, to=p.amount>0?p.b:p.a, amount=Math.abs(p.amount);
    return {from,to,amount,key:from+'->'+to+':'+amount};
  });
  return {paid,owed,balance,total,transfers};
}
function expenseShare(e,id) {
  const members=[...e.members], i=members.indexOf(id);
  return i<0?0:Math.floor(e.amount/members.length)+(i<e.amount%members.length?1:0);
}
function selectResultPerson(id) { resultPersonId=id; render(); }
function openExpenseFromResult(i,j) { go('settle'); editExpense(i,j); }
function completeView() {
  return screenFrame('정산 완료',`<div class="share-heading">${mascot('chick')}
    <h1>정산 결과를 확인했어요!</h1><p>모임 홈에서 정산 내역을 다시 볼 수 있어요.</p></div>`,
    secondaryButton('정산 결과 다시 보기',"go('result',{returning:true})")+
    mainButton('내 모임으로 돌아가기',"go('home')"),"go('result',{returning:true})");
}

function resultView() {
  const c=calculate();
  if (!c.total) return `<section class="panel"><h2>아직 정산 결과가 없어요</h2>
    <p>지출이 등록되면 결과를 확인할 수 있어요.</p>
    ${action('모임 홈으로',"go('status')",'outline full')}</section>`;
  const id=resultPersonId && r.people.some(p=>p.id===resultPersonId)?resultPersonId:r.people.some(p=>p.id===uid)?uid:r.people[0]?.id;
  const person=r.people.find(p=>p.id===id);
  const personal=r.rounds.flatMap((round,i)=>round.expenses.filter(e=>e.members.includes(id) || e.payer===id)
    .map(e=>({e,i,share:expenseShare(e,id)})));
  const transfers=c.transfers.filter(t=>t.from===id || t.to===id);
  return `<div class="stack">
    <section class="panel"><span class="eyebrow">SETTLEMENT RESULT</span><h2>개인별 정산 결과</h2>
      <label class="field-label" for="resultPerson">확인할 멤버</label>
      <select id="resultPerson" onchange="selectResultPerson(this.value)">${r.people.map(p=>`<option value="${p.id}" ${p.id===id?'selected':''}>${esc(p.name)}</option>`).join('')}</select>
      <div class="result-highlight"><span>${esc(person?.name || '')} 부담액</span><strong>${money(c.owed[id])}</strong>
      <p>결제액 ${money(c.paid[id])} · ${c.balance[id]>0?'받을 금액':c.balance[id]<0?'보낼 금액':'차액'} ${money(Math.abs(c.balance[id]||0))}</p></div>
    </section>
    <section class="panel"><h2>부담액 계산 근거</h2>
      ${personal.map(({e,i,share})=>`<div class="list-row"><div><strong>${roundTitle(i)} · ${esc(e.name)}</strong>
      <div class="subtle">${money(e.amount)} ÷ ${e.members.length}명 · ${personName(e.payer)} 결제</div></div>
      <div class="button-row"><strong>${money(share)}</strong>
      ${isAdmin() || e.payer===uid ? action('수정',`openExpenseFromResult(${i},${r.rounds[i].expenses.indexOf(e)})`,'outline small'):''}</div></div>`).join('') || '<p class="subtle">부담하거나 결제한 지출이 없어요.</p>'}
    </section>
    <section class="panel"><h2>최종 송금 내역</h2>
      <p class="subtle">보낼 금액 ${money(transfers.filter(t=>t.from===id).reduce((s,t)=>s+t.amount,0))} · 받을 금액 ${money(transfers.filter(t=>t.to===id).reduce((s,t)=>s+t.amount,0))}</p>
      ${!transfers.some(t=>t.from===id)?'<p>보낼 금액 없음</p>':''}
      ${!transfers.some(t=>t.to===id)?'<p>받을 금액 없음</p>':''}
      ${transfers.map(t=>`<div class="list-row"><strong>${personName(t.from)} → ${personName(t.to)}</strong><strong>${money(t.amount)}</strong></div>`).join('') || '<p class="subtle">송금할 금액이 없어요.</p>'}
    </section>
    <section class="panel"><h2>전체 정산 내역</h2><p class="subtle">전체 지출 ${money(c.total)} · 최종 수정 ${esc(new Date(r.updatedAt).toLocaleString('ko-KR'))}</p>
      <p class="subtle">원 단위로 나눈 뒤 남은 금액은 부담 인원 목록 순서대로 1원씩 배분해요.</p>
      ${r.rounds.map((rd,i)=>`<div class="list-row"><div><strong>${roundTitle(i)}${rd.label?' · '+esc(rd.label):''}</strong>
        <div class="subtle">참석 ${rd.members.map(personName).join(', ') || '없음'}</div>
        <div class="subtle">${rd.expenses.map(e=>esc(e.name)+' '+money(e.amount)).join(' · ') || '지출 없음'}</div></div></div>`).join('')}
      <div class="table-wrap"><table><thead><tr><th>멤버</th><th>결제액</th><th>부담액</th></tr></thead><tbody>
      ${r.people.map(p=>`<tr><td>${esc(p.name)}</td><td>${money(c.paid[p.id])}</td><td>${money(c.owed[p.id])}</td></tr>`).join('')}
      </tbody></table></div>
      <h3 class="field-label">전체 송금 안내</h3>
      ${c.transfers.map(t=>`<div class="list-row"><span>${personName(t.from)} → ${personName(t.to)}</span><strong>${money(t.amount)}</strong></div>`).join('') || '<p class="subtle">송금할 금액이 없어요.</p>'}
      <div class="button-row">${isAdmin()?action('정산 수정',"go('settle')",'outline small'):''}
         ${c.total ? action('결과 링크 복사','copyResultLink()','primary small','copy'):''}</div>
    </section>
    ${isAdmin() && c.total ? action(r.done?'완료 화면 보기':'결과 확인 완료',r.done?"go('complete')":"finishRoom()",'primary full','check'):''}
  </div>`;
}
function finishRoom() {
  if (!isAdmin()) return;
  if (!calculate().total) return toast('지출을 먼저 등록해 주세요.');
  r.done=true; r.updatedAt=new Date().toISOString(); save(); go('complete');
}
function copyResultLink() {
  if (!r || !calculate().total) return toast('지출을 먼저 등록해 주세요.');
  const url=previewInviteUrl()+'&view=result';
  copyText(url,'정산 결과 링크를 복사했어요.');
}

// 화면 설계에 맞춘 모바일 웹 화면
let sheetDates=[], sheetMonth=null, sheetTimes=[], sheetClock='18:00', pendingProvider='', pendingNick='';
let chosenCandidate='', candidateSort='date', expandedPerson='', expandedResponse='', expenseSheet=null, resultSheet='';
function screenBar(title, back="go('home')", right='') {
  if (title==='모임 현황') back='statusBack()';
  return `<div class="screen-bar"><button type="button" class="screen-back" aria-label="뒤로" onclick="${back}">${icon('chevron',21)}</button><strong>${title}</strong><div class="screen-right">${right}</div></div>`;
}

function screenFrame(title,body,footer='',back="go('home')",right='') {
  return `<div class="screen-frame">${screenBar(title,back,right)}<div class="screen-content">${body}</div>${footer?`<div class="screen-footer">${footer}</div>`:''}</div>`;
}
function mainButton(label,handler,disabled=false) {
  return `<button type="button" class="btn primary full screen-primary" ${disabled?'disabled':''} onclick="${handler}">${label}</button>`;
}
function secondaryButton(label,handler) { return `<button type="button" class="btn outline full screen-secondary" onclick="${handler}">${label}</button>`; }
function openSheet(title,body,footer='',subtitle='') {
  const old=document.querySelector('.prototype-sheet'); if (old) old.remove();
  const d=document.createElement('dialog'); d.className='prototype-sheet';
  d.innerHTML=`<div class="sheet-handle"></div><div class="sheet-head"><h2>${title}</h2><button type="button" class="sheet-close" aria-label="닫기" onclick="closeSheet()">×</button></div>
    ${subtitle?`<p class="sheet-subtitle">${subtitle}</p>`:''}<div class="sheet-body">${body}</div>${footer?`<div class="sheet-footer">${footer}</div>`:''}`;
  document.body.append(d); d.addEventListener('close',()=>d.remove(),{once:true}); d.showModal();
}
function closeSheet() { document.querySelector('.prototype-sheet')?.close(); }
function go(p) {
  const publicPages=['landing','login','signup','profileCreate'];
  if (!currentUser && !publicPages.includes(p)) p='login';
  page=p;
  if (p==='create') { selectedDates=[]; createTimes=[]; calendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1); }
  if (p==='schedule') voteRoom=null;
  if (p==='settle') { activeRound=0; guestRound=-1; expenseEdit=null; expenseDrafts={}; }
  if (p==='compare') { chosenCandidate=''; candidateSort='date'; }
  if (p==='result') { expandedPerson=''; resultPersonId=''; }
  if (location.hash!=='#'+p) history.pushState(null,'','#'+p);
  render(); window.scrollTo({top:0,behavior:'instant'});
}
function routeFromHash() {
  const p=location.hash.slice(1), publicPages=['landing','login','signup','profileCreate'];
  const memberPages=['home','create','join','share','status','schedule','responses','compare','submitted','settle','result','profile','complete','edit','receipt','inviteShared'];
  page=publicPages.includes(p)?p:memberPages.includes(p)&&currentUser&&(['home','create','profile'].includes(p)||r)?p:'landing';
  render();
}
function render() {
  document.body.className='screen-'+page;
  document.body.classList.toggle('is-landing',page==='landing');
  document.body.classList.toggle('is-auth',['login','signup','profileCreate'].includes(page));
  document.body.classList.toggle('show-main-header',page==='home');
  updateHeaderUI();
  let html='';
  if (page==='landing') html=landingView();
  else if (page==='login'||page==='signup') html=authView(page);
  else if (page==='profileCreate') html=profileCreateView();
  else if (!currentUser) html=authView('login');
  else if (page==='home') html=homeView();
  else if (page==='create') html=createView();
  else if (page==='profile') html=profileView();
  else if (page==='edit' && r) html=editGroupView();
  else if (page==='join' && r) html=joinView();
  else if (page==='share' && r) html=shareView();
  else if (page==='complete' && r) html=completeView();
  else if (r) {
    const views={status:statusView,schedule:scheduleView,responses:responsesView,compare:compareView,submitted:submittedView,settle:settleView,result:resultView,receipt:receiptView};
    html=views[page]?views[page]():homeView();
  } else html=homeView();
  app.innerHTML=html;
}
function updateHeaderUI() {
  $('headerNav').innerHTML=currentUser?`<button class="header-avatar" aria-label="프로필" onclick="go('profile')">${mascot(currentUser.avatar)}</button>`:'';
}
function landingView() {
  const days=Array.from({length:35},(_,i)=>i<2||i>32?'<span></span>':`<span class="${[25,27,28].includes(i)?'preview-picked':''}">${i-1}</span>`).join('');
  return `<div class="landing-screen"><div class="landing-scroll"><div class="landing-heading"><h1>일정부터 정산까지,</h1><div class="landing-wordline"><button type="button" class="brand-home" aria-label="옹기종기 랜딩페이지로" onclick="go('landing')"><img src="assets/wordmark.png" alt="옹기종기"></button><strong>여기서!</strong></div><p>친구들과 링크 하나로 모여요.</p></div>
    <div class="landing-example"><div class="preview-screen"><div class="preview-top"><span>${icon('back',16)}</span><strong>가능한 일정 선택</strong><span></span></div>
    <h2>우리들의 연말 모임</h2><p>참석할 수 있는 날짜와 시간을 모두 골라 주세요.</p>
    <div class="preview-calendar"><div class="calendar-head"><span>‹</span><strong>2026년 12월</strong><span>›</span></div><div class="sample-grid">${['일','월','화','수','목','금','토'].map(d=>`<small>${d}</small>`).join('')}${days}</div></div>
    <div class="sample-time"><strong>12월 26일 (토)</strong><span>✓ 18:00</span><span>✓ 19:00</span></div>
    <div class="sample-time"><strong>12월 27일 (일)</strong><span>✓ 19:00</span></div></div></div></div>
    <div class="screen-footer">${mainButton('시작하기',"go('login')")}
    <div class="preview-links"><button onclick="startOwnerPreview()">모임장 체험</button><button onclick="startParticipantPreview()">참여자 체험</button></div></div></div>`;
}
function socialChoices() {
  const signup=page==='signup';
  return `<div class="social-stack">${['카카오','네이버','Apple','Google'].map((p,i)=>`<button type="button" class="social ${['kakao','naver','apple','google'][i]}" onclick="providerDemo('${p}')">${p}로 ${signup?'시작하기':'계속하기'}</button>`).join('')}</div>`;
}
function authView(mode) {
  const signup=mode==='signup', invited=Boolean(pendingInvite);
  return screenFrame(invited?'간편 로그인':signup?'회원가입':'로그인',`<div class="social-screen"><button type="button" class="brand-home" aria-label="옹기종기 랜딩페이지로" onclick="go('landing')"><img class="auth-wordmark" src="assets/wordmark.png" alt="옹기종기"></button>
    <h1>${invited?esc(pendingInvite.people.find(p=>p.id===pendingInvite.owner)?.name || '모임장')+'님께 초대받은 모임으로':signup?'옹기종기에 오신 걸 환영해요':'만나서 반가워요'}</h1>
    <p>${invited?esc(pendingInvite.name):'사용할 계정을 선택해 주세요.'}</p>${socialChoices()}
    ${invited?'':`<div class="auth-switch">${signup?'이미 가입했나요?':'처음 이용하나요?'} <button onclick="go('${signup?'login':'signup'}')">${signup?'로그인':'회원가입'}</button></div>`}
    <p class="demo-note">소셜 로그인 체험 모드</p></div>`, '',"go('landing')");
}
function providerDemo(provider) {
  const email=({'카카오':'kakao','네이버':'naver','Apple':'apple','Google':'google'})[provider]+'@ongi-demo.local';
  const user=accounts()[email];
  if (user) return sessionStart(user);
  pendingProvider=provider; pendingNick=''; go('profileCreate');
}
function profileCreateView() {
  return screenFrame('프로필 만들기',`<div class="profile-screen"><h1>프로필 만들기</h1><p>모임에서 사용할 이름과 캐릭터를 정해요.</p>
    <div class="profile-preview">${mascot('chick')}<div><span>프로필 미리보기</span><strong id="previewNick">닉네임</strong></div></div>
    <label class="field-label" for="signupNick">닉네임</label><input id="signupNick" maxlength="20" placeholder="닉네임 입력" oninput="updateProfilePreview()">
    <div onchange="updateProfilePreview()">${pickerHtml()}</div></div>`,mainButton('프로필 저장','saveNewProfile()'),"go('login')");
}
function saveNewProfile() {
  const nick=$('signupNick').value.trim(); if (!nick) return toast('닉네임을 입력해 주세요.');
  const email=({'카카오':'kakao','네이버':'naver','Apple':'apple','Google':'google'})[pendingProvider]+'@ongi-demo.local';
  const user={id:'user-'+Math.random().toString(36).slice(2,12),email,nick,avatar:chosenAvatar()};
  const list=accounts(); list[email]=user; localStorage.setItem('ongiDemoAccounts',JSON.stringify(list)); sessionStart(user);
}
function visibleHomeRooms() {
  const hidden=new Set(JSON.parse(localStorage.getItem('ongiHiddenRooms-'+uid)||'[]'));
  const all=Object.values(rooms).filter(a=>!hidden.has(a.id)&&a.people.some(p=>p.id===uid))
    .sort((a,b)=>new Date(b.updatedAt)-new Date(a.updatedAt));
  const seen=new Set();
  const examples=all.filter(a=>a.exampleGroup||a.name.includes('(예시)'))
    .sort((a,b)=>Number(b.id.startsWith('preview-v3-'))-Number(a.id.startsWith('preview-v3-')));
  const keep=new Set(examples.filter(a=>{
    const kind=a.rounds.length||a.name.includes('정산')?'settlement':'schedule';
    if(seen.has(kind)) return false;
    seen.add(kind); return true;
  }).map(a=>a.id));
  const exampleIds=new Set(examples.map(a=>a.id));
  return all.filter(a=>!exampleIds.has(a.id)||keep.has(a.id));
}
function homeView() {
  ensureExamples();
  const mine=visibleHomeRooms();
  return `<div class="screen-frame home-screen"><div class="screen-content"><h1>내 모임</h1>
    ${mine.length?`<div class="home-list">${mine.map(a=>{const progress=getRoomProgress(a), settled=a.rounds.length>0;
      const label=settled?'결과 공유':progress.statusText;
      const dest=settled?(a.owner===uid?'settle':'result'):a.confirmed?'status':a.owner===uid?'responses':'schedule';
      return `<article class="home-card"><div class="home-card-main"><span class="home-card-icon ${settled?'receipt-icon':''}">${icon(settled?'wallet':'calendar',22)}</span>
      <div><h3>${esc(a.name)}</h3><p>${a.confirmed?esc(displayDate(a.confirmed))+' · '+a.people.filter(p=>!p.settlementOnly).length+'명':a.people.filter(p=>p.responded&&!p.settlementOnly).length+'명 응답'}</p></div>
      <span class="status-pill ${settled?'shared-pill':''}">${label}</span></div>
      <button class="home-card-link" onclick="openRoom('${a.id}','${dest}')">${settled?'정산 내역 보기':a.confirmed?'모임 현황 보기':a.owner===uid?'응답 현황 보기':'일정 응답하기'}</button>
      <div class="card-management">${a.owner===uid?`<button onclick="startGroupEdit('${a.id}')">모임·일정 수정</button>`:''}<button onclick="deleteRoom('${a.id}')">${a.owner===uid?'모임 삭제':'내 목록에서 삭제'}</button></div></article>`;}).join('')}</div>`:
    `<div class="empty-home"><img class="empty-home-art" src="assets/empty_meeting.png" alt=""><h2>아직 모임이 없어요</h2><p>새 모임을 만들거나 받은 링크로 참여해 보세요.</p><button class="subtle-link" onclick="restoreHomeExamples()">예시 모임 다시 추가하기</button></div>`}</div>
    <div class="screen-footer">${mainButton('새 모임 만들기',"go('create')")}${secondaryButton('초대 링크로 참여','toggleLinkEntry()')}
    ${linkEntryOpen?`<form class="link-entry" onsubmit="event.preventDefault();joinByLink()"><input id="joinLinkInput" type="url" required placeholder="초대 링크 붙여넣기"><button class="btn primary full">링크 열기</button></form>`:''}
    ${currentUser.previewRole?`<button class="subtle-link" onclick="go('landing')">체험 역할 바꾸기</button>`:''}</div></div>`;
}
function restoreHomeExamples() {
  if (!currentUser) return;
  const seedKey=currentUser.previewRole?'ongiPreviewExamplesSeeded':'ongiExamplesSeeded-'+uid;
  localStorage.removeItem(seedKey);
  localStorage.removeItem('ongiVisibleExamples-'+uid);
  if (currentUser.previewRole) localStorage.removeItem('ongiVisibleExamples-'+PREVIEW_OWNER.id);
  ensureExamples();
  const examples=Object.values(rooms).filter(a=>isExampleRoom(a)&&a.people.some(p=>p.id===uid));
  const ids=new Set(examples.map(a=>a.id));
  const hiddenKey='ongiHiddenRooms-'+uid;
  const hidden=JSON.parse(localStorage.getItem(hiddenKey)||'[]');
  localStorage.setItem(hiddenKey,JSON.stringify(hidden.filter(id=>!ids.has(id))));
  const removed=JSON.parse(localStorage.getItem('ongiRemovedRooms')||'[]');
  localStorage.setItem('ongiRemovedRooms',JSON.stringify(removed.filter(id=>!ids.has(id))));
  render();
  toast('예시 모임을 다시 추가했어요.');
}
function createView() {
  return screenFrame('모임 만들기',`<div class="create-screen"><label class="field-label" for="name">모임 이름</label>
    <div class="name-input"><input id="name" maxlength="40" oninput="updateCreateButton()" placeholder="모임 이름을 입력해 주세요">${icon('edit',18)}</div>
    <section class="create-step"><div class="step-heading"><h2><span>1</span> 후보 날짜를 골라요</h2><button class="btn outline small" onclick="openDateSheet()">${icon('calendar',16)} 날짜 선택</button></div>
    <div id="chosenDates" class="selection-chips">${dateChips()}</div></section>
    <section class="create-step"><div class="step-heading"><h2><span>2</span> 후보 시간을 골라요</h2><button class="btn outline small" onclick="openCandidateTimeSheet()">＋ 시간 선택</button></div>
    <div id="chosenTimes" class="selection-chips">${timeChips()}</div><p>선택한 모든 날짜에 같은 시간 후보를 적용해요.</p></section>
    <input type="hidden" id="count" value="4"></div>`,mainButton('초대 링크 만들기','createRoom()',true),"go('home')");
}
function dateChips() { return selectedDates.length?selectedDates.map(d=>`<button class="selection-chip" onclick="removeCreateDate('${d}')">${esc(displayDate(d))} <span>×</span></button>`).join(''):'<p>날짜를 선택해 주세요.</p>'; }
function timeChips() { return createTimes.length?createTimes.map(t=>`<button class="selection-chip" onclick="removeCreateTime('${t}')">${esc(t)} <span>×</span></button>`).join(''):'<p>시간을 선택해 주세요.</p>'; }
function refreshCreateChips() { updateCreateButton(); if ($('chosenDates')) $('chosenDates').innerHTML=dateChips(); if ($('chosenTimes')) $('chosenTimes').innerHTML=timeChips(); }
function removeCreateDate(d) { selectedDates=selectedDates.filter(x=>x!==d); refreshCreateChips(); }
function removeCreateTime(t) { createTimes=createTimes.filter(x=>x!==t); refreshCreateChips(); }
function openDateSheet() {
  sheetDates=[...selectedDates]; sheetMonth=new Date(calendarMonth);
  openSheet('후보 날짜를 골라요',`<p>여러 날짜를 선택할 수 있어요.</p><div id="sheetCalendar"></div><h3>선택한 날짜</h3><div id="sheetDateChips" class="selection-chips"></div>`,mainButton('선택한 날짜 적용하기','applyDates()'));
  drawDateSheet();
}
function drawDateSheet() {
  const y=sheetMonth.getFullYear(),m=sheetMonth.getMonth(),start=new Date(y,m,1).getDay(),days=new Date(y,m+1,0).getDate();
  $('sheetCalendar').innerHTML=`<div class="sheet-calendar"><div class="calendar-head"><button class="icon-btn" onclick="sheetShiftMonth(-1)">${icon('back',17)}</button><strong>${y}년 ${m+1}월</strong><button class="icon-btn" onclick="sheetShiftMonth(1)">${icon('arrow',17)}</button></div>
    <div class="calendar-grid">${['일','월','화','수','목','금','토'].map(d=>`<span class="weekday">${d}</span>`).join('')}${'<span></span>'.repeat(start)}
    ${Array.from({length:days},(_,i)=>{const key=dateKey(new Date(y,m,i+1)); return `<button class="day ${sheetDates.includes(key)?'selected':''}" ${key<dateKey(new Date())?'disabled':''} onclick="sheetPickDate('${key}')">${i+1}</button>`;}).join('')}</div></div>`;
  $('sheetDateChips').innerHTML=sheetDates.map(d=>`<button class="selection-chip" onclick="sheetPickDate('${d}')">${esc(displayDate(d))} ×</button>`).join('') || '<p>선택한 날짜가 없어요.</p>';
}
function sheetShiftMonth(n) { sheetMonth=new Date(sheetMonth.getFullYear(),sheetMonth.getMonth()+n,1); drawDateSheet(); }
function sheetPickDate(d) { sheetDates=sheetDates.includes(d)?sheetDates.filter(x=>x!==d):[...sheetDates,d].sort(); drawDateSheet(); }
function applyDates() { selectedDates=[...sheetDates]; calendarMonth=new Date(sheetMonth); closeSheet(); refreshCreateChips(); }
function openCandidateTimeSheet() {
  sheetTimes=[...createTimes]; sheetClock='18:00';
  openSheet('후보 시간을 골라요',`<div class="sheet-clock" id="sheetClock"></div>
    <button type="button" class="btn outline full" id="addSheetTime" onclick="addSheetTime()">18:00 추가하기</button>
    <label class="any-time"><input type="checkbox" id="anyTime"> 아무 때나 가능</label>
    <h3>추가한 후보 시간</h3><div id="sheetTimeChips" class="selection-chips"></div>`,mainButton('선택한 시간 적용하기','applyTimes()'),'휠을 돌려 시간을 고르고 하나씩 추가해 주세요.');
  drawSheetClock(); drawSheetTimes(); $('anyTime').checked=sheetTimes.includes('아무 때나');
}
function drawSheetClock() {
  const [h,m]=sheetClock.split(':').map(Number), row=40;
  $('sheetClock').innerHTML=`<div class="sheet-wheel-highlight"></div>${[24,60].map((n,i)=>`<div class="sheet-wheel" tabindex="0" data-column="${i}">${Array.from({length:n},(_,j)=>`<button type="button" data-index="${j}">${String(j).padStart(2,'0')}${i?'분':'시'}</button>`).join('')}</div>`).join('')}`;
  const wheels=[...document.querySelectorAll('.sheet-wheel')];
  const values=[h,m];
  function update(i) {
    values[i]=Math.max(0,Math.min(i?59:23,Math.round(wheels[i].scrollTop/row)));
    sheetClock=String(values[0]).padStart(2,'0')+':'+String(values[1]).padStart(2,'0');
    if ($('addSheetTime')) $('addSheetTime').textContent=sheetClock+' 추가하기';
    [...wheels[i].children].forEach((el,j)=>el.classList.toggle('wheel-selected',j===values[i]));
  }
  wheels.forEach((w,i)=>{
    w.addEventListener('scroll',()=>update(i),{passive:true});
    w.addEventListener('click',e=>{const b=e.target.closest('[data-index]'); if(b) { w.scrollTo({top:Number(b.dataset.index)*row,behavior:'instant'}); update(i); }});
    w.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();w.scrollTo({top:Math.max(0,Math.min(i?59:23,values[i]+(e.key==='ArrowDown'?1:-1)))*row,behavior:'smooth'});}});
    w.scrollTop=values[i]*row; update(i);
  });
}
function drawSheetTimes() {
  $('sheetTimeChips').innerHTML=sheetTimes.map(t=>`<button class="selection-chip" onclick="removeSheetTime('${t}')">${esc(t)} ×</button>`).join('') || '<p>추가한 시간이 없어요.</p>';
}
function addSheetTime() { if (!sheetTimes.includes(sheetClock)) sheetTimes.push(sheetClock); sheetTimes=sheetTimes.filter(t=>t!=='아무 때나').sort(); $('anyTime').checked=false; drawSheetTimes(); }
function removeSheetTime(t) { sheetTimes=sheetTimes.filter(x=>x!==t); if(t==='아무 때나') $('anyTime').checked=false; drawSheetTimes(); }
function applyTimes() {
  if ($('anyTime').checked) sheetTimes=['아무 때나'];
  createTimes=[...sheetTimes]; closeSheet(); refreshCreateChips();
}
function shareView() {
  return screenFrame('모임 만들기',`<div class="celebration-screen"><div class="envelope-art">${mascot('chick')}<div class="envelope-fold"></div></div>
    <h1>모임이 만들어졌어요!</h1><p>${esc(r.name)}</p></div>
    <div class="invite-link-box"><label>초대 링크</label><div><span>${esc(previewInviteUrl())}</span><button onclick="copyText(previewInviteUrl(),'초대 링크를 복사했어요.')">복사하기</button></div></div>`,
    mainButton('공유하기','shareInvite()')+secondaryButton('모임 현황 보기',"go('responses')"),"go('status')");
}
async function shareInvite() {
  const url=previewInviteUrl();
  if (navigator.share) { try { await navigator.share({title:r.name,url}); return; } catch(e) { if(e.name==='AbortError') return; } }
  await copyText(url,'초대 링크를 복사했어요.');
}
function joinView() {
  return screenFrame('모임 초대',`<div class="invitation-screen"><div class="envelope-art">${mascot('chick')}<div class="envelope-fold"></div></div>
    <div class="invitation-card"><h1>${esc(r.name)}</h1><p><strong>${esc(r.people.find(p=>p.id===r.owner)?.name || '모임장')}</strong>님이 모임에 초대했어요.</p>
    <div class="info-row"><span>초대자</span><strong>${esc(r.people.find(p=>p.id===r.owner)?.name || '모임장')}</strong></div>
    <div class="info-row"><span>참여 인원</span><strong>${r.people.length}명</strong></div></div></div>`,mainButton('모임 참여하기','joinNow()'),"go('home')");
}
function scheduleView() {
  if (r.confirmed) return statusView();
  prepareVote();
  const dates=[...new Set(r.slots.map(s=>s.slice(0,10)))].sort();
  return screenFrame('일정 응답',`<div class="schedule-screen"><h1>${esc(r.name)}</h1><p>참석할 수 있는 날짜와 시간을 모두 골라 주세요.</p>
    <div class="step-heading"><h2>가능한 날짜를 골라요</h2><span>후보 ${dates.length}일</span></div>
    <button class="btn outline full" onclick="selectAllVotes()">모든 후보 일정 선택</button>
    <div class="vote-calendar-wrap">${voteCalendarHtml()}</div>
    <h2>가능한 시간을 골라요</h2>
    ${dates.map(d=>`<div class="vote-times"><strong>${esc(displayDate(d))}</strong><div class="time-chips">${r.slots.filter(s=>s.startsWith(d+' ')).map(s=>`<button class="time-chip ${voteSlots.has(s)?'selected':''}" onclick="toggleVote('${s}')">${voteSlots.has(s)?'✓ ':''}${esc(s.slice(11))}</button>`).join('')}</div></div>`).join('')}
    <label class="any-time"><input type="checkbox" ${noAvailability?'checked':''} onchange="chooseNoAvailability(this.checked)"> 참석 가능한 일정 없음</label></div>`,
    mainButton('일정 제출하기','saveCalendarVote()',!voteSlots.size&&!noAvailability)+
    (r.people.find(p=>p.id===uid)?.responded?secondaryButton('응답 취소','cancelCalendarVote()'):''),isAdmin()?"go('responses')":"go('home')");
}
function selectAllVotes() { voteSlots=new Set(r.slots); noAvailability=false; render(); }
function saveCalendarVote() {
  const me=r.people.find(p=>p.id===uid); if (!me || r.confirmed || (!voteSlots.size&&!noAvailability)) return;
  me.slots=[...voteSlots].filter(s=>r.slots.includes(s)).sort(); me.responded=true;
  r.updatedAt=new Date().toISOString(); save(); go('submitted');
}
function submittedView() {
  const me=r.people.find(p=>p.id===uid), dates=[...new Set((me?.slots||[]).map(s=>s.slice(0,10)))];
  return screenFrame('일정 응답',`<div class="celebration-screen"><div class="response-illustration"><img src="assets/response-chick.png" alt="초대장을 든 병아리"></div>
    <span class="status-pill">제출 완료</span><h1>가능한 일정을 선택했어요</h1><p>확정된 일정은 모임 현황에서 확인할 수 있어요.</p></div>
    <div class="plain-card"><h3>${esc(r.name)}</h3>${dates.map(d=>`<div class="info-row"><strong>${esc(displayDate(d))}</strong><span>${me.slots.filter(s=>s.startsWith(d+' ')).map(s=>esc(s.slice(11))).join(' · ')}</span></div>`).join('') || '<p>참석 가능한 일정 없음</p>'}</div>`,
    mainButton('모임 현황 보기',isAdmin()?"go('responses')":"go('status')"),"go('schedule')");
}
function toggleResponse(id) { expandedResponse=expandedResponse===id?'':id; render(); }
function responseRows(people) {
  return `<div class="plain-card response-list">${people.map(p=>`<div class="response-item"><button class="response-row" onclick="toggleResponse('${p.id}')">
    <span class="response-mark ${p.responded?'answered':''}">${p.responded?'✓':'·'}</span><strong>${esc(p.name)}</strong>${p.id===r.owner?'<small>총무</small>':''}
    <span class="row-end">${p.responded?p.slots.length+'개 선택':'미응답'} ⌄</span></button>
    ${expandedResponse===p.id?`<div class="response-detail">${[...new Set(p.slots.map(s=>s.slice(0,10)))].map(d=>`<div class="info-row"><span>${esc(displayDate(d))}</span><strong>${p.slots.filter(s=>s.startsWith(d+' ')).map(s=>esc(s.slice(11))).join(' · ')}</strong></div>`).join('') || '<p>선택한 일정이 없어요.</p>'}</div>`:''}</div>`).join('')}</div>`;
}
function responsesView() {
  if (r.confirmed) return statusView();
  const people=meetingPeople(), answered=people.filter(p=>p.responded), waiting=people.filter(p=>!p.responded), pct=people.length?Math.round(answered.length/people.length*100):0;
  return screenFrame('응답 현황',`<div class="response-screen"><h1>${esc(r.name)}</h1>
    <div class="progress-card"><div><strong>${answered.length?'총 '+people.length+'명 중 '+answered.length+'명 응답했어요':'아직 응답한 사람이 없어요'}</strong><p>${waiting.length?waiting.length+'명의 응답을 기다리고 있어요.':'후보별 인원을 비교해 보세요.'}</p></div>${mascot('chick')}
    <div class="progress-line"><i style="width:${pct}%"></i></div><small>${pct}%</small></div>
    <button class="subtle-link" onclick="go('schedule')">내 일정 응답하기</button>
    ${waiting.length?`<h3>미응답 · ${waiting.length}</h3>${responseRows(waiting)}`:''}
    ${answered.length?`<h3>응답 완료 · ${answered.length}</h3>${responseRows(answered)}`:''}</div>`,
    mainButton('후보별 인원 보기',"go('compare')",!answered.length),"go('home')",`<button onclick="render();toast('응답 현황을 새로 확인했어요.')">새로고침</button>`);
}
function selectCandidate(s) { chosenCandidate=s; render(); }
function changeCandidateSort() { candidateSort=candidateSort==='date'?'count':'date'; render(); }
function confirmChosen() { const i=r.slots.indexOf(chosenCandidate); if(i>=0) confirmSlot(i); }
function compareView() {
  const ranked=r.slots.map(s=>({s,n:meetingPeople().filter(p=>p.slots.includes(s)).length}));
  const max=Math.max(0,...ranked.map(x=>x.n));
  ranked.sort((a,b)=>candidateSort==='count'?b.n-a.n||a.s.localeCompare(b.s):a.s.localeCompare(b.s));
  const chosen=chosenCandidate?displayDate(chosenCandidate)+' 확정':'일정 확정하기';
  return screenFrame('일정 확정',`<div class="progress-card compare-banner"><div><p>${esc(r.name)}</p><strong>언제 가장 많이 모일까요?</strong><p>${meetingPeople().filter(p=>p.responded).length}명 응답했어요.</p></div>${mascot('chick')}</div>
    <div class="step-heading"><h2>후보 일정</h2><button class="subtle-link" onclick="changeCandidateSort()">${candidateSort==='date'?'날짜순':'인원순'} ⌄</button></div>
    <div class="candidate-list">${ranked.map(({s,n})=>`<button class="candidate-row ${chosenCandidate===s?'chosen':''}" onclick="selectCandidate('${s}')">
      <span class="radio-mark">${chosenCandidate===s?'✓':''}</span><strong>${esc(displayDate(s))}</strong>${n===max&&n>0?'<small>추천</small>':''}<span class="row-end">${n}명</span></button>`).join('')}</div>`,
    isAdmin()?mainButton(chosen,'confirmChosen()',!chosenCandidate||!ranked.find(x=>x.s===chosenCandidate)?.n):'',"go('responses')");
}
function statusView() {
  if (!r.confirmed) return responsesView();
  return screenFrame('모임 현황',`<div class="status-screen"><div class="progress-card"><div><span class="status-pill">일정 확정</span><h1>${esc(r.name)}</h1><strong>${esc(displayDate(r.confirmed))}</strong></div>${mascot('chick')}</div>
    <h2>확정 참석자 · ${r.attendees.length}명</h2><div class="plain-card attendee-grid">${r.attendees.map(id=>{const p=r.people.find(x=>x.id===id);return p?`<div>${mascot(p.avatar)}<strong>${esc(p.name)}</strong></div>`:'';}).join('')}</div>
    ${isAdmin()&&!r.settlementStarted?`<button class="subtle-link" onclick="reopenSchedule()">확정 취소하고 다시 조율</button>`:''}</div>`,
    isAdmin()?mainButton(r.rounds.length?'정산하기':'이 모임 정산 시작','startSettlement()'):mainButton(r.rounds.length?'정산 결과 보기':'내 모임으로',r.rounds.length?"go('result')":"go('home')"),"go('home')");
}
function startSettlement() { if (isAdmin()&&r.confirmed) go('settle'); }
function openExpenseSheet(i,j=-1) {
  if (!isAdmin() && (j<0 || r.rounds[i]?.expenses[j]?.payer!==uid)) return;
  if (i>=10) return toast('차수는 최대 10차까지 추가할 수 있어요.');
  const round=r.rounds[i], old=round?.expenses[j];
  expenseSheet={i,j,name:old?.name||'',amount:old?.amount||'',payer:old?.payer||uid,
    members:[...(old?.members||round?.members||r.attendees)],guests:[]};
  if (!r.people.some(p=>p.id===expenseSheet.payer)) expenseSheet.payer=r.attendees[0]||'';
  const restricted=!isAdmin();
  openSheet(roundTitle(i)+(old?' 지출 수정':' 지출 입력'),`<div class="expense-sheet-form">
    <label class="field-label" for="sheetItem">지출 이름</label><input id="sheetItem" value="${esc(expenseSheet.name)}" placeholder="예. 저녁 식사" ${restricted?'readonly':''}>
    <label class="field-label" for="sheetAmount">결제 금액</label><div class="amount-field"><input id="sheetAmount" type="number" min="1" step="1" value="${esc(expenseSheet.amount)}" placeholder="0" oninput="updateSheetCost()"><span>원</span></div>
    <div class="payer-line"><label class="field-label" for="sheetPayer">결제자</label><select id="sheetPayer" ${restricted?'disabled':''}></select></div>
    <div class="step-heading"><h3>비용을 나눌 사람</h3><span id="sheetMemberCount"></span></div>
    <div id="sheetMembers" class="selection-chips"></div>
    ${restricted?'':`<button type="button" class="subtle-link" onclick="toggleSheetGuest()">＋ 참석자 추가</button>
    <div id="sheetGuestForm" class="sheet-guest-form" hidden><label class="field-label" for="sheetGuestName">이름</label><div class="inline-form"><input id="sheetGuestName" maxlength="20" placeholder="이름 입력"><button type="button" class="btn primary small" onclick="addSheetGuest()">추가</button></div></div>`}
    <div class="info-row cost-summary"><span>1인당 부담액</span><strong id="sheetCost">—</strong></div>
    ${old&&isAdmin()?`<div class="button-row"><button class="subtle-link" onclick="renameRoundFromSheet(${i})">차수 이름 수정</button><button class="subtle-link" onclick="deleteExpenseFromSheet(${i},${j})">지출 삭제</button></div>`:''}</div>`,
    mainButton('저장하기','saveExpenseSheet()'), !old&&i>0?(roundTitle(i-1)+'를 저장하면 다음 차수를 추가할 수 있어요.'):'');
  drawExpensePeople(); updateSheetCost();
}
function drawExpensePeople() {
  const all=[...r.people,...expenseSheet.guests], restricted=!isAdmin();
  $('sheetPayer').innerHTML=all.map(p=>`<option value="${p.id}" ${p.id===expenseSheet.payer?'selected':''}>${esc(p.name)}</option>`).join('');
  $('sheetMembers').innerHTML=all.map(p=>`<button type="button" class="selection-chip ${expenseSheet.members.includes(p.id)?'active':''}" ${restricted?'disabled':''} onclick="toggleSheetMember('${p.id}')">${expenseSheet.members.includes(p.id)?'✓ ':''}${esc(p.name)}</button>`).join('');
  $('sheetMemberCount').textContent=expenseSheet.members.length+'명';
}
function toggleSheetMember(id) {
  if (!isAdmin()) return;
  expenseSheet.members=expenseSheet.members.includes(id)?expenseSheet.members.filter(x=>x!==id):[...expenseSheet.members,id];
  const payer=$('sheetPayer').value; expenseSheet.payer=payer;
  drawExpensePeople(); updateSheetCost();
}
function toggleSheetGuest() { $('sheetGuestForm').hidden=!$('sheetGuestForm').hidden; }
function addSheetGuest() {
  const name=$('sheetGuestName').value.trim(); if (!name) return toast('이름을 입력해 주세요.');
  const existing=[...r.people,...expenseSheet.guests].find(p=>p.name===name);
  const p=existing||{id:'guest-'+Math.random().toString(36).slice(2,10),name,avatar:'chick',slots:[],responded:false,settlementOnly:true};
  if (!existing) expenseSheet.guests.push(p);
  if (!expenseSheet.members.includes(p.id)) expenseSheet.members.push(p.id);
  expenseSheet.payer=$('sheetPayer').value; $('sheetGuestName').value=''; $('sheetGuestForm').hidden=true; drawExpensePeople(); updateSheetCost();
}
function updateSheetCost() {
  const amount=Number($('sheetAmount')?.value), count=expenseSheet?.members.length||0;
  if ($('sheetCost')) $('sheetCost').textContent=amount>0&&count?money(Math.floor(amount/count))+(amount%count?'부터':''):'—';
}
function saveExpenseSheet() {
  const d=expenseSheet; if (!d) return;
  const name=$('sheetItem').value.trim(), amount=Number($('sheetAmount').value), payer=$('sheetPayer').value;
  if (!name || !Number.isSafeInteger(amount) || amount<1 || !payer || !d.members.length) return toast('지출 이름, 금액, 결제자와 부담 인원을 확인해 주세요.');
  if (!isAdmin() && r.rounds[d.i]?.expenses[d.j]?.payer!==uid) return;
  if (isAdmin()) {
    r.people.push(...d.guests);
    if (!r.rounds[d.i]) r.rounds.push({title:roundTitle(d.i),label:'',members:[...r.attendees],expenses:[]});
    const round=r.rounds[d.i];
    round.members=[...new Set([...round.members,...d.guests.map(p=>p.id)])];
    const value={name,amount,payer,members:[...d.members]};
    if (d.j>=0) round.expenses[d.j]=value; else round.expenses.push(value);
  } else r.rounds[d.i].expenses[d.j].amount=amount;
  r.settlementStarted=true; r.done=false; r.paidMap={}; r.updatedAt=new Date().toISOString(); save();
  closeSheet(); expenseSheet=null; render(); toast('지출을 저장했어요.');
}
function deleteExpenseFromSheet(i,j) { closeSheet(); expenseSheet=null; removeExpense(i,j); }
function editGuestFromSheet(id) { closeSheet(); editGuest(id); }
function deleteGuestFromSheet(id) { closeSheet(); deleteGuest(id); }
function renameRoundFromSheet(i) { closeSheet(); expenseSheet=null; renameRound(i); }
function openRoundMembersSheet(i) {
  const round=r.rounds[i]; if (!round || !isAdmin()) return;
  openSheet(roundTitle(i)+' 참석자 수정',`<div class="sheet-member-list">${r.people.map(p=>`<div class="member-edit-row"><label><input type="checkbox" value="${p.id}" ${round.members.includes(p.id)?'checked':''}> ${esc(p.name)}</label>${p.settlementOnly?`<span><button class="subtle-link" onclick="editGuestFromSheet('${p.id}')">수정</button> <button class="subtle-link" onclick="deleteGuestFromSheet('${p.id}')">삭제</button></span>`:''}</div>`).join('')}</div>`,mainButton('참석자 저장',`saveRoundMembers(${i})`));
}
function saveRoundMembers(i) {
  if (!isAdmin()) return;
  const members=[...document.querySelectorAll('.sheet-member-list input:checked')].map(x=>x.value), round=r.rounds[i];
  if (round.expenses.some(e=>!members.includes(e.payer)||e.members.some(id=>!members.includes(id)))) return toast('기존 지출에 포함된 사람은 해당 지출을 먼저 수정해 주세요.');
  round.members=members; r.updatedAt=new Date().toISOString(); save(); closeSheet(); render(); toast('참석자를 저장했어요.');
}
function settleView() {
  if (!r.confirmed) return screenFrame('지출 내역','<h2>먼저 일정을 확정해 주세요.</h2>',mainButton('일정 조율하기',"go('schedule')"));
  const c=calculate(), entries=r.rounds.flatMap((rd,i)=>rd.expenses.map((e,j)=>({rd,i,e,j})));
  return screenFrame('지출 내역',`<div class="settle-screen"><h1>${esc(r.name)}</h1>
    <div class="total-banner"><span>총 지출 · ${entries.length}건</span><strong>${money(c.total)}</strong></div>
    ${entries.length?entries.map(({i,j,e,rd})=>`<article class="plain-card expense-card"><div class="expense-title"><strong>${roundTitle(i)}${rd.label?' · '+esc(rd.label):''} · ${esc(e.name)}</strong><strong>${money(e.amount)}</strong></div>
      <p>${personName(e.payer)} 결제 · ${e.members.length}명 부담</p><p>비용을 나눌 사람 · ${e.members.map(personName).join(', ')}</p>
      <div class="info-row"><span>1인당 부담액</span><strong>${money(Math.floor(e.amount/e.members.length))}${e.amount%e.members.length?'부터':''}</strong></div>
      ${(isAdmin()||e.payer===uid)?`<div class="button-row"><button class="subtle-link" onclick="openExpenseSheet(${i},${j})">지출 수정</button>
        ${isAdmin()?`<button class="subtle-link" onclick="openRoundMembersSheet(${i})">차수 참석자 수정</button>`:''}</div>`:''}</article>`).join(''):
      '<div class="empty-expenses"><h3>아직 등록한 지출이 없어요.</h3><p>1차 지출부터 기록해 주세요.</p></div>'}</div>`,
    (isAdmin()?secondaryButton('＋ 차수 추가',`openExpenseSheet(${r.rounds.length})`):'')+mainButton('정산 결과 보기',"go('result')",!c.total),"go('status')");
}
function personResultHtml(id,c) {
  const outgoing=c.transfers.filter(t=>t.from===id), incoming=c.transfers.filter(t=>t.to===id);
  const rawOut=[],rawIn=[];
  r.rounds.forEach(rd=>rd.expenses.forEach(e=>{const share=expenseShare(e,id);if(e.payer!==id&&share) rawOut.push({id:e.payer,amount:share});
    if(e.payer===id) e.members.filter(p=>p!==id).forEach(p=>rawIn.push({id:p,amount:expenseShare(e,p)}));}));
  const combine=items=>Object.entries(items.reduce((a,x)=>(a[x.id]=(a[x.id]||0)+x.amount,a),{}));
  return `<div class="personal-detail"><p>${personName(id)}님은 이번 모임에서 <strong>${money(c.paid[id])}</strong>을 결제했어요.</p>
    <h3>상계 전 내역</h3><strong>보낼 금액</strong>${combine(rawOut).map(([p,n])=>`<div class="info-row"><span>${personName(p)}에게</span><strong>${money(n)}</strong></div>`).join('')||'<p>보낼 금액 없음</p>'}
    <strong>받을 금액</strong>${combine(rawIn).map(([p,n])=>`<div class="info-row"><span>${personName(p)}에게서</span><strong>${money(n)}</strong></div>`).join('')||'<p>받을 금액 없음</p>'}
    <div class="net-box"><strong>최종 송금 내역</strong>${outgoing.map(t=>`<p>${personName(t.to)}님에게 ${money(t.amount)} 보내기</p>`).join('')}${incoming.map(t=>`<p>${personName(t.from)}님에게서 ${money(t.amount)} 받기</p>`).join('')}
    ${!outgoing.length&&!incoming.length?'<p>송금할 금액이 없어요.</p>':''}</div>
    <div class="burden-detail"><strong>내 부담액 ${money(c.owed[id])}</strong>${r.rounds.flatMap((rd,i)=>rd.expenses.filter(e=>e.members.includes(id)).map(e=>`<div class="info-row"><span>${roundTitle(i)} · ${esc(e.name)}</span><strong>${money(expenseShare(e,id))}</strong></div>`)).join('')}</div></div>`;
}
function toggleResultPerson(id) { expandedPerson=expandedPerson===id?'':id; render(); }
function resultView() {
  const c=calculate(), owner=isAdmin();
  if (!c.total) return screenFrame('정산 결과','<h2>아직 정산 결과가 없어요.</h2>',secondaryButton('모임 홈으로',"go('status')"));
  const me=r.people.find(p=>p.id===uid);
  const body=`<div class="result-screen"><h1>${esc(r.name)}</h1><div class="result-caption"><span>정산 결과</span><span class="status-pill">${owner?'총무':'내 결과'}</span></div>
    ${owner?`<div class="result-accordion">${r.people.map(p=>`<div class="plain-card"><button class="accordion-button" onclick="toggleResultPerson('${p.id}')"><strong>${esc(p.name)}</strong><span>${expandedPerson===p.id?'⌃':'⌄'}</span></button>${expandedPerson===p.id?personResultHtml(p.id,c):''}</div>`).join('')}</div>`:
    `<div class="plain-card"><h2>${esc(me?.name||currentUser.nick)}님의 정산 결과</h2>${personResultHtml(uid,c)}</div>`}
    <div class="full-result-link"><button class="btn outline small" onclick="openFullResult()">전체 정산 내역</button></div>
    <p class="result-updated">최종 수정 ${esc(new Date(r.updatedAt).toLocaleString('ko-KR'))}</p></div>`;
  const payerExpenses=r.rounds.flatMap((rd,i)=>rd.expenses.map((e,j)=>({e,i,j}))).filter(x=>x.e.payer===uid);
  return screenFrame('정산 결과',body,(owner?mainButton('공유하기','openShareOptions()'):secondaryButton('전체 정산 내역','openFullResult()')+
    (payerExpenses.length?secondaryButton('내 결제 내역 수정','openMyPayments()'):'')),"go('settle')");
}
function openMyPayments() {
  const entries=r.rounds.flatMap((rd,i)=>rd.expenses.map((e,j)=>({e,i,j}))).filter(x=>x.e.payer===uid);
  openSheet('내 결제 내역',entries.map(({e,i,j})=>`<div class="info-row"><span>${roundTitle(i)} · ${esc(e.name)} ${money(e.amount)}</span><button class="btn outline small" onclick="closeSheet();openExpenseSheet(${i},${j})">수정</button></div>`).join(''));
}
function openFullResult() {
  const c=calculate();
  openSheet('전체 정산 내역',`<div class="total-banner"><span>총 지출</span><strong>${money(c.total)}</strong></div>
    <h3>결제액과 부담액</h3><div class="table-wrap"><table><thead><tr><th>이름</th><th>결제액</th><th>부담액</th></tr></thead><tbody>
    ${r.people.map(p=>`<tr><td><strong>${esc(p.name)}</strong></td><td>${money(c.paid[p.id])}</td><td>${money(c.owed[p.id])}</td></tr>`).join('')}</tbody></table></div>
    <p class="sheet-note">결제액은 실제 낸 돈, 부담액은 개인이 부담할 몫이에요.</p>
    <h3>최종 송금 내역</h3>${c.transfers.map(t=>`<div class="info-row"><span>${personName(t.from)} → ${personName(t.to)}</span><strong>${money(t.amount)}</strong></div>`).join('')||'<p>송금할 금액이 없어요.</p>'}
    <h3>차수별 지출과 계산 근거</h3>${r.rounds.map((rd,i)=>`<div class="plain-card"><strong>${roundTitle(i)}</strong>${rd.expenses.map(e=>`<div class="info-row"><span>${esc(e.name)} · ${e.members.length}명</span><strong>${money(e.amount)}</strong></div>`).join('')}</div>`).join('')}
    <p class="sheet-note">나머지 금액은 부담 인원 목록 순서대로 1원씩 배분해요.</p>`);
}
function openShareOptions() {
  openSheet('정산 결과 공유',`<div class="share-options"><button onclick="shareResultUrl()"><strong>링크로 공유</strong><span>정산 결과 페이지 열기</span></button>
    <button onclick="shareResultImage()"><strong>이미지로 공유</strong><span>정산 결과를 이미지로 보내기</span></button></div>`);
}
async function shareResultUrl() {
  closeSheet(); await copyResultLink(); go('receipt');
}
async function shareResultImage() {
  const c=calculate(), canvas=document.createElement('canvas'); canvas.width=900; canvas.height=360+r.people.length*65;
  const ctx=canvas.getContext('2d'); if (!ctx) return toast('이미지를 만들 수 없어요.');
  ctx.fillStyle='#faf9f7';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#190d00';ctx.font='bold 40px sans-serif';
  ctx.fillText(r.name.slice(0,20),45,75);ctx.fillStyle='#ffcb56';ctx.fillRect(40,105,820,100);ctx.fillStyle='#190d00';ctx.font='bold 34px sans-serif';ctx.fillText('총 지출 '+money(c.total),60,170);
  ctx.font='28px sans-serif';ctx.fillText('이름                       결제액                  부담액',45,260);
  r.people.forEach((p,i)=>{const y=320+i*65;ctx.fillText(p.name,45,y);ctx.fillText(money(c.paid[p.id]),340,y);ctx.fillText(money(c.owed[p.id]),620,y);});
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png')); if(!blob) return toast('이미지를 만들 수 없어요.');
  const file=new File([blob],'ongijongi-result.png',{type:'image/png'});
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:'정산 결과'});closeSheet();return;}catch(e){if(e.name==='AbortError')return;}}
  const url=URL.createObjectURL(blob), a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);closeSheet();toast('정산 결과 이미지를 저장했어요.');
}
function receiptView() {
  const c=calculate();
  return screenFrame('정산 결과 공유',`<div class="receipt-screen"><h1>정산 링크를 복사했어요!</h1><p>참석자에게 링크를 보내 주세요.</p>
    <div class="receipt-art">${mascot('chick')}<div class="receipt-paper"><h2>${esc(r.name)}</h2><div class="info-row"><span>정산 인원</span><strong>${r.people.length}명</strong></div>
    <div class="info-row"><span>총 지출</span><strong>${money(c.total)}</strong></div></div></div></div>`,
    mainButton('공유하기','openShareOptions()')+secondaryButton('모임 홈으로',"go('status')"),"go('result')");
}
function openExpenseFromResult(i,j) { go('settle'); openExpenseSheet(i,j); }
function profileView() {
  return screenFrame('내 프로필',`<div class="profile-screen"><h1>프로필 수정</h1><p>모임에서 사용할 이름과 캐릭터를 정해요.</p>
    <div class="profile-preview">${mascot(currentUser.avatar)}<div><span>프로필 미리보기</span><strong id="previewNick">${esc(currentUser.nick)}</strong></div></div>
    <label class="field-label" for="signupNick">닉네임</label><input id="signupNick" maxlength="20" value="${esc(currentUser.nick)}" oninput="updateProfilePreview()">
    <div onchange="updateProfilePreview()">${pickerHtml(currentUser.avatar)}</div><button class="subtle-link" onclick="signOutDemo()">로그아웃</button></div>`,mainButton('프로필 저장','saveProfile()'));
}
function saveProfile() {
  const nick=$('signupNick').value.trim();if(!nick)return toast('닉네임을 입력해 주세요.');
  currentUser.nick=nick;currentUser.avatar=chosenAvatar();localStorage.setItem('ongiProtoAuth',JSON.stringify(currentUser));
  if(currentUser.email){const list=accounts();list[currentUser.email]=currentUser;localStorage.setItem('ongiDemoAccounts',JSON.stringify(list));}
  go('home');toast('프로필을 저장했어요.');
}
ICONS.edit='<path d="m4 20 4-1 12-12-3-3L5 16zM14 7l3 3"/>';
function toggleDayAll(day,on) {
  const slots=r.slots.filter(s=>s.startsWith(day+' '));
  slots.forEach(s=>on?voteSlots.add(s):voteSlots.delete(s)); noAvailability=false; render();
  document.getElementById('vote-date-'+day)?.scrollIntoView({block:'nearest'});
}
function selectVoteDay(day) {
  voteDay=day; render(); document.getElementById('vote-date-'+day)?.scrollIntoView({block:'nearest'});
}
function scheduleView() {
  if (r.confirmed) return statusView();
  prepareVote();
  const dates=[...new Set(r.slots.map(s=>s.slice(0,10)))].sort();
  return screenFrame('가능한 일정 선택',`<div class="schedule-screen"><h1>${esc(r.name)}</h1><p>참석할 수 있는 날짜와 시간을 모두 골라 주세요.</p>
    <div class="step-heading"><h2>가능한 날짜를 골라요</h2><span>후보 ${dates.length}일</span></div>
    <button class="btn outline full" onclick="selectAllVotes()">모든 후보 일정 선택</button>
    <div class="vote-calendar-wrap">${voteCalendarHtml()}</div><h2>가능한 시간을 골라요</h2>
    ${dates.map(d=>{const times=r.slots.filter(s=>s.startsWith(d+' ')),all=times.every(s=>voteSlots.has(s));
      return `<div class="vote-times" id="vote-date-${d}"><div class="step-heading"><strong>${esc(displayDate(d))}</strong>
        <label class="any-time"><input type="checkbox" ${all?'checked':''} onchange="toggleDayAll('${d}',this.checked)"> 이날은 아무 때나</label></div>
        <div class="time-chips">${times.map(s=>`<button class="time-chip ${voteSlots.has(s)?'selected':''}" onclick="toggleVote('${s}')">${voteSlots.has(s)?'✓ ':''}${esc(s.slice(11))}</button>`).join('')}</div></div>`;}).join('')}
    <label class="any-time"><input type="checkbox" ${noAvailability?'checked':''} onchange="chooseNoAvailability(this.checked)"> 참석 가능한 일정 없음</label></div>`,
    `<p class="footer-note">선택한 일정 ${voteSlots.size}개</p>`+mainButton('일정 제출하기','saveCalendarVote()',!voteSlots.size&&!noAvailability)+
    (r.people.find(p=>p.id===uid)?.responded?secondaryButton('응답 취소','cancelCalendarVote()'):''),isAdmin()?"go('responses')":"go('home')");
}

function cancelCalendarVote() {
  const me=r.people.find(p=>p.id===uid);
  if (!me || r.confirmed) return;
  me.slots=[]; me.responded=false; voteSlots.clear();
  r.updatedAt=new Date().toISOString(); save(); go('schedule'); toast('응답을 취소했어요.');
}

// 최종 일정 와이어프레임
let inviteLoginPending=false, voteDates=new Set(), candidateExpanded='';
function readInvite() {
  const params=new URLSearchParams(location.search), encoded=params.get('invite');
  pendingResult=params.get('view')==='result';
  if (!encoded) return false;
  try {
    const bytes=Uint8Array.from(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const incoming=normalizeRoom(JSON.parse(new TextDecoder().decode(bytes)));
    if (!incoming.id||!incoming.name||!incoming.people.length||JSON.parse(localStorage.getItem('ongiRemovedRooms')||'[]').includes(incoming.id)) {
      toast('유효하지 않거나 삭제된 모임 링크예요.'); return false;
    }
    r=rooms[incoming.id]?normalizeRoom(rooms[incoming.id]):incoming;
    if (pendingResult) {
      pendingInvite=r;
      if (currentUser && r.people.some(p=>p.id===uid)) {
        rooms[r.id]=r; save(); rememberRoom(); pendingInvite=null; pendingResult=false; page='result';
      } else page='login';
      return true;
    }
    if (currentUser && r.people.some(p=>p.id===uid) && location.hash && !['#login','#join','#profileCreate'].includes(location.hash)) {
      rooms[r.id]=r; save(); rememberRoom(); pendingInvite=null; page=smartPage(r);
    } else {
      pendingInvite=r;
      inviteLoginPending=location.hash==='#login'||location.hash==='#profileCreate';
      page=inviteLoginPending?'login':'join';
    }
    return true;
  } catch { toast('초대 링크를 읽을 수 없어요.'); return false; }
}
function beginInviteLogin() {
  if (!r) return;
  pendingInvite=r; inviteLoginPending=true; go('login');
}
function leaveInviteLogin() {
  inviteLoginPending=false;
  if (pendingInvite && !pendingResult) go('join');
  else go('landing');
}
function sessionStart(user) {
  currentUser=user; uid=user.id; authDraft=null;
  localStorage.setItem('ongiProtoAuth',JSON.stringify(user));
  if (pendingInvite && pendingResult) {
    r=rooms[pendingInvite.id]?normalizeRoom(rooms[pendingInvite.id]):pendingInvite;
    pendingInvite=null; pendingResult=false;
    if (!r.people.some(p=>p.id===uid&&!p.settlementOnly)) { r=null; go('home'); return toast('참여한 모임의 정산 결과만 볼 수 있어요.'); }
    rooms[r.id]=r; save(); rememberRoom(); go('result'); return;
  }
  if (pendingInvite) {
    r=pendingInvite;
    if (inviteLoginPending) { inviteLoginPending=false; joinNow(); return; }
    go('join'); return;
  }
  go('home');
}
function joinNow() {
  if (!currentUser) return beginInviteLogin();
  if (!r) return;
  if (!r.people.some(p=>p.id===uid)) {
    r.people.push({id:uid,name:currentUser.nick,avatar:currentUser.avatar,slots:[],responded:false});
    r.count=Math.max(r.count,r.people.length);
  }
  rooms[r.id]=r; r.updatedAt=new Date().toISOString(); save(); rememberRoom();
  pendingInvite=null; inviteLoginPending=false; pendingResult=false;
  if (new URLSearchParams(location.search).has('invite')) history.replaceState(null,'',location.pathname+location.hash);
  go(r.confirmed?'status':'schedule'); toast('모임에 참여했어요.');
}
function go(p, options={}) {
  const previous=page;
  const publicPages=['landing','login','signup','profileCreate','join'];
  if (!currentUser&&!publicPages.includes(p)) p='login';
  if (p==='join'&&!r) p=currentUser?'home':'landing';
  if (p==='status' && previous!=='status') statusReturnPage={page:previous,scroll:window.scrollY};
  page=p;
  if (!options.returning) {
    if (p==='create') { selectedDates=[]; createTimes=[]; calendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1); }
    if (p==='schedule') { voteRoom=null; voteDates=new Set(); }
    if (p==='settle') { activeRound=0; guestRound=-1; expenseEdit=null; expenseDrafts={}; }
    if (p==='compare') { chosenCandidate=''; candidateSort='date'; candidateExpanded=''; }
    if (p==='result') { expandedPerson=''; resultPersonId=''; }
  }
  render();
  window.scrollTo(0,options.scroll||0);
  if (location.hash!=='#'+p) {
    if (options.returning) location.replace('#'+p);
    else location.hash=p;
  }
}

function routeFromHash() {
  const p=location.hash.slice(1), pub=['landing','login','signup','profileCreate'];
  const members=['home','create','share','status','schedule','responses','compare','submitted','settle','result','profile','complete','edit','receipt','inviteShared'];
  if (p==='status' && page!=='status') statusReturnPage={page,scroll:window.scrollY};
  page=p==='join'&&r?'join':pub.includes(p)?p:members.includes(p)&&currentUser&&(['home','create','profile'].includes(p)||r)?p:'landing';
  render();
}
function render() {
  document.body.className='screen-'+page;
  document.body.classList.toggle('is-landing',page==='landing');
  document.body.classList.toggle('is-auth',['login','signup','profileCreate'].includes(page));
  document.body.classList.toggle('show-main-header',page==='home');
  updateHeaderUI();
  let html='';
  if (page==='landing') html=landingView();
  else if (page==='login'||page==='signup') html=authView(page);
  else if (page==='profileCreate') html=profileCreateView();
  else if (page==='join'&&r) html=joinView();
  else if (!currentUser) html=authView('login');
  else if (page==='home') html=homeView();
  else if (page==='create') html=createView();
  else if (page==='profile') html=profileView();
  else if (page==='edit'&&r) html=editGroupView();
  else if (page==='share'&&r) html=shareView();
  else if (page==='inviteShared'&&r) html=inviteSharedView();
  else if (page==='complete'&&r) html=completeView();
  else if (r) {
    const views={status:statusView,schedule:scheduleView,responses:responsesView,compare:compareView,submitted:submittedView,settle:settleView,result:resultView,receipt:receiptView};
    html=views[page]?views[page]():homeView();
  } else html=homeView();
  app.innerHTML=html;
}
function joinView() {
  const owner=r.people.find(p=>p.id===r.owner)?.name||'모임장';
  return screenFrame('모임 초대',
    `<div class="final-invite"><div class="invite-chick">${mascot('chick')}</div>
    <div class="final-ticket"><h1>${esc(r.name)}</h1><p><strong>${esc(owner)}</strong>님이 모임에 초대했어요.</p>
    <div class="info-row"><strong>초대자</strong><span>${esc(owner)}</span></div>
    <div class="info-row"><strong>참여 인원</strong><span>${r.people.filter(p=>!p.settlementOnly).length}명</span></div></div>
    <div class="invite-envelope"><span><img src="assets/logo-symbol.png" alt=""></span></div></div>`,
    mainButton('모임 참여하기','beginInviteLogin()'),"leaveInvitePreview()");
}
function authView(mode) {
  const signup=mode==='signup', invited=Boolean(pendingInvite&&!pendingResult);
  return screenFrame(invited?'간편 로그인':signup?'회원가입':'로그인',
    `<div class="social-screen final-auth"><button type="button" class="brand-home" aria-label="옹기종기 랜딩페이지로" onclick="go('landing')"><img class="auth-wordmark" src="assets/wordmark.png" alt="옹기종기"></button>
    <h1>${invited?esc(pendingInvite.people.find(p=>p.id===pendingInvite.owner)?.name||'모임장')+'님께 초대받은 모임으로':signup?'옹기종기에 오신 걸 환영해요':'만나서 반가워요'}</h1>
    <p>${invited?esc(pendingInvite.name):'사용할 계정을 선택해 주세요.'}</p>
    ${socialChoices()}
    ${invited?'':`<div class="auth-switch">${signup?'이미 가입했나요?':'처음 이용하나요?'} <button onclick="go('${signup?'login':'signup'}')">${signup?'로그인':'회원가입'}</button></div>`}
    <p class="demo-note">소셜 로그인 체험 모드</p></div>`,'',invited?'leaveInviteLogin()':"go('landing')");
}
function socialChoices() {
  const signup=page==='signup';
  const marks={
    카카오:'<span class="talk-mark">TALK</span>',
    네이버:'<b class="naver-mark">N</b>',
    Apple:'<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M17.05 12.54c.03 2.85 2.5 3.8 2.53 3.81-.02.07-.39 1.34-1.29 2.65-.78 1.13-1.58 2.26-2.84 2.28-1.24.02-1.64-.74-3.06-.74-1.42 0-1.87.72-3.04.77-1.21.05-2.13-1.23-2.92-2.36-1.6-2.31-2.82-6.53-1.17-9.39.82-1.42 2.28-2.32 3.87-2.35 1.22-.02 2.36.82 3.1.82.74 0 2.12-1.01 3.58-.86.61.03 2.33.25 3.43 1.87-.09.06-2.22 1.3-2.19 3.5zM14.68 5.7c.65-.79 1.09-1.89.97-2.99-.93.04-2.06.62-2.73 1.41-.6.69-1.13 1.81-.99 2.88 1.04.08 2.1-.53 2.75-1.3z"/></svg>',
    Google:'<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.62l6.85-6.85C35.9 2.39 30.46 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.52-4.18 7.09-10.34 7.09-17.65z"/><path fill="#FBBC05" d="M10.55 28.6c-.48-1.45-.76-2.99-.76-4.6s.28-3.15.76-4.6l-7.98-6.19C.91 16.45 0 20.05 0 24s.91 7.55 2.57 10.78l7.98-6.18z"/><path fill="#34A853" d="M24 48c6.48 0 11.91-2.13 15.88-5.78l-7.73-6c-2.15 1.45-4.92 2.28-8.15 2.28-6.24 0-11.54-4.21-13.45-9.9l-7.98 6.18C6.55 42.56 14.62 48 24 48z"/></svg>'
  };
  return `<div class="social-stack">${['카카오','네이버','Apple','Google'].map((p,i)=>`<button type="button" class="social ${['kakao','naver','apple','google'][i]}" onclick="providerDemo('${p}')"><span class="provider-mark">${marks[p]}</span>${p}로 ${signup||pendingInvite?'시작하기':'계속하기'}</button>`).join('')}</div>`;
}

function voteCalendarHtml() {
  const y=voteMonth.getFullYear(),m=voteMonth.getMonth(),start=new Date(y,m,1).getDay(),days=new Date(y,m+1,0).getDate();
  const dates=new Set(r.slots.map(s=>s.slice(0,10)));
  return `<div class="calendar-head"><button class="icon-btn" aria-label="이전 달" onclick="moveVoteMonth(-1)">${icon('back',18)}</button>
    <strong>${y}년 ${m+1}월</strong><button class="icon-btn" aria-label="다음 달" onclick="moveVoteMonth(1)">${icon('arrow',18)}</button></div>
    <div class="calendar-grid">${['일','월','화','수','목','금','토'].map(d=>`<span class="weekday">${d}</span>`).join('')}
    ${'<span></span>'.repeat(start)}${Array.from({length:days},(_,i)=>{
      const key=dateKey(new Date(y,m,i+1)), candidate=dates.has(key), selected=voteDates.has(key);
      return `<button class="day ${candidate?'candidate':''} ${selected?'selected':''}" ${candidate?'':'disabled'} aria-pressed="${selected}" onclick="selectVoteDay('${key}')">${i+1}</button>`;
    }).join('')}</div>`;
}
function selectVoteDay(day) {
  if (voteDates.has(day)) {
    voteDates.delete(day); [...voteSlots].filter(s=>s.startsWith(day+' ')).forEach(s=>voteSlots.delete(s));
  } else voteDates.add(day);
  noAvailability=false; const y=window.scrollY; render(); window.scrollTo(0,y);
}
function toggleVote(slot) {
  voteSlots.has(slot)?voteSlots.delete(slot):voteSlots.add(slot);
  voteDates.add(slot.slice(0,10)); noAvailability=false;
  const y=window.scrollY; render(); window.scrollTo(0,y);
}
function toggleDayAll(day,on) {
  r.slots.filter(s=>s.startsWith(day+' ')).forEach(s=>on?voteSlots.add(s):voteSlots.delete(s));
  voteDates.add(day); noAvailability=false; const y=window.scrollY; render(); window.scrollTo(0,y);
}
function selectAllVotes() {
  voteSlots=new Set(r.slots); voteDates=new Set(r.slots.map(s=>s.slice(0,10))); noAvailability=false; render();
}
function scheduleView() {
  if (r.confirmed) return statusView();
  const fresh=voteRoom!==r.id; prepareVote();
  if (fresh) voteDates=new Set([...voteSlots].map(s=>s.slice(0,10)));
  const dates=[...new Set(r.slots.map(s=>s.slice(0,10)))].sort();
  return screenFrame('가능한 일정 선택',`<div class="schedule-screen"><h1>${esc(r.name)}</h1><p>참석할 수 있는 날짜와 시간을 모두 골라 주세요.</p>
    <div class="step-heading"><h2>가능한 날짜를 골라요</h2><span>후보 ${dates.length}일</span></div>
    <div class="vote-calendar-wrap">${voteCalendarHtml()}</div>
    <div class="step-heading"><h2>가능한 시간을 골라요</h2></div>
    ${dates.filter(d=>voteDates.has(d)).map(d=>{
      const times=r.slots.filter(s=>s.startsWith(d+' ')),all=times.every(s=>voteSlots.has(s));
      return `<div class="vote-times"><div class="step-heading"><strong>${esc(displayDate(d))}</strong>
        <label class="any-time"><input type="checkbox" ${all?'checked':''} onchange="toggleDayAll('${d}',this.checked)"> 이날은 아무 때나</label></div>
        <div class="time-chips">${times.map(s=>`<button class="time-chip ${voteSlots.has(s)?'selected':''}" onclick="toggleVote('${s}')">${esc(s.slice(11))}</button>`).join('')}</div></div>`;
    }).join('')||'<p>달력에서 가능한 날짜를 먼저 골라 주세요.</p>'}
    <label class="any-time no-availability"><input type="checkbox" ${noAvailability?'checked':''} onchange="chooseNoAvailability(this.checked)"> 참석 가능한 일정 없음</label></div>`,
    `<p class="footer-note">선택한 일정 ${voteSlots.size}개</p>`+mainButton('일정 제출하기','saveCalendarVote()',!voteSlots.size&&!noAvailability)+
    (r.people.find(p=>p.id===uid)?.responded?secondaryButton('응답 취소','cancelCalendarVote()'):''),isAdmin()?"go('responses')":"go('home')");
}
function chooseNoAvailability(on) {
  noAvailability=on;
  if (on) { voteSlots.clear(); voteDates.clear(); }
  render();
}
function toggleCandidateExpanded(s) {
  candidateExpanded=candidateExpanded===s?'':s; const y=window.scrollY; render(); window.scrollTo(0,y);
}
function selectCandidate(s) { chosenCandidate=s; const y=window.scrollY; render(); window.scrollTo(0,y); }
function compareView() {
  const people=meetingPeople();
  const ranked=r.slots.map(s=>({s,people:people.filter(p=>p.slots.includes(s))}));
  const max=Math.max(0,...ranked.map(x=>x.people.length));
  ranked.sort((a,b)=>candidateSort==='count'?b.people.length-a.people.length||a.s.localeCompare(b.s):a.s.localeCompare(b.s));
  return screenFrame('일정 확정',`<h1>${esc(r.name)}</h1>
    <div class="progress-card compare-banner"><div><strong>언제 가장 많이 모일까요?</strong><p>${people.filter(p=>p.responded).length}명 응답했어요.</p></div></div>
    <div class="step-heading"><h2>후보 일정</h2><details class="sort-menu"><summary>${candidateSort==='date'?'날짜순':'참석 인원순'} ⌄</summary>
      <div class="sort-options"><button onclick="setCandidateSort('date')" aria-pressed="${candidateSort==='date'}">날짜순</button>
      <button onclick="setCandidateSort('count')" aria-pressed="${candidateSort==='count'}">참석 인원순</button></div></details></div>
    <div class="candidate-list">${ranked.map(({s,people:ps})=>`<div class="candidate-entry">
      <div class="candidate-row ${chosenCandidate===s?'chosen':''}"><button class="candidate-select" onclick="selectCandidate('${s}')" aria-pressed="${chosenCandidate===s}">
      <span class="radio-mark">${chosenCandidate===s?'✓':''}</span><strong>${esc(displayDate(s))}</strong>${ps.length===max&&max?'<small>추천</small>':''}</button>
      <button class="candidate-expand" onclick="toggleCandidateExpanded('${s}')" aria-expanded="${candidateExpanded===s}">${ps.length}명 ⌄</button></div>
      ${candidateExpanded===s?`<div class="candidate-people">${ps.map(p=>`<span>${esc(p.name)}</span>`).join('')||'<p>참석 가능 응답이 없어요.</p>'}</div>`:''}</div>`).join('')}</div>`,
    isAdmin()?mainButton(chosenCandidate?displayDate(chosenCandidate)+' 확정':'일정 확정하기','confirmChosen()',!chosenCandidate||!ranked.find(x=>x.s===chosenCandidate)?.people.length):'',"go('responses')");
}
function statusView() {
  if (!r.confirmed && !isAdmin()) {
    const me=r.people.find(p=>p.id===uid);
    return screenFrame('모임 현황',`<div class="progress-card"><div><span class="status-pill">일정 조율 중</span>
      <h1>${esc(r.name)}</h1><p>모임장이 일정을 확정하면 확인할 수 있어요.</p></div></div>
      <div class="plain-card"><h2>내 일정 응답</h2><p>${me?.responded?'제출 완료':'아직 제출하지 않았어요.'}</p></div>`,
      mainButton('내 일정 수정',"go('schedule')")+secondaryButton('내 모임으로',"go('home')"),"statusBack()");
  }
  if (!r.confirmed) return responsesView();
  const date=new Date(r.confirmed.slice(0,10)+'T12:00:00'), time=r.confirmed.slice(11);
  const [h,m]=time.split(':').map(Number);
  const label=`${date.getMonth()+1}월 ${date.getDate()}일 (${['일','월','화','수','목','금','토'][date.getDay()]}) ${h<12?'오전':'오후'} ${h%12||12}시${m?' '+m+'분':''}`;
  const owner=r.people.find(p=>p.id===r.owner)?.name||'모임장';
  return screenFrame('모임 현황',`<div class="final-status"><div class="ticket-chick"><img src="assets/confirm-chick.png" alt=""></div>
    <div class="status-ticket"><div class="ticket-heading"><span class="status-pill">일정 확정</span><h1>${esc(r.name)}</h1>
    <h2>${esc(label)}</h2><p>총무 ${esc(owner)} · 참석 ${r.attendees.length}명</p></div>
    <div class="ticket-body"><div class="step-heading"><h2>확정 참석자</h2><span>${r.attendees.length}명</span></div>
    <div class="ticket-attendees">${r.attendees.map(id=>{const p=r.people.find(x=>x.id===id);return p?`<div><i>✓</i>${esc(p.name)} ${id===r.owner?'<small>총무</small>':''}</div>`:'';}).join('')}</div></div></div>
    </div>`,
    isAdmin()?mainButton(r.rounds.length?'정산하기':'이 모임 정산 시작','startSettlement()')+secondaryButton('초대 링크 공유',"go('share')"):
    mainButton(r.rounds.length?'정산 결과 보기':'내 모임으로',r.rounds.length?"go('result')":"go('home')"),"statusBack()");
}
function updateCreateButton() {
  const button=document.querySelector('.screen-create .screen-primary');
  if (button) button.disabled=!$('name')?.value.trim()||!selectedDates.length||!createTimes.length;
}
function leaveInvitePreview() {
  pendingInvite=null; inviteLoginPending=false; pendingResult=false; r=null;
  if (new URLSearchParams(location.search).has('invite')) history.replaceState(null,'',location.pathname+location.hash);
  go(currentUser?'home':'landing');
}
function openDateSheet() {
  sheetDates=[...selectedDates]; sheetMonth=new Date(calendarMonth);
  openSheet('후보 날짜를 골라요',`<label class="field-label" for="sheetGroupName">모임 이름</label>
    <input id="sheetGroupName" maxlength="40" value="${esc($('name')?.value||'')}" oninput="if($('name')) $('name').value=this.value">
    <p>여러 날짜를 선택할 수 있어요.</p><div id="sheetCalendar"></div>
    <h3>선택한 날짜</h3><div id="sheetDateChips" class="selection-chips"></div>`,
    mainButton('선택한 날짜 적용하기','applyDates()'));
  drawDateSheet();
}
function openCandidateTimeSheet() {
  sheetTimes=[...createTimes]; sheetClock='18:00';
  openSheet('후보 시간을 골라요',`<div class="sheet-clock" id="sheetClock"></div>
    <button type="button" class="btn outline full" id="addSheetTime" onclick="addSheetTime()">18:00 추가하기</button>
    <label class="any-time"><input type="checkbox" id="anyTime" ${sheetTimes.includes('아무 때나')?'checked':''}> 아무 때나 가능</label>
    <h3>추가한 후보 시간</h3><div id="sheetTimeChips" class="selection-chips"></div>`,
    mainButton('선택한 시간 적용하기','applyTimes()'),'휠을 돌려 시간을 고르고 하나씩 추가해 주세요.');
  drawSheetClock(); drawSheetTimes();
}
function drawSheetClock() {
  const [hour,minute]=sheetClock.split(':').map(Number), row=40;
  const values=[hour<12?0:1,(hour+11)%12,minute];
  const labels=[['오전','오후'],Array.from({length:12},(_,i)=>(i+1)+'시'),Array.from({length:60},(_,i)=>String(i).padStart(2,'0')+'분')];
  $('sheetClock').innerHTML=`<div class="sheet-wheel-highlight"></div>${labels.map((list,i)=>`<div class="sheet-wheel" tabindex="0" data-column="${i}" aria-label="${['오전 오후','시','분'][i]}">${list.map((v,j)=>`<button type="button" data-index="${j}">${v}</button>`).join('')}</div>`).join('')}`;
  const wheels=[...document.querySelectorAll('.sheet-wheel')];
  function update(i) {
    values[i]=Math.max(0,Math.min(labels[i].length-1,Math.round(wheels[i].scrollTop/row)));
    const h=(values[1]+1)%12+values[0]*12;
    sheetClock=String(h).padStart(2,'0')+':'+String(values[2]).padStart(2,'0');
    $('addSheetTime').textContent=sheetClock+' 추가하기';
    [...wheels[i].children].forEach((el,j)=>el.classList.toggle('wheel-selected',j===values[i]));
  }
  wheels.forEach((w,i)=>{
    w.addEventListener('scroll',()=>update(i),{passive:true});
    w.addEventListener('click',e=>{const b=e.target.closest('[data-index]');if(b) { w.scrollTo({top:Number(b.dataset.index)*row,behavior:'instant'}); update(i); }});
    w.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();w.scrollTo({top:Math.max(0,Math.min(labels[i].length-1,values[i]+(e.key==='ArrowDown'?1:-1)))*row,behavior:'smooth'});}});
    w.scrollTop=values[i]*row; update(i);
  });
}

// 예시 모임과 초대 화면
function isExampleRoom(room) {
  return Boolean(room.exampleGroup || ['일정 조율 모임 (예시)','정산 연습 모임 (예시)'].includes(room.name));
}
function visibleHomeRooms() {
  const hidden=new Set(JSON.parse(localStorage.getItem('ongiHiddenRooms-'+uid)||'[]'));
  const all=Object.values(rooms).filter(a=>!hidden.has(a.id)&&a.people.some(p=>p.id===uid))
    .sort((a,b)=>new Date(b.updatedAt)-new Date(a.updatedAt));
  const examples=all.filter(isExampleRoom).sort((a,b)=>
    Number(b.id.startsWith('preview-v3-'))-Number(a.id.startsWith('preview-v3-')));
  const selectionKey='ongiVisibleExamples-'+uid;
  const stored=localStorage.getItem(selectionKey);
  const visible=new Set(stored?JSON.parse(stored):[]);
  if (!stored) {
    const names=new Set();
    for (const a of examples) { if (names.has(a.name)) continue; names.add(a.name); visible.add(a.id); if (visible.size===2) break; }
    localStorage.setItem(selectionKey,JSON.stringify([...visible]));
  }
  return all.filter(a=>!isExampleRoom(a)||visible.has(a.id));
}
function ensureExamples() {
  if (!currentUser) return;
  const seedKey=currentUser.previewRole?'ongiPreviewExamplesSeeded':'ongiExamplesSeeded-'+uid;
  if (localStorage.getItem(seedKey)) return;
  if (currentUser.previewRole) ensureRoleExamples();
  let examples=Object.values(rooms).filter(a=>a.people.some(p=>p.id===uid)&&isExampleRoom(a));
  let changed=false;
  examples.forEach(a=>{
    if (a.name==='일정 조율 모임 (예시)') {a.name='우리들의 연말 모임';changed=true;}
    if (a.name==='정산 연습 모임 (예시)') {a.name='주말 독서 모임';changed=true;}
  });
  const names=['우리들의 연말 모임','주말 독서 모임'];
  for (let i=0; new Set(examples.map(a=>a.name)).size<2 && i<2; i++) {
    const id='sample-unified-'+uid+'-'+i;
    if (rooms[id] || examples.some(a=>a.name===names[i])) continue;
    const friends=[{id:uid,name:currentUser.nick,avatar:currentUser.avatar},
      ...['지희','서연','민지'].map((name,j)=>({id:id+'-p'+j,name,avatar:['rabbit','cat','dog'][j]}))];
    const slots=[exampleDate(3)+' 18:00',exampleDate(3)+' 19:00',exampleDate(5)+' 19:00'];
    const confirmed=i===1?slots[1]:null;
    const room=normalizeRoom({id,name:names[i],owner:uid,count:4,exampleGroup:true,
      people:friends.map((p,j)=>({...p,responded:!!confirmed||j<3,
        slots:confirmed?[confirmed]:j===0?slots.slice(0,2):j===1?slots.slice(1):j===2?[slots[1]]:[]})),
      slots,confirmed,attendees:confirmed?friends.map(p=>p.id):[],rounds:[],
      updatedAt:new Date().toISOString()});
    if (confirmed) room.rounds=[{title:'1차',members:room.attendees.slice(),
      expenses:[{name:'공동 비용',amount:80000,payer:uid,members:room.attendees.slice()}]}];
    rooms[id]=room; examples.push(room); changed=true;
  }
  if (changed) save();
  localStorage.setItem(seedKey,'1');
}
function shareView() {
  return screenFrame('모임 만들기',`<div class="share-illustration"><img src="assets/peep_invite.png" alt="초대장을 들고 있는 병아리"></div>
    <div class="share-heading"><h1>모임이 만들어졌어요!</h1><p>${esc(r.name)}</p></div>
    <div class="invite-link-box"><label>초대 링크</label><div><span>${esc(previewInviteUrl())}</span>
      <button onclick="copyText(previewInviteUrl(),'초대 링크를 복사했어요.')">복사하기</button></div></div>`,
    mainButton('공유하기','shareInvite()'),"go('home')");
}
function shareInvite() {
  const url=previewInviteUrl();
  try { navigator.clipboard?.writeText(url).catch(()=>{}); } catch {}
  go('inviteShared');
}
function inviteSharedView() {
  return screenFrame('초대 링크 공유',`<div class="share-illustration"><img src="assets/peep_invite.png" alt="초대장을 들고 있는 병아리"></div>
    <div class="share-heading"><span class="status-pill">공유 완료</span><h1>초대 링크를 공유했어요!</h1>
      <p>친구들이 링크로 모임에 참여할 수 있어요.</p></div>
    <div class="plain-card share-summary"><div class="info-row"><span>모임 이름</span><strong>${esc(r.name)}</strong></div></div>`,
    secondaryButton('초대 링크 다시 복사','copyInviteAgain()')+
    mainButton('모임 현황 보기',r.confirmed?"go('status')":"go('responses')"),"go('share')");
}
function joinView() {
  const owner=r.people.find(p=>p.id===r.owner)?.name||'모임장';
  return screenFrame('모임 초대',`<div class="rectangle-invite">
    <img src="assets/rectangle.png" alt="병아리가 장식된 옹기종기 초대장">
    <div class="rectangle-invite-text"><h1>${esc(r.name)}</h1><p>${esc(owner)}님이 모임에 초대했어요.</p>
    <div class="info-row"><strong>초대자</strong><span>${esc(owner)}</span></div>
    <div class="info-row"><strong>참여 인원</strong><span>${r.people.filter(p=>!p.settlementOnly).length}명</span></div></div>
    </div>`,mainButton('모임 참여하기','beginInviteLogin()'),"leaveInvitePreview()");
}

function copyInviteAgain() { copyText(previewInviteUrl(),'초대 링크를 복사했어요.'); }

function setCandidateSort(sort) {
  candidateSort=sort==='count'?'count':'date';
  const y=window.scrollY; render(); window.scrollTo(0,y);
}

let statusReturnPage={page:'home',scroll:0};
function statusBack() {
  const saved=page==='status'?statusReturnPage:{page:'home',scroll:0};
  const safePages=['home','submitted','compare','share','inviteShared'];
  const destination=safePages.includes(saved?.page)?saved.page:'home';
  statusReturnPage={page:'home',scroll:0};
  go(destination,{returning:true,scroll:destination===saved?.page?saved.scroll:0});
}

uid = currentUser?.id || '';
const savedRoomId = localStorage.getItem('ongiActiveRoom');
if (savedRoomId && rooms[savedRoomId] && currentUser && (rooms[savedRoomId].people?.some(p => p.id === uid) || location.hash==='#result')) r = normalizeRoom(rooms[savedRoomId]);
const hasInvite = readInvite();
if (hasInvite && r) {
  history.replaceState(null,'',location.pathname+location.search+'#'+page);
} else if (!location.hash) {
  history.replaceState(null,'','#landing');
  page='landing';
} else {
  routeFromHash();
}
render();
