import { test } from 'node:test';
import { assertConsumerPin } from '../../_includes/dust-wave-platform/packages/test-core/src/consumer-pin.js';

test('inquiry controls and shared assets use the reviewed Platform revision', () => {
  assertConsumerPin({
    root: process.cwd(),
    submodulePath: '_includes/dust-wave-platform',
    expectedCommit: 'a913553dd0f923fcb3e59f54833b23f4e3976ac1',
    packages: {
      'admin-shell': '0.30.0',
      'design-core': '0.4.0',
      'form-core': '0.2.0',
      'site-shell': '0.11.0',
      'test-core': '0.9.0',
      'worker-core': '0.27.0'
    }
  });
});
