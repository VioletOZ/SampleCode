'use strict';
// ============================================================
//  게임 서버(OZServer) 연결 — WebSocket 위로 서버와 같은 패킷 형식을 주고받음
//  [본문 크기 4바이트 + 타입 2바이트(빅엔디언)] + protobuf 본문. 받은 바이트는 이어 붙여 헤더 기준으로 자름
// ============================================================
const NET_HEADER = 6;
const HEARTBEAT_MS = 30000;          // 서버는 60초 무응답이면 끊음
const GUEST_KEY = 'pixelraiders_guest_id';
const LOGIN_KEY = 'pixelraiders_login';
const RESUME_KEY = 'pixelraiders_resume';   // 구글 로그인 때 서버가 준 로그인 유지 토큰 — 다음 접속은 구글 없이 이것으로
// LOGIN_KEY: 마지막으로 로그인한 방법('guest' | 'google') — 다음에 게임을 열면 같은 방법으로 자동 로그인. 계정이 생긴 뒤(닉네임 저장)에만 기억
// 구글 OAuth 웹 클라이언트 ID(공개값). 서버 server.conf의 google_client_id와 같게
const GOOGLE_CLIENT_ID = '190912478522-relelomkrv2gvnvld9suq05anhaa0ird.apps.googleusercontent.com';
const RECORD_MODES = { survivalDays: 'RECORD_SURVIVAL_DAYS', coopWave: 'RECORD_COOP_WAVE' };
const RECORD_LIMITS = { survivalDays: 10, coopWave: 30 };   // 서버 상한(Record/RecordRules.h)과 같게
const NICKNAME_RULE = /^[0-9A-Za-z가-힣]{2,20}$/;            // 서버 규칙(User/NicknameRules.h)과 같게
const NICKNAME_MAX_WIDTH = 20;                               // 한글 2, 영문·숫자 1
function nicknameWidth(s) { return [...s].reduce((w, c) => w + (c.charCodeAt(0) < 0x80 ? 1 : 2), 0); }
// 받는 패킷 타입 -> 메시지
const NET_INBOUND = {
  USER_LOGIN: 'S_Login', LOGIN_QUEUE: 'S_LoginQueue', USER_LOGOUT: 'S_Logout', PROTOCOL_ERROR: 'S_ProtocolError',
  USER_INFO_UPDATE: 'S_UserInfoUpdate', USER_AVATAR_SET: 'S_AvatarSet', ACCOUNT_LINK: 'S_AccountLink',
  RECORD_SUBMIT: 'S_RecordSubmit', RECORD_RANKING: 'S_RecordRanking',
  ROOM_LIST: 'S_RoomList', ROOM_CREATE: 'S_RoomCreate', ROOM_JOIN: 'S_RoomJoin', ROOM_LEAVE: 'S_RoomLeave', ROOM_USER_LIST: 'S_RoomInfo',
  ROOM_JOB_SET: 'S_RoomJob', GAME_READY: 'S_GameReady', GAME_START: 'S_GameStart', GAME_FINISH: 'S_GameFinish', GAME_INPUT: 'S_GameInput', GAME_WORLD: 'S_GameWorld',
  CHAT_MESSAGE: 'C_ChatPacket',   // 채팅 브로드캐스트·입퇴장 알림. 오류 응답(S_ChatPacket)도 같은 필드 1(status_code)이라 이것으로 읽음
};
// 직업: 방 참가자(S_RoomInfo)는 enum 이름, 판(RaidPlayer.job)은 숫자 → data/classes.js 키
const JOB_WIRE = ['JOB_SWORDSMAN', 'JOB_ARCHER', 'JOB_MAGE'];
const jobKey = v => JOB_KEYS[typeof v === 'string' ? JOB_WIRE.indexOf(v) : v] || 'swordsman';
const ROOM_CAPACITY = 3;       // 서버 Room/GameRules.h WEB_ROOM_CAPACITY와 같게
const CHAT_KEEP = 30;          // 보관하는 채팅 줄 수
const CHAT_MAX_BYTES = 150;    // 서버 채팅 상한(한글 50자)

const Net = {
  state: 'offline',      // offline | connecting | online
  user: null,            // { name, google, id, avatar }
  notice: '',            // 화면에 보일 마지막 안내(번역 키)
  queue: 0,              // 로그인 대기 순번
  rankings: {},          // 모드 -> S_RecordRanking
  lastSubmit: null,      // 마지막 기록 제출 결과
  rankWant: null,        // 마지막으로 요청한 순위 모드(거부 응답은 mode가 비어 옴)
  channel: 0, room: null, rooms: null, members: [], chat: [],
  nickRequired: false, nickBusy: false,   // 처음 접속이면 서버가 요구 — 정하기 전에는 로비를 보여 주지 않음
  playing: false,        // 방에서 시작한 게임 진행 중
  guestView: false,      // 순위표만 보려고 로그인 없이 연결
  ws: null, buf: new Uint8Array(0), hb: null, root: null, tempId: null,

  ready() {
    if (this.root) return true;
    if (!window.protobuf || !window.PROTO_JSON) { this.notice = 'net.unavailable'; return false; }
    this.root = protobuf.Root.fromJSON(window.PROTO_JSON);
    this.types = this.root.lookupEnum('protobuf.PacketType').values;
    this.byNumber = Object.fromEntries(Object.entries(this.types).map(([k, v]) => [v, k]));
    return true;
  },
  msg(name) { return this.root.lookupType('protobuf.' + name); },
  url() {
    const q = new URLSearchParams(location.search).get('server');
    if (q) return q;
    if (location.protocol === 'https:') return `wss://${location.host}`;   // 보안 페이지는 ws:// 를 막음
    return location.protocol === 'http:' ? `ws://${location.host}` : 'ws://localhost:12346';
  },
  // 게스트 ID는 로그인 비밀값: 화면에 보이지 않음. 새로 만든 것은 가입(닉네임 저장)이 끝난 뒤에만 저장(remember)
  guestId() {
    if (!this.tempId) { try { this.tempId = localStorage.getItem(GUEST_KEY); } catch (e) { /* 무시 */ } }
    if (!this.tempId) {   // 'g_' + 16자리 16진수 = 18자(서버 ID 상한 20자)
      const r = crypto.getRandomValues(new Uint8Array(8));
      this.tempId = 'g_' + Array.from(r, b => b.toString(16).padStart(2, '0')).join('');
    }
    return this.tempId;
  },
  remember(method) {
    try {
      localStorage.setItem(LOGIN_KEY, method);
      if (method === 'guest') localStorage.setItem(GUEST_KEY, this.tempId);
      else localStorage.removeItem(GUEST_KEY);   // 구글로 연동한 게스트 ID는 더 이상 쓸 수 없음
    } catch (e) { /* 무시 */ }
  },

  // 로그인 없이 연결해 순위만 봄(메인 메뉴). 이미 접속 중이면 그 연결을 씀
  viewRanking(key) {
    this.rankKey = key;   // 연결되는 동안 탭을 바꾸면 마지막에 고른 것을 요청
    if (this.state === 'online' || this.guestView) { this.requestRanking(key); return; }
    this.connect(() => { this.guestView = true; this.requestRanking(this.rankKey); });
  },
  closeRankingView() { if (this.state !== 'online') { this.closed(''); this.rankings = {}; } },
  loginGuest() { this.login({ uuid: this.guestId() }, 'guest'); },
  loginGoogle(token) { this.login({ googleToken: token }, 'google'); },   // 게스트 계정과 별개(게스트 ID를 보내지 않음)
  loginResume() { this.login({ resumeToken: this.savedResume() }, 'google', true); },
  login(fields, method, resuming = false) {
    this.method = method; this.resuming = resuming;
    this.connect(() => {
      this.send('USER_LOGIN', 'C_Login', fields);
      this.hb = setInterval(() => this.send('HEARTBEAT', 'C_Heartbeat', {}), HEARTBEAT_MS);
    });
  },
  connect(onopen) {
    if (this.state !== 'offline' || !this.ready()) return;
    this.state = 'connecting'; this.notice = 'net.connecting';
    let ws;
    try { ws = new WebSocket(this.url()); } catch (e) { this.closed('net.connectFailed'); return; }   // 잘못된 주소
    ws.binaryType = 'arraybuffer';
    ws.onopen = onopen;
    ws.onmessage = e => this.receive(new Uint8Array(e.data));
    ws.onclose = () => this.closed(this.state === 'online' ? 'net.disconnected' : 'net.connectFailed');
    this.ws = ws;
  },
  savedLogin() { try { return localStorage.getItem(LOGIN_KEY); } catch (e) { return null; } },
  savedResume() { try { return localStorage.getItem(RESUME_KEY); } catch (e) { return null; } },
  setResume(token) { try { if (token) localStorage.setItem(RESUME_KEY, token); else localStorage.removeItem(RESUME_KEY); } catch (e) { /* 무시 */ } },
  // 로그아웃을 누르면 기억을 지움 → 다음엔 방법을 고르는 화면
  logout() {
    try { localStorage.removeItem(LOGIN_KEY); } catch (e) { /* 무시 */ }
    if (this.state === 'online') this.send('USER_LOGOUT', 'C_Logout', { resumeToken: this.savedResume() || '' });   // 서버의 유지 토큰도 삭제
    this.setResume(null);
    if (GoogleBtn.ready) { google.accounts.id.cancel(); google.accounts.id.disableAutoSelect(); }   // 떠 있는 자동 로그인 창 닫기 + 다음 자동 선택 끔
    this.closed('net.loggedOut');
  },
  closed(notice) {
    clearInterval(this.hb); this.hb = null;
    if (this.ws) { this.ws.onclose = null; this.ws.close(); this.ws = null; }
    this.state = 'offline'; this.user = null; this.queue = 0; this.buf = new Uint8Array(0);
    this.channel = 0; this.room = null; this.rooms = null; this.members = []; this.chat = [];
    if (!this.guestView) this.rankings = {};   // 로그인 없이 보던 순위는 서버가 끊어도(로그인 전 30초) 화면에 남김
    this.nickRequired = this.nickChange = false; this.nickBusy = this.linkBusy = false; this.playing = false; this.guestView = false;
    this.notice = notice;
  },

  send(type, name, fields) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const T = this.msg(name);
    const body = T.encode(T.fromObject(fields)).finish();   // fromObject: enum 이름 문자열을 숫자로 바꿈(create는 안 바꿔 0으로 감)
    const out = new Uint8Array(NET_HEADER + body.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, body.length);
    dv.setUint16(4, this.types[type]);
    out.set(body, NET_HEADER);
    this.ws.send(out);
  },
  receive(bytes) {
    const joined = new Uint8Array(this.buf.length + bytes.length);
    joined.set(this.buf); joined.set(bytes, this.buf.length);
    let at = 0;
    while (joined.length - at >= NET_HEADER) {
      const dv = new DataView(joined.buffer, at);
      const size = dv.getUint32(0), type = this.byNumber[dv.getUint16(4)];
      if (joined.length - at < NET_HEADER + size) break;
      const name = NET_INBOUND[type];
      if (name) this.handle(type, this.msg(name).toObject(this.msg(name).decode(joined.subarray(at + NET_HEADER, at + NET_HEADER + size)),
        { enums: String, defaults: true, arrays: true }));
      at += NET_HEADER + size;
    }
    this.buf = joined.slice(at);
  },
  handle(type, m) {
    if (type === 'LOGIN_QUEUE') { this.queue = m.position; this.notice = 'net.queued'; return; }
    if (type === 'USER_LOGIN') {
      if (m.statusCode !== 'OK') {
        // 유지 토큰이 만료·삭제됨: 지우고 구글 자동 로그인을 한 번 시도하게 함
        if (this.resuming && m.statusCode === 'ERR_AUTH_FAILED') { this.setResume(null); Online.autoTried = false; }
        this.closed('status.' + m.statusCode); return;
      }
      // 가입 대기(계정 없음, id 0)면 아무것도 기억하지 않음 — 닉네임을 저장하면 서버가 S_Login을 다시 보냄
      if (m.userInfo.id !== '0') { if (m.resumeToken) this.setResume(m.resumeToken); this.remember(this.method); }
      this.state = 'online'; this.queue = 0; this.notice = 'net.online';
      this.user = { name: m.userInfo.name, google: m.google, id: m.userInfo.id, avatar: m.userInfo.avatar };
      this.channel = m.channel; if (m.channel) { this.requestRooms(1); if (this.job !== 'swordsman') this.setJob(this.job); }
      this.nickRequired = m.nicknameRequired; this.nickBusy = false;
      return;
    }
    if (type === 'USER_AVATAR_SET') { if (m.statusCode === 'OK') this.user.avatar = m.avatar; else this.notice = 'status.' + m.statusCode; return; }
    if (type === 'ACCOUNT_LINK') {
      this.linkBusy = false;
      if (m.statusCode !== 'OK') { this.notice = 'status.' + m.statusCode; return; }
      this.setResume(m.resumeToken); this.remember('google'); this.tempId = null;
      this.user.google = true; this.notice = 'net.linked';
      return;
    }
    if (type === 'USER_INFO_UPDATE') {
      this.nickBusy = false;
      if (m.statusCode !== 'OK') { this.notice = 'status.' + m.statusCode; return; }
      this.user.name = m.userInfo.name; this.nickRequired = this.nickChange = false; this.notice = 'net.nickSaved';
      return;
    }
    if (type === 'RECORD_SUBMIT') { this.lastSubmit = m; return; }
    if (type === 'RECORD_RANKING') { this.rankings[m.statusCode === 'OK' ? m.mode : this.rankWant] = m; return; }
    if (type === 'CHAT_MESSAGE') { this.onChat(m); return; }
    if (type === 'GAME_INPUT' || type === 'GAME_FINISH') return;   // 끝난 직후 도착한 요청의 거부 — 알릴 것 없음
    if (type === 'GAME_WORLD') { Raid.onWorld(m); return; }
    if (m.statusCode !== 'OK') { this.notice = 'status.' + m.statusCode; return; }   // 방 요청 거부(가득 참 등)
    if (type === 'ROOM_JOB_SET') this.onJob(jobKey(m.job));
    else if (type === 'ROOM_LIST') this.rooms = m;
    else if (type === 'ROOM_CREATE' || type === 'ROOM_JOIN') {
      this.room = { id: m.roomInfo.roomId, name: m.roomInfo.roomName, mode: m.roomInfo.mode }; this.chat = []; this.members = [];
      this.requestMembers();
    } else if (type === 'ROOM_LEAVE') { this.room = null; this.playing = false; this.chat = []; this.requestRooms(1); }
    else if (type === 'ROOM_USER_LIST' && this.room && m.roomInfo && m.roomInfo.roomId === this.room.id) this.members = m.members;
    else if (type === 'GAME_START' && this.room) startRoomGame();
    else if (type === 'PROTOCOL_ERROR') this.notice = 'status.' + m.statusCode;
  },
  onChat(m) {
    if (m.statusCode) {   // S_ChatPacket(오류)는 숫자 status_code
      this.notice = 'status.' + this.root.lookupEnum('protobuf.StatusCode').valuesById[m.statusCode]; return;
    }
    const name = m.userInfo ? m.userInfo.name : '';
    if (m.chatType === 'CHAT_NOTICE') {   // 방 입장/퇴장(참가자 목록은 서버가 따로 보냄)
      this.chat.push({ notice: true, name, joined: m.message.endsWith('joined the room'), at: UI.t });
    } else this.chat.push({ name, text: m.message, at: UI.t });
    if (this.chat.length > CHAT_KEEP) this.chat.shift();
  },

  // 보냈으면 true. 규칙에 맞지 않으면 안내만
  changeNickname(name) {
    name = name.trim();
    if (this.state !== 'online' || this.nickBusy) return false;
    if (!NICKNAME_RULE.test(name) || nicknameWidth(name) > NICKNAME_MAX_WIDTH) { this.notice = 'net.nickRule'; return false; }
    this.nickBusy = true; this.notice = '';
    this.send('USER_INFO_UPDATE', 'C_UserInfoUpdate', { nickname: name });
    return true;
  },
  setAvatar(avatar) { if (this.state === 'online') this.send('USER_AVATAR_SET', 'C_AvatarSet', { avatar }); },
  linkGoogle(token) {
    if (this.state !== 'online' || this.user.google || this.linkBusy) return;
    this.linkBusy = true; this.notice = '';
    this.send('ACCOUNT_LINK', 'C_AccountLink', { googleToken: token });
  },
  requestRooms(page) { this.send('ROOM_LIST', 'C_RoomList', { page }); },
  createRoom(mode) { this.send('ROOM_CREATE', 'C_RoomCreate', { roomType: 'ROOM_PUBLIC', mode }); },
  joinRoom(roomId) { this.send('ROOM_JOIN', 'C_RoomJoin', { roomId }); },
  leaveRoom() { this.send('ROOM_LEAVE', 'C_RoomLeave', {}); },
  requestMembers() { if (this.room) this.send('ROOM_USER_LIST', 'C_RoomInfo', { roomInfo: { roomId: this.room.id } }); },
  me() { return this.members.find(u => u.name === this.user.name); },
  setReady(ready) { this.send('GAME_READY', 'C_GameReady', { ready }); },
  setJob(job) { this.send('ROOM_JOB_SET', 'C_RoomJob', { job: JOB_WIRE[JOB_KEYS.indexOf(job)] }); },
  // 온라인 직업: 로비에서 정해 두면 방에 들어갈 때 그 직업(서버 세션에 저장). 브라우저에도 남겨 다음 접속 때 다시 보냄
  job: (() => { try { const j = localStorage.getItem('pixelraiders_online_job'); return CLASS_DATA[j] ? j : 'swordsman'; } catch (e) { return 'swordsman'; } })(),
  onJob(job) { this.job = job; try { localStorage.setItem('pixelraiders_online_job', job); } catch (e) { /* 무시 */ } },
  startGame() { this.send('GAME_START', 'C_GameStart', {}); },
  finishGame() { this.playing = false; if (!Raid.over) this.send('GAME_FINISH', 'C_GameFinish', {}); },   // 전원이 쓰러져 끝났으면 서버가 이미 대기로 되돌림
  // 보냈으면 true. 빈 글·상한 초과는 보내지 않음
  sendChat(text) {
    text = text.trim();
    if (this.state !== 'online' || !text || new TextEncoder().encode(text).length > CHAT_MAX_BYTES) return false;
    this.send('CHAT_MESSAGE', 'C_ChatPacket', { message: text });
    return true;
  },

  // 기록 제출(온라인일 때만). 서버 상한을 넘는 값은 상한으로 맞춰 보냄
  submitRecord(key, value) {
    const mode = RECORD_MODES[key];
    if (this.state !== 'online' || this.nickRequired || !mode || value < 1) return;   // 닉네임을 정하기 전에는 보내지 않음
    this.send('RECORD_SUBMIT', 'C_RecordSubmit', { mode, value: Math.min(value, RECORD_LIMITS[key]) });
  },
  requestRanking(key) {
    if (this.state !== 'online' && !this.guestView) return;
    this.rankWant = RECORD_MODES[key];
    this.send('RECORD_RANKING', 'C_RecordRanking', { mode: this.rankWant });
  },
};
