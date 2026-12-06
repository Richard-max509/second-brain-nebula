cmake_minimum_required(VERSION 3.16)
project(nebula C)

set(CMAKE_C_STANDARD 17)
set(CMAKE_C_STANDARD_REQUIRED ON)

file(GLOB NEBULA_SOURCES CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/src/*.c")

add_executable(nebula ${NEBULA_SOURCES})
target_include_directories(nebula PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/src")

if(NOT MSVC)
    target_link_libraries(nebula PRIVATE m)
    target_compile_options(nebula PRIVATE -Wall -Wextra)
endif()
