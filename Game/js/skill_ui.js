'use strict';
// ============================================================
//  스킬 칸(HUD, F G H T Y B)과 스킬 창(O): 배운 스킬 목록에서 골라 칸에 놓기
// ============================================================
const SKILL_KEY_LABEL = ['F', 'G', 'H', 'T', 'Y', 'B'];
const SkillUI = { pick: null };   // 창에서 고른 스킬 id(다음에 누른 칸에 놓음)

function drawSkillIcon(s, x, y, size, cd) {
  panel(x, y, size, size, 'rgba(28,20,16,0.88)');
  if (!s) return;
  const n = PLAYER_CLASS.skills.indexOf(s), hue = (n * 37) % 360;
  ctx.fillStyle = `hsl(${hue}, 45%, 38%)`; ctx.fillRect(x + 3, y + 3, size - 6, size - 6);
  txt(ctx, s.name.slice(0, 1), x + size / 2, y + size / 2 - 6, { size: Math.round(size * 0.42), align: 'center', color: '#ffe496' });
  if (cd > 0) {
    ctx.fillStyle = 'rgba(0,0,0,0.62)'; ctx.fillRect(x + 3, y + 3, size - 6, Math.round((size - 6) * cd / s.cd));
    txt(ctx, String(Math.ceil(cd)), x + size / 2, y + size / 2 - 5, { size: 11, align: 'center', color: '#ffffff' });
  }
}
// HUD: 무기 칸 위 6칸
function drawSkillBar(x, y) {
  const p = PLAYER, bar = skillBar(), s = 26;
  bar.forEach((id, i) => {
    const sk = SKILL_BY_ID[id], sx = x + i * (s + 4);
    drawSkillIcon(sk, sx, y, s, sk ? skillCd(p, id) : 0);
    txt(ctx, SKILL_KEY_LABEL[i], sx + 3, y + 1, { size: 8, color: '#ffffff' });
  });
  txt(ctx, 'O 스킬', x + bar.length * (s + 4) + 2, y + 8, { size: 9, color: '#8a90a0' });
}

function drawSkillWindow() {
  const x = 40, y = 30, w = UI_W - 80, h = VIEW_H - 60;
  panel(x, y, w, h, 'rgba(32,23,18,0.96)');
  txt(ctx, T('스킬 · {0}', PLAYER_CLASS.name), x + 14, y + 10, { size: 16, color: '#f0d890' });
  txt(ctx, SkillUI.pick ? '놓을 칸을 누르세요' : '스킬을 누른 뒤 아래 칸을 누르면 그 칸에 놓입니다', x + w - 14, y + 14, { size: 10, align: 'right', color: '#b8a894' });
  PLAYER_CLASS.skills.forEach((s, i) => {
    const col = i % 2, row = Math.floor(i / 2), sx = x + 14 + col * (w / 2 - 7), sy = y + 40 + row * 50, bw = w / 2 - 21;
    const hover = inRect(sx, sy, bw, 44), sel = SkillUI.pick === s.id;
    panel(sx, sy, bw, 44, sel ? '#5a4232' : hover ? '#3a2b22' : '#241a16');
    drawSkillIcon(s, sx + 4, sy + 4, 36, skillCd(PLAYER, s.id));
    txt(ctx, s.name, sx + 46, sy + 5, { size: 12, color: '#ffffff' });
    txt(ctx, T('대기 {0}초', s.cd), sx + bw - 8, sy + 6, { size: 10, align: 'right', color: '#95877a' });
    txt(ctx, s.desc, sx + 46, sy + 24, { size: 10, color: '#b8a894' });
    if (hover && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); SkillUI.pick = sel ? null : s.id; }
  });
  const bar = skillBar(), bs = 36, bx = x + (w - SKILL_KEYS.length * (bs + 8)) / 2, by = y + h - 62;
  bar.forEach((id, i) => {
    const sx = bx + i * (bs + 8);
    drawSkillIcon(SKILL_BY_ID[id], sx, by, bs, 0);
    txt(ctx, SKILL_KEY_LABEL[i], sx + bs / 2, by + bs + 3, { size: 10, align: 'center', color: '#f0d890' });
    if (inRect(sx, by, bs, bs) && Input.mouse.clicked && SkillUI.pick) { Input.mouse.clicked = false; SFX.play('click'); setSkillBar(i, SkillUI.pick); SkillUI.pick = null; }
  });
  if (button(x + w - 130, y + h - 34, 116, 26, '닫기 (O / ESC)')) closeSkillWindow();
}
function openSkillWindow() { SkillUI.pick = null; STATE = 'skills'; }
function closeSkillWindow() { SkillUI.pick = null; STATE = 'play'; }
