// Shown when the free trial is used up (or while confirming a payment).
export default function Paywall({ price, busy, checking, onPay, onClose }) {
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-white px-6">
      {checking ? (
        <p className="font-marker text-[#151515] text-2xl -rotate-2">Confirming your payment…</p>
      ) : (
        <>
          <p className="font-marker text-[#151515] text-2xl -rotate-2">Free trial used!</p>
          <div className="note w-full max-w-xs p-4 text-center">
            <p>
              Another strip costs <b>₱{price}</b>, paid with GCash.
            </p>
          </div>
          <button
            className="btn font-marker text-xl"
            style={{ background: '#151515', color: '#fff', padding: '0.3rem 1.6rem' }}
            onClick={onPay}
            disabled={busy}
          >
            {busy ? '…' : `Pay ₱${price}`}
          </button>
          <button className="underline text-[#151515]" onClick={onClose}>
            Not now
          </button>
        </>
      )}
    </div>
  );
}