import React, { useState, useEffect, useRef } from 'react';
import { GoogleGenAI, Modality } from "@google/genai";
import { AspectRatio } from '../types';
import { RatioSelector, NeonButton, ImageActionBar, DeleteButton, UploadZone } from '../components/UI';
import { 
  IconScissors, IconRefresh, IconLayout, IconCamera, IconPlaneTopView, 
  IconUser, IconType, IconEdit, IconFileText, IconMic, IconSparkles, IconCopy,
  IconPlay, IconDownload, IconX, IconEye
} from '../components/Icons';

// --- CONSTANTS ---
const DEFAULT_IMAGE_COUNT = 2;

// --- STYLING CONSTANTS ---
const PRIMARY_BUTTON_CLASS = "w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 text-slate-950 font-semibold py-3 md:py-3.5 shadow-[0_0_18px_rgba(56,189,248,0.55)] border border-cyan-300/70 transition hover:translate-y-[-1px] hover:shadow-[0_0_24px_rgba(129,140,248,0.8)]";
const CHIP_BASE_CLASS = "rounded-full border border-cyan-500/40 bg-slate-900/40 text-cyan-300 text-xs px-4 py-1.5 shadow-[0_0_10px_rgba(15,23,42,0.6)] hover:bg-cyan-500/10 transition-all";
const CHIP_ACTIVE_CLASS = "rounded-full bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_14px_rgba(56,189,248,0.8)] text-xs px-4 py-1.5 font-bold transition-all";

// --- Shared Helpers ---

const getRandomImage = (seed: number) => `https://picsum.photos/seed/${seed}/800/800`;

const fileToGenerativePart = async (file: File) => {
  return new Promise<{ inlineData: { data: string; mimeType: string } }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = (reader.result as string).split(',')[1];
      resolve({
        inlineData: {
          data: base64String,
          mimeType: file.type,
        },
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

// Helper to convert raw PCM data to WAV format
const pcmToWav = (pcmData: Uint8Array, sampleRate: number = 24000): Blob => {
    const buffer = new ArrayBuffer(44 + pcmData.length);
    const view = new DataView(buffer);

    const writeString = (offset: number, string: string) => {
        for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
        }
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + pcmData.length, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // Byte rate
    view.setUint16(32, 2, true); // Block align
    view.setUint16(34, 16, true); // Bits per sample
    writeString(36, 'data');
    view.setUint32(40, pcmData.length, true);

    new Uint8Array(buffer).set(pcmData, 44);
    
    return new Blob([buffer], { type: 'audio/wav' });
};

// Get target dimensions based on ratio string
const getSizeFromRatio = (ratio: AspectRatio): { width: number; height: number } => {
  const base = 1024;
  switch (ratio) {
    case '1:1': return { width: base, height: base };
    case '4:3': return { width: base, height: Math.round(base * 3 / 4) };
    case '16:9': return { width: base, height: Math.round(base * 9 / 16) };
    case '9:16': return { width: base, height: Math.round(base * 16 / 9) };
    case '4:5': return { width: base, height: Math.round(base * 5 / 4) }; // Standard portrait for social
    default: return { width: base, height: base };
  }
};

// Helper for Product Extract: Crop transparent background + pad to ratio (Contain)
const processProductImage = async (base64Data: string, ratio: AspectRatio): Promise<string> => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) { reject("No context"); return; }
            
            ctx.drawImage(img, 0, 0);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imageData.data;
            
            let minX = canvas.width, minY = canvas.height, maxX = 0, maxY = 0;
            let found = false;

            // Scan for non-transparent pixels
            for (let y = 0; y < canvas.height; y++) {
                for (let x = 0; x < canvas.width; x++) {
                    const alpha = data[(y * canvas.width + x) * 4 + 3];
                    if (alpha > 10) { // Threshold to ignore near-transparent noise
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                        found = true;
                    }
                }
            }

            if (!found) { resolve(base64Data); return; }

            // Add margin (5%)
            const bboxW = maxX - minX;
            const bboxH = maxY - minY;
            const margin = Math.max(bboxW, bboxH) * 0.05; 
            
            const cropX = Math.max(0, minX - margin);
            const cropY = Math.max(0, minY - margin);
            const cropW = Math.min(canvas.width - cropX, bboxW + margin * 2);
            const cropH = Math.min(canvas.height - cropY, bboxH + margin * 2);

            // Target dimensions based on selected Ratio
            const { width: targetW, height: targetH } = getSizeFromRatio(ratio);
            const finalCanvas = document.createElement('canvas');
            finalCanvas.width = targetW;
            finalCanvas.height = targetH;
            const fCtx = finalCanvas.getContext('2d');
            if(!fCtx) { reject("No final context"); return; }

            // Calculate scaling to 'contain' the crop in target
            const scale = Math.min(targetW / cropW, targetH / cropH);
            const drawW = cropW * scale;
            const drawH = cropH * scale;
            const drawX = (targetW - drawW) / 2;
            const drawY = (targetH - drawH) / 2;

            fCtx.drawImage(canvas, cropX, cropY, cropW, cropH, drawX, drawY, drawW, drawH);
            resolve(finalCanvas.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = base64Data;
    });
};

// Helper for Ad Composite: Force Crop to Ratio (Center Crop / Cover)
const forceImageRatio = async (base64Data: string, ratio: AspectRatio): Promise<string> => {
     return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const { width: targetW, height: targetH } = getSizeFromRatio(ratio);
            const targetAspect = targetW / targetH;
            const imgAspect = img.width / img.height;
            
            let cropW, cropH, cropX, cropY;

            if (imgAspect > targetAspect) {
                // Image is wider than target -> crop width
                cropH = img.height;
                cropW = img.height * targetAspect;
                cropX = (img.width - cropW) / 2;
                cropY = 0;
            } else {
                // Image is taller than target -> crop height
                cropW = img.width;
                cropH = img.width / targetAspect;
                cropX = 0;
                cropY = (img.height - cropH) / 2;
            }

            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if(!ctx) { reject("No context"); return; }

            ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = base64Data;
     });
}

// Convert UI Ratio to Gemini API supported string
const getGeminiAspectRatio = (r: AspectRatio): string => {
    if (r === '4:5') return '3:4'; // Fallback to closest vertical
    return r;
};

// Helper to map UI category selection to detailed prompt description
const getCategoryDescription = (type: string): string => {
    switch (type) {
        case "Áo Thun / Sơ mi": return "áo thun hoặc áo sơ mi";
        case "Quần Jean / Short": return "quần dài hoặc quần short";
        case "Váy / Đầm": return "váy hoặc đầm";
        case "Giày Dép": return "giày hoặc dép";
        case "Túi xách": return "túi xách";
        case "Phụ kiện": return "phụ kiện thời trang như mắt kính, đồng hồ, dây chuyền...";
        default: return "sản phẩm thời trang chính trong ảnh";
    }
};

interface BaseViewProps {
  onOpenPreview: (url: string, type: 'image' | 'audio') => void;
}

// ----------------------------------------------------------------------
// 1. PRODUCT EXTRACT VIEW
// ----------------------------------------------------------------------
export const ProductExtractView: React.FC<BaseViewProps> = ({ onOpenPreview }) => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [ratio, setRatio] = useState<AspectRatio>('1:1');
  const [imgFile, setImgFile] = useState<File | null>(null);
  
  const [selectedType, setSelectedType] = useState('Áo Thun / Sơ mi');

  const handleRun = async () => {
    if (!imgFile) return;
    setLoading(true);

    try {
      const imagePart = await fileToGenerativePart(imgFile);
      const categoryDesc = getCategoryDescription(selectedType);

      // UPDATED PROMPT: Specific instruction to remove human model and keep only product
      const prompt = `Bạn là hệ thống tách sản phẩm từ ảnh người mẫu.

Nhiệm vụ:
- Chỉ giữ lại SẢN PHẨM chính thuộc loại: ${categoryDesc}.
- Loại bỏ hoàn toàn người mẫu, cơ thể, da, mặt, tóc, tay chân, quần áo khác, phông nền và mọi vật thể không phải sản phẩm.
- Giữ nguyên hình dạng, chi tiết, màu sắc, chất liệu của sản phẩm.
- Kết quả phải là ảnh PNG với nền trong suốt, chỉ hiển thị đúng sản phẩm, không còn phần cơ thể người.

Nếu sản phẩm đang được người mẫu mặc hoặc cầm trên tay:
- Hãy tách riêng chính sản phẩm đó ra khỏi người mẫu.
- Không được để lộ phần thân, da, mặt, tay chân của người mẫu trong kết quả cuối.`;

      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [imagePart, { text: prompt }],
        },
      });

      let foundImage = false;
      if (response.candidates?.[0]?.content?.parts) {
        for (const part of response.candidates[0].content.parts) {
          if (part.inlineData && part.inlineData.data) {
            const base64Image = `data:image/png;base64,${part.inlineData.data}`;
            
            // PROCESS IMAGE: Mask + Crop to Subject + Resize to Ratio
            const processedImage = await processProductImage(base64Image, ratio);
            
            setResult(processedImage);
            foundImage = true;
            break;
          }
        }
      }
      
      if (!foundImage && response.text) {
             alert("Model Output Text: " + response.text);
      }

    } catch (error) {
      console.error("API Error:", error);
      alert("Có lỗi xảy ra khi gọi AI. Vui lòng kiểm tra API Key hoặc thử lại.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `product-extract-${Date.now()}.png`;
    a.click();
  };

  return (
    <div className="grid grid-cols-2 gap-8 h-full">
      {/* Left Column */}
      <div className="flex flex-col gap-6 p-2">
        <div className="flex items-center gap-3 text-cyan-400 mb-2">
          <div className="p-2 bg-cyan-900/30 rounded-lg"><IconScissors className="w-6 h-6" /></div>
          <h2 className="text-2xl font-bold">Tách Sản Phẩm</h2>
        </div>

        <UploadZone onChange={(e) => setImgFile(e.target.files?.[0] || null)} />
        {imgFile && <p className="text-sm text-green-400 -mt-4 pl-1">Đã chọn: {imgFile.name}</p>}

        <div className="flex flex-col gap-2">
          <label className="text-sm text-gray-400 font-semibold uppercase">Loại Sản Phẩm</label>
          <select 
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white focus:border-cyan-500 focus:outline-none transition-colors"
          >
            <option value="Áo Thun / Sơ mi">Áo Thun / Sơ mi</option>
            <option value="Quần Jean / Short">Quần Jean / Short</option>
            <option value="Váy / Đầm">Váy / Đầm</option>
            <option value="Giày Dép">Giày Dép</option>
            <option value="Túi xách">Túi xách</option>
            <option value="Phụ kiện">Phụ kiện (Mũ, Kính...)</option>
            <option value="Sản phẩm khác">Sản phẩm khác</option>
          </select>
        </div>

        <RatioSelector value={ratio} onChange={setRatio} />

        <div className="flex gap-3 mt-4">
          <button 
            onClick={handleRun}
            className={`${PRIMARY_BUTTON_CLASS} ${!imgFile || loading ? 'opacity-70 cursor-not-allowed' : ''}`}
          >
            {loading ? 'Đang Xử Lý...' : <><IconScissors className="w-5 h-5" /> Tách Sản Phẩm Ngay</>}
          </button>
        </div>
      </div>

      {/* Right Column */}
      <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-6 flex flex-col items-center justify-center relative overflow-hidden group">
        <h3 className="absolute top-4 left-4 text-xs font-bold text-gray-500 uppercase tracking-widest">Kết Quả Hoàn Thành</h3>
        
        {result ? (
          <div className="relative w-full h-full flex items-center justify-center">
            <img src={result} alt="Result" className="max-w-full max-h-[60vh] object-contain rounded-lg shadow-2xl" />
            <DeleteButton onClick={() => setResult(null)} />
            <div className="absolute bottom-6">
                <div className="flex gap-4">
                     <NeonButton icon={IconEye} label="Preview" onClick={() => onOpenPreview(result, 'image')} />
                     <NeonButton icon={IconRefresh} label="Tạo lại" onClick={handleRun} />
                     <NeonButton icon={IconDownload} label="Download" onClick={() => handleDownload(result)} />
                </div>
            </div>
          </div>
        ) : (
          <div className="text-center text-gray-500">
             <IconScissors className="w-16 h-16 mx-auto mb-4 opacity-20" />
             <p>Hãy upload ảnh sản phẩm và bấm nút để bắt đầu</p>
          </div>
        )}
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------
// 2. AD COMPOSITE VIEW (REFACTORED TO GRID)
// ----------------------------------------------------------------------
export const AdCompositeView: React.FC<BaseViewProps> = ({ onOpenPreview }) => {
  const [results, setResults] = useState<(string | null)[]>([null, null]);
  const [loadingIndices, setLoadingIndices] = useState<boolean[]>([false, false]);
  
  const [ratio, setRatio] = useState<AspectRatio>('16:9');
  
  const [charFile, setCharFile] = useState<File | null>(null);
  const [prodFile, setProdFile] = useState<File | null>(null);
  const [accFile, setAccFile] = useState<File | null>(null);
  const [description, setDescription] = useState("");

  const generateImage = async (index: number) => {
    if (!charFile || !prodFile) {
        alert("Vui lòng upload đầy đủ: Nhân Vật và Sản Phẩm!");
        return;
    }

    setLoadingIndices(prev => {
        const next = [...prev];
        next[index] = true;
        return next;
    });

    try {
        const parts: any[] = [];
        const charPart = await fileToGenerativePart(charFile);
        const prodPart = await fileToGenerativePart(prodFile);
        parts.push(charPart);
        parts.push(prodPart);

        if (accFile) {
            const accPart = await fileToGenerativePart(accFile);
            parts.push(accPart);
        }

        const prompt = `Tạo một ảnh quảng cáo chuyên nghiệp.

- Nhân vật chính: sử dụng ảnh từ "Upload Nhân Vật".
- Sản phẩm chính: sử dụng ảnh từ "Upload Sản Phẩm", hiển thị rõ ràng, nổi bật trong ảnh quảng cáo.
${accFile ? '- Phụ kiện: có ảnh từ "Upload Phụ Kiện", hãy khéo léo thêm vào cảnh sao cho hài hòa với nhân vật và sản phẩm.' : ''}

Bố cục, phong cách, màu sắc, tông cảm xúc, bối cảnh: ${description}

Giữ phong cách ảnh quảng cáo hiện đại, rõ nét, bắt mắt, phù hợp đăng mạng xã hội.
Tối ưu để sản phẩm và thương hiệu nổi bật.`;

        parts.push({ text: prompt });

        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image',
            contents: { parts },
            config: {
                imageConfig: {
                    aspectRatio: getGeminiAspectRatio(ratio)
                }
            }
        });

        let foundImage = false;
        if (response.candidates?.[0]?.content?.parts) {
            for (const part of response.candidates[0].content.parts) {
                if (part.inlineData && part.inlineData.data) {
                    const base64Image = `data:image/png;base64,${part.inlineData.data}`;
                    
                    // FORCE RATIO CROP (Client Side Fix)
                    const processedImage = await forceImageRatio(base64Image, ratio);

                    setResults(prev => {
                        const next = [...prev];
                        next[index] = processedImage;
                        return next;
                    });
                    foundImage = true;
                    break;
                }
            }
        }
        
        if (!foundImage && response.text) {
             console.warn("Model returned text:", response.text);
        }

    } catch (error) {
        console.error("Ad Gen Error:", error);
        alert("Lỗi tạo ảnh. Vui lòng thử lại.");
    } finally {
        setLoadingIndices(prev => {
            const next = [...prev];
            next[index] = false;
            return next;
        });
    }
  };

  const handleMainGenerate = () => {
     if (!charFile || !prodFile) {
        alert("Vui lòng upload đầy đủ: Nhân Vật và Sản Phẩm!");
        return;
    }
    // Trigger generation for both slots
    generateImage(0);
    generateImage(1);
  };

  const handleDownload = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `ad-composite-${Date.now()}.png`;
    a.click();
  };

  return (
    <div className="grid grid-cols-2 gap-8 h-full">
      <div className="flex flex-col gap-4 p-2 overflow-y-auto max-h-[85vh] custom-scrollbar pb-20">
        <div className="flex items-center gap-3 text-cyan-400 mb-2">
          <div className="p-2 bg-cyan-900/30 rounded-lg"><IconLayout className="w-6 h-6" /></div>
          <h2 className="text-2xl font-bold">Ghép Ảnh Quảng Cáo</h2>
        </div>
        
        <div className="flex flex-col">
            <UploadZone label="Upload Nhân Vật" onChange={(e) => setCharFile(e.target.files?.[0] || null)} />
            {charFile && <p className="text-xs text-green-400 pl-1 -mt-3 mb-2 font-mono truncate">File: {charFile.name}</p>}
        </div>

        <div className="flex flex-col">
            <UploadZone label="Upload Sản Phẩm" onChange={(e) => setProdFile(e.target.files?.[0] || null)} />
            {prodFile && <p className="text-xs text-green-400 pl-1 -mt-3 mb-2 font-mono truncate">File: {prodFile.name}</p>}
        </div>

        <div className="flex flex-col">
            <UploadZone label="Upload Phụ Kiện (Tùy chọn)" onChange={(e) => setAccFile(e.target.files?.[0] || null)} />
            {accFile && <p className="text-xs text-green-400 pl-1 -mt-3 mb-2 font-mono truncate">File: {accFile.name}</p>}
        </div>

        <div className="flex flex-col gap-2">
            <label className="text-sm text-gray-400 font-semibold uppercase">Mô tả quảng cáo</label>
            <textarea 
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white h-24 focus:border-cyan-500 focus:outline-none resize-none"
                placeholder="Ví dụ: Poster quảng cáo nước hoa mùa hè, nền biển xanh..."
            ></textarea>
        </div>

        <RatioSelector value={ratio} onChange={setRatio} />

        <button 
            onClick={handleMainGenerate}
            className={`${PRIMARY_BUTTON_CLASS} ${loadingIndices.some(Boolean) ? 'opacity-70 cursor-wait' : ''}`}
        >
            {loadingIndices.some(Boolean) ? 'Đang Ghép...' : <><IconLayout className="w-5 h-5" /> Tạo Ảnh Quảng Cáo</>}
        </button>
      </div>

      <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-6 grid grid-cols-2 gap-4 items-center">
         {results.map((res, idx) => (
             <div key={idx} className="relative bg-[#111114] rounded-xl border border-gray-800 overflow-hidden group flex flex-col h-full max-h-[60vh]">
                 <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#0d0d10]">
                     {loadingIndices[idx] ? (
                         <div className="flex flex-col items-center gap-2">
                             <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin"></div>
                             <span className="text-xs text-cyan-500 animate-pulse">Đang ghép...</span>
                         </div>
                     ) : res ? (
                         <img src={res} className="w-full h-full object-contain" />
                     ) : (
                         <span className="text-gray-700 font-bold select-none">Ảnh {idx + 1}</span>
                     )}
                     
                     {res && !loadingIndices[idx] && (
                         <button 
                             onClick={() => {
                                 setResults(prev => { const n = [...prev]; n[idx] = null; return n; });
                             }}
                             className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-red-500 rounded-full text-white transition-colors z-20"
                         >
                             <IconX className="w-3 h-3" />
                         </button>
                     )}
                 </div>
                 
                 {res && !loadingIndices[idx] && (
                      <div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-between px-2 shrink-0">
                         <button onClick={() => onOpenPreview(res, 'image')} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5 transition-colors">
                             <IconEye className="w-3 h-3" /> Preview
                         </button>
                         <button onClick={() => generateImage(idx)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5 transition-colors">
                             <IconRefresh className="w-3 h-3" /> Tạo lại
                         </button>
                         <button onClick={() => handleDownload(res)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5 transition-colors">
                             <IconDownload className="w-3 h-3" /> Lưu
                         </button>
                      </div>
                 )}
                 {!res && !loadingIndices[idx] && (
                      <div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-center text-xs text-gray-600 shrink-0">
                         Chưa có ảnh
                      </div>
                 )}
             </div>
         ))}
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------
// 3. PRODUCT PHOTO VIEW (REBUILT & FIXED)
// ----------------------------------------------------------------------
const PHOTO_PRESETS = [
    "Trên khối đá",
    "Trên mặt sàn gỗ",
    "Ngoài bãi biển",
    "Trong studio ánh sáng mềm",
    "Trên nền vải trắng",
    "Trên thảm cỏ xanh",
    "Dưới ánh nắng vàng"
];

export const ProductPhotoView: React.FC<BaseViewProps> = ({ onOpenPreview }) => {
    // Array for 2 result slots. null means empty.
    const [results, setResults] = useState<(string | null)[]>([null, null]);
    const [loadingIndices, setLoadingIndices] = useState<boolean[]>([false, false]);
    
    const [refFile, setRefFile] = useState<File | null>(null);
    const [prompt, setPrompt] = useState("");
    const [ratio, setRatio] = useState<AspectRatio>('1:1');

    const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files?.[0]) {
            setRefFile(e.target.files[0]);
        }
    };

    const addPreset = (text: string) => {
        setPrompt(prev => {
            const trimmed = prev.trim();
            if (trimmed.length > 0 && !trimmed.endsWith('.')) {
                return trimmed + ", " + text;
            }
            return trimmed + (trimmed ? " " : "") + text;
        });
    };

    const generateImage = async (index: number) => {
        if (!refFile) {
            alert("Vui lòng upload ảnh sản phẩm tham chiếu!");
            return;
        }

        // Set loading for this specific index
        setLoadingIndices(prev => {
            const next = [...prev];
            next[index] = true;
            return next;
        });
        
        try {
            const imagePart = await fileToGenerativePart(refFile);
            
            const fullPrompt = `Tạo ảnh sản phẩm chất lượng cao.

YÊU CẦU BẮT BUỘC:
- Sử dụng sản phẩm từ ảnh đã upload (ảnh tham chiếu).
- Giữ đúng kiểu dáng, màu sắc, chất liệu của sản phẩm thật.
- Đặt sản phẩm vào không gian mô tả: ${prompt}.
- Không thay đổi kiểu dáng hoặc làm biến dạng sản phẩm.
- Hình ảnh phải trông như ảnh chụp thật studio hoặc ảnh lifestyle.

Nếu ảnh có người mẫu hoặc vật thể nền từ ảnh tham chiếu:
- Bỏ tất cả, chỉ sử dụng đúng phần sản phẩm.`;

            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: {
                    parts: [imagePart, { text: fullPrompt }],
                },
                config: {
                    imageConfig: {
                         aspectRatio: getGeminiAspectRatio(ratio)
                    }
                }
            });

             let foundImage = false;
             if (response.candidates?.[0]?.content?.parts) {
                for (const part of response.candidates[0].content.parts) {
                    if (part.inlineData && part.inlineData.data) {
                        const base64Image = `data:image/png;base64,${part.inlineData.data}`;
                        const processed = await forceImageRatio(base64Image, ratio);
                        
                        setResults(prev => {
                            const next = [...prev];
                            next[index] = processed;
                            return next;
                        });
                        foundImage = true;
                        break;
                    }
                }
            }
            if (!foundImage && response.text) {
                 console.warn("Text response:", response.text);
            }

        } catch (e) {
            console.error(e);
            alert("Lỗi khi tạo ảnh");
        } finally {
             setLoadingIndices(prev => {
                const next = [...prev];
                next[index] = false;
                return next;
            });
        }
    };

    const handleMainGenerate = () => {
         if (!refFile) {
            alert("Vui lòng upload ảnh sản phẩm tham chiếu!");
            return;
         }
         generateImage(0);
         generateImage(1);
    };

    const handleDownload = (url: string) => {
        const a = document.createElement('a');
        a.href = url;
        a.download = `product-photo-${Date.now()}.png`;
        a.click();
    };

    return (
        <div className="grid grid-cols-2 gap-8 h-full">
            {/* Left Col */}
            <div className="flex flex-col gap-5 p-2 overflow-y-auto max-h-[85vh] custom-scrollbar">
                {/* Header */}
                <div className="flex items-center gap-3 text-cyan-400 mb-2">
                    <div className="p-2 bg-cyan-900/30 rounded-lg"><IconCamera className="w-6 h-6" /></div>
                    <h2 className="text-2xl font-bold">Chụp Ảnh Sản Phẩm</h2>
                </div>

                {/* Upload */}
                <UploadZone label="Upload Ảnh Sản Phẩm / Mẫu" onChange={handleUpload} />
                {refFile && <p className="text-green-400 text-xs mt-1 -mb-2 pl-1 font-mono">Đã chọn: {refFile.name}</p>}

                {/* Prompt */}
                <div className="flex flex-col gap-2 mt-4">
                    <label className="text-sm text-gray-400 font-semibold uppercase">Mô tả bối cảnh</label>
                    <textarea 
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white h-24 focus:border-cyan-500 focus:outline-none resize-none"
                        placeholder="Ví dụ: túi xách trên bãi biển, ánh sáng vàng..."
                    ></textarea>
                </div>

                {/* Presets */}
                <div className="flex flex-wrap gap-2">
                    {PHOTO_PRESETS.map(preset => (
                         <button 
                            key={preset}
                            onClick={() => addPreset(preset)}
                            className={CHIP_BASE_CLASS}
                         >
                            {preset}
                         </button>
                    ))}
                </div>

                {/* Ratio */}
                <RatioSelector value={ratio} onChange={setRatio} />

                {/* Main Button */}
                <button 
                    onClick={handleMainGenerate}
                    className={`${PRIMARY_BUTTON_CLASS} ${loadingIndices.some(Boolean) ? 'opacity-70 cursor-wait' : ''}`}
                >
                    {loadingIndices.some(Boolean) ? 'Đang Chụp...' : <><IconCamera className="w-5 h-5" /> Bắt Đầu Tạo Ảnh</>}
                </button>
            </div>

            {/* Right Col - Grid 2x2 */}
            <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-4 grid grid-cols-2 gap-4">
                {results.map((res, idx) => (
                    <div key={idx} className="relative bg-[#111114] rounded-xl border border-gray-800 overflow-hidden group flex flex-col">
                        <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#0d0d10]">
                            {loadingIndices[idx] ? (
                                <div className="flex flex-col items-center gap-2">
                                    <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin"></div>
                                    <span className="text-xs text-cyan-500 animate-pulse">Đang xử lý...</span>
                                </div>
                            ) : res ? (
                                <img src={res} className="w-full h-full object-contain" />
                            ) : (
                                <span className="text-gray-700 font-bold select-none">Ảnh {idx + 1}</span>
                            )}
                            
                            {/* Delete Button */}
                            {res && !loadingIndices[idx] && (
                                <button 
                                    onClick={() => {
                                        setResults(prev => { const n = [...prev]; n[idx] = null; return n; });
                                    }}
                                    className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-red-500 rounded-full text-white transition-colors z-20"
                                >
                                    <IconX className="w-3 h-3" />
                                </button>
                            )}
                        </div>
                        
                        {/* FIX: Complete Footer */}
                        {res && !loadingIndices[idx] && (
                             <div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-between px-2 shrink-0">
                                <button onClick={() => onOpenPreview(res, 'image')} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5 transition-colors">
                                    <IconEye className="w-3 h-3" /> Preview
                                </button>
                                <button onClick={() => generateImage(idx)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5 transition-colors">
                                    <IconRefresh className="w-3 h-3" /> Tạo lại
                                </button>
                                <button onClick={() => handleDownload(res)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5 transition-colors">
                                    <IconDownload className="w-3 h-3" /> Lưu
                                </button>
                             </div>
                        )}
                        {!res && !loadingIndices[idx] && (
                            <div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-center text-xs text-gray-600 shrink-0">
                                Chưa có ảnh
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

// ----------------------------------------------------------------------
// 4. TRAVEL ONLINE VIEW (STANDALONE)
// ----------------------------------------------------------------------
const TRAVEL_PRESETS = [
    "Paris tháp Eiffel, hoàng hôn",
    "Phố cổ Hội An buổi tối, đèn lồng",
    "New York Times Square ban đêm",
    "Nhật Bản, rừng lá đỏ mùa thu",
    "Santorini, Hy Lạp, hoàng hôn bên biển"
];

export const TravelOnlineView: React.FC<BaseViewProps> = ({ onOpenPreview }) => {
    const [results, setResults] = useState<(string | null)[]>([null, null]);
    const [loadingIndices, setLoadingIndices] = useState<boolean[]>([false, false]);
    
    const [refFile, setRefFile] = useState<File | null>(null);
    const [prompt, setPrompt] = useState("");
    const [ratio, setRatio] = useState<AspectRatio>('16:9');

    const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files?.[0]) setRefFile(e.target.files[0]);
    };

    const generateImage = async (index: number) => {
        if (!refFile) {
             alert("Vui lòng upload ảnh tham chiếu!");
             return;
        }

        setLoadingIndices(prev => { const n = [...prev]; n[index] = true; return n; });

        try {
             const imagePart = await fileToGenerativePart(refFile);
             const fullPrompt = `Ghép người từ ảnh tham chiếu vào địa điểm du lịch.

Địa điểm: ${prompt || "Một địa điểm du lịch đẹp"}.
Yêu cầu:
- Giữ nguyên khuôn mặt và dáng người từ ảnh tham chiếu.
- Hòa trộn ánh sáng và màu sắc sao cho tự nhiên với nền cảnh.
- Tạo ảnh chân thực, giống ảnh chụp du lịch.`;

             const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
             const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: { parts: [imagePart, { text: fullPrompt }] },
                config: { imageConfig: { aspectRatio: getGeminiAspectRatio(ratio) } }
             });

             let found = false;
             if (response.candidates?.[0]?.content?.parts) {
                for (const part of response.candidates[0].content.parts) {
                    if (part.inlineData && part.inlineData.data) {
                        const base64 = `data:image/png;base64,${part.inlineData.data}`;
                        const processed = await forceImageRatio(base64, ratio);
                        setResults(prev => { const n = [...prev]; n[index] = processed; return n; });
                        found = true;
                        break;
                    }
                }
             }
        } catch (e) {
            console.error(e);
            alert("Lỗi khi tạo ảnh");
        } finally {
            setLoadingIndices(prev => { const n = [...prev]; n[index] = false; return n; });
        }
    };

    const handleMainGenerate = () => {
        if (!refFile) { alert("Vui lòng upload ảnh!"); return; }
        generateImage(0);
        generateImage(1);
    };

    const handleDownload = (url: string) => {
        const a = document.createElement('a'); a.href = url; a.download = `travel-${Date.now()}.png`; a.click();
    };

    return (
        <div className="grid grid-cols-2 gap-8 h-full">
            <div className="flex flex-col gap-5 p-2 overflow-y-auto max-h-[85vh] custom-scrollbar">
                <div className="flex items-center gap-3 text-cyan-400 mb-2">
                    <div className="p-2 bg-cyan-900/30 rounded-lg"><IconPlaneTopView className="w-6 h-6" /></div>
                    <h2 className="text-2xl font-bold">Du Lịch Online</h2>
                </div>

                <UploadZone label="Upload Ảnh Tham Chiếu" onChange={handleUpload} />
                {refFile && <p className="text-green-400 text-xs mt-1 -mb-2 pl-1 font-mono">Đã chọn: {refFile.name}</p>}

                <div className="flex flex-col gap-2 mt-4">
                    <label className="text-sm text-gray-400 font-semibold uppercase">Mô tả địa điểm</label>
                    <textarea 
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white h-24 focus:border-cyan-500 focus:outline-none resize-none"
                        placeholder="Ví dụ: Paris tháp Eiffel, hoàng hôn..."
                    ></textarea>
                </div>

                <div className="flex flex-wrap gap-2">
                    {TRAVEL_PRESETS.map(p => (
                        <button key={p} onClick={() => setPrompt(p)} className={CHIP_BASE_CLASS}>{p}</button>
                    ))}
                </div>

                <RatioSelector value={ratio} onChange={setRatio} />

                <button onClick={handleMainGenerate} className={`${PRIMARY_BUTTON_CLASS} ${loadingIndices.some(Boolean) ? 'opacity-70 cursor-wait' : ''}`}>
                    {loadingIndices.some(Boolean) ? 'Đang Bay...' : <><IconPlaneTopView className="w-5 h-5" /> Bay Ngay</>}
                </button>
            </div>

            <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-4 grid grid-cols-2 gap-4">
                {results.map((res, idx) => (
                    <div key={idx} className="relative bg-[#111114] rounded-xl border border-gray-800 overflow-hidden group flex flex-col">
                        <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#0d0d10]">
                            {loadingIndices[idx] ? (
                                <div className="flex flex-col items-center gap-2"><div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin"></div><span className="text-xs text-cyan-500 animate-pulse">Đang xử lý...</span></div>
                            ) : res ? <img src={res} className="w-full h-full object-contain" /> : <span className="text-gray-700 font-bold select-none">Ảnh {idx+1}</span>}
                            {res && !loadingIndices[idx] && <button onClick={() => setResults(p => {const n=[...p];n[idx]=null;return n;})} className="absolute top-2 right-2 p-1 bg-black/60 hover:bg-red-500 rounded-full text-white z-20"><IconX className="w-3 h-3" /></button>}
                        </div>
                        {res && !loadingIndices[idx] && (
                            <div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-between px-2 shrink-0">
                                <button onClick={() => onOpenPreview(res, 'image')} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconEye className="w-3 h-3" /> Preview</button>
                                <button onClick={() => generateImage(idx)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconRefresh className="w-3 h-3" /> Tạo lại</button>
                                <button onClick={() => handleDownload(res)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconDownload className="w-3 h-3" /> Lưu</button>
                            </div>
                        )}
                         {!res && !loadingIndices[idx] && (<div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-center text-xs text-gray-600 shrink-0">Chưa có ảnh</div>)}
                    </div>
                ))}
            </div>
        </div>
    );
};

// ----------------------------------------------------------------------
// 5. AVATAR VIEW (STANDALONE)
// ----------------------------------------------------------------------
const AVATAR_PRESETS = ["Doanh nhân", "Streamer", "Người dẫn chương trình", "KOL phong cách thời trang", "Chuyên gia marketing"];

export const AvatarView: React.FC<BaseViewProps> = ({ onOpenPreview }) => {
    const [results, setResults] = useState<(string | null)[]>([null, null]);
    const [loadingIndices, setLoadingIndices] = useState<boolean[]>([false, false]);
    const [refFile, setRefFile] = useState<File | null>(null);
    const [prompt, setPrompt] = useState("");
    const [ratio, setRatio] = useState<AspectRatio>('1:1');
    
    const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => { if (e.target.files?.[0]) setRefFile(e.target.files[0]); };

    const generateImage = async (index: number) => {
        if (!refFile) { alert("Vui lòng upload ảnh!"); return; }
        setLoadingIndices(p => { const n = [...p]; n[index] = true; return n; });
        try {
            const imagePart = await fileToGenerativePart(refFile);
            const fullPrompt = `Tạo ảnh đại diện chuyên nghiệp.
- Giữ nguyên khuôn mặt, đặc điểm nhận dạng và giới tính của người trong ảnh tham chiếu.
- Khuôn mặt trong ảnh mới phải giống cùng một người: hình dáng khuôn mặt, mắt, mũi, miệng.
- Có thể thay đổi bối cảnh, phông nền, ánh sáng, trang phục hoặc phong cách (theo mô tả trong prompt), nhưng không được biến thành một nhân vật khác.

Bối cảnh và phong cách ảnh hãy dựa trên mô tả sau: ${prompt}.
Ảnh kết quả sắc nét, tỉ lệ khuôn mặt hài hòa, phù hợp dùng làm ảnh đại diện mạng xã hội.`;

            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: { parts: [imagePart, { text: fullPrompt }] },
                config: { imageConfig: { aspectRatio: getGeminiAspectRatio(ratio) } }
            });
            let found = false;
            if (response.candidates?.[0]?.content?.parts) {
                for (const part of response.candidates[0].content.parts) {
                    if (part.inlineData && part.inlineData.data) {
                        const base64 = `data:image/png;base64,${part.inlineData.data}`;
                        const processed = await forceImageRatio(base64, ratio);
                        setResults(p => { const n = [...p]; n[index] = processed; return n; });
                        found = true; break;
                    }
                }
            }
        } catch (e) { console.error(e); alert("Lỗi tạo ảnh"); } 
        finally { setLoadingIndices(p => { const n = [...p]; n[index] = false; return n; }); }
    };

    const handleMainGenerate = () => { if (!refFile) { alert("Thiếu ảnh!"); return; } generateImage(0); generateImage(1); };
    const handleDownload = (url: string) => { const a = document.createElement('a'); a.href = url; a.download = `avatar-${Date.now()}.png`; a.click(); };

    return (
        <div className="grid grid-cols-2 gap-8 h-full">
            <div className="flex flex-col gap-5 p-2 overflow-y-auto max-h-[85vh] custom-scrollbar">
                <div className="flex items-center gap-3 text-cyan-400 mb-2"><div className="p-2 bg-cyan-900/30 rounded-lg"><IconUser className="w-6 h-6" /></div><h2 className="text-2xl font-bold">Ảnh Đại Diện</h2></div>
                <UploadZone label="Upload Ảnh Tham Chiếu" onChange={handleUpload} />
                {refFile && <p className="text-green-400 text-xs mt-1 -mb-2 pl-1 font-mono">Đã chọn: {refFile.name}</p>}
                <div className="flex flex-col gap-2 mt-4"><label className="text-sm text-gray-400 font-semibold uppercase">Mô tả phong cách</label><textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white h-24 focus:border-cyan-500 focus:outline-none resize-none" placeholder="Ví dụ: Doanh nhân vest đen..."></textarea></div>
                <div className="flex flex-wrap gap-2">{AVATAR_PRESETS.map(p => (<button key={p} onClick={() => setPrompt(p)} className={CHIP_BASE_CLASS}>{p}</button>))}</div>
                
                {/* Added Ratio Selector */}
                <RatioSelector value={ratio} onChange={setRatio} />

                <button onClick={handleMainGenerate} className={`${PRIMARY_BUTTON_CLASS} mt-4 ${loadingIndices.some(Boolean) ? 'opacity-70' : ''}`}>{loadingIndices.some(Boolean) ? 'Đang Tạo...' : <><IconUser className="w-5 h-5" /> Bắt Đầu Tạo Ảnh</>}</button>
            </div>
            <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-4 grid grid-cols-2 gap-4">
                {results.map((res, idx) => (
                    <div key={idx} className="relative bg-[#111114] rounded-xl border border-gray-800 overflow-hidden group flex flex-col">
                        <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#0d0d10]">{loadingIndices[idx] ? (<div className="flex flex-col items-center gap-2"><div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin"></div><span className="text-xs text-cyan-500 animate-pulse">Đang xử lý...</span></div>) : res ? <img src={res} className="w-full h-full object-contain" /> : <span className="text-gray-700 font-bold select-none">Ảnh {idx+1}</span>}
                        {res && !loadingIndices[idx] && <button onClick={() => setResults(p => {const n=[...p];n[idx]=null;return n;})} className="absolute top-2 right-2 p-1 bg-black/60 hover:bg-red-500 rounded-full text-white z-20"><IconX className="w-3 h-3" /></button>}</div>
                        {res && !loadingIndices[idx] && (<div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-between px-2 shrink-0"><button onClick={() => onOpenPreview(res, 'image')} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconEye className="w-3 h-3" /> Preview</button><button onClick={() => generateImage(idx)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconRefresh className="w-3 h-3" /> Tạo lại</button><button onClick={() => handleDownload(res)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconDownload className="w-3 h-3" /> Lưu</button></div>)}
                        {!res && !loadingIndices[idx] && (<div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-center text-xs text-gray-600 shrink-0">Chưa có ảnh</div>)}
                    </div>
                ))}
            </div>
        </div>
    );
};

// ----------------------------------------------------------------------
// 6. TEXT TO IMAGE VIEW (STANDALONE)
// ----------------------------------------------------------------------
export const TextToImageView: React.FC<BaseViewProps> = ({ onOpenPreview }) => {
    const [results, setResults] = useState<(string | null)[]>([null, null]);
    const [loadingIndices, setLoadingIndices] = useState<boolean[]>([false, false]);
    const [refFile, setRefFile] = useState<File | null>(null);
    const [prompt, setPrompt] = useState("");
    const [ratio, setRatio] = useState<AspectRatio>('1:1');

    const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => { if (e.target.files?.[0]) setRefFile(e.target.files[0]); };

    const generateImage = async (index: number) => {
        if (!prompt) { alert("Nhập mô tả!"); return; }
        setLoadingIndices(p => { const n = [...p]; n[index] = true; return n; });

        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            let response;

            if (refFile) {
                const imagePart = await fileToGenerativePart(refFile);
                const fullPrompt = `Tạo ảnh từ mô tả văn bản.
- Giữ nguyên khuôn mặt, đặc điểm nhận dạng và giới tính của người trong ảnh tham chiếu.
- Khuôn mặt trong ảnh mới phải giống cùng một người: hình dáng khuôn mặt, mắt, mũi, miệng, tông da.
- Có thể thay đổi bối cảnh, trang phục, góc chụp, phong cách theo mô tả bên dưới, nhưng không được biến thành một người hoàn toàn khác.

Mô tả chi tiết cảnh và phong cách ảnh: ${prompt}`;
                 response = await ai.models.generateContent({
                    model: 'gemini-2.5-flash-image',
                    contents: { parts: [imagePart, { text: fullPrompt }] },
                    config: { imageConfig: { aspectRatio: getGeminiAspectRatio(ratio) } }
                });
            } else {
                 response = await ai.models.generateContent({
                    model: 'gemini-2.5-flash-image',
                    contents: { parts: [{ text: prompt }] },
                    config: { imageConfig: { aspectRatio: getGeminiAspectRatio(ratio) } }
                });
            }

            let found = false;
             if (response.candidates?.[0]?.content?.parts) {
                for (const part of response.candidates[0].content.parts) {
                    if (part.inlineData && part.inlineData.data) {
                        const base64 = `data:image/png;base64,${part.inlineData.data}`;
                        const processed = await forceImageRatio(base64, ratio);
                        setResults(p => { const n = [...p]; n[index] = processed; return n; });
                        found = true; break;
                    }
                }
            }
        } catch (e) { console.error(e); alert("Lỗi tạo ảnh"); }
        finally { setLoadingIndices(p => { const n = [...p]; n[index] = false; return n; }); }
    };

    const handleMainGenerate = () => { if (!prompt) { alert("Nhập text!"); return; } generateImage(0); generateImage(1); };
    const handleDownload = (url: string) => { const a = document.createElement('a'); a.href = url; a.download = `t2i-${Date.now()}.png`; a.click(); };

    return (
        <div className="grid grid-cols-2 gap-8 h-full">
            <div className="flex flex-col gap-5 p-2 overflow-y-auto max-h-[85vh] custom-scrollbar">
                <div className="flex items-center gap-3 text-cyan-400 mb-2"><div className="p-2 bg-cyan-900/30 rounded-lg"><IconType className="w-6 h-6" /></div><h2 className="text-2xl font-bold">Tạo Ảnh Từ Văn Bản</h2></div>
                <UploadZone label="Upload Ảnh Tham Chiếu (Tùy chọn)" onChange={handleUpload} />
                {refFile && <p className="text-green-400 text-xs mt-1 -mb-2 pl-1 font-mono">Đã chọn: {refFile.name}</p>}
                <div className="flex flex-col gap-2 mt-4"><label className="text-sm text-gray-400 font-semibold uppercase">Mô tả chi tiết</label><textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white h-24 focus:border-cyan-500 focus:outline-none resize-none" placeholder="Ví dụ: Một con rồng neon bay trên thành phố cyber..."></textarea></div>
                <RatioSelector value={ratio} onChange={setRatio} />
                <button onClick={handleMainGenerate} className={`${PRIMARY_BUTTON_CLASS} mt-4 ${loadingIndices.some(Boolean) ? 'opacity-70' : ''}`}>{loadingIndices.some(Boolean) ? 'Đang Tạo...' : <><IconSparkles className="w-5 h-5" /> Bắt Đầu Tạo Ảnh</>}</button>
            </div>
             <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-4 grid grid-cols-2 gap-4">
                {results.map((res, idx) => (
                    <div key={idx} className="relative bg-[#111114] rounded-xl border border-gray-800 overflow-hidden group flex flex-col">
                        <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#0d0d10]">{loadingIndices[idx] ? (<div className="flex flex-col items-center gap-2"><div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin"></div><span className="text-xs text-cyan-500 animate-pulse">Đang xử lý...</span></div>) : res ? <img src={res} className="w-full h-full object-contain" /> : <span className="text-gray-700 font-bold select-none">Ảnh {idx+1}</span>}
                        {res && !loadingIndices[idx] && <button onClick={() => setResults(p => {const n=[...p];n[idx]=null;return n;})} className="absolute top-2 right-2 p-1 bg-black/60 hover:bg-red-500 rounded-full text-white z-20"><IconX className="w-3 h-3" /></button>}</div>
                        {res && !loadingIndices[idx] && (<div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-between px-2 shrink-0"><button onClick={() => onOpenPreview(res, 'image')} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconEye className="w-3 h-3" /> Preview</button><button onClick={() => generateImage(idx)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconRefresh className="w-3 h-3" /> Tạo lại</button><button onClick={() => handleDownload(res)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconDownload className="w-3 h-3" /> Lưu</button></div>)}
                         {!res && !loadingIndices[idx] && (<div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-center text-xs text-gray-600 shrink-0">Chưa có ảnh</div>)}
                    </div>
                ))}
            </div>
        </div>
    );
};

// ----------------------------------------------------------------------
// 7. EDIT IMAGE VIEW (STANDALONE)
// ----------------------------------------------------------------------
export const EditImageView: React.FC<BaseViewProps> = ({ onOpenPreview }) => {
    const [results, setResults] = useState<(string | null)[]>([null, null]);
    const [loadingIndices, setLoadingIndices] = useState<boolean[]>([false, false]);
    const [refFile, setRefFile] = useState<File | null>(null);
    const [prompt, setPrompt] = useState("");
    const [ratio, setRatio] = useState<AspectRatio>('1:1');

    const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => { if (e.target.files?.[0]) setRefFile(e.target.files[0]); };

    const generateImage = async (index: number) => {
        if (!refFile) { alert("Thiếu ảnh gốc!"); return; }
        setLoadingIndices(p => { const n = [...p]; n[index] = true; return n; });

        try {
            const imagePart = await fileToGenerativePart(refFile);
            const fullPrompt = `Chỉnh sửa ảnh dựa trên ảnh gốc đã cung cấp.
- Giữ nguyên khuôn mặt, đặc điểm nhận dạng và bố cục chính của ảnh.
- Không thay đổi người trong ảnh thành người khác.
- Chỉ áp dụng thay đổi theo mô tả sau: ${prompt}.
- Giữ phong cách, ánh sáng và chất lượng ảnh gần với ảnh gốc.`;

            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: { parts: [imagePart, { text: fullPrompt }] },
                config: { imageConfig: { aspectRatio: getGeminiAspectRatio(ratio) } }
            });

             let found = false;
             if (response.candidates?.[0]?.content?.parts) {
                for (const part of response.candidates[0].content.parts) {
                    if (part.inlineData && part.inlineData.data) {
                        const base64 = `data:image/png;base64,${part.inlineData.data}`;
                        const processed = await forceImageRatio(base64, ratio);
                        setResults(p => { const n = [...p]; n[index] = processed; return n; });
                        found = true; break;
                    }
                }
            }
        } catch (e) { console.error(e); alert("Lỗi tạo ảnh"); }
        finally { setLoadingIndices(p => { const n = [...p]; n[index] = false; return n; }); }
    };

    const handleMainGenerate = () => { if (!refFile) { alert("Thiếu ảnh!"); return; } generateImage(0); generateImage(1); };
    const handleDownload = (url: string) => { const a = document.createElement('a'); a.href = url; a.download = `edit-${Date.now()}.png`; a.click(); };

    return (
         <div className="grid grid-cols-2 gap-8 h-full">
            <div className="flex flex-col gap-5 p-2 overflow-y-auto max-h-[85vh] custom-scrollbar">
                <div className="flex items-center gap-3 text-cyan-400 mb-2"><div className="p-2 bg-cyan-900/30 rounded-lg"><IconEdit className="w-6 h-6" /></div><h2 className="text-2xl font-bold">Sửa Ảnh</h2></div>
                <UploadZone label="Upload Ảnh Gốc" onChange={handleUpload} />
                {refFile && <p className="text-green-400 text-xs mt-1 -mb-2 pl-1 font-mono">Đã chọn: {refFile.name}</p>}
                <div className="flex flex-col gap-2 mt-4"><label className="text-sm text-gray-400 font-semibold uppercase">Yêu cầu chỉnh sửa</label><textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white h-24 focus:border-cyan-500 focus:outline-none resize-none" placeholder="Ví dụ: Bỏ kính, thay nền bokeh..."></textarea></div>
                <RatioSelector value={ratio} onChange={setRatio} />
                <button onClick={handleMainGenerate} className={`${PRIMARY_BUTTON_CLASS} mt-4 ${loadingIndices.some(Boolean) ? 'opacity-70' : ''}`}>{loadingIndices.some(Boolean) ? 'Đang Xử Lý...' : <><IconEdit className="w-5 h-5" /> Bắt Đầu Tạo Ảnh</>}</button>
            </div>
             <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-4 grid grid-cols-2 gap-4">
                {results.map((res, idx) => (
                    <div key={idx} className="relative bg-[#111114] rounded-xl border border-gray-800 overflow-hidden group flex flex-col">
                        <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#0d0d10]">{loadingIndices[idx] ? (<div className="flex flex-col items-center gap-2"><div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin"></div><span className="text-xs text-cyan-500 animate-pulse">Đang xử lý...</span></div>) : res ? <img src={res} className="w-full h-full object-contain" /> : <span className="text-gray-700 font-bold select-none">Ảnh {idx+1}</span>}
                        {res && !loadingIndices[idx] && <button onClick={() => setResults(p => {const n=[...p];n[idx]=null;return n;})} className="absolute top-2 right-2 p-1 bg-black/60 hover:bg-red-500 rounded-full text-white z-20"><IconX className="w-3 h-3" /></button>}</div>
                        {res && !loadingIndices[idx] && (<div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-between px-2 shrink-0"><button onClick={() => onOpenPreview(res, 'image')} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconEye className="w-3 h-3" /> Preview</button><button onClick={() => generateImage(idx)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconRefresh className="w-3 h-3" /> Tạo lại</button><button onClick={() => handleDownload(res)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconDownload className="w-3 h-3" /> Lưu</button></div>)}
                         {!res && !loadingIndices[idx] && (<div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-center text-xs text-gray-600 shrink-0">Chưa có ảnh</div>)}
                    </div>
                ))}
            </div>
        </div>
    );
};

// ----------------------------------------------------------------------
// 8. IMG TO PROMPT VIEW (STANDALONE)
// ----------------------------------------------------------------------
export const ImgToPromptView: React.FC<BaseViewProps> = () => {
    const [imgFile, setImgFile] = useState<File | null>(null);
    const [loading, setLoading] = useState(false);
    const [prompt, setPrompt] = useState("");
    const [userHint, setUserHint] = useState("");
    const [ratio, setRatio] = useState<AspectRatio>('16:9');
    const [statusMsg, setStatusMsg] = useState<string | null>(null);

    const handleRun = async () => {
        if (!imgFile) return;
        setLoading(true);
        try {
            const imagePart = await fileToGenerativePart(imgFile);
            const systemPrompt = `Phân tích chi tiết hình ảnh này để tạo prompt tạo ảnh (Image Generation Prompt).
Nội dung phân tích cần chi tiết, cụ thể, dễ dùng lại.
Nếu có thông tin bổ sung từ người dùng: "${userHint}", hãy ưu tiên kết hợp vào prompt.

Hãy trả về kết quả dưới dạng cấu trúc sau (bằng tiếng Việt):

Chủ thể chính: [Mô tả chi tiết ai/cái gì, trang phục, biểu cảm, tư thế...]
Bối cảnh: [Mô tả không gian, địa điểm, chi tiết môi trường...]
Phong cách & Màu sắc: [Phong cách nghệ thuật, mood, bảng màu chính...]
Ánh sáng: [Nguồn sáng, hướng sáng, loại ánh sáng...]
Góc máy & Bố cục: [Góc chụp, tỉ lệ, tiêu cự...]
Tỉ lệ khung hình: ${ratio}`;

            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: { parts: [imagePart, { text: systemPrompt }] }
            });
            setPrompt(response.text || "Không tạo được prompt.");
        } catch (e) { console.error(e); alert("Lỗi phân tích"); } 
        finally { setLoading(false); }
    };

    const handleCopy = () => { 
        navigator.clipboard.writeText(prompt); 
        setStatusMsg("Đã copy prompt!");
        setTimeout(() => setStatusMsg(null), 2000);
    };
    
    const handleDownload = () => {
        if (!prompt) return;
        const blob = new Blob([prompt], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "prompt-tu-anh.txt";
        a.click();
        URL.revokeObjectURL(url);
        setStatusMsg("Đã tải file prompt-tu-anh.txt!");
        setTimeout(() => setStatusMsg(null), 2000);
    };

    return (
        <div className="grid grid-cols-2 gap-8 h-full">
            <div className="flex flex-col gap-6 p-2">
                 <div className="flex items-center gap-3 text-cyan-400 mb-2"><div className="p-2 bg-cyan-900/30 rounded-lg"><IconFileText className="w-6 h-6" /></div><h2 className="text-2xl font-bold">Tạo Prompt Từ Ảnh</h2></div>
                 <UploadZone label="Upload Ảnh Gốc" onChange={(e) => setImgFile(e.target.files?.[0] || null)} />
                 {imgFile && <p className="text-green-400 text-xs mt-1 -mb-2 pl-1 font-mono">Đã chọn: {imgFile.name}</p>}
                 <div className="flex flex-col gap-2 mt-4"><label className="text-sm text-gray-400 font-semibold uppercase">Gợi ý bổ sung (Tùy chọn)</label><textarea value={userHint} onChange={(e) => setUserHint(e.target.value)} className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white h-20 focus:border-cyan-500 focus:outline-none resize-none" placeholder="Ví dụ: nhấn mạnh màu đỏ, phong cách cyberpunk..."></textarea></div>
                 <RatioSelector value={ratio} onChange={setRatio} />
                 <button onClick={handleRun} className={`${PRIMARY_BUTTON_CLASS} ${loading ? 'opacity-70' : ''}`}>{loading ? 'Đang Phân Tích...' : <><IconSparkles className="w-5 h-5" /> Phân Tích Ảnh</>}</button>
            </div>
            <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-6 flex flex-col relative overflow-hidden">
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-4">Kết Quả Phân Tích</h3>
                <textarea readOnly value={prompt} className="flex-1 bg-[#111114] border border-gray-700 rounded-xl p-4 text-gray-300 font-mono text-sm leading-relaxed focus:outline-none resize-none custom-scrollbar" placeholder="Nội dung prompt sẽ hiện ở đây..."></textarea>
                {prompt && (
                    <div className="flex flex-col gap-2 mt-4">
                         <div className="flex gap-4">
                            <NeonButton icon={IconCopy} label="Copy Prompt" onClick={handleCopy} />
                            <NeonButton icon={IconDownload} label="Download" onClick={handleDownload} />
                        </div>
                        {statusMsg && (
                            <p className="text-xs text-green-400 animate-pulse font-mono ml-2">{statusMsg}</p>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

// ----------------------------------------------------------------------
// 9. TEXT TO SPEECH VIEW (STANDALONE)
// ----------------------------------------------------------------------
export const TTSView: React.FC<BaseViewProps> = ({ onOpenPreview }) => {
    const [text, setText] = useState("");
    const [selectedVoice, setSelectedVoice] = useState("nu-mien-nam-nhe-nhang");
    const [loading, setLoading] = useState(false);
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
    const [voiceLabel, setVoiceLabel] = useState("Nữ - Miền Nam (Nhẹ nhàng)");

    // Mapping dropdown keys to Gemini Voice Names
    // Gender Logic: Male -> Fenrir/Charon, Female -> Kore/Zephyr
    const voiceMap: Record<string, string> = {
        "nu-mien-nam-nhe-nhang": "Kore",    
        "nu-mien-bac-trong-tre": "Zephyr",  
        "nam-mien-nam-tram-am": "Fenrir",   
        "nam-mien-bac-chuan": "Charon"     
    };

    const handleGenerate = async () => {
        const input = text.trim();
        if (!input) { alert("Nhập văn bản!"); return; }
        
        setLoading(true);
        try {
            const voiceId = voiceMap[selectedVoice] || "Puck";
            const isSouthern = voiceLabel.toLowerCase().includes("miền nam");
            
            // SYSTEM PROMPT: Enforce text reading & Accent instruction
            const systemPrompt = `Bạn là hệ thống chuyển văn bản sang giọng nói (Text-To-Speech) tiếng Việt.
YÊU CẦU BẮT BUỘC:
- Đọc chính xác toàn bộ nội dung văn bản được cung cấp bên dưới.
- Không được thêm, bớt, hoặc tự ý sửa nội dung.
- Không thêm nhạc nền, không hát, không tạo hiệu ứng âm thanh.
- Đọc tự nhiên, rõ ràng, đúng dấu tiếng Việt.
${isSouthern ? '- YÊU CẦU ĐẶC BIỆT: Đọc bằng giọng Miền Nam (Southern Vietnamese accent) ấm áp, nhẹ nhàng.' : '- YÊU CẦU ĐẶC BIỆT: Đọc bằng giọng Miền Bắc chuẩn (Northern Vietnamese accent) rõ ràng.'}

Văn bản cần đọc: "${input}"`;

            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-preview-tts',
                contents: { parts: [{ text: systemPrompt }] },
                config: {
                    responseModalities: [Modality.AUDIO],
                    speechConfig: {
                        voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceId } }
                    }
                }
            });

            if (response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data) {
                 const base64Audio = response.candidates[0].content.parts[0].inlineData.data;
                 
                 // Decode Base64 to Uint8Array
                 const binaryString = atob(base64Audio);
                 const len = binaryString.length;
                 const bytes = new Uint8Array(len);
                 for (let i = 0; i < len; i++) {
                     bytes[i] = binaryString.charCodeAt(i);
                 }

                 // Convert Raw PCM to WAV
                 const wavBlob = pcmToWav(bytes);
                 const url = URL.createObjectURL(wavBlob);
                 
                 setAudioUrl(url);
                 setAudioBlob(wavBlob);
            }

        } catch (e) { 
            console.error("TTS Error:", e);
            alert("Lỗi tạo audio"); 
        }
        finally { setLoading(false); }
    };

    const handleDownload = () => {
        if (!audioBlob) return;
        const url = URL.createObjectURL(audioBlob);
        const a = document.createElement('a'); a.href = url; a.download = `voice-${Date.now()}.wav`; a.click();
        URL.revokeObjectURL(url);
    };

    const handleDropdownChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setSelectedVoice(e.target.value);
        const label = e.target.options[e.target.selectedIndex].text;
        setVoiceLabel(label);
    };

    return (
        <div className="grid grid-cols-2 gap-8 h-full">
            <div className="flex flex-col gap-6 p-2">
                <div className="flex items-center gap-3 text-cyan-400 mb-2"><div className="p-2 bg-cyan-900/30 rounded-lg"><IconMic className="w-6 h-6" /></div><h2 className="text-2xl font-bold">Văn Bản Thành Giọng Nói</h2></div>
                <textarea value={text} onChange={(e) => setText(e.target.value)} className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-4 text-white h-48 focus:border-cyan-500 focus:outline-none resize-none text-lg leading-relaxed" placeholder="Nhập văn bản cần đọc..."></textarea>
                <div className="flex flex-col gap-2">
                    <label className="text-sm text-gray-400 font-semibold uppercase">Chọn Giọng Đọc</label>
                    <select value={selectedVoice} onChange={handleDropdownChange} className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white focus:border-cyan-500 focus:outline-none">
                        <option value="nu-mien-nam-nhe-nhang">Nữ - Miền Nam (Nhẹ nhàng)</option>
                        <option value="nam-mien-nam-tram-am">Nam - Miền Nam (Trầm ấm)</option>
                        <option value="nu-mien-bac-trong-tre">Nữ - Miền Bắc (Trong trẻo)</option>
                        <option value="nam-mien-bac-chuan">Nam - Miền Bắc (Chuẩn)</option>
                    </select>
                </div>
                <button onClick={handleGenerate} className={`${PRIMARY_BUTTON_CLASS} mt-4 ${loading ? 'opacity-70' : ''}`}>{loading ? 'Đang Đọc...' : <><IconMic className="w-5 h-5" /> Tạo Audio</>}</button>
            </div>
            <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-8 flex flex-col items-center justify-center">
                 {audioUrl ? (
                     <div className="w-full max-w-md flex flex-col gap-6 items-center animate-in fade-in zoom-in">
                         <div className="w-32 h-32 rounded-full bg-gradient-to-br from-cyan-500 to-purple-600 animate-pulse flex items-center justify-center shadow-[0_0_40px_rgba(6,182,212,0.4)]">
                             <IconMic className="w-12 h-12 text-white" />
                         </div>
                         <audio src={audioUrl} controls className="w-full" />
                         <div className="flex gap-4 w-full justify-center">
                            <NeonButton icon={IconPlay} label="Preview Full" onClick={() => onOpenPreview(audioUrl!, 'audio')} />
                            <NeonButton icon={IconDownload} label="Tải Về" onClick={handleDownload} />
                         </div>
                     </div>
                 ) : (
                     <div className="text-center text-gray-500">
                        <IconMic className="w-20 h-20 mx-auto mb-4 opacity-10" />
                        <p>Nhập văn bản và chọn giọng để bắt đầu</p>
                     </div>
                 )}
            </div>
        </div>
    );
};

// ----------------------------------------------------------------------
// 10. POSTER CREATOR (STANDALONE)
// ----------------------------------------------------------------------
const POSTER_TAGS = ["Thời Trang", "Sự Kiện Nhạc", "Sale Off", "Ra Mắt SP", "Cinematic", "Tech", "F&B", "Du Lịch"];

export const PosterCreator: React.FC<BaseViewProps> = ({ onOpenPreview }) => {
    const [results, setResults] = useState<(string | null)[]>([null, null]);
    const [loadingIndices, setLoadingIndices] = useState<boolean[]>([false, false]);
    const [refFile, setRefFile] = useState<File | null>(null);
    const [description, setDescription] = useState("");
    const [activeTag, setActiveTag] = useState("Thời Trang");
    const [ratio, setRatio] = useState<AspectRatio>('9:16');

    const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => { if (e.target.files?.[0]) setRefFile(e.target.files[0]); };

    const generateImage = async (index: number) => {
        setLoadingIndices(p => { const n = [...p]; n[index] = true; return n; });
        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const prompt = `Tạo poster quảng cáo chuyên nghiệp.
Chủ thể chính: ${refFile ? "sử dụng nhân vật/sản phẩm từ ảnh đã upload, hiển thị nổi bật ở trung tâm poster." : "tạo chủ thể phù hợp với mô tả."}

Nội dung poster: ${description || "Poster quảng cáo hiện đại"}
Phong cách & chủ đề: ${activeTag}, poster hiện đại, dễ đọc, thu hút khách hàng.
Bố cục rõ ràng, có khoảng trống cho text, màu sắc hài hòa.`;

            let response;
            if (refFile) {
                const imagePart = await fileToGenerativePart(refFile);
                response = await ai.models.generateContent({
                    model: 'gemini-2.5-flash-image',
                    contents: { parts: [imagePart, { text: prompt }] },
                    config: { imageConfig: { aspectRatio: getGeminiAspectRatio(ratio) } }
                });
            } else {
                 response = await ai.models.generateContent({
                    model: 'gemini-2.5-flash-image',
                    contents: { parts: [{ text: prompt }] },
                    config: { imageConfig: { aspectRatio: getGeminiAspectRatio(ratio) } }
                });
            }
            
            let found = false;
             if (response.candidates?.[0]?.content?.parts) {
                for (const part of response.candidates[0].content.parts) {
                    if (part.inlineData && part.inlineData.data) {
                        const base64 = `data:image/png;base64,${part.inlineData.data}`;
                        const processed = await forceImageRatio(base64, ratio);
                        setResults(p => { const n = [...p]; n[index] = processed; return n; });
                        found = true; break;
                    }
                }
            }
        } catch (e) { console.error(e); alert("Lỗi tạo poster"); }
        finally { setLoadingIndices(p => { const n = [...p]; n[index] = false; return n; }); }
    };

    const handleMainGenerate = () => { generateImage(0); generateImage(1); };
    const handleDownload = (url: string) => { const a = document.createElement('a'); a.href = url; a.download = `poster-${Date.now()}.png`; a.click(); };

    return (
        <div className="grid grid-cols-2 gap-8 h-full">
            <div className="flex flex-col gap-5 p-2 overflow-y-auto max-h-[85vh] custom-scrollbar">
                <div className="flex items-center gap-3 text-cyan-400 mb-2"><div className="p-2 bg-cyan-900/30 rounded-lg"><IconSparkles className="w-6 h-6" /></div><h2 className="text-2xl font-bold">Tạo Ảnh Poster</h2></div>
                <UploadZone label="Ảnh Chủ Đề (Nhân vật/Sản phẩm)" onChange={handleUpload} />
                {refFile && <p className="text-green-400 text-xs mt-1 -mb-2 pl-1 font-mono">Đã chọn: {refFile.name}</p>}
                <div className="flex flex-col gap-2 mt-4"><label className="text-sm text-gray-400 font-semibold uppercase">Mô tả poster mong muốn</label><textarea value={description} onChange={(e) => setDescription(e.target.value)} className="bg-[#1a1a1e] border border-gray-700 rounded-lg p-3 text-white h-24 focus:border-cyan-500 focus:outline-none resize-none" placeholder="Ví dụ: Poster khuyến mãi mùa hè..."></textarea></div>
                <div className="flex flex-wrap gap-2 mb-2">{POSTER_TAGS.map(tag => (<button key={tag} onClick={() => setActiveTag(tag)} className={activeTag === tag ? CHIP_ACTIVE_CLASS : CHIP_BASE_CLASS}>{tag}</button>))}</div>
                <RatioSelector value={ratio} onChange={setRatio} />
                <button onClick={handleMainGenerate} className={`${PRIMARY_BUTTON_CLASS} mt-4 ${loadingIndices.some(Boolean) ? 'opacity-70' : ''}`}>{loadingIndices.some(Boolean) ? 'Đang Tạo...' : <><IconSparkles className="w-5 h-5" /> Tạo 2 Ảnh Poster</>}</button>
            </div>
             <div className="bg-[#0a0a0c] rounded-2xl border border-gray-800 p-4 grid grid-cols-2 gap-4">
                {results.map((res, idx) => (
                    <div key={idx} className="relative bg-[#111114] rounded-xl border border-gray-800 overflow-hidden group flex flex-col">
                        <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#0d0d10]">{loadingIndices[idx] ? (<div className="flex flex-col items-center gap-2"><div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin"></div><span className="text-xs text-cyan-500 animate-pulse">Đang xử lý...</span></div>) : res ? <img src={res} className="w-full h-full object-contain" /> : <span className="text-gray-700 font-bold select-none">Ảnh {idx+1}</span>}
                        {res && !loadingIndices[idx] && <button onClick={() => setResults(p => {const n=[...p];n[idx]=null;return n;})} className="absolute top-2 right-2 p-1 bg-black/60 hover:bg-red-500 rounded-full text-white z-20"><IconX className="w-3 h-3" /></button>}</div>
                        {res && !loadingIndices[idx] && (<div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-between px-2 shrink-0"><button onClick={() => onOpenPreview(res, 'image')} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconEye className="w-3 h-3" /> Preview</button><button onClick={() => generateImage(idx)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconRefresh className="w-3 h-3" /> Tạo lại</button><button onClick={() => handleDownload(res)} className="flex items-center gap-1 text-[10px] uppercase font-bold text-gray-400 hover:text-cyan-400 px-2 py-1 rounded hover:bg-white/5"><IconDownload className="w-3 h-3" /> Lưu</button></div>)}
                         {!res && !loadingIndices[idx] && (<div className="h-12 border-t border-gray-800 bg-[#16161a] flex items-center justify-center text-xs text-gray-600 shrink-0">Chưa có ảnh</div>)}
                    </div>
                ))}
            </div>
        </div>
    );
};
