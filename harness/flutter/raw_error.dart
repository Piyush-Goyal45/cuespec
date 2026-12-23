// Shared "no raw error surface" gate for mobile tests and loopers.
//
// The rule: every error a user can see must be a clean, human message — never a raw/technical string.
// The commonest leak is a server's generic validation envelope ("Request failed schema validation") rendered
// verbatim, but the same applies to raw exception toStrings, 500s and database text.
//
// A looper whose bad value reaches the server must assert the shown message is CLEAN via [expectCleanError]
// (read the current message with your app's own banner/snackbar finder). A row that leaks fails here — a
// CORRECT-RED catch, not a broken test.
//
// Read the message from the component's OWN message property (e.g. `tester.widget<AppBanner>(f).message`),
// not with a loose text finder, so the assertion is about what the user actually reads.
import 'package:flutter_test/flutter_test.dart';

/// Raw/technical markers that must never appear in a user-facing message. Add your stack's own (your server's
/// generic error envelope, your HTTP client's exception names). Kept focused so a clean message can never
/// contain one by accident.
const List<String> kRawErrorMarkers = <String>[
  'Request failed schema validation',
  'DioException',
  'ApiException',
  'SocketException',
  'Internal Server Error',
  'PrismaClient',
  'Exception:',
  'Stack trace',
];

/// Assert [text] is a CLEAN user-facing message — it contains none of [kRawErrorMarkers]. A raw leak fails
/// here (correct-red). Optionally also assert it [contains] the intended human reason.
void expectCleanError(String text, {String? contains}) {
  final leaked = kRawErrorMarkers.where(text.contains).toList();
  expect(leaked, isEmpty, reason: 'raw error surfaced to the user: "$text" leaked $leaked');
  if (contains != null) {
    expect(
      text.toLowerCase().contains(contains.toLowerCase()),
      isTrue,
      reason: 'error message "$text" should explain the real reason ("$contains")',
    );
  }
}
