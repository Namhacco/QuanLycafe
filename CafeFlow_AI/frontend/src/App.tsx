import {createContext, useContext, useEffect, useState, type ReactNode} from 'react';
import {NavLink, Navigate, Route, Routes, useLocation, useNavigate} from 'react-router-dom';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import {motion} from 'motion/react';
import {BarChart3, Bell, CalendarDays, ChefHat, PiggyBank, ClipboardList, Clock, Coffee, FileText, History, LayoutDashboard, LogOut, Menu as MenuIcon, MoreHorizontal, Package, ScanFace, Settings as SettingsIcon, ShoppingCart, Sparkles, Users, Wallet, X, type LucideIcon} from 'lucide-react';
import {api, setToken, ROLE_LABEL, type Alert, type Role, type Session, type Settings, type User} from './api';
import {Status, cls, useAsk} from './ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import POS from './pages/POS';
import Orders from './pages/Orders';
import MenuPage from './pages/Menu';
import Inventory from './pages/Inventory';
import Recipes from './pages/Recipes';
import Movements from './pages/Movements';
import Reports from './pages/Reports';
import Assistant from './pages/Assistant';
import Team from './pages/Team';
import SettingsPage from './pages/Settings';
import Attendance from './pages/Attendance';
import Payroll from './pages/Payroll';
import Daily from './pages/Daily';
import Kiosk from './pages/Kiosk';
import Schedule from './pages/Schedule';
import Owner from './pages/Owner';

// Menu entries and which roles may open them (no `roles` = everyone).
// admin = Chủ quán, manager = Leader, cashier = Thu ngân, staff = Nhân viên (menu, lịch làm, chấm công, lương của mình).
type NavItem = {to: string; label: string; icon: LucideIcon; page: ReactNode; group: string; roles?: Role[]};
const LEAD: Role[] = ['admin', 'manager'];
const OWNER: Role[] = ['admin'];
const SELL: Role[] = ['admin', 'manager', 'cashier']; // everyone except regular staff
// Grouped the way a shift runs: overview → selling → menu & stock → people → reports → settings.
const NAV: NavItem[] = [
  {to: '/owner', label: 'Tiền quán', icon: PiggyBank, page: <Owner/>, group: 'Tổng quan', roles: OWNER},
  {to: '/', label: 'Hôm nay', icon: LayoutDashboard, page: <Dashboard/>, group: 'Tổng quan', roles: SELL},
  {to: '/pos', label: 'Bán hàng', icon: ShoppingCart, page: <POS/>, group: 'Bán hàng', roles: SELL},
  {to: '/orders', label: 'Hóa đơn', icon: FileText, page: <Orders/>, group: 'Bán hàng', roles: SELL},
  {to: '/daily', label: 'Báo cáo ca', icon: ClipboardList, page: <Daily/>, group: 'Bán hàng', roles: SELL},
  {to: '/menu', label: 'Thực đơn', icon: Coffee, page: <MenuPage/>, group: 'Món & Kho'},
  {to: '/recipes', label: 'Công thức', icon: ChefHat, page: <Recipes/>, group: 'Món & Kho', roles: LEAD},
  {to: '/ingredients', label: 'Kho nguyên liệu', icon: Package, page: <Inventory/>, group: 'Món & Kho', roles: SELL},
  {to: '/movements', label: 'Thẻ kho', icon: History, page: <Movements/>, group: 'Món & Kho', roles: LEAD},
  {to: '/schedule', label: 'Lịch làm', icon: CalendarDays, page: <Schedule/>, group: 'Nhân sự'},
  {to: '/attendance', label: 'Chấm công', icon: Clock, page: <Attendance/>, group: 'Nhân sự'},
  {to: '/payroll', label: 'Bảng lương', icon: Wallet, page: <Payroll/>, group: 'Nhân sự'},
  {to: '/kiosk', label: 'Máy chấm công', icon: ScanFace, page: <Kiosk/>, group: 'Nhân sự', roles: LEAD},
  {to: '/team', label: 'Tài khoản nhân viên', icon: Users, page: <Team/>, group: 'Nhân sự', roles: LEAD},
  {to: '/reports', label: 'Báo cáo doanh thu', icon: BarChart3, page: <Reports/>, group: 'Báo cáo', roles: LEAD},
  {to: '/assistant', label: 'Trợ lý AI', icon: Sparkles, page: <Assistant/>, group: 'Báo cáo', roles: SELL},
  {to: '/settings', label: 'Cài đặt', icon: SettingsIcon, page: <SettingsPage/>, group: 'Hệ thống'},
];
export const LOGO = `${import.meta.env.BASE_URL}logo.png`;
const canOpen = (n: NavItem, role: Role) => !n.roles || n.roles.includes(role);
const home = (role: Role) => role === 'staff' ? '/schedule' : role === 'admin' ? '/owner' : '/';

// ---------- App context: current user + store settings ----------
const EMPTY_SETTINGS: Settings = {store_name: 'CafeFlow', store_address: '', store_phone: '', wifi_password: '', receipt_footer: '', bank_name: '', bank_bin: '', bank_account: '', bank_holder: '',
  bank2_name: '', bank2_bin: '', bank2_account: '', bank2_holder: '', opening_cash: '0', reserve_fund: '0', late_step_minutes: '10', late_step_amount: '50000', pay_rate_day: '', pay_rate_eve: '', pay_rate_night: '', allowance_day: '', allowance_min_hours: '', full_base: '', full_days: '', full_allowance_days: '', ot_multiplier: ''};
type AppState = {user: User; settings: Settings; logout: () => void};
const AppCtx = createContext<AppState>(null!);
export const useApp = () => useContext(AppCtx);

function Layout({children}: {children: ReactNode}) {
  const {user, logout} = useApp();
  const [drawer, setDrawer] = useState(false);
  const {pathname} = useLocation();
  const items = NAV.filter(n => canOpen(n, user.role));
  const page = NAV.find(n => n.to === pathname);
  const title = (page?.label || 'Hôm nay').replace('Báo cáo ca', user.role === 'cashier' ? 'Chi tiêu trong ca' : 'Báo cáo ca');
  const tabs = items.filter(n => ['/', '/pos', '/orders', '/ingredients'].includes(n.to));

  return (
    <div className="app-layout">
      <aside className={cls('sidebar', drawer && 'sidebar-open')}>
        <div className="sidebar-brand">
          <img className="brand-logo" src={LOGO} alt=""/>
          <div className="brand-name">CafeFlow <em>AI</em><small>COFFEE MANAGEMENT</small></div>
          <button className="mobile-close" aria-label="Đóng menu" onClick={() => setDrawer(false)}><X size={19}/></button>
        </div>
        <nav className="sidebar-nav">
          {[...new Set(items.map(n => n.group))].map(g => <div key={g} className="nav-group">
            <div className="nav-group-title">{g}</div>
            {items.filter(n => n.group === g).map(n =>
              <NavLink key={n.to} to={n.to} end={n.to === '/'} onClick={() => setDrawer(false)} className={({isActive}) => cls('nav-item', isActive && 'active')}>
                <n.icon size={19}/><span>{n.to === '/daily' && user.role === 'cashier' ? 'Chi tiêu trong ca' : n.label}</span>
              </NavLink>)}
          </div>)}
        </nav>
        <div className="sidebar-bottom">
          <button className="profile" onClick={logout}>
            <div className="avatar">{user.full_name[0].toUpperCase()}</div>
            <div className="profile-copy"><strong>{user.full_name}</strong><small>{ROLE_LABEL[user.role]} · Đăng xuất</small></div>
            <LogOut size={17}/>
          </button>
        </div>
      </aside>
      {drawer && <button aria-label="Đóng menu" className="mobile-shade" onClick={() => setDrawer(false)}/>}

      <main className="content">
        <header className="topbar">
          <button className="icon-btn menu-trigger" aria-label="Mở menu" onClick={() => setDrawer(true)}><MenuIcon size={21}/></button>
          <div className="breadcrumbs">{page?.group}{page?.group && <span>›</span>}<strong>{title}</strong></div>
          <div className="topbar-right">
            {user.role !== 'staff' && <Alerts/>}
            <Status kind="ok"><span className="online-dot"/> {ROLE_LABEL[user.role]}</Status>
            <div className="mini-avatar">{user.full_name[0]}</div>
          </div>
        </header>
        <div className="page-wrap">
          <motion.div key={pathname} initial={{opacity: 0, y: 9}} animate={{opacity: 1, y: 0}} transition={{duration: .25}}>{children}</motion.div>
        </div>
      </main>

      {/* iOS tab bar, phones only (see ios.css) */}
      <nav className="tabbar glass">
        {tabs.map(t =>
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({isActive}) => cls('tab', isActive && 'active')}>
            <t.icon/>{t.label.replace(' POS', '').replace(' nguyên liệu', '')}
          </NavLink>)}
        <button className={cls('tab', drawer && 'active')} onClick={() => setDrawer(true)}><MoreHorizontal/>Thêm</button>
      </nav>
    </div>
  );
}

/** Bell: stock to order now and store issues; refreshed every minute. */
function Alerts() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const q = useQuery({queryKey: ['alerts'], queryFn: () => api<{items: Alert[]}>('alerts'), refetchInterval: 60_000});
  const items = q.data?.items || [];
  const urgent = items.filter(a => a.level !== 'neutral').length;
  return (
    <div className="alerts">
      <button className="icon-btn bell" aria-label="Thông báo" onClick={() => setOpen(!open)}><Bell size={20}/>{urgent > 0 && <span className="badge">{urgent}</span>}</button>
      {open && <>
        <button className="alerts-shade" aria-label="Đóng" onClick={() => setOpen(false)}/>
        <div className="alerts-pop">
          <strong>Thông báo</strong>
          {items.length ? items.map((a, i) =>
            <button key={i} className={cls('alert-item', a.level)} onClick={() => { setOpen(false); navigate(a.link); }}>
              <b>{a.title}</b><small>{a.text}</small>
            </button>) : <p className="muted">Không có gì cần xử lý. Kho đang đủ hàng.</p>}
        </div>
      </>}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const ask = useAsk();

  useEffect(() => {
    api<Session>('bootstrap')
      .then(s => { setToken(s.csrf); setSession(s); })
      .catch(() => setSession({user: null, csrf: ''}));
  }, []);

  const user = session?.user;
  const settings = useQuery({queryKey: ['settings'], queryFn: () => api<{settings: Settings}>('settings'), enabled: !!user});

  const onLogin = (s: Session) => { setToken(s.csrf); setSession(s); navigate(s.user ? home(s.user.role) : '/'); };
  const logout = async () => {
    if (!await ask({title: 'Đăng xuất?', ok: 'Đăng xuất', danger: true})) return;
    await api('logout', {}).catch(() => {});
    setToken(''); setSession({user: null, csrf: ''}); qc.clear(); navigate('/');
  };

  if (!session) return <div className="splash"><img className="brand-logo" src={LOGO} alt=""/><span>CafeFlow AI</span></div>;
  if (!user) return <Login onSuccess={onLogin}/>;

  return (
    <AppCtx.Provider value={{user, settings: settings.data?.settings || EMPTY_SETTINGS, logout: () => void logout()}}>
      <Layout>
        <Routes>
          {NAV.map(n => <Route key={n.to} path={n.to} element={canOpen(n, user.role) ? n.page : <Navigate to={home(user.role)}/>}/>)}
          <Route path="*" element={<Navigate to={home(user.role)}/>}/>
        </Routes>
      </Layout>
    </AppCtx.Provider>
  );
}
