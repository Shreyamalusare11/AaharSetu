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
    <div className="notice text-center">
      <p>Share in person only</p>
      {image && <img className="mx-auto" src={image} alt="Single-use handover QR code" />}
      <strong className="text-2xl tracking-widest">{proof.otp}</strong>
      <p>Expires {new Date(proof.expiresAt).toLocaleTimeString()}</p>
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
    <form
      onSubmit={(e) => {
        e.preventDefault();
        confirm(otp);
      }}
    >
      <label>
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
        Confirm {dropoff?"delivery":"pickup"}
      </button>
    </form>
  );
}
