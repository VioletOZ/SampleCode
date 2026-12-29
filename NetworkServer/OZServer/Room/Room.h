#pragma once
#include "stdafx.h"
#include "Session/Session.h"
#include "Room/RoomGame.h"
#include "Room/WebMatch.h"
#include "Raid/RaidGame.h"
#include "proto/RoomPacket.pb.h"

typedef std::shared_ptr<Session> SessionPtr;

class Room {
public:
    Room(uint32_t id, const std::string& name, protobuf::RoomMode mode) : _id(id), _name(name), _mode(mode), _game(id)
    {
    }

    void Join(SessionPtr session);
    bool Leave(SessionPtr session);
	void Broadcast(std::string message);
    // 매 틱(GameLoop): 게임 진행. 단계 전환·인원/준비 수 변화가 있으면 세션 상태(InRoom/InGame)를 맞추고
    // 방 전원에게 보낼 S_GameState 패킷을 반환(없으면 빈 문자열)
    std::string UpdateGame(std::chrono::steady_clock::time_point now);
    // 진행 중 GAME_SNAPSHOT_EVERY_TICKS마다 바뀐 것만 담은 S_GameSnapshot 패킷(보낼 것이 없으면 빈 문자열)
    std::string TakeSnapshot();

    RoomGame& GetGame() { return _game; }
    // 준비/취소: 코인 방은 RoomGame, 웹게임 방은 WebMatch가 판정
    protobuf::StatusCode SetReady(const SessionPtr& session, bool ready);
    protobuf::StatusCode SetJob(const SessionPtr& session, protobuf::RoomJob job);   // 웹게임 방만
    // 웹게임 방 시작/끝. 성공하면 세션 상태(InGame/InRoom)를 맞춤
    protobuf::StatusCode StartMatch(const SessionPtr& session, const RaidData* data);   // data가 없으면(수치 파일을 읽지 않은 서버) 시작할 수 없음
    protobuf::StatusCode FinishMatch(const SessionPtr& session);
    // 웹게임 진행 중 입력 적용 / 매 틱 진행 후 참가자마다 상태(S_GameWorld) 전송
    protobuf::StatusCode ApplyRaidInput(const SessionPtr& session, const protobuf::C_GameInput& input, std::chrono::steady_clock::time_point now);
    bool UpdateRaid();   // 전원이 쓰러져 이번 틱에 끝났으면 true(전원 대기로 돌아감)
    // 방 정보 + 참가자 목록(S_RoomInfo) 패킷. 웹게임 방이면 방장·준비·진행 상태 포함
    std::string SerializeInfo() const;
    void FillInfo(protobuf::RoomInfo& info) const;

    // 멤버의 게임 player_id(1부터). 멤버가 아니면 0 -> RoomGame이 없는 플레이어로 거부
    uint32_t GetPlayerId(const SessionPtr& session) const {
        auto it = _members.find(session);
        return (it != _members.end()) ? it->second : 0;
    }

    bool IsFull() const { return _members.size() >= (IsWebMatch() ? WEB_ROOM_CAPACITY : ROOM_CAPACITY); }
    bool IsJoinable() const { return _game.IsJoinable() && !_match.IsPlaying(); }   // 카운트다운/진행 중이면 false
    bool IsWebMatch() const { return _mode != protobuf::ROOM_COIN; }

    uint32_t GetRoomId() const         { return _id; }
    const std::string& GetRoomName() const { return _name; }
    size_t GetMemberCount() const           { return _members.size(); }
    // 멤버 -> 게임 player_id(읽기 전용, 복사 없음). GameLoop 스레드에서 그 호출 안에서만 사용
    const std::map<SessionPtr, uint32_t>& GetMembers() const { return _members; }

private:
    void LeaveRaid(uint32_t player_id);   // 모두 나가거나 끝나면 판을 없앰

    // _members를 포함한 모든 Room 상태는 GameLoop 스레드에서만 접근(입장/퇴장/브로드캐스트/조회 모두 큐 경유) -> 락 불필요
    uint32_t _id;
    std::string _name;
    protobuf::RoomMode _mode;
    std::map<SessionPtr, uint32_t> _members;   // 멤버 -> 입장 때 발급한 게임 player_id
    RoomGame _game;                            // 게임 규칙(시드 = 방 번호). 코인 방에서만 씀
    WebMatch _match;                           // 웹게임 방의 방장·준비·진행 상태
    std::unique_ptr<RaidGame> _raid;           // 웹게임 방의 진행 중인 판(대기 중이면 없음)
    uint32_t _next_player_id = 0;
    uint32_t _tick = 0;                        // 진행 중 틱 수(스냅샷 주기)
};
