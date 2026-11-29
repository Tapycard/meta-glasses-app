import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysisResize, choosePictureSize } from './frameSize.ts';

test('picks the smallest capture size with a short side of at least 480', () => {
  assert.equal(choosePictureSize(['4000x3000', '640x480', '320x240', '1920x1080', '1280x720']), '640x480');
  assert.equal(choosePictureSize(['4000x3000', '1920x1080']), '1920x1080');
});

test('falls back to the camera default when nothing is usable', () => {
  assert.equal(choosePictureSize([]), undefined);
  assert.equal(choosePictureSize(['320x240', 'Photo']), undefined);
});

test('scales the longest side to 512', () => {
  assert.deepEqual(analysisResize(1080, 1920), { height: 512 });
  assert.deepEqual(analysisResize(1920, 1080), { width: 512 });
  assert.equal(analysisResize(480, 360), null);
});
