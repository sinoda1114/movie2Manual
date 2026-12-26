import { FrameData } from '../types';
import { AUDIO_SAMPLE_RATE, encodeWav } from './wav';

const SAMPLE_INTERVAL_SECONDS = 2.5;
// 長い動画では間隔を広げ、Gemini のインライン送信の上限 (100MB) に収める
const MAX_FRAMES = 240;
const MAX_HEIGHT = 720;
const JPEG_QUALITY = 0.6;
// decodeAudioData はファイル全体をメモリに載せるため、大きすぎる動画では音声を使わない
const MAX_AUDIO_SOURCE_BYTES = 500 * 1024 * 1024;

export const getSampleTimes = (duration: number): number[] => {
  const interval = Math.max(SAMPLE_INTERVAL_SECONDS, duration / (MAX_FRAMES - 1));
  const count = Math.min(MAX_FRAMES, Math.floor(duration / interval) + 1);
  return Array.from({ length: count }, (_, i) => Math.min(duration, i * interval));
};

const readAsBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/**
 * 動画の音声を WAV の base64 にする。音声トラックがない場合や読み取れない場合は null。
 */
export const extractAudioFromVideo = async (videoFile: File): Promise<string | null> => {
  if (videoFile.size > MAX_AUDIO_SOURCE_BYTES) return null;
  try {
    const context = new OfflineAudioContext(1, 1, AUDIO_SAMPLE_RATE);
    const audio = await context.decodeAudioData(await videoFile.arrayBuffer());
    const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
    return await readAsBase64(encodeWav(channels));
  } catch (error) {
    console.warn('音声を取り出せないため、映像だけで続けます:', error);
    return null;
  }
};

const waitForVideo = (video: HTMLVideoElement, event: 'loadedmetadata' | 'seeked', start: () => void): Promise<void> =>
  new Promise((resolve, reject) => {
    const cleanUp = () => {
      video.removeEventListener(event, onDone);
      video.removeEventListener('error', onError);
    };
    const onDone = () => {
      cleanUp();
      resolve();
    };
    const onError = () => {
      cleanUp();
      reject(new Error('動画を読み込めませんでした。対応していない形式か、ファイルが壊れている可能性があります。'));
    };
    video.addEventListener(event, onDone);
    video.addEventListener('error', onError);
    start();
  });

const seek = (video: HTMLVideoElement, time: number) =>
  waitForVideo(video, 'seeked', () => {
    video.currentTime = time;
  });

/**
 * 動画から一定間隔で静止画を切り出す。処理はすべてブラウザ内で行う。
 */
export const extractFramesFromVideo = async (
  videoFile: File,
  onProgress: (percent: number) => void
): Promise<FrameData[]> => {
  const video = document.createElement('video');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvasコンテキストを作成できませんでした');

  // 中身が動画でないファイルも動画としてだけ扱うよう、種類を指定し直す
  const type = videoFile.type.startsWith('video/') ? videoFile.type : 'video/mp4';
  const url = URL.createObjectURL(new Blob([videoFile], { type }));
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    await waitForVideo(video, 'loadedmetadata', () => {
      video.src = url;
    });

    // ブラウザで録画した WebM には長さの情報がなく duration が Infinity になる。
    // 末尾より先へシークすると、ブラウザが実際の長さを求める
    if (!Number.isFinite(video.duration)) await seek(video, Number.MAX_SAFE_INTEGER);
    if (!Number.isFinite(video.duration)) throw new Error('動画の長さを読み取れませんでした。');
    if (!video.videoWidth || !video.videoHeight) throw new Error('映像が含まれていないファイルです。');

    const scale = Math.min(1, MAX_HEIGHT / video.videoHeight);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);

    const frames: FrameData[] = [];
    const times = getSampleTimes(video.duration);
    for (const [index, time] of times.entries()) {
      await seek(video, time);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push({
        dataUrl: canvas.toDataURL('image/jpeg', JPEG_QUALITY),
        width: canvas.width,
        height: canvas.height,
      });
      onProgress(Math.round(((index + 1) / times.length) * 100));
    }
    return frames;
  } finally {
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
};
