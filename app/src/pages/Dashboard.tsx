import { useState } from 'react'
import { ArrowRight, ArrowUpRight, BarChart3, BookOpenCheck, CloudUpload, Lightbulb, ScanSearch, Sparkles } from 'lucide-react'
import type { Health, View } from '@/types'
import Mascot from '@/components/ui/Mascot'

/** 每日一条批改小贴士：按日期轮换，也可手动换一条。 */
const TIPS = [
  '上传前把每位学生的答题卡按姓名命名文件夹，系统会自动归档到对应学生名下。',
  '选择题由本地 OMR 秒级识别，不消耗模型额度；填空与作文整班合并为一次 AI 调用。',
  '复核时点击答题卡上的琥珀色框即可定位题目，确认后自动跳到下一道待复核题。',
  '低置信度答案会进入复核队列，由你把关后再发布，成绩更可靠。',
  '作文会按评分细则给出建议分和中文评语，可在「模型与设置」里调整提示词风格。',
  '上传完成后可直接在成绩中心逐题复核，支持修改学生答案与得分后再发布。',
]

const STEPS: { title: string; description: string; view: View; tint: string }[] = [
  { title: '建试卷与答案', description: '录入题目清单、客观题答案与作文评分细则', view: 'exams', tint: 'bg-[#f0eafb] text-[#7d5fa8]' },
  { title: '批量上传批改', description: '整班文件夹一次拖入，AI 自动识别评分', view: 'upload', tint: 'bg-[#fce9ee] text-[#b2556e]' },
  { title: '复核并发布', description: '逐题确认低置信度答案，一键发布成绩', view: 'results', tint: 'bg-[#e4f5ee] text-[#2f9c74]' },
]

const ENTRIES: { view: View; title: string; description: string; icon: typeof CloudUpload; tint: string }[] = [
  { view: 'exams', title: '试卷管理', description: '维护题目清单、答案与作文评分细则', icon: BookOpenCheck, tint: 'bg-[#f0eafb] text-[#7d5fa8]' },
  { view: 'results', title: '成绩中心', description: '查看学生成绩，逐题复核并发布', icon: BarChart3, tint: 'bg-[#e4f5ee] text-[#2f9c74]' },
  { view: 'omr', title: 'OMR 试验台', description: '上传样张，调试选择题光标识别效果', icon: ScanSearch, tint: 'bg-[#fdf3d9] text-[#b98a2f]' },
]

export default function Dashboard({ account, health, onNavigate }: { account: string; health: Health | null; onNavigate: (view: View) => void }) {
  const hour = new Date().getHours()
  const greeting = hour < 6 ? '夜深了' : hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好'
  const today = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date())
  const [tipIndex, setTipIndex] = useState(() => {
    const start = new Date()
    const dayOfYear = Math.floor((start.getTime() - new Date(start.getFullYear(), 0, 0).getTime()) / 86400000)
    return dayOfYear % TIPS.length
  })
  // 菜单权限：OMR 试验台被关闭时从快捷入口中隐藏
  const entries = ENTRIES.filter(entry => entry.view !== 'omr' || health?.features?.omrLab !== false)

  return <div className="space-y-5 pb-16 lg:pb-0">
    {/* Hero：马卡龙淡彩主视觉 */}
    <section className="animate-rise relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#fbe4ec] via-[#f3ecfa] to-[#e3f4ec] p-7 text-slate-900 md:p-9">
      <div className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full bg-white/70 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 right-36 h-72 w-72 rounded-full bg-[#c2657f]/15 blur-3xl" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.05]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #b2556e 1px, transparent 0)', backgroundSize: '24px 24px' }} />
      <div className="relative">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#b2556e]/20 bg-white/70 px-3 py-1.5 text-[11px] font-medium text-[#b2556e] backdrop-blur"><Sparkles size={13} />AI 智能批改工作台</span>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">{greeting}，{account}</h1>
        <p className="mt-2 text-sm text-slate-500">{today} · 选择题本地 OMR，填空与作文 AI 一次完成</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button onClick={() => onNavigate('upload')} className="flex items-center gap-2 rounded-full bg-[#b2556e] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#c2657f]">
            上传答题卡<ArrowUpRight size={16} />
          </button>
          <button onClick={() => onNavigate('results')} className="flex items-center gap-2 rounded-full border border-slate-900/15 bg-white/60 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-white">
            查看成绩中心
          </button>
          <span className="flex items-center gap-1.5 text-[11px] text-slate-500 sm:hidden">
            <span className={`h-1.5 w-1.5 animate-pulse rounded-full ${health?.aiConfigured ? 'bg-[#3fae87]' : 'bg-[#e8975f]'}`} />
            {health?.aiConfigured ? 'AI 引擎在线' : 'AI 引擎待配置'}
          </span>
        </div>
      </div>
    </section>

    {/* 主入口 + 小阅小课堂 */}
    <section className="grid gap-4 xl:grid-cols-3">
      <button onClick={() => onNavigate('upload')} className="group animate-rise relative flex items-center gap-6 overflow-hidden rounded-3xl bg-gradient-to-br from-[#fce9ee] via-[#f4ecfa] to-[#e6f4ed] p-7 text-left ring-1 ring-[#b2556e]/15 transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-[#b2556e]/15 xl:col-span-2" style={{ animationDelay: '70ms' }}>
        <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/60 blur-2xl" />
        <Mascot pose="work" className="relative hidden h-32 shrink-0 sm:block" />
        <span className="relative min-w-0">
          <span className="text-[11px] font-semibold tracking-wider text-[#b2556e]">开始批改</span>
          <span className="mt-1 block text-xl font-semibold text-slate-900">上传答题卡</span>
          <span className="mt-2 block text-xs leading-5 text-slate-500">选择题本地 OMR，填空与作文 AI 一次评分<br />支持整班文件夹批量上传，小阅帮你盯进度</span>
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#b2556e] px-4 py-2 text-xs font-semibold text-white transition group-hover:bg-[#c2657f]">立即上传<ArrowUpRight size={14} /></span>
        </span>
      </button>
      <div className="animate-rise flex flex-col rounded-3xl bg-white p-6 ring-1 ring-slate-900/[0.04]" style={{ animationDelay: '140ms' }}>
        <div className="flex items-center justify-between">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fdf3d9] text-[#b98a2f]"><Lightbulb size={20} /></span>
          <button onClick={() => setTipIndex(i => (i + 1) % TIPS.length)} className="flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-medium text-[#b2556e] transition hover:bg-[#fce9ee]"><ArrowRight size={12} />换一条</button>
        </div>
        <p className="mt-4 text-sm font-semibold text-slate-900">小阅小课堂</p>
        <p className="mt-2 flex-1 text-xs leading-6 text-slate-500">{TIPS[tipIndex]}</p>
      </div>
    </section>

    {/* 功能入口瓷片 */}
    <section className="grid gap-4 sm:grid-cols-3">
      {entries.map((entry, index) => (
        <button key={entry.view} onClick={() => onNavigate(entry.view)} className="group animate-rise flex flex-col rounded-3xl bg-white p-5 text-left ring-1 ring-slate-900/[0.04] transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-900/[0.06]" style={{ animationDelay: `${210 + index * 60}ms` }}>
          <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${entry.tint}`}><entry.icon size={20} /></span>
          <span className="mt-4 text-sm font-semibold text-slate-900">{entry.title}</span>
          <span className="mt-1.5 flex-1 text-[11px] leading-5 text-slate-400">{entry.description}</span>
          <span className="mt-3 flex items-center gap-1 text-[11px] font-medium text-[#b2556e] opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100">进入<ArrowRight size={12} /></span>
        </button>
      ))}
    </section>

    {/* 三步流程指引 */}
    <section className="animate-rise rounded-3xl bg-white p-6 ring-1 ring-slate-900/[0.04]" style={{ animationDelay: '400ms' }}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">三步完成全班批改</h2>
        <span className="text-[11px] text-slate-400">点击任意步骤直达</span>
      </div>
      <div className="relative mt-4 grid gap-3 md:grid-cols-3">
        <div className="pointer-events-none absolute left-[16%] right-[16%] top-7 hidden border-t-2 border-dashed border-slate-100 md:block" />
        {STEPS.map((step, index) => (
          <button key={step.view} onClick={() => onNavigate(step.view)} className="group relative flex items-center gap-3.5 rounded-2xl border border-transparent bg-white p-4 text-left transition hover:border-[#b2556e]/20 hover:bg-[#fce9ee]/40 hover:shadow-sm">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ring-4 ring-white ${step.tint}`}>{index + 1}</span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-slate-900">{step.title}</span>
              <span className="mt-0.5 block truncate text-[10px] text-slate-400">{step.description}</span>
            </span>
            <ArrowRight size={14} className="ml-auto shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#b2556e]" />
          </button>
        ))}
      </div>
    </section>
  </div>
}
