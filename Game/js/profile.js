'use strict';
// ============================================================
//  계정 정보: 타이틀 오른쪽 위 프로필 칸 → 프로필 창(사진 고르기·기록·로그아웃·구글 연동). 로그인했을 때만 열림
//  사진은 계정에 저장(서버 user.avatar = AVATARS 번호)
// ============================================================
const AVATARS = ['hero', 'player', 'knight', 'archer', 'wizard', 'villager', 'king', 'goblin', 'cultist', 'demon'];   // 서버 UserManager::AVATAR_COUNT와 같은 수
const HERO_FACE = [98, 12, 46, 46];   // hero.png 안의 얼굴 자리(x, y, w, h)
const NICK_CHANGE_ENABLED = false;   // 닉네임 변경 버튼(사용자 결정 2026-12-29: 당분간 숨김)
const Profile = { open: false };
const myAvatar = () => AVATARS[Net.user && Net.user.avatar] || AVATARS[0];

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
const onlineNow = () => Net.state === 'online' && !Net.nickRequired;
// 로그인 안 됨: 사람 모양 실루엣
function drawSilhouette(x, y, size) {
  ctx.fillStyle = '#2a201b'; ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#5a4c42';
  ctx.beginPath(); ctx.arc(x + size / 2, y + size * 0.38, size * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + size / 2, y + size, size * 0.36, size * 0.34, 0, Math.PI, 0); ctx.fill();
  ctx.strokeStyle = '#8a6a4c'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
}

// 타이틀 오른쪽 위 칸: 로그인했으면 사진·이름(누르면 프로필 창), 아니면 실루엣만(안 열림)
function drawProfileBadge() {
  const s = 40, x = VIEW_W - s - 8, y = 8;
  if (!onlineNow()) { drawSilhouette(x, y, s); return; }
  const w = 156, bx = VIEW_W - w - 8, hover = inRect(bx, y, w, 40);
  panel(bx, y, w, 40, hover ? 'rgba(60,44,34,0.95)' : 'rgba(28,20,16,0.88)');
  drawAvatar(myAvatar(), bx + 6, y + 6, 28);
  txt(ctx, Net.user.name, bx + 40, y + 7, { size: 11, color: '#ffffff' });
  txt(ctx, '온라인', bx + 40, y + 22, { size: 9, color: '#7cf09a' });
  if (hover && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); Net.notice = ''; Profile.open = true; }
}

function updateProfile() {
  if (!onlineNow() || kp('Escape', 'Backspace', 'Enter')) Profile.open = false;
}
function drawProfile() {
  overlay(0.55);
  const w = 440, h = 330, x = (VIEW_W - w) / 2, y = (VIEW_H - h) / 2;
  panel(x, y, w, h, '#211815');
  txt(ctx, '프로필', x + 16, y + 12, { size: 18, color: '#f0d890' });
  drawAvatar(myAvatar(), x + 16, y + 44, 96);
  const rows = [
    ['닉네임', Net.user.name],
    ['상태', T('온라인')],
    ['계정', Net.user.google ? 'Google' : T('게스트')],
    ['계정 번호', String(Net.user.id)],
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
    const ax = x + 16 + i * 41, ay = y + 214, sel = myAvatar() === k;
    drawAvatar(k, ax, ay, 36);
    if (sel) { ctx.strokeStyle = '#38d0c0'; ctx.lineWidth = 2; ctx.strokeRect(ax - 1, ay - 1, 38, 38); }
    if (inRect(ax, ay, 36, 36) && Input.mouse.clicked && !sel) { Input.mouse.clicked = false; SFX.play('click'); Net.setAvatar(i); }
  });
  const notice = Net.notice && Net.notice !== 'net.online' ? T(Net.notice) : '';
  if (notice) txt(ctx, notice, x + w - 16, y + 14, { size: 10, align: 'right', color: '#ffb86c' });
  // 아래 줄: 구글 연동(게스트만) · 로그아웃 · 닫기. 닉네임 변경은 숨김(NICK_CHANGE_ENABLED)
  if (NICK_CHANGE_ENABLED && !Net.room && button(x + 16, y + h - 76, 140, 28, '닉네임 변경')) { Profile.open = false; Net.nickRequired = true; Net.nickChange = true; openOnline(); }
  if (!Net.user.google) {
    txt(ctx, '구글 계정 연동 (이후 구글로만 로그인)', x + 16, y + h - 58, { size: 10, color: '#b8a894' });
    if (googleReady()) placeGoogleButton(x + 16, y + h - 42, 180, 28, 'continue_with');
    else if (googleButton(x + 16, y + h - 42, 180, 28, true)) Net.notice = 'net.googleUnavailable';
  }
  if (button(x + w - 222, y + h - 42, 100, 28, '로그아웃', { color: '#7a2a3a' })) { Profile.open = false; Title.offline = false; Net.logout(); }
  if (button(x + w - 116, y + h - 42, 100, 28, '닫기')) Profile.open = false;
}
