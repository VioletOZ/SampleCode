#pragma once
#include "stdafx.h"
#include "Session/Session.h"
#include "Room/RoomManager.h"
#include "Message/MessageQueue.h"
#include "Network/ConnectionLimiter.h"
#include "Lobby/LobbyManager.h"

class SessionManager;

class Server {
public:
    Server(boost::asio::io_context& io_context, SessionManager& session_manager, LobbyManager& lobby);

    // 포트를 열고(bind/listen) accept 시작. ws_port가 0이 아니면 브라우저용 WebSocket 포트도 연다.
    // 어느 포트든 이미 사용 중(다른 서버 실행 중 등)이면 오류 로그 후 false
    // web_root가 비어 있지 않으면 WS 포트로 들어온 일반 HTTP 요청에 그 폴더의 웹게임 파일을 돌려준다
    bool Start(uint16_t port, uint16_t ws_port = 0, const std::string& web_root = {});

    MessageQueue& GetMessageQueue() { return _message_queue; }
    RoomManager&  GetRoomManager()  { return _room_manager; }
    ConnectionLimiter& GetConnectionLimiter() { return _connection_limiter; }

    // 종료 1단계: 신규 접속만 차단(기존 세션 유지). 어느 스레드에서 호출해도 acceptor strand로 넘겨 처리
    void StopAccepting();
    // 종료 마지막 단계: 신규 접속 차단 + 모든 세션 종료(중복 호출 안전)
    void Stop();

private:
    // 포트 1개의 accept 상태. TCP / WS 두 개가 같은 accept 코드를 쓴다(모두 _strand에서만 사용)
    struct Listener {
        Listener(boost::asio::strand<boost::asio::io_context::executor_type>& strand, bool websocket)
            : acceptor(strand), retry_timer(strand), websocket(websocket) {}
        boost::asio::ip::tcp::acceptor acceptor;
        boost::asio::steady_timer retry_timer;
        const bool websocket;
    };

    bool Listen(Listener& listener, uint16_t port);
    void StartAccept(Listener& listener);
    void HandleAccept(Listener& listener, SessionPtr session, const boost::system::error_code& error);
    // 동시 접속 상한 확인 후 주소 기록. 넘으면 응답 없이 소켓을 닫고 false
    bool AdmitConnection(const SessionPtr& session);
    void StopAcceptingOnStrand();
    void RetryAcceptLater(Listener& listener, const boost::system::error_code& error);

    // accept 오류(소켓/핸들 고갈 등)가 나면 이 간격 뒤에 재시도(즉시 재시도로 CPU를 헛쓰지 않도록)
    static constexpr auto ACCEPT_RETRY_DELAY = std::chrono::seconds(5);

    boost::asio::io_context& _io_context;
    // accept 루프와 Stop()이 서로 다른 I/O 스레드에서 acceptor를 동시에 만지지 않도록 전용 strand 위에 생성
    boost::asio::strand<boost::asio::io_context::executor_type> _strand;
    Listener _tcp_listener;
    Listener _ws_listener;   // ws_port가 0이면 열지 않음
    std::shared_ptr<const std::filesystem::path> _web_root;   // Start 이후 불변(WS 세션이 공유)

    bool _stopping = false;  // _strand에서만 접근

    MessageQueue _message_queue;
    ConnectionLimiter _connection_limiter{ MAX_SESSIONS, MAX_SESSIONS_PER_IP };   // 세션(I/O 스레드)이 해제 시 참조
    RoomManager  _room_manager;
    SessionManager& _session_manager;

};
