import React from 'react';

interface ApiKeyInputProps {
  value: string;
  onChange: (value: string) => void;
}

const ApiKeyInput: React.FC<ApiKeyInputProps> = ({ value, onChange }) => (
  <div className="text-left">
    <label htmlFor="apiKey" className="block text-sm font-medium text-slate-700 mb-2">
      Gemini APIキー
    </label>
    <input
      id="apiKey"
      type="password"
      autoComplete="off"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
    />
    <p className="mt-2 text-sm text-slate-500">
      キーは
      <a
        href="https://aistudio.google.com/apikey"
        target="_blank"
        rel="noreferrer"
        className="text-indigo-600 underline"
      >
        Google AI Studio
      </a>
      で作成できます。このページを開いている間だけ使い、保存しません。利用料金はキーの持ち主にかかります。
    </p>
  </div>
);

export default ApiKeyInput;
