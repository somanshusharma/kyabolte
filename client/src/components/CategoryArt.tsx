import { Briefcase, Clapperboard, Cpu, Flame, Gamepad2, HeartHandshake, Sparkles, Trophy, UtensilsCrossed, type LucideIcon } from 'lucide-react';

/** Original, brand-drawn decoration per category. No photos, posters or likenesses. */
const art: Record<string, { icon: LucideIcon; color: string }> = {
  sports: { icon: Trophy, color: '#0F766E' },
  entertainment: { icon: Clapperboard, color: '#FF5A1F' },
  relationships: { icon: HeartHandshake, color: '#0F766E' },
  gaming: { icon: Gamepad2, color: '#C2410C' },
  tech: { icon: Cpu, color: '#0F766E' },
  career: { icon: Briefcase, color: '#C2410C' },
  food: { icon: UtensilsCrossed, color: '#FF5A1F' },
  trending: { icon: Flame, color: '#FF5A1F' },
};
const fallback = { icon: Sparkles, color: '#C2410C' };

export const categoryIcon = (slug: string) => art[slug] ?? fallback;

export function CategoryArt({ category }: { category: string }) {
  const { icon: Icon, color } = categoryIcon(category);
  return (
    <div aria-hidden className="pointer-events-none absolute -right-4 -top-14 select-none sm:-top-20">
      <div className="absolute right-4 top-4 h-36 w-36 rounded-full opacity-[0.18] blur-2xl" style={{ background: color }} />
      <Icon size={120} strokeWidth={1.1} style={{ color }} className="relative opacity-[0.22]" />
    </div>
  );
}
