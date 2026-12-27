import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  applyPreset, assets, lightLayers, original, placeDecor, presets, slots, sprite, thumbnail,
  type Appearance, type Slot,
} from "@/art/appearance";
import { NightGlassDrawer } from "./NightGlassDrawer";
import { PixelButton, PixelIcon } from "./PixelUI";
import "./Customize.css";

const categories = ["Looks", "Tree", "Topper", "Lights", "Pet", "Decor"] as const;
const groups = {
  Tree: ["spruce", ...Object.keys(assets).filter(id => id.startsWith("trees/"))],
  Topper: ["none", "star", ...Object.keys(assets).filter(id => id.startsWith("toppers/"))],
  Lights: ["off", "original", ...Object.keys(lightLayers)],
  Pet: ["none", "tabby", ...Object.keys(assets).filter(id => id.startsWith("pets/"))],
  Decor: ["none", ...Object.keys(assets).filter(id => id.startsWith("decor/"))],
};
const labels: Record<string, string> = { star: "Gold Star", spruce: "Classic Spruce", tabby: "Tabby", original: "Original" };
const positions: Record<Slot, string> = {
  leftOuter: "Far left", leftInner: "Left", rightInner: "Right", rightOuter: "Far right",
};

function label(id: string) {
  const asset = sprite(id);
  const name = asset && "species" in asset ? asset.species : asset?.label ?? labels[id] ?? id;
  return name.charAt(0).toUpperCase() + name.slice(1).replaceAll("-", " ");
}

function Choice({ id, title, subtitle, selected, choose }: {
  id: string; title: string; subtitle?: string; selected: boolean; choose: () => void;
}) {
  const src = thumbnail(id);
  return <button type="button" aria-pressed={selected} onClick={choose}
    className={subtitle ? "custom-look-card" : undefined}>
    {src && <img alt="" src={src} width={54} height={54} draggable={false} />}
    {subtitle ? (
      <span className="custom-look-meta">
        <span className="custom-look-title">{title}</span>
        <span className="custom-look-tag">{subtitle}</span>
      </span>
    ) : title}
    {selected && <PixelIcon name="check" />}
  </button>;
}

interface Props {
  open: boolean;
  draft: Appearance;
  change: (next: Appearance) => void;
  undo?: () => void;
  close: () => void;
  save: () => void;
  saving: boolean;
  error: boolean;
  ambientControls: ReactNode;
  portrait: ReactNode;
}

export function Customize({ open, draft, change, undo, close, save, saving, error, ambientControls, portrait }: Props) {
  const preview = useRef<HTMLDialogElement>(null);
  const [showPortrait, setShowPortrait] = useState(false);
  const [category, setCategory] = useState<typeof categories[number]>("Looks");
  const [item, setItem] = useState("none");
  const body = useRef<HTMLDivElement>(null);
  const updateScrollFades = useCallback(() => {
    const el = body.current;
    if (!el) return;
    if (el.scrollTop > 2) el.dataset.fadeTop = "true";
    else delete el.dataset.fadeTop;
    if (el.scrollHeight - el.clientHeight - el.scrollTop > 2) el.dataset.fadeBottom = "true";
    else delete el.dataset.fadeBottom;
  }, []);

  useEffect(() => {
    if (!open) return;
    updateScrollFades();
    const el = body.current;
    if (!el) return;
    const frame = requestAnimationFrame(updateScrollFades);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateScrollFades);
    observer?.observe(el);
    for (const child of el.children) observer?.observe(child);
    window.addEventListener("resize", updateScrollFades);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", updateScrollFades);
    };
  }, [open, category, draft.pet, updateScrollFades]);

  const key = category === "Tree" ? "tree" : category === "Pet" ? "pet" :
    category === "Topper" ? "topper" : "lights";
  const source = slots.find(slot => draft.decor[slot] === item);

  return <NightGlassDrawer
    open={open}
    onClose={close}
    closeDisabled={saving}
    title="Customize"
    titleIcon={<PixelIcon name="edit" size={32} />}
    panelVariant="starlight"
    className="is-customize"
    headerAction={<PixelButton disabled={!undo || saving} onClick={undo}>Undo</PixelButton>}
  >
    <div className="customize-content" aria-busy={saving}>
      <div className="custom-tabs" role="tablist" aria-label="Customization categories">
        {categories.map((name, idx) => <button key={name} id={`custom-tab-${name}`} type="button" role="tab"
          aria-selected={category === name} tabIndex={category === name ? 0 : -1}
          onClick={() => { setCategory(name); body.current?.scrollTo(0, 0); }}
          onKeyDown={event => {
            if (event.key === "ArrowRight") {
              const next = categories[(idx + 1) % categories.length]!;
              setCategory(next); body.current?.scrollTo(0, 0);
              document.getElementById(`custom-tab-${next}`)?.focus();
            } else if (event.key === "ArrowLeft") {
              const prev = categories[(idx - 1 + categories.length) % categories.length]!;
              setCategory(prev); body.current?.scrollTo(0, 0);
              document.getElementById(`custom-tab-${prev}`)?.focus();
            }
          }}>{name}</button>)}
      </div>
      <div className="custom-scroll" ref={body} inert={saving} onScroll={updateScrollFades}>
        {category === "Pet" && draft.pet !== "none" &&
          <label>Pet name <input className="nook-input" placeholder="Optional" value={draft.petName} maxLength={20}
            autoComplete="off" spellCheck={false}
            onChange={event => change({ ...draft, petName: event.target.value.replace(/[<>\p{Cc}\p{Cf}]/gu, "") })} /></label>}
        {category === "Decor" && <div className="custom-positions">
          {slots.map(slot => {
            const current = draft.decor[slot];
            const blocked = current === item || (item === "none" ? !current : !!current && !source);
            return <button key={slot} disabled={blocked}
              onClick={() => change({ ...draft, decor: placeDecor(draft.decor, slot, item) })}>
              {positions[slot]}<small>{current ? label(current) : "Empty"}</small>
            </button>;
          })}
          <small>{item === "none" ? "Choose a position to clear, or pick an item." :
            source ? "Choose a position to move or swap." : "Choose an empty position."}</small>
        </div>}
        <div className="custom-grid" data-group={category}>
          {category === "Looks" ? presets.map(preset => {
            const look = applyPreset(preset, draft.petName);
            const tag = `${label(preset.pet)} · ${label(preset.lights)}`;
            return <Choice key={preset.name} id={preset.tree} title={preset.name} subtitle={tag}
              selected={look.tree === draft.tree && look.topper === draft.topper && look.pet === draft.pet &&
                look.lights === draft.lights && slots.every(slot => look.decor[slot] === draft.decor[slot])}
              choose={() => change(look)} />;
          }) : groups[category].map(id =>
            <Choice key={id} id={id} title={label(id)}
              selected={(category === "Decor" ? item : draft[key]) === id}
              choose={() => category === "Decor" ? setItem(id) :
                change({ ...draft, [key]: id, petName: category === "Pet" && id !== draft.pet ? "" : draft.petName })} />
          )}
        </div>
        <button className="custom-reset" onClick={() => change(original)}>Original Nook</button>
      </div>
      <div className="customize-ambient-controls">{ambientControls}</div>
      {error && <small role="alert">Couldn’t save. Your changes are still here.</small>}
      <div className="custom-footer">
        <PixelButton disabled={saving} onClick={close}>Cancel</PixelButton>
        <PixelButton disabled={saving} aria-label="Tree portrait" onClick={() => {
          setShowPortrait(true);
          preview.current?.showModal();
        }}>Portrait</PixelButton>
        <PixelButton disabled={saving} variant="honey" onClick={save}>{saving ? "Saving…" : error ? "Retry" : "Save"}</PixelButton>
      </div>
    </div>
    <dialog ref={preview} className="tree-portrait" aria-label="Tree portrait"
      onClose={() => setShowPortrait(false)}>
      <h2>Tree portrait</h2>
      {showPortrait && portrait}
      <PixelButton onClick={() => preview.current?.close()}>Back to customisation</PixelButton>
    </dialog>
  </NightGlassDrawer>;
}
