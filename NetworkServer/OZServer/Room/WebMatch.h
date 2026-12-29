#pragma once
#include <algorithm>
#include <cstdint>
#include <map>
#include "proto/Common.pb.h"
#include "proto/RoomPacket.pb.h"

// 웹게임 방의 방장·준비·시작 규칙 — 소켓/세션을 모르는 순수 로직(단위 테스트: ServerTest/WebMatchTest.cpp).
// 방장 = 남은 사람 중 가장 먼저 들어온 사람(player_id는 입장 순으로 커짐). Room이 소유하고 GameLoop 스레드에서만 호출
class WebMatch {
public:
    struct Member {
        bool ready = false;
        bool playing = false;
        protobuf::RoomJob job = protobuf::JOB_SWORDSMAN;
    };

    void AddPlayer(uint32_t player_id, protobuf::RoomJob job = protobuf::JOB_SWORDSMAN) { _members.try_emplace(player_id, Member{ .job = job }); }

    void RemovePlayer(uint32_t player_id)
    {
        const bool was_playing = IsPlaying();
        _members.erase(player_id);
        if (was_playing) ResetIfFinished();
    }

    uint32_t GetHostId() const { return _members.empty() ? 0 : _members.begin()->first; }
    bool IsPlaying() const
    {
        return std::any_of(_members.begin(), _members.end(), [](const auto& m) { return m.second.playing; });
    }
    const std::map<uint32_t, Member>& GetMembers() const { return _members; }

    // 방장은 준비가 필요 없음(시작을 누름)
    protobuf::StatusCode SetReady(uint32_t player_id, bool ready)
    {
        auto it = _members.find(player_id);
        if (it == _members.end() || player_id == GetHostId() || IsPlaying()) return protobuf::ERR_INVALID_STATE;
        it->second.ready = ready;
        return protobuf::OK;
    }

    // 직업은 판이 진행 중이 아닐 때만 바꿈(준비한 뒤에도 가능)
    protobuf::StatusCode SetJob(uint32_t player_id, protobuf::RoomJob job)
    {
        if (!protobuf::RoomJob_IsValid(job)) return protobuf::ERR_INVALID_ARGUMENT;
        auto it = _members.find(player_id);
        if (it == _members.end() || IsPlaying()) return protobuf::ERR_INVALID_STATE;
        it->second.job = job;
        return protobuf::OK;
    }

    protobuf::StatusCode Start(uint32_t player_id)
    {
        if (!_members.contains(player_id) || IsPlaying()) return protobuf::ERR_INVALID_STATE;
        if (player_id != GetHostId()) return protobuf::ERR_NOT_HOST;
        const bool ready = std::all_of(std::next(_members.begin()), _members.end(), [](const auto& m) { return m.second.ready; });
        if (!ready) return protobuf::ERR_NOT_READY;
        for (auto& [id, member] : _members) member.playing = true;
        return protobuf::OK;
    }

    protobuf::StatusCode Finish(uint32_t player_id)
    {
        auto it = _members.find(player_id);
        if (it == _members.end() || !it->second.playing) return protobuf::ERR_INVALID_STATE;
        it->second.playing = false;
        ResetIfFinished();
        return protobuf::OK;
    }

private:
    void ResetIfFinished()   // 모두 끝나면 다음 판은 다시 준비부터
    {
        if (IsPlaying()) return;
        for (auto& [id, member] : _members) member.ready = false;
    }

    std::map<uint32_t, Member> _members;
};
