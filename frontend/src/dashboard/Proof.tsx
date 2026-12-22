import { useEffect, useState } from "react";
import { Feedback } from "../ui";

export type Proof = { otp: string; qrPayload: string; expiresAt: string };
export function ShowProof({ proof }: { proof: Proof }) {
  const [image, setImage] = useState("");
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(proof.expiresAt) - Date.now()));
    void import("qrcode")
      .then((q) => q.toDataURL(proof.qrPayload, { width: 220 }))
      .then(setImage)
      .catch(() => setImage(""));
    return () => clearTimeout(timer);
  }, [proof]);
  if (expired) return <p role="status">Code expired. Issue another code.</p>;
  return (
    <div className="notice partner-proof-card" aria-live="polite">
      <p className="workspace-eyebrow">Secure handover</p>
      <h3>Share this code in person</h3>
      <p>Ask the assigned collector to scan the QR or enter the one-time code. It expires at the time shown.</p>
      {image ? <img className="partner-proof-qr" src={image} alt="Single-use handover QR code" /> : <p role="status">Preparing QR code…</p>}
      <strong className="partner-proof-otp" aria-label={`One-time code ${proof.otp.split("").join(" ")}`}>{proof.otp}</strong>
      <p className="partner-proof-expiry">Expires {new Date(proof.expiresAt).toLocaleTimeString()}</p>
    </div>
  );
}

export function Confirm({
  dropoff=false,
  id,
  busy,
  confirm,
}: {
  dropoff?:boolean;
  id: string;
  busy: boolean;
  confirm: (otp: string) => void;
}) {
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  async function scan(file: File) {
    setError("");
    try {
      const { default: decode } = await import("jsqr");
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
      canvas.width = bitmap.width * scale;
      canvas.height = bitmap.height * scale;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const qr = decode(
        ctx.getImageData(0, 0, canvas.width, canvas.height).data,
        canvas.width,
        canvas.height,
      );
      const data = JSON.parse(qr?.data || "");
      if (data.claimId !== id || data.stage !== (dropoff?"IN_TRANSIT":"ASSIGNED") || !/^\d{8}$/.test(data.otp)) throw new Error();
      setOtp(data.otp);
    } catch {
      setOtp("");
      setError("Cannot read a matching QR for this claim. Enter the code instead.");
    }
  }
  return (
    <form className="partner-confirm-form" aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        confirm(otp);
      }}
    >
      <div><h3>{dropoff ? "Confirm delivery handover" : "Confirm pickup handover"}</h3><p>Scan the other participant’s QR from an image, or enter their eight-digit code.</p></div>
      <label className="partner-qr-upload">
        Scan {dropoff?"delivery":"pickup"} QR from a photo
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void scan(f);
          }}
        />
      </label>
      <Feedback error={error} />
      <label>
        {dropoff?"Delivery":"Pickup"} code
        <input
          required
          inputMode="numeric"
          pattern="[0-9]{8}"
          maxLength={8}
          value={otp}
          onChange={(e) => setOtp(e.target.value)}
        />
      </label>
      <button className="btn" disabled={busy}>
        {busy ? "Verifying code…" : `Confirm ${dropoff ? "delivery" : "pickup"}`}
      </button>
    </form>
  );
}
