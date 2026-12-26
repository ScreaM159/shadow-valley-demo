#!/usr/bin/env python3
"""
Isolated Hidden Win32 Desktop Runner for Godot 4.8 Vulkan Verification (`tools/run_godot_hidden_desktop.py`)
Creates an off-screen Win32 desktop (`CreateDesktopW`) on `WinSta0` without ever calling `SwitchDesktop`,
and spawns Godot 4.8 via `CreateProcessW(lpDesktop=...)` + `CREATE_NO_WINDOW` + redirected stdout/stderr pipes.

Result:
- Full hardware NVIDIA Vulkan Forward+ swapchain & `get_viewport().get_texture().get_image()` screenshot capture!
- STRICTLY ZERO visible window, ZERO taskbar icon, and ZERO focus stealing on the owner's active desktop!

Usage:
  python tools/run_godot_hidden_desktop.py --script res://tools/verify_ch1_2d.gd
"""
from __future__ import annotations

import ctypes
from ctypes import wintypes
import os
import subprocess
import sys
import threading

DEFAULT_GODOT = r"C:\Users\Administrator\Documents\tools\godot4\Godot_v4.8-stable_win64_console.exe"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

GENERIC_ALL = 0x10000000
STARTF_USESHOWWINDOW = 0x00000001
STARTF_USESTDHANDLES = 0x00000100
CREATE_NO_WINDOW = 0x08000000
CREATE_UNICODE_ENVIRONMENT = 0x00000400
HANDLE_FLAG_INHERIT = 0x00000001
INFINITE = 0xFFFFFFFF
SW_SHOWNOACTIVATE = 4


class SECURITY_ATTRIBUTES(ctypes.Structure):
    _fields_ = [
        ("nLength", wintypes.DWORD),
        ("lpSecurityDescriptor", wintypes.LPVOID),
        ("bInheritHandle", wintypes.BOOL),
    ]


class STARTUPINFOW(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD),
        ("lpReserved", wintypes.LPWSTR),
        ("lpDesktop", wintypes.LPWSTR),
        ("lpTitle", wintypes.LPWSTR),
        ("dwX", wintypes.DWORD),
        ("dwY", wintypes.DWORD),
        ("dwXSize", wintypes.DWORD),
        ("dwYSize", wintypes.DWORD),
        ("dwXCountChars", wintypes.DWORD),
        ("dwYCountChars", wintypes.DWORD),
        ("dwFillAttribute", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("wShowWindow", wintypes.WORD),
        ("cbReserved2", wintypes.WORD),
        ("lpReserved2", ctypes.POINTER(wintypes.BYTE)),
        ("hStdInput", wintypes.HANDLE),
        ("hStdOutput", wintypes.HANDLE),
        ("hStdError", wintypes.HANDLE),
    ]


class PROCESS_INFORMATION(ctypes.Structure):
    _fields_ = [
        ("hProcess", wintypes.HANDLE),
        ("hThread", wintypes.HANDLE),
        ("dwProcessId", wintypes.DWORD),
        ("dwThreadId", wintypes.DWORD),
    ]


def run_in_hidden_desktop(godot_args: list[str], timeout_sec: int = 420) -> int:
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

    user32.CreateDesktopW.argtypes = [
        wintypes.LPCWSTR,
        wintypes.LPCWSTR,
        wintypes.LPVOID,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.LPVOID,
    ]
    user32.CreateDesktopW.restype = wintypes.HANDLE
    user32.CloseDesktop.argtypes = [wintypes.HANDLE]
    user32.CloseDesktop.restype = wintypes.BOOL

    desktop_name = f"SVHiddenVerify_{os.getpid()}"
    h_desk = user32.CreateDesktopW(desktop_name, None, None, 0, GENERIC_ALL, None)
    if not h_desk:
        err = ctypes.get_last_error()
        raise OSError(f"CreateDesktopW failed with Win32 error {err}")

    # Create inheritable pipe for stdout/stderr capture
    sa = SECURITY_ATTRIBUTES()
    sa.nLength = ctypes.sizeof(SECURITY_ATTRIBUTES)
    sa.lpSecurityDescriptor = None
    sa.bInheritHandle = True

    h_read = wintypes.HANDLE()
    h_write = wintypes.HANDLE()
    if not kernel32.CreatePipe(ctypes.byref(h_read), ctypes.byref(h_write), ctypes.byref(sa), 0):
        user32.CloseDesktop(h_desk)
        raise OSError(f"CreatePipe failed: {ctypes.get_last_error()}")

    # Ensure read end is NOT inherited by child
    kernel32.SetHandleInformation(h_read, HANDLE_FLAG_INHERIT, 0)

    cmd_parts = [DEFAULT_GODOT, "--path", PROJECT_ROOT] + godot_args
    cmd_line = subprocess.list2cmdline(cmd_parts)
    cmd_buf = ctypes.create_unicode_buffer(cmd_line)

    si = STARTUPINFOW()
    si.cb = ctypes.sizeof(STARTUPINFOW)
    si.lpDesktop = desktop_name
    si.dwFlags = STARTF_USESTDHANDLES | STARTF_USESHOWWINDOW
    si.wShowWindow = SW_SHOWNOACTIVATE
    si.hStdInput = kernel32.GetStdHandle(-10)  # STD_INPUT_HANDLE
    si.hStdOutput = h_write
    si.hStdError = h_write

    pi = PROCESS_INFORMATION()

    try:
        ok = kernel32.CreateProcessW(
            None,
            cmd_buf,
            None,
            None,
            True,
            CREATE_NO_WINDOW | CREATE_UNICODE_ENVIRONMENT,
            None,
            PROJECT_ROOT,
            ctypes.byref(si),
            ctypes.byref(pi),
        )
        # Close parent's copy of write handle immediately so reader sees EOF on child exit
        kernel32.CloseHandle(h_write)
        h_write = None

        if not ok:
            err = ctypes.get_last_error()
            raise OSError(f"CreateProcessW on hidden desktop failed with Win32 error {err}")

        chunks: list[bytes] = []

        def _drain_pipe() -> None:
            buf = ctypes.create_string_buffer(4096)
            bytes_read = wintypes.DWORD(0)
            while True:
                success = kernel32.ReadFile(h_read, buf, 4096, ctypes.byref(bytes_read), None)
                if not success or bytes_read.value == 0:
                    break
                chunks.append(buf.raw[: bytes_read.value])

        reader = threading.Thread(target=_drain_pipe, daemon=True)
        reader.start()

        wait_res = kernel32.WaitForSingleObject(pi.hProcess, int(timeout_sec * 1000))
        if wait_res != 0:
            kernel32.TerminateProcess(pi.hProcess, 9)
            reader.join(timeout=3.0)
            partial_text = b"".join(chunks).decode("utf-8", errors="replace")
            if partial_text:
                sys.stdout.write(partial_text)
                sys.stdout.flush()
            raise TimeoutError(f"Hidden-desktop Godot timed out after {timeout_sec}s")

        reader.join(timeout=5.0)
        exit_code = wintypes.DWORD(0)
        kernel32.GetExitCodeProcess(pi.hProcess, ctypes.byref(exit_code))

        output_text = b"".join(chunks).decode("utf-8", errors="replace")
        sys.stdout.write(output_text)
        sys.stdout.flush()
        return int(exit_code.value)
    finally:
        if h_write:
            kernel32.CloseHandle(h_write)
        if h_read:
            kernel32.CloseHandle(h_read)
        if pi.hThread:
            kernel32.CloseHandle(pi.hThread)
        if pi.hProcess:
            kernel32.CloseHandle(pi.hProcess)
        user32.CloseDesktop(h_desk)


def main() -> None:
    args = sys.argv[1:]
    if not args:
        args = ["--script", "res://tools/verify_ch1_2d.gd"]
    rc = run_in_hidden_desktop(args)
    sys.exit(rc)


if __name__ == "__main__":
    main()
