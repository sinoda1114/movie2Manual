import { FrameData, GeneratedManual, ManualStep } from '../types';

const MODEL_NAME = 'gemini-3-flash-preview';
// Gemini のインライン送信の上限は 100MB。指示文や JSON の分の余裕を残す
const MAX_INLINE_CHARS = 95_000_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isStep = (value: unknown): value is ManualStep =>
  isRecord(value) &&
  typeof value.title === 'string' &&
  typeof value.description === 'string' &&
  Number.isInteger(value.frameIndex);

export const parseManual = (text: string | undefined): GeneratedManual => {
  let data: unknown;
  try {
    data = JSON.parse(text ?? '');
  } catch (cause) {
    throw new Error('AIの応答が途中で切れたか、空でした。短い動画でもう一度お試しください。', { cause });
  }
  if (
    !isRecord(data) ||
    typeof data.title !== 'string' ||
    typeof data.overview !== 'string' ||
    !Array.isArray(data.steps) ||
    !data.steps.every(isStep)
  ) {
    throw new Error('AIの応答の形式が正しくありませんでした。もう一度お試しください。');
  }
  return { title: data.title, overview: data.overview, steps: data.steps };
};

export const describeApiError = (error: unknown): string => {
  const status = isRecord(error) ? error.status : undefined;
  const message = error instanceof Error ? error.message : '';
  if (status === 401 || status === 403 || (status === 400 && /API[ _]key/i.test(message))) {
    return 'APIキーが無効か、Gemini APIを使う権限がありません。キーを確認してください。';
  }
  if (status === 429) return 'Gemini APIの利用上限に達しました。時間をおいてもう一度お試しください。';
  if (status === 413) return '動画が大きすぎます。短い動画でもう一度お試しください。';
  if (typeof status === 'number') return `Gemini APIでエラーが発生しました（${status}）。時間をおいてもう一度お試しください。`;
  return 'Gemini APIに接続できませんでした。通信環境を確認してください。';
};

const countChars = (frames: FrameData[]) => frames.reduce((sum, frame) => sum + frame.dataUrl.length, 0);

/** 上限に収まるまで1枚おきに間引く。手順の frameIndex は間引いた後の配列を指す */
export const fitFrames = (frames: FrameData[], maxChars = MAX_INLINE_CHARS): FrameData[] =>
  countChars(frames) <= maxChars || frames.length <= 1
    ? frames
    : fitFrames(frames.filter((_, i) => i % 2 === 0), maxChars);

/** 上限を超えるときは、映像を優先して音声を外す */
export const fitAudio = (frames: FrameData[], audioBase64: string | null): string | null =>
  audioBase64 && countChars(frames) + audioBase64.length <= MAX_INLINE_CHARS ? audioBase64 : null;

export const generateManualFromFrames = async (
  apiKey: string,
  frames: FrameData[],
  extractedAudio: string | null
): Promise<GeneratedManual> => {
  const { GoogleGenAI, Type } = await import('@google/genai');
  const audioBase64 = fitAudio(frames, extractedAudio);

  const promptText = `
    あなたは画面収録動画から「操作マニュアル」を作成する熟練したテクニカルライターです。
    
    入力: 動画から数秒ごとに切り出されたスクリーンショットのシーケンス${audioBase64 ? 'と、動画の音声トラック' : ''}。
    
    重要な方針: このマニュアルは初心者でも完璧に再現できるよう、すべての操作を詳細に記録する必要があります。
    
    タスク:
    1. 画面の変化やユーザー操作を注意深く観察し、すべての操作ステップを詳細に抽出してください。${audioBase64 ? '音声の説明やナレーションも参考にして、操作の意図や目的をより正確に理解してください。' : ''}
    2. 各ユーザー操作（クリック、入力、選択、ナビゲーション、ボタン押下など）を個別のステップとして記録してください。小さな操作でも統合せず、それぞれを独立したステップにしてください。
    3. 画面が完全に静止しているフレーム（数秒間変化がない場合）のみを無視してください。遷移アニメーション中や操作中のフレームは必ず含めてください。
    4. 各ステップについて、以下の情報を提供してください:
       - 簡潔で明確な「タイトル」（例：「ログインボタンをクリック」「ユーザー名を入力」）
       - 詳細な「説明文」（何を、どこで、どのように操作するかを具体的に記述。${audioBase64 ? '音声の説明がある場合は、それも参考にしてください。' : ''}）
       - そのステップを最もよく表す画像の 'frameIndex'（クリック直前、入力中、結果表示など、操作の状態が明確に分かるフレームを選択）
    5. マニュアル全体のタイトルと概要（はじめに）を作成してください。${audioBase64 ? '音声の説明を参考にして、より正確で詳細な概要を作成してください。' : ''}
    
    注意: ステップ数を減らすために操作を統合しないでください。ユーザーが行うすべての操作を個別のステップとして記録することが重要です。
    
    有効なJSONのみを返してください。
  `;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING, description: "マニュアル全体のタイトル" },
      overview: { type: Type.STRING, description: "プロセスの概要や目的（はじめに）" },
      steps: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: "操作のタイトル（例：「設定をクリック」）" },
            description: { type: Type.STRING, description: "詳細な指示（例：「右上の歯車アイコンを探してクリックします。」）" },
            frameIndex: { type: Type.INTEGER, description: "このステップを最もよく表す入力画像のインデックス" }
          },
          required: ["title", "description", "frameIndex"]
        }
      }
    },
    required: ["title", "overview", "steps"]
  };

  // プレビュー版のモデルは SDK の既定の v1 では使えないことがあるため、v1beta を指定する
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } });
  const response = await ai.models
    .generateContent({
      model: MODEL_NAME,
      contents: {
        parts: [
          { text: promptText },
          ...frames.map((frame) => ({
            inlineData: { mimeType: 'image/jpeg', data: frame.dataUrl.split(',')[1] },
          })),
          ...(audioBase64 ? [{ inlineData: { mimeType: 'audio/wav', data: audioBase64 } }] : []),
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema,
        systemInstruction: "あなたはプロフェッショナルなドキュメント作成アシスタントです。清潔で分かりやすく、役に立つ日本語のテキストを出力してください。",
      },
    })
    .catch((cause: unknown) => {
      throw new Error(describeApiError(cause), { cause });
    });

  return parseManual(response.text);
};
