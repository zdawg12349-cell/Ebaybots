import {
  BookOpen,
  Car,
  Coins,
  Dumbbell,
  Factory,
  Gamepad2,
  Guitar,
  Landmark,
  Laptop,
  Layers,
  Palette,
  PawPrint,
  Puzzle,
  Shirt,
  Smartphone,
  Sofa,
  Sparkles,
  Watch,
  Wrench,
  Tag,
  type LucideIcon,
} from 'lucide-react';

const MAP: Record<string, LucideIcon> = {
  BookOpen,
  Car,
  Coins,
  Dumbbell,
  Factory,
  Gamepad2,
  Guitar,
  Landmark,
  Laptop,
  Layers,
  Palette,
  PawPrint,
  Puzzle,
  Shirt,
  Smartphone,
  Sofa,
  Sparkles,
  Watch,
  Wrench,
};

export function CategoryIcon({ name, size = 18, className }: { name: string; size?: number; className?: string }) {
  const I = MAP[name] ?? Tag;
  return <I size={size} className={className} aria-hidden />;
}
