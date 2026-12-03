#pragma once
#include <array>
#include <cmath>
#include <cstdint>
#include <string>
#include <string_view>
#include <vector>
#include "Room/GameRules.h"

// 방 게임 격자 맵(30×30). 칸 (cx, cy) = x∈[cx, cx+1), y∈[cy, cy+1). 위치는 실수 좌표, 벽은 칸 단위.
// 모든 방이 같은 맵을 읽기 전용으로 쓴다(Default). 검증: ServerTest/RoomGameTest.cpp
class GameMap {
public:
    static constexpr int SIZE = 30;
    static_assert(SIZE == static_cast<int>(GAME_MAP_SIZE));

    struct Cell {
        int x;
        int y;
    };

    // 플레이어 시작 칸(player_id 순으로 배정): 대각선 모서리부터, 그다음 가장자리
    static constexpr std::array<Cell, ROOM_CAPACITY> PLAYER_STARTS{ {
        { 0, 0 }, { 29, 29 }, { 29, 0 }, { 0, 29 }, { 14, 0 }, { 15, 29 }, { 0, 14 }, { 29, 15 }, { 7, 0 }, { 22, 29 },
    } };

    // 몬스터가 나오는 중앙 칸: (13, 13) ~ (16, 16)
    static constexpr Cell MONSTER_SPAWN_MIN{ 13, 13 };
    static constexpr int  MONSTER_SPAWN_SIZE = 4;

    static constexpr uint16_t UNREACHABLE = UINT16_MAX;

    static const GameMap& Default()
    {
        static const GameMap map(LAYOUT);
        return map;
    }

    // 맵 밖도 벽으로 본다
    bool IsWall(int cx, int cy) const
    {
        return cx < 0 || cy < 0 || cx >= SIZE || cy >= SIZE || _cells[cy * SIZE + cx] != 0;
    }

    // 맵 안(0 이상 SIZE 미만)이고 벽이 아닌지. 정수로 바꾸기 전에 범위를 먼저 봐서 NaN·아주 큰 값도 안전하게 거부
    bool IsOpen(float x, float y) const
    {
        return x >= 0.0f && y >= 0.0f && x < SIZE && y < SIZE && !IsWall(static_cast<int>(x), static_cast<int>(y));
    }

    // from -> to 선분이 지나는 칸이 모두 빈칸인지(격자 순회). 칸 모서리를 정확히 지나면 양옆 칸도 빈칸이어야 함.
    // 끝점만 보면 벽을 건너뛸 수 있어서 경로 전체를 본다
    bool IsPathOpen(float x0, float y0, float x1, float y1) const
    {
        if (!IsOpen(x0, y0) || !IsOpen(x1, y1)) return false;
        int cx = static_cast<int>(std::floor(x0));
        int cy = static_cast<int>(std::floor(y0));
        const int ex = static_cast<int>(std::floor(x1));
        const int ey = static_cast<int>(std::floor(y1));

        const float dx = x1 - x0;
        const float dy = y1 - y0;
        const int sx = dx > 0 ? 1 : -1;
        const int sy = dy > 0 ? 1 : -1;
        // 다음 세로/가로 칸 경계까지의 진행 비율(t), 칸 하나를 지날 때 늘어나는 t
        const float step_x = dx != 0 ? 1.0f / std::abs(dx) : INFINITY;
        const float step_y = dy != 0 ? 1.0f / std::abs(dy) : INFINITY;
        float tx = dx > 0 ? (cx + 1 - x0) * step_x : dx < 0 ? (x0 - cx) * step_x : INFINITY;
        float ty = dy > 0 ? (cy + 1 - y0) * step_y : dy < 0 ? (y0 - cy) * step_y : INFINITY;

        for (int left = std::abs(ex - cx) + std::abs(ey - cy); left > 0; --left) {
            if (tx < ty) {
                cx += sx;
                tx += step_x;
            }
            else if (ty < tx) {
                cy += sy;
                ty += step_y;
            }
            else {
                if (IsWall(cx + sx, cy) || IsWall(cx, cy + sy)) return false;
                cx += sx;
                cy += sy;
                tx += step_x;
                ty += step_y;
                --left;
            }
            if (IsWall(cx, cy)) return false;
        }
        return true;
    }

    // 위치가 있는 칸. 맵 안 좌표만(플레이어·몬스터 위치는 항상 맵 안)
    static Cell CellAt(float x, float y) { return { static_cast<int>(x), static_cast<int>(y) }; }

    // 거리 지도: sources 칸들에서 상하좌우로 몇 걸음인지(BFS, 몬스터 길찾기 — 방마다 한 번에 계산). 벽·갈 수 없는 칸은 UNREACHABLE.
    // out·queue는 호출자가 재사용(매 틱 할당하지 않음)
    void FillDistances(const std::vector<Cell>& sources, std::vector<uint16_t>& out, std::vector<int>& queue) const
    {
        out.assign(SIZE * SIZE, UNREACHABLE);
        queue.clear();
        for (const Cell& cell : sources) {
            if (IsWall(cell.x, cell.y) || out[cell.y * SIZE + cell.x] == 0) continue;
            out[cell.y * SIZE + cell.x] = 0;
            queue.push_back(cell.y * SIZE + cell.x);
        }
        for (size_t head = 0; head < queue.size(); ++head) {
            const int cur = queue[head];
            for (const Cell& next : Neighbors({ cur % SIZE, cur / SIZE })) {
                if (IsWall(next.x, next.y) || out[next.y * SIZE + next.x] != UNREACHABLE) continue;
                out[next.y * SIZE + next.x] = static_cast<uint16_t>(out[cur] + 1);
                queue.push_back(next.y * SIZE + next.x);
            }
        }
    }

    // from의 이웃 칸 중 거리 지도 값이 가장 작은 칸(from보다 작아야 함, 없으면 from)
    Cell Downhill(Cell from, const std::vector<uint16_t>& distances) const
    {
        Cell best = from;
        for (const Cell& next : Neighbors(from)) {
            if (IsWall(next.x, next.y)) continue;
            if (distances[next.y * SIZE + next.x] < distances[best.y * SIZE + best.x]) best = next;
        }
        return best;
    }

    // 행 순서로 칸마다 1바이트(0 빈칸, 1 벽) — 전체 스냅샷으로 클라이언트에 보냄
    const std::string& GetCells() const { return _cells; }
    const std::vector<Cell>& GetOpenCells() const { return _open_cells; }

private:
    static std::array<Cell, 4> Neighbors(Cell c) { return { { { c.x - 1, c.y }, { c.x + 1, c.y }, { c.x, c.y - 1 }, { c.x, c.y + 1 } } }; }

    // '#' 벽, '.' 빈칸. 상하좌우 대칭, 모든 빈칸이 이어져 있음(테스트로 확인)
    static constexpr std::array<std::string_view, SIZE> LAYOUT{ {
        "..............................",
        "..............................",
        ".........#..........#.........",
        "...####..#..........#..####...",
        "...#.....#..........#.....#...",
        "...#.....#..##..##..#.....#...",
        "...#.....#..........#.....#...",
        "..............................",
        "..............................",
        "..........##......##..........",
        "...####...##......##...####...",
        "..............................",
        "..............................",
        "......#................#......",
        "......#................#......",
        "......#................#......",
        "......#................#......",
        "..............................",
        "..............................",
        "...####...##......##...####...",
        "..........##......##..........",
        "..............................",
        "..............................",
        "...#.....#..........#.....#...",
        "...#.....#..##..##..#.....#...",
        "...#.....#..........#.....#...",
        "...####..#..........#..####...",
        ".........#..........#.........",
        "..............................",
        "..............................",
    } };

    explicit GameMap(const std::array<std::string_view, SIZE>& layout) : _cells(SIZE * SIZE, '\0')
    {
        for (int cy = 0; cy < SIZE; ++cy) {
            for (int cx = 0; cx < SIZE; ++cx) {
                const bool wall = layout[cy][cx] == '#';
                _cells[cy * SIZE + cx] = wall ? 1 : 0;
                if (!wall) _open_cells.push_back({ cx, cy });
            }
        }
    }

    std::string       _cells;
    std::vector<Cell> _open_cells;   // 코인 생성 위치 후보
};
