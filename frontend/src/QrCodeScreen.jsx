import { useState } from 'react';
import editiqueLogo from './assets/editique-logo.png';

export default function QrCodeScreen({ qrData, onBack, onDone }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!qrData?.access_url) return;
    try {
      await navigator.clipboard.writeText(qrData.access_url);
    } catch {
      const el = document.createElement('textarea');
      el.value = qrData.access_url;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      el.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* header */}
      <header className="relative flex items-center justify-between px-3 pt-3 pb-2 shrink-0">
        <button className="icon-btn" onClick={onBack} aria-label="Back to editing" title="Back to editing">
          ‹
        </button>
        <img src={editiqueLogo} alt="Editique" className="h-8 w-auto object-contain select-none" />
        <span style={{ width: 40 }} />
      </header>

      {/* main content: vertically and horizontally centered */}
      <main className="flex-1 overflow-y-auto scroll-hide px-4 py-2 flex flex-col items-center justify-center gap-3">
        <h2 className="hand text-3xl font-bold text-center leading-tight">
          Your Photo Strip is Ready!
        </h2>

        {/* QR Container */}
        <div className="note w-full max-w-[340px] p-4 flex flex-col items-center gap-3">
          {qrData?.qr_code ? (
            <div className="bg-white p-3 border-2 border-[#151515] rounded-xl shadow-sm">
              <img
                src={qrData.qr_code}
                alt="QR Code for Photo Strip"
                className="w-52 h-52 block object-contain mx-auto"
              />
            </div>
          ) : (
            <div className="w-52 h-52 flex items-center justify-center border-2 border-dashed border-[#151515]">
              <p className="hand text-lg">Generating QR...</p>
            </div>
          )}

          <p className="hand text-lg text-center leading-snug px-2 text-[#151515]">
            Scan this QR code using your phone to view and download your customized photo strip.
          </p>

          {/* Expiration badge */}
          <div className="flex items-center justify-center gap-1.5 text-sm hand text-[#333] bg-[#fff] border-2 border-[#151515] px-3 py-1 rounded-full">
            <span>⏳</span>
            <span>This QR code will expire in 24 hours.</span>
          </div>

          {/* direct link fallback / copy option */}
          {qrData?.access_url && (
            <button
              type="button"
              onClick={handleCopy}
              className="btn font-marker text-base px-5 py-1.5 mt-1"
              style={{
                minHeight: 40,
                background: copied ? '#151515' : '#ffe066',
                color: copied ? '#ffffff' : '#151515',
                boxShadow: '2px 2px 0 #151515',
              }}
              title="Copy photo strip link"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {copied ? (
                  <path d="M20 6 9 17l-5-5" />
                ) : (
                  <>
                    <rect x="9" y="9" width="13" height="13" rx="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </>
                )}
              </svg>
              <span>{copied ? 'Link Copied!' : 'Copy Link'}</span>
            </button>
          )}
        </div>
      </main>

      {/* Done / Finish button */}
      <div className="shrink-0 flex flex-col items-center pb-4">
        <button
          className="btn font-marker text-xl"
          style={{ background: '#e6e6e6', padding: '0.3rem 2.8rem' }}
          onClick={onDone}
        >
          Done ✓
        </button>
      </div>
    </div>
  );
}
