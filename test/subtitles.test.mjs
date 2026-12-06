import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitPhraseText,
  allocatePhraseTimings,
  refineSubtitleSegments,
  zipTranslatedSubtitles,
} from '../lib/ai.mjs';

test('中文多意群被切成多条字幕，时间轴不重叠且落在父段内', () => {
  const parent = {
    start: 1.0,
    end: 7.0,
    text: '这是一个鼠标，拥有很好的传感器，手感很好',
  };
  const cues = refineSubtitleSegments([parent]);
  assert.equal(cues.length, 3, `应切成 3 条，实际 ${cues.length}: ${JSON.stringify(cues)}`);
  assert.match(cues[0].text, /鼠标/);
  assert.match(cues[1].text, /传感器/);
  assert.match(cues[2].text, /手感/);
  // 不重叠、落在父段内
  for (let i = 0; i < cues.length; i++) {
    assert.ok(cues[i].start >= parent.start - 1e-9, `cue ${i} start 越界`);
    assert.ok(cues[i].end <= parent.end + 1e-9, `cue ${i} end 越界`);
    assert.ok(cues[i].end > cues[i].start, `cue ${i} 时长应 > 0`);
    if (i > 0) {
      assert.ok(cues[i].start >= cues[i - 1].end - 1e-9, `cue ${i} 与前一条重叠`);
    }
  }
  assert.equal(cues[0].start, parent.start);
  assert.equal(cues[cues.length - 1].end, parent.end);
});

test('ASR 已返回多段时保留分段，短句不再无故切开', () => {
  const src = [
    { start: 0, end: 2.4, text: '这是一个鼠标。' },
    { start: 2.4, end: 5.0, text: '手感很好。' },
  ];
  const cues = refineSubtitleSegments(src);
  assert.equal(cues.length, 2);
  assert.match(cues[0].text, /鼠标/);
  assert.match(cues[1].text, /手感/);
  assert.equal(cues[0].start, 0);
  assert.equal(cues[1].end, 5.0);
});

test('历史案例口播含顿号/逗号时不会整段糊成一条', () => {
  const cues = refineSubtitleSegments([
    { start: 0, end: 6, text: '广东省最终兵器，听高燃歌曲，暴力炸金' },
  ]);
  assert.ok(cues.length >= 3, `应至少 3 条，实际 ${cues.length}`);
  assert.equal(cues[0].start, 0);
  assert.equal(cues[cues.length - 1].end, 6);
});

test('翻译结果少返回时也不会把多行合并成一行', () => {
  const segs = refineSubtitleSegments([
    { start: 0, end: 6, text: '这是一个鼠标，拥有很好的传感器，手感很好' },
  ]);
  assert.equal(segs.length, 3);
  // 模拟模型违规：只回了一句总译
  const zipped = zipTranslatedSubtitles(segs, ['This is a mouse with a great sensor and feels good.']);
  assert.equal(zipped.length, 3, '输出条数必须与切分后一致');
  assert.equal(zipped[0].text, 'This is a mouse with a great sensor and feels good.');
  // 缺的两行回退原文，而不是消失
  assert.equal(zipped[1].text, segs[1].text);
  assert.equal(zipped[2].text, segs[2].text);
  assert.equal(zipped[0].start, segs[0].start);
  assert.equal(zipped[2].end, segs[2].end);
});

test('splitPhraseText 与 allocatePhraseTimings 基本行为', () => {
  assert.deepEqual(splitPhraseText('你好。世界！'), ['你好。', '世界！']);
  const timed = allocatePhraseTimings(['短', '稍微长一点'], 0, 3);
  assert.equal(timed.length, 2);
  assert.ok(timed[0].end <= timed[1].start + 1e-9);
  assert.equal(timed[0].start, 0);
  assert.equal(timed[1].end, 3);
  // 长的那条应分到更多时间
  assert.ok((timed[1].end - timed[1].start) > (timed[0].end - timed[0].start));
});
