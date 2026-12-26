import { test } from 'node:test';
import { assertConsumerPin } from '../../_includes/dust-wave-platform/packages/test-core/src/consumer-pin.js';

test('inquiry controls and shared assets use the reviewed Platform revision', () => {
  assertConsumerPin({
    root: process.cwd(),
    submodulePath: '_includes/dust-wave-platform',
    expectedCommit: '627cc59fdb5afd81c0277a4c520fb097a3d21caa',
    packages: {
      'admin-shell': '0.29.0',
      'design-core': '0.4.0',
      'form-core': '0.2.0',
      'site-shell': '0.11.0',
      'test-core': '0.9.0',
      'worker-core': '0.26.0'
    }
  });
});
