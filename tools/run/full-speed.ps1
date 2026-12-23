# Marks every program of ONE test run as "full speed" for Windows, for as long as that run lives.
# Started by full-speed.mjs; you never call it yourself.
#
# Why: Windows gives a program, and everything it starts, a speed level taken from the window it came from. When you
# work in another window, it can move the whole test run to the slow, power-saving cores.
# How: SetProcessInformation(ProcessPowerThrottling) with the throttling switched OFF, the call Microsoft documents as
# "HighQoS". The mark isn't inherited, so new programs (each browser, each worker) are looked for twice a second.
# What it does NOT do: it changes no Windows setting, needs no administrator rights, raises no priority, and touches
# only the run's own programs. The mark dies with each program.
param([Parameter(Mandatory = $true)][uint32]$RootId)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class FullSpeed {
  [StructLayout(LayoutKind.Sequential)]
  struct Throttling { public uint Version, ControlMask, StateMask; }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Entry {
    public uint Size, Usage, Id; public IntPtr Heap; public uint Module, Threads, ParentId; public int BasePriority; public uint Flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Exe;
  }

  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetProcessInformation(IntPtr h, int kind, ref Throttling t, int size);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint id);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long created, out long exited, out long kernel, out long user);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint id);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr h, ref Entry e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr h, ref Entry e);

  const uint QueryLimited = 0x1000, SetInformation = 0x0200;
  // id -> when it was created. Windows reuses ids, so an id alone doesn't prove that a program is ours.
  static readonly Dictionary<uint, long> ours = new Dictionary<uint, long>();

  static long Created(uint id) {
    IntPtr h = OpenProcess(QueryLimited, false, id);
    if (h == IntPtr.Zero) return 0;
    long c, x, k, u;
    bool ok = GetProcessTimes(h, out c, out x, out k, out u);
    CloseHandle(h);
    return ok ? c : 0;
  }

  static bool Mark(uint id) {
    IntPtr h = OpenProcess(QueryLimited | SetInformation, false, id);
    if (h == IntPtr.Zero) return false;
    var t = new Throttling { Version = 1, ControlMask = 1, StateMask = 0 }; // execution-speed throttling: off
    bool ok = SetProcessInformation(h, 4, ref t, Marshal.SizeOf(typeof(Throttling)));
    CloseHandle(h);
    return ok;
  }

  /// One look. Returns how many programs are marked, or -1 when the run has ended.
  public static int Look(uint root) {
    var parents = new Dictionary<uint, uint>();
    IntPtr s = CreateToolhelp32Snapshot(2, 0);
    var e = new Entry(); e.Size = (uint)Marshal.SizeOf(typeof(Entry));
    if (Process32FirstW(s, ref e)) do { parents[e.Id] = e.ParentId; } while (Process32NextW(s, ref e));
    CloseHandle(s);

    if (ours.Count == 0) { long c = Created(root); if (c == 0) return -1; ours[root] = c; }
    foreach (uint id in new List<uint>(ours.Keys)) if (!parents.ContainsKey(id) || Created(id) != ours[id]) ours.Remove(id);
    if (!ours.ContainsKey(root)) return -1;

    for (bool more = true; more; ) {
      more = false;
      foreach (var p in parents) {
        long parentCreated;
        if (ours.ContainsKey(p.Key) || !ours.TryGetValue(p.Value, out parentCreated)) continue;
        long c = Created(p.Key);
        if (c == 0 || c < parentCreated) continue; // older than its "parent": that id was reused
        ours[p.Key] = c;
        more = true;
      }
    }
    int marked = 0;
    // every time, not once: a browser may change its own level while it runs
    foreach (uint id in ours.Keys) if (Mark(id)) marked++;
    return marked;
  }
}
'@
$told = $false
while (($n = [FullSpeed]::Look($RootId)) -ge 0) {
  if (-not $told -and $n -gt 0) { [Console]::Out.WriteLine('on'); $told = $true }
  Start-Sleep -Milliseconds 500
}
