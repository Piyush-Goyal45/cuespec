// ACCEPT DELIVERY v1.1 — PHONE half (flow: mobile/dispatch, E2E-DP-001).
// Web half + recipe: e2e/specs/mobile/dispatch/accept-delivery-v1.{web.spec.ts,orch.mjs}
//
// The courier comes from the courier Store (built once through invite → apply → approve). The order is
// consumable and arrives fresh from the web half over the baton (built there by a reacher: API or UI, per
// E2E_SETUP).
//
// Setup modes on the phone (MOBILE_SCRIPT_AUTHORING.md, "API-setup mode"):
//   ui   sign in through the app's login screen (the in-app consent / terms gates answered on the way)
//   api  sign in through the app's own login endpoint, save the token where the app keeps it, then start the
//        app already signed in. The login screen keeps its own UI test. Device state (permissions, the
//        consent answer, GPS) is NEVER set through the API: the engine and the phone helpers own it.
//   Either way, the thing under test (go online, the offer, Accept) is always driven through the phone UI. Assertions are the INTENDED behaviour from the
// flow node: exact payout, the offer disappears for the courier who did not take it (checked on the web side).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

import '../../../support/baton.dart';
import '../../../support/ui_findings.dart';
import '../../../support/ui_harness.dart'; // your app's harness: bootLiveApp, reveal, waitForFinder, loginAsCourier…
import '../../../support/courier_store.dart'; // getCourierCast()
import '../../../support/setup_mode.dart'; // setupMode (from --dart-define=E2E_SETUP), signInViaApi()

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('E2E-DP-001 · courier accepts the offer for a ready order', (tester) async {
    final baton = Baton();
    traceBaton = baton;
    installUiFindingCollector();
    try {
      await baton.waitForTurn(); // the web half makes the ready order first
      final orderNumber = await baton.handoff<String>('orderNumber');
      final courier = getCourierCast().courier;

      await traceCase('courier: goes online and accepts the offer');
      if (setupMode == SetupMode.api) {
        await signInViaApi(courier); // the app's own /auth/login; the token is stored where the app keeps it
      }
      final router = await bootLiveApp(tester);
      if (setupMode == SetupMode.ui) {
        await loginAsCourier(tester, router, courier); // answers the in-app consent / terms gates for us
      } else {
        await answerStartupGates(tester); // consent / terms still appear on start: answered through the UI
      }

      // Reach like a user: the home screen's switch, not a route to the offer.
      await tester.tap(find.widgetWithText(SwitchListTile, 'Go online'));
      await waitForFinder(tester, find.text('Online — waiting for offers'));
      await traceStep('online');

      // The offer for THIS order (scoped by its number), with the exact payout.
      final offer = find.ancestor(of: find.textContaining(orderNumber!), matching: find.byType(Card));
      await waitForFinder(tester, offer, attempts: 300); // offers are pushed; up to 60 s
      expect(find.descendant(of: offer, matching: find.text(r'$6.25')), findsOneWidget);
      await traceStep('offer shown');

      await reveal(tester, find.descendant(of: offer, matching: find.text('Accept')));
      await tester.tap(find.descendant(of: offer, matching: find.text('Accept')));
      await waitForFinder(tester, find.text('Head to the restaurant'));
      expect(find.textContaining(orderNumber), findsWidgets);
      await traceStep('accepted');

      await baton.putHandoff('courierFirstName', courier.firstName);
      await traceCaseResult(ok: true);
      await baton.passToWeb();
    } catch (e) {
      await traceCaseResult(ok: false, error: e.toString());
      await baton.markFailed('accept-delivery-v1.mobile.dart', 'accept the offer', e.toString());
      rethrow;
    } finally {
      await publishUiFindings();
      baton.close();
    }
  });
}
