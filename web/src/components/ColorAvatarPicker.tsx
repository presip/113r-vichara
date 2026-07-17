import { avatarDataUri } from "../lib/avatar";
import { avatarSeedCandidates, COLOR_PALETTE } from "../lib/colors";

/**
 * Shared "pick your look" widget — used on both Register.tsx (account
 * profile) and Join.tsx (guest join, no account). Avatars are generated
 * offline from a seed string (see lib/avatar.ts); the gallery just offers
 * a handful of seed variants derived from the player's own name/username
 * so the choices feel personal without needing free-text seed entry.
 */
interface Props {
  nameForSeeds: string;
  color: string;
  avatarSeed: string;
  onColorChange: (color: string) => void;
  onAvatarSeedChange: (seed: string) => void;
}

export default function ColorAvatarPicker({
  nameForSeeds,
  color,
  avatarSeed,
  onColorChange,
  onAvatarSeedChange,
}: Props) {
  const seedOptions = avatarSeedCandidates(nameForSeeds || "vichara");

  return (
    <div className="picker">
      <div className="picker-section">
        <p className="picker-label">Color</p>
        <div className="color-swatches">
          {COLOR_PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              className={`color-swatch${color === c ? " selected" : ""}`}
              style={{ backgroundColor: c }}
              aria-label={c}
              onClick={() => onColorChange(c)}
            />
          ))}
        </div>
      </div>

      <div className="picker-section">
        <p className="picker-label">Avatar</p>
        <div className="avatar-gallery">
          {seedOptions.map((seed) => (
            <button
              key={seed}
              type="button"
              className={`avatar-option${avatarSeed === seed ? " selected" : ""}`}
              onClick={() => onAvatarSeedChange(seed)}
            >
              <img src={avatarDataUri(seed)} alt="Avatar option" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
