#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <random>
#include <string>
#include <utility>
#include <vector>
#include "Raid/RaidRules.h"

// 웹게임 맵: 생성, 충돌, 이동. 소켓을 모르는 순수 로직(단위 테스트: ServerTest/RaidGameTest.cpp)
class RaidMap {
public:
    enum Tile : char { Floor = 0, Wall = 1, Obstacle = 2, Liquid = 3, Gate = 4 };   // 바닥만 지나갈 수 있음

    // 생존 모드의 작은 방. tier -1 = 열린 방, 0 이상 = 입구 2칸이 막힌 방(클수록 단단함)
    struct Vault {
        int x, y, tier;
        std::array<std::pair<int, int>, 2> entrance;
    };

    static constexpr int SURVIVAL_WIDTH = 194, SURVIVAL_HEIGHT = 146;
    static constexpr int ARENA_WIDTH = 50, ARENA_HEIGHT = 38;

    static RaidMap CreateSurvival(std::mt19937& rng)
    {
        // 드물게 가운데가 나무로 둘러싸여 넓은 곳이 막히면 다시 만듦
        for (int attempt = 0;; ++attempt) {
            RaidMap map(SURVIVAL_WIDTH, SURVIVAL_HEIGHT);
            map.PlaceVaults(rng);
            map.Scatter(rng);
            if (map.FillUnreachable() < SURVIVAL_WIDTH * SURVIVAL_HEIGHT / 50 || attempt == 4) return map;
        }
    }

    static RaidMap CreateArena(std::mt19937& rng)
    {
        RaidMap map(ARENA_WIDTH, ARENA_HEIGHT);
        const int cx = ARENA_WIDTH / 2, cy = ARENA_HEIGHT / 2;
        auto put = [&map](int x, int y, Tile tile) {   // 상하좌우 대칭
            for (int mx : { x, map._width - 1 - x }) for (int my : { y, map._height - 1 - y }) map.Set(mx, my, tile);
        };
        for (int k = 0; k < 10; ++k) {
            const int x = Pick(rng, 4, cx - 6), y = Pick(rng, 4, cy - 5);
            if (std::abs(x - cx) < 7 && std::abs(y - cy) < 6) continue;
            put(x, y, Pick(rng, 0, 9) < 7 ? Obstacle : Wall);
        }
        put(cx - 9, cy - 7, Liquid);
        put(cx - 8, cy - 7, Liquid);
        put(cx - 9, cy - 6, Liquid);
        map.FillUnreachable();
        return map;
    }

    int GetWidth() const { return _width; }
    int GetHeight() const { return _height; }
    const std::string& GetCells() const { return _cells; }
    const std::vector<Vault>& GetVaults() const { return _vaults; }
    char At(int x, int y) const { return Contains(x, y) ? _cells[Index(x, y)] : static_cast<char>(Wall); }

    bool IsBlocked(double x, double y, double radius) const
    {
        const int x0 = ToTile(x - radius), x1 = ToTile(x + radius), y0 = ToTile(y - radius), y1 = ToTile(y + radius);
        for (int ty = y0; ty <= y1; ++ty) {
            for (int tx = x0; tx <= x1; ++tx) if (At(tx, ty) != Floor) return true;
        }
        return false;
    }

    bool BlocksShot(double x, double y) const { const char tile = At(ToTile(x), ToTile(y)); return tile != Floor && tile != Liquid; }
    bool HasLineOfSight(double x0, double y0, double x1, double y1) const
    {
        const int steps = static_cast<int>(std::ceil(std::hypot(x1 - x0, y1 - y0) / 10.0));
        for (int i = 1; i < steps; ++i) if (BlocksShot(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps)) return false;
        return true;
    }

    // 여러 목표에서 시작한 걸음 수 지도(-1 = 갈 수 없음)
    void FillDistances(const std::vector<std::pair<double, double>>& goals, std::vector<int16_t>& distances) const
    {
        distances.assign(_cells.size(), -1);
        std::vector<size_t> queue;
        queue.reserve(_cells.size());
        auto visit = [&](size_t cell, int16_t distance) {
            if (distances[cell] >= 0 || _cells[cell] != Floor) return;
            distances[cell] = distance;
            queue.push_back(cell);
        };
        for (const auto& [x, y] : goals) if (Contains(ToTile(x), ToTile(y))) visit(Index(ToTile(x), ToTile(y)), 0);
        for (size_t head = 0; head < queue.size(); ++head) {
            const size_t at = queue[head];
            for (size_t next : { at + 1, at - 1, at + _width, at - _width }) visit(next, static_cast<int16_t>(distances[at] + 1));   // 바깥이 벽이라 범위를 벗어나지 않음
        }
    }
    int DistanceAt(const std::vector<int16_t>& distances, double x, double y) const { return StepsAt(distances, ToTile(x), ToTile(y)); }
    static std::pair<double, double> TileCenter(double x, double y) { return { (ToTile(x) + 0.5) * RAID_TILE, (ToTile(y) + 0.5) * RAID_TILE }; }

    // 걸음 수가 가장 작은 옆 칸 쪽. 더 가까운 칸이 없으면 fallback
    std::pair<double, double> FlowDirection(const std::vector<int16_t>& distances, double x, double y, std::pair<double, double> fallback) const
    {
        const int tx = ToTile(x), ty = ToTile(y), here = StepsAt(distances, tx, ty);
        int best = here < 0 ? 9999 : here, best_x = 0, best_y = 0;
        for (int dy = -1; dy <= 1; ++dy) {
            for (int dx = -1; dx <= 1; ++dx) {
                const int steps = StepsAt(distances, tx + dx, ty + dy);
                if (steps < 0 || steps >= best) continue;
                if (dx != 0 && dy != 0 && (StepsAt(distances, tx + dx, ty) < 0 || StepsAt(distances, tx, ty + dy) < 0)) continue;   // 모서리 통과 금지
                best = steps;
                best_x = dx;
                best_y = dy;
            }
        }
        if (best_x == 0 && best_y == 0) return fallback;
        const double gx = (tx + best_x + 0.5) * RAID_TILE - x, gy = (ty + best_y + 0.5) * RAID_TILE - y, length = std::max(1.0, std::hypot(gx, gy));
        return { gx / length, gy / length };
    }

    // 3픽셀 이하로 나눠 움직이고, 막힌 축만 멈춤(벽을 따라 미끄러짐). 브라우저 moveEntity와 같은 순서
    void Move(double& x, double& y, double radius, double dx, double dy) const
    {
        const int steps = std::max(1, static_cast<int>(std::ceil(std::max(std::abs(dx), std::abs(dy)) / 3.0)));
        const double sx = dx / steps, sy = dy / steps;
        for (int i = 0; i < steps; ++i) {
            if (!IsBlocked(x + sx, y, radius)) x += sx;
            if (!IsBlocked(x, y + sy, radius)) y += sy;
        }
    }

private:
    RaidMap(int width, int height) : _width(width), _height(height), _cells(static_cast<size_t>(width) * height, static_cast<char>(Floor))
    {
        for (int y = 0; y < height; ++y) {
            for (int x = 0; x < width; ++x) if (!IsInner(x, y)) Set(x, y, Wall);
        }
    }

    static int Pick(std::mt19937& rng, int low, int high) { return std::uniform_int_distribution<int>(low, high)(rng); }
    static int ToTile(double v) { return static_cast<int>(std::floor(v / RAID_TILE)); }
    bool Contains(int x, int y) const { return x >= 0 && y >= 0 && x < _width && y < _height; }
    bool IsInner(int x, int y) const { return x >= 2 && y >= 2 && x < _width - 2 && y < _height - 2; }   // 바깥 두 칸은 벽
    int StepsAt(const std::vector<int16_t>& distances, int x, int y) const { return Contains(x, y) && !distances.empty() ? distances[Index(x, y)] : -1; }
    size_t Index(int x, int y) const { return static_cast<size_t>(y) * _width + x; }
    void Set(int x, int y, Tile tile) { _cells[Index(x, y)] = static_cast<char>(tile); }

    void PlaceVaults(std::mt19937& rng)
    {
        constexpr int SIZE = 8, COUNT = 78, GAP = 11;
        const int cx = _width / 2, cy = _height / 2;
        for (int i = 0; i < 3000 && _vaults.size() < COUNT; ++i) {
            const int x = Pick(rng, 4, _width - 12), y = Pick(rng, 4, _height - 12);
            if (std::abs(x + 3 - cx) < 12 && std::abs(y + 3 - cy) < 10) continue;
            if (std::any_of(_vaults.begin(), _vaults.end(), [x, y](const Vault& v) { return std::abs(v.x - x) < GAP && std::abs(v.y - y) < GAP; })) continue;

            const std::array<std::array<std::pair<int, int>, 2>, 4> sides{ {   // 위, 아래, 왼쪽, 오른쪽
                { { { x + 3, y }, { x + 4, y } } }, { { { x + 3, y + 7 }, { x + 4, y + 7 } } },
                { { { x, y + 3 }, { x, y + 4 } } }, { { { x + 7, y + 3 }, { x + 7, y + 4 } } } } };
            const int roll = Pick(rng, 0, 99);
            const int tier = roll < 18 ? -1 : roll < 54 ? 0 : roll < 80 ? 1 : roll < 94 ? 2 : 3;
            _vaults.push_back({ x, y, tier, sides[Pick(rng, 0, 3)] });

            for (int ty = y; ty < y + SIZE; ++ty) {
                for (int tx = x; tx < x + SIZE; ++tx) Set(tx, ty, (tx == x || ty == y || tx == x + SIZE - 1 || ty == y + SIZE - 1) ? Wall : Floor);
            }
            for (const auto& [ex, ey] : _vaults.back().entrance) Set(ex, ey, tier < 0 ? Floor : Gate);
        }
    }

    // 시작 지점 주변과 작은 방 둘레 2칸은 비워 둠
    bool IsReserved(int x, int y) const
    {
        if (std::abs(x - _width / 2) <= 7 && std::abs(y - _height / 2) <= 6) return true;
        return std::any_of(_vaults.begin(), _vaults.end(), [x, y](const Vault& v) { return x >= v.x - 2 && x <= v.x + 9 && y >= v.y - 2 && y <= v.y + 9; });
    }
    void TryPlace(int x, int y, Tile tile) { if (IsInner(x, y) && At(x, y) == Floor && !IsReserved(x, y)) Set(x, y, tile); }

    void Scatter(std::mt19937& rng)
    {
        for (int k = 0; k < 210; ++k) {   // 나무 군락
            int x = Pick(rng, 3, _width - 4), y = Pick(rng, 3, _height - 4);
            for (int j = Pick(rng, 1, 5); j > 0; --j) {
                TryPlace(x, y, Obstacle);
                x += Pick(rng, -1, 1);
                y += Pick(rng, -1, 1);
            }
        }
        for (int k = 0; k < 48; ++k) {   // 연못
            const int w = Pick(rng, 2, 5), h = Pick(rng, 2, 4), x = Pick(rng, 3, _width - w - 3), y = Pick(rng, 3, _height - h - 3);
            for (int ty = y; ty < y + h; ++ty) for (int tx = x; tx < x + w; ++tx) TryPlace(tx, ty, Liquid);
        }
        for (int k = 0; k < 78; ++k) {   // 바위 벽
            const int length = Pick(rng, 3, 6), x = Pick(rng, 3, _width - 9), y = Pick(rng, 3, _height - 9);
            const bool horizontal = Pick(rng, 0, 1) == 0;
            for (int j = 0; j < length; ++j) TryPlace(horizontal ? x + j : x, horizontal ? y : y + j, Wall);
        }
    }

    // 가운데에서 갈 수 없는 바닥(막힌 입구는 나중에 열리므로 지나갈 수 있다고 봄)을 나무로 채우고 그 칸 수를 반환
    int FillUnreachable()
    {
        std::vector<char> seen(_cells.size(), 0);
        std::vector<size_t> stack{ Index(_width / 2, _height / 2) };
        seen[stack.back()] = 1;
        while (!stack.empty()) {
            const size_t at = stack.back();
            stack.pop_back();
            for (size_t next : { at + 1, at - 1, at + _width, at - _width }) {   // 바깥이 벽이라 범위를 벗어나지 않음
                if (seen[next] || (_cells[next] != Floor && _cells[next] != Gate)) continue;
                seen[next] = 1;
                stack.push_back(next);
            }
        }
        int filled = 0;
        for (size_t i = 0; i < _cells.size(); ++i) {
            if (_cells[i] != Floor || seen[i]) continue;
            _cells[i] = static_cast<char>(Obstacle);
            ++filled;
        }
        return filled;
    }

    int _width, _height;
    std::string _cells;   // 행 순서, 칸마다 1바이트(그대로 전송)
    std::vector<Vault> _vaults;
};
