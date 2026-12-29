'use strict';
// ============================================================
//  스킬 칸(HUD: 스킬 2칸 + 필살기)과 스킬 창(O): 배운 스킬 목록에서 골라 칸에 놓기
// ============================================================
const SkillUI = { pick: null };   // 창에서 고른 스킬 id(다음에 누른 칸에 놓음)
const ULT_COLOR = '#ff9a3c';

function drawSkillIcon(s, x, y, size, cd) {
  const ult = s && s === jobOf(PLAYER).ultimate;
  panel(x, y, size, size, 'rgba(28,20,16,0.88)');
  if (!s) return;
  const n = jobOf(PLAYER).skills.indexOf(s), hue = (n * 37) % 360;
  ctx.fillStyle = ult ? '#7a3a18' : `hsl(${hue}, 45%, 38%)`; ctx.fillRect(x + 3, y + 3, size - 6, size - 6);
  if (ult) { ctx.strokeStyle = ULT_COLOR; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, size - 2, size - 2); }
  txt(ctx, T(s.name).slice(0, 1), x + size / 2, y + size / 2 - 6, { size: Math.round(size * 0.42), align: 'center', color: ult ? '#ffd8a0' : '#ffe496' });
  if (cd > 0) {
    ctx.fillStyle = 'rgba(0,0,0,0.62)'; ctx.fillRect(x + 3, y + 3, size - 6, Math.round((size - 6) * cd / s.cd));
    txt(ctx, String(Math.ceil(cd)), x + size / 2, y + size / 2 - 5, { size: 11, align: 'center', color: '#ffffff' });
  }
}
// HUD: 무기 칸 위. 스킬 칸 2개 + 필살기
function drawSkillBar(x, y) {
  const p = PLAYER, s = 26, slots = [...skillBar().map((id, i) => [SKILL_BY_ID[id], KEYS[SKILL_SLOT_KEYS[i]][0]]), [jobOf(PLAYER).ultimate, KEYS.ult[0]]];
  slots.forEach(([sk, code], i) => {
    const sx = x + i * (s + 4) + (i === slots.length - 1 ? 6 : 0);
    drawSkillIcon(sk, sx, y, s, sk ? skillCd(p, sk.id) : 0);
    txt(ctx, keyLabel(code), sx + 3, y + 1, { size: 8, color: '#ffffff' });
  });
  if (!G.raid) txt(ctx, 'O 스킬', x + slots.length * (s + 4) + 10, y + 8, { size: 9, color: '#8a90a0' });
}

function drawSkillWindow() {
  const x = 40, y = 30, w = UI_W - 80, h = VIEW_H - 60, rowH = 46;
  panel(x, y, w, h, 'rgba(32,23,18,0.96)');
  txt(ctx, T('스킬 · {0}', T(jobOf(PLAYER).name)), x + 14, y + 10, { size: 16, color: '#f0d890' });
  txt(ctx, SkillUI.pick ? '놓을 칸을 누르세요' : '스킬을 누른 뒤 아래 칸을 누르면 그 칸에 놓입니다', x + w - 14, y + 14, { size: 10, align: 'right', color: '#b8a894' });
  const card = (s, sx, sy, bw, pickable) => {
    const hover = inRect(sx, sy, bw, rowH - 4), sel = SkillUI.pick === s.id;
    panel(sx, sy, bw, rowH - 4, sel ? '#5a4232' : hover && pickable ? '#3a2b22' : '#241a16');
    drawSkillIcon(s, sx + 4, sy + 3, 36, skillCd(PLAYER, s.id));
    txt(ctx, s.name, sx + 46, sy + 4, { size: 12, color: pickable ? '#ffffff' : '#ffd8a0' });
    txt(ctx, T('대기 {0}초', s.cd), sx + bw - 8, sy + 5, { size: 10, align: 'right', color: '#95877a' });
    wrapText(ctx, s.desc, bw - 54, 9).slice(0, 2).forEach((l, k) => txt(ctx, l, sx + 46, sy + 19 + k * 10, { size: 9, color: '#b8a894' }));
    if (pickable && hover && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); SkillUI.pick = sel ? null : s.id; }
  };
  const colW = w / 2 - 7, bw = colW - 14;
  jobOf(PLAYER).skills.forEach((s, i) => card(s, x + 14 + (i % 2) * colW, y + 36 + Math.floor(i / 2) * rowH, bw, true));
  const uy = y + 36 + Math.ceil(jobOf(PLAYER).skills.length / 2) * rowH + 4;
  txt(ctx, T('필살기 ({0})', keyLabel(KEYS.ult[0])), x + 14, uy, { size: 11, color: ULT_COLOR });
  card(jobOf(PLAYER).ultimate, x + 14, uy + 16, w - 28, false);
  const bar = skillBar(), bs = 36, by = y + h - 50, bx = x + 14;
  txt(ctx, '스킬 칸', bx, by - 16, { size: 11, color: '#f0d890' });
  bar.forEach((id, i) => {
    const sx = bx + i * (bs + 10);
    drawSkillIcon(SKILL_BY_ID[id], sx, by, bs, 0);
    txt(ctx, keyLabel(KEYS[SKILL_SLOT_KEYS[i]][0]), sx + bs / 2, by + bs + 2, { size: 10, align: 'center', color: '#f0d890' });
    if (inRect(sx, by, bs, bs) && Input.mouse.clicked && SkillUI.pick) { Input.mouse.clicked = false; SFX.play('click'); setSkillBar(i, SkillUI.pick); SkillUI.pick = null; }
  });
  if (button(x + w - 130, y + h - 34, 116, 26, '닫기 (O / ESC)')) closeSkillWindow();
}
function openSkillWindow() { SkillUI.pick = null; STATE = 'skills'; }
function closeSkillWindow() { SkillUI.pick = null; STATE = 'play'; }
