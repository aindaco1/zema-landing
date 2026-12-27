import { test } from 'node:test';
import { assertConsumerPin } from '../../_includes/dust-wave-platform/packages/test-core/src/consumer-pin.js';

test('inquiry controls and shared assets use the reviewed Platform revision', () => {
  assertConsumerPin({
    root: process.cwd(),
    submodulePath: '_includes/dust-wave-platform',
    expectedCommit: 'f4e456ec84c5590841fb9f4a9f534f62e5d96c2b',
    packages: {
      'admin-shell': '0.31.0',
      'design-core': '0.4.0',
      'form-core': '0.2.0',
      'site-shell': '0.11.0',
      'test-core': '0.9.0',
      'worker-core': '0.28.0'
    }
  });
});
