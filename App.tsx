import React, { useEffect, useMemo, useState } from "react";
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

/* ---------------------- CẤU HÌNH DÙNG THỬ & KÍCH HOẠT ---------------------- */

const TRIAL_DAYS = 3;

const STORAGE_KEYS = {
  installTime: "pl_app_install_time_v1",
  activation: "pl_app_activation_v1",
};

type PlanCode = "1M" | "3M" | "12M";

interface ActivationRecord {
  plan: PlanCode;
  code: string;
  activatedAt: number; // ms
  expiresAt: number; // ms
}

/** Tự suy luận gói dựa theo prefix mã kích hoạt */
function getPlanFromActivationCode(code: string): ActivationRecord["plan"] | null {
  const upper = code.toUpperCase().trim();
  if (upper.startsWith("PL1")) return "1M";
  if (upper.startsWith("PL3")) return "3M";
  if (upper.startsWith("PL12")) return "12M";
  return null;
}

function addMonths(base: number, months: number): number {
  const d = new Date(base);
  d.setMonth(d.getMonth() + months);
  return d.getTime();
}

/* ------------------------------ COMPONENT APP ------------------------------ */

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTab>(AppTab.ProductExtract);
  const [preview, setPreview] = useState<PreviewState>({ url: null, type: "image" });

  // popup
  const [showPricing, setShowPricing] = useState(false);
  const [showLogin, setShowLogin] = useState(false);

  // form đăng nhập / kích hoạt
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [activationCodeInput, setActivationCodeInput] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);

  // thời gian cài & kích hoạt
  const [installTime, setInstallTime] = useState<number | null>(null);
  const [activation, setActivation] = useState<ActivationRecord | null>(null);

  /* ---------------------- KHỞI TẠO localStorage ---------------------- */
  useEffect(() => {
    // Thời điểm cài app
    const storedInstall = localStorage.getItem(STORAGE_KEYS.installTime);
    if (storedInstall) {
      setInstallTime(Number(storedInstall));
    } else {
      const now = Date.now();
      localStorage.setItem(STORAGE_KEYS.installTime, String(now));
      setInstallTime(now);
    }

    // Thông tin kích hoạt
    const storedActivation = localStorage.getItem(STORAGE_KEYS.activation);
    if (storedActivation) {
      try {
        const parsed = JSON.parse(storedActivation) as ActivationRecord;
        setActivation(parsed);
      } catch {
        // nếu hỏng thì bỏ qua
      }
    }
  }, []);

  /* ---------------------- TÍNH TRẠNG THÁI DÙNG THỬ / KÍCH HOẠT ---------------------- */

  const { trialEndsAt, isTrialExpired, isActivated, isLicenseExpired, headerStatusLabel } =
    useMemo(() => {
      const now = Date.now();
      let trialEnds = 0;
      let trialExpired = false;

      if (installTime) {
        trialEnds = installTime + TRIAL_DAYS * 24 * 60 * 60 * 1000;
        trialExpired = now > trialEnds;
      }

      const hasActivation = !!activation;
      const licenseExpired =
        activation && now > activation.expiresAt ? true : false;

      let headerLabel = "";

      if (!hasActivation && !trialExpired && trialEnds) {
        // đang trong thời gian dùng thử
        const remainingMs = Math.max(trialEnds - now, 0);
        const remainingDays = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
        headerLabel = `Dùng thử: ${remainingDays} ngày`;
      } else if (activation && !licenseExpired) {
        const remainingMs = Math.max(activation.expiresAt - now, 0);
        const remainingDays = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
        let planName = "Gói 1 Tháng";
        if (activation.plan === "3M") planName = "Gói 3 Tháng";
        if (activation.plan === "12M") planName = "Gói 1 Năm";
        headerLabel = `${planName}: còn ${remainingDays} ngày`;
      } else if (licenseExpired || trialExpired) {
        headerLabel = "Dùng thử đã hết hạn";
      }

      return {
        trialEndsAt: trialEnds,
        isTrialExpired: trialExpired,
        isActivated: !!activation && !licenseExpired,
        isLicenseExpired: licenseExpired,
        headerStatusLabel: headerLabel,
      };
    }, [installTime, activation]);

  const isAppLocked = useMemo(() => {
    if (!installTime) return false;
    const now = Date.now();

    const trialExpired = now > (trialEndsAt || 0);
    const hasActivation = !!activation;
    const licenseExpired =
      activation && now > activation.expiresAt ? true : false;

    // khóa app nếu: hết trial & (chưa kích hoạt hoặc kích hoạt hết hạn)
    return trialExpired && (!hasActivation || licenseExpired);
  }, [installTime, trialEndsAt, activation]);

  /* ---------------------- HÀM XỬ LÝ KÍCH HOẠT ---------------------- */

  const handleActivate = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginSuccess(null);

    const trimmedCode = activationCodeInput.trim();
    if (!trimmedCode) {
      setLoginError("Vui lòng nhập Mã kích hoạt.");
      return;
    }

    const plan = getPlanFromActivationCode(trimmedCode);
    if (!plan) {
      setLoginError("Mã kích hoạt không hợp lệ. Vui lòng kiểm tra lại.");
      return;
    }

    const now = Date.now();
    let expiresAt = now;

    if (plan === "1M") expiresAt = addMonths(now, 1);
    if (plan === "3M") expiresAt = addMonths(now, 3);
    if (plan === "12M") expiresAt = addMonths(now, 12);

    const record: ActivationRecord = {
      plan,
      code: trimmedCode,
      activatedAt: now,
      expiresAt,
    };

    localStorage.setItem(STORAGE_KEYS.activation, JSON.stringify(record));
    setActivation(record);

    setLoginSuccess("Kích hoạt thành công! Cảm ơn bạn đã nâng cấp.");
  };

  /* ---------------------- MODAL GIÁ & ĐĂNG NHẬP ---------------------- */

  const PricingModal: React.FC<{ open: boolean; onClose: () => void }> = ({
    open,
    onClose,
  }) => {
    if (!open) return null;
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-3">
        <div className="relative w-full max-w-md rounded-2xl bg-[#05070b] border border-cyan-400/40 shadow-[0_0_40px_rgba(34,211,238,0.7)] overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-white/5">
            <h2 className="text-xl font-bold text-white tracking-wide">
              Bảng Giá Dịch Vụ
            </h2>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-white/5 hover:bg-white/10 text-white"
            >
              ✕
            </button>
          </div>

          <div className="px-6 py-4 space-y-3 text-sm text-slate-100">
            {/* Gói 1 tháng */}
            <div className="rounded-xl border border-cyan-400/50 bg-cyan-400/5 px-4 py-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-base">Gói 1 Tháng</div>
                  <p className="text-xs text-slate-300 mt-1">
                    Sử dụng không giới hạn trong 1 tháng.
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold text-cyan-300">
                    200,000 VND
                  </div>
                </div>
              </div>
            </div>

            {/* Gói 3 tháng – ĐÃ SỬA ĐỂ KHÔNG CHE GIÁ */}
            <div className="rounded-xl border border-emerald-400/60 bg-emerald-400/5 px-4 py-3 relative overflow-hidden">
              <div className="absolute right-3 top-3 rounded-full bg-emerald-400 text-xs font-semibold text-slate-950 px-3 py-0.5">
                Phổ biến
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-base">Gói 3 Tháng</div>
                  <p className="text-xs text-slate-300 mt-1">
                    Tặng 1 tháng – Tiết kiệm cho nhu cầu sử dụng dài hạn.
                  </p>
                </div>
                <div className="text-right pr-4">
                  <div className="text-lg font-bold text-emerald-300 whitespace-nowrap">
                    350,000 VND
                  </div>
                </div>
              </div>
            </div>

            {/* Gói 1 năm */}
            <div className="rounded-xl border border-purple-400/70 bg-purple-400/5 px-4 py-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-base">Gói 1 Năm</div>
                  <p className="text-xs text-slate-300 mt-1">
                    Tặng 3 tháng – Giải pháp tối ưu cho người dùng thường xuyên.
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold text-purple-300">
                    990,000 VND
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 mb-5">
              <button className="w-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 py-3 text-sm font-semibold text-slate-950 shadow-[0_0_25px_rgba(59,130,246,0.9)]">
                Zalo: 090 680 7938
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const LoginModal: React.FC<{ open: boolean; onClose: () => void }> = ({
    open,
    onClose,
  }) => {
    if (!open) return null;

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-3">
        <div className="relative w-full max-w-md rounded-2xl bg-[#05070b] border border-cyan-400/40 shadow-[0_0_40px_rgba(34,211,238,0.7)] overflow-hidden">
          {/* Header logo */}
          <button
            onClick={onClose}
            className="absolute right-4 top-4 w-8 h-8 rounded-full flex items-center justify-center bg-white/5 hover:bg-white/10 text-white"
          >
            ✕
          </button>

          <div className="flex flex-col items-center pt-8 pb-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-400 via-blue-500 to-purple-500 flex items-center justify-center text-2xl font-extrabold text-white shadow-[0_0_30px_rgba(59,130,246,0.9)]">
              PL
            </div>
            <h2 className="mt-4 text-xl font-bold text-white">Đăng nhập</h2>
            <p className="mt-1 text-xs text-slate-300">
              Truy cập vào tài khoản & kích hoạt sử dụng.
            </p>
          </div>

          <form onSubmit={handleActivate} className="px-6 pb-6 space-y-3">
            <div className="space-y-1 text-xs">
              <label className="text-slate-300">Tên đăng nhập</label>
              <input
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
                placeholder="Nhập tên đăng nhập"
                className="w-full rounded-lg bg-[#05070b] border border-white/10 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/70"
              />
            </div>

            <div className="space-y-1 text-xs">
              <label className="text-slate-300">Mật khẩu</label>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Nhập mật khẩu"
                className="w-full rounded-lg bg-[#05070b] border border-white/10 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/70"
              />
            </div>

            <div className="space-y-1 text-xs">
              <label className="text-slate-300">Mã kích hoạt</label>
              <input
                value={activationCodeInput}
                onChange={(e) => setActivationCodeInput(e.target.value)}
                placeholder="Ví dụ: PL1A@1367, PL3B@6534..."
                className="w-full rounded-lg bg-[#05070b] border border-cyan-400/50 px-3 py-2 text-sm text-cyan-100 outline-none focus:border-cyan-300 focus:ring-1 focus:ring-cyan-400/80"
              />
            </div>

            {loginError && (
              <div className="text-xs text-red-400 mt-1">{loginError}</div>
            )}
            {loginSuccess && (
              <div className="text-xs text-emerald-400 mt-1">{loginSuccess}</div>
            )}

            <button
              type="submit"
              className="mt-2 w-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_0_25px_rgba(59,130,246,0.9)]"
            >
              Đăng nhập & Kích hoạt
            </button>

            <p className="mt-3 text-[11px] text-center text-slate-400">
              Chưa có tài khoản? Liên hệ quản trị viên qua Zalo{" "}
              <span className="text-cyan-300 font-semibold">090 680 7938</span>{" "}
              để được cấp.
            </p>
          </form>
        </div>
      </div>
    );
  };

  /* ---------------------- PREVIEW HÌNH / AUDIO ---------------------- */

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

  /* ---------------------- RENDER ---------------------- */

  return (
    <div className="flex flex-col min-h-screen w-full bg-[#05070b] text-slate-100 overflow-hidden font-sans">
      {/* HEADER */}
      <header className="h-[72px] bg-[#05060a] border-b border-cyan-500/20 flex items-center justify-between px-6 shrink-0 z-30 shadow-[0_0_24px_rgba(34,211,238,0.35)]">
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

        <div className="flex items-center gap-3">
          {/* nút Báo Giá */}
          <button
            onClick={() => setShowPricing(true)}
            className="rounded-full px-6 py-2 text-sm font-semibold bg-gradient-to-r from-yellow-300 via-cyan-300 to-white text-slate-900 shadow-[0_0_20px_rgba(250,204,21,0.6)]"
          >
            Báo Giá
          </button>

          {/* nút Đăng nhập */}
          <button
            onClick={() => setShowLogin(true)}
            className="rounded-full px-6 py-2 text-sm font-semibold bg-gradient-to-r from-yellow-300 via-cyan-300 to-white text-slate-900 shadow-[0_0_20px_rgba(34,211,238,0.6)]"
          >
            Đăng Nhập
          </button>

          {/* nút trạng thái dùng thử / gói */}
          <button
            onClick={() => {
              // nếu hết hạn thì mở luôn màn hình login
              if (isAppLocked || isTrialExpired || isLicenseExpired) {
                setShowLogin(true);
              }
            }}
            className="rounded-full px-6 py-2 text-sm font-semibold bg-gradient-to-r from-yellow-300 via-cyan-300 to-white text-slate-900 shadow-[0_0_20px_rgba(148,163,184,0.6)]"
          >
            {headerStatusLabel || "Trạng thái"}
          </button>
        </div>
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
        <main className="relative flex-1 bg-[#070910] p-4 md:p-6 overflow-hidden">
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
              className={activeTab === AppTab.Avatar ? "block h-full" : "hidden"}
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
              className={activeTab === AppTab.EditImage ? "block h-full" : "hidden"}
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

          {/* Overlay khóa app (chỉ che phần dưới header) */}
          {isAppLocked && (
            <div className="fixed left-0 right-0 bottom-0 top-[72px] z-20 flex items-center justify-center bg-black/70 px-4">
              <div className="max-w-md w-full rounded-2xl bg-[#05070b] border border-cyan-400/40 shadow-[0_0_40px_rgba(34,211,238,0.8)] px-6 py-6 text-center">
                <h2 className="text-lg md:text-xl font-bold text-white mb-2">
                  Dùng thử đã hết hạn
                </h2>
                <p className="text-sm text-slate-300 mb-5">
                  Vui lòng nhấn nút{" "}
                  <span className="font-semibold text-cyan-300">“Đăng Nhập”</span>{" "}
                  và nhập <span className="font-semibold">Mã kích hoạt</span> để
                  tiếp tục sử dụng đầy đủ tính năng của ứng dụng.
                </p>
                <button
                  onClick={() => setShowLogin(true)}
                  className="inline-flex items-center justify-center rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 px-6 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_0_25px_rgba(59,130,246,0.9)]"
                >
                  Mở màn hình Đăng Nhập
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MODALS */}
      <PreviewModal preview={preview} onClose={closePreview} />
      <PricingModal open={showPricing} onClose={() => setShowPricing(false)} />
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
    </div>
  );
};

export default App;
