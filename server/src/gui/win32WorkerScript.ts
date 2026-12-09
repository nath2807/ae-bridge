/**
 * Embedded PowerShell + inline C# Win32 GUI automation worker.
 *
 * Runs as a single persistent child process speaking newline-delimited JSON
 * over stdin/stdout so every capture/input call executes in ~35-75ms with
 * zero external npm or pip dependencies.
 *
 * Safety invariants enforced inside Win32 C#:
 *  1. Per-Monitor DPI Awareness v2 (physical coordinates match 100%, 125%, 150%, 200%+).
 *  2. Visible frame bounds via DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS).
 *  3. Strict AfterFX.exe foreground process lock before EVERY mouse/key event and drag step.
 *  4. Window-bounds clamping (clicks cannot leak outside AfterFX.exe windows/dialogs).
 *  5. Corner kill-switch (cursor <= 4px from (0,0)) + Pause/Esc physical abort key.
 *  6. Guaranteed button/modifier release inside finally blocks.
 */

export const WIN32_GUI_WORKER_PS1 = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding  = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$csharpCode = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class AeWin32Gui
{
    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    private const int SW_RESTORE = 9;
    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;

    private const uint MOUSEEVENTF_MOVE        = 0x0001;
    private const uint MOUSEEVENTF_LEFTDOWN    = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP      = 0x0004;
    private const uint MOUSEEVENTF_RIGHTDOWN   = 0x0008;
    private const uint MOUSEEVENTF_RIGHTUP     = 0x0010;
    private const uint MOUSEEVENTF_MIDDLEDOWN  = 0x0020;
    private const uint MOUSEEVENTF_MIDDLEUP    = 0x0040;
    private const uint MOUSEEVENTF_WHEEL       = 0x0800;
    private const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
    private const uint MOUSEEVENTF_ABSOLUTE    = 0x8000;

    private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    private const uint KEYEVENTF_KEYUP       = 0x0002;
    private const uint KEYEVENTF_UNICODE     = 0x0004;
    private const uint KEYEVENTF_SCANCODE    = 0x0008;

    private const int SM_XVIRTUALSCREEN  = 76;
    private const int SM_YVIRTUALSCREEN  = 77;
    private const int SM_CXVIRTUALSCREEN = 78;
    private const int SM_CYVIRTUALSCREEN = 79;

    private const int VK_ESCAPE = 0x1B;
    private const int VK_PAUSE  = 0x13;

    public static bool FailsafeTripped = false;
    public static string FailsafeReason = "";

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X, Y; }

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT
    {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct InputUnion
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public HARDWAREINPUT hi;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct HARDWAREINPUT
    {
        public uint uMsg;
        public ushort wParamL;
        public ushort wParamH;
    }

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(IntPtr hwnd);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForSystem();

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool BringWindowToTop(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

    [DllImport("user32.dll")]
    private static extern IntPtr GetLastActivePopup(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int nIndex);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")]
    private static extern uint MapVirtualKeyW(uint uCode, uint uMapType);

    public static void InitDpi()
    {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
    }

    public static string GetTitle(IntPtr hwnd)
    {
        var sb = new StringBuilder(512);
        GetWindowText(hwnd, sb, sb.Capacity);
        return sb.ToString();
    }

    public static RECT GetVisibleRect(IntPtr hwnd)
    {
        RECT r;
        int hr = DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT)));
        if (hr != 0 || (r.Right - r.Left) <= 0 || (r.Bottom - r.Top) <= 0)
        {
            GetWindowRect(hwnd, out r);
        }
        return r;
    }

    public static string GetProcessNameForHwnd(IntPtr hwnd, out uint pid)
    {
        pid = 0;
        if (hwnd == IntPtr.Zero) return "";
        GetWindowThreadProcessId(hwnd, out pid);
        if (pid == 0) return "";
        try
        {
            return Process.GetProcessById((int)pid).ProcessName;
        }
        catch
        {
            return "";
        }
    }

    public static bool IsAfterEffectsHwnd(IntPtr hwnd)
    {
        uint pid;
        string name = GetProcessNameForHwnd(hwnd, out pid);
        return name.Equals("AfterFX", StringComparison.OrdinalIgnoreCase);
    }

    public static IntPtr FindMainAeWindow(out uint outPid)
    {
        outPid = 0;
        var aeProcs = Process.GetProcessesByName("AfterFX");
        if (aeProcs == null || aeProcs.Length == 0) return IntPtr.Zero;

        var pidSet = new HashSet<uint>();
        foreach (var p in aeProcs) pidSet.Add((uint)p.Id);

        IntPtr bestHwnd = IntPtr.Zero;
        long bestArea = -1;
        uint bestPid = 0;

        EnumWindows((hwnd, lParam) =>
        {
            if (!IsWindowVisible(hwnd)) return true;
            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);
            if (!pidSet.Contains(pid)) return true;

            // Skip owned dialogs when locating the main AE frame
            if (GetWindow(hwnd, 4 /* GW_OWNER */) != IntPtr.Zero) return true;

            RECT r = GetVisibleRect(hwnd);
            long w = Math.Max(0, r.Right - r.Left);
            long h = Math.Max(0, r.Bottom - r.Top);
            long area = w * h;
            string title = GetTitle(hwnd);
            // Prefer titled After Effects main window with largest area
            if (area > bestArea && w >= 400 && h >= 300)
            {
                if (bestHwnd == IntPtr.Zero || title.IndexOf("After Effects", StringComparison.OrdinalIgnoreCase) >= 0 || area > bestArea)
                {
                    bestArea = area;
                    bestHwnd = hwnd;
                    bestPid = pid;
                }
            }
            return true;
        }, IntPtr.Zero);

        if (bestHwnd == IntPtr.Zero)
        {
            foreach (var p in aeProcs)
            {
                if (p.MainWindowHandle != IntPtr.Zero)
                {
                    bestHwnd = p.MainWindowHandle;
                    bestPid = (uint)p.Id;
                    break;
                }
            }
        }

        outPid = bestPid;
        return bestHwnd;
    }

    public static void CheckFailsafe(bool checkEscape)
    {
        if (FailsafeTripped)
        {
            throw new InvalidOperationException("FAILSAFE_LATCHED: " + FailsafeReason + " (call reset_failsafe to resume)");
        }
        POINT pt;
        if (GetCursorPos(out pt))
        {
            if (pt.X <= 4 && pt.Y <= 4)
            {
                FailsafeTripped = true;
                FailsafeReason = "Cursor entered top-left (0,0) corner kill-switch";
                throw new InvalidOperationException("FAILSAFE_CORNER_ABORT: " + FailsafeReason);
            }
        }
        if ((GetAsyncKeyState(VK_PAUSE) & 0x8000) != 0)
        {
            FailsafeTripped = true;
            FailsafeReason = "Pause/Break emergency abort key pressed";
            throw new InvalidOperationException("FAILSAFE_KEY_ABORT: " + FailsafeReason);
        }
        if (checkEscape && (GetAsyncKeyState(VK_ESCAPE) & 0x8000) != 0)
        {
            FailsafeTripped = true;
            FailsafeReason = "Escape emergency abort key pressed";
            throw new InvalidOperationException("FAILSAFE_KEY_ABORT: " + FailsafeReason);
        }
    }

    public static void ResetFailsafe()
    {
        POINT pt;
        if (GetCursorPos(out pt) && pt.X <= 4 && pt.Y <= 4)
        {
            throw new InvalidOperationException("Move mouse away from top-left (0,0) corner before resetting failsafe.");
        }
        FailsafeTripped = false;
        FailsafeReason = "";
    }

    public static IntPtr AssertAeForeground(out uint fgPid, out bool isModalDialog)
    {
        IntPtr fg = GetForegroundWindow();
        string procName = GetProcessNameForHwnd(fg, out fgPid);
        if (!procName.Equals("AfterFX", StringComparison.OrdinalIgnoreCase))
        {
            string fgTitle = GetTitle(fg);
            throw new InvalidOperationException(
                "FOCUS_LOST_ABORT: Foreground window is '" + procName + "' ('" + fgTitle + "'), not AfterFX.exe. Call gui_focus_ae first."
            );
        }
        isModalDialog = (GetWindow(fg, 4 /* GW_OWNER */) != IntPtr.Zero);
        return fg;
    }

    public static Dictionary<string, object> GetWindowMetadata(IntPtr mainHwnd, uint pid)
    {
        RECT r = GetVisibleRect(mainHwnd);
        uint dpi = 96;
        try { dpi = GetDpiForWindow(mainHwnd); } catch { dpi = GetDpiForSystem(); }
        if (dpi == 0) dpi = 96;

        IntPtr fg = GetForegroundWindow();
        uint fgPid;
        string fgProc = GetProcessNameForHwnd(fg, out fgPid);
        bool focused = fgProc.Equals("AfterFX", StringComparison.OrdinalIgnoreCase);
        bool isModal = focused && (GetWindow(fg, 4 /* GW_OWNER */) != IntPtr.Zero);

        var fgRect = focused ? GetVisibleRect(fg) : r;
        POINT cur;
        GetCursorPos(out cur);

        var res = new Dictionary<string, object>();
        res["found"] = (mainHwnd != IntPtr.Zero);
        res["focused"] = focused;
        res["pid"] = (int)pid;
        res["hwnd"] = mainHwnd.ToInt64();
        res["title"] = GetTitle(mainHwnd);
        res["foregroundProcess"] = fgProc;
        res["foregroundTitle"] = GetTitle(fg);
        res["isModalDialog"] = isModal;
        res["dpi"] = (int)dpi;
        res["scalePercent"] = (int)Math.Round(dpi / 96.0 * 100.0);
        res["boundsPx"] = new Dictionary<string, int> {
            { "x", r.Left }, { "y", r.Top },
            { "width", Math.Max(0, r.Right - r.Left) },
            { "height", Math.Max(0, r.Bottom - r.Top) }
        };
        res["foregroundBoundsPx"] = new Dictionary<string, int> {
            { "x", fgRect.Left }, { "y", fgRect.Top },
            { "width", Math.Max(0, fgRect.Right - fgRect.Left) },
            { "height", Math.Max(0, fgRect.Bottom - fgRect.Top) }
        };
        res["cursorPx"] = new Dictionary<string, int> { { "x", cur.X }, { "y", cur.Y } };
        res["failsafeTripped"] = FailsafeTripped;
        res["failsafeReason"] = FailsafeReason;
        return res;
    }

    public static Dictionary<string, object> FocusAe()
    {
        uint pid;
        IntPtr mainHwnd = FindMainAeWindow(out pid);
        if (mainHwnd == IntPtr.Zero)
        {
            throw new InvalidOperationException("AfterFX.exe main window not found. Is Adobe After Effects running?");
        }

        if (IsIconic(mainHwnd))
        {
            ShowWindow(mainHwnd, SW_RESTORE);
            Thread.Sleep(120);
        }

        // Prefer an active owned modal dialog (e.g. Solid Settings / Color Picker) over the parent frame
        IntPtr targetHwnd = mainHwnd;
        IntPtr lastPopup = GetLastActivePopup(mainHwnd);
        if (lastPopup != IntPtr.Zero && IsWindowVisible(lastPopup) && IsAfterEffectsHwnd(lastPopup))
        {
            targetHwnd = lastPopup;
        }
        IntPtr fg = GetForegroundWindow();
        if (IsAfterEffectsHwnd(fg))
        {
            targetHwnd = fg;
        }
        else
        {
            uint dummy;
            uint fgThread = GetWindowThreadProcessId(fg, out dummy);
            uint aeThread = GetWindowThreadProcessId(targetHwnd, out dummy);
            uint curThread = GetCurrentThreadId();
            bool attachedFg = false;
            bool attachedAe = false;
            try
            {
                if (fgThread != 0 && fgThread != curThread) attachedFg = AttachThreadInput(curThread, fgThread, true);
                if (aeThread != 0 && aeThread != curThread) attachedAe = AttachThreadInput(curThread, aeThread, true);
                BringWindowToTop(targetHwnd);
                SetForegroundWindow(targetHwnd);
            }
            finally
            {
                if (attachedAe) AttachThreadInput(curThread, aeThread, false);
                if (attachedFg) AttachThreadInput(curThread, fgThread, false);
            }
        }

        for (int i = 0; i < 12; i++)
        {
            if (IsAfterEffectsHwnd(GetForegroundWindow())) break;
            Thread.Sleep(30);
        }

        return GetWindowMetadata(mainHwnd, pid);
    }

    public static Dictionary<string, object> CaptureAe(string outputPath, bool activeDialogOnly)
    {
        uint pid;
        IntPtr mainHwnd = FindMainAeWindow(out pid);
        if (mainHwnd == IntPtr.Zero)
        {
            throw new InvalidOperationException("AfterFX.exe main window not found.");
        }

        IntPtr captureHwnd = mainHwnd;
        if (activeDialogOnly)
        {
            IntPtr fg = GetForegroundWindow();
            if (IsAfterEffectsHwnd(fg)) captureHwnd = fg;
        }

        RECT r = GetVisibleRect(captureHwnd);
        int w = r.Right - r.Left;
        int h = r.Bottom - r.Top;
        if (w <= 0 || h <= 0)
        {
            throw new InvalidOperationException("After Effects window has zero visible size (is it minimized?). Call gui_focus_ae first.");
        }

        using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(bmp))
        {
            g.CopyFromScreen(r.Left, r.Top, 0, 0, new Size(w, h), CopyPixelOperation.SourceCopy);
            bmp.Save(outputPath, ImageFormat.Png);
        }

        var meta = GetWindowMetadata(mainHwnd, pid);
        meta["capturedPath"] = outputPath;
        meta["capturedBoundsPx"] = new Dictionary<string, int> {
            { "x", r.Left }, { "y", r.Top }, { "width", w }, { "height", h }
        };
        return meta;
    }

    private static void SendMouseAbsolute(int px, int py, uint flags, uint mouseData)
    {
        int vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
        int vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
        int vw = Math.Max(1, GetSystemMetrics(SM_CXVIRTUALSCREEN));
        int vh = Math.Max(1, GetSystemMetrics(SM_CYVIRTUALSCREEN));

        int absX = (int)Math.Round(((px - vx) * 65535.0) / Math.Max(1, vw - 1));
        int absY = (int)Math.Round(((py - vy) * 65535.0) / Math.Max(1, vh - 1));

        var inp = new INPUT[1];
        inp[0].type = INPUT_MOUSE;
        inp[0].U.mi.dx = absX;
        inp[0].U.mi.dy = absY;
        inp[0].U.mi.mouseData = mouseData;
        inp[0].U.mi.dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK | flags;
        SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
    }

    private static void SendMouseFlag(uint flags, uint mouseData)
    {
        var inp = new INPUT[1];
        inp[0].type = INPUT_MOUSE;
        inp[0].U.mi.mouseData = mouseData;
        inp[0].U.mi.dwFlags = flags;
        SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
    }

    private static ushort ResolveVk(string keyName, out bool isExtended)
    {
        isExtended = false;
        string k = (keyName ?? "").Trim();
        string ku = k.ToUpperInvariant();
        switch (ku)
        {
            case "CTRL": case "CONTROL": case "LCTRL": return 0x11;
            case "RCTRL": isExtended = true; return 0xA3;
            case "SHIFT": case "LSHIFT": return 0x10;
            case "RSHIFT": return 0xA1;
            case "ALT": case "MENU": case "LALT": return 0x12;
            case "RALT": isExtended = true; return 0xA5;
            case "ENTER": case "RETURN": return 0x0D;
            case "TAB": return 0x09;
            case "SPACE": case " ": return 0x20;
            case "ESC": case "ESCAPE": return 0x1B;
            case "BACKSPACE": case "BS": return 0x08;
            case "DELETE": case "DEL": isExtended = true; return 0x2E;
            case "INSERT": case "INS": isExtended = true; return 0x2D;
            case "HOME": isExtended = true; return 0x24;
            case "END": isExtended = true; return 0x23;
            case "PAGEUP": case "PGUP": isExtended = true; return 0x21;
            case "PAGEDOWN": case "PGDN": isExtended = true; return 0x22;
            case "LEFT": isExtended = true; return 0x25;
            case "UP": isExtended = true; return 0x26;
            case "RIGHT": isExtended = true; return 0x27;
            case "DOWN": isExtended = true; return 0x28;
            case "F1": return 0x70; case "F2": return 0x71; case "F3": return 0x72; case "F4": return 0x73;
            case "F5": return 0x74; case "F6": return 0x75; case "F7": return 0x76; case "F8": return 0x77;
            case "F9": return 0x78; case "F10": return 0x79; case "F11": return 0x7A; case "F12": return 0x7B;
            case "PLUS": case "=": return 0xBB;
            case "MINUS": case "-": return 0xBD;
            case ",": case "COMMA": return 0xBC;
            case ".": case "PERIOD": return 0xBE;
            case "/": case "SLASH": return 0xBF;
            case ";": case "SEMICOLON": return 0xBA;
            case "[": case "LBRACKET": return 0xDB;
            case "]": case "RBRACKET": return 0xDD;
            case "\x60": case "TILDE": case "GRAVE": return 0xC0;
            case "NUM0": return 0x60; case "NUM1": return 0x61; case "NUM2": return 0x62;
            case "NUM3": return 0x63; case "NUM4": return 0x64; case "NUM5": return 0x65;
            case "NUM6": return 0x66; case "NUM7": return 0x67; case "NUM8": return 0x68;
            case "NUM9": return 0x69; case "NUMADD": return 0x6B; case "NUMSUB": return 0x6D;
        }
        if (ku.Length == 1)
        {
            char c = ku[0];
            if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'))
                return (ushort)c;
        }
        throw new ArgumentException("Unsupported key name: " + keyName);
    }

    private static void SendKeyVk(ushort vk, bool isExtended, bool keyUp)
    {
        uint scan = MapVirtualKeyW(vk, 0);
        uint flags = (isExtended ? KEYEVENTF_EXTENDEDKEY : 0) | (keyUp ? KEYEVENTF_KEYUP : 0);
        var inp = new INPUT[1];
        inp[0].type = INPUT_KEYBOARD;
        inp[0].U.ki.wVk = vk;
        inp[0].U.ki.wScan = (ushort)scan;
        inp[0].U.ki.dwFlags = flags;
        SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
    }

    private static void SendUnicodeChar(char ch)
    {
        var inp = new INPUT[2];
        inp[0].type = INPUT_KEYBOARD;
        inp[0].U.ki.wVk = 0;
        inp[0].U.ki.wScan = ch;
        inp[0].U.ki.dwFlags = KEYEVENTF_UNICODE;
        inp[1].type = INPUT_KEYBOARD;
        inp[1].U.ki.wVk = 0;
        inp[1].U.ki.wScan = ch;
        inp[1].U.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
        SendInput(2, inp, Marshal.SizeOf(typeof(INPUT)));
    }

    private static bool PointInRect(int px, int py, RECT r)
    {
        return px >= r.Left && px <= r.Right && py >= r.Top && py <= r.Bottom;
    }

    private static void AssertPointInAe(int px, int py, RECT mainRect, RECT fgRect)
    {
        if (!PointInRect(px, py, mainRect) && !PointInRect(px, py, fgRect))
        {
            throw new InvalidOperationException(
                string.Format("BOUNDS_GUARD_ABORT: Target ({0},{1}) lies outside AfterFX.exe window bounds ({2},{3})-({4},{5}).",
                    px, py, mainRect.Left, mainRect.Top, mainRect.Right, mainRect.Bottom)
            );
        }
    }

    public static Dictionary<string, object> MouseAction(
        string action,
        double normX, double normY,
        double normToX, double normToY,
        bool hasTo,
        int steps, int durationMs,
        int scrollDelta,
        string[] modifiers,
        bool useActiveDialogBounds)
    {
        CheckFailsafe(true);
        uint fgPid;
        bool isModal;
        IntPtr fgHwnd = AssertAeForeground(out fgPid, out isModal);

        uint mainPid;
        IntPtr mainHwnd = FindMainAeWindow(out mainPid);
        RECT mainRect = GetVisibleRect(mainHwnd);
        RECT fgRect = GetVisibleRect(fgHwnd);
        RECT refRect = (useActiveDialogBounds && isModal) ? fgRect : mainRect;

        int w = Math.Max(1, refRect.Right - refRect.Left);
        int h = Math.Max(1, refRect.Bottom - refRect.Top);

        int px = refRect.Left + (int)Math.Round((normX / 1000.0) * w);
        int py = refRect.Top + (int)Math.Round((normY / 1000.0) * h);
        AssertPointInAe(px, py, mainRect, fgRect);

        int toPx = px, toPy = py;
        if (hasTo)
        {
            toPx = refRect.Left + (int)Math.Round((normToX / 1000.0) * w);
            toPy = refRect.Top + (int)Math.Round((normToY / 1000.0) * h);
            AssertPointInAe(toPx, toPy, mainRect, fgRect);
        }

        var heldMods = new List<Tuple<ushort, bool>>();
        bool leftHeld = false;

        try
        {
            if (modifiers != null)
            {
                foreach (var m in modifiers)
                {
                    if (string.IsNullOrWhiteSpace(m)) continue;
                    bool ext;
                    ushort vk = ResolveVk(m, out ext);
                    SendKeyVk(vk, ext, false);
                    heldMods.Add(Tuple.Create(vk, ext));
                    Thread.Sleep(15);
                }
            }

            string act = (action ?? "click").ToLowerInvariant();
            if (act == "move")
            {
                SendMouseAbsolute(px, py, 0, 0);
            }
            else if (act == "click")
            {
                SendMouseAbsolute(px, py, 0, 0);
                Thread.Sleep(20);
                SendMouseFlag(MOUSEEVENTF_LEFTDOWN, 0);
                Thread.Sleep(25);
                SendMouseFlag(MOUSEEVENTF_LEFTUP, 0);
            }
            else if (act == "doubleclick")
            {
                SendMouseAbsolute(px, py, 0, 0);
                Thread.Sleep(20);
                SendMouseFlag(MOUSEEVENTF_LEFTDOWN, 0);
                Thread.Sleep(20);
                SendMouseFlag(MOUSEEVENTF_LEFTUP, 0);
                Thread.Sleep(55);
                SendMouseFlag(MOUSEEVENTF_LEFTDOWN, 0);
                Thread.Sleep(20);
                SendMouseFlag(MOUSEEVENTF_LEFTUP, 0);
            }
            else if (act == "rightclick")
            {
                SendMouseAbsolute(px, py, 0, 0);
                Thread.Sleep(20);
                SendMouseFlag(MOUSEEVENTF_RIGHTDOWN, 0);
                Thread.Sleep(25);
                SendMouseFlag(MOUSEEVENTF_RIGHTUP, 0);
            }
            else if (act == "scroll")
            {
                SendMouseAbsolute(px, py, 0, 0);
                Thread.Sleep(20);
                uint wheel = unchecked((uint)(scrollDelta * 120));
                SendMouseFlag(MOUSEEVENTF_WHEEL, wheel);
            }
            else if (act == "drag")
            {
                if (!hasTo) throw new ArgumentException("drag requires toX and toY.");
                int nSteps = Math.Max(4, Math.Min(120, steps));
                int stepDelay = Math.Max(5, durationMs / nSteps);

                SendMouseAbsolute(px, py, 0, 0);
                Thread.Sleep(30);
                CheckFailsafe(true);
                AssertAeForeground(out fgPid, out isModal);

                SendMouseFlag(MOUSEEVENTF_LEFTDOWN, 0);
                leftHeld = true;
                Thread.Sleep(45);

                for (int i = 1; i <= nSteps; i++)
                {
                    CheckFailsafe(true);
                    AssertAeForeground(out fgPid, out isModal);

                    double t = (double)i / nSteps;
                    // Smoothstep interpolation for natural slider/bezier drags
                    double s = t * t * (3.0 - 2.0 * t);
                    int cx = (int)Math.Round(px + (toPx - px) * s);
                    int cy = (int)Math.Round(py + (toPy - py) * s);
                    SendMouseAbsolute(cx, cy, 0, 0);
                    Thread.Sleep(stepDelay);
                }

                Thread.Sleep(35);
                SendMouseFlag(MOUSEEVENTF_LEFTUP, 0);
                leftHeld = false;
            }
            else
            {
                throw new ArgumentException("Unknown mouse action: " + action);
            }
        }
        finally
        {
            if (leftHeld)
            {
                try { SendMouseFlag(MOUSEEVENTF_LEFTUP, 0); } catch { }
            }
            for (int i = heldMods.Count - 1; i >= 0; i--)
            {
                try { SendKeyVk(heldMods[i].Item1, heldMods[i].Item2, true); } catch { }
            }
        }

        var res = new Dictionary<string, object>();
        res["ok"] = true;
        res["action"] = action;
        res["targetPx"] = new Dictionary<string, int> { { "x", px }, { "y", py } };
        if (hasTo) res["toPx"] = new Dictionary<string, int> { { "x", toPx }, { "y", toPy } };
        res["isModalDialog"] = isModal;
        return res;
    }

    public static Dictionary<string, object> KeyboardAction(string action, string[] keys, string text, int delayMs)
    {
        bool sendingEsc = false;
        if (keys != null)
        {
            foreach (var k in keys)
            {
                if (k != null && (k.Equals("Esc", StringComparison.OrdinalIgnoreCase) || k.Equals("Escape", StringComparison.OrdinalIgnoreCase)))
                    sendingEsc = true;
            }
        }
        CheckFailsafe(!sendingEsc);
        uint fgPid;
        bool isModal;
        AssertAeForeground(out fgPid, out isModal);

        string act = (action ?? "press").ToLowerInvariant();
        var pressed = new List<Tuple<ushort, bool>>();

        try
        {
            if (act == "press")
            {
                if (keys == null || keys.Length == 0) throw new ArgumentException("press requires keys.");
                foreach (var k in keys)
                {
                    bool ext;
                    ushort vk = ResolveVk(k, out ext);
                    SendKeyVk(vk, ext, false);
                    pressed.Add(Tuple.Create(vk, ext));
                    Thread.Sleep(18);
                }
                Thread.Sleep(25);
                for (int i = pressed.Count - 1; i >= 0; i--)
                {
                    SendKeyVk(pressed[i].Item1, pressed[i].Item2, true);
                    Thread.Sleep(12);
                }
                pressed.Clear();
            }
            else if (act == "hold")
            {
                if (keys == null || keys.Length == 0) throw new ArgumentException("hold requires keys.");
                foreach (var k in keys)
                {
                    bool ext;
                    ushort vk = ResolveVk(k, out ext);
                    SendKeyVk(vk, ext, false);
                    Thread.Sleep(15);
                }
            }
            else if (act == "release")
            {
                if (keys == null || keys.Length == 0) throw new ArgumentException("release requires keys.");
                for (int i = keys.Length - 1; i >= 0; i--)
                {
                    bool ext;
                    ushort vk = ResolveVk(keys[i], out ext);
                    SendKeyVk(vk, ext, true);
                    Thread.Sleep(15);
                }
            }
            else if (act == "type")
            {
                if (text == null) throw new ArgumentException("type requires text.");
                int d = Math.Max(0, Math.Min(200, delayMs));
                foreach (char ch in text)
                {
                    CheckFailsafe(true);
                    AssertAeForeground(out fgPid, out isModal);
                    if (ch == '\n')
                    {
                        SendKeyVk(0x0D, false, false);
                        Thread.Sleep(12);
                        SendKeyVk(0x0D, false, true);
                    }
                    else if (ch == '\t')
                    {
                        SendKeyVk(0x09, false, false);
                        Thread.Sleep(12);
                        SendKeyVk(0x09, false, true);
                    }
                    else
                    {
                        SendUnicodeChar(ch);
                    }
                    if (d > 0) Thread.Sleep(d);
                }
            }
            else
            {
                throw new ArgumentException("Unknown keyboard action: " + action);
            }
        }
        finally
        {
            for (int i = pressed.Count - 1; i >= 0; i--)
            {
                try { SendKeyVk(pressed[i].Item1, pressed[i].Item2, true); } catch { }
            }
        }

        var res = new Dictionary<string, object>();
        res["ok"] = true;
        res["action"] = action;
        res["isModalDialog"] = isModal;
        return res;
    }
}
'@

Add-Type -TypeDefinition $csharpCode -ReferencedAssemblies @('System.Drawing', 'System.Windows.Forms') -ErrorAction Stop
[AeWin32Gui]::InitDpi()

# Signal ready
[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    if ([string]::IsNullOrWhiteSpace($line)) { continue }

    $reqId = ''
    try {
        $req = $line | ConvertFrom-Json
        $reqId = if ($null -ne $req.id) { [string]$req.id } else { '' }
        $cmd = [string]$req.cmd
        $p = $req.params

        $result = $null
        if ($cmd -eq 'ping') {
            $result = @{ pong = $true }
        }
        elseif ($cmd -eq 'status') {
            $pidOut = [uint32]0
            $hwnd = [AeWin32Gui]::FindMainAeWindow([ref]$pidOut)
            $result = [AeWin32Gui]::GetWindowMetadata($hwnd, $pidOut)
        }
        elseif ($cmd -eq 'reset_failsafe') {
            [AeWin32Gui]::ResetFailsafe()
            $result = @{ reset = $true; failsafeTripped = $false }
        }
        elseif ($cmd -eq 'focus') {
            $result = [AeWin32Gui]::FocusAe()
        }
        elseif ($cmd -eq 'capture') {
            $outPath = [string]$p.outputPath
            $activeDlg = [bool]($p.activeDialogOnly -eq $true)
            $result = [AeWin32Gui]::CaptureAe($outPath, $activeDlg)
        }
        elseif ($cmd -eq 'mouse') {
            $act = [string]$p.action
            $x = [double]$p.x
            $y = [double]$p.y
            $hasTo = ($null -ne $p.toX) -and ($null -ne $p.toY)
            $toX = if ($hasTo) { [double]$p.toX } else { $x }
            $toY = if ($hasTo) { [double]$p.toY } else { $y }
            $steps = if ($null -ne $p.steps) { [int]$p.steps } else { 20 }
            $dur = if ($null -ne $p.durationMs) { [int]$p.durationMs } else { 320 }
            $delta = if ($null -ne $p.scrollDelta) { [int]$p.scrollDelta } else { 0 }
            $mods = @()
            if ($null -ne $p.modifiers) {
                $mods = @($p.modifiers | ForEach-Object { [string]$_ })
            }
            $useDlg = [bool]($p.useActiveDialogBounds -eq $true)
            $result = [AeWin32Gui]::MouseAction($act, $x, $y, $toX, $toY, $hasTo, $steps, $dur, $delta, $mods, $useDlg)
        }
        elseif ($cmd -eq 'keyboard') {
            $act = [string]$p.action
            $keys = @()
            if ($null -ne $p.keys) {
                $keys = @($p.keys | ForEach-Object { [string]$_ })
            }
            $text = if ($null -ne $p.text) { [string]$p.text } else { '' }
            $delay = if ($null -ne $p.delayMs) { [int]$p.delayMs } else { 14 }
            $result = [AeWin32Gui]::KeyboardAction($act, $keys, $text, $delay)
        }
        elseif ($cmd -eq 'quit') {
            $resp = @{ id = $reqId; ok = $true; result = @{ quit = $true } } | ConvertTo-Json -Compress -Depth 6
            [Console]::Out.WriteLine($resp)
            [Console]::Out.Flush()
            break
        }
        else {
            throw "Unknown command: $cmd"
        }

        $resp = @{ id = $reqId; ok = $true; result = $result } | ConvertTo-Json -Compress -Depth 8
        [Console]::Out.WriteLine($resp)
        [Console]::Out.Flush()
    }
    catch {
        $errMsg = $_.Exception.Message
        if ($null -ne $_.Exception.InnerException -and -not [string]::IsNullOrWhiteSpace($_.Exception.InnerException.Message)) {
            $errMsg = $_.Exception.InnerException.Message
        }
        $resp = @{ id = $reqId; ok = $false; error = $errMsg } | ConvertTo-Json -Compress -Depth 4
        [Console]::Out.WriteLine($resp)
        [Console]::Out.Flush()
    }
}
`;
