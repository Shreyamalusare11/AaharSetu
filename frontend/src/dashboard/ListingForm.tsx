import { useState, type FormEvent } from "react";
import { LocateFixed } from "lucide-react";
import { Feedback, Field } from "../ui";
import { categories, local, units, useAction, words, type Food, type Need } from "./data";

export function Options({ items }: { items: string[] }) {
  return items.map((value) => (
    <option key={value} value={value}>
      {words(value)}
    </option>
  ));
}
function Coordinates({ need }: { need?: Need }) {
  const [lat, setLat] = useState(String(need?.location?.latitude ?? ""));
  const [lng, setLng] = useState(String(need?.location?.longitude ?? ""));
  const [status, setStatus] = useState("");
  function locate() {
    if (!navigator.geolocation) return setStatus("Location unavailable. Enter coordinates below.");
    setStatus("Locating…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLat(coords.latitude.toFixed(6));
        setLng(coords.longitude.toFixed(6));
        setStatus("Check the coordinates before saving.");
      },
      () => setStatus("Location unavailable. Enter coordinates below."),
      { timeout: 10000 },
    );
  }
  return (
    <fieldset>
      <legend>Location</legend>
      <button type="button" className="minor" onClick={locate}>
        <LocateFixed size={16} /> Use current location
      </button>
      <small role="status">{status}</small>
      <div className="pair mt-2">
        <Field
          label="Latitude"
          name="latitude"
          type="number"
          min="-90"
          max="90"
          step="any"
          required
          value={lat}
          onChange={(e) => setLat(e.target.value)}
        />
        <Field
          label="Longitude"
          name="longitude"
          type="number"
          min="-180"
          max="180"
          step="any"
          required
          value={lng}
          onChange={(e) => setLng(e.target.value)}
        />
      </div>
    </fieldset>
  );
}

export default function ListingForm({ need, donation, close }: { need?: Need; donation?: Food; close: () => void }) {
  const { request, busy, error, run, donor } = useAction();
  const [uploads] = useState(() => new Map<File, string>());
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const val = (k: string) => String(form.get(k) ?? "").trim();
    const base = {
      title: val("title"),
      category: val("category"),
      unit: val("unit"),
      quantity: Number(val("quantity")),
    };
    const location = { latitude: Number(val("latitude")), longitude: Number(val("longitude")) };
    void run(async () => {
      if (!donor) {
        await request(need ? "requirements/" + need.id : "requirements", need ? "PATCH" : "POST", {
          ...base,
          location,
          neededBy: val("neededBy") ? new Date(val("neededBy")) : null,
        });
      } else {
        const preparedAt = new Date(val("preparedAt"));
        const consumptionDeadline = new Date(val("consumptionDeadline"));
        if (preparedAt > new Date() || consumptionDeadline <= new Date())
          throw new Error("Preparation must be in the past and consumption deadline in the future.");
        const photos = form.getAll("photos") as File[];
        if (photos.length + (donation?.photoUrls.length ?? 0) > 8 || photos.some((f) => f.size > 5242880 || !f.size))
          throw new Error("Choose photos so the listing has 1–8 total, up to 5 MB each.");
        const photoUrls: string[] = [...(donation?.photoUrls ?? [])];
        for (const file of photos) {
          const url = uploads.get(file) ?? (await request<{ url: string }>("photos", "POST", file)).url;
          uploads.set(file, url);
          photoUrls.push(url);
        }
        const payload = {
          ...base,
          preparedAt,
          consumptionDeadline,
          photoUrls,
          ...(!donation ? { pickupLocation: location } : {}),
          description: val("description"),
          storageDetails: val("storageDetails"),
          pickupAddress: val("pickupAddress"),
          allergens: val("allergens")
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean),
          dietClassification: val("dietClassification"),
          safetyDeclarationAccepted: true,
          allergenDeclarationAccepted: true,
        };
        await request(donation ? "donations/" + donation.id : "donations", donation ? "PATCH" : "POST", payload);
      }
      close();
    });
  }
  return (
    <section className="card">
      <h2>{donor ? donation ? "Edit donation" : "New donation" : need ? "Edit requirement" : "New requirement"}</h2>
      <form onSubmit={submit} aria-busy={busy}>
        <Field
          name="title"
          label="Food or meal name"
          required
          minLength={3}
          maxLength={180}
          defaultValue={donation?.title ?? need?.title}
        />
        <label>
          Category
            <select name="category" defaultValue={donation?.category ?? need?.category}>
            <Options items={categories} />
          </select>
        </label>
        <div className="pair">
          <Field
            label="Quantity"
            name="quantity"
            type="number"
            min=".001"
            step=".001"
            max={999999999}
            required
            defaultValue={donation?.quantity ?? need?.quantity}
          />
          <label>
            Unit
            <select name="unit" defaultValue={donation?.unit ?? need?.unit}>
              <Options items={units} />
            </select>
          </label>
        </div>
        {donor ? (
          <>
            <label>
              Food type
              <select name="dietClassification" required defaultValue={donation?.dietClassification ?? ""}>
                <option value="">Choose a classification</option>
                <Options items={["VEGETARIAN", "NON_VEGETARIAN"]} />
              </select>
            </label>
            <Field label="Description (optional)" name="description" maxLength={5000} defaultValue={donation?.description ?? ""} />
            <Field
              label="Food photos"
              name="photos"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              required={!donation}
              hint={donation ? `${donation.photoUrls.length} existing photo(s) retained. Add up to ${Math.max(0, 8-donation.photoUrls.length)} more, up to 5 MB each.` : "1–8 public photos, up to 5 MB each. Avoid faces and personal details."}
            />
            <Field label="Prepared at" name="preparedAt" type="datetime-local" required defaultValue={donation ? local(donation.preparedAt) : undefined} />
            <Field label="Consumption deadline" name="consumptionDeadline" type="datetime-local" required defaultValue={donation ? local(donation.consumptionDeadline) : undefined} />
            <Field
              label="Storage and handling"
              name="storageDetails"
              minLength={3}
              maxLength={1000}
              required
              defaultValue={donation?.storageDetails}
            />
            <Field
              label="Allergens"
              name="allergens"
              defaultValue={donation?.allergens.join(", ")}
              hint="Separate with commas. Leave blank only if there are none."
            />
            <Field label="Pickup address" name="pickupAddress" minLength={5} maxLength={500} required defaultValue={donation?.pickupAddress} />
          </>
        ) : (
          <Field
            label="Needed by (optional)"
            name="neededBy"
            type="datetime-local"
            defaultValue={need?.neededBy ? local(need.neededBy) : ""}
          />
        )}
        {!donation && <Coordinates need={need} />}
        {donor && !donation && (
          <>
            <label className="tick">
              <input name="safety" type="checkbox" required />I confirm the food was handled safely and the
              storage details are accurate.
            </label>
            <label className="tick">
              <input name="declare" type="checkbox" required />I have declared all known allergens.
            </label>
          </>
        )}
        <Feedback error={error} />
        <div className="tools">
          <button className="btn" disabled={busy}>
            {busy ? "Saving…" : donor ? donation ? "Save donation" : "Publish donation" : "Save requirement"}
          </button>
          <button type="button" className="minor" disabled={busy} onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
