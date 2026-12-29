// ServerTest - OZServer 단위 테스트 진입점 (Google Test)
// 실행: Visual Studio 테스트 탐색기 또는 ServerTest.exe 직접 실행
//       (동시성 테스트 반복 예: ServerTest.exe --gtest_filter=*Concurrency* --gtest_repeat=100)
#include <gtest/gtest.h>
#include <google/protobuf/message_lite.h>

int main(int argc, char** argv)
{
    ::testing::InitGoogleTest(&argc, argv);
    const int result = RUN_ALL_TESTS();
    google::protobuf::ShutdownProtobufLibrary();
    return result;
}
