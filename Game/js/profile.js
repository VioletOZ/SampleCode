'use strict';
// ============================================================
//  계정 정보: 타이틀 오른쪽 위 프로필 칸 → 프로필 창(사진 고르기·기록·닉네임 변경)
//  사진은 이 브라우저에만 저장(서버에 보내지 않음)
// ============================================================
const AVATAR_KEY = 'pixelraiders_avatar_v1';
const AVATARS = ['hero', 'player', 'knight', 'archer', 'wizard', 'villager', 'king', 'goblin', 'cultist', 'demon'];
const HERO_FACE = [98, 12, 46, 46];   // hero.png 안의 얼굴 자리(x, y, w, h)
const Profile = { open: false, avatar: (() => { try { return localStorage.getItem(AVATAR_KEY) || 'hero'; } catch (e) { return 'hero'; } })() };

function setAvatar(k) {
  Profile.avatar = k;
  try { localStorage.setItem(AVATAR_KEY, k); } catch (e) { /* 무시 */ }
}
// 사진 한 칸: 주인공 일러스트는 얼굴 부분, 캐릭터는 그림 윗부분(머리)
function drawAvatar(k, x, y, size) {
  ctx.fillStyle = '#2a201b'; ctx.fillRect(x, y, size, size);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip();
  if (k === 'hero') { if (HERO_IMG.complete && HERO_IMG.naturalWidth) ctx.drawImage(HERO_IMG, ...HERO_FACE, x, y, size, size); }
  else {
    const img = getChar(k, 2).down[0], side = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - side) / 2, 0, side, side, x, y, size, size);
  }
  ctx.restore();
  ctx.strokeStyle = '#8a6a4c'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
}
const profileName = () => Net.user ? Net.user.name : T('게스트');
const onlineNow = () => Net.state === 'online';
// 구글 계정은 서버 번호, 게스트는 게스트 ID 앞부분(구글로 쓰는 브라우저에 게스트 ID를 만들지 않음)
function accountNo() {
  if (Net.user) return Net.user.google ? String(Net.user.id) : Net.guestId().slice(2, 10);
  return Net.savedLogin() === 'google' ? '-' : Net.guestId().slice(2, 10);
}

// 타이틀 오른쪽 위 칸(누르면 프로필 창)
function drawProfileBadge() {
  const w = 156, x = VIEW_W - w - 8, y = 8;
  const hover = inRect(x, y, w, 40);
  panel(x, y, w, 40, hover ? 'rgba(60,44,34,0.95)' : 'rgba(28,20,16,0.88)');
  drawAvatar(Profile.avatar, x + 6, y + 6, 28);
  txt(ctx, profileName(), x + 40, y + 7, { size: 11, color: '#ffffff' });
  txt(ctx, onlineNow() ? '온라인' : '오프라인', x + 40, y + 22, { size: 9, color: onlineNow() ? '#7cf09a' : '#95877a' });
  if (hover && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); Profile.open = true; }
}

function updateProfile() {
  if (kp('Escape', 'Backspace', 'Enter')) Profile.open = false;
}
function drawProfile() {
  overlay(0.55);
  const w = 440, h = 330, x = (VIEW_W - w) / 2, y = (VIEW_H - h) / 2;
  panel(x, y, w, h, '#211815');
  txt(ctx, '프로필', x + 16, y + 12, { size: 18, color: '#f0d890' });
  drawAvatar(Profile.avatar, x + 16, y + 44, 96);
  const rows = [
    ['닉네임', profileName()],
    ['상태', T(onlineNow() ? '온라인' : '오프라인')],
    ['계정', Net.user && Net.user.google ? 'Google' : T('게스트')],
    ['계정 번호', accountNo()],
    ['생존 최고 기록', T('{0}일', RECORDS.survivalDays)],
    ['협동 최고 기록', T('웨이브 {0}', RECORDS.coopWave)],
    ['도감 수집률', (([f, a]) => `${f}/${a} (${Math.floor(f / a * 100)}%)`)(codexCount())],
  ];
  for (const [key, label] of [['survivalDays', '생존 순위'], ['coopWave', '협동 순위']]) {
    const r = Net.rankings[RECORD_MODES[key]];
    if (r && r.myRank) rows.push([label, T('{0}위', r.myRank)]);
  }
  rows.forEach(([k, v], i) => {
    txt(ctx, k, x + 128, y + 46 + i * 17, { size: 11, color: '#b8a894' });
    txt(ctx, v, x + w - 16, y + 46 + i * 17, { size: 11, align: 'right', color: '#ffffff' });
  });
  // 사진 고르기
  txt(ctx, '프로필 사진', x + 16, y + 196, { size: 11, color: '#f0d890' });
  AVATARS.forEach((k, i) => {
    const ax = x + 16 + i * 41, ay = y + 214, sel = Profile.avatar === k;
    drawAvatar(k, ax, ay, 36);
    if (sel) { ctx.strokeStyle = '#38d0c0'; ctx.lineWidth = 2; ctx.strokeRect(ax - 1, ay - 1, 38, 38); }
    if (inRect(ax, ay, 36, 36) && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); setAvatar(k); }
  });
  // 닉네임 변경은 온라인 로비에서만(서버 규칙과 같음)
  const canNick = onlineNow() && !Net.room;
  if (canNick && button(x + 16, y + h - 42, 140, 28, '닉네임 변경')) { Profile.open = false; Net.nickRequired = true; Net.nickChange = true; openOnline(); }
  if (!canNick) txt(ctx, '닉네임 변경은 온라인 로비에서', x + 16, y + h - 34, { size: 10, color: '#95877a' });
  if (button(x + w - 116, y + h - 42, 100, 28, '닫기', { color: '#7a2a3a' })) Profile.open = false;
}
