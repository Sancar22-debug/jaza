import { useRef, type ChangeEvent } from 'react';
import { useUIStore } from '../../store/useUIStore';
import { createManagedAssetUrl, releaseManagedAssetUrl } from '../../utils/localAssetRegistry';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

function SliderRow({ label, value, min, max, step, onChange }: SliderRowProps) {
  return (
    <label className="block rounded-lg bg-black/20 border border-white/6 px-[10px] py-[9px]">
      <span className="flex items-center justify-between mb-[7px]">
        <span className="font-geist text-[10px] text-on-surface-variant/70">{label}</span>
        <span className="font-mono text-[9px] text-on-surface-variant/45">{value.toFixed(step < 0.01 ? 5 : 2)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full h-[3px] accent-primary appearance-none rounded-full bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
      />
    </label>
  );
}

const presets = [
  { label: 'Daylight', icon: 'clear_day', preset: 'exterior' as const, time: 'midday', vibe: 'bright airy', background: '#a9c8f0', fog: 0.00015 },
  { label: 'Golden', icon: 'wb_twilight', preset: 'exterior' as const, time: 'sunset', vibe: 'warm cinematic', background: '#8d5d58', fog: 0.0003 },
  { label: 'Night', icon: 'dark_mode', preset: 'exterior' as const, time: 'night', vibe: 'cool dramatic', background: '#060810', fog: 0.0007 },
  { label: 'Interior', icon: 'living', preset: 'interior' as const, time: 'midday', vibe: 'warm soft', background: '#090b12', fog: 0.0007 },
];

export default function EnvironmentEditor() {
  const hdriInputRef = useRef<HTMLInputElement>(null);
  const sceneEnvironment = useUIStore((state) => state.sceneEnvironment);
  const setSceneEnvironment = useUIStore((state) => state.setSceneEnvironment);
  const setEnvironmentPreset = useUIStore((state) => state.setEnvironmentPreset);
  const setEnvironmentalSettings = useUIStore((state) => state.setEnvironmentalSettings);
  const showGrid = useUIStore((state) => state.showGrid);
  const toggleGrid = useUIStore((state) => state.toggleGrid);
  const setFileOperation = useUIStore((state) => state.setFileOperation);

  const applyPreset = (preset: (typeof presets)[number]) => {
    setEnvironmentPreset(preset.preset);
    setEnvironmentalSettings({ timeOfDay: preset.time, lightingVibe: preset.vibe });
    setSceneEnvironment({ backgroundColor: preset.background, fogDensity: preset.fog });
  };

  const importHdri = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.hdr')) {
      setFileOperation({ status: 'error', message: 'Choose a Radiance .hdr environment file.' });
      return;
    }
    if (file.size > 80 * 1024 * 1024) {
      setFileOperation({ status: 'error', message: 'HDRI is larger than 80 MB. Use an optimized environment map.' });
      return;
    }

    if (sceneEnvironment.hdriUrl) releaseManagedAssetUrl(sceneEnvironment.hdriUrl);
    const hdriUrl = createManagedAssetUrl(file, 'environment.hdr');
    setSceneEnvironment({ hdriUrl, hdriName: file.name, showHdriBackground: true });
    setFileOperation({ status: 'success', message: `${file.name} environment loaded` });
  };

  const removeHdri = () => {
    if (sceneEnvironment.hdriUrl) releaseManagedAssetUrl(sceneEnvironment.hdriUrl);
    setSceneEnvironment({ hdriUrl: null, hdriName: null, showHdriBackground: false });
    setFileOperation({ status: 'success', message: 'HDRI removed' });
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-[12px] space-y-[14px]">
      <section>
        <div className="flex items-center gap-[7px] mb-[8px]">
          <span className="icon text-[15px] text-primary">routine</span>
          <h3 className="font-geist text-[10px] font-semibold tracking-[0.14em] uppercase text-on-surface-variant/70">Lighting presets</h3>
        </div>
        <div className="grid grid-cols-2 gap-[6px]">
          {presets.map((preset) => (
            <button
              type="button"
              key={preset.label}
              onClick={() => applyPreset(preset)}
              className="h-[38px] rounded-lg border border-white/6 bg-black/20 hover:bg-primary/8 hover:border-primary/20 flex items-center gap-[7px] px-[9px] text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 transition-colors"
            >
              <span className="icon text-[16px] text-primary/75">{preset.icon}</span>
              <span className="font-geist text-[10px]">{preset.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="pt-[12px] border-t border-white/5">
        <div className="flex items-center justify-between mb-[8px]">
          <div className="flex items-center gap-[7px]">
            <span className="icon text-[15px] text-primary">panorama</span>
            <h3 className="font-geist text-[10px] font-semibold tracking-[0.14em] uppercase text-on-surface-variant/70">HDR environment</h3>
          </div>
          {sceneEnvironment.hdriUrl && (
            <button type="button" onClick={removeHdri} className="font-geist text-[9px] text-error/70 hover:text-error focus-visible:outline-none focus-visible:underline">Remove</button>
          )}
        </div>
        <input ref={hdriInputRef} type="file" accept=".hdr,image/vnd.radiance" onChange={importHdri} className="hidden" />
        <button
          type="button"
          onClick={() => hdriInputRef.current?.click()}
          className="w-full min-h-[48px] rounded-lg border border-dashed border-white/10 bg-black/15 hover:border-primary/30 hover:bg-primary/5 px-[10px] flex items-center gap-[9px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 transition-colors"
        >
          <span className="icon text-[19px] text-primary/75">add_photo_alternate</span>
          <span className="min-w-0">
            <span className="block font-geist text-[10px] text-on-surface truncate">{sceneEnvironment.hdriName ?? 'Load architectural HDRI'}</span>
            <span className="block mt-[2px] font-geist text-[9px] text-on-surface-variant/35">Radiance .hdr · up to 80 MB</span>
          </span>
        </button>
        {sceneEnvironment.hdriUrl && (
          <label className="mt-[7px] h-[30px] rounded-lg bg-black/20 border border-white/6 px-[9px] flex items-center justify-between">
            <span className="font-geist text-[10px] text-on-surface-variant/65">Use HDRI as background</span>
            <input
              type="checkbox"
              checked={sceneEnvironment.showHdriBackground}
              onChange={(event) => setSceneEnvironment({ showHdriBackground: event.target.checked })}
              className="accent-primary"
            />
          </label>
        )}
      </section>

      <section className="pt-[12px] border-t border-white/5 space-y-[7px]">
        <div className="flex items-center gap-[7px] mb-[8px]">
          <span className="icon text-[15px] text-primary">tune</span>
          <h3 className="font-geist text-[10px] font-semibold tracking-[0.14em] uppercase text-on-surface-variant/70">World properties</h3>
        </div>
        <SliderRow label="Environment intensity" value={sceneEnvironment.environmentIntensity} min={0} max={2.5} step={0.05} onChange={(value) => setSceneEnvironment({ environmentIntensity: value })} />
        <SliderRow label="Camera exposure" value={sceneEnvironment.exposure} min={0.2} max={2.5} step={0.05} onChange={(value) => setSceneEnvironment({ exposure: value })} />
        <SliderRow label="Sun intensity" value={sceneEnvironment.sunIntensity} min={0} max={2.5} step={0.05} onChange={(value) => setSceneEnvironment({ sunIntensity: value })} />
        <SliderRow label="Ambient intensity" value={sceneEnvironment.ambientIntensity} min={0} max={2} step={0.05} onChange={(value) => setSceneEnvironment({ ambientIntensity: value })} />
        <SliderRow label="Fog density" value={sceneEnvironment.fogDensity} min={0} max={0.003} step={0.00005} onChange={(value) => setSceneEnvironment({ fogDensity: value })} />

        <label className="h-[38px] rounded-lg bg-black/20 border border-white/6 px-[10px] flex items-center justify-between">
          <span className="font-geist text-[10px] text-on-surface-variant/70">Background color</span>
          <span className="flex items-center gap-[7px]">
            <span className="font-mono text-[9px] uppercase text-on-surface-variant/35">{sceneEnvironment.backgroundColor}</span>
            <input
              type="color"
              value={sceneEnvironment.backgroundColor}
              onChange={(event) => setSceneEnvironment({ backgroundColor: event.target.value })}
              className="w-[24px] h-[24px] rounded bg-transparent border-0 p-0 cursor-pointer"
            />
          </span>
        </label>

        <label className="h-[36px] rounded-lg bg-black/20 border border-white/6 px-[10px] flex items-center justify-between">
          <span className="font-geist text-[10px] text-on-surface-variant/70">Construction grid</span>
          <input type="checkbox" checked={showGrid} onChange={toggleGrid} className="accent-primary" />
        </label>
      </section>
    </div>
  );
}
