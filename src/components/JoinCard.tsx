import { useMemo } from 'react';
import qrcode from 'qrcode-generator';
import { joinUrl } from '../buzzer/protocol';

/** A QR code as one SVG path (drawn here rather than injected as markup). */
export function QrCode({ text, className }: { text: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
    return { size: n + 4, path: d };
  }, [text]);
  return (
    <svg className={className} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code to join">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" shapeRendering="crispEdges" />
    </svg>
  );
}

/** How players join the buzzer room: shown on the board, on the TV and the host's screen. */
export function JoinCard({ code }: { code: string }) {
  const url = joinUrl(code);
  return (
    <aside className="join-card" aria-label="Join with your phone">
      <QrCode text={url} className="join-qr" />
      <div>
        <div className="join-title">📱 Buzz from your phone</div>
        <div className="join-code">{code}</div>
        <div className="join-url">{new URL(url).host}</div>
      </div>
    </aside>
  );
}
