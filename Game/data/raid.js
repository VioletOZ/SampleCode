// 혼자 하기(브라우저)와 온라인(서버 Raid/RaidData)이 함께 읽는 수치. 대입하는 값은 JSON 문법이어야 함(주석·끝 쉼표 금지)
const RAID_DATA = {
  "tuning": {"enemyHp":0.85,"enemyDmg":0.8,"enemyFire":1.15,"bossPattern":1.12,"spawnMul":1.25,"extraPlayerSpawn":0.6},
  "survival": {"dayLen":45,"nightLen":75,"finalDay":5,"spawnMul":2},
  "coop": {"maxWave":30,"count":50,"countPer":5,"maxAlive":40,"hpUp":0.1,"dmgUp":0.04,"bossEvery":10,"bossMul":1.5,"bossGold":300,"rageSpeed":1.2},
  "combat": {"buffer":5,"comboHold":15,"slowSteps":5,"slowSpeed":0.5,"chargeSteps":18,"dashWindow":6,
    "windup":0.35,"chill":0.6,"chillBoss":0.85,"attackers":5,"stun":0.3,"launch":0.6,"bossStun":2.5,"bossStunDmg":1.5,
    "dash": {"dmg":0.8,"range":1.15,"arc":1.2,"rate":0.85,"poise":1},
    "charge": {"dmg":2.2,"range":1.25,"arc":9,"rate":1.5,"poise":3,"launch":true,"size":1.4,"pierce":true}
  },
  "jobs": {"swordsman":["sword","spear"],"archer":["crossbow","longbow"],"mage":["scatter","frost"]},
  "enemies": {
    "goblin": {"hp":24,"poise":1,"speed":90,"dmg":9,"r":10,"ai":"melee","gold":[2,6]},
    "archer": {"hp":20,"poise":1,"speed":72,"dmg":8,"r":10,"ai":"ranged","fire":1.7,"bspeed":230,"keep":170,"proj":"arrow","gold":[3,7]},
    "demon": {"hp":28,"poise":1,"speed":125,"dmg":11,"r":10,"ai":"melee","gold":[4,9]},
    "cultist": {"hp":34,"poise":1,"speed":58,"dmg":9,"r":10,"ai":"caster","fire":2.3,"bspeed":160,"keep":190,"proj":"fire","gold":[5,10]},
    "knight": {"hp":85,"poise":3,"speed":52,"dmg":16,"def":4,"r":12,"ai":"melee","gold":[8,14]},
    "boss1": {"hp":650,"poise":40,"speed":62,"dmg":18,"r":24,"ai":"boss","boss":true,"gold":[12,12],"patterns":["radial","charge","spread","summon"],"summon":"goblin"},
    "boss2": {"hp":1100,"poise":50,"speed":58,"dmg":22,"def":3,"r":24,"ai":"boss","boss":true,"gold":[16,16],"patterns":["spread","charge","radial","summon","spiral"],"summon":"knight"},
    "boss3": {"hp":1800,"poise":60,"speed":66,"dmg":25,"def":4,"r":26,"ai":"boss","boss":true,"gold":[22,22],"patterns":["spiral","radial","charge","spread","summon"],"summon":"demon"},
    "mid_goblin": {"hp":320,"poise":24,"speed":80,"dmg":14,"r":16,"ai":"boss","boss":true,"gold":[0,0],"patterns":["charge","summon","charge"],"summon":"goblin"},
    "mid_demon": {"hp":380,"poise":24,"speed":95,"dmg":15,"r":16,"ai":"boss","boss":true,"gold":[0,0],"patterns":["charge","charge","summon"],"summon":"demon"},
    "mid_knight": {"hp":520,"poise":30,"speed":62,"dmg":20,"def":3,"r":16,"ai":"boss","boss":true,"gold":[0,0],"patterns":["charge","summon"],"summon":"knight"}
  },
  "skills": {
    "levelUp": 0.12,
    "status": {"burnTime":3,"bleedTime":2,"dotTick":0.5,"coldTime":3,"freezeStacks":3,"freeze":1.2,"freezePer":0.1,"freezeBoss":0.5,"thaw":2,"frozenBonus":0.3,"frozenBonusPer":0.05},
    "active": {
      "sword": {"cd":7,"k":1.6,"radius":88},
      "greatsword": {"cd":9,"k":1.8,"length":240,"width":38},
      "dagger": {"cd":6,"k":4,"range":280},
      "spear": {"cd":7,"k":1.8,"dist":170,"width":32},
      "axe": {"cd":8,"k":1.2,"range":210},
      "crossbow": {"cd":6,"k":3.5},
      "repeater": {"cd":9,"k":0.4,"radius":72,"arrows":16,"time":1.2},
      "longbow": {"cd":10,"k":5},
      "knives": {"cd":7,"k":0.9,"count":12},
      "scatter": {"cd":7,"k":1.4,"radius":115,"push":460},
      "flame": {"cd":10,"k":0.12,"radius":72,"time":4,"tick":0.25},
      "bomb": {"cd":11,"k":3,"radius":96,"delay":0.9},
      "lightning": {"cd":8,"k":1.5,"jumps":5,"range":160},
      "frost": {"cd":10,"k":0.8,"radius":125}
    },
    "passive": {
      "sword": {"k":0.5,"per":0.1},
      "dagger": {"k":0.15,"per":0.05},
      "spear": {"k":0.2,"per":0.05,"zone":0.4},
      "axe": {"k":0.2,"per":0.1},
      "greatsword": {"k":0.3,"per":0.05,"radius":60},
      "crossbow": {"k":0.1,"per":0.04},
      "longbow": {"k":0.05,"per":0.03},
      "knives": {"k":0,"per":0.5},
      "repeater": {"k":0.04,"per":0.02,"max":5},
      "scatter": {"k":0.1,"per":0.04,"near":90},
      "flame": {"k":0.1,"per":0.05},
      "frost": {"k":0,"per":0},
      "bomb": {"k":0.04,"per":0.04},
      "lightning": {"k":0.15,"per":0.05,"range":110,"dmg":0.6}
    },
    "armor": {
      "leather": {"k":0.1,"per":0.03,"time":1},
      "chain": {"k":0.2,"per":0.05,"range":48},
      "plate": {"k":0.12,"per":0.03},
      "robe": {"k":0.08,"per":0.03},
      "dragon": {"k":0.15,"per":0.03,"radius":70,"dmg":0.5},
      "cap": {"k":0.15,"per":0.1},
      "helm": {"k":0.15,"per":0.05},
      "crown": {"k":0.08,"per":0.02,"time":2},
      "hood": {"k":0.08,"per":0.02},
      "horned": {"k":0.15,"per":0.05},
      "shoes": {"k":0.08,"per":0.02,"after":3},
      "swift": {"k":0.4,"per":0.1},
      "greaves": {"k":2,"per":1},
      "shadow": {"k":0.3,"per":0.1,"time":1.5},
      "glove": {"k":0.2,"per":0.05,"time":2},
      "gauntlet": {"k":0.15,"per":0.05},
      "marksman": {"k":0.1,"per":0.04,"far":150},
      "titan": {"k":0.4,"per":0.1,"radius":56}
    }
  },
  "weapons": {
    "sword": {"melee":true,"dmg":26.4,"rate":0.32,"range":75,"arc":1.9,"combo":[
      {"dmg":0.6,"range":1,"arc":1,"rate":0.75,"poise":1,"move":"slash"},
      {"dmg":0.8,"range":1,"arc":1,"rate":0.75,"poise":1,"move":"up"},
      {"dmg":1.15,"range":1.15,"arc":1.9,"rate":1.25,"poise":2,"move":"spin","launch":true}]},
    "dagger": {"melee":true,"dmg":13.5,"rate":0.18,"range":58,"arc":1.5,"poise":0.6,"combo":[
      {"dmg":0.6,"range":1,"arc":1,"rate":0.75,"poise":1,"move":"stab"},
      {"dmg":0.8,"range":1,"arc":1,"rate":0.75,"poise":1,"move":"stab"},
      {"dmg":1.15,"range":1.15,"arc":2,"rate":1.25,"poise":2,"move":"spin","launch":true}]},
    "spear": {"melee":true,"dmg":28,"rate":0.36,"range":112,"arc":0.55,"combo":[
      {"dmg":0.6,"range":1,"arc":1,"rate":0.75,"poise":1,"move":"thrust"},
      {"dmg":0.8,"range":0.85,"arc":2.6,"rate":0.75,"poise":1,"move":"up"},
      {"dmg":1.15,"range":1.2,"arc":1.4,"rate":1.25,"poise":2,"move":"thrust","launch":true}]},
    "axe": {"melee":true,"dmg":48,"rate":0.52,"range":80,"arc":2.1,"poise":2,"combo":[
      {"dmg":0.6,"range":1,"arc":1,"rate":0.75,"poise":1,"move":"slash"},
      {"dmg":0.8,"range":1,"arc":1.5,"rate":0.75,"poise":1,"move":"spin"},
      {"dmg":1.15,"range":1.15,"arc":1.2,"rate":1.25,"poise":2,"move":"slam","launch":true}]},
    "greatsword": {"melee":true,"dmg":80,"rate":0.62,"range":93,"arc":2.3,"poise":1.5,"combo":[
      {"dmg":0.6,"range":1,"arc":1,"rate":0.75,"poise":1,"move":"slash"},
      {"dmg":0.8,"range":1.05,"arc":1,"rate":0.8,"poise":1,"move":"up"},
      {"dmg":1.15,"range":1.15,"arc":1.2,"rate":1,"poise":2,"move":"slam","launch":true}]},
    "crossbow": {"dmg":13.2,"rate":0.28,"speed":520,"spread":0.03,"count":1,"life":0.8,"proj":"bullet","combo":[
      {"dmg":0.8,"rate":0.9,"poise":1,"size":0.9},
      {"dmg":1,"rate":0.9,"poise":1,"size":1},
      {"dmg":1.3,"rate":1.3,"poise":2,"size":1.5,"pierce":true}]},
    "longbow": {"poise":1.5,"dmg":34,"rate":0.6,"speed":760,"spread":0.01,"count":1,"life":0.9,"proj":"bullet","combo":[
      {"dmg":0.8,"rate":0.9,"poise":1,"size":1.2},
      {"dmg":1,"rate":0.9,"poise":1,"size":1.4,"pierce":true},
      {"dmg":1.3,"rate":1.3,"poise":2,"size":2,"pierce":true}]},
    "knives": {"poise":0.5,"dmg":6.5,"rate":0.34,"speed":540,"spread":0.35,"count":3,"life":0.5,"proj":"pellet","combo":[
      {"dmg":0.8,"rate":0.9,"poise":1,"size":0.9},
      {"dmg":0.8,"rate":0.9,"poise":1,"size":1},
      {"dmg":0.95,"rate":1.3,"poise":2,"size":1.3,"count":2}]},
    "repeater": {"rapid":true,"stageShots":6,"poise":0.4,"dmg":7.2,"rate":0.1,"speed":560,"spread":0.13,"count":1,"life":0.7,"proj":"bullet","combo":[
      {"dmg":0.8,"rate":1,"poise":1,"size":0.8},
      {"dmg":0.95,"rate":1,"poise":1,"size":1},
      {"dmg":1.1,"rate":1,"poise":2,"size":1.3}]},
    "scatter": {"poise":0.4,"dmg":8.4,"rate":0.6,"speed":440,"spread":0.6,"count":6,"life":0.4,"proj":"magic","combo":[
      {"dmg":0.8,"rate":0.9,"poise":1,"size":0.9},
      {"dmg":1,"rate":0.9,"poise":1,"size":1},
      {"dmg":1.3,"rate":1.3,"poise":2,"size":1.5}]},
    "flame": {"rapid":true,"stageShots":10,"poise":0.2,"dmg":4.8,"rate":0.055,"speed":290,"spread":0.28,"count":1,"life":0.38,"proj":"flame","pierce":true,"combo":[
      {"dmg":0.8,"rate":1,"poise":1,"size":0.8},
      {"dmg":0.95,"rate":1,"poise":1,"size":1},
      {"dmg":1.1,"rate":1,"poise":2,"size":1.4}]},
    "frost": {"dmg":15,"rate":0.36,"speed":420,"spread":0.02,"count":1,"life":0.75,"proj":"ice","chill":2,"combo":[
      {"dmg":0.8,"rate":0.9,"poise":1,"size":0.9},
      {"dmg":1,"rate":0.9,"poise":1,"size":1},
      {"dmg":1.3,"rate":1.3,"poise":2,"size":1.5,"pierce":true}]},
    "bomb": {"poise":2,"dmg":40.8,"rate":0.75,"speed":330,"spread":0.02,"count":1,"life":0.6,"proj":"orb","explode":66,"combo":[
      {"dmg":0.8,"rate":0.9,"poise":1,"size":0.8},
      {"dmg":1,"rate":0.9,"poise":1,"size":1},
      {"dmg":1.3,"rate":1.3,"poise":2,"size":1.35}]},
    "lightning": {"dmg":18,"rate":0.3,"speed":820,"spread":0.01,"count":1,"life":0.5,"proj":"spark","pierce":true,"combo":[
      {"dmg":0.8,"rate":0.9,"poise":1,"size":0.9},
      {"dmg":0.5,"rate":0.9,"poise":1,"size":1,"count":1},
      {"dmg":1.3,"rate":1.3,"poise":2,"size":1.5}]}
  }
};
