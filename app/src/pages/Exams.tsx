﻿import { useEffect, useState } from 'react'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import type { Exam, ExamSummary } from '@/types'
import Button from '@/components/ui/ActionButton'
import Modal from '@/components/ui/Modal'
import PageHeader from '@/components/ui/PageHeader'
import ExamBuilder from '@/features/exams/ExamBuilder'
import ExamDetail from '@/features/exams/ExamDetail'
import ExamList from '@/features/exams/ExamList'

export default function Exams({ exams, onChanged }: { exams: ExamSummary[]; onChanged: () => Promise<void> }) {
  const [selectedId, setSelectedId] = useState(exams[0]?.id || '')
  const [detail, setDetail] = useState<Exam | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Exam | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState('')
  const currentId = selectedId || exams[0]?.id || ''

  useEffect(() => {
    if (!currentId) return
    api.exam(currentId).then(setDetail).catch(reason => setError(reason instanceof Error ? reason.message : '载入试卷失败'))
  }, [currentId, exams])

  const saved = async (exam: Exam) => {
    await onChanged()
    setSelectedId(exam.id)
    setDetail(exam)
    setCreating(false)
    setEditing(null)
  }

  const remove = async () => {
    if (!detail) return
    setRemoving(true)
    setError('')
    try {
      await api.deleteExam(detail.id)
      setDeleting(false)
      setDetail(null)
      setSelectedId('')
      await onChanged()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '删除失败')
    } finally { setRemoving(false) }
  }

  const submissionCount = exams.find(item => item.id === currentId)?.submissionCount ?? 0

  return (
    <div className="space-y-5 pb-20 lg:pb-0">
      <PageHeader title="试卷管理" description="维护试卷的题号、题型、分值、标准答案与作文评分细则。" action={<Button data-tour="exam-create" onClick={() => { setError(''); setCreating(true) }} icon={<Plus size={14} />}>创建试卷</Button>} />
      {error && <p role="alert" className="rounded-md border border-cinnabar/25 bg-cinnabar-wash/70 px-4 py-2.5 text-xs text-cinnabar-hover">{error}</p>}
      <div className="grid items-start gap-5 xl:grid-cols-[310px_minmax(0,1fr)]">
        <ExamList exams={exams} selectedId={currentId} onSelect={setSelectedId} />
        <ExamDetail detail={detail} onEdit={() => { if (detail) { setError(''); setEditing(detail) } }} onDelete={() => setDeleting(true)} />
      </div>
      {creating && <ExamBuilder onClose={() => setCreating(false)} onSaved={saved} />}
      {editing && <ExamBuilder initial={editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && detail && (
        <Modal title="删除试卷" onClose={() => setDeleting(false)} footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(false)}>取消</Button>
            <Button variant="danger" loading={removing} onClick={remove} icon={<Trash2 size={15} />}>确认删除</Button>
          </div>
        }>
          <div className="p-6">
            <p className="text-sm text-ink">确定删除「{detail.name}」吗？</p>
            <p className="mt-3 text-xs leading-5 text-ink-3">
              {submissionCount > 0
                ? `该试卷已有 ${submissionCount} 份批改记录，删除后这些成绩与已上传的答题卡图片将一并清除，且无法恢复。`
                : '删除后无法恢复。'}
            </p>
          </div>
        </Modal>
      )}
      {removing && <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30"><Loader2 className="animate-spin text-paper-raised" size={26} /></div>}
    </div>
  )
}
