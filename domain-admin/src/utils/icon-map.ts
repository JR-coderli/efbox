// 菜单图标映射：后端 menu.icon 存的是 Element Plus 图标名（monitor / Cpu / Setting…），
// 侧栏、顶栏"最近访问"等框架位置改为渲染 lucide 线条图标，通过这张表按名字解析。
// 查不到的名字回退 lucide Circle，保证永远不会渲染失败。
// ⚠️ lucide-vue-next 锁定 1.0.0：改版后大量图标改名（Home→House、BarChart3→ChartColumn、
//    AlertTriangle→TriangleAlert、Filter→Funnel、Unlock→LockOpen…），升级前要重新核对导出名。
import type { Component } from 'vue'
import {
  Activity, BadgePercent, Banknote, Bell, BellRing, BookOpen, Bot, Box, Bug, Building2, Calendar, Camera,
  ChartColumn, ChartLine, ChartPie, ChevronDown, Circle, CircleCheck, CircleQuestionMark, CircleX, Code, Coins,
  Compass, Contact, Copy, Cpu, Crosshair, Database, Download, Eye, EyeOff, FileText, Flag, Folder, FolderOpen,
  Funnel, Globe, House, IdCard, Image, Info, Key, Keyboard, LayoutDashboard, LayoutGrid, LayoutTemplate, Layers,
  Link, List, Lock, LockOpen, Mail, MapPin, Maximize, Medal, Megaphone, MessageSquare, Monitor, Mouse,
  MousePointer, MousePointerClick, Network, Package, Plus, Power, Printer, Puzzle, ReceiptText, RefreshCw,
  Replace, School, ScrollText, Search, Server, Settings, Settings2, Share2, Shield, ShoppingBag, ShoppingCart,
  SlidersHorizontal, Smartphone, SquarePen, Star, Tag, Ticket, Timer, Trash2, TrendingUp, TriangleAlert,
  Upload, User, UserRound, Users, Wallet, X, ZoomIn
} from 'lucide-vue-next'

// 键统一小写：库里同时存在 `monitor`（小写）和 `Cpu` 这类写法
const TABLE: Record<string, Component> = {
  monitor: Monitor,
  platform: LayoutDashboard,
  odometer: LayoutDashboard,
  home: House,
  homefilled: House,
  cpu: Cpu,
  chromefilled: Globe,
  chrome: Globe,
  globe: Globe,
  setting: Settings,
  settingfilled: Settings,
  tools: Settings,
  setup: Settings2,
  operation: SlidersHorizontal,
  tickets: Ticket,
  ticket: Ticket,
  timer: Timer,
  clock: Timer,
  alarmclock: Timer,
  wallet: Wallet,
  creditcard: Wallet,
  money: Banknote,
  coin: Coins,
  goldmedal: Medal,
  dataline: Activity,
  trendcharts: TrendingUp,
  histogram: ChartColumn,
  dataanalysis: ChartColumn,
  barchart: ChartColumn,
  piechart: ChartPie,
  document: FileText,
  files: FileText,
  notebook: FileText,
  folder: Folder,
  folderopened: FolderOpen,
  link: Link,
  connection: Network,
  share: Share2,
  promotion: Megaphone,
  upload: Upload,
  uploadfilled: Upload,
  download: Download,
  message: MessageSquare,
  chatdotround: MessageSquare,
  bell: Bell,
  bellfilled: Bell,
  notification: BellRing,
  calendar: Calendar,
  goods: Package,
  box: Box,
  shoppingbag: ShoppingBag,
  shoppingcart: ShoppingCart,
  postcard: IdCard,
  email: Mail,
  picture: Image,
  camera: Camera,
  user: User,
  userfilled: UserRound,
  avatar: UserRound,
  users: Users,
  lock: Lock,
  unlock: LockOpen,
  key: Key,
  view: Eye,
  hide: EyeOff,
  search: Search,
  zoomin: ZoomIn,
  star: Star,
  starfilled: Star,
  flag: Flag,
  location: MapPin,
  maplocation: MapPin,
  guide: Compass,
  help: CircleQuestionMark,
  warning: TriangleAlert,
  warningfilled: TriangleAlert,
  infofilled: Info,
  circlecheck: CircleCheck,
  successfilled: CircleCheck,
  circleclose: CircleX,
  edit: SquarePen,
  delete: Trash2,
  deletefilled: Trash2,
  refresh: RefreshCw,
  refreshleft: RefreshCw,
  refreshright: RefreshCw,
  list: List,
  menu: List,
  grid: LayoutGrid,
  fullscreen: Maximize,
  copydocument: Copy,
  printer: Printer,
  reading: BookOpen,
  collection: Layers,
  discount: BadgePercent,
  pricetag: Tag,
  sell: Tag,
  officebuilding: Building2,
  school: School,
  cellphone: Smartphone,
  iphone: Smartphone,
  mouse: Mouse,
  keyboard: Keyboard,
  coordinate: Crosshair,
  pointer: MousePointer,
  switchbutton: Power,
  close: X,
  plus: Plus,
  filter: Funnel,
  more: ChevronDown,
  arrowdown: ChevronDown
}

export function resolveMenuIcon(name?: string | null): Component {
  if (!name) return Circle
  return TABLE[String(name).trim().toLowerCase()] ?? Circle
}

// ===== 二级菜单图标 =====
// 后端 menu 表里二级菜单基本都没配 icon(为 null), 这里按 url 固定映射一张表;
// 以后在菜单管理里给某个二级菜单配了图标, 以数据库为准(见 resolveSubMenuIcon)。
const SUB_URL_TABLE: Record<string, Component> = {
  // 付款管理
  '/main/payment/tracks': ReceiptText, // 付款追踪
  '/main/payment/customers': Users, // 客户列表
  // 发票管理
  '/main/invoice/attachment': Banknote, // 收款管理
  '/main/invoice/customers': Contact, // 客户管理
  '/main/invoice/invoiceentity': Building2, // 开票主体
  // 网页管理
  '/main/webpage/landers': LayoutTemplate, // 落地页列表
  '/main/webpage/landingpage': Bug, // 爬虫工具
  '/main/webpage/lp-products': Package, // LP产品管理
  '/main/ef-tracker/lp-event-dict': BookOpen, // LP行为字典
  '/main/webpage/playground': Code, // 页面修改
  '/main/webpage/lp-projects': Layers, // 项目管理
  '/main/webpage/report': ChartColumn, // Clickflare 报表
  '/main/webpage/ui-lib': Puzzle, // UI组件库
  '/main/webpage/email-collect': Mail, // 邮箱收集
  // 系统总览
  '/main/analysis/overview': Activity, // 核心技术
  '/main/analysis/dashboard': ChartPie, // 数据统计
  // 系统管理
  '/main/system/users': User, // 用户管理
  '/main/system/role': Shield, // 角色管理
  // 系统设置
  '/main/settings/email': Mail, // 邮箱配置
  '/main/settings/log': ScrollText, // 操作日志
  // 定时任务
  '/main/timer/domains': Globe, // 域名检测
  '/main/timer/clickflare': Replace, // 域名替换
  '/main/timer/pushnami': Megaphone, // pushnami
  '/main/timer/feishu': Bot, // 飞书机器人
  // ef-归因系统
  '/main/ef-tracker/status': Server, // 服务器状态
  '/main/ef-tracker/overview': LayoutDashboard, // 归因总览
  '/main/ef-tracker/datapanel': ChartLine, // 数据面板
  '/main/ef-tracker/clicks': MousePointerClick, // 日志
  '/main/ef-tracker/lp-visit-logs': Eye, // LP访问
  '/main/ef-tracker/lp-clicks': MousePointer // LP点击
}

function normalizeUrl(url?: string | null) {
  return String(url || '').trim().replace(/\/+$/, '').toLowerCase()
}

// 二级菜单(或任意菜单项)的图标: 数据库配了 icon 就用 icon; 没配按 url 查表; 都没有回退 Circle
export function resolveSubMenuIcon(item?: { icon?: string | null; url?: string | null } | null): Component {
  if (!item) return Circle
  if (item.icon) return resolveMenuIcon(item.icon)
  return SUB_URL_TABLE[normalizeUrl(item.url)] ?? Circle
}
