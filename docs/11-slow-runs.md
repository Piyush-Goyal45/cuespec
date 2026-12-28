# 11 — When the same tests suddenly take twice as long

> **In short.** On a Windows laptop, the same 29 tests took 35 s in one run and 75 s in another. Nothing in the tests
> had changed: Windows had moved them to the processor's slow, power-saving cores. The parallel runner can now
> prevent that if you say yes to it, and it tells you when a run was slower than usual.

## What happens

Many newer processors mix two kinds of cores: fast ones, and slow ones that save power. Windows decides which program
runs where. One thing it looks at is the program's window: the one you are using gets full speed, and a program whose
window is minimised or covered can be treated as less important. **Programs started from that window are treated the
same way** ([Microsoft's description](https://github.com/MicrosoftDocs/win32/blob/docs/desktop-src/ProcThread/quality-of-service.md)).

A test run is exactly that: you start it, then go and work somewhere else. The browsers, the workers and the local
website may then all be squeezed onto the slow cores while the fast ones stand nearly idle.

Think of a kitchen with four fast and four slow cooks. The run isn't slow because there is too much work. It is slow
because all the orders go to the slow cooks.

## What we measured

One laptop: Intel i5-12450H (4 fast and 4 slow cores, 12 threads), 16 GB, Windows 11, plugged in. The suite is the
Forkful example with four workers (it had 29 tests then; it has more now), and the site ran on the same laptop. All 29 passed in every run on this page.
"Busy" is the share of the time those cores were working; 100% is their limit.

**First, what makes it slow?** "Marked" means: Windows was told to keep that program at full speed.

| The tests were started from | Time | Fast cores busy | Slow cores busy |
| --- | --- | --- | --- |
| a minimised window | 75 s, 73 s | 10%, 21% | 98%, 94% |
| a window that is visible but not in use | 55 s, 75 s | | |
| a minimised window, only the main program marked | 74 s | 8% | 88% |
| a minimised window, **every** program of the run marked | **35 s, 43 s** | 46% (first run) | 66% (first run) |
| the same, with 8 other programs at full load | 46 s | 97% | 96% |
| the same, and the tests at a higher priority | 47 s | 100% | 100% |

**Then, does the runner's own fix work?** Off and on in turns, always from a minimised window:

| Round | Fix off | Fix on |
| --- | --- | --- |
| 1 | 78 s | 40 s |
| 2 | 73 s | 39 s |
| 3 | 76 s | 38 s |

With the fix off, the fast cores were 14 to 17% busy in rounds 2 and 3 and the slow ones 91 to 95%.

**Or was it something else on the laptop?** Its owner kept working during these runs: a browser with many tabs, an
editor, dictation, new programs opening. So we ran two more rounds and recorded what everything else used:

| Run | Time | The tests used | Everything else used | New programs opened | Fast cores busy | Slow cores busy |
| --- | --- | --- | --- | --- | --- | --- |
| fix off | 82 s | 22% | 15% | 77 | 37% | 96% |
| fix on | 41 s | 29% | 7% | 0 | 53% | 63% |
| fix off | 72 s | 24% | 11% | 4 | 30% | 94% |
| fix on | 41 s | 27% | 8% | 3 | 47% | 64% |

("Used" is the share of the whole processor. Another 16 to 20% in each run belonged to programs Windows doesn't let us
look into, such as the antivirus, or that came and went between two looks.)

The other programs were busier in the two slow runs, so they may have cost some seconds. They can't explain a doubling:
the fast cores still had 63 to 70% to spare, and eight programs at full load had cost only about 10 s. The tests
simply weren't given those cores.

## What the runner does about it

If you said yes to it (`run.fullSpeed: true` in `cuespec.config.mjs`; your agent asks at setup), `tools/run/run.mjs` marks, on Windows, every program of the run as "full speed", using the call Microsoft documents for
it. The mark isn't passed on to programs started later, so a small helper looks for new ones twice a second and stops
when the run ends.

It touches only the programs of this run. It changes no Windows setting, raises no priority, and needs no administrator
rights. After our test run, no program on the laptop was still marked.

Full speed uses more power, which is why it needs your yes. For one run: `E2E_FULL_SPEED=on` or `off`. On macOS and Linux nothing happens.

**Not covered:** plain `npx playwright test`, UI mode, and the web + phone engine. There, keep the window you started
from **in front**. Only visible isn't enough.

## What to take from it

- **A slow run is a question, not an answer.** Look at the fast and slow cores in Task Manager before you blame a test.
- **Compare in turns.** Off, on, off, on. Two runs an hour apart compare two different computers.
- **Write down what else was running.** Our first recordings didn't, so we couldn't rule it out and had to repeat them.
- **Test the explanation.** We first blamed the battery, then another program, then the heat. Each sounded right, and
  each fell apart when measured.

## Others who hit it

We found no report about Playwright itself, but the same thing slowed down other tools:

| Project | What happened | Outcome |
| --- | --- | --- |
| [Android Emulator](https://developer.android.com/studio/releases/emulator) | without a window it was moved to the slow cores and started 2–3 times slower | fixed; worth updating if you run phone tests on it |
| [OpenDocKit](https://github.com/hyeonsang010716/OpenDocKit/pull/210) | timing tests ran on the slow cores when their terminal wasn't in use | fixed the same way |
| [senpi](https://github.com/code-yeongyu/senpi/issues/6125) | its programs got 2.7–10% of a core, and 98.5% once marked; also found that the mark isn't passed on | fixed the same way |
| [basalt](https://github.com/jesdga95/basalt/issues/93) | slow cores 96% busy, fast ones 3.7%, but only in some runs | fixed the same way |
| [Aspire](https://github.com/microsoft/aspire/issues/21889) | website builds 2–3 times slower when started without a visible window | open in December 2026 |

## Limits of these numbers

- One laptop, one small site, short tests. Another processor or Windows version may behave differently.
- It isn't a strict rule. One of our runs was fast although its window wasn't in front, and others saw it come and go.
- We don't know that this caused every slow run we ever had. We know it can double the time, and that the fix brought it
  back each time we tried.
