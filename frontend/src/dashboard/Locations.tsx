import { useState } from "react";
import { Feedback } from "../ui";
import { useAction } from "./data";

type Point = { coordinates: [number, number] };
export function Locations({ id }: { id: string }) {
  const { request, run, error, busy } = useAction();
  const [points, setPoints] = useState<{ pickup: Point; destination: Point }>();
  if (!points)
    return (
      <div>
        <button
          className="minor"
          disabled={busy}
          onClick={() =>
            void run(async () => setPoints(await request("operations/deliveries/" + id + "/locations")))
          }
        >
          Show route coordinates
        </button>
        <Feedback error={error} />
      </div>
    );
  return (
    <div>
      {Object.entries(points).map(([label, point]) => {
        const [lng, lat] = point.coordinates;
        return (
          <a
            key={label}
            className="minor"
            href={"https://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lng}
            target="_blank"
            rel="noreferrer"
          >
            {label === "pickup" ? "Pickup" : "Destination"} · {lat}, {lng} ↗
          </a>
        );
      })}
    </div>
  );
}
