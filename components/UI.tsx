import React from 'react';
import { AspectRatio, PreviewState } from '../types';
import { IconEye, IconRefresh, IconDownload, IconX, IconUpload } from './Icons';

// --- Neon Buttons ---
export const NeonButton = ({
  icon: Icon,
  label,
  onClick,
  variant = 'cyan'
}: {
  icon?: React.ElementType;
  label?: string;
  onClick?: () => void;
  variant?: 'cyan' | 'red';
}) => {
  const colorClass = variant === 'cyan' 
    ? "border-[#00ff9a] text-[#00ff9a] shadow-[#00ff9a]/20 hover:shadow-[#00ff9a]/60 hover:bg-[#00ff9a]/10" 
    : "border-red-500 text-red-500 shadow-red-500/20 hover:shadow-red-500/60 hover:bg-red-500/10";
    
  return (
    <button
      onClick={onClick}
      className={`group flex items-center justify-center gap-2 px-3 py-1.5 rounded-full border border-opacity-50 transition-all duration-300 ${colorClass}`}
    >
      {Icon && <Icon className="w-4 h-4" />}
      {label && <span className="text-xs font-bold tracking-wide">{label}</span>}
    </button>
  );
};

// --- Action Bar for Images ---
export const ImageActionBar = ({ 
    onPreview, onRegen, onDownload, onDelete 
}: { 
    onPreview: () => void; 
    onRegen: () => void; 
    onDownload: () => void;
    onDelete?: () => void;
}) => (
  <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-3 opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-10">
    <NeonButton icon={IconEye} onClick={onPreview} />
    <NeonButton icon={IconRefresh} onClick={onRegen} />
    <NeonButton icon={IconDownload} onClick={onDownload} />
  </div>
);

// --- Delete Button ---
export const DeleteButton = ({ onClick }: { onClick: () => void }) => (
    <button 
        onClick={onClick}
        className="absolute top-2 right-2 p-1 bg-black/50 hover:bg-red-500/80 rounded-full text-white transition-colors z-20"
    >
        <IconX className="w-4 h-4" />
    </button>
);

// --- Ratio Selector ---
export const RatioSelector = ({ value, onChange }: { value: AspectRatio; onChange: (v: AspectRatio) => void }) => {
  const ratios: AspectRatio[] = ['1:1', '4:3', '16:9', '9:16', '4:5'];
  
  // Updated Styles for "Popped" Neon Effect
  const activeStyle = "bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_14px_rgba(56,189,248,0.8)]";
  const inactiveStyle = "bg-slate-900/40 border-cyan-500/40 text-cyan-300 shadow-[0_0_10px_rgba(15,23,42,0.6)] hover:bg-cyan-500/10";

  return (
    <div className="flex flex-col gap-2 my-4">
      <label className="text-sm text-gray-400 font-semibold uppercase tracking-wider">Tỷ lệ khung hình</label>
      <div className="flex flex-wrap gap-2">
        {ratios.map((r) => (
          <button
            key={r}
            onClick={() => onChange(r)}
            className={`px-4 py-1.5 rounded-full text-xs font-medium border transition-all duration-200 ${value === r ? activeStyle : inactiveStyle}`}
          >
            {r}
          </button>
        ))}
      </div>
    </div>
  );
};

// --- Upload Zone ---
export const UploadZone = ({ 
  label = "Upload Ảnh", 
  onChange 
}: { 
  label?: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void 
}) => {
  return (
    <div className="border-2 border-dashed border-gray-700 hover:border-cyan-500/50 rounded-xl p-6 flex flex-col items-center justify-center text-gray-500 hover:text-cyan-400 hover:bg-cyan-500/5 transition-all cursor-pointer relative mb-4 group">
      <IconUpload className="w-8 h-8 mb-2 group-hover:scale-110 transition-transform" />
      <span className="text-sm font-medium">{label}</span>
      <input 
        type="file" 
        className="absolute inset-0 opacity-0 cursor-pointer" 
        onChange={onChange}
        accept="image/*"
      />
    </div>
  );
};

// --- Modal ---
export const PreviewModal = ({ 
  preview, 
  onClose 
}: { 
  preview: PreviewState; 
  onClose: () => void 
}) => {
  if (!preview.url) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="relative bg-[#1a1a1e] rounded-2xl max-w-5xl max-h-[90vh] overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.5)] border border-gray-800">
        <button 
          onClick={onClose} 
          className="absolute top-4 right-4 z-10 p-2 bg-black/60 hover:bg-red-500 rounded-full text-white transition-all"
        >
          <IconX className="w-6 h-6" />
        </button>

        <div className="p-2 flex items-center justify-center h-full w-full">
          {preview.type === 'image' ? (
            <img 
              src={preview.url} 
              alt="Preview" 
              className="max-w-full max-h-[85vh] object-contain rounded-lg"
            />
          ) : (
            <div className="p-12 w-[400px] flex flex-col items-center gap-6">
               <div className="w-24 h-24 rounded-full bg-gradient-to-br from-cyan-500 to-purple-600 animate-pulse flex items-center justify-center shadow-[0_0_30px_rgba(6,182,212,0.5)]">
                 <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
               </div>
               <audio controls autoPlay src={preview.url} className="w-full" />
               <p className="text-cyan-300 font-mono text-sm">Playing generated audio...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};