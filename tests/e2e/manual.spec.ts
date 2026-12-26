import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type Request } from '@playwright/test';

const API_KEY = 'e2e-dummy-key';
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

const manual = {
  title: 'ログイン手順',
  overview: '社内システムへのログイン方法です。',
  steps: [{ title: 'ログインを押す', description: '右上のボタンを押します。', frameIndex: 1 }],
};

/** 本物の Gemini には接続せず、送信内容だけを受け取る */
const mockGemini = async (page: Page, response = { status: 200, json: {} as object }) => {
  const requests: Request[] = [];
  await page.route(/^https?:\/\/(?!localhost)/, async (route) => {
    if (new URL(route.request().url()).hostname !== 'generativelanguage.googleapis.com') return route.abort();
    requests.push(route.request());
    await route.fulfill(response);
  });
  return requests;
};

const success = {
  status: 200,
  json: { candidates: [{ content: { parts: [{ text: JSON.stringify(manual) }] } }] },
};

const upload = async (page: Page, file: Parameters<ReturnType<Page['locator']>['setInputFiles']>[0]) => {
  await page.goto('/');
  await page.getByLabel('Gemini APIキー').fill(API_KEY);
  await page.locator('input[type=file]').setInputFiles(file);
};

const sentMedia = (request: Request) => {
  const parts: { inlineData?: { mimeType: string; data: string } }[] = request.postDataJSON().contents[0].parts;
  const media = parts.flatMap((part) => part.inlineData ?? []);
  return {
    images: media.filter(({ mimeType }) => mimeType === 'image/jpeg'),
    audio: media.filter(({ mimeType }) => mimeType.startsWith('audio/')),
  };
};

test('ビルド時の環境変数のキーが配信ファイルに入らない', async () => {
  const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
  const files = (await readdir(dist, { recursive: true })).filter((name) => /\.(js|html|css)$/.test(name));
  expect(files.length).toBeGreaterThan(2);
  for (const name of files) {
    expect(await readFile(dist + name, 'utf8'), name).not.toContain('BUILD_TIME_KEY_SENTINEL');
  }
});

test('キーを入力するまで動画を選べない', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('input[type=file]')).toBeDisabled();
  await page.getByLabel('Gemini APIキー').fill(API_KEY);
  await expect(page.locator('input[type=file]')).toBeEnabled();
});

test('動画からマニュアルを作り、編集して Word で保存できる', async ({ page }) => {
  const requests = await mockGemini(page, success);
  await upload(page, fixture('with-audio.webm'));

  const title = page.getByLabel('マニュアルのタイトル');
  await expect(title).toHaveValue(manual.title);
  await expect(page.getByAltText('手順 1 の画面')).toBeVisible();

  expect(requests).toHaveLength(1);
  expect(requests[0].headers()['x-goog-api-key']).toBe(API_KEY);
  const { images, audio } = sentMedia(requests[0]);
  expect(images).toHaveLength(3);
  expect(audio.map(({ mimeType }) => mimeType)).toEqual(['audio/wav']);
  const samples = Buffer.from(audio[0].data, 'base64').subarray(44);
  const peak = Math.max(...Array.from({ length: samples.length / 2 }, (_, i) => samples.readInt16LE(i * 2)));
  expect(peak).toBeGreaterThan(1000);

  await title.fill('改訂 手順');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Wordへ出力' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('改訂_手順_manual.docx');
  expect((await readFile(await file.path())).subarray(0, 2).toString()).toBe('PK');
});

test('長さの情報がない録画も処理できる', async ({ page }) => {
  const requests = await mockGemini(page, success);
  await upload(page, fixture('no-duration.webm'));
  await expect(page.getByLabel('マニュアルのタイトル')).toBeVisible();
  expect(sentMedia(requests[0]).images).toHaveLength(3);
});

test('音声のない動画は映像だけを送る', async ({ page }) => {
  const requests = await mockGemini(page, success);
  await upload(page, fixture('portrait-silent.webm'));
  await expect(page.getByLabel('マニュアルのタイトル')).toBeVisible();
  expect(sentMedia(requests[0]).audio).toHaveLength(0);
});

test('読み込めない動画はエラーを表示し、キーを残して最初に戻れる', async ({ page }) => {
  await upload(page, { name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') });
  await expect(page.getByText('動画を読み込めませんでした')).toBeVisible();
  await page.getByRole('button', { name: 'もう一度試す' }).click();
  await expect(page.getByLabel('Gemini APIキー')).toHaveValue(API_KEY);
});

test('無効なキーは日本語で知らせる', async ({ page }) => {
  await mockGemini(page, {
    status: 400,
    json: { error: { code: 400, message: 'API key not valid.', status: 'INVALID_ARGUMENT' } },
  });
  await upload(page, fixture('portrait-silent.webm'));
  await expect(page.getByText('APIキーが無効か')).toBeVisible();
});
