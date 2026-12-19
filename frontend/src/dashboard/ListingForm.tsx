import { useState, type FormEvent } from "react";
import { LocateFixed } from "lucide-react";
import { Feedback, Field } from "../ui";
import { categories, local, units, useAction, words, type Need } from "./data";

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

export default function ListingForm({ need, close }: { need?: Need; close: () => void }) {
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
        if (photos.length > 8 || photos.some((f) => f.size > 5242880 || !f.size))
          throw new Error("Choose 1–8 photos up to 5 MB each.");
        const photoUrls: string[] = [];
        for (const file of photos) {
          const url = uploads.get(file) ?? (await request<{ url: string }>("photos", "POST", file)).url;
          uploads.set(file, url);
          photoUrls.push(url);
        }
        await request("donations", "POST", {
          ...base,
          preparedAt,
          consumptionDeadline,
          photoUrls,
          pickupLocation: location,
          description: val("description"),
          storageDetails: val("storageDetails"),
          pickupAddress: val("pickupAddress"),
          allergens: val("allergens")
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean),
          dietClassification: val("dietClassification"),
          safetyDeclarationAccepted: form.has("safety"),
          allergenDeclarationAccepted: form.has("declare"),
        });
      }
      close();
    });
  }
  return (
    <section className="card">
      <h2>{donor ? "New donation" : need ? "Edit requirement" : "New requirement"}</h2>
      <form onSubmit={submit} aria-busy={busy}>
        <Field
          name="title"
          label="Food or meal name"
          required
          minLength={3}
          maxLength={180}
          defaultValue={need?.title}
        />
        <label>
          Category
          <select name="category" defaultValue={need?.category}>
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
            defaultValue={need?.quantity}
          />
          <label>
            Unit
            <select name="unit" defaultValue={need?.unit}>
              <Options items={units} />
            </select>
          </label>
        </div>
        {donor ? (
          <>
            <label>
              Food type
              <select name="dietClassification" required defaultValue="">
                <option value="">Choose a classification</option>
                <Options items={["VEGETARIAN", "NON_VEGETARIAN"]} />
              </select>
            </label>
            <Field label="Description (optional)" name="description" maxLength={5000} />
            <Field
              label="Food photos"
              name="photos"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              required
              hint="1–8 public photos, up to 5 MB each. Avoid faces and personal details."
            />
            <Field label="Prepared at" name="preparedAt" type="datetime-local" required />
            <Field label="Consumption deadline" name="consumptionDeadline" type="datetime-local" required />
            <Field
              label="Storage and handling"
              name="storageDetails"
              minLength={3}
              maxLength={1000}
              required
            />
            <Field
              label="Allergens"
              name="allergens"
              hint="Separate with commas. Leave blank only if there are none."
            />
            <Field label="Pickup address" name="pickupAddress" minLength={5} maxLength={500} required />
          </>
        ) : (
          <Field
            label="Needed by (optional)"
            name="neededBy"
            type="datetime-local"
            defaultValue={need?.neededBy ? local(need.neededBy) : ""}
          />
        )}
        <Coordinates need={need} />
        {donor && (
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
            {busy ? "Saving…" : donor ? "Publish donation" : "Save requirement"}
          </button>
          <button type="button" className="minor" disabled={busy} onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
