import assert from 'node:assert/strict';
import test from 'node:test';
import { cloudUploadConfig } from '../src/cloud-upload.js';

const editor = 'https://editor.example.test/arranger/';

test('uses the configured management prefix with or without a trailing slash', () => {
  for (const base of ['https://management.example.test/iag-api', 'https://management.example.test/iag-api/']) {
    assert.deepEqual(cloudUploadConfig(base, editor), {
      uploadUrl: 'https://management.example.test/iag-api/api/arrangements/upload',
      adminUrl: 'https://management.example.test/iag-admin/',
    });
  }
});

test('supports a configured same-origin relay without a direct admin link', () => {
  assert.deepEqual(cloudUploadConfig('/iag-api/', editor), {
    uploadUrl: 'https://editor.example.test/iag-api/api/arrangements/upload',
    adminUrl: null,
  });
});

test('requires a trusted and explicit destination before accepting credentials', () => {
  for (const value of [undefined, '', 'iag-api/', '//other.example.test/', '/\\other.example.test/',
    'javascript:alert(1)', 'http://management.example.test/iag-api/', 'http://127.0.0.1:8080/',
    'https://user:pass@management.example.test/iag-api/', 'https://management.example.test/iag-api/?key=x',
    'https://management.example.test/iag-api/#fragment']) {
    assert.equal(cloudUploadConfig(value, editor), null, value);
  }
  assert.equal(cloudUploadConfig('http://127.0.0.1:8080', 'http://localhost:4187/').uploadUrl,
    'http://127.0.0.1:8080/api/arrangements/upload');
});
