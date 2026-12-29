'use strict';
// ============================================================
//  게임 시작 = 로그인 화면(게스트 / 구글 / 오프라인) → (처음이면 닉네임 = 가입) → 타이틀
//  타이틀 > 온라인: 로비(방 목록·채팅) ↔ 대기방(준비·시작·방 채팅)
//  타이틀 > 순위표: 로그인 없이 조회
// ============================================================
const Online = { open: false, ranking: false, modeSel: false, tab: 'survivalDays', notice: '', listAt: 0 };
const ROOM_MODE_NAME = { ROOM_COIN: '코인 줍기', ROOM_SURVIVAL: '생존 모드', ROOM_COOP: '협동 모드' };
const ROOM_MODE_COLOR = { ROOM_COIN: '#95877a', ROOM_SURVIVAL: '#ffb86c', ROOM_COOP: '#7cc4ff' };
const ROOM_LIST_REFRESH = 5;   // 로비에 있는 동안 방 목록 자동 새로고침(초)
const CHAT_LINES = 6;
const ROOM_ROW = 24;           // 방 목록 줄 높이(10줄)
const CARD_GAP = 14, CARD_H = 190;   // 대기방 참가자 칸
const CHAT_BOX = { x: 40, y: 338, w: UI_W - 80, h: 84 };   // 입력칸(아래 24px)까지 바깥 판(y 464) 안
const GAME_CHAT = { x: 8, y: 236, w: 268, h: CHAT_LINES * 13 + 8, fade: 8 };   // 게임 중 채팅(왼쪽 가운데), 8초 지난 줄은 흐리게
// 입력칸 용도별: 놓을 자리(캔버스 좌표), 글자 수, 안내 문구, Enter 동작(true면 칸을 비움)
const INPUT_MODES = {
  chat: { x: CHAT_BOX.x - 2, y: CHAT_BOX.y + CHAT_BOX.h + 12, w: CHAT_BOX.w + 4, h: 24, max: 50, hint: '채팅 입력 후 Enter', submit: v => Net.sendChat(v) },
  ingame: { x: GAME_CHAT.x, y: GAME_CHAT.y + GAME_CHAT.h + 4, w: GAME_CHAT.w, h: 22, max: 50, hint: '채팅 입력 후 Enter (ESC 닫기)', submit: v => { const ok = Net.sendChat(v); closeGameChat(); return ok; } },
  nick: { x: UI_W / 2 - 110, y: 150, w: 220, h: 26, max: 20, hint: '닉네임 입력 후 Enter', submit: v => Net.changeNickname(v), keep: true },   // 거부돼도 고쳐 쓰게 남김(저장되면 화면이 닫히며 비워짐)
};

// 입력칸(채팅·닉네임 공용): 캔버스는 한글 입력(IME)이 안 되므로 HTML input을 캔버스 위에 겹침
const textInput = document.createElement('input');
let inputMode = null;
textInput.id = 'game-text';
textInput.style.fontFamily = FONT;
textInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing) submitInput();
  else if (e.key === 'Escape') textInput.blur();
});
textInput.addEventListener('blur', () => { if (inputMode === 'ingame') closeGameChat(); });
document.body.appendChild(textInput);

function submitInput() {
  const m = INPUT_MODES[inputMode];
  if (m && m.submit(textInput.value) && !m.keep) textInput.value = '';
}

// mode: 'chat' | 'nick' | null(숨김). 용도가 바뀌면 칸을 비움
function placeTextInput(mode) {
  if (mode !== inputMode) { textInput.value = ''; inputMode = mode; }
  if (!mode) { if (textInput.style.display !== 'none') { textInput.blur(); textInput.style.display = 'none'; } return; }
  const m = INPUT_MODES[mode], r = canvas.getBoundingClientRect(), k = r.width * RES / canvas.width;   // 메뉴 틀 안이면 틀 위치만큼 밀기
  Object.assign(textInput.style, { display: 'block', left: r.left + (m.x + UiFrame.ox) * k + 'px', top: r.top + m.y * k + 'px',
    width: m.w * k + 'px', height: m.h * k + 'px', fontSize: 11 * k + 'px' });
  textInput.maxLength = m.max;
  textInput.placeholder = T(m.hint);
}

// ---------------- 게임 중 채팅(온라인 방) ----------------
const inGameChat = () => !!(G && G.raid && STATE === 'play');
function openGameChat() { Online.gameChat = true; placeTextInput('ingame'); textInput.focus(); }
function closeGameChat() { if (!Online.gameChat) return; Online.gameChat = false; placeTextInput(null); }
// 매 프레임(update 맨 앞): Enter·칸 누르기로 열고, 게임 화면이 아니면 닫음
function updateGameChat() {
  if (!inGameChat()) { closeGameChat(); return; }
  if (Online.gameChat) { placeTextInput('ingame'); return; }
  const b = GAME_CHAT;
  if (kp('Enter', 'NumpadEnter') || (Input.mouse.clicked && inRect(b.x, b.y, b.w, b.h))) { Input.mouse.clicked = false; Input.pressed = {}; openGameChat(); }
}
function drawGameChat() {
  if (!inGameChat()) return;
  const b = GAME_CHAT, now = UI.t, lines = Net.chat.slice(-CHAT_LINES);
  ctx.fillStyle = Online.gameChat ? 'rgba(18,13,11,0.75)' : 'rgba(18,13,11,0.35)'; ctx.fillRect(b.x, b.y, b.w, b.h);
  if (!lines.length) txt(ctx, 'Enter: 채팅', b.x + 6, b.y + 4, { size: 10, color: '#95877a' });
  lines.forEach((c, i) => {
    ctx.globalAlpha = Online.gameChat || now - (c.at ?? 0) < b.fade ? 1 : 0.4;
    const y = b.y + 4 + i * 13;
    if (c.notice) txt(ctx, T(c.joined ? '{0} 님이 들어왔습니다' : '{0} 님이 나갔습니다', c.name), b.x + 6, y, { size: 10, color: '#f0d890' });
    else {
      txt(ctx, c.name + ':', b.x + 6, y, { size: 10, color: c.name === Net.user.name ? '#7cf09a' : '#7cc4ff' });
      txt(ctx, c.text, b.x + 12 + textWidth(ctx, c.name + ':', 10), y, { size: 10, color: '#ffffff' });
    }
  });
  ctx.globalAlpha = 1;
}

function openTitleRanking() { Net.notice = ''; Online.ranking = true; Net.viewRanking(Online.tab); }
function closeRanking() { Online.ranking = false; Net.closeRankingView(); }
// 로그인 실패 이유(자동 로그인 포함)는 오프라인이면 남겨 둠
function openOnline() {
  Online.open = true; Online.modeSel = false; Online.notice = '';
  if (!(Net.state === 'offline' && String(Net.notice).startsWith('status.'))) Net.notice = '';
}
// 방장이 시작하면 서버가 방 전원에게 알림 → 첫 전체 상태(S_GameWorld)가 오면 Raid.begin이 화면을 바꿈
function startRoomGame() {
  Net.playing = true; Raid.over = false; Online.open = false; Online.modeSel = false; Title.modeSel = Title.codex = Title.howto = false;
  placeTextInput(null);
  G = null; STATE = 'raidwait';
}
// 방에서 시작한 게임이 끝나 타이틀로 나오면 대기방으로
function returnToRoom() {
  Net.finishGame(); openOnline();
}
// 온라인 판 진행(메뉴가 열려 있어도 계속). 연결이 끊기면 온라인 화면으로
function updateRaid(dt) {
  if (!Net.playing) { const notice = Net.notice; STATE = 'title'; openOnline(); Net.notice = notice; return; }
  if (STATE === 'raidwait') return;
  G.time += dt;
  Raid.update(dt, STATE === 'play');
  updateBullets(dt);
  updateSkills(dt);
  updateWaves(dt);   // 스킬 그림(검기·떨어지는 것). 맞은 반응만 보이고 피해는 서버
  modeUpdate(dt);
  updateEffects(dt);
}

// 페이지에 들어오면 한 번(매 프레임 update 앞에서 확인): 마지막으로 로그인한 방법으로 자동 로그인. 실패해도 다시 자동으로 하지 않음
// (구글은 저장된 유지 토큰으로 먼저, 토큰이 만료됐으면 구글 자동 로그인을 한 번)
function tryAutoLogin() {
  if (Online.autoTried || Net.state !== 'offline') return;
  const method = Net.savedLogin();
  if (method === 'google' && Net.savedResume()) { Online.autoTried = true; Net.loginResume(); return; }   // 구글 없이 바로
  if (method === 'google' && !googleReady()) return;   // 구글 스크립트를 받는 중이면 다음 프레임에(못 받으면 버튼 화면 그대로)
  Online.autoTried = true;
  if (method === 'guest') Net.loginGuest();
  else if (method === 'google') google.accounts.id.prompt();   // 전에 동의한 계정이 하나면 누르지 않고 토큰이 옴(auto_select)
}

function updateOnline() {
  if (kp('Escape', 'Backspace')) {
    if (Online.modeSel) Online.modeSel = false;
    else if (Net.nickChange) Net.nickRequired = Net.nickChange = false;   // 프로필에서 연 닉네임 변경은 취소 가능
    else if (Net.nickRequired || Net.room) return;   // 닉네임 정하기는 저장·로그아웃만, 대기방은 방 나가기로
    else Online.open = false;
  }
  if (Net.state === 'online' && !Net.room && UI.t - Online.listAt > ROOM_LIST_REFRESH) {
    Online.listAt = UI.t; Net.requestRooms(Net.rooms ? Net.rooms.page : 1);
  }
}

function drawOnline() {
  if (Net.state !== 'online') { Online.open = false; return; }   // 끊기면 로그인 화면(타이틀이 그림)
  placeTextInput(Online.modeSel ? null : Net.nickRequired ? 'nick' : 'chat');
  if (Net.nickRequired) { drawNickname(); return; }
  if (Online.modeSel) { drawRoomModeSel(); return; }
  panel(20, 16, VIEW_W - 40, VIEW_H - 32, 'rgba(32,23,18,0.96)');
  const notice = Online.notice || Net.notice;
  if (notice && notice !== 'net.online') txt(ctx, T(notice), VIEW_W / 2, 50, { size: 11, align: 'center', color: '#ffb86c' });
  if (Net.room) drawWaitingRoom(); else drawLobby();
  drawChat();
}

// 게임 시작 화면(로그인 전). 자동 로그인 중이 아니면 두 방법 모두 누를 수 있음(자동 로그인이 실패해도 막히지 않게)
function drawLogin() {
  panel(110, 60, VIEW_W - 220, VIEW_H - 120, 'rgba(32,23,18,0.96)');
  txt(ctx, '로그인', VIEW_W / 2, 74, { size: 20, align: 'center', color: '#f0d890' });
  const status = Net.state === 'connecting' ? (Net.queue ? T('로그인 대기 {0}번째', Net.queue) : '서버에 연결하는 중...') : '';
  if (status) txt(ctx, status, VIEW_W / 2, 108, { size: 13, align: 'center', color: '#d8ccb8' });
  const notice = Online.notice || Net.notice;
  if (notice && notice !== 'net.connecting') txt(ctx, T(notice), VIEW_W / 2, 128, { size: 11, align: 'center', color: '#ffb86c' });
  const x = VIEW_W / 2 - 110, w = 220, idle = Net.state === 'offline';
  if (button(x, 160, w, 30, '게스트로 시작', { color: '#2e6a64', size: 14, enabled: idle })) { Online.notice = ''; Net.loginGuest(); }
  if (idle && googleReady()) placeGoogleButton(x, 202, w, 30);
  else if (googleButton(x, 202, w, 30, idle)) Online.notice = 'net.googleUnavailable';   // 구글 스크립트를 못 받음
  wrapText(ctx, T('게스트 계정은 이 브라우저에만 저장됩니다. 브라우저 데이터를 지우면 다시 찾을 수 없습니다.'), w + 60, 11)
    .forEach((line, i) => txt(ctx, line, VIEW_W / 2, 248 + i * 15, { size: 11, align: 'center', color: '#b8a894' }));
  // 처음엔 '오프라인으로 하기', 오프라인 타이틀에서 '온라인'으로 왔으면 '뒤로가기'(동작은 같음)
  if (button(VIEW_W / 2 - 80, VIEW_H - 112, 160, 28, Title.offlineSeen ? '뒤로가기' : '오프라인으로 하기', { enabled: idle })) playOffline();
  txt(ctx, '오프라인은 싱글 플레이만 (기록·순위는 올라가지 않음)', VIEW_W / 2, VIEW_H - 78, { size: 10, align: 'center', color: '#95877a' });
}
function playOffline() { Title.offline = Title.offlineSeen = true; Online.notice = ''; Net.notice = ''; }

// 닉네임 정하기(처음 접속 = 가입 — 저장하면 계정이 생기고, 뒤로가기는 로그아웃(남는 것 없음))
function drawNickname() {
  panel(110, 60, VIEW_W - 220, VIEW_H - 120, 'rgba(32,23,18,0.96)');
  txt(ctx, '닉네임 정하기', VIEW_W / 2, 74, { size: 20, align: 'center', color: '#f0d890' });
  const notice = Net.nickBusy ? '저장하는 중...' : Net.notice && Net.notice !== 'net.online' ? T(Net.notice) : '';
  if (notice) txt(ctx, notice, VIEW_W / 2, 128, { size: 11, align: 'center', color: '#ffb86c' });
  wrapText(ctx, T('다른 유저에게 보이는 이름입니다. 한 번 정하면 다음 접속에도 그대로 씁니다.'), 280, 11)
    .forEach((line, i) => txt(ctx, line, VIEW_W / 2, 190 + i * 15, { size: 11, align: 'center', color: '#b8a894' }));
  wrapText(ctx, T('net.nickRule'), 280, 11)
    .forEach((line, i) => txt(ctx, line, VIEW_W / 2, 230 + i * 15, { size: 11, align: 'center', color: '#b8a894' }));
  if (button(VIEW_W / 2 - 80, VIEW_H - 130, 160, 28, '저장', { color: '#2e6a64', enabled: !Net.nickBusy })) submitInput();
  if (button(VIEW_W / 2 - 80, VIEW_H - 96, 160, 24, '뒤로가기', { size: 11, enabled: !Net.nickBusy })) Net.logout();
}

// 방 만들기: 모드 선택
function drawRoomModeSel() {
  panel(110, 90, VIEW_W - 220, VIEW_H - 200, 'rgba(32,23,18,0.96)');
  txt(ctx, '어떤 모드로 만들까요?', VIEW_W / 2, 108, { size: 18, align: 'center', color: '#f0d890' });
  [['ROOM_SURVIVAL', '밤을 버티고 구출 지점까지 살아남기'], ['ROOM_COOP', '크리스탈을 지키며 웨이브 막아내기']].forEach(([mode, desc], i) => {
    const y = 148 + i * 66;
    if (button(VIEW_W / 2 - 130, y, 260, 32, ROOM_MODE_NAME[mode], { color: '#2e6a64', size: 14 })) {
      Online.modeSel = false; Net.notice = ''; Net.createRoom(mode);
    }
    txt(ctx, desc, VIEW_W / 2, y + 38, { size: 11, align: 'center', color: '#b8a894' });
  });
  if (button(VIEW_W / 2 - 80, 306, 160, 28, '취소 (ESC)')) Online.modeSel = false;
}

// 오른쪽 버튼 열. [글자, 동작, 색, 사용 가능] 목록
function sideButtons(list) {
  list.forEach(([label, fn, color, enabled = true], i) => { if (button(VIEW_W - 196, 64 + i * 38, 156, 28, label, { color, size: 12, enabled })) fn(); });
}

function drawLobby() {
  txt(ctx, T('온라인 로비 · 채널 {0}', Net.channel), 40, 28, { size: 16, color: '#f0d890' });
  txt(ctx, T('접속 중: {0}', Net.user.name), VIEW_W - 40, 30, { size: 11, align: 'right', color: '#7cf09a' });
  const list = Net.rooms, lx = 40, lw = VIEW_W - 260;
  panel(lx, 64, lw, 246, '#1a1311');
  if (!list) txt(ctx, '불러오는 중...', lx + lw / 2, 180, { size: 12, align: 'center', color: '#d8ccb8' });
  else if (!list.roomList.length) txt(ctx, '열린 방이 없습니다. 방을 만들어 보세요', lx + lw / 2, 180, { size: 12, align: 'center', color: '#d8ccb8' });
  else list.roomList.forEach((r, i) => {
    const y = 67 + i * ROOM_ROW, hover = inRect(lx + 4, y, lw - 8, ROOM_ROW - 2);
    ctx.fillStyle = hover ? '#5a4232' : i % 2 ? '#241a16' : '#2a1f1a'; ctx.fillRect(lx + 4, y, lw - 8, ROOM_ROW - 2);
    txt(ctx, '#' + r.roomId, lx + 14, y + 5, { size: 11, color: '#b8a894' });
    txt(ctx, r.roomName, lx + 56, y + 5, { size: 12, color: hover ? '#f0d890' : '#ffffff' });
    txt(ctx, ROOM_MODE_NAME[r.mode], lx + lw - 70, y + 5, { size: 11, align: 'right', color: ROOM_MODE_COLOR[r.mode] });
    txt(ctx, '참가 ▶', lx + lw - 14, y + 5, { size: 11, align: 'right', color: hover ? '#f0d890' : '#95877a' });
    if (hover && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); Net.notice = ''; Net.joinRoom(r.roomId); }
  });
  if (list && list.totalPages > 1) {
    const px = VIEW_W - 196, cy = 286;   // 버튼 열 아래쪽(목록 끝과 맞춤)
    if (button(px, cy, 44, 24, '◀', { enabled: list.page > 1 })) Net.requestRooms(list.page - 1);
    txt(ctx, `${list.page} / ${list.totalPages}`, px + 78, cy + 5, { size: 11, align: 'center' });
    if (button(px + 112, cy, 44, 24, '▶', { enabled: list.page < list.totalPages })) Net.requestRooms(list.page + 1);
  }
  sideButtons([
    ['방 만들기', () => { Net.notice = ''; Online.modeSel = true; }, '#2e6a64'],
    ['새로고침', () => { Online.listAt = UI.t; Net.requestRooms(list ? list.page : 1); }],
    ['돌아가기 (ESC)', () => { Online.open = false; }],
  ]);
  drawLobbyJob(VIEW_W - 196, 182, 156);
}
// 로비 오른쪽(버튼 열과 페이지 버튼 y 286 사이): 방에 들어갈 때 쓸 직업(그림 + ◀ ▶)
function drawLobbyJob(x, y, w) {
  const c = CLASS_DATA[Net.job], n = JOB_KEYS.length, k = JOB_KEYS.indexOf(Net.job), s = getChar(c.spr, 3);
  panel(x, y, w, 96, '#1a1311');
  txt(ctx, '내 직업', x + w / 2, y + 5, { size: 11, align: 'center', color: '#b8a894' });
  drawArt(s.down[Math.floor(UI.t * 4) % 4], Math.round(x + w / 2 - s.w / 2), y + 70 - s.h);
  txt(ctx, c.name, x + w / 2, y + 76, { size: 12, align: 'center', color: '#f0d890' });
  const pick = d => { Net.notice = ''; Net.setJob(JOB_KEYS[(k + d + n) % n]); };
  if (button(x + 8, y + 32, 24, 28, '◀', { size: 11 })) pick(-1);
  if (button(x + w - 32, y + 32, 24, 28, '▶', { size: 11 })) pick(1);
}

function drawWaitingRoom() {
  txt(ctx, T('대기방 · {0}', Net.room.name), 40, 28, { size: 16, color: '#f0d890' });
  txt(ctx, ROOM_MODE_NAME[Net.room.mode], 40, 50, { size: 11, color: ROOM_MODE_COLOR[Net.room.mode] });
  txt(ctx, T('참가자 {0}/{1}', Net.members.length, ROOM_CAPACITY), VIEW_W - 40, 30, { size: 11, align: 'right', color: '#d8ccb8' });
  const x0 = 40, w = (VIEW_W - 80 - CARD_GAP * (ROOM_CAPACITY - 1)) / ROOM_CAPACITY;
  for (let i = 0; i < ROOM_CAPACITY; i++) drawMemberCard(Net.members[i], i, x0 + i * (w + CARD_GAP), 72, w);
  const me = Net.me(), busy = Net.members.some(u => u.playing);
  const allReady = Net.members.every(u => u.host || u.ready);
  const hint = !me ? '참가자 정보를 불러오는 중...' : busy ? '진행 중인 게임이 끝나면 다시 시작할 수 있습니다' : !me.host ? '방장이 시작하면 게임이 시작됩니다'
    : allReady ? '시작할 수 있습니다' : '모두 준비하면 시작할 수 있습니다';
  txt(ctx, hint, x0, 288, { size: 11, color: '#d8ccb8' });
  const bx = VIEW_W - 40 - 130, by = 280;
  if (button(bx, by, 130, 30, '방 나가기')) Net.leaveRoom();
  if (!me) return;
  if (me.host) { if (button(bx - 144, by, 130, 30, '시작하기', { color: '#2e6a64', enabled: allReady && !busy })) { Net.notice = ''; Net.startGame(); } }
  else if (button(bx - 144, by, 130, 30, me.ready ? '준비 취소' : '준비하기', { color: me.ready ? '#7a2a3a' : '#2e6a64', enabled: !busy })) { Net.notice = ''; Net.setReady(!me.ready); }
}
// 참가자 한 칸: 직업 그림, 이름·직업, 상태. u가 없으면 빈 자리
function drawMemberCard(u, i, x, y, w) {
  const cx = x + w / 2, me = u && u.name === Net.user.name;
  panel(x, y, w, CARD_H, u ? '#2a1f1a' : '#17110f');
  if (!u) { txt(ctx, '빈 자리', cx, y + CARD_H / 2 - 8, { size: 12, align: 'center', color: '#6a5c50' }); return; }
  const [state, color] = u.playing ? ['게임 중', '#ffb86c'] : u.host ? ['방장', '#f0d890'] : u.ready ? ['준비 완료', '#38d0c0'] : ['대기', '#95877a'];
  const job = jobKey(u.job), c = CLASS_DATA[job], s = 88, px = Math.round(cx - s / 2), py = y + 16, spr = getChar(c.spr, 4);
  ctx.fillStyle = me ? '#7cf09a' : '#7a5c34'; ctx.fillRect(px - 2, py - 2, s + 4, s + 4);
  ctx.fillStyle = '#120d0b'; ctx.fillRect(px, py, s, s);
  drawArt(spr.down[me ? Math.floor(UI.t * 4) % 4 : 0], Math.round(cx - spr.w / 2), Math.round(py + (s - spr.h) / 2));
  txt(ctx, u.name, cx, y + 112, { size: 12, align: 'center', color: me ? '#7cf09a' : '#ffffff' });
  txt(ctx, me ? T('나 · {0}', T(c.name)) : c.name, cx, y + 130, { size: 10, align: 'center', color: me ? '#7cf09a' : '#d8ccb8' });
  // 내 칸: 직업 바꾸기(판이 진행 중이 아닐 때. 서버가 방 전원에게 알림)
  if (me && !Net.members.some(m => m.playing)) {
    const n = JOB_KEYS.length, k = JOB_KEYS.indexOf(job), pickJob = d => { Net.notice = ''; Net.setJob(JOB_KEYS[(k + d + n) % n]); };
    if (button(px - 28, py + 30, 22, 28, '◀', { size: 11 })) pickJob(-1);
    if (button(px + s + 6, py + 30, 22, 28, '▶', { size: 11 })) pickJob(1);
  }
  ctx.fillStyle = '#17110f'; ctx.fillRect(x + 12, y + CARD_H - 34, w - 24, 22);
  txt(ctx, state, cx, y + CARD_H - 30, { size: 12, align: 'center', color });
}

function drawChat() {
  const b = CHAT_BOX;
  panel(b.x, b.y, b.w, b.h, '#120d0b');
  txt(ctx, Net.room ? '방 채팅' : '채널 채팅', b.x + b.w - 6, b.y + 3, { size: 9, align: 'right', color: '#95877a' });
  Net.chat.slice(-CHAT_LINES).forEach((c, i) => {
    const y = b.y + 4 + i * 13;
    if (c.notice) txt(ctx, T(c.joined ? '{0} 님이 들어왔습니다' : '{0} 님이 나갔습니다', c.name), b.x + 6, y, { size: 10, color: '#f0d890' });
    else {
      const me = c.name === Net.user.name;
      txt(ctx, c.name + ':', b.x + 6, y, { size: 10, color: me ? '#7cf09a' : '#7cc4ff' });
      txt(ctx, c.text, b.x + 12 + textWidth(ctx, c.name + ':', 10), y, { size: 10, color: '#ffffff' });
    }
  });
}

// 구글 로그인 버튼은 구글 스크립트가 만든 HTML 요소라 입력칸처럼 캔버스 위에 겹침. 이번 프레임에 놓지 않았으면 숨김(endGoogleFrame)
const googleBox = document.createElement('div');
googleBox.id = 'google-box';
document.body.appendChild(googleBox);
const GoogleBtn = { ready: false, key: '', placed: false };
function googleReady() {
  if (GoogleBtn.ready) return true;
  if (!window.google || !google.accounts || !google.accounts.id) return false;
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, auto_select: true, callback: r => {
    // 로그인 뒤에는 프로필 창의 연동 버튼으로 온 것만 연동(늦게 도착한 로그인용 토큰으로 다른 구글 계정이 연동되지 않게)
    if (Net.state === 'online') { if (Profile.open && String(r.select_by || '').startsWith('btn')) Net.linkGoogle(r.credential); return; }
    // 자동 로그인 창에서 온 토큰은 구글이 아직 기억된 방법일 때만(그사이 로그아웃했으면 버림). 버튼으로 온 것(select_by 'btn…')은 항상
    if (!String(r.select_by || '').startsWith('btn') && Net.savedLogin() !== 'google') return;
    Online.notice = ''; Net.loginGoogle(r.credential);
  } });
  return (GoogleBtn.ready = true);
}
function placeGoogleButton(x, y, w, h, text = 'signin_with') {
  const r = canvas.getBoundingClientRect(), k = r.width * RES / canvas.width;
  const width = Math.round(Math.min(400, w * k)), px = h * k;
  const size = px >= 40 ? 'large' : px >= 32 ? 'medium' : 'small', key = `${width}|${size}|${I18N.lang}|${text}`;
  if (key !== GoogleBtn.key) {   // 크기·언어가 바뀔 때만 다시 그림
    GoogleBtn.key = key;
    googleBox.replaceChildren();
    google.accounts.id.renderButton(googleBox, { type: 'standard', theme: 'outline', text, size, width, locale: I18N.lang });
  }
  Object.assign(googleBox.style, { display: 'flex', left: r.left + (x + UiFrame.ox) * k + 'px', top: r.top + y * k + 'px', width: w * k + 'px', height: px + 'px' });
  GoogleBtn.placed = true;
}
function endGoogleFrame() {
  if (!GoogleBtn.placed && googleBox.style.display !== 'none') googleBox.style.display = 'none';
  GoogleBtn.placed = false;
}

// 구글 스크립트를 못 받았을 때 대신 그리는 버튼(흰 바탕 + G 로고) — 누르면 안내만
function googleButton(x, y, w, h, enabled) {
  const hover = enabled && inRect(x, y, w, h);
  ctx.fillStyle = PAL.K; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = !enabled ? '#8a8494' : hover ? '#f1f3f4' : '#ffffff'; ctx.fillRect(x, y, w, h);
  const cx = x + 22, cy = y + h / 2;
  [['#4285f4', -0.25, 0.25], ['#34a853', 0.25, 1.75], ['#fbbc05', 1.75, 2.25], ['#ea4335', 2.25, 3.75]].forEach(([c, a0, a1]) => {
    ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, 7, a0 * Math.PI / 2, a1 * Math.PI / 2); ctx.stroke();
  });
  ctx.fillStyle = '#4285f4'; ctx.fillRect(cx, cy - 1.5, 7, 3);
  txt(ctx, 'Google로 로그인', x + w / 2 + 12, cy - 1, { size: 13, align: 'center', base: 'middle', color: '#3c4043', outline: false });
  if (hover && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); return true; }
  return false;
}

function drawRanking() {
  panel(80, 40, VIEW_W - 160, VIEW_H - 80, 'rgba(32,23,18,0.96)');
  txt(ctx, '순위표', VIEW_W / 2, 52, { size: 20, align: 'center', color: '#f0d890' });
  [['survivalDays', '생존 모드'], ['coopWave', '협동 모드']].forEach(([key, label], i) => {
    if (button(VIEW_W / 2 - 150 + i * 160, 84, 140, 24, label, { hot: Online.tab === key })) { Online.tab = key; Net.viewRanking(key); }
  });
  const data = Net.rankings[RECORD_MODES[Online.tab]];
  const unit = Online.tab === 'survivalDays' ? '{0}일' : '웨이브 {0}';
  if (!data) txt(ctx, Net.state === 'offline' ? T(Net.notice || 'net.connectFailed') : '불러오는 중...', VIEW_W / 2, 200, { size: 13, align: 'center', color: '#d8ccb8' });
  else if (data.statusCode !== 'OK') txt(ctx, T('status.' + data.statusCode), VIEW_W / 2, 200, { size: 13, align: 'center', color: '#ffb86c' });
  else {
    if (!data.entries.length) txt(ctx, '아직 기록이 없습니다', VIEW_W / 2, 200, { size: 13, align: 'center', color: '#d8ccb8' });
    data.entries.forEach((e, i) => {
      const y = 124 + i * 22, mine = !!Net.user && e.nickname === Net.user.name;
      txt(ctx, `${e.rank}`, 150, y, { size: 13, align: 'right', color: e.rank <= 3 ? '#f0d890' : '#ffffff' });
      txt(ctx, e.nickname, 176, y, { size: 13, color: mine ? '#7cf09a' : '#ffffff' });
      txt(ctx, T(unit, e.value), VIEW_W - 150, y, { size: 13, align: 'right' });
    });
    const mine = data.myRank ? T('내 기록: {0} · {1}위', T(unit, data.myBest), data.myRank) : '내 기록 없음';
    if (Net.user) txt(ctx, mine, VIEW_W / 2, 352, { size: 13, align: 'center', color: '#7cf09a' });
  }
  if (button(VIEW_W / 2 - 170, VIEW_H - 74, 160, 28, '새로고침')) Net.viewRanking(Online.tab);
  if (button(VIEW_W / 2 + 10, VIEW_H - 74, 160, 28, '돌아가기 (ESC)')) closeRanking();
}
