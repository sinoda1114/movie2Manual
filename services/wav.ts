export const AUDIO_SAMPLE_RATE = 16000;

const HEADER_BYTES = 44;

/** 各チャンネルを平均して、16bit モノラルの WAV にする */
export const encodeWav = (channels: Float32Array[]): Blob => {
  const length = channels[0].length;
  const view = new DataView(new ArrayBuffer(HEADER_BYTES + length * 2));
  const writeText = (offset: number, text: string) =>
    [...text].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));

  writeText(0, 'RIFF');
  view.setUint32(4, HEADER_BYTES - 8 + length * 2, true);
  writeText(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, AUDIO_SAMPLE_RATE, true);
  view.setUint32(28, AUDIO_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, length * 2, true);

  for (let i = 0; i < length; i++) {
    let sum = 0;
    for (const channel of channels) sum += channel[i];
    const sample = Math.max(-1, Math.min(1, sum / channels.length));
    view.setInt16(HEADER_BYTES + i * 2, Math.round(sample * 0x7fff), true);
  }
  return new Blob([view], { type: 'audio/wav' });
};
