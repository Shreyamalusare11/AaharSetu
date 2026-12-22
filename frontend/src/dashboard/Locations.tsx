import { useState } from "react";
import { ExternalLink, MapPin } from "lucide-react";
import { Feedback } from "../ui";
import { useAction } from "./data";

type Point = { coordinates: [number, number] };
type Places = { pickup: Point | null; destination: Point | null };
type PlaceName = keyof Places;

function openStreetMap(lat: number, lng: number) {
  const margin = 0.004;
  const box = [lng - margin, lat - margin, lng + margin, lat + margin].map(value => value.toFixed(6)).join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${lat},${lng}`;
}

export function Locations({ id }: { id: string }) {
  const { request, run, error, busy } = useAction();
  const [points, setPoints] = useState<Places>();
  const [visible, setVisible] = useState<PlaceName>();
  if (!points)
    return <div className="partner-location-control">
      <button className="minor partner-show-locations" disabled={busy} onClick={() => void run(async () => { const result = await request<Places>("operations/deliveries/" + id + "/locations"); setPoints(result); setVisible(result.pickup ? "pickup" : result.destination ? "destination" : undefined); })}>
        <MapPin size={16}/>{busy ? "Loading locations…" : "Show delivery locations"}
      </button>
      <Feedback error={error}/>
    </div>;
  const entries = (Object.entries(points) as [PlaceName, Point | null][]).filter((entry): entry is [PlaceName, Point] => !!entry[1]);
  return <section className="partner-location-panel" aria-label="Pickup and delivery locations">
    {entries.length ? <><div className="partner-location-actions">{entries.map(([key, point]) => {
      const [lng, lat] = point.coordinates;
      const label = key === "pickup" ? "Pickup location" : "Destination";
      return <button key={key} className={visible === key ? "partner-location-choice is-selected" : "partner-location-choice"} onClick={() => setVisible(key)}><MapPin size={15}/><span>{label}<small>{lat.toFixed(5)}, {lng.toFixed(5)}</small></span></button>;
    })}</div>
    {visible && points[visible] && (() => { const [lng, lat] = points[visible]!.coordinates; const label = visible === "pickup" ? "pickup location" : "delivery destination"; return <div className="partner-map-frame"><iframe title={`OpenStreetMap showing the ${label}`} src={openStreetMap(lat, lng)} loading="lazy" referrerPolicy="no-referrer"/><a className="partner-map-external" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`} target="_blank" rel="noreferrer"><ExternalLink size={14}/>Open larger map</a></div>; })()}
    <p className="partner-map-note">Map shows the selected location only. No road route or live tracking is available.</p></> : <p className="partner-map-note">Location coordinates are not available for this delivery.</p>}
  </section>;
}
