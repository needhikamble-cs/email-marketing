'use client'

import { useEffect, useState } from 'react'

import { Alert, Field, Spinner, buttonClass, inputClass } from '@/components/ui'
import { Menu, MenuItem } from '@/components/lists/Menu'
import { ZIcon, ZP } from '@/components/zc/icons'
import {
  CONDITION_LABELS,
  STEP_META,
  TRIGGERS,
  newStep,
  type ConditionCheck,
  type StepType,
  type WorkflowDraft,
  type WorkflowStep,
} from '@/lib/workflows'

import { Modal } from './kit'

interface Option {
  id: string
  name: string
}

const STEP_ICON: Record<StepType, string> = {
  send_email: ZP.mail,
  wait: ZP.calendar,
  condition: ZP.filterLines,
  add_to_list: ZP.users,
  add_to_topic: ZP.tag,
}

/** Build or change a workflow blueprint: a trigger and an ordered list of steps. */
export function WorkflowEditor({
  initial,
  title,
  saving,
  error,
  onSave,
  onClose,
}: {
  initial: WorkflowDraft
  title: string
  saving: boolean
  error: string
  onSave: (draft: WorkflowDraft) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<WorkflowDraft>(() => ({ ...initial, steps: initial.steps.map((s) => ({ ...s })) }))
  const [templates, setTemplates] = useState<Option[]>([])
  const [lists, setLists] = useState<Option[]>([])
  const [topics, setTopics] = useState<Option[]>([])
  const [local, setLocal] = useState('')

  // Pickers use the real saved templates, lists and topics. If one cannot load, its picker simply stays empty.
  useEffect(() => {
    let off = false
    const get = (url: string, key: string, set: (o: Option[]) => void) =>
      fetch(url)
        .then((r) => r.json())
        .then((j) => !off && set(((j[key] ?? []) as Option[]).map((x) => ({ id: x.id, name: x.name }))))
        .catch(() => {})
    void get('/api/templates', 'templates', setTemplates)
    void get('/api/lists', 'lists', setLists)
    void get('/api/categories', 'categories', setTopics)
    return () => {
      off = true
    }
  }, [])

  const setStep = (id: string, patch: Partial<WorkflowStep>) => setDraft((d) => ({ ...d, steps: d.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
  const move = (i: number, by: -1 | 1) =>
    setDraft((d) => {
      const steps = [...d.steps]
      const j = i + by
      if (j < 0 || j >= steps.length) return d
      ;[steps[i], steps[j]] = [steps[j], steps[i]]
      return { ...d, steps }
    })
  const remove = (id: string) => setDraft((d) => ({ ...d, steps: d.steps.filter((s) => s.id !== id) }))
  const add = (type: StepType) => setDraft((d) => ({ ...d, steps: [...d.steps, newStep(type)] }))

  const trigger = TRIGGERS.find((t) => t.type === draft.trigger.type)

  function submit() {
    setLocal('')
    if (!draft.name.trim()) return setLocal('Give the workflow a name.')
    if (draft.steps.length === 0) return setLocal('Add at least one step.')
    const open = draft.steps.findIndex((s) => (s.type === 'send_email' && !s.templateId) || ((s.type === 'add_to_list' || s.type === 'add_to_topic') && !s.refId && !s.refName))
    if (open >= 0) return setLocal(`Step ${open + 1} is not finished yet. Choose what it should use, or remove it.`)
    onSave(draft)
  }

  return (
    <Modal
      size="xl"
      title={title}
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <button type="button" className={buttonClass('secondary')} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className={buttonClass('primary')} onClick={submit} disabled={saving}>
            {saving && <Spinner />} Save workflow
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Alert tone="info">This is a saved plan. It does not run: nothing is sent and no contact is moved until automation is switched on in a later release.</Alert>
        {(local || error) && <Alert tone="error">{local || error}</Alert>}

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Workflow name">
            <input className={inputClass} value={draft.name} maxLength={120} placeholder="Welcome series" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </Field>
          <Field label="Description (optional)">
            <input className={inputClass} value={draft.description} maxLength={500} placeholder="What this workflow is for" onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </Field>
        </div>

        {/* trigger */}
        <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-4">
          <p className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wide text-brand-700 uppercase">
            <ZIcon d={ZP.automation} size={15} /> Starts when
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <select aria-label="Trigger" className={inputClass} value={draft.trigger.type} onChange={(e) => setDraft({ ...draft, trigger: { type: e.target.value as WorkflowDraft['trigger']['type'], detail: '' } })}>
              {TRIGGERS.map((t) => (
                <option key={t.type} value={t.type}>{t.label}</option>
              ))}
            </select>
            {trigger?.detailLabel && (
              <input aria-label={trigger.detailLabel} className={inputClass} value={draft.trigger.detail} maxLength={200} placeholder={trigger.detailHint} onChange={(e) => setDraft({ ...draft, trigger: { ...draft.trigger, detail: e.target.value } })} />
            )}
          </div>
        </div>

        {/* steps */}
        <ol className="space-y-0">
          {draft.steps.map((s, i) => (
            <li key={s.id} className="relative pl-10">
              <span className="absolute top-0 left-[15px] h-full w-0.5 bg-brand-200" aria-hidden />
              <span className="absolute top-5 left-0 flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-white shadow">
                <ZIcon d={STEP_ICON[s.type]} size={15} />
              </span>
              <div className="mb-3 rounded-2xl border border-hairline bg-white p-4">
                <div className="mb-3 flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-sm font-bold text-ink-900">
                    <span className="mr-2 text-ink-400">Step {i + 1}</span>
                    {STEP_META[s.type].label}
                  </p>
                  <button type="button" aria-label={`Move step ${i + 1} up`} title="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100 disabled:opacity-30"><ZIcon d={ZP.arrowUp} size={15} /></button>
                  <button type="button" aria-label={`Move step ${i + 1} down`} title="Move down" disabled={i === draft.steps.length - 1} onClick={() => move(i, 1)} className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100 disabled:opacity-30"><ZIcon d={ZP.arrowDown} size={15} /></button>
                  <button type="button" aria-label={`Remove step ${i + 1}`} title="Remove step" onClick={() => remove(s.id)} className="flex h-8 w-8 items-center justify-center rounded-full text-red-700 hover:bg-red-50"><ZIcon d={ZP.trash} size={15} /></button>
                </div>

                {s.type === 'send_email' && (
                  <Field label="Email template" hint={templates.length === 0 ? 'No saved templates yet. Create one under Email Templates.' : undefined}>
                    <select className={inputClass} value={s.templateId ?? ''} onChange={(e) => setStep(s.id, { templateId: e.target.value || undefined, templateName: templates.find((t) => t.id === e.target.value)?.name })}>
                      <option value="">Choose a template…</option>
                      {s.templateId && !templates.some((t) => t.id === s.templateId) && <option value={s.templateId}>{s.templateName ?? 'Deleted template'} (not found)</option>}
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </Field>
                )}
                {s.type === 'wait' && (
                  <div className="flex items-center gap-2">
                    <input type="number" min={1} max={365} aria-label="Wait amount" className={`${inputClass} !w-24`} value={s.amount ?? 1} onChange={(e) => setStep(s.id, { amount: Math.min(365, Math.max(1, Math.round(Number(e.target.value) || 1))) })} />
                    <select aria-label="Wait unit" className={`${inputClass} !w-auto`} value={s.unit ?? 'days'} onChange={(e) => setStep(s.id, { unit: e.target.value as 'hours' | 'days' })}>
                      <option value="hours">hours</option>
                      <option value="days">days</option>
                    </select>
                  </div>
                )}
                {s.type === 'condition' && (
                  <Field label="Carry on only if the contact…">
                    <select className={inputClass} value={s.check ?? 'not_opened'} onChange={(e) => setStep(s.id, { check: e.target.value as ConditionCheck })}>
                      {(Object.keys(CONDITION_LABELS) as ConditionCheck[]).map((c) => (
                        <option key={c} value={c}>{CONDITION_LABELS[c]}</option>
                      ))}
                    </select>
                  </Field>
                )}
                {(s.type === 'add_to_list' || s.type === 'add_to_topic') && (
                  <Field label={s.type === 'add_to_list' ? 'List' : 'Topic'}>
                    <select className={inputClass} value={s.refId ?? ''} onChange={(e) => {
                      const opts = s.type === 'add_to_list' ? lists : topics
                      setStep(s.id, { refId: e.target.value || undefined, refName: opts.find((o) => o.id === e.target.value)?.name })
                    }}>
                      <option value="">Choose…</option>
                      {s.refId && !(s.type === 'add_to_list' ? lists : topics).some((o) => o.id === s.refId) && <option value={s.refId}>{s.refName ?? 'Deleted'} (not found)</option>}
                      {(s.type === 'add_to_list' ? lists : topics).map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                  </Field>
                )}
              </div>
            </li>
          ))}
        </ol>

        <Menu
          align="left"
          ariaLabel="Add a step"
          menuClassName="w-72 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]"
          className={buttonClass('secondary')}
          label={<><ZIcon d={ZP.plus} size={16} strokeWidth={2.4} /> Add a step</>}
        >
          {(close) => (
            <>
              {(Object.keys(STEP_META) as StepType[]).map((t) => (
                <MenuItem key={t} onClick={() => { close(); add(t) }}>
                  <span className="block font-semibold">{STEP_META[t].label}</span>
                  <span className="block text-xs text-ink-500">{STEP_META[t].hint}</span>
                </MenuItem>
              ))}
            </>
          )}
        </Menu>
      </div>
    </Modal>
  )
}
