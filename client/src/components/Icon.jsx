import {
  Home, Car, Building, Laptop, Zap, Droplets, Snowflake, Sparkles, WashingMachine, Bug, Truck, Wrench,
  BatteryCharging, Fan, SprayCan, HardHat, PaintRoller, Layers, Shield, Drill, Building2, Monitor, Wifi,
  Cctv, Code, Globe, Hammer, Smartphone, ArrowUpDown, Sofa, Container, LayoutGrid, Trees, Camera, PartyPopper,
  PawPrint, Scissors, Paintbrush, Plug, Key, Lightbulb, Sun, Recycle, BrickWall, Factory, Cog, Package, Boxes, Cable, Fuel,
  SatelliteDish, WavesLadder, Disc, ShieldCheck, ClipboardCheck, LifeBuoy, AppWindow, Tent, Anvil, Lamp, Ruler, PenTool,
  Shirt, Coffee, Speaker, GraduationCap, Calculator, Scale, Landmark, Languages, Megaphone, Printer, Briefcase,
  Toilet, Droplet, Flame, Warehouse, Armchair, Route, CarFront, ScanLine, Brush, Gem, Tractor, Pickaxe, MapPinned, CreditCard,
  Fingerprint, Phone, Gamepad2, FireExtinguisher, PlugZap, CookingPot, Filter, ShieldPlus, Hotel, Sparkle, FileSignature, Users,
  Ship, HeartPulse, Stethoscope, Activity, ScissorsLineDashed, Flower2, Dumbbell, Caravan, PackageCheck,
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
  'satellite-dish': SatelliteDish, pool: WavesLadder, disc: Disc, 'shield-check': ShieldCheck, 'clipboard-check': ClipboardCheck,
  'life-buoy': LifeBuoy, 'app-window': AppWindow, tent: Tent, anvil: Anvil, lamp: Lamp, ruler: Ruler, 'pen-tool': PenTool,
  shirt: Shirt, coffee: Coffee, speaker: Speaker, 'graduation-cap': GraduationCap, calculator: Calculator, scale: Scale,
  landmark: Landmark, languages: Languages, megaphone: Megaphone, printer: Printer, briefcase: Briefcase,
  // خدمات الإصدار 3
  toilet: Toilet, droplet: Droplet, flame: Flame, warehouse: Warehouse, armchair: Armchair, route: Route, 'car-front': CarFront,
  'scan-line': ScanLine, brush: Brush, gem: Gem, tractor: Tractor, pickaxe: Pickaxe, 'map-pinned': MapPinned, 'credit-card': CreditCard,
  fingerprint: Fingerprint, phone: Phone, 'gamepad-2': Gamepad2, 'fire-extinguisher': FireExtinguisher, 'plug-zap': PlugZap,
  'cooking-pot': CookingPot, filter: Filter, 'shield-plus': ShieldPlus, hotel: Hotel, sparkle: Sparkle, 'file-signature': FileSignature,
  users: Users, ship: Ship, 'heart-pulse': HeartPulse, stethoscope: Stethoscope, activity: Activity, 'scissors-dashed': ScissorsLineDashed,
  flower: Flower2, dumbbell: Dumbbell, caravan: Caravan, 'package-check': PackageCheck,
  // فزعة ماركت
  recycle: Recycle, 'brick-wall': BrickWall, factory: Factory, cog: Cog, package: Package, boxes: Boxes, cable: Cable, fuel: Fuel,
};

export const ICON_NAMES = Object.keys(ICONS);

export default function Icon({ name, className = 'size-5', ...rest }) {
  const C = ICONS[name] || Wrench;
  return <C className={className} aria-hidden="true" {...rest} />;
}
