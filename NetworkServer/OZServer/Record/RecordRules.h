#pragma once
#include <cstdint>
#include "proto/RecordPacket.pb.h"

// 웹게임 기록 규칙. 판정은 브라우저라 서버는 상한만 검사(값 조작 가능 — 알려진 한계)
// 상한: 사용자 결정 2026-12-17(생존 10일, 협동 30웨이브)
constexpr uint32_t RECORD_MAX_SURVIVAL_DAYS = 10;
constexpr uint32_t RECORD_MAX_COOP_WAVE     = 30;
constexpr uint32_t RANKING_SIZE             = 10;   // 순위표 상위 인원
constexpr size_t   RECORD_MODE_SLOTS        = 3;    // RecordMode 값으로 바로 인덱싱(0은 미사용)

// 모드별 상한. 알 수 없는 모드면 0
inline uint32_t RecordMaxValue(protobuf::RecordMode mode)
{
    switch (mode) {
    case protobuf::RECORD_SURVIVAL_DAYS: return RECORD_MAX_SURVIVAL_DAYS;
    case protobuf::RECORD_COOP_WAVE:     return RECORD_MAX_COOP_WAVE;
    default:                             return 0;
    }
}

inline bool IsValidRecordMode(protobuf::RecordMode mode) { return RecordMaxValue(mode) > 0; }

inline bool IsValidRecord(protobuf::RecordMode mode, uint32_t value)
{
    return value >= 1 && value <= RecordMaxValue(mode);
}
