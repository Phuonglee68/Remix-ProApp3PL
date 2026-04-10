import React, { useState } from "react";
import { AppTab, PreviewState } from "./types";
import {
  ProductExtractView,
  AdCompositeView,
  ProductPhotoView,
  TravelOnlineView,
  AvatarView,
  TextToImageView,
  EditImageView,
  ImgToPromptView,
  TTSView,
  PosterCreator,
} from "./features/FeatureViews";
import { PreviewModal } from "./components/UI";
import {
  IconScissors,
  IconLayout,
  IconCamera,
  IconPlaneTopView,
  IconUser,
  IconType,
  IconEdit,
  IconFileText,
  IconMic,
  IconSparkles,
} from "./components/Icons";

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTab>(AppTab.ProductExtract);
  const [preview, setPreview] = useState<PreviewState>({
    url: null,
    type: "image",
  });

  const openPreview = (url: string, type: "image" | "audio") =>
    setPreview({ url, type });

  const closePreview = () => setPreview({ url: null, type: "image" });

  const navItems = [
    { id: AppTab.ProductExtract, icon: IconScissors, label: "Tách Sản Phẩm" },
    { id: AppTab.AdComposite, icon: IconLayout, label: "Ghép Ảnh Quảng Cáo" },
    { id: AppTab.ProductPhoto, icon: IconCamera, label: "Chụp Ảnh Sản Phẩm" },
    { id: AppTab.TravelOnline, icon: IconPlaneTopView, label: "Du Lịch Online" },
    { id: AppTab.Avatar, icon: IconUser, label: "Ảnh Đại Diện" },
    { id: AppTab.TextToImage, icon: IconType, label: "Tạo Ảnh Từ Văn Bản" },
    { id: AppTab.EditImage, icon: IconEdit, label: "Sửa Ảnh" },
    { id: AppTab.ImageToPrompt, icon: IconFileText, label: "Tạo Prompt Từ Ảnh" },
    {
      id: AppTab.TextToSpeech,
      icon: IconMic,
      label: "Văn Bản Thành Giọng Nói",
    },
    { id: AppTab.PosterCreator, icon: IconSparkles, label: "Tạo Ảnh Poster" },
  ];

  const viewProps = { onOpenPreview: openPreview };

  return (
    <div className="flex flex-col min-h-screen w-full bg-[#05070b] text-slate-100 overflow-hidden font-sans">
      {/* HEADER */}
      <header className="h-[72px] bg-[#05060a] border-b border-cyan-500/20 flex items-center justify-between px-6 shrink-0 z-20 shadow-[0_0_24px_rgba(34,211,238,0.35)]">
        <div className="flex items-center gap-4">
          {/* Logo */}
          <div className="relative w-11 h-11 rounded-full bg-[#05070b] border border-cyan-400/70 shadow-[0_0_24px_rgba(34,211,238,0.9)] flex items-center justify-center overflow-hidden">
            <div className="absolute inset-0 bg-cyan-400/10 blur-sm" />
            <span className="relative z-10 text-lg font-bold text-white tracking-tight">
              PL
            </span>
          </div>
          <div className="flex flex-col">
            <h1 className="text-base md:text-lg font-bold text-white leading-tight">
              Sáng Tạo Cùng AI
            </h1>
            <p className="text-[10px] md:text-xs font-semibold tracking-[0.22em] text-amber-400 mt-0.5 uppercase">
              Write By Phuong Lee
            </p>
          </div>
        </div>

        {/* Center neon pill */}
        <div className="hidden md:flex items-center justify-center px-8 py-3 rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 border border-cyan-200/90 shadow-[0_0_30px_rgba(59,130,246,0.9)]">
          <span className="text-slate-950 font-bold tracking-[0.16em] text-[11px] uppercase drop-shadow-sm">
            - TOOL PRO TẠO ẢNH ĐA NĂNG -
          </span>
        </div>

        <div className="w-24" />
      </header>

      {/* MAIN LAYOUT */}
      <div className="flex flex-1 overflow-hidden">
        {/* SIDEBAR */}
        <aside className="w-[260px] shrink-0 bg-[#05070b] border-r border-cyan-500/15 shadow-[0_0_40px_rgba(34,211,238,0.35)] flex flex-col py-6 px-3 gap-2 overflow-y-auto custom-scrollbar">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;

            const activeClasses =
              "bg-gradient-to-r from-cyan-400/25 via-blue-500/20 to-purple-500/25 border-cyan-300/80 text-white shadow-[0_0_26px_rgba(34,211,238,0.9)]";
            const inactiveClasses =
              "border-transparent text-slate-300/80 hover:bg-cyan-400/8 hover:border-cyan-400/50 hover:shadow-[0_0_18px_rgba(34,211,238,0.6)]";

            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-3 px-4 py-2.5 rounded-full border transition-all duration-200 whitespace-nowrap ${isActive ? activeClasses : inactiveClasses}`}
              >
                <Icon className="w-5 h-5 text-cyan-400 shrink-0" />
                <span
                  className={`text-[13px] ${
                    isActive ? "font-semibold" : "font-medium"
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </aside>

        {/* MAIN CONTENT AREA */}
        <main className="flex-1 bg-[#070910] p-4 md:p-6 overflow-hidden">
          <div className="h-full max-w-[1600px] mx-auto animate-in fade-in slide-in-from-bottom-2 duration-500">
            <div
              className={
                activeTab === AppTab.ProductExtract ? "block h-full" : "hidden"
              }
            >
              <ProductExtractView {...viewProps} />
            </div>
            <div
              className={
                activeTab === AppTab.AdComposite ? "block h-full" : "hidden"
              }
            >
              <AdCompositeView {...viewProps} />
            </div>
            <div
              className={
                activeTab === AppTab.ProductPhoto ? "block h-full" : "hidden"
              }
            >
              <ProductPhotoView {...viewProps} />
            </div>
            <div
              className={
                activeTab === AppTab.TravelOnline ? "block h-full" : "hidden"
              }
            >
              <TravelOnlineView {...viewProps} />
            </div>
            <div
              className={
                activeTab === AppTab.Avatar ? "block h-full" : "hidden"
              }
            >
              <AvatarView {...viewProps} />
            </div>
            <div
              className={
                activeTab === AppTab.TextToImage ? "block h-full" : "hidden"
              }
            >
              <TextToImageView {...viewProps} />
            </div>
            <div
              className={
                activeTab === AppTab.EditImage ? "block h-full" : "hidden"
              }
            >
              <EditImageView {...viewProps} />
            </div>
            <div
              className={
                activeTab === AppTab.ImageToPrompt ? "block h-full" : "hidden"
              }
            >
              <ImgToPromptView {...viewProps} />
            </div>
            <div
              className={
                activeTab === AppTab.TextToSpeech ? "block h-full" : "hidden"
              }
            >
              <TTSView {...viewProps} />
            </div>
            <div
              className={
                activeTab === AppTab.PosterCreator ? "block h-full" : "hidden"
              }
            >
              <PosterCreator {...viewProps} />
            </div>
          </div>
        </main>
      </div>

      {/* PREVIEW MODAL */}
      <PreviewModal preview={preview} onClose={closePreview} />
    </div>
  );
};

export default App;
