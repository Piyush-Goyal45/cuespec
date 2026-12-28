// UI FINDINGS — the second clipboard.
//
// One walkthrough, two verdicts. A functional spec drives the app to prove behaviour (refused / in-place /
// clean message). A LAYOUT defect (a RenderFlex overflow) is a different class of bug: real, worth filing,
// but it must not decide whether a `bad-phone-number` looper row passed.
//
// Flutter reports an overflow through FlutterError.onError during paint — it is NOT thrown into the test
// body. That is the seam we use: intercept it, tag it with the step (and therefore its screenshot), record
// it, and let the run continue. Nothing is swallowed silently — every finding is published to the engine
// and rendered in the run gallery with the exact screen it happened on.
//
// This is ROUTING, not tolerance: the bug is still detected, still evidenced, still reported — it just
// goes to the UI lane with its own ticket instead of corrupting a functional signal.
//
// E2E_UI_STRICT=true gives it teeth: findings stop being routed and fail the run like any other error. Same
// code path, one switch — for a dedicated UI-check pass.
import 'package:flutter/foundation.dart';

import 'baton.dart';

/// When true, layout defects fail the run instead of being routed to the UI lane.
const uiStrict = bool.fromEnvironment('E2E_UI_STRICT');

/// Findings collected this run: { kind, message, step, stepName }.
final uiFindings = <Map<String, Object?>>[];

bool _installed = false;

/// Only genuinely cosmetic/layout errors may be routed. Anything else is a real failure and is passed
/// straight through to the default handler — we never widen this net.
bool _isLayoutOnly(String message) =>
    message.contains('overflowed by') || message.contains('A RenderFlex overflowed');

/// Routes layout defects to the UI lane so they don't red a functional spec. Call once in `main()`.
void installUiFindingCollector() {
  if (_installed) return;
  _installed = true;
  final prior = FlutterError.onError;
  FlutterError.onError = (details) {
    final message = details.exceptionAsString();
    if (!uiStrict && _isLayoutOnly(message)) {
      final first = message.split('\n').first.trim();
      // ATTRIBUTION: Flutter reports an overflow during PAINT — i.e. while the screen that the NEXT
      // traceStep will photograph is being laid out. The LAST COMPLETED step's shot still shows the
      // PREVIOUS screen, so tagging with traceStepN links the evidence to the wrong picture (that once sent
      // us hunting the wrong screen's field when the overflow was really the next screen's action bar). Record both: where it fired, and the shot that will actually show it.
      final visibleIn = traceStepN + 1;
      final already = uiFindings.any((f) => f['message'] == first && f['step'] == visibleIn);
      if (!already) {
        uiFindings.add({
          'kind': 'overflow',
          'message': first,
          'step': visibleIn, // the screenshot that shows it (the screen being painted)
          'stepName': '(painting — see this shot)',
          'firedAfterStep': traceStepN,
          'firedAfterStepName': traceStepName,
        });
      }
      return; // routed — recorded above, published at the end of the run
    }
    prior?.call(details); // every real error still fails the test, untouched
  };
}

/// Hand the collected findings to the engine (it writes ui-findings.json + renders them in the gallery).
Future<void> publishUiFindings() async => traceBaton?.putUiFindings(uiFindings);
