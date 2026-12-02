import { useEffect, useState } from 'react';
import Home from './Home.jsx';
import Camera from './Camera.jsx';
import DoodlePage from './DoodlePage.jsx';
import Frames from './Frames.jsx';
import QrCodeScreen from './QrCodeScreen.jsx';
import SharedStrip from './SharedStrip.jsx';
import Paywall from './Paywall.jsx';
import { BUILTIN } from './frames.js';
import { api, booth } from './api.js';

function getInitialToken() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const tokenParam = params.get('strip') || params.get('token');
  if (tokenParam) return tokenParam;
  const match = window.location.pathname.match(/\/strip\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

// Flow: home (coin) -> choose a frame -> camera -> doodle -> qr code
export default function App() {
  const initialToken = getInitialToken();
  const [screen, setScreen] = useState(initialToken ? 'view-strip' : 'home');
  const [sharedToken, setSharedToken] = useState(initialToken);
  const [photos, setPhotos] = useState(null);
  const [frame, setFrame] = useState(BUILTIN[0]);
  const [session, setSession] = useState(0); // remount the doodle page for each new strip
  const [qrData, setQrData] = useState(null);

  // free trial / payment state
  const [boothToken, setBoothToken] = useState(null);
  const [paywall, setPaywall] = useState(null); // { price, busy } or null
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    api.csrf().catch(() => {});
    // coming back from GCash checkout
    const p = new URLSearchParams(window.location.search);
    if (p.get('paid') === '1') {
      window.history.replaceState({}, '', '/');
      setScreen('checking');
    }
  }, []);

  // wait for the webhook to add the credit after GCash redirects back
  useEffect(() => {
    if (screen !== 'checking') return;
    let tries = 0;
    const id = setInterval(async () => {
      tries += 1;
      try {
        const r = await booth.status();
        if (r.data.credits > 0 || tries > 15) {
          clearInterval(id);
          setScreen('frames');
        }
      } catch {
        if (tries > 15) {
          clearInterval(id);
          setScreen('home');
        }
      }
    }, 2000);
    return () => clearInterval(id);
  }, [screen]);

  // the gate: runs `next` only if the user has a free trial or a credit
  const beginSession = async (next) => {
    if (boothToken) return next(); // already paid for this strip
    if (starting) return;
    setStarting(true);
    try {
      const r = await booth.start();
      if (r.status === 402) {
        setPaywall({ price: r.data.price ?? 20, busy: false });
        return;
      }
      if (!r.ok) {
        alert('Something went wrong. Please try again.');
        return;
      }
      setBoothToken(r.data.booth_token);
      next();
    } finally {
      setStarting(false);
    }
  };

  const handlePay = async () => {
    setPaywall((p) => ({ ...p, busy: true }));
    const r = await booth.checkout();
    if (r.ok) window.location.href = r.data.checkout_url;
    else setPaywall((p) => ({ ...p, busy: false }));
  };

  const handleFinish = async (blob) => {
    const res = await api.finishStrip(blob, { boothToken });
    setBoothToken(null); // this payment is now used up
    setQrData(res);
    setScreen('qr');
  };

  const handleDone = () => {
    setPhotos(null);
    setQrData(null);
    setBoothToken(null);
    setSession((s) => s + 1);
    setScreen('home');
  };

  const handleGoToBooth = () => {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({}, '', '/');
    }
    setSharedToken(null);
    setPhotos(null);
    setBoothToken(null);
    setSession((s) => s + 1);
    setScreen('home');
  };

  return (
    <div className="h-full flex items-center justify-center">
      {/* wobble filter: gives borders a hand-drawn edge */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
        <filter id="wobble" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="3" />
        </filter>
      </svg>
      <div className="phone relative flex flex-col w-full max-w-[430px] h-full max-h-[880px]">
        {screen === 'home' && (
          <Home
            onStart={() => setScreen('frames')}
            onSkip={() =>
              beginSession(() => {
                setPhotos(null);
                setSession((s) => s + 1);
                setScreen('doodle');
              })
            }
          />
        )}
        {screen === 'frames' && (
          <Frames
            onBack={() => setScreen('home')}
            onSelect={(f) =>
              beginSession(() => {
                setFrame(f);
                setScreen('camera');
              })
            }
          />
        )}
        {screen === 'camera' && (
          <Camera
            frame={frame}
            onBack={() => setScreen('frames')}
            onDone={(shots) => {
              setPhotos(shots);
              setSession((s) => s + 1);
              setScreen('doodle');
            }}
          />
        )}
        {screen === 'doodle' && (
          <DoodlePage
            key={session}
            photos={photos}
            frame={frame}
            onBack={() => setScreen('camera')}
            onFinish={handleFinish}
          />
        )}
        {screen === 'qr' && (
          <QrCodeScreen
            qrData={qrData}
            onBack={() => setScreen('doodle')}
            onDone={handleDone}
          />
        )}
        {screen === 'view-strip' && (
          <SharedStrip
            token={sharedToken}
            onGoToBooth={handleGoToBooth}
          />
        )}

        {screen === 'checking' && <Paywall checking />}
        {paywall && (
          <Paywall
            price={paywall.price}
            busy={paywall.busy}
            onPay={handlePay}
            onClose={() => setPaywall(null)}
          />
        )}
      </div>
    </div>
  );
}