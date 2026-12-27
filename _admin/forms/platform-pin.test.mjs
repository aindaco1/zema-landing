import { test } from 'node:test';
import { assertConsumerPin } from '../../_includes/dust-wave-platform/packages/test-core/src/consumer-pin.js';

test('inquiry controls and shared assets use the reviewed Platform revision', () => {
  assertConsumerPin({
    root: process.cwd(),
    submodulePath: '_includes/dust-wave-platform',
    expectedCommit: 'f8abbd5706e59a89e69d0cdc62f463d9da7ff975',
    packages: {
      'admin-shell': '0.33.0',
      'design-core': '0.4.0',
      'form-core': '0.2.0',
      'site-shell': '0.11.0',
      'test-core': '0.9.0',
      'worker-core': '0.28.0'
    }
  });
});
