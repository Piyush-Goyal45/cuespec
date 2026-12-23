// Recipe for ACCEPT DELIVERY v1.1 (flow: mobile/dispatch). Run from e2e/ with a phone attached:
//   node <cuespec>/tools/orchestration/engine.mjs specs/mobile/dispatch/accept-delivery-v1.orch.mjs
export default {
  flow: 'dispatch.accept-delivery-v1',
  web: 'specs/mobile/dispatch/accept-delivery-v1.web.spec.ts',
  mobile: 'integration_test/mobile/dispatch/accept-delivery-v1.mobile.dart', // relative to the Flutter project
  initialTurn: 'web',
  roles: { web: 'restaurant / customer', mobile: 'courier' },
};
