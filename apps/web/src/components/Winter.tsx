import { useEffect, useRef, useState } from "react";
import extras from "../../public/art/Nook-Winter-Extras/manifest.json";
import { PixelButton, PixelDivider, PixelIcon, PixelIconButton } from "./PixelUI";
import "./Winter.css";

const skies = ["Dusk", "Night", "Morning", "Day", "Auto"];
const weather = ["Light", "Flurry", "Auto", "Off"];
// Keep the stored station IDs compatible with existing radio preferences.
const stations = ["snowfall", "hearth", "winter-bells"] as const;
const root = "/art/Nook-Winter-Extras/";

function preference(key: string, allowed: string[]) {
  try {
    const value = localStorage.getItem("nook." + key);
    if (value && allowed.includes(value)) return value;
  } catch { /* Storage is optional. */ }
  return allowed[0]!;
}

function remember(key: string, value: string) {
  try { localStorage.setItem("nook." + key, value); } catch { /* Session only. */ }
}

export function useWinter() {
  const [sky, setSky] = useState("Dusk");
  const [snow, setSnow] = useState("Light");
  const [hour, setHour] = useState(18);
  useEffect(() => {
    const tick = () => { if (!document.hidden) setHour(new Date().getHours()); };
    const initId = setTimeout(() => {
      setSky(preference("sky", skies));
      setSnow(preference("snow", weather));
      tick();
    }, 0);
    const timer = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(initId);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const local = hour < 6 || hour >= 20 ? "Night" : hour < 10 ? "Morning" : hour < 17 ? "Day" : "Dusk";
  return {
    sky, snow, phase: sky === "Auto" ? local : sky,
    flurry: snow === "Flurry" || (snow === "Auto" && local === "Night"),
    changeSky(value: string) { setSky(value); remember("sky", value); },
    changeSnow(value: string) { setSnow(value); remember("snow", value); },
  };
}

export function WeatherPanel({ winter }: { winter: ReturnType<typeof useWinter> }) {
  const panel = useRef<HTMLDialogElement>(null);

  return <>
    <button type="button" className="pixel-toggle nook-ambient-btn" aria-label="Weather settings" onClick={() => panel.current?.showModal()}>
      <PixelIcon name="settings" />
      <span>Weather</span>
    </button>
    <dialog
      ref={panel}
      aria-label="Weather settings"
      className="winter-panel pixel-form"
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
          panel.current?.close();
        }
      }}
    >
      <header>Weather <PixelIconButton icon="close" aria-label="Close" onClick={() => panel.current?.close()} /></header>
      <PixelDivider />
      <label>Time of day<select className="nook-select" value={winter.sky} onChange={e => winter.changeSky(e.target.value)}>
        {skies.map(s => <option key={s}>{s}</option>)}
      </select></label>
      <label>Snowfall<select className="nook-select" value={winter.snow} onChange={e => winter.changeSnow(e.target.value)}>
        {weather.map(s => <option key={s}>{s}</option>)}
      </select></label>
    </dialog>
  </>;
}

export function WinterPanel() {
  const panel = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLAudioElement>(null);
  const radioImgRef = useRef<HTMLImageElement>(null);
  const [radioMissing, setRadioMissing] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    const img = radioImgRef.current;
    setRadioMissing(Boolean(img && img.complete && img.naturalWidth === 0));
  }, []);
  const [station, setStation] = useState("Off");
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const [volume, setVolume] = useState(0.3);
  useEffect(() => {
    const audio = player.current!;
    const initId = setTimeout(() => {
      setStation(preference("radio", ["Off", ...stations]));
      const nextVolume = preference("volume", ["0.3", "0", "0.1", "0.2", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9", "1"]);
      setVolume(Number(nextVolume));
    }, 0);
    return () => {
      clearTimeout(initId);
      audio.pause();
    };
  }, []);

  async function tune(value: string) {
    const audio = player.current!;
    const current = ++request.current;
    audio.pause();
    setPlaying(false);
    setStation(value);
    remember("radio", value);
    setError(false);
    const id = stations.find(key => key === value);
    if (!id) {
      audio.removeAttribute("src");
      audio.load();
      return;
    }
    const source = root + extras.audio[id].path;
    if (audio.getAttribute("src") !== source || audio.error) audio.src = source;
    audio.volume = volume;
    try {
      await audio.play();
    } catch {
      if (current === request.current && player.current) setError(true);
    }
  }

  return <>
    <button type="button" className="pixel-toggle nook-ambient-btn" aria-label="Open radio" onClick={() => panel.current?.showModal()}>
      <img
        ref={radioImgRef}
        width="24"
        height="24"
        alt=""
        src={root + extras.sprites.radio.path}
        data-art-missing={radioMissing || undefined}
        onError={() => setRadioMissing(true)}
      />
      <span>Radio</span>
    </button>
    <audio
      ref={player}
      onPlaying={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onEnded={() => {
        const index = stations.findIndex(id => id === station);
        if (index >= 0) void tune(stations[(index + 1) % stations.length]!);
      }}
    />
    <dialog
      ref={panel}
      aria-label="Radio"
      className="winter-panel pixel-form"
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
          panel.current?.close();
        }
      }}
    >
      <header>Radio <PixelIconButton icon="close" aria-label="Close" onClick={() => panel.current?.close()} /></header>
      <PixelDivider />
      <label>Station<select className="nook-select" value={station} onChange={e => void tune(e.target.value)}>
        <option value="Off">None (stopped)</option>
        <option value="snowfall">Satie · Gymnopédie No. 1</option>
        <option value="hearth">Chopin · Nocturne No. 2</option>
        <option value="winter-bells">Chopin · Nocturne No. 1</option>
      </select></label>
      <label>Volume<input type="range" min="0" max="1" step="0.1" value={volume} onChange={e => {
        setVolume(e.target.valueAsNumber);
        player.current!.volume = e.target.valueAsNumber;
        remember("volume", e.target.value);
      }} /></label>
      <PixelButton variant="honey" onClick={() => playing ? player.current?.pause() : void tune(station === "Off" ? stations[0] : station)}>
        {playing ? "Pause" : "Play"}
      </PixelButton>
      {volume === 0 && <p role="status">Volume is muted.</p>}
      {error && <p role="alert">Playback unavailable. Try Play again.</p>}
    </dialog>
  </>;
}
