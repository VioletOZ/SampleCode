#include "stdafx.h"
#include "Room/Room.h"
#include "Network/ResponseUtils.h"
#include <ranges>

void Room::Join(SessionPtr session)
{
    const uint32_t player_id = ++_next_player_id;
    _members.emplace(session, player_id);
    if (IsWebMatch()) _match.AddPlayer(player_id, session->GetJob());
    else _game.AddPlayer(player_id, session->GetUserName());
    session->SetCurrentRoomId(_id);
    session->SetState(SessionState::InRoom);

    protobuf::C_ChatPacket notice;
    notice.set_chat_type(protobuf::CHAT_NOTICE);
    notice.mutable_user_info()->set_name(session->GetUserName());
    notice.set_message("User " + session->GetUserName() + " joined the room");

    Broadcast(PacketUtils::Serialize(protobuf::CHAT_MESSAGE, notice));
    LogDebug("User ", session->GetUserName(), " joined room ", _id);
}

bool Room::Leave(SessionPtr session_ptr)
{
    auto it = _members.find(session_ptr);
    if (it == _members.end()) {
        LogDebug("User ", session_ptr->GetSessionId(), " is not in room ", _id);
        return false;
	}
    auto session = it->first;

    if (IsWebMatch()) {
        _match.RemovePlayer(it->second);
        LeaveRaid(it->second);
    }
    else _game.RemovePlayer(it->second);   // 진행 중이면 남은 인원에게 다음 스냅샷으로 알림, 인원 부족 시 다음 틱에 결과
    _members.erase(it);
    session->SetCurrentRoomId(0);
    session->SetState(SessionState::Lobby);

    protobuf::C_ChatPacket notice;
    notice.set_chat_type(protobuf::CHAT_NOTICE);
    notice.mutable_user_info()->set_name(session->GetUserName());
    notice.set_message("User " + session->GetUserName() + " left the room");

    Broadcast(PacketUtils::Serialize(protobuf::CHAT_MESSAGE, notice));
    LogDebug("User ", session->GetUserName(), " left room ", _id);

    return true;
}

void Room::Broadcast(std::string message)
{
    auto shared_msg = std::make_shared<const std::string>(std::move(message));
    for (const auto& [session, player_id] : _members) {   // 참조로 순회: 멤버마다 shared_ptr 참조 카운트 증감(atomic) 없음
        session->SendPacket(shared_msg);
    }
}

std::string Room::UpdateGame(std::chrono::steady_clock::time_point now)
{
    if (IsWebMatch() || !_game.Update(now)) return {};

    // 진행 중에만 InGame(이동 허용) — 패킷 허용 여부는 GameLoop 등록의 허용 상태로 판정
    const SessionState state = (_game.GetPhase() == protobuf::GAME_PLAYING) ? SessionState::InGame : SessionState::InRoom;
    for (const auto& [session, player_id] : _members) session->SetState(state);

    protobuf::S_GameState message;
    _game.BuildState(now, message);
    return PacketUtils::Serialize(protobuf::GAME_STATE, message);
}

protobuf::StatusCode Room::SetReady(const SessionPtr& session, bool ready)
{
    const uint32_t player_id = GetPlayerId(session);
    return IsWebMatch() ? _match.SetReady(player_id, ready) : _game.SetReady(player_id, ready);
}

protobuf::StatusCode Room::SetJob(const SessionPtr& session, protobuf::RoomJob job)
{
    return IsWebMatch() ? _match.SetJob(GetPlayerId(session), job) : protobuf::ERR_INVALID_STATE;
}

protobuf::StatusCode Room::StartMatch(const SessionPtr& session, const RaidData* data)
{
    if (!IsWebMatch() || !data) return protobuf::ERR_INVALID_STATE;
    const protobuf::StatusCode status = _match.Start(GetPlayerId(session));
    if (status != protobuf::OK) return status;
    const auto now = std::chrono::steady_clock::now();
    _raid = std::make_unique<RaidGame>(*data, _mode, std::random_device{}());
    for (const auto& [member, player_id] : _members) {
        _raid->AddPlayer(player_id, member->GetUserName(), now, _match.GetMembers().at(player_id).job);
        member->SetState(SessionState::InGame);
    }
    return protobuf::OK;
}

protobuf::StatusCode Room::FinishMatch(const SessionPtr& session)
{
    const protobuf::StatusCode status = _match.Finish(GetPlayerId(session));   // 코인 방이면 참가자가 없어 ERR_INVALID_STATE
    if (status != protobuf::OK) return status;
    session->SetState(SessionState::InRoom);
    LeaveRaid(GetPlayerId(session));
    return protobuf::OK;
}

void Room::LeaveRaid(uint32_t player_id)
{
    if (!_raid) return;
    _raid->RemovePlayer(player_id);
    if (_raid->GetPlayerCount() == 0) _raid.reset();
}

protobuf::StatusCode Room::ApplyRaidInput(const SessionPtr& session, const protobuf::C_GameInput& input, std::chrono::steady_clock::time_point now)
{
    return _raid ? _raid->ApplyInput(GetPlayerId(session), input, now) : protobuf::ERR_INVALID_STATE;
}

bool Room::UpdateRaid()
{
    if (!_raid || !_raid->Update()) return false;
    for (const auto& [session, player_id] : _members) {
        protobuf::S_GameWorld world;
        if (_raid->BuildWorld(player_id, world)) session->SendPacket(PacketUtils::Serialize(protobuf::GAME_WORLD, world));
    }
    _raid->FinishSend();
    if (!_raid->IsOver()) return false;

    _raid.reset();
    for (const auto& [session, player_id] : _members) {
        if (_match.Finish(player_id) == protobuf::OK) session->SetState(SessionState::InRoom);
    }
    return true;
}

void Room::FillInfo(protobuf::RoomInfo& info) const
{
    info.set_room_id(_id);
    info.set_room_name(_name);
    info.set_mode(_mode);
}

std::string Room::SerializeInfo() const
{
    protobuf::S_RoomInfo response;
    response.set_status_code(protobuf::OK);
    FillInfo(*response.mutable_room_info());
    AppendUserNames(std::views::keys(_members), response);
    if (IsWebMatch()) {
        std::map<uint32_t, const Session*> by_id;   // 들어온 순
        for (const auto& [session, player_id] : _members) by_id.emplace(player_id, session.get());
        for (const auto& [player_id, state] : _match.GetMembers()) {
            protobuf::RoomMember* member = response.add_members();
            member->set_name(by_id.at(player_id)->GetUserName());
            member->set_host(player_id == _match.GetHostId());
            member->set_ready(state.ready);
            member->set_playing(state.playing);
            member->set_job(state.job);
        }
    }
    return PacketUtils::Serialize(protobuf::ROOM_USER_LIST, response);
}

std::string Room::TakeSnapshot()
{
    if (_game.GetPhase() != protobuf::GAME_PLAYING) {
        _tick = 0;
        return {};
    }
    protobuf::S_GameSnapshot snapshot;
    if (++_tick % GAME_SNAPSHOT_EVERY_TICKS != 0 || !_game.BuildSnapshot(snapshot)) return {};
    return PacketUtils::Serialize(protobuf::GAME_SNAPSHOT, snapshot);
}
