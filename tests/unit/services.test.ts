import { Packer } from 'docx';
import { describe, expect, it } from 'vitest';
import { createManualDocument, fitImage, toFileName } from '../../services/exportService';
import { describeApiError, fitAudio, fitFrames, parseManual } from '../../services/geminiService';
import { getSampleTimes } from '../../services/videoUtils';
import { encodeWav } from '../../services/wav';

const manual = { title: 'T', overview: 'O', steps: [{ title: 's', description: 'd', frameIndex: 0 }] };

describe('getSampleTimes', () => {
  it('短い動画は 2.5 秒ごとに切り出す', () => {
    expect(getSampleTimes(6)).toEqual([0, 2.5, 5]);
    expect(getSampleTimes(5)).toEqual([0, 2.5, 5]);
    expect(getSampleTimes(1)).toEqual([0]);
  });

  it('長い動画は枚数を抑えつつ最後まで切り出す', () => {
    const times = getSampleTimes(3600);
    expect(times.length).toBeLessThanOrEqual(240);
    expect(times.at(-1)).toBeGreaterThan(3580);
    expect(times.at(-1)).toBeLessThanOrEqual(3600);
  });
});

describe('parseManual', () => {
  it('正しい応答を読み取る', () => {
    expect(parseManual(JSON.stringify(manual))).toEqual(manual);
  });

  it.each([undefined, '', '{"title":"T","steps":[{"ti'])('途中で切れた応答 %j を断る', (text) => {
    expect(() => parseManual(text)).toThrow('途中で切れたか');
  });

  it.each([
    null,
    { ...manual, steps: undefined },
    { ...manual, steps: [{ title: 's', description: 'd', frameIndex: '0' }] },
  ])('形式の違う応答 %j を断る', (data) => {
    expect(() => parseManual(JSON.stringify(data))).toThrow('形式が正しくありません');
  });
});

describe('describeApiError', () => {
  const apiError = (status: number, message = '') => Object.assign(new Error(message), { status });

  it.each([
    [apiError(400, 'API key not valid'), 'APIキーが無効か'],
    [apiError(403), 'APIキーが無効か'],
    [apiError(400, 'Invalid argument'), '（400）'],
    [apiError(429), '利用上限'],
    [apiError(503), '（503）'],
    [new TypeError('Failed to fetch'), '接続できません'],
  ])('%s', (error, expected) => {
    expect(describeApiError(error)).toContain(expected);
  });
});

it('送信の上限を超えるときは音声を外す', () => {
  const frame = { dataUrl: 'x'.repeat(1000), width: 1, height: 1 };
  expect(fitAudio([frame], 'audio')).toBe('audio');
  expect(fitAudio([frame], 'x'.repeat(95_000_000))).toBeNull();
});

it('静止画だけで上限を超えるときは、全体から均等に間引く', () => {
  const frames = Array.from({ length: 5 }, (_, i) => ({ dataUrl: `${i}`.repeat(10), width: 1, height: 1 }));
  expect(fitFrames(frames, 50)).toBe(frames);
  expect(fitFrames(frames, 30)).toEqual([frames[0], frames[2], frames[4]]);
});

it('複数チャンネルを平均した 16kHz モノラルの WAV を作る', async () => {
  const view = new DataView(await encodeWav([new Float32Array([1, 0.5]), new Float32Array([1, -0.5])]).arrayBuffer());
  expect(view.byteLength).toBe(48);
  expect(view.getUint32(24, true)).toBe(16000);
  expect([view.getInt16(44, true), view.getInt16(46, true)]).toEqual([32767, 0]);
});

describe('Word 出力', () => {
  it('縦長の画像も縦横比を保つ', () => {
    expect(fitImage({ width: 1280, height: 720 })).toEqual({ width: 500, height: 281 });
    expect(fitImage({ width: 360, height: 640 })).toEqual({ width: 338, height: 600 });
  });

  it('ファイル名に使えない文字を置き換える', () => {
    expect(toFileName('A/B: 手順?')).toBe('A_B_手順__manual.docx');
    expect(toFileName('  ')).toBe('manual_manual.docx');
  });

  it('画像のない手順があっても書き出せる', async () => {
    const data = await Packer.toBuffer(
      createManualDocument({ ...manual, steps: [{ title: 's', description: '1行目\n2行目', frameIndex: 99 }] }, [])
    );
    expect(data.subarray(0, 2).toString()).toBe('PK');
  });
});
