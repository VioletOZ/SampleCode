'use strict';
// ============================================================
//  언어 설정(한국어 / English). 게임 코드는 한국어 문장을 그대로 쓰고, 화면에 그릴 때(txt/wrapText/textWidth) 번역
//  키 = 한국어 문장, {0}{1}.. = 숫자·이름 자리(그 자리의 값도 다시 번역). 사전에 없는 문장은 한국어 그대로
// ============================================================
const LANG_KEY = 'pixelraiders_lang';
function savedLang() { try { return localStorage.getItem(LANG_KEY); } catch (e) { return null; } }   // 저장소가 막혀도 게임은 뜨게
const I18N = {
  lang: savedLang() || ((navigator.language || '').startsWith('ko') ? 'ko' : 'en'),
  cache: new Map(),
};
const HANGUL = /[가-힣]/;
const I18N_CACHE_MAX = 3000;    // 숫자가 바뀌는 문장(체력 등)이 계속 쌓이지 않게

// 키 문장(코드에서 직접 쓰는 안내) — 한국어도 사전에서
const MSG = {
  'net.unavailable':   ['온라인 모듈을 불러오지 못했습니다', 'Online module failed to load'],
  'net.connecting':    ['서버에 연결하는 중...', 'Connecting to server...'],
  'net.connectFailed': ['서버에 연결하지 못했습니다', 'Could not connect to server'],
  'net.disconnected':  ['서버와 연결이 끊어졌습니다', 'Disconnected from server'],
  'net.loggedOut':     ['로그아웃했습니다', 'Logged out'],
  'net.queued':        ['로그인 대기 중입니다', 'Waiting in login queue'],
  'net.online':        ['접속했습니다', 'Connected'],
  'net.googleUnavailable': ['Google 로그인을 불러오지 못했습니다(네트워크 확인)', 'Could not load Google sign-in (check your network)'],
  'net.nickRule':      ['한글 2~10자, 영문·숫자 2~20자로 정하세요(특수문자·공백은 안 됨)', 'Use 2-20 English letters or digits, or 2-10 Korean letters (no symbols or spaces)'],
  'net.nickSaved':     ['닉네임을 저장했습니다', 'Nickname saved'],
  'net.linked':        ['구글 계정을 연동했습니다', 'Google account linked'],
  'status.ERR_UNKNOWN':              ['서버 오류가 발생했습니다', 'Server error'],
  'status.ERR_INVALID_STATE':        ['지금은 할 수 없는 요청입니다', 'Request not allowed right now'],
  'status.ERR_INVALID_ARGUMENT':     ['잘못된 요청입니다', 'Invalid request'],
  'status.ERR_UNKNOWN_PACKET':       ['알 수 없는 요청입니다', 'Unknown request'],
  'status.ERR_MALFORMED_PACKET':     ['손상된 요청입니다', 'Malformed request'],
  'status.ERR_RATE_LIMITED':         ['요청이 너무 많습니다. 잠시 후 다시 시도하세요', 'Too many requests. Try again shortly'],
  'status.ERR_SERVER_SHUTTING_DOWN': ['서버 점검 중입니다', 'Server is shutting down'],
  'status.ERR_ALREADY_LOGGED_IN':    ['이미 다른 곳에서 접속 중인 계정입니다', 'This account is already signed in elsewhere'],
  'status.ERR_SERVER_BUSY':          ['서버가 혼잡합니다. 잠시 후 다시 시도하세요', 'Server is busy. Try again shortly'],
  'status.ERR_NOT_HOST':             ['방장만 시작할 수 있습니다', 'Only the host can start'],
  'status.ERR_NOT_READY':            ['준비하지 않은 참가자가 있습니다', 'Some players are not ready'],
  'status.ERR_NICKNAME_TAKEN':       ['이미 사용 중인 닉네임입니다', 'That nickname is already taken'],
  'status.ERR_GOOGLE_IN_USE':        ['이미 다른 게임 계정에 연동된 구글 계정입니다', 'That Google account is already linked to another game account'],
  'status.ERR_AUTH_FAILED':          ['Google 로그인을 확인하지 못했습니다. 다시 시도하세요', 'Could not verify Google sign-in. Please try again'],
  'status.ERR_ALREADY_IN_ROOM':      ['이미 방에 들어가 있습니다', 'You are already in a room'],
  'status.ERR_ROOM_NOT_FOUND':       ['없어진 방입니다', 'That room no longer exists'],
  'status.ERR_NOT_IN_ROOM':          ['방에 들어가 있지 않습니다', 'You are not in a room'],
  'status.ERR_ROOM_FULL':            ['방이 가득 찼습니다', 'The room is full'],
  'status.ERR_GAME_IN_PROGRESS':     ['게임이 진행 중인 방입니다', 'A game is in progress in that room'],
};

const EN = {
  // ---- 타이틀 / 메뉴 ----
  '픽셀 레이더즈 : 마왕성 돌격 작전': 'Pixel Raiders : Assault on the Demon Castle',
  '게임 시작': 'Start Game', '온라인': 'Online', '도감': 'Codex', '조작 방법': 'Controls', '사운드: {0}': 'Sound: {0}', '자동 공격: {0}': 'Auto attack: {0}', '연타': 'HITS', '무방비!': 'BREAK!', '켬': 'On', '끔': 'Off',
  '↑↓ 선택   Z / ENTER 결정': '↑↓ Select   Z / ENTER Confirm', '탑뷰 픽셀 슈팅 · STAGE 1~3 · HTML5': 'Top-down pixel shooter · STAGE 1~3 · HTML5',
  '돌아가기': 'Back', '돌아가기 (ESC)': 'Back (ESC)', '닫기': 'Close', '닫기 (I / ESC)': 'Close (I / ESC)', '시작': 'Start', '계속하기': 'Continue',
  '타이틀로': 'To Title', '타이틀로 (ENTER)': 'To Title (ENTER)', '다시 도전 (ENTER)': 'Retry (ENTER)', '다시 시작 (ENTER)': 'Restart (ENTER)',
  '일시정지': 'Paused', '일시정지 메뉴': 'Pause menu', '모드 선택': 'Select Mode', '← → 선택   Z / ENTER 시작   ESC 뒤로': '← → Select   Z / ENTER Start   ESC Back',
  '← → 탭 전환': '← → Switch tab', '클릭하여 선택': 'Click to select', '✔ 선택됨': '✔ Selected', 'Z / ENTER 를 눌러 시작': 'Press Z / ENTER to start',
  '스테이지 시작 시점의 장비와 골드로 다시 시작합니다': 'Restart with the gear and gold you had at stage start',
  // ---- 온라인 / 순위 ----
  '참가자 정보를 불러오는 중...': 'Loading players...', '빈 자리': 'Empty', '나': 'You', '나 · {0}': 'You · {0}',
  '시작하기': 'Start', '준비하기': 'Ready', '준비 취소': 'Cancel Ready', '방장': 'Host', '준비 완료': 'Ready', '대기': 'Waiting', '게임 중': 'In game',
  '어떤 모드로 만들까요?': 'Which mode?', '밤을 버티고 구출 지점까지 살아남기': 'Survive the nights and reach the rescue point',
  '크리스탈을 지키며 웨이브 막아내기': 'Defend the crystal against waves', '취소 (ESC)': 'Cancel (ESC)', '코인 줍기': 'Coin Game',
  '진행 중인 게임이 끝나면 다시 시작할 수 있습니다': 'You can start again after the current game ends', '방장이 시작하면 게임이 시작됩니다': 'The game begins when the host starts it',
  '시작할 수 있습니다': 'Ready to start', '모두 준비하면 시작할 수 있습니다': 'Everyone must be ready to start',
  '캐릭터 능력치': 'Character Stats',
  '스킬 · {0}': 'Skills · {0}', '놓을 칸을 누르세요': 'Click a slot to place it',
  '스킬을 누른 뒤 아래 칸을 누르면 그 칸에 놓입니다': 'Pick a skill, then click a slot below', '대기 {0}초': 'Cooldown {0}s', '닫기 (O / ESC)': 'Close (O / ESC)',
  'O 스킬': 'O Skills', 
  '천궁 난사': 'Arrow Storm', '활을 크게 당겨 전방 부채꼴로 화살을 끝없이 퍼붓는다': 'Draw the bow wide and pour endless arrows in a forward fan', '연사': 'Rapid Fire', '짧은 틈에 화살 다섯 발을 잇달아 쏜다': 'Fire five arrows in quick succession', '확산 사격': 'Spread Shot', '화살 일곱 발을 부채꼴로 흩뿌린다': 'Scatter seven arrows in a fan', '관통 화살': 'Piercing Arrow', '줄지은 적을 모두 꿰뚫는 강한 화살을 쏜다': 'A powerful arrow that pierces a whole line of enemies', '후퇴 사격': 'Backstep Shot', '뒤로 뛰어 물러나며 화살 세 발을 쏜다': 'Leap back while firing three arrows', '폭발 화살': 'Blast Arrow', '맞으면 터지는 화살로 주변을 함께 친다': 'An arrow that explodes on impact', '앞쪽 넓은 곳에 화살을 비처럼 쏟는다': 'Rain arrows over a wide area ahead', '충격 화살': 'Concussive Arrow', '적을 크게 밀쳐 띄우는 묵직한 화살': 'A heavy arrow that knocks enemies into the air', '메테오 스톰': 'Meteor Storm', '지팡이를 치켜들어 지금 보이는 곳 전체에 메테오를 떨어뜨린다': 'Raise your staff and rain meteors across the whole screen', '화염구': 'Fireball', '부딪히면 크게 터지는 불덩이를 던진다': 'Hurl a fireball that explodes on impact', '얼음 창': 'Ice Lance', '적을 꿰뚫고 얼리는 얼음 창을 날린다': 'Launch an ice lance that pierces and freezes', '낙뢰': 'Thunderstrike', '주변 적 다섯에게 번개를 내리꽂는다': 'Call lightning down on five nearby enemies', '연쇄 번개': 'Chain Lightning', '가까운 적에게 번개를 쏘아 주변 적으로 세 번 튀게 한다': 'Strike the nearest enemy with lightning that jumps to three more nearby', '서리 폭발': 'Frost Nova', '주변에 냉기를 터뜨려 적을 얼린다': 'Burst frost around you, freezing enemies', '마력탄 연발': 'Arcane Barrage', '마력탄을 세 번 흩뿌린다': 'Scatter arcane bolts three times', '중력장': 'Gravity Well', '앞쪽에 적을 빨아들인 뒤 터뜨린다': 'Pull enemies to a point ahead, then detonate', '직업 무기를 들어야 스킬을 쓸 수 있습니다': 'Equip a class weapon to use skills', '스킬 7개 + 필살기 천검 강림': '7 skills + ultimate Skyfall Blades', '스킬 7개 + 필살기 천궁 난사': '7 skills + ultimate Arrow Storm', '스킬 7개 + 필살기 메테오 스톰': '7 skills + ultimate Meteor Storm',
  '내 직업': 'My class', '직업 선택': 'Choose Class', '{0}은(는) 쓸 수 없는 무기입니다': 'A {0} cannot use this weapon', '{0} 무기': '{0} weapon',
  '근접 무기(검·대검·단검·창·도끼)': 'Melee (sword, greatsword, dagger, spear, axe)', '스킬 7개 + 필살기': '7 skills + ultimate',
  '활 계열(석궁·연발 석궁·장궁·투척 단검)': 'Bows (crossbow, repeater, longbow, throwing knives)', '멀리서 빠르게 쏘기': 'Fast shots from range',
  '지팡이 계열(마법봉·화염·오브·번개·얼음)': 'Staves (wand, flame, orb, lightning, frost)', '범위 마법': 'Area magic', '키 설정': 'Key Settings', '스킬 1': 'Skill 1', '스킬 2': 'Skill 2', '필살기': 'Ultimate', '용병 지시': 'Ally order',
  '이 키는 쓸 수 없습니다': 'This key cannot be used', '이미 {0}에 쓰는 키입니다': 'Already used for {0}', '{0}: {1} 키로 바꿨습니다': '{0}: changed to {1}',
  '기본 키로 되돌렸습니다': 'Keys reset to default', '줄을 누른 뒤 쓸 키(영문자)를 누르세요': 'Click a row, then press a letter key', '키를 누르세요 (ESC 취소)': 'Press a key (ESC cancels)',
  '기본값으로 되돌리기': 'Reset to default', '필살기 ({0})': 'Ultimate ({0})', '스킬 칸': 'Skill slots', '천검 강림': 'Skyfall Blades',
  '검을 높이 치켜들어 하늘에서 거대한 검들을 떨어뜨린다': 'Raise your sword high and call giant blades down from the sky',
  '이동': 'Move', '공격 (길게 누르면 강공격)': 'Attack (hold: strong attack)', '대쉬 (짧은 무적)': 'Dash (brief invulnerability)', '무기 교체': 'Swap weapon',
  '스킬 1 · 2 (근접 무기)': 'Skill 1 · 2 (melee weapon)', '필살기 (쓰는 동안 무적)': 'Ultimate (invulnerable while casting)', '상점 열기': 'Open shop', '스킬 창': 'Skill window',
  '유닛 (생존·협동)': 'Units (survival/co-op)', '사운드 켜기/끄기': 'Sound on/off', '가방 칸 장착·사용': 'Use/equip bag slot',
  '근접 무기를 들어야 스킬을 쓸 수 있습니다': 'Equip a melee weapon to use skills',
  '하늘 가르기': 'Sky Splitter', '질풍참': 'Gale Cut', '선풍': 'Whirlwind', '초승 검기': 'Crescent Wave', '대지 균열': 'Earth Rend',
  '천침 찌르기': 'Thousand Needles', '흘려 베기': 'Parry Cut', '그림자 삼연': 'Shadow Triple', '소용돌이 검': 'Vortex Blade', '천공 낙인': 'Heaven Brand',
  '앞을 크게 올려 베어 적을 띄운다': 'A big rising slash that launches foes',
  '앞으로 순식간에 달려 나가며 지나간 길을 벤다': 'Dash forward in an instant, cutting everything on the way',
  '제자리에서 네 번 회전하며 주변을 벤다': 'Spin four times, cutting all around',
  '초승달 모양의 검기를 날려 줄지은 적을 꿰뚫는다': 'Fire a crescent sword wave that pierces a line of foes',
  '뛰어올라 내려찍어 충격파로 주변을 띄운다': 'Leap and smash down; the shockwave launches foes',
  '눈에 보이지 않을 만큼 빠르게 일곱 번 찌른다': 'Stab seven times faster than the eye can see',
  '자세를 잡고 기다리다 공격을 받으면 흘리고 크게 되벤다': 'Take a stance; when hit, deflect and strike back hard',
  '가까운 적에게 세 번 잇달아 파고들며 벤다': 'Dart into the nearest foe three times in a row',
  '칼바람으로 주변 적을 끌어모은 뒤 한꺼번에 벤다': 'Pull nearby foes in with a blade wind, then cut them all',
  '하늘을 가르는 연속 베기 끝에 거대한 일격을 내려꽂는다': 'A storm of slashes ending in one huge strike', '대쉬 대기': 'Dash cooldown',
  '로그인': 'Sign in', '뒤로가기': 'Back', '오프라인으로 하기': 'Play Offline', '오프라인은 싱글 플레이만 (기록·순위는 올라가지 않음)': 'Offline is single player only (no records or ranking)',
  '구글 계정 연동 (이후 구글로만 로그인)': 'Link Google account (then sign in with Google only)', '게스트로 시작': 'Play as Guest', 'Google로 로그인': 'Sign in with Google', '로그아웃': 'Log out', '순위표': 'Ranking', '새로고침': 'Refresh',
  '오프라인': 'Offline', '서버에 연결하는 중...': 'Connecting to server...', '로그인 대기 {0}번째': 'Login queue #{0}', '접속 중: {0}': 'Signed in: {0}',
  '게스트 계정은 이 브라우저에만 저장됩니다. 브라우저 데이터를 지우면 다시 찾을 수 없습니다.': 'Guest accounts are stored only in this browser. Clearing browser data loses them for good.',
  '불러오는 중...': 'Loading...', '아직 기록이 없습니다': 'No records yet',
  '내 기록: {0} · {1}위': 'My best: {0} · rank {1}',
  '온라인 로비 · 채널 {0}': 'Online Lobby · Channel {0}', '방 만들기': 'Create Room', '방 나가기': 'Leave Room',
  '열린 방이 없습니다. 방을 만들어 보세요': 'No open rooms. Create one!', '참가 ▶': 'Join ▶', '대기방 · {0}': 'Waiting Room · {0}',
  '참가자 {0}/{1}': 'Players {0}/{1}', '맵을 받는 중...': 'Receiving the map...', '메뉴 (게임은 계속됩니다)': 'Menu (game keeps running)', '대기방으로': 'Back to room', '게임 나가기': 'Leave game', '정말로 나가시겠습니까?': 'Do you really want to leave?', '나가기': 'Leave', '취소': 'Cancel', 'ESC 메뉴': 'ESC Menu', '모두 쓰러졌습니다': 'Everyone is down', '쓰러졌습니다': 'You are down', '다른 참가자가 옆에 있으면 일어납니다 (1명 {0}초, 2명 {1}초)': 'Teammates next to you get you up (one {0}s, two {1}s)', '일으키는 중... {0}%': 'Being revived... {0}%',
   '{0} (나)': '{0} (me)',
  '방 채팅': 'Room chat', '채널 채팅': 'Channel chat', '채팅 입력 후 Enter': 'Type a message and press Enter',
  '닉네임 정하기': 'Choose a Nickname', '저장': 'Save', '저장하는 중...': 'Saving...',
  '닉네임 입력 후 Enter': 'Type a nickname and press Enter', '다른 유저에게 보이는 이름입니다. 한 번 정하면 다음 접속에도 그대로 씁니다.': 'This is the name other players see. It stays the same next time you sign in.',

  '{0} 님이 들어왔습니다': '{0} joined', '{0} 님이 나갔습니다': '{0} left', '접속 중: {0} · {1}': 'Signed in: {0} · {1}', '내 기록 없음': 'No record of mine', '{0}일': '{0} days', '웨이브 {0}': 'Wave {0}',
  // ---- 조작 방법 ----
  '이동 (8방향, 바라보는 방향으로 공격)': 'Move (8 directions, attack where you face)',
  'Z / Space': 'Z / Space', '공격 (이어 누르면 연속 베기, 길게 눌렀다 떼면 강공격)': 'Attack (tap for a combo, hold and release for a strong hit)', 'X / Shift': 'X / Shift', '대쉬 (짧은 무적, 공격 도중에도 가능 · 직후 공격 = 대쉬 베기)': 'Dash (brief invincibility, cancels attacks · attack after it = dash slash)',
  'Q / L': 'Q / L', 'F': 'F', 'C': 'C', 'E': 'E', '장비 스킬 (무기마다 다름)': 'Gear skill (depends on weapon)', '용병: 자리 지키기 / 따라오기': 'Mercenaries: hold / follow', '상인 노점 열기 (생존 모드)': 'Open merchant stall (Survival)', '무기 교체 (가방 속 다음 무기)': 'Swap weapon (next weapon in bag)', 'V / R': 'V / R', '체력 물약 사용': 'Use health potion',
  '1 ~ 0': '1 ~ 0', '가방 칸 아이템 장착 / 사용': 'Equip / use bag slot item', 'I / Tab': 'I / Tab', '인벤토리 (장비 · 가방 10칸)': 'Inventory (gear · 10 bag slots)',
  'ESC / P': 'ESC / P', 'M': 'M', '사운드 켜기/끄기': 'Sound on/off',
  '· 미션(주 목표)을 모두 완료하면 시작 지점의 출구 포탈이 열립니다.': '· Complete all main missions to open the exit portal at the start point.',
  '· 보너스 미션 / 보물상자 / 적 처치로 골드와 장비를 얻을 수 있습니다.': '· Bonus missions, chests and kills give gold and gear.',
  '· 스테이지 클리어 후 상점에서 장비를 구매·판매하세요.': '· After each stage, buy and sell gear in the shop.',
  '· 빨간 통은 폭발합니다! 근접 무기는 적 탄환을 튕겨냅니다.': '· Red barrels explode! Melee weapons reflect enemy bullets.',
  // ---- 모드 ----
  '스테이지 모드': 'Stage Mode', '생존 모드': 'Survival Mode', '협동 모드': 'Co-op Mode', '협동 모드 · 수호전': 'Co-op Mode · Defense',
  '3개의 스테이지를 공략하는 미션 모드': 'Mission mode across 3 stages', '5배 넓은 맵에서 낮과 밤을 버텨라': 'Survive day and night on a 5x larger map',
  '동료와 함께 수호석을 지키는 방어전': 'Defend the guardian stone with allies', '미션 완료 → 출구 탈출': 'Complete missions → escape via exit',
  '스테이지 사이 상점에서 장비 구매·판매': 'Buy and sell gear between stages', '낮과 밤을 버텨라': 'Survive day and night', '동료 모집 · 봉인된 방 탐험': 'Recruit allies · explore sealed rooms',
  '수호석을 지켜라': 'Protect the guardian stone', '웨이브를 버티고 골드 획득': 'Survive waves and earn gold', '증강 선택 · 리롤로 강해지기': 'Pick augments · reroll to grow stronger',
  '최고 기록: {0}일 생존': 'Best: survived {0} days', '최고 기록: 웨이브 {0}': 'Best: wave {0}',
  '· {0}일째 밤의 최종 보스를 잡거나, 밤을 버틴 뒤 구출 지점에 가면 생존!': '· Beat the final boss on night {0}, or survive the night and reach the rescue point!',
  '· 낮({0}초)은 안전합니다. (3일차부터는 낮에도 가끔 적 출현)': '· Days ({0}s) are safe. (From day 3, some enemies appear by day)',
  '· 밤({0}초)에는 근접 몬스터가 몰려옵니다. 3일차~ 중간 보스, 4일마다 보스!': '· At night ({0}s) melee monsters swarm. Mid-bosses from day 3, a boss every 4 days!',
  '· 동료에게 다가가면 합류합니다. (최대 {0}명) 근접은 곁을 호위, 원거리는 엄호.': '· Walk up to allies to recruit them (max {0}). Melee guards you, ranged covers you.',
  '· 나무 < 석재 < 철문 < 결계 : 단단할수록 높은 등급(최대 유물)의 동료·아이템!': '· Wood < Stone < Iron < Ward: tougher means higher-grade allies and items (up to Relic)!',
  '· 내가 공격하는 장애물·상자는 동료들도 함께 공격합니다.': '· Allies also attack the obstacles and crates you attack.',
  '· 공격을 이어 누르면 연속 베기, 길게 눌렀다 떼면 강공격입니다.': '· Tap attack for a combo; hold and release for a strong hit.',
  '· 동료들과 함께 중앙의 수호석을 지키세요.': '· Defend the central guardian stone with your allies.',
  '· 적이 떨어뜨린 골드로 웨이브 사이에 증강을 구매합니다.': '· Spend dropped gold on augments between waves.',
  '· 마음에 드는 증강이 없으면 골드를 내고 리롤할 수 있습니다.': '· Pay gold to reroll if no augment fits.',
  // ---- 스테이지 / 미션 ----
  'STAGE {0} 미션': 'STAGE {0} Missions', 'STAGE {0} 출발 ▶': 'Depart for STAGE {0} ▶', '다음: STAGE {0} - {1}': 'Next: STAGE {0} - {1}',
  '작전 목표': 'Objectives', '목표': 'Objective', '◆ 주 목표  {0} ({1})': '◆ Main  {0} ({1})', '★ 보너스  {0} ({1})': '★ Bonus  {0} ({1})',
  '◆ 주 목표': '◆ Main', '★ 보너스': '★ Bonus', '[보너스] {0}': '[Bonus] {0}', '{0} +장비': '{0} +gear',
  '미션 완료! {0}': 'Mission complete! {0}', '보너스 완료! {0}': 'Bonus complete! {0}',
  '{0}  ·  {1} 획득': '{0}  ·  Got {1}', '{0}  ·  {1} (바닥에 떨어짐)': '{0}  ·  {1} (dropped on the floor)', '{0} 획득': 'Got {0}',
  '초록 숲 전초기지': 'Green Forest Outpost', '잊혀진 지하 감옥': 'Forgotten Dungeon', '심연의 마왕성': 'Abyssal Demon Castle',
  '고블린 무리 처치': 'Defeat the goblin horde', '갇힌 주민 구출': 'Rescue trapped villagers', '보급품 상자 회수': 'Recover supply crates', '붉은수염 족장 처치': 'Defeat Chief Redbeard',
  '어둠의 토템 파괴': 'Destroy the dark totems', '포로 구출': 'Rescue the prisoners', '타락한 기사단장 처치': 'Defeat the Fallen Commander',
  '봉인석 수집': 'Collect seal stones', '마왕군 40마리 처치': "Defeat 40 of the Demon Lord's army", '심연의 마왕 처치': 'Defeat the Abyssal Demon Lord',
  '출구': 'Exit', '출구 봉인': 'Exit sealed', '출구 열림': 'Exit open', '출구 포탈이 열렸습니다!': 'The exit portal is open!',
  '시작 지점의 포탈로 이동하세요': 'Head to the portal at the start point', '보스가 나타납니다!': 'A boss appears!', '보스를 처치하세요': 'Defeat the boss',
  '⚠ {0} 등장!': '⚠ {0} appears!', '{0} 격파!': '{0} defeated!', '{0} 파괴!': '{0} destroyed!', '{0} 합류!': '{0} joined!',
  '상점으로 ▶ (ENTER)': 'To the shop ▶ (ENTER)', '엔딩 보기 ▶': 'View ending ▶', '실패': 'Failed', '전투 중 쓰러졌습니다': 'You fell in battle',
  '심연의 마왕을 쓰러뜨리고 왕국에 평화가 찾아왔습니다!': 'The Abyssal Demon Lord has fallen and peace returns to the kingdom!',
  '처치 {0}': 'Kills {0}', '처치 수: {0}': 'Kills: {0}', '처치 {0}   동료 {1}명': 'Kills {0}   Allies {1}', '총 처치 수': 'Total kills', '총 획득 골드': 'Total gold earned',
  '처치한 적': 'Enemies defeated', '획득 골드': 'Gold earned', '함께한 동료 {0}명': '{0} allies with you',
  // ---- 생존 ----
  '{0}일차': 'Day {0}', '{0}일차 밤': 'Day {0} night', '{0}일차 밤 · 최종 보스': 'Day {0} night · Final boss', '{0}일차 아침': 'Day {0} morning',
  '{0}일차 {1}에 쓰러졌습니다': 'Fell on day {0} ({1})', '밤': 'night', '낮': 'day', '낮 - 안전': 'Day - safe', '밤 - 적 습격 중!': 'Night - under attack!',
  '낮에는 안전합니다. 탐험하고 동료를 모으세요': 'Days are safe. Explore and gather allies', '적이 몰려옵니다! 살아남으세요': 'Enemies are coming! Survive',
  '보스를 쓰러뜨리거나 밤을 버티면 구조됩니다!': 'Defeat the boss or survive the night to be rescued!', '목표: {0}일째 밤 생존': 'Goal: survive night {0}',
  '목표: 최종 보스 처치 / 밤 생존': 'Goal: defeat the final boss / survive the night', '목표: 구출 지점으로 이동!': 'Goal: go to the rescue point!',
  '구조 신호 포착!': 'Rescue signal detected!', '구조대가 도착합니다': 'The rescue team is arriving', '지도에 표시된 구출 지점으로 이동하세요': 'Go to the rescue point marked on the map',
  '구출 지점': 'Rescue point', '구출 {0}m': 'Rescue {0}m', '구출 완료!': 'Rescued!', '최종 보스 격파!': 'Final boss defeated!',
  '구출 지점에 도착해 {0}일차에 구조되었습니다!': 'You reached the rescue point and were rescued on day {0}!',
  '최종 보스를 쓰러뜨리고 {0}일차에 살아남았습니다!': 'You defeated the final boss and survived on day {0}!',
  '생존 {0}일 · 최고 기록 {1}일': 'Survived {0} days · Best {1} days', '{0} 쓰러짐...': '{0} is down...',
  '동료 {0}   처치 {1}': 'Allies {0}   Kills {1}', '동료 {0}/{1}   처치 {2}': 'Allies {0}/{1}   Kills {2}', '동료가 가득 찼습니다 (최대 {0}명)': 'Party is full (max {0})',
  '{0} 동료 1명 합류': '1 {0} ally joined', '{0} 등급 · {1}': '{0} grade · {1}', '밤마다 몰려오는 몬스터 무리': 'Monster hordes every night', '합류한 동료가 없습니다.': 'No allies have joined.',
  // ---- 협동 ----
  '웨이브 {0}/{1}': 'Wave {0}/{1}', '웨이브 {0} 시작!': 'Wave {0} start!', '웨이브 {0} 시작 ▶': 'Start wave {0} ▶', '웨이브 {0} 클리어!': 'Wave {0} cleared!',
  '웨이브 {0} 도달 · 최고 기록 웨이브 {1}': 'Reached wave {0} · Best wave {1}', '방어 시간': 'Defense time',
  '보스를 처치하면 웨이브 종료!': 'Defeat the boss to end the wave!', '수호석을 지켜내세요': 'Protect the guardian stone', '수호석이 파괴되었습니다': 'The guardian stone was destroyed',
  '수호석이 파괴되었습니다!': 'The guardian stone was destroyed!', '동료들과 함께 {0} 웨이브 동안 수호석을 지켜냈습니다!': 'You and your allies held the guardian stone for {0} waves!',
  '수호석 {0}/{1}   무기 {2} ({3})': 'Stone {0}/{1}   Weapon {2} ({3})', '수호석': 'Guardian stone',
  '증강을 1개 선택하세요 (무료)': 'Pick 1 augment (free)', '리롤 {0}G': 'Reroll {0}G', '증강을 하나 고르세요!': 'Pick an augment first!', '남은 시간 {0}초': 'Time left {0}s',
  '선택한 증강은 웨이브 시작 때 적용됩니다': 'The chosen augment applies when the wave starts', 'ENTER: 다음 웨이브 · 시간이 다 되면 고른 증강(없으면 무작위)으로 시작': 'ENTER: Next wave · When time runs out, the chosen (or a random) augment applies', '유닛 강화 (U)': 'Upgrade units (U)', '유닛 관리': 'Unit management',
  '유닛 버리기': 'Dismiss unit', '능력치 강화': 'Stat upgrades', '골드로 동료의 능력치를 강화합니다': 'Upgrade ally stats with gold', 'U / ESC: 닫기': 'U / ESC: Close',
  '동료 훈련': 'Ally training', '용병 고용': 'Hire mercenary', '수호석 수리': 'Repair stone', '수호석 강화': 'Reinforce stone',
  '예리한 칼날': 'Keen Blade', '신속한 손놀림': 'Quick Hands', '강인한 육체': 'Tough Body', '매의 눈': "Hawk's Eye", '다중 사격': 'Multishot',
  '흡혈': 'Lifesteal', '재생': 'Regeneration', '바람의 발걸음': 'Wind Step', '순간 이동술': 'Blink', '철벽': 'Iron Wall', '황금 자석': 'Golden Magnet',
  '공격력 +{0}%': 'Attack +{0}%', '공격 속도 +{0}%': 'Attack speed +{0}%', '최대 체력 +{0} (즉시 회복)': 'Max HP +{0} (heals now)', '원거리 투사체 +{0}개': 'Ranged projectiles +{0}',
  '적 처치 시 체력 +{0}': '+{0} HP per kill', '초당 체력 +{0} 회복': 'Regenerate {0} HP/s', '이동 속도 +{0}': 'Move speed +{0}', '대쉬 쿨타임 -{0}%': 'Dash cooldown -{0}%',
  '방어력 +{0}': 'Defense +{0}', '공격 사거리 +{0}': 'Attack range +{0}', '재화 획득 범위 +{0}': 'Pickup range +{0}', '모든 동료 공격력·체력 +{0}%': 'All allies attack·HP +{0}%',
  '수호석 내구도 {0}% 회복': 'Restore {0}% stone durability', '수호석 최대 내구도 +{0}': 'Stone max durability +{0}',
  '공격력 +{0}%   공격속도 +{1}%   투사체 +{2}': 'Attack +{0}%   Speed +{1}%   Projectiles +{2}',
  '흡혈 {0}   사거리 +{1}   동료 {2}명 (훈련 +{3}%)': 'Lifesteal {0}   Range +{1}   Allies {2} (training +{3}%)',
  '체력 {0}/{1}   공격 {2}   방어 {3}   속도 {4}': 'HP {0}/{1}   ATK {2}   DEF {3}   SPD {4}',
  '체력 {0}/{1}   방어 {2}   이동 {3}   재생 {4}/초': 'HP {0}/{1}   DEF {2}   SPD {3}   Regen {4}/s',
  '하급': 'Low', '일반': 'Common', '고급': 'Fine', '희귀': 'Rare', '영웅': 'Epic', '전설': 'Legendary', '유물': 'Relic',
  '검사': 'Swordsman', '궁수': 'Archer', '마법사': 'Mage', '광전사': 'Berserker', '성기사': 'Paladin', '저격수': 'Sniper', '연발 사수': 'Gunner',
  '근접': 'Melee', '원거리': 'Ranged', '원거리 · 관통': 'Ranged · Pierce', '원거리 · 연사': 'Ranged · Rapid', '근접 베기·탄 반사': 'Melee slash · reflects bullets',
  '산탄': 'Spread', '관통': 'Pierce', '폭발': 'Explosive', '화염': 'Flame', '근접 범위': 'Melee range',
  // ---- 장비 / 인벤토리 / 상점 ----
  '인벤토리': 'Inventory', '장비 슬롯': 'Gear slots', '가방 ({0}/10)': 'Bag ({0}/10)', '현재 장착': 'Equipped', '장착': 'Equip', '장착 해제': 'Unequip', '사용': 'Use',
  '버리기': 'Drop', '버리기 (소멸)': 'Discard (destroy)', '정말 버릴까요?': 'Really discard?', '한 번 더 누르면 영구히 사라집니다': 'Press again to destroy it for good',
  '없음': 'None', '맨손': 'Bare hands', '무기': 'Weapon', '투구': 'Helmet', '갑옷': 'Armor', '장갑': 'Gloves', '신발': 'Boots', '소모품': 'Consumable',
  '일반 {0}': 'Common {0}', '고급 {0}': 'Fine {0}', '희귀 {0}': 'Rare {0}', '영웅 {0}': 'Epic {0}', '전설 {0}': 'Legendary {0}', '유물 {0}': 'Relic {0}', '{0} · 일반 등급 기준': '{0} · Common grade stats',
  '강화 +{0}': 'Upgrade +{0}', '가치 {0}G · 판매가 {1}G': 'Value {0}G · Sells for {1}G', '가격 {0} G': 'Price {0} G', '판매 +{0}G': 'Sell +{0}G',
  '우클릭: 장착/사용': 'Right-click: equip/use', '우클릭: 빠른 구매': 'Right-click: quick buy', '우클릭: 빠른 판매': 'Right-click: quick sell',
  'Q: 가방의 다음 무기로 교체': 'Q: switch to next weapon in bag', '{0}: 체력 물약 빠른 사용': '{0}: quick-use health potion', '숫자키 1~0: 가방 칸 장착/사용': 'Keys 1~0: equip/use bag slot',
  'Q 교체({0})  {1} 물약({2})': 'Q swap({0})  {1} potion({2})', 'I 인벤토리  ESC 메뉴': 'I Inventory  ESC Menu', 'I 인벤  U 유닛  ESC 메뉴': 'I Bag  U Units  ESC Menu',
  '가방이 가득 찼습니다': 'Bag is full', '가방이 가득 찼습니다! (최대 10칸)': 'Bag is full! (max 10)', '{0}은(는) 최대 {1}개까지 가질 수 있습니다': 'You can hold up to {1} {0}',
  '교체할 무기가 없습니다': 'No weapon to switch to', '물약이 없습니다': 'No potions', '체력이 이미 가득 찼습니다': 'HP is already full',
  '판매하려면 먼저 해제하세요': 'Unequip it first to sell', '골드가 부족합니다': 'Not enough gold', '{0} 구매!': 'Bought {0}!', '{0} 판매 +{1}G': 'Sold {0} +{1}G',
  '떠돌이 상인의 상점': "Wandering Merchant's Shop", '판매 물품': 'For sale', '보유 골드': 'Your gold', '구매하기': 'Buy', '매진': 'Sold out',
  '물약은 무제한 판매': 'Potions never run out', '물품 새로고침 30G': 'Refresh stock 30G', '아이템을 클릭하면 상세 정보가 표시됩니다.': 'Click an item for details.',
  '공격력': 'Attack', '공격 속도': 'Attack speed', '공격속도': 'Attack speed', '방어력': 'Defense', '체력': 'HP', '최대 체력': 'Max HP', '이동 속도': 'Move speed', '이동속도': 'Move speed',
  '사거리': 'Range', '대쉬': 'Dash', '대쉬 쿨타임': 'Dash cooldown', '회복': 'Heal', '특성': 'Trait', '체력 +{0}': 'HP +{0}', '골드': 'Gold', '하트': 'Heart',
  '{0}회/초': '{0}/s', '{0}초': '{0}s', '{0}  (피해 -{1}%)': '{0}  (damage -{1}%)', '보스 · ': 'Boss · ',
  '{0}체력 {1}   공격력 {2}   이동속도 {3}': '{0}HP {1}   ATK {2}   SPD {3}',
  // ---- 아이템 ----
  '암살 단검': "Assassin's Dagger", '수호자의 창': "Guardian's Spear", '전투 도끼': 'Battle Axe', '투척 단검': 'Throwing Knives', '장궁': 'Longbow', '얼음 지팡이': 'Frost Staff', '느려짐': 'Slow',
  '마법사의 로브': "Mage's Robe", '용비늘 갑옷': 'Dragonscale Armor', '암살자 두건': "Assassin's Hood", '뿔 투구': 'Horned Helm', '철 각반': 'Iron Greaves', '그림자 장화': 'Shadow Boots', '명사수 장갑': "Marksman's Gloves", '거인의 손아귀': "Titan's Grip",
  '아주 빠르게 두 번 찌르고 크게 돌려 벤다. 사거리가 짧다.': 'Two very quick stabs, then a wide spin. Short reach.', '길고 곧게 찌르는 창. 멀리 있는 적을 줄지어 꿰뚫는다.': 'A long, straight thrust that runs through enemies in a line.',
  '느리지만 무거운 도끼. 적이 쉽게 경직된다.': 'Slow but heavy. Staggers enemies easily.', '단검 여러 개를 부채꼴로 던진다. 세 번째에는 더 많이 던진다.': 'Throws a fan of knives. The third throw has more.',
  '멀리 나가는 강한 화살. 두 번째 화살부터 적을 꿰뚫는다.': 'Strong long-range arrows. Pierces from the second shot.', '얼음 조각을 쏜다. 맞은 적은 잠시 느려진다.': 'Fires ice shards that slow enemies for a while.',
  '마력이 깃든 로브. 공격 속도가 오른다.': 'A robe full of mana. Raises attack speed.', '붉은 용의 비늘로 만든 갑옷. 가장 튼튼하다.': 'Armor of red dragon scales. The sturdiest of all.',
  '얼굴을 가린 두건. 몸놀림과 공격력이 오른다.': 'A hood that hides the face. Raises speed and attack.', '커다란 뿔이 달린 투구. 체력과 공격력이 함께 오른다.': 'A helm with great horns. Raises HP and attack.',
  '다리를 감싸는 철 각반. 방어력과 체력이 오른다.': 'Iron leg guards. Raise defense and HP.', '그림자처럼 빠른 장화. 이동과 대쉬가 빨라진다.': 'Boots quick as a shadow. Faster movement and dash.',
  '손놀림이 빨라지는 장갑. 공격 속도가 크게 오른다.': 'Gloves for quick hands. Greatly raise attack speed.', '거인의 힘이 담긴 장갑. 공격력이 크게 오른다.': "Gloves holding a titan's strength. Greatly raise attack.",
  '기사의 검': "Knight's Sword", '용살자 대검': 'Dragonslayer Greatsword', '석궁': 'Crossbow', '연발 석궁': 'Repeating Crossbow', '산탄 마법봉': 'Scatter Wand',
  '번개 지팡이': 'Lightning Staff', '화염 지팡이': 'Flame Staff', '폭발 오브': 'Blast Orb', '가죽 모자': 'Leather Cap', '철 투구': 'Iron Helm', '용사의 투구': "Hero's Helm",
  '가죽 갑옷': 'Leather Armor', '사슬 갑옷': 'Chainmail', '판금 갑옷': 'Plate Armor', '가죽 장갑': 'Leather Gloves', '힘의 건틀릿': 'Gauntlets of Might',
  '가죽 신발': 'Leather Boots', '질풍 장화': 'Gale Boots', '체력 물약': 'Health Potion', '대형 물약': 'Large Potion', '봉인석': 'Seal Stone', '최종 무기': 'Ultimate weapon',
  '기사단의 기본 검. 부채꼴로 베어내며 적 탄환까지 튕겨낸다.': "The order's standard sword. Slashes in an arc and even deflects enemy bullets.",
  '용의 비늘도 가른다는 전설의 대검. 느리지만 강력하다.': "A legendary greatsword said to cleave dragon scales. Slow but powerful.",
  '튼튼한 나무 석궁. 정확하고 다루기 쉽다.': 'A sturdy wooden crossbow. Accurate and easy to handle.',
  '볼트를 빠르게 연사하는 석궁. 대신 탄이 조금 퍼진다.': 'A crossbow that fires bolts rapidly, with a little spread.',
  '마력 구슬을 부채꼴로 흩뿌리는 마법봉. 근거리에서 강력하다.': 'A wand that sprays magic orbs in an arc. Strong at close range.',
  '번개를 쏘아 일직선상의 적을 모두 꿰뚫는다.': 'Fires lightning that pierces every enemy in a line.',
  '짧은 거리에 화염을 뿜어 적을 관통한다.': 'Breathes short-range fire that passes through enemies.',
  '맞으면 폭발하는 마력 구슬을 던진다. 범위 피해.': 'Throws magic orbs that explode on hit. Area damage.',
  '모험가들이 즐겨 쓰는 가죽 모자.': 'A leather cap loved by adventurers.', '머리를 단단히 보호하는 철 투구.': 'An iron helm that guards your head well.',
  '전설의 용사가 썼다는 황금 투구.': 'A golden helm worn by a legendary hero.', '가볍고 움직이기 편한 가죽 갑옷.': 'Light leather armor that is easy to move in.',
  '쇠사슬로 엮은 갑옷. 튼튼하지만 조금 무겁다.': 'Armor of woven chain. Sturdy but a little heavy.',
  '두꺼운 판금 갑옷. 매우 튼튼하지만 움직임이 느려진다.': 'Thick plate armor. Very sturdy but slows you down.',
  '손에 착 붙는 가죽 장갑. 공격력이 오른다.': 'Snug leather gloves. Raise attack.', '힘이 솟는 강철 건틀릿. 공격력과 공격 속도가 오른다.': 'Steel gauntlets full of power. Raise attack and attack speed.',
  '발이 편한 가죽 신발. 이동 속도가 오른다.': 'Comfortable leather boots. Raise move speed.', '바람의 가호를 받은 장화. 대쉬가 빨리 돌아온다.': 'Boots blessed by the wind. Dash recovers faster.',
  '체력을 40 회복하는 빨간 물약. (V 키로 빠른 사용)': 'A red potion that restores 40 HP. (quick-use with V)', '체력을 100 회복하는 고농축 보라 물약.': 'A concentrated purple potion that restores 100 HP.',
  '마왕의 힘을 봉인한 수정. 3스테이지 미션 아이템.': "A crystal sealing the Demon Lord's power. Stage 3 mission item.",
  '1스테이지 미션 아이템. 모두 회수해야 한다.': 'Stage 1 mission item. Recover them all.',
  '주우면 체력을 15 회복한다.': 'Restores 15 HP when picked up.', '적과 상자에서 나온다. 상점에서 장비를 살 때 쓴다.': 'Dropped by enemies and chests. Spend it on gear in the shop.',
  // ---- 적 / 오브젝트 ----
  '고블린': 'Goblin', '고블린 대장': 'Goblin Captain', '숲 사냥꾼': 'Forest Hunter', '중갑 기사': 'Heavy Knight', '붉은 사제': 'Crimson Priest', '그림자 악마': 'Shadow Fiend',
  '흑철 기사': 'Black Iron Knight', '붉은수염 족장': 'Chief Redbeard', '타락한 기사단장': 'Fallen Commander', '심연의 마왕': 'Abyssal Demon Lord', '그림자 군주': 'Shadow Lord',
  '무리 지어 달려드는 숲의 고블린. 약하지만 수가 많다.': 'Forest goblins that rush in packs. Weak but numerous.',
  '거리를 유지하며 화살을 쏘는 사냥꾼.': 'A hunter who keeps distance and shoots arrows.', '방패를 든 중갑 기사. 체력과 방어력이 높다.': 'A shielded heavy knight with high HP and defense.',
  '세 갈래 화염구를 날리는 붉은 사제.': 'A crimson priest who hurls three-way fireballs.', '매우 빠르게 달려드는 그림자 악마.': 'A shadow fiend that charges very fast.',
  '숲 고블린의 우두머리. 원형 탄막, 돌진, 부하 소환을 쓴다.': 'Leader of the forest goblins. Uses ring barrages, charges and summons.',
  '어둠에 물든 기사단장. 부채꼴 화염과 나선 탄막을 쓴다.': 'A commander tainted by darkness. Uses fire arcs and spiral barrages.',
  '마왕성의 주인. 나선·원형 탄막, 돌진, 악마 소환을 쓴다.': 'Master of the castle. Uses spiral and ring barrages, charges and demon summons.',
  '생존 모드 중간 보스. 돌진하며 고블린 무리를 불러낸다.': 'Survival mid-boss. Charges and summons goblin packs.',
  '생존 모드 중간 보스. 단단한 갑옷과 강력한 돌진.': 'Survival mid-boss. Tough armor and a powerful charge.',
  '생존 모드 중간 보스. 매우 빠르게 연속 돌진한다.': 'Survival mid-boss. Charges repeatedly at high speed.',
  '갇힌 주민': 'Trapped villager', '보물상자': 'Treasure chest', '보물상자!': 'Treasure chest!', '나무 상자': 'Wooden crate', '보급품 상자': 'Supply crate',
  '폭발 통': 'Explosive barrel', '어둠의 토템': 'Dark totem', '나무 바리케이드': 'Wooden barricade', '석재 벽': 'Stone wall', '봉인된 철문': 'Sealed iron gate', '고대 결계': 'Ancient ward',
  '다가가면 구출된다. 구출 미션의 대상.': 'Walk up to rescue. Target of rescue missions.', '다가가면 열린다. 장비와 골드가 들어 있다.': 'Opens when you approach. Holds gear and gold.',
  '부수면 골드, 물약, 하트, 장비가 나올 수 있다.': 'Breaking it may drop gold, potions, hearts or gear.',
  '공격하면 폭발한다! 주변의 적과 플레이어 모두 피해를 입는다.': 'Explodes when hit! Damages nearby enemies and players alike.',
  '가까이 가면 탄막을 쏜다. 2스테이지 파괴 목표.': 'Fires barrages when you get close. Stage 2 destroy target.',
  // ---- 도감 ----
  '몬스터': 'Monsters', '아이템': 'Items', '오브젝트': 'Objects', '도감 등록!': 'Codex entry added!', '수집률 {0}/{1} ({2}%)': 'Collected {0}/{1} ({2}%)',
  '아직 발견하지 못했습니다.': 'Not discovered yet.', '게임 중에 획득하면 등록됩니다.': 'Registered when you obtain it in game.', '처치하면 등록됩니다.': 'Registered when defeated.',
  '줍거나 부수거나 상호작용하면 등록됩니다.': 'Registered when picked up, broken or used.', '항목에 마우스를 올리거나 클릭하면 설명이 표시됩니다.': 'Hover or click an entry to see its description.',
};

// 장비 스킬(skills.js)
Object.assign(EN, {
  '회전 베기': 'Whirlwind',
  '탄 되받아치기': 'Riposte',
  '대지 가르기': 'Earth Splitter',
  '충격파': 'Shockwave',
  '그림자 습격': 'Shadow Strike',
  '출혈': 'Bleed',
  '돌진 찌르기': 'Lunge',
  '창끝': 'Spear Tip',
  '회전 도끼': 'Boomerang Axe',
  '강타': 'Heavy Blow',
  '관통 볼트': 'Piercing Bolt',
  '정밀 사격': 'Precision',
  '화살비': 'Arrow Rain',
  '약점 사격': 'Weak Spot',
  '저격': 'Snipe',
  '꿰뚫는 화살': 'Piercing Arrow',
  '칼날 폭풍': 'Blade Storm',
  '여러 자루': 'More Knives',
  '마력 폭발': 'Mana Burst',
  '근접 사격': 'Point Blank',
  '화염 장판': 'Fire Field',
  '화상': 'Burn',
  '유성': 'Meteor',
  '불붙는 폭발': 'Burning Blast',
  '연쇄 번개': 'Chain Lightning',
  '감전': 'Shock',
  '서리 고리': 'Frost Nova',
  '냉기': 'Frostbite',
  '날렵함': 'Agility',
  '가시 사슬': 'Thorn Mail',
  '마력 순환': 'Mana Flow',
  '용의 숨결': 'Dragon Breath',
  '행운': 'Luck',
  '정신 집중': 'Focus',
  '기백': 'Valor',
  '급소': 'Vital Spot',
  '광폭': 'Frenzy',
  '질주': 'Sprint',
  '바람 칼날': 'Wind Blade',
  '버팀': 'Endure',
  '손놀림': 'Quick Hands',
  '정조준': 'Steady Aim',
  '대지 강타': 'Ground Slam',
  '고유': 'Trait',
  '스킬': 'Skill',
  '치명타!': 'Crit!',
  '온라인에서는 아직 스킬을 쓸 수 없습니다': 'Skills are not available online yet',
  '무기가 없으면 스킬을 쓸 수 없습니다': 'Equip a weapon to use skills',
  '가까이에 적이 없습니다': 'No enemy nearby',
  '주변의 적을 한 바퀴 베어 초당 피해의 {0}배': 'Spin and hit nearby enemies for {0}x DPS',
  '베기로 튕겨낸 적 탄을 되돌려 보냄(초당 피해의 {0}배)': 'Deflected shots fly back ({0}x DPS)',
  '앞으로 땅을 갈라 줄지어 선 적에게 초당 피해의 {0}배': 'Split the ground ahead for {0}x DPS',
  '3타·모으기 공격 때 충격파(초당 피해의 {0}배)': '3rd hit and charged attacks cause a shockwave ({0}x DPS)',
  '가까운 적 뒤로 순간 이동해 초당 피해의 {0}배': 'Blink behind the nearest enemy for {0}x DPS',
  '맞은 적은 2초 동안 출혈(매초 초당 피해의 {0})': 'Hits cause bleeding for 2s ({0} of DPS per second)',
  '앞으로 돌진하며 지나간 적에게 초당 피해의 {0}배': 'Dash forward, hitting enemies on the way for {0}x DPS',
  '사거리 끝으로 맞히면 피해 +{0}%': '+{0}% damage at the tip of your reach',
  '도끼를 던져 갔다 돌아오며 초당 피해의 {0}배': 'Throw an axe that returns, {0}x DPS',
  '적이 더 쉽게 경직됨(+{0}%)': 'Enemies stagger more easily (+{0}%)',
  '적을 모두 꿰뚫는 큰 볼트(초당 피해의 {0}배)': 'A big bolt that pierces all ({0}x DPS)',
  '치명타 확률 {0}%(피해 2배)': '{0}% critical chance (double damage)',
  '조준한 곳에 화살을 쏟아부음(한 발에 초당 피해의 {0}배)': 'Rain arrows on the target ({0}x DPS per arrow)',
  '같은 적을 계속 맞히면 피해가 쌓임(한 번에 +{0}%, 5번까지)': 'Repeated hits on one enemy stack damage (+{0}% each, up to 5)',
  '멀리까지 꿰뚫는 강한 화살(초당 피해의 {0}배)': 'A strong long-range piercing arrow ({0}x DPS)',
  '꿰뚫은 뒤 맞는 적에게 피해 +{0}%': '+{0}% damage after piercing',
  '사방으로 단검 12자루(한 자루에 초당 피해의 {0}배)': '12 knives in all directions ({0}x DPS each)',
  '한 번에 던지는 단검 +{0}': '+{0} knives per throw',
  '주변을 터뜨려 초당 피해의 {0}배를 주고 밀어냄': 'Blast around you for {0}x DPS and push back',
  '가까운 적에게 피해 +{0}%': '+{0}% damage to close enemies',
  '불타는 장판 4초(0.25초마다 초당 피해의 {0}배)': 'Burning ground for 4s ({0}x DPS every 0.25s)',
  '맞은 적은 3초 동안 화상(매초 초당 피해의 {0})': 'Hits burn for 3s ({0} of DPS per second)',
  '잠시 뒤 유성이 떨어져 초당 피해의 {0}배': 'A meteor falls shortly for {0}x DPS',
  '폭발에 맞은 적은 화상(매초 초당 피해의 {0})': 'Explosions burn ({0} of DPS per second)',
  '번개가 적 5명을 타고 튐(초당 피해의 {0}배)': 'Lightning jumps across 5 enemies ({0}x DPS)',
  '{0}% 확률로 옆 적에게 번개가 튐': '{0}% chance to arc to a nearby enemy',
  '주변을 얼려 초당 피해의 {0}배를 주고 바로 빙결': 'Freeze everything around you, {0}x DPS',
  '3번 맞히면 빙결 {0}초 · 빙결 중 얼음 피해 증가': '3 hits freeze for {0}s · more ice damage to frozen enemies',
  '대쉬 뒤 1초 동안 이동 속도 +{0}%': '+{0}% move speed for 1s after a dash',
  '맞으면 가까운 적들에게 초당 피해의 {0}배': 'When hit, nearby enemies take {0}x DPS',
  '체력이 절반 이하면 받는 피해 -{0}%': '-{0}% damage taken below half health',
  '스킬 대기 시간 -{0}%': '-{0}% skill cooldown',
  '맞으면 {0}% 확률로 주변에 불꽃 폭발(화상)': '{0}% chance to burst into flames when hit (burn)',
  '장비가 떨어질 확률 +{0}%': '+{0}% gear drop chance',
  '맞은 뒤 무적 시간 +{0}%': '+{0}% invulnerability after a hit',
  '적을 쓰러뜨리면 2초 동안 피해 +{0}%': '+{0}% damage for 2s after a kill',
  '체력이 낮을수록 공격 속도 증가(최대 +{0}%)': 'Lower health, faster attacks (up to +{0}%)',
  '3초 동안 안 맞으면 이동 속도 +{0}%': '+{0}% move speed after 3s without a hit',
  '대쉬로 지나간 적에게 초당 피해의 {0}배': 'Dashing through enemies deals {0}x DPS',
  '받는 피해 -{0}': '-{0} damage taken',
  '대쉬 뒤 1.5초 안의 첫 공격 피해 +{0}%': 'First attack within 1.5s after a dash +{0}%',
  '무기를 바꾼 뒤 2초 동안 공격 속도 +{0}%': '+{0}% attack speed for 2s after swapping',
  '3타·모으기 공격 피해 +{0}%': '+{0}% 3rd-hit and charged damage',
  '멀리 있는 적에게 피해 +{0}%': '+{0}% damage to distant enemies',
  '근접 3타에 충격파(초당 피해의 {0}배)': 'Melee 3rd hit causes a shockwave ({0}x DPS)',
});
Object.assign(EN, { '데리고 있는 용병이 없습니다': 'You have no mercenaries', '용병이 자리를 지킵니다': 'Mercenaries hold position', '용병이 따라옵니다': 'Mercenaries follow you', '{0} 용병: 지키는 중': '{0} Mercs: holding', '{0} 용병: 따라오는 중': '{0} Mercs: following' });
Object.assign(EN, { '상인 노점': 'Merchant Stall', '골드로 특별한 능력을 삽니다 · 날이 바뀌면 새 물건': 'Buy special powers with gold · new stock every day', '품절': 'Sold out', '닫기 (E / ESC)': 'Close (E / ESC)', 'E 상점': 'E Shop', '상점': 'Shop', '경험치': 'EXP', '최고 등급': 'Max grade', '구매 {0} G': 'Buy {0} G' });
Object.assign(EN, { '공격': 'ATK', '대쉬': 'Dash', '스킬': 'Skill', '교체': 'Swap', '물약': 'Potion', '가방': 'Bag', '유닛': 'Units', '용병': 'Allies', '◀ 뒤로': '◀ Back', '전체 화면': 'Fullscreen', '가로로 돌려 주세요': 'Please rotate to landscape', '왼쪽을 눌러 이동': 'Touch left side to move', '상점으로 ▶': 'To shop ▶', '다음: 웨이브 {0}': 'Next: Wave {0}' });
Object.assign(EN, {
  '족장의 뿔피리': "Chieftain's Horn", '수호의 핵': 'Guardian Core', '심연의 눈': 'Abyssal Eye', '서리 심장': 'Frost Heart', '황금 인장': 'Golden Seal',
  '고블린 족장이 부하를 부르던 뿔피리. 보스만 지니고 있다.': 'The horn a goblin chieftain used to call its minions. Only bosses carry it.',
  '수호석의 심장부. 지닌 자의 상처를 천천히 메운다.': "The heart of a guardian stone. It slowly mends its bearer's wounds.",
  '심연을 들여다본 눈. 적의 급소가 보인다.': 'An eye that has gazed into the abyss. It sees weak spots.',
  '얼어붙은 심장. 휘두르는 모든 것에 서리가 서린다.': 'A frozen heart. Frost clings to everything you swing.',
  '옛 왕국의 금고 인장. 금화가 저절로 모인다.': 'The treasury seal of an old kingdom. Gold gathers on its own.',
  '적을 쓰러뜨리면 {1}초 동안 이동 속도 +{0}%': 'After a kill, +{0}% move speed for {1}s', '초당 체력 {0} 회복': 'Regenerate {0} HP per second',
  '모든 공격에 냉기가 쌓여 적이 얼어붙음': 'All attacks build up cold and freeze enemies', '골드 획득 +{0}%': '+{0}% gold gained',
  '보스 보물 획득!': 'Boss treasure obtained!', '보물': 'Treasure', '보스를 쓰러뜨리세요!': 'Defeat the boss!', '남은 적': 'Enemies left',
  '· 웨이브마다 나온 적을 모두 쓰러뜨리면 클리어. 총 {0} 웨이브, {1}웨이브마다 보스.': '· Defeat every enemy to clear a wave. {0} waves in total, a boss every {1} waves.',
});
Object.assign(EN, { '· {0}웨이브마다 보스 등장! 수호석이 부서지면 패배합니다.': '· A boss appears every {0} waves! You lose if the guardian stone breaks.' });
Object.assign(EN, { '목표 완료!': 'Goal complete!', '다음 웨이브까지 {0}초': 'Next wave in {0}s', '모든 웨이브를 막아 냈습니다!': 'You held off every wave!', '웨이브 {0}/{1}': 'Wave {0}/{1}', '웨이브 {0} 도달 · 최고 기록 웨이브 {1}': 'Reached wave {0} · Best wave {1}', '게스트': 'Guest', '계정': 'Account', '프로필': 'Profile', '닉네임': 'Nickname', '상태': 'Status', '계정 번호': 'Account no.', '생존 최고 기록': 'Best survival', '협동 최고 기록': 'Best co-op',
  '도감 수집률': 'Codex', '생존 순위': 'Survival rank', '협동 순위': 'Co-op rank', '{0}위': '#{0}', '프로필 사진': 'Profile picture',
  '닉네임 변경': 'Change nickname', '닉네임 변경은 온라인 로비에서': 'Change your nickname in the online lobby', '채팅 입력 후 Enter (ESC 닫기)': 'Type and press Enter (ESC to close)', 'Enter: 채팅': 'Enter: Chat', '다른 플레이어 이펙트: {0}': 'Other players\' effects: {0}', '화면 흔들림: {0}': 'Screen shake: {0}', '그래픽: {0}': 'Graphics: {0}', '기본': 'Basic', '고급(WebGL)': 'High (WebGL)', '기본(WebGL 미지원)': 'Basic (no WebGL)', '설정': 'Settings', '목표: {0}': 'Goal: {0}', '싱글 플레이': 'Single Player', '목표: 출구로 이동!': 'Goal: Reach the exit!', '목표: 보스 처치!': 'Goal: Defeat the boss!', '목표: 웨이브 {0} 적 처치': 'Goal: Clear wave {0}' });
// 슈터(궁수 대신, 2026-12-30)
Object.assign(EN, {
  '슈터': 'Shooter', '권총': 'Pistol', '기관단총': 'SMG', '산탄총': 'Shotgun', '저격총': 'Sniper Rifle',
  '손에 익은 권총. 정확하고 다루기 쉽다.': 'A trusty pistol. Accurate and easy to handle.',
  '탄을 빠르게 연사하는 기관단총. 대신 탄이 조금 퍼진다.': 'An SMG that fires rapidly, at the cost of some spread.',
  '산탄을 부채꼴로 흩뿌린다. 세 번째에는 더 많이 쏜다.': 'Sprays pellets in a fan. The third shot fires more.',
  '멀리 나가는 강한 탄. 두 번째 탄부터 적을 꿰뚫는다.': 'A powerful long-range round. Pierces enemies from the second shot.',
  '점사': 'Burst Fire', '짧은 틈에 다섯 발을 잇달아 쏜다': 'Fire five rounds in quick succession',
  '산탄 사격': 'Scatter Shot', '산탄 일곱 발을 부채꼴로 흩뿌린다': 'Spray seven pellets in a fan',
  '관통탄': 'Piercing Round', '줄지은 적을 모두 꿰뚫는 강한 탄을 쏜다': 'A powerful round that pierces a whole line of enemies',
  '뒤로 뛰어 물러나며 세 발을 쏜다': 'Leap back while firing three rounds',
  '유탄': 'Grenade', '맞으면 터지는 유탄으로 주변을 함께 친다': 'A grenade that explodes on impact',
  '화염 지대': 'Fire Zone', '앞쪽 땅에 불길을 깔아 잠시 동안 계속 태운다': 'Set the ground ahead ablaze, burning for a while',
  '전기 지뢰': 'Shock Mine', '앞쪽에 지뢰를 던져 잠시 뒤 전기를 터뜨려 적을 띄운다': 'Toss a mine ahead that bursts with electricity and launches enemies',
  '미니건 난사': 'Minigun Barrage', '미니건을 꺼내 전방 부채꼴로 탄을 끝없이 퍼붓는다': 'Pull out a minigun and pour endless rounds in a forward fan',
  '스킬 7개 + 필살기 미니건 난사': '7 skills + ultimate Minigun Barrage', '총 계열(권총·기관단총·저격총·산탄총)': 'Guns (pistol, SMG, sniper rifle, shotgun)',
  '탄막': 'Bullet Hail', '관통 저격': 'Piercing Snipe', '산탄 폭풍': 'Pellet Storm', '추가 산탄': 'Extra Pellets',
  '적을 모두 꿰뚫는 큰 탄(초당 피해의 {0}배)': 'A big round that pierces all enemies ({0}x DPS)',
  '조준한 곳에 탄을 쏟아부음(한 발에 초당 피해의 {0}배)': 'Pour rounds onto the aimed spot ({0}x DPS per round)',
  '멀리까지 꿰뚫는 강한 탄(초당 피해의 {0}배)': 'A strong round that pierces far ({0}x DPS)',
  '사방으로 산탄 12발(한 발에 초당 피해의 {0}배)': '12 pellets in all directions ({0}x DPS each)', '한 번에 쏘는 산탄 +{0}': '+{0} pellets per shot',
});
const I18N_PATTERNS = Object.keys(EN).filter(k => k.includes('{0}'))
  .map(k => {
    const literal = k.replace(/\{\d\}/g, '');
    const re = new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{(\d)\\?\}/g, '(.*?)') + '$');
    return { re, order: (k.match(/\{\d\}/g) || []).map(s => +s[1]), en: EN[k], literal: literal.length };
  })
  .sort((a, b) => b.literal - a.literal);   // 고정 글자가 많은(더 구체적인) 문장부터

function format(s, args) { return s.replace(/\{(\d)\}/g, (m, i) => (args[i] !== undefined ? args[i] : m)); }

// 그리는 문장 전체 번역(영어일 때만). 자리 값도 다시 번역
function tr(s) {
  s = String(s);
  if (I18N.lang === 'ko' || !HANGUL.test(s)) return s;
  const hit = I18N.cache.get(s);
  if (hit !== undefined) return hit;
  let out = EN[s];
  if (out === undefined) {
    out = s;
    for (const p of I18N_PATTERNS) {
      const m = p.re.exec(s);
      if (!m) continue;
      const args = [];
      p.order.forEach((n, i) => { args[n] = tr(m[i + 1]); });
      out = format(p.en, args);
      break;
    }
  }
  if (I18N.cache.size >= I18N_CACHE_MAX) I18N.cache.clear();
  I18N.cache.set(s, out);
  return out;
}

// 코드에서 직접 쓰는 문장: 키('net.*', 'status.*') 또는 한국어 문장 + 자리 값
function T(key, ...args) {
  const msg = MSG[key];
  if (msg) return format(msg[I18N.lang === 'ko' ? 0 : 1], args);
  if (key.startsWith('status.')) return format(MSG['status.ERR_UNKNOWN'][I18N.lang === 'ko' ? 0 : 1], args);
  return format(I18N.lang === 'ko' ? key : (EN[key] ?? key), args);
}

function setLang(lang) {
  I18N.lang = lang; I18N.cache.clear();
  try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* 무시 */ }
  document.documentElement.lang = lang;
}
document.documentElement.lang = I18N.lang;
