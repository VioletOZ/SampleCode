#include "stdafx.h"
#include "Record/RecordManager.h"
#include "Session/Session.h"
#include "Data/RecordTable.h"
#include "Common/Log.h"

void RecordManager::HandleSubmit(SessionPtr session, const protobuf::C_RecordSubmit& request)
{
    const protobuf::RecordMode mode = request.mode();
    if (!IsValidRecord(mode, request.value())) {
        protobuf::S_RecordSubmit response;
        response.set_status_code(protobuf::ERR_INVALID_ARGUMENT);
        response.set_mode(mode);
        session->SendPacket(PacketUtils::Serialize(protobuf::RECORD_SUBMIT, response));
        return;
    }

    ++_inflight;
    _job_queue.Push({
        [this, session, user_id = session->GetDbUserId(), nickname = session->GetUserName(), mode, value = request.value()]
        (mysqlx::Session& db) mutable {
            protobuf::S_RecordSubmit response;
            response.set_mode(mode);
            try {
                RecordTable records(db);
                response.set_best(records.Submit(user_id, mode, value));
                response.set_rank(records.RankOf(mode, response.best()));
                response.set_status_code(protobuf::OK);
            }
            catch (const std::exception& e) {
                LogError("RecordManager: submit failed: ", e.what());
                response.set_status_code(protobuf::ERR_UNKNOWN);
            }
            _result_queue.Push({ [this, session, user_id, nickname = std::move(nickname), response = std::move(response)]() mutable {
                --_inflight;
                if (response.status_code() == protobuf::OK) _ranks.Update(response.mode(), user_id, std::move(nickname), response.best());
                if (!session->IsDisconnected()) session->SendPacket(PacketUtils::Serialize(protobuf::RECORD_SUBMIT, response));
            } });
        }
    });
}

void RecordManager::HandleRanking(SessionPtr session, const protobuf::C_RecordRanking& request)
{
    const protobuf::RecordMode mode = request.mode();
    if (!IsValidRecordMode(mode)) {
        SendRanking(session, mode, protobuf::ERR_INVALID_ARGUMENT, {});
        return;
    }
    const int64_t user_id = session->GetDbUserId();
    if (!_ranks.IsFresh(mode)) {
        RankingFromDb(session, mode, user_id);
        return;
    }
    ++_inflight;
    _ranks.Get(mode, user_id, RANKING_SIZE, [this, session, mode, user_id](std::optional<RankingView> view) {
        --_inflight;
        if (!view) RankingFromDb(session, mode, user_id);   // 준비 안 됨/Redis 오류
        else if (!session->IsDisconnected()) SendRanking(session, mode, protobuf::OK, *view);
    });
}

void RecordManager::RankingFromDb(const SessionPtr& session, int mode, int64_t user_id)
{
    const bool rebuild = _ranks.BeginRebuild(mode);   // 이미 재구성 중이면 응답만
    ++_inflight;
    _job_queue.Push({
        [this, session, mode, user_id, rebuild](mysqlx::Session& db) {
            RankingView view;
            std::vector<RecordRow> all;
            protobuf::StatusCode code = protobuf::OK;
            try {
                RecordTable records(db);
                view = records.Ranking(mode, user_id, RANKING_SIZE);
                if (rebuild) all = records.All(mode);
            }
            catch (const std::exception& e) {
                LogError("RecordManager: ranking query failed: ", e.what());
                code = protobuf::ERR_UNKNOWN;
            }
            _result_queue.Push({ [this, session, mode, rebuild, code, view = std::move(view), all = std::move(all)]() mutable {
                --_inflight;
                if (rebuild) {
                    if (code == protobuf::OK) _ranks.Rebuild(mode, std::move(all));
                    else _ranks.CancelRebuild(mode);
                }
                if (!session->IsDisconnected()) SendRanking(session, static_cast<protobuf::RecordMode>(mode), code, view);
            } });
        }
    });
}

void RecordManager::SendRanking(const SessionPtr& session, protobuf::RecordMode mode, protobuf::StatusCode code, const RankingView& view)
{
    protobuf::S_RecordRanking response;
    response.set_status_code(code);
    response.set_mode(mode);
    response.set_my_best(view.my_best);
    response.set_my_rank(view.my_rank);
    uint32_t rank = 0;
    for (size_t i = 0; i < view.top.size(); ++i) {   // 같은 기록은 같은 순위(나보다 높은 기록 수 + 1)
        if (i == 0 || view.top[i].value != view.top[i - 1].value) rank = static_cast<uint32_t>(i) + 1;
        protobuf::RankEntry* entry = response.add_entries();
        entry->set_rank(rank);
        entry->set_nickname(view.top[i].nickname);
        entry->set_value(view.top[i].value);
    }
    session->SendPacket(PacketUtils::Serialize(protobuf::RECORD_RANKING, response));
}
