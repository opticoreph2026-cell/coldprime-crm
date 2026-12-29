declare module "lucide-react" {
  import type { SVGProps, ForwardRefExoticComponent, RefAttributes } from "react";

  interface LucideProps extends SVGProps<SVGSVGElement> {
    size?: number | string;
    strokeWidth?: number | string;
  }

  type IconComponent = ForwardRefExoticComponent<
    LucideProps & RefAttributes<SVGSVGElement>
  >;

  const icons: Record<string, IconComponent>;

  export type LucideIcon = IconComponent;
  export const Activity: IconComponent;
  export const AlertCircle: IconComponent;
  export const AlertTriangle: IconComponent;
  export const ArrowDown: IconComponent;
  export const ArrowLeft: IconComponent;
  export const ArrowRight: IconComponent;
  export const ArrowUp: IconComponent;
  export const Award: IconComponent;
  export const BadgeCheck: IconComponent;
  export const Ban: IconComponent;
  export const Bell: IconComponent;
  export const Briefcase: IconComponent;
  export const Building2: IconComponent;
  export const CalendarClock: IconComponent;
  export const CalendarPlus: IconComponent;
  export const Check: IconComponent;
  export const CheckCheck: IconComponent;
  export const CheckCircle2: IconComponent;
  export const ChevronDown: IconComponent;
  export const ChevronLeft: IconComponent;
  export const ChevronRight: IconComponent;
  export const Circle: IconComponent;
  export const ClipboardList: IconComponent;
  export const Clock: IconComponent;
  export const Copy: IconComponent;
  export const CornerDownLeft: IconComponent;
  export const Download: IconComponent;
  export const ExternalLink: IconComponent;
  export const Eye: IconComponent;
  export const EyeOff: IconComponent;
  export const FileCheck2: IconComponent;
  export const FileSpreadsheet: IconComponent;
  export const FileText: IconComponent;
  export const Flame: IconComponent;
  export const FolderKanban: IconComponent;
  export const FolderPlus: IconComponent;
  export const GitCompare: IconComponent;
  export const History: IconComponent;
  export const Home: IconComponent;
  export const Inbox: IconComponent;
  export const Layers: IconComponent;
  export const LayoutGrid: IconComponent;
  export const Loader2: IconComponent;
  export const Lock: IconComponent;
  export const LogOut: IconComponent;
  export const Mail: IconComponent;
  export const MapPin: IconComponent;
  export const Menu: IconComponent;
  export const MessageSquare: IconComponent;
  export const Package: IconComponent;
  export const PanelLeftClose: IconComponent;
  export const PanelLeftOpen: IconComponent;
  export const Pencil: IconComponent;
  export const PencilRuler: IconComponent;
  export const Phone: IconComponent;
  export const PhoneCall: IconComponent;
  export const Pin: IconComponent;
  export const Plus: IconComponent;
  export const RefreshCw: IconComponent;
  export const RotateCcw: IconComponent;
  export const Save: IconComponent;
  export const Search: IconComponent;
  export const Send: IconComponent;
  export const Settings: IconComponent;
  export const ShoppingBag: IconComponent;
  export const ShoppingCart: IconComponent;
  export const Swords: IconComponent;
  export const Target: IconComponent;
  export const Trophy: IconComponent;
  export const Trash2: IconComponent;
  export const TrendingUp: IconComponent;
  export const Upload: IconComponent;
  export const User: IconComponent;
  export const UserCircle2: IconComponent;
  export const UserPlus: IconComponent;
  export const Users: IconComponent;
  export const Volume2: IconComponent;
  export const VolumeX: IconComponent;
  export const Wrench: IconComponent;
  export const X: IconComponent;

  export default icons;
}
