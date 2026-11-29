"use client";

import Image from "next/image";
import { UiIcon } from "../../ui-icon";

type LinkScreenProps = {
  loading: boolean;
  error: string;
  qr: string;
  linkMessage: string;
  refreshableQr: boolean;
  expiredQr: boolean;
  secondsLeft: number;
  refreshQr: () => void;
  cancelQr: () => void;
};

export function LinkScreen({ loading, error, qr, linkMessage, refreshableQr, expiredQr, secondsLeft, refreshQr, cancelQr }: LinkScreenProps) {
  const preparing = !qr && Boolean(linkMessage);
  const approved = qr && (linkMessage.startsWith("Phone approved") || linkMessage.startsWith("Linked."));
  const countdown = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;

  return (
    <div className="link-page">
      <header className="link-brand brand">
        <Image className="brand-mark" src="/sensei-mark.svg" alt="" width={36} height={36} unoptimized /> SenSei
      </header>
      <main className="link-card">
        <div className="link-intro">
          <div>
            <h1>Link your browser</h1>
            <p className="subtitle">Open your SenSei accounts, activity and plans on the web. Approve this browser from the SenSei app on your phone.</p>
          </div>
          <Image className="link-mascot" src="/illustrations/welcome.webp" width={180} height={180} alt="" unoptimized />
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}
        {qr ? (
          <div className="qr-layout">
            <div className={`qr-box${refreshableQr ? " expired" : ""}`}>
              <Image src={qr} alt="One-time SenSei browser link QR code" width={256} height={256} unoptimized />
              {refreshableQr && (
                <div className="qr-expired-overlay">
                  <div className="qr-expired-content">
                    <strong>{expiredQr ? "QR code expired" : "Link unavailable"}</strong>
                    <button className="button primary" onClick={refreshQr}><UiIcon name="refresh" size={16} /> Refresh code</button>
                  </div>
                </div>
              )}
            </div>
            <div className="steps">
              <ol className="link-steps">
                <li>Open SenSei on your phone.</li>
                <li>Go to <strong>Backup &amp; sync</strong> and choose <strong>Link a browser</strong>.</li>
                <li>Scan the code and approve the link.</li>
              </ol>
              <p className="link-status" role="status">{approved ? linkMessage : expiredQr ? "Create a new code to continue." : refreshableQr ? "Refresh the code to try again." : "Waiting for approval on your phone."}</p>
              {!refreshableQr && !approved && <p className="link-countdown">Code expires in {countdown}</p>}
              {!approved && <button className="button" onClick={cancelQr}>Cancel link</button>}
            </div>
          </div>
        ) : (
          <div className="link-actions">
            {preparing || loading ? (
              <>
                <p className="qr-preparing" role="status"><span className="qr-spinner" aria-hidden="true" />{loading ? "Checking browser access…" : linkMessage}</p>
                {preparing && <button className="button" onClick={cancelQr}>Cancel link</button>}
              </>
            ) : <button className="button primary" onClick={refreshQr}>{error ? "Try again" : "Show QR code"}</button>}
          </div>
        )}
      </main>
      <footer className="link-footer"><UiIcon name="lock" size={16} /> End-to-end encrypted</footer>
    </div>
  );
}
