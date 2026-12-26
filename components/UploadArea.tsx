import React, { useState } from 'react';

interface UploadAreaProps {
  onFileSelect: (file: File) => void;
  disabled: boolean;
}

const UploadArea: React.FC<UploadAreaProps> = ({ onFileSelect, disabled }) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = () => setIsDragging(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (disabled || !file) return;
    if (file.type.startsWith('video/')) {
      onFileSelect(file);
    } else {
      alert("有効な動画ファイルをドロップしてください。");
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onFileSelect(file);
  };

  return (
    <label
      className={`
        relative w-full mx-auto rounded-2xl border-2 border-dashed transition-all duration-300
        flex flex-col items-center justify-center p-16 text-center
        backdrop-blur-sm focus-within:ring-4 focus-within:ring-indigo-200
        ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}
        ${isDragging
          ? 'border-indigo-400 bg-indigo-50/80 shadow-2xl scale-[1.02] ring-4 ring-indigo-100'
          : 'border-slate-300/60 bg-white/80 hover:border-indigo-300 hover:bg-indigo-50/50 shadow-lg hover:shadow-xl'}
      `}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        type="file"
        id="fileInput"
        className="sr-only"
        accept="video/*"
        disabled={disabled}
        onChange={handleInputChange}
      />

      <div className={`p-5 rounded-2xl mb-6 transition-all duration-300 ${isDragging ? 'bg-gradient-to-br from-indigo-100 to-purple-100 scale-110' : 'bg-gradient-to-br from-slate-50 to-indigo-50'}`}>
        <svg xmlns="http://www.w3.org/2000/svg" className={`h-12 w-12 transition-colors duration-300 ${isDragging ? 'text-indigo-600' : 'text-slate-400'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
        </svg>
      </div>

      <h3 className="text-2xl font-bold text-slate-800 mb-3">
        {disabled ? 'APIキーを入力すると選択できます' : isDragging ? '動画をドロップ' : '画面収録動画をアップロード'}
      </h3>
      <p className="text-slate-600 mb-8 max-w-md text-lg leading-relaxed">
        .mp4, .mov, .webm ファイルをここにドラッグ＆ドロップしてください。解析してマニュアルを生成します。
      </p>

      <div className="bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200/50 shadow-sm px-5 py-2 rounded-full text-sm text-slate-600 font-medium">
        推奨: 短い録画（1〜5分程度）
      </div>
    </label>
  );
};

export default UploadArea;
