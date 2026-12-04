import assert from 'node:assert/strict';
import test from 'node:test';
import { arrangementVideoUrl, cloudUploadConfig } from '../src/cloud-upload.js';

const editor = 'https://editor.example.test/arranger/';

test('normalizes the linked video and rejects audio, local files and unsafe URLs', () => {
  assert.equal(arrangementVideoUrl(' https://youtu.be/abcdefghijk '), 'https://www.youtube.com/watch?v=abcdefghijk');
  assert.equal(arrangementVideoUrl('https://www.bilibili.com/video/BV1GJ411x7h7/?p=2'), 'https://www.bilibili.com/video/BV1GJ411x7h7/?p=2');
  for (const value of ['', 'file:///C:/video.mp4', 'blob:https://example.test/id', 'javascript:alert(1)', 'https://example.test/track.mp3',
    'https://user:password@example.test/video.mp4', `https://example.test/${'a'.repeat(2048)}`]) {
    assert.throws(() => arrangementVideoUrl(value));
  }
});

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
