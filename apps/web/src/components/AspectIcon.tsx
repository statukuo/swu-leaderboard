import aggression from '../assets/aspects/aggression.webp';
import all from '../assets/aspects/all.svg';
import command from '../assets/aspects/command.webp';
import cunning from '../assets/aspects/cunning.webp';
import heroism from '../assets/aspects/heroism.webp';
import vigilance from '../assets/aspects/vigilance.webp';
import villainy from '../assets/aspects/villainy.webp';
import './AspectIcon.less';

/** The game's aspect icons, from the official site's CDN (© Lucasfilm Ltd. / Fantasy Flight Games). */
const ICONS: Record<string, string> = {
  Vigilance: vigilance,
  Command: command,
  Aggression: aggression,
  Cunning: cunning,
  Heroism: heroism,
  Villainy: villainy,
};

/** Aspect icon. Decorative: always shown next to the aspect name. Renders nothing for an unknown aspect. */
export function AspectIcon({ aspect }: { aspect: string }) {
  const src = ICONS[aspect];
  if (!src) return null;
  return <img className="aspect-icon" src={src} alt="" width={20} height={20} />;
}

/** Icon for "All aspects": the four main aspect colours in quarters, drawn for this site in the official style. */
export function AllAspectsIcon() {
  return <img className="aspect-icon" src={all} alt="" width={20} height={20} />;
}
