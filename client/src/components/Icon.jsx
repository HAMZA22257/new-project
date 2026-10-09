import {
  Home, Car, Building, Laptop, Zap, Droplets, Snowflake, Sparkles, WashingMachine, Bug, Truck, Wrench,
  BatteryCharging, Fan, SprayCan, HardHat, PaintRoller, Layers, Shield, Drill, Building2, Monitor, Wifi,
  Cctv, Code, Globe, Hammer, Smartphone, ArrowUpDown, Sofa, Container, LayoutGrid, Trees, Camera, PartyPopper,
  PawPrint, Scissors, Paintbrush, Plug, Key, Lightbulb, Sun, Recycle, BrickWall, Factory, Cog, Package, Boxes, Cable, Fuel,
} from 'lucide-react';

// أيقونات التصنيفات والخدمات (الاسم مخزن في قاعدة البيانات ويُدار من لوحة الإدارة)
const ICONS = {
  home: Home, car: Car, building: Building, laptop: Laptop, zap: Zap, droplets: Droplets, snowflake: Snowflake,
  sparkles: Sparkles, 'washing-machine': WashingMachine, bug: Bug, truck: Truck, wrench: Wrench,
  'battery-charging': BatteryCharging, fan: Fan, 'spray-can': SprayCan, 'hard-hat': HardHat,
  'paint-roller': PaintRoller, layers: Layers, shield: Shield, drill: Drill, 'building-2': Building2,
  monitor: Monitor, wifi: Wifi, cctv: Cctv, code: Code, globe: Globe, hammer: Hammer, smartphone: Smartphone,
  'arrow-up-down': ArrowUpDown, sofa: Sofa, container: Container, grid: LayoutGrid, trees: Trees, camera: Camera,
  'party-popper': PartyPopper, 'paw-print': PawPrint, scissors: Scissors, paintbrush: Paintbrush, plug: Plug,
  key: Key, lightbulb: Lightbulb, sun: Sun,
  // صلّح Market
  recycle: Recycle, 'brick-wall': BrickWall, factory: Factory, cog: Cog, package: Package, boxes: Boxes, cable: Cable, fuel: Fuel,
};

export const ICON_NAMES = Object.keys(ICONS);

export default function Icon({ name, className = 'size-5', ...rest }) {
  const C = ICONS[name] || Wrench;
  return <C className={className} aria-hidden="true" {...rest} />;
}
