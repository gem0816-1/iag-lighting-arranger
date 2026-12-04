import assert from 'node:assert/strict';
import test from 'node:test';
import { cueAt, exportSheet, insertColorPattern, insertCue, makeSheet, parseSheet, sampleColor } from '../src/cue-sheet.js';

const settings = { start: 0, end: 2, interval: 0.5, mode: 'alternate', colors: ['#ff0000', '#ffff00'], brightness: 80 };

test('round-trips red and yellow alternation as ordinary v1 cues', () => {
  const result = insertColorPattern(makeSheet(), settings);
  assert.equal(result.cue, result.sheet.cues[0]);
  assert.deepEqual(parseSheet(exportSheet(result.sheet)).cues.map(({ start_frame, end_frame, mode, color, brightness }) => (
    [start_frame, end_frame, mode, color, brightness]
  )), [[0, 30, 'solid', '#FF0000', 80], [30, 60, 'solid', '#FFFF00', 80], [60, 90, 'solid', '#FF0000', 80], [90, 120, 'solid', '#FFFF00', 80]]);
});

test('preserves the gradient rate at a partial final step and uses black gaps for pulses', () => {
  const gradient = insertColorPattern(makeSheet(), { ...settings, mode: 'gradient', end: 0.75, brightness: 100 }).sheet;
  assert.equal(gradient.cues[1].end_color, '#FF8000');
  assert.equal(sampleColor(gradient.cues[0], 15, gradient.fps), '#FF8000');
  const pulse = insertColorPattern(makeSheet(), { ...settings, mode: 'pulse' }).sheet;
  assert.equal(cueAt(pulse.cues, 14).color, '#FF0000');
  assert.equal(cueAt(pulse.cues, 15), null);
  assert.equal(cueAt(pulse.cues, 30).color, '#FFFF00');
});

test('replaces only the selected cue and validates collisions and segment limits', () => {
  const first = insertCue(makeSheet(), 0);
  const second = insertCue(first.sheet, 180);
  assert.throws(() => insertColorPattern(second.sheet, settings), /重叠/);
  assert.throws(() => insertColorPattern(second.sheet, { ...settings, end: 4 }, first.cue.id), /重叠/);
  const updated = insertColorPattern(second.sheet, settings, first.cue.id).sheet;
  assert.equal(updated.cues.at(-1), second.cue);
  assert.throws(() => insertColorPattern(makeSheet(), { ...settings, end: 60_000 }), /50,000/);
});
