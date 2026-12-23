import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import Shell from '@/components/Shell'
import GuidedTour, { tourSteps } from '@/components/GuidedTour'
import { api } from '@/lib/api'
import Exams from '@/pages/Exams'
import Sheets from '@/pages/Sheets'
import OmrLab from '@/pages/OmrLab'
import Results from '@/pages/Results'
import Upload from '@/pages/Upload'
import type { ExamSummary, Health, Submission, SubmissionSummary, View } from '@/types'

export default function App() {
  const [view, setView] = useState<View>('upload')
  const [health, setHealth] = useState<Health | null>(null)
  const [exams, setExams] = useState<ExamSummary[]>([])
  const [submissions, setSubmissions] = useState<SubmissionSummary[]>([])
  const [selectedSubmission, setSelectedSubmission] = useState('')
  const [loading, setLoading] = useState(true)
  const [backendError, setBackendError] = useState(false)
  const [tourIndex, setTourIndex] = useState<number | null>(null)

  const refresh = useCallback(async () => {
    try {
      const [healthData, examData, submissionData] = await Promise.all([
        api.health(),
        api.exams(),
        api.submissions(),
      ])
      setHealth(healthData)
      setExams(examData)
      setSubmissions(submissionData)
      setBackendError(false)
    } catch { setBackendError(true) } finally { setLoading(false) }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    if (loading || localStorage.getItem('omr-guide-seen')) return
    setTourIndex(0)
  }, [loading])

  useEffect(() => {
    if (tourIndex === null) return
    setView(tourSteps[tourIndex].view)
  }, [tourIndex])

  const closeTour = () => {
    setTourIndex(null)
    localStorage.setItem('omr-guide-seen', '1')
  }

  const moveTour = (delta: number) => setTourIndex(current => {
    if (current === null) return null
    const next = current + delta
    if (next < 0) return 0
    if (next >= tourSteps.length) {
      localStorage.setItem('omr-guide-seen', '1')
      return null
    }
    return next
  })

  const uploaded = async (list: Submission[]) => { if (list[0]) setSelectedSubmission(list[0].id); setView('results'); await refresh() }

  return (
    <>
      <Shell view={view} onNavigate={setView} onOpenGuide={() => setTourIndex(0)} health={health} backendError={backendError}>
        {loading ? <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-ink-3"><Loader2 className="animate-spin text-ink-2" size={24} /><p className="text-xs">正在载入…</p></div> : <div key={view} className="rise-in">
          {view === 'exams' && <Exams exams={exams} onChanged={refresh} />}
          {view === 'sheets' && <Sheets />}
          {view === 'upload' && <Upload exams={exams} onUploaded={uploaded} onNavigate={setView} />}
          {view === 'omr' && <OmrLab onNavigate={setView} />}
          {view === 'results' && <Results submissions={submissions} exams={exams} focusRequest={selectedSubmission} onChanged={refresh} />}
        </div>}
      </Shell>
      {tourIndex !== null && <GuidedTour index={tourIndex} onNext={() => moveTour(1)} onPrev={() => moveTour(-1)} onClose={closeTour} />}
    </>
  )
}
