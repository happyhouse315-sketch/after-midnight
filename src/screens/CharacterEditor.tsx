import { useState } from 'react';
import type { Appearance, PlayerProfile } from '@shared/player';
import { NAME_MAX, sanitizeName } from '@shared/player';
import { PixelCharacter } from '../pixel/PixelCharacter';
import { ACCESSORY_OPTIONS, COAT_OPTIONS, DEFAULT_DETECTIVES, HAIR_OPTIONS } from '../pixel/character';
import { COAT_COLORS, HAIR_COLORS, SKIN, TIE_COLORS } from '../pixel/palette';
import { PixelButton, Segmented, Swatches } from '../ui/components';
import { t } from '../i18n/ko';

interface Props {
  initial: PlayerProfile;
  onSave: (p: PlayerProfile) => void;
  onCancel: () => void;
}

const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];

/** 이름·외형 편집기. 미리보기는 실시간으로 갱신됩니다. */
export function CharacterEditor({ initial, onSave, onCancel }: Props) {
  const [name, setName] = useState(initial.name);
  const [a, setA] = useState<Appearance>(initial.appearance);
  const set = <K extends keyof Appearance>(k: K, v: Appearance[K]) => setA((prev) => ({ ...prev, [k]: v }));
  const valid = sanitizeName(name).length > 0;

  const randomize = () =>
    setA({
      hair: pick(HAIR_OPTIONS).id,
      hairColor: Math.floor(Math.random() * HAIR_COLORS.length),
      skin: Math.floor(Math.random() * SKIN.length),
      coat: pick(COAT_OPTIONS).id,
      coatColor: Math.floor(Math.random() * COAT_COLORS.length),
      tieColor: Math.floor(Math.random() * TIE_COLORS.length),
      accessory: pick(ACCESSORY_OPTIONS).id,
    });

  return (
    <div className="editor">
      <div className="editor__preview">
        <div className="editor__stage">
          <PixelCharacter appearance={a} scale={8} />
        </div>
        <label className="field">
          <span>{t.editor.name}</span>
          <input
            className="px-input"
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!valid}
          />
        </label>
        <div className="presets">
          <span className="field-label">{t.editor.presets}</span>
          {DEFAULT_DETECTIVES.map((d) => (
            <button
              key={d.name}
              className="preset"
              title={d.blurb}
              onClick={() => {
                setName(d.name);
                setA({ ...d.appearance });
              }}
            >
              <PixelCharacter appearance={d.appearance} scale={2} idle={false} />
              <span>{d.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="editor__options">
        <Opt label={t.editor.hair}><Segmented label={t.editor.hair} options={HAIR_OPTIONS} value={a.hair} onChange={(v) => set('hair', v)} /></Opt>
        <Opt label={t.editor.hairColor}><Swatches label={t.editor.hairColor} colors={HAIR_COLORS} value={a.hairColor} onChange={(v) => set('hairColor', v)} /></Opt>
        <Opt label={t.editor.skin}><Swatches label={t.editor.skin} colors={SKIN} value={a.skin} onChange={(v) => set('skin', v)} /></Opt>
        <Opt label={t.editor.coat}><Segmented label={t.editor.coat} options={COAT_OPTIONS} value={a.coat} onChange={(v) => set('coat', v)} /></Opt>
        <Opt label={t.editor.coatColor}><Swatches label={t.editor.coatColor} colors={COAT_COLORS} value={a.coatColor} onChange={(v) => set('coatColor', v)} /></Opt>
        <Opt label={t.editor.tie}><Swatches label={t.editor.tie} colors={TIE_COLORS} value={a.tieColor} onChange={(v) => set('tieColor', v)} /></Opt>
        <Opt label={t.editor.accessory}><Segmented label={t.editor.accessory} options={ACCESSORY_OPTIONS} value={a.accessory} onChange={(v) => set('accessory', v)} /></Opt>

        <div className="editor__actions">
          <PixelButton variant="ghost" onClick={randomize}>🎲 {t.editor.random}</PixelButton>
          <PixelButton variant="ghost" onClick={onCancel}>{t.cancel}</PixelButton>
          <PixelButton sound="confirm" disabled={!valid} onClick={() => onSave({ name: sanitizeName(name), appearance: a })}>
            {t.editor.save}
          </PixelButton>
        </div>
      </div>
    </div>
  );
}

function Opt({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="opt">
      <span className="field-label">{label}</span>
      {children}
    </div>
  );
}
