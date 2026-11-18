import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import Shell from '@/components/Shell'
import { api, clearSession, currentSession } from '@/lib/api'
import LoginPage from '@/features/auth/LoginPage'
import Dashboard from '@/pages/Dashboard'
import Exams from '@/pages/Exams'
import Sheets from '@/pages/Sheets'
import OmrLab from '@/pages/OmrLab'
import Results from '@/pages/Results'
import Settings from '@/pages/Settings'
import Upload from '@/pages/Upload'
import type { ExamSummary, Health, Stats, Submission, SubmissionSummary, View } from '@/types'

export default function App() {
  const [authenticated, setAuthenticated] = useState(() => !!currentSession().token)
  const [account, setAccount] = useState(() => currentSession().username)
  const [theme, setTheme] = useState<'warm' | 'minimal'>('warm')
  const [view, setView] = useState<View>('dashboard')
  const [health, setHealth] = useState<Health | null>(null)
  const [, setStats] = useState<Stats | null>(null)
  const [exams, setExams] = useState<ExamSummary[]>([])
  const [submissions, setSubmissions] = useState<SubmissionSummary[]>([])
  const [selectedSubmission, setSelectedSubmission] = useState('')
  const [loading, setLoading] = useState(authenticated)
  const [backendError, setBackendError] = useState(false)

  // 界面风格来自 config.yaml app.ui.theme（经 /api/health 下发）
  useEffect(() => {
    if (authenticated) return
    api.health().then(data => setTheme(data.theme === 'minimal' ? 'minimal' : 'warm')).catch(() => {})
  }, [authenticated])

  useEffect(() => {
    if (health?.theme) setTheme(health.theme === 'minimal' ? 'minimal' : 'warm')
  }, [health?.theme])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const refresh = useCallback(async () => {
    try {
      const [healthData, statsData, examData, submissionData] = await Promise.all([api.health(), api.stats(), api.exams(), api.submissions()])
      setHealth(healthData)
      setStats(statsData)
      setExams(examData)
      setSubmissions(submissionData)
      setBackendError(false)
    } catch { setBackendError(true) } finally { setLoading(false) }
  }, [])

  useEffect(() => { if (authenticated) void refresh() }, [authenticated, refresh])

  const login = (username: string, _remember: boolean) => {
    setAccount(username)
    setAuthenticated(true)
    setLoading(true)
  }
  const logout = () => {
    api.logout().catch(() => {})
    clearSession()
    setAuthenticated(false)
    setView('dashboard')
  }
  const uploaded = async (list: Submission[]) => { if (list[0]) setSelectedSubmission(list[0].id); setView('results'); await refresh() }

  if (!authenticated) return <LoginPage onLogin={login} />

  return (
    <Shell view={view} onNavigate={setView} health={health} backendError={backendError} onLogout={logout} account={account}>
      {loading ? <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-slate-400"><Loader2 className="animate-spin text-slate-500" size={24} /><p className="text-xs">正在载入…</p></div> : <>
        {view === 'dashboard' && <Dashboard account={account} health={health} onNavigate={setView} />}
        {view === 'exams' && <Exams exams={exams} onChanged={refresh} />}
        {view === 'sheets' && (health?.features?.sheetsManage === false ? <Dashboard account={account} health={health} onNavigate={setView} /> : <Sheets />)}
        {view === 'upload' && <Upload exams={exams} health={health} onUploaded={uploaded} />}
        {view === 'omr' && (health?.features?.omrLab === false ? <Dashboard account={account} health={health} onNavigate={setView} /> : <OmrLab />)}
        {view === 'results' && <Results submissions={submissions} exams={exams} focusRequest={selectedSubmission} onChanged={refresh} />}
        {view === 'settings' && <Settings health={health} onSaved={refresh} />}
      </>}
    </Shell>
  )
}
