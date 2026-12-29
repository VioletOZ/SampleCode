// 자동 생성: proto\build.bat (pbjs -t json) - 직접 고치지 말 것
window.PROTO_JSON =
{
  "nested": {
    "protobuf": {
      "nested": {
        "PacketType": {
          "values": {
            "UNKNOWN": 0,
            "PROTOCOL_ERROR": 1,
            "HEARTBEAT": 2,
            "USER_LOGIN": 100,
            "USER_LOGOUT": 101,
            "USER_INFO_UPDATE": 102,
            "USER_LIST": 103,
            "LOGIN_QUEUE": 104,
            "USER_AVATAR_SET": 105,
            "ACCOUNT_LINK": 106,
            "ROOM_CREATE": 200,
            "ROOM_JOIN": 201,
            "ROOM_LEAVE": 202,
            "ROOM_LIST": 203,
            "ROOM_USER_LIST": 204,
            "ROOM_JOB_SET": 205,
            "CHAT_MESSAGE": 300,
            "LOBBY_CHANNEL_MOVE": 400,
            "GAME_READY": 500,
            "GAME_STATE": 501,
            "GAME_MOVE": 502,
            "GAME_SNAPSHOT": 503,
            "GAME_START": 504,
            "GAME_INPUT": 506,
            "GAME_WORLD": 507,
            "GAME_FINISH": 505,
            "RECORD_SUBMIT": 700,
            "RECORD_RANKING": 701
          }
        },
        "StatusCode": {
          "values": {
            "OK": 0,
            "ERR_UNKNOWN": 1,
            "ERR_INVALID_STATE": 2,
            "ERR_INVALID_ARGUMENT": 3,
            "ERR_UNKNOWN_PACKET": 4,
            "ERR_MALFORMED_PACKET": 5,
            "ERR_RATE_LIMITED": 6,
            "ERR_SERVER_SHUTTING_DOWN": 7,
            "ERR_ALREADY_LOGGED_IN": 100,
            "ERR_SERVER_BUSY": 101,
            "ERR_NICKNAME_TAKEN": 102,
            "ERR_AUTH_FAILED": 103,
            "ERR_GOOGLE_IN_USE": 104,
            "ERR_ALREADY_IN_ROOM": 200,
            "ERR_ROOM_NOT_FOUND": 201,
            "ERR_NOT_IN_ROOM": 202,
            "ERR_ROOM_FULL": 203,
            "ERR_CHANNEL_NOT_FOUND": 400,
            "ERR_CHANNEL_FULL": 401,
            "ERR_SAME_CHANNEL": 402,
            "ERR_GAME_IN_PROGRESS": 500,
            "ERR_INVALID_MOVE": 501,
            "ERR_NOT_HOST": 502,
            "ERR_NOT_READY": 503
          }
        },
        "S_ProtocolError": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "requestType": {
              "type": "uint32",
              "id": 2
            }
          }
        },
        "UserInfo": {
          "fields": {
            "id": {
              "type": "string",
              "id": 1
            },
            "name": {
              "type": "string",
              "id": 2
            },
            "avatar": {
              "type": "uint32",
              "id": 3
            }
          }
        },
        "C_Login": {
          "fields": {
            "uuid": {
              "type": "string",
              "id": 1
            },
            "googleToken": {
              "type": "string",
              "id": 2
            },
            "resumeToken": {
              "type": "string",
              "id": 3
            }
          }
        },
        "S_Login": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "userInfo": {
              "type": "UserInfo",
              "id": 2
            },
            "channel": {
              "type": "uint32",
              "id": 3
            },
            "nicknameRequired": {
              "type": "bool",
              "id": 6
            },
            "google": {
              "type": "bool",
              "id": 7
            },
            "resumeToken": {
              "type": "string",
              "id": 8
            }
          },
          "reserved": [
            [
              4,
              4
            ],
            [
              5,
              5
            ]
          ]
        },
        "C_UserInfoUpdate": {
          "fields": {
            "nickname": {
              "type": "string",
              "id": 1
            }
          }
        },
        "S_UserInfoUpdate": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "userInfo": {
              "type": "UserInfo",
              "id": 2
            }
          }
        },
        "C_AvatarSet": {
          "fields": {
            "avatar": {
              "type": "uint32",
              "id": 1
            }
          }
        },
        "S_AvatarSet": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "avatar": {
              "type": "uint32",
              "id": 2
            }
          }
        },
        "C_AccountLink": {
          "fields": {
            "googleToken": {
              "type": "string",
              "id": 1
            }
          }
        },
        "S_AccountLink": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "resumeToken": {
              "type": "string",
              "id": 2
            }
          }
        },
        "S_LoginQueue": {
          "fields": {
            "position": {
              "type": "uint32",
              "id": 1
            },
            "waiting": {
              "type": "uint32",
              "id": 2
            }
          }
        },
        "C_Heartbeat": {
          "fields": {}
        },
        "C_Logout": {
          "fields": {
            "resumeToken": {
              "type": "string",
              "id": 1
            }
          }
        },
        "S_Logout": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            }
          }
        },
        "C_UserList": {
          "fields": {}
        },
        "S_UserList": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "total": {
              "type": "uint32",
              "id": 3
            },
            "lobby": {
              "type": "uint32",
              "id": 4
            },
            "inRoom": {
              "type": "uint32",
              "id": 5
            }
          },
          "reserved": [
            [
              2,
              2
            ]
          ]
        },
        "RecordMode": {
          "values": {
            "RECORD_MODE_UNKNOWN": 0,
            "RECORD_SURVIVAL_DAYS": 1,
            "RECORD_COOP_WAVE": 2
          }
        },
        "C_RecordSubmit": {
          "fields": {
            "mode": {
              "type": "RecordMode",
              "id": 1
            },
            "value": {
              "type": "uint32",
              "id": 2
            }
          }
        },
        "S_RecordSubmit": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "mode": {
              "type": "RecordMode",
              "id": 2
            },
            "best": {
              "type": "uint32",
              "id": 3
            },
            "rank": {
              "type": "uint32",
              "id": 4
            }
          }
        },
        "RankEntry": {
          "fields": {
            "rank": {
              "type": "uint32",
              "id": 1
            },
            "nickname": {
              "type": "string",
              "id": 2
            },
            "value": {
              "type": "uint32",
              "id": 3
            }
          }
        },
        "C_RecordRanking": {
          "fields": {
            "mode": {
              "type": "RecordMode",
              "id": 1
            }
          }
        },
        "S_RecordRanking": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "mode": {
              "type": "RecordMode",
              "id": 2
            },
            "entries": {
              "rule": "repeated",
              "type": "RankEntry",
              "id": 3
            },
            "myBest": {
              "type": "uint32",
              "id": 4
            },
            "myRank": {
              "type": "uint32",
              "id": 5
            }
          }
        },
        "RoomType": {
          "values": {
            "ROOM_PRIVATE": 0,
            "ROOM_PUBLIC": 1
          }
        },
        "RoomMode": {
          "values": {
            "ROOM_COIN": 0,
            "ROOM_SURVIVAL": 1,
            "ROOM_COOP": 2
          }
        },
        "RoomInfo": {
          "fields": {
            "roomId": {
              "type": "uint32",
              "id": 1
            },
            "roomType": {
              "type": "RoomType",
              "id": 2
            },
            "roomName": {
              "type": "string",
              "id": 3
            },
            "mode": {
              "type": "RoomMode",
              "id": 4
            }
          }
        },
        "RoomJob": {
          "values": {
            "JOB_SWORDSMAN": 0,
            "JOB_ARCHER": 1,
            "JOB_MAGE": 2
          }
        },
        "RoomMember": {
          "fields": {
            "name": {
              "type": "string",
              "id": 1
            },
            "host": {
              "type": "bool",
              "id": 2
            },
            "ready": {
              "type": "bool",
              "id": 3
            },
            "playing": {
              "type": "bool",
              "id": 4
            },
            "job": {
              "type": "RoomJob",
              "id": 5
            }
          }
        },
        "C_RoomJob": {
          "fields": {
            "job": {
              "type": "RoomJob",
              "id": 1
            }
          }
        },
        "S_RoomJob": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "job": {
              "type": "RoomJob",
              "id": 2
            }
          }
        },
        "C_RoomPacket": {
          "fields": {
            "userId": {
              "type": "string",
              "id": 1
            },
            "userInfo": {
              "type": "UserInfo",
              "id": 2
            }
          }
        },
        "S_RoomPacket": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            }
          }
        },
        "C_RoomInfo": {
          "fields": {
            "roomInfo": {
              "type": "RoomInfo",
              "id": 1
            }
          }
        },
        "S_RoomInfo": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "roomInfo": {
              "type": "RoomInfo",
              "id": 2
            },
            "userList": {
              "rule": "repeated",
              "type": "UserInfo",
              "id": 3
            },
            "channel": {
              "type": "uint32",
              "id": 4
            },
            "members": {
              "rule": "repeated",
              "type": "RoomMember",
              "id": 5
            }
          }
        },
        "C_RoomList": {
          "fields": {
            "page": {
              "type": "uint32",
              "id": 1
            }
          }
        },
        "S_RoomList": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "roomList": {
              "rule": "repeated",
              "type": "RoomInfo",
              "id": 2
            },
            "page": {
              "type": "uint32",
              "id": 3
            },
            "totalPages": {
              "type": "uint32",
              "id": 4
            },
            "totalRooms": {
              "type": "uint32",
              "id": 5
            }
          }
        },
        "C_RoomCreate": {
          "fields": {
            "roomType": {
              "type": "RoomType",
              "id": 1
            },
            "mode": {
              "type": "RoomMode",
              "id": 2
            }
          }
        },
        "S_RoomCreate": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "roomInfo": {
              "type": "RoomInfo",
              "id": 2
            }
          }
        },
        "C_RoomJoin": {
          "fields": {
            "roomId": {
              "type": "uint32",
              "id": 1
            }
          }
        },
        "S_RoomJoin": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "roomInfo": {
              "type": "RoomInfo",
              "id": 2
            }
          }
        },
        "C_RoomLeave": {
          "fields": {}
        },
        "S_RoomLeave": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            }
          }
        },
        "GamePhase": {
          "values": {
            "GAME_WAITING": 0,
            "GAME_COUNTDOWN": 1,
            "GAME_PLAYING": 2,
            "GAME_RESULT": 3
          }
        },
        "C_GameReady": {
          "fields": {
            "ready": {
              "type": "bool",
              "id": 1
            }
          }
        },
        "S_GameReady": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "ready": {
              "type": "bool",
              "id": 2
            }
          }
        },
        "C_GameStart": {
          "fields": {}
        },
        "S_GameStart": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            }
          }
        },
        "C_GameFinish": {
          "fields": {}
        },
        "S_GameFinish": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            }
          }
        },
        "GameResult": {
          "fields": {
            "name": {
              "type": "string",
              "id": 1
            },
            "score": {
              "type": "uint32",
              "id": 2
            }
          }
        },
        "S_GameState": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "phase": {
              "type": "GamePhase",
              "id": 2
            },
            "remainingMs": {
              "type": "uint32",
              "id": 3
            },
            "playerCount": {
              "type": "uint32",
              "id": 4
            },
            "readyCount": {
              "type": "uint32",
              "id": 5
            },
            "results": {
              "rule": "repeated",
              "type": "GameResult",
              "id": 6
            },
            "stage": {
              "type": "uint32",
              "id": 7
            }
          }
        },
        "C_GameMove": {
          "fields": {
            "x": {
              "type": "float",
              "id": 1
            },
            "y": {
              "type": "float",
              "id": 2
            },
            "seq": {
              "type": "uint32",
              "id": 3
            }
          }
        },
        "S_GameMove": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "x": {
              "type": "float",
              "id": 2
            },
            "y": {
              "type": "float",
              "id": 3
            },
            "seq": {
              "type": "uint32",
              "id": 4
            }
          }
        },
        "PlayerState": {
          "fields": {
            "playerId": {
              "type": "uint32",
              "id": 1
            },
            "name": {
              "type": "string",
              "id": 2
            },
            "x": {
              "type": "float",
              "id": 3
            },
            "y": {
              "type": "float",
              "id": 4
            },
            "score": {
              "type": "uint32",
              "id": 5
            },
            "lastSeq": {
              "type": "uint32",
              "id": 6
            },
            "hitCount": {
              "type": "uint32",
              "id": 7
            }
          }
        },
        "Coin": {
          "fields": {
            "coinId": {
              "type": "uint32",
              "id": 1
            },
            "x": {
              "type": "float",
              "id": 2
            },
            "y": {
              "type": "float",
              "id": 3
            }
          }
        },
        "MonsterState": {
          "fields": {
            "monsterId": {
              "type": "uint32",
              "id": 1
            },
            "x": {
              "type": "float",
              "id": 2
            },
            "y": {
              "type": "float",
              "id": 3
            }
          }
        },
        "MapData": {
          "fields": {
            "width": {
              "type": "uint32",
              "id": 1
            },
            "height": {
              "type": "uint32",
              "id": 2
            },
            "cells": {
              "type": "bytes",
              "id": 3
            }
          }
        },
        "S_GameSnapshot": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "snapshotSeq": {
              "type": "uint32",
              "id": 2
            },
            "full": {
              "type": "bool",
              "id": 3
            },
            "players": {
              "rule": "repeated",
              "type": "PlayerState",
              "id": 4
            },
            "coins": {
              "rule": "repeated",
              "type": "Coin",
              "id": 5
            },
            "removedCoins": {
              "rule": "repeated",
              "type": "uint32",
              "id": 6
            },
            "removedPlayers": {
              "rule": "repeated",
              "type": "uint32",
              "id": 7
            },
            "monsters": {
              "rule": "repeated",
              "type": "MonsterState",
              "id": 8
            },
            "map": {
              "type": "MapData",
              "id": 9
            }
          }
        },
        "C_GameInput": {
          "fields": {
            "firstSeq": {
              "type": "uint32",
              "id": 1
            },
            "commands": {
              "rule": "repeated",
              "type": "uint32",
              "id": 2
            }
          }
        },
        "S_GameInput": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            }
          }
        },
        "RaidPlayer": {
          "fields": {
            "playerId": {
              "type": "uint32",
              "id": 1
            },
            "name": {
              "type": "string",
              "id": 2
            },
            "x": {
              "type": "sint32",
              "id": 3
            },
            "y": {
              "type": "sint32",
              "id": 4
            },
            "direction": {
              "type": "uint32",
              "id": 5
            },
            "moving": {
              "type": "bool",
              "id": 6
            },
            "dashing": {
              "type": "bool",
              "id": 7
            },
            "seq": {
              "type": "uint32",
              "id": 8
            },
            "hp": {
              "type": "uint32",
              "id": 9
            },
            "maxHp": {
              "type": "uint32",
              "id": 10
            },
            "down": {
              "type": "bool",
              "id": 11
            },
            "revivePercent": {
              "type": "uint32",
              "id": 12
            },
            "job": {
              "type": "uint32",
              "id": 13
            },
            "weaponSlot": {
              "type": "uint32",
              "id": 14
            }
          }
        },
        "RaidAttack": {
          "fields": {
            "wait": {
              "type": "double",
              "id": 1
            },
            "slow": {
              "type": "uint32",
              "id": 2
            },
            "combo": {
              "type": "uint32",
              "id": 3
            },
            "comboLeft": {
              "type": "uint32",
              "id": 4
            },
            "charge": {
              "type": "uint32",
              "id": 5
            },
            "buffer": {
              "type": "uint32",
              "id": 6
            },
            "dashLeft": {
              "type": "uint32",
              "id": 7
            },
            "strong": {
              "type": "bool",
              "id": 8
            },
            "held": {
              "type": "bool",
              "id": 9
            }
          }
        },
        "RaidSelf": {
          "fields": {
            "playerId": {
              "type": "uint32",
              "id": 1
            },
            "ackSeq": {
              "type": "uint32",
              "id": 2
            },
            "x": {
              "type": "double",
              "id": 3
            },
            "y": {
              "type": "double",
              "id": 4
            },
            "direction": {
              "type": "uint32",
              "id": 5
            },
            "dashSteps": {
              "type": "uint32",
              "id": 6
            },
            "dashCooldown": {
              "type": "uint32",
              "id": 7
            },
            "weaponSlot": {
              "type": "uint32",
              "id": 8
            },
            "down": {
              "type": "bool",
              "id": 9
            },
            "attack": {
              "type": "RaidAttack",
              "id": 10
            },
            "dashBuffer": {
              "type": "uint32",
              "id": 11
            },
            "skill": {
              "type": "RaidSkillState",
              "id": 12
            }
          }
        },
        "RaidSkillState": {
          "fields": {
            "code": {
              "type": "uint32",
              "id": 1
            },
            "step": {
              "type": "uint32",
              "id": 2
            },
            "next": {
              "type": "uint32",
              "id": 3
            },
            "moveX": {
              "type": "double",
              "id": 4
            },
            "moveY": {
              "type": "double",
              "id": 5
            },
            "moveLeft": {
              "type": "uint32",
              "id": 6
            },
            "cooldowns": {
              "rule": "repeated",
              "type": "uint32",
              "id": 7
            },
            "angle": {
              "type": "double",
              "id": 8
            }
          }
        },
        "RaidEnemyAction": {
          "values": {
            "RAID_ENEMY_NORMAL": 0,
            "RAID_ENEMY_WINDUP": 1,
            "RAID_ENEMY_STUNNED": 2,
            "RAID_ENEMY_LAUNCHED": 3
          }
        },
        "RaidEnemy": {
          "fields": {
            "id": {
              "type": "uint32",
              "id": 1
            },
            "kind": {
              "type": "string",
              "id": 2
            },
            "maxHp": {
              "type": "uint32",
              "id": 3
            },
            "x": {
              "type": "sint32",
              "id": 4
            },
            "y": {
              "type": "sint32",
              "id": 5
            },
            "hp": {
              "type": "uint32",
              "id": 6
            },
            "moving": {
              "type": "bool",
              "id": 7
            },
            "targetId": {
              "type": "uint32",
              "id": 8
            },
            "action": {
              "type": "RaidEnemyAction",
              "id": 9
            },
            "poisePercent": {
              "type": "uint32",
              "id": 10
            },
            "chilled": {
              "type": "bool",
              "id": 11
            }
          }
        },
        "RaidShot": {
          "fields": {
            "id": {
              "type": "uint32",
              "id": 1
            },
            "proj": {
              "type": "string",
              "id": 2
            },
            "x": {
              "type": "float",
              "id": 3
            },
            "y": {
              "type": "float",
              "id": 4
            },
            "vx": {
              "type": "float",
              "id": 5
            },
            "vy": {
              "type": "float",
              "id": 6
            },
            "life": {
              "type": "float",
              "id": 7
            }
          }
        },
        "RaidEventType": {
          "values": {
            "RAID_EVENT_NONE": 0,
            "RAID_ATTACK": 1,
            "RAID_ENEMY_HIT": 2,
            "RAID_ENEMY_DIED": 3,
            "RAID_PLAYER_HIT": 4,
            "RAID_PLAYER_DOWN": 5,
            "RAID_PLAYER_REVIVED": 6,
            "RAID_SKILL": 7
          }
        },
        "RaidEvent": {
          "fields": {
            "type": {
              "type": "RaidEventType",
              "id": 1
            },
            "sourceId": {
              "type": "uint32",
              "id": 2
            },
            "targetId": {
              "type": "uint32",
              "id": 3
            },
            "value": {
              "type": "uint32",
              "id": 4
            },
            "weapon": {
              "type": "string",
              "id": 5
            },
            "angle": {
              "type": "float",
              "id": 6
            },
            "x": {
              "type": "float",
              "id": 7
            },
            "y": {
              "type": "float",
              "id": 8
            },
            "kind": {
              "type": "uint32",
              "id": 9
            }
          }
        },
        "RaidCoop": {
          "fields": {
            "wave": {
              "type": "uint32",
              "id": 1
            },
            "total": {
              "type": "uint32",
              "id": 2
            },
            "left": {
              "type": "uint32",
              "id": 3
            },
            "boss": {
              "type": "bool",
              "id": 4
            },
            "crystalHp": {
              "type": "uint32",
              "id": 5
            },
            "crystalMax": {
              "type": "uint32",
              "id": 6
            },
            "crystalX": {
              "type": "float",
              "id": 7
            },
            "crystalY": {
              "type": "float",
              "id": 8
            },
            "rest": {
              "type": "float",
              "id": 9
            },
            "won": {
              "type": "bool",
              "id": 10
            }
          }
        },
        "S_GameWorld": {
          "fields": {
            "statusCode": {
              "type": "StatusCode",
              "id": 1
            },
            "full": {
              "type": "bool",
              "id": 2
            },
            "self": {
              "type": "RaidSelf",
              "id": 3
            },
            "players": {
              "rule": "repeated",
              "type": "RaidPlayer",
              "id": 4
            },
            "removedPlayers": {
              "rule": "repeated",
              "type": "uint32",
              "id": 5
            },
            "map": {
              "type": "MapData",
              "id": 6
            },
            "tick": {
              "type": "uint32",
              "id": 7
            },
            "enemies": {
              "rule": "repeated",
              "type": "RaidEnemy",
              "id": 8
            },
            "removedEnemies": {
              "rule": "repeated",
              "type": "uint32",
              "id": 9
            },
            "shots": {
              "rule": "repeated",
              "type": "RaidShot",
              "id": 10
            },
            "endedShots": {
              "rule": "repeated",
              "type": "uint32",
              "id": 11
            },
            "events": {
              "rule": "repeated",
              "type": "RaidEvent",
              "id": 12
            },
            "over": {
              "type": "bool",
              "id": 13
            },
            "kills": {
              "type": "uint32",
              "id": 14
            },
            "coop": {
              "type": "RaidCoop",
              "id": 15
            }
          }
        },
        "ChatType": {
          "values": {
            "CHAT_UNKNOWN": 0,
            "CHAT_LOBBY": 1,
            "CHAT_ROOM": 2,
            "CHAT_NOTICE": 3
          }
        },
        "C_ChatPacket": {
          "fields": {
            "statusCode": {
              "type": "int32",
              "id": 1
            },
            "chatType": {
              "type": "ChatType",
              "id": 2
            },
            "userInfo": {
              "type": "UserInfo",
              "id": 3
            },
            "message": {
              "type": "string",
              "id": 4
            }
          }
        },
        "S_ChatPacket": {
          "fields": {
            "statusCode": {
              "type": "int32",
              "id": 1
            }
          }
        },
        "C_ChatWhisper": {
          "fields": {
            "userInfo": {
              "type": "UserInfo",
              "id": 1
            },
            "targetInfo": {
              "type": "UserInfo",
              "id": 2
            }
          }
        },
        "S_ChatWhisper": {
          "fields": {
            "statusCode": {
              "type": "int32",
              "id": 1
            }
          }
        }
      }
    }
  }
};
