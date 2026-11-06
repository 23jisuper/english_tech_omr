import type { ReactNode } from 'react'
import { BarChart3, BookOpenCheck, FileImage, LayoutDashboard, LogOut, ScanSearch, Settings, UploadCloud } from 'lucide-react'
import type { Health, View } from '@/types'
import Brand from './Brand'

const navigation: { id: View; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: '工作台', icon: LayoutDashboard },
  { id: 'exams', label: '试卷管理', icon: BookOpenCheck },
  { id: 'sheets', label: '答题卡管理', icon: FileImage },
  { id: 'upload', label: '答题卡批改', icon: UploadCloud },
  { id: 'omr', label: 'OMR 试验台', icon: ScanSearch },
  { id: 'results', label: '成绩中心', icon: BarChart3 },
]

function NavItem({ active, icon: Icon, label, onClick }: { active: boolean; icon: typeof LayoutDashboard; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition ${active ? 'bg-slate-900/[0.07] text-slate-950' : 'text-slate-500 hover:bg-slate-900/[0.04] hover:text-slate-900'}`}>
      <Icon size={18} strokeWidth={active ? 2.1 : 1.7} />{label}
    </button>
  )
}

export default function Shell({ children, view, onNavigate, health, backendError, onLogout, account }: { children: ReactNode; view: View; onNavigate: (view: View) => void; health: Health | null; backendError: boolean; onLogout: () => void; account: string }) {
  // 菜单权限：OMR 试验台可由 config.yaml app.features.omr_lab=false 关闭；答题卡管理由 app.features.sheets_manage 控制
  const omrEnabled = health?.features?.omrLab !== false
  const sheetsEnabled = health?.features?.sheetsManage !== false
  const navItems = navigation.filter(item => (item.id !== 'omr' || omrEnabled) && (item.id !== 'sheets' || sheetsEnabled))
  const currentLabel = [...navigation, { id: 'settings' as View, label: '模型与设置', icon: Settings }].find(item => item.id === view)?.label || ''
  return (
    <div className="min-h-screen bg-[#faf6f0] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[224px] flex-col border-r border-slate-200/60 bg-white lg:flex">
        <div className="flex h-[72px] items-center px-6"><Brand /></div>
        <nav className="mt-2 flex-1 space-y-1 px-3">
          {navItems.map(item => <NavItem key={item.id} active={view === item.id} icon={item.icon} label={item.label} onClick={() => onNavigate(item.id)} />)}
          <div className="pt-4"><NavItem active={view === 'settings'} icon={Settings} label="模型与设置" onClick={() => onNavigate('settings')} /></div>
        </nav>
        <div className="mt-auto">
          <div className="flex items-center gap-3 border-t border-slate-100 px-5 py-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-xs font-medium text-white">{(account || '师')[0]}</div>
            <div className="min-w-0 flex-1"><p className="text-xs font-semibold">{account || '教师'}</p><p className="mt-0.5 text-[10px] text-slate-400">英语智评 v{health?.version ?? '—'}</p></div>
            <button onClick={onLogout} title="退出登录" aria-label="退出登录" className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"><LogOut size={16} /></button>
          </div>
        </div>
      </aside>
      <div className="lg:pl-[224px]">
        <header className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-slate-200/60 bg-[#faf6f0]/80 px-5 backdrop-blur-xl md:px-8">
          <div className="lg:hidden"><Brand compact /></div>
          <p className="hidden text-sm font-semibold lg:block">{currentLabel}</p>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[11px] font-medium text-slate-500 shadow-sm ring-1 ring-slate-200/60">
              <span className={`h-1.5 w-1.5 rounded-full ${health?.aiConfigured ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {health?.aiConfigured ? '模型已连接' : '模型待配置'}
            </span>
            <button onClick={onLogout} title="退出登录" aria-label="退出登录" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 lg:hidden"><LogOut size={17} /></button>
          </div>
        </header>
        {backendError && <div className="bg-rose-50 px-6 py-2.5 text-center text-xs text-rose-700">后端服务未连接。请在项目根目录运行 npm run dev，然后刷新页面。</div>}
        <main className="mx-auto max-w-[1280px] p-5 md:p-8">{children}</main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-slate-200 bg-white/95 px-2 py-2 backdrop-blur lg:hidden">
        {navItems.map(item => <button key={item.id} onClick={() => onNavigate(item.id)} className={`flex flex-col items-center gap-1 rounded-lg px-2 py-1 text-[9px] ${view === item.id ? 'text-slate-950' : 'text-slate-400'}`}><item.icon size={18} />{item.label}</button>)}
      </nav>
    </div>
  )
}
