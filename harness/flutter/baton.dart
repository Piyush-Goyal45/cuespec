// Mobile side of the BATON (mirrors harness/playwright/baton.ts; server is tools/orchestration/baton.mjs).
//
// The phone-phase `.mobile.dart` uses this to interleave with the web phase: wait
// for the mobile turn, drive the app, hand back. `BATON_URL` arrives via `--dart-define` (the engine
// passes http://10.0.2.2:<port> — the emulator's alias for the host, same server the web side hits on
// 127.0.0.1). When it is empty the client is a no-op, so a `.mobile.dart` can also be run standalone.
//
// Test-support file (not app code), so it owns its own Dio and reads String.fromEnvironment directly.
// Needs `dio` in dev_dependencies. Copy it to integration_test/support/baton.dart in your Flutter app.
import 'package:dio/dio.dart';

const _batonUrl = String.fromEnvironment('BATON_URL', defaultValue: '');

/// Thrown when the partner (web) side marked the run FAILED, or the wait deadline elapsed.
class BatonAborted implements Exception {
  BatonAborted(this.message);
  final String message;
  @override
  String toString() => 'BatonAborted: $message';
}

class Baton {
  Baton()
    : _dio = Dio(
        BaseOptions(
          baseUrl: _batonUrl,
          validateStatus: (s) => s != null && s < 500,
        ),
      );

  final Dio _dio;
  static const _pollMs = 400;
  // Backstop for a hard crash (partner never passes), not a slow build — generous, overridable by the engine.
  static const _deadlineMs = int.fromEnvironment('BATON_DEADLINE_MS', defaultValue: 480000);

  bool get enabled => _batonUrl.isNotEmpty;

  Future<Map<String, Object?>> _state() async {
    final res = await _dio.get<Map<String, Object?>>('/state');
    return res.data ?? const {};
  }

  /// Block until it's the mobile turn. Throws [BatonAborted] the moment the web side FAILED (so a red
  /// on either surface stops both fast), or after the deadline backstop (a hard crash that never POSTed).
  Future<void> waitForTurn() async {
    if (!enabled) return;
    final start = DateTime.now();
    while (true) {
      final s = await _state();
      if (s['status'] == 'failed') {
        final f = (s['failure'] as Map<String, Object?>?) ?? const {};
        throw BatonAborted(
          'partner FAILED — ${f['side']} ${f['file']} @ "${f['step']}": ${f['error']}',
        );
      }
      if (s['turn'] == 'mobile') return;
      if (DateTime.now().difference(start).inMilliseconds > _deadlineMs) {
        throw BatonAborted('deadline waiting for the mobile turn (web never passed)');
      }
      await Future<void>.delayed(const Duration(milliseconds: _pollMs));
    }
  }

  /// Hand the turn back to the web side.
  Future<void> passToWeb() async {
    if (enabled) await _dio.post<void>('/pass', data: {'to': 'web'});
  }

  /// Read a value the web phase produced (the order number the phone user must find, etc.).
  Future<T?> handoff<T>(String key) async {
    if (!enabled) return null;
    final s = await _state();
    return (s['handoff'] as Map<String, Object?>?)?[key] as T?;
  }

  /// Publish a value back to the web phase.
  Future<void> putHandoff(String key, Object? value) async {
    if (enabled) await _dio.post<void>('/handoff', data: {'key': key, 'value': value});
  }

  /// Mark the run FAILED with root cause = mobile. First caller wins.
  Future<void> markFailed(String file, String step, String error) async {
    if (enabled) {
      await _dio.post<void>(
        '/fail',
        data: {'side': 'mobile', 'file': file, 'step': step, 'error': error},
      );
    }
  }

  /// Signal the flow finished cleanly.
  Future<void> markDone() async {
    if (enabled) await _dio.post<void>('/done', data: {});
  }

  /// Record a trace step. The ENGINE grabs a screenshot of this device before answering, so the shot is
  /// the screen exactly as this call left it (the mobile analogue of Playwright's screenshot-per-action).
  /// Awaited on purpose — the wait is what keeps the image and the step aligned. Never throws: a tracing
  /// hiccup must not turn a passing run red.
  Future<void> step(String name) async {
    if (!enabled) return;
    try {
      await _dio.post<void>('/step', data: {'name': name, 'side': 'mobile'});
    } catch (_) {
      // tracing is best-effort by design
    }
  }

  /// Open a TEST CASE. Later [step]s attach to it, and opening a new one closes the previous. This is what
  /// lets the report answer "which test failed, and at which step" — a flat step list cannot.
  Future<void> openCase(String name) async {
    if (!enabled) return;
    try {
      await _dio.post<void>('/case', data: {'name': name, 'side': 'mobile'});
    } catch (_) {
      // tracing is best-effort by design
    }
  }

  /// The open case's verdict.
  Future<void> caseResult({required bool ok, String? error}) async {
    if (!enabled) return;
    try {
      await _dio.post<void>('/case-result', data: {'ok': ok, 'error': error, 'side': 'mobile'});
    } catch (_) {
      // tracing is best-effort by design
    }
  }

  /// Publish the run's UI findings (layout defects routed away from the functional verdict — see
  /// support/ui_findings.dart). Sent once at the end so a sync error handler never has to await.
  Future<void> putUiFindings(List<Map<String, Object?>> findings) async {
    if (!enabled || findings.isEmpty) return;
    try {
      await _dio.post<void>('/ui-findings', data: {'findings': findings});
    } catch (_) {
      // best-effort, like all tracing
    }
  }

  void close() => _dio.close(force: true);
}

/// Process-wide tracer, so a plain helper (`_fillField`, `_tapSubmit`, …) can record a step without
/// threading a [Baton] through every signature. Set once in `main()`; a null tracer makes [traceStep] a
/// no-op, so the same helpers still run standalone (no baton / no engine).
Baton? traceBaton;

/// The step the run is currently on — a UI finding is tagged with these so it can be tied back to the
/// exact screenshot in the gallery.
int traceStepN = 0;
String traceStepName = '(start)';

Future<void> traceStep(String name) async {
  traceStepN += 1;
  traceStepName = name;
  await traceBaton?.step(name);
}

/// Open a test case; every [traceStep] after this belongs to it until the next [traceCase].
Future<void> traceCase(String name) async => traceBaton?.openCase(name);

/// Record the open case's verdict.
Future<void> traceCaseResult({required bool ok, String? error}) async =>
    traceBaton?.caseResult(ok: ok, error: error);
