'use client'

import { useMemo, useState } from 'react'

import { Alert, Field, Spinner, buttonClass, inputClass } from '@/components/ui'
import { Menu, MenuItem } from '@/components/lists/Menu'
import { ZIcon, ZP } from '@/components/zc/icons'
import { FIELD_TYPES, FORM_KINDS, buildFormHtml, buildFormPreviewDoc, newField, safeAction, type FieldType, type FormDraft, type FormField, type FormKind } from '@/lib/forms'

import { Modal, copyText } from './kit'

/** Design a form: fields, wording and colours on the left; live preview and embed code on the right. */
export function FormEditor({
  initial,
  title,
  saving,
  error,
  onSave,
  onClose,
  onToast,
}: {
  initial: FormDraft
  title: string
  saving: boolean
  error: string
  onSave: (draft: FormDraft) => void
  onClose: () => void
  onToast: (message: string, tone?: 'ok' | 'bad') => void
}) {
  const [draft, setDraft] = useState<FormDraft>(() => ({ ...initial, fields: initial.fields.map((f) => ({ ...f, options: [...f.options] })), style: { ...initial.style } }))
  const [tab, setTab] = useState<'preview' | 'code'>('preview')
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [local, setLocal] = useState('')

  const code = useMemo(() => buildFormHtml(draft), [draft])
  const doc = useMemo(() => buildFormPreviewDoc(draft), [draft])

  const set = (patch: Partial<FormDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const setStyle = (patch: Partial<FormDraft['style']>) => setDraft((d) => ({ ...d, style: { ...d.style, ...patch } }))
  const setField = (id: string, patch: Partial<FormField>) => setDraft((d) => ({ ...d, fields: d.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) }))
  const moveField = (i: number, by: -1 | 1) =>
    setDraft((d) => {
      const fields = [...d.fields]
      const j = i + by
      if (j < 0 || j >= fields.length) return d
      ;[fields[i], fields[j]] = [fields[j], fields[i]]
      return { ...d, fields }
    })

  function submit() {
    setLocal('')
    if (!draft.name.trim()) return setLocal('Give the form a name.')
    if (draft.fields.length === 0) return setLocal('Add at least one field.')
    if (draft.fields.some((f) => !f.label.trim())) return setLocal('Every field needs a label.')
    const bad = draft.fields.find((f) => f.type === 'select' && f.options.filter((o) => o.trim()).length === 0)
    if (bad) return setLocal(`The drop-down “${bad.label}” needs at least one choice.`)
    if (draft.actionUrl.trim() && !safeAction(draft.actionUrl)) return setLocal('The form address must start with http:// or https:// and have no spaces.')
    onSave({ ...draft, fields: draft.fields.map((f) => ({ ...f, options: f.options.map((o) => o.trim()).filter(Boolean) })) })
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
            {saving && <Spinner />} Save form
          </button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          {(local || error) && <Alert tone="error">{local || error}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Form name">
              <input className={inputClass} value={draft.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field label="Type">
              <select className={inputClass} value={draft.kind} onChange={(e) => set({ kind: e.target.value as FormKind })}>
                {FORM_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>{k.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Heading shown on the form" className="sm:col-span-2">
              <input className={inputClass} value={draft.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label="Short intro (optional)" className="sm:col-span-2">
              <textarea className={inputClass} rows={2} value={draft.intro} maxLength={600} onChange={(e) => set({ intro: e.target.value })} />
            </Field>
            <Field label="Button text">
              <input className={inputClass} value={draft.buttonLabel} maxLength={60} onChange={(e) => set({ buttonLabel: e.target.value })} />
            </Field>
            <Field label="Form address (optional)" hint="Where the form posts. Leave blank for now.">
              <input className={inputClass} value={draft.actionUrl} maxLength={500} placeholder="https://…" onChange={(e) => set({ actionUrl: e.target.value })} />
            </Field>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold tracking-wide text-ink-700 uppercase">Fields</p>
            <ol className="space-y-2.5">
              {draft.fields.map((f, i) => (
                <li key={f.id} className="rounded-xl border border-hairline bg-white p-3">
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
                    <input aria-label={`Field ${i + 1} label`} className={inputClass} value={f.label} maxLength={200} onChange={(e) => setField(f.id, { label: e.target.value })} />
                    <select aria-label={`Field ${i + 1} type`} className={inputClass} value={f.type} onChange={(e) => setField(f.id, { type: e.target.value as FieldType, options: e.target.value === 'select' && f.options.length === 0 ? ['Option 1', 'Option 2'] : f.options })}>
                      {FIELD_TYPES.map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                  {f.type === 'select' && (
                    <textarea aria-label={`Field ${i + 1} choices`} className={`${inputClass} mt-2`} rows={3} placeholder="One choice per line" value={f.options.join('\n')} onChange={(e) => setField(f.id, { options: e.target.value.split('\n') })} />
                  )}
                  {(f.type === 'text' || f.type === 'email' || f.type === 'tel' || f.type === 'textarea') && (
                    <input aria-label={`Field ${i + 1} placeholder`} className={`${inputClass} mt-2`} placeholder="Placeholder text (optional)" value={f.placeholder} maxLength={200} onChange={(e) => setField(f.id, { placeholder: e.target.value })} />
                  )}
                  <div className="mt-2 flex items-center gap-1">
                    <label className="mr-auto inline-flex cursor-pointer items-center gap-2 text-sm text-ink-700">
                      <input type="checkbox" className="h-4 w-4 accent-[#0d6e4a]" checked={f.required} onChange={(e) => setField(f.id, { required: e.target.checked })} /> Required
                    </label>
                    <button type="button" aria-label={`Move field ${i + 1} up`} title="Move up" disabled={i === 0} onClick={() => moveField(i, -1)} className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100 disabled:opacity-30"><ZIcon d={ZP.arrowUp} size={15} /></button>
                    <button type="button" aria-label={`Move field ${i + 1} down`} title="Move down" disabled={i === draft.fields.length - 1} onClick={() => moveField(i, 1)} className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100 disabled:opacity-30"><ZIcon d={ZP.arrowDown} size={15} /></button>
                    <button type="button" aria-label={`Remove field ${i + 1}`} title="Remove field" onClick={() => setDraft((d) => ({ ...d, fields: d.fields.filter((x) => x.id !== f.id) }))} className="flex h-8 w-8 items-center justify-center rounded-full text-red-700 hover:bg-red-50"><ZIcon d={ZP.trash} size={15} /></button>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-2.5">
              <Menu align="left" ariaLabel="Add a field" menuClassName="w-48 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]" className={buttonClass('secondary')} label={<><ZIcon d={ZP.plus} size={16} strokeWidth={2.4} /> Add a field</>}>
                {(close) => (
                  <>
                    {FIELD_TYPES.map((t) => (
                      <MenuItem key={t.id} onClick={() => { close(); setDraft((d) => ({ ...d, fields: [...d.fields, newField(t.id)] })) }}>{t.label}</MenuItem>
                    ))}
                  </>
                )}
              </Menu>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold tracking-wide text-ink-700 uppercase">Look</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Accent colour"><input type="color" className="h-10 w-full cursor-pointer" value={draft.style.accent} onChange={(e) => setStyle({ accent: e.target.value })} /></Field>
              <Field label="Background"><input type="color" className="h-10 w-full cursor-pointer" value={draft.style.background} onChange={(e) => setStyle({ background: e.target.value })} /></Field>
              <Field label="Text colour"><input type="color" className="h-10 w-full cursor-pointer" value={draft.style.textColor} onChange={(e) => setStyle({ textColor: e.target.value })} /></Field>
              <Field label={`Corner roundness (${draft.style.radius}px)`}><input type="range" min={0} max={24} className="w-full accent-[#0d6e4a]" value={draft.style.radius} onChange={(e) => setStyle({ radius: Number(e.target.value) })} /></Field>
              <Field label={`Width (${draft.style.width}px)`}><input type="range" min={280} max={720} step={10} className="w-full accent-[#0d6e4a]" value={draft.style.width} onChange={(e) => setStyle({ width: Number(e.target.value) })} /></Field>
              <Field label="Font">
                <select className={inputClass} value={draft.style.font} onChange={(e) => setStyle({ font: e.target.value as 'sans' | 'serif' })}>
                  <option value="sans">Arial (clean)</option>
                  <option value="serif">Georgia (formal)</option>
                </select>
              </Field>
            </div>
          </div>
        </div>

        <div className="min-w-0 lg:sticky lg:top-0 lg:self-start">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full bg-white p-0.5 ring-1 ring-hairline" role="tablist" aria-label="Preview or code">
              {(['preview', 'code'] as const).map((t) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${tab === t ? 'bg-brand-700 text-white' : 'text-ink-700 hover:bg-ice-100'}`}>
                  {t === 'preview' ? 'Live preview' : 'Embed code'}
                </button>
              ))}
            </div>
            {tab === 'preview' ? (
              <div className="ml-auto inline-flex rounded-full bg-white p-0.5 ring-1 ring-hairline" role="group" aria-label="Preview width">
                {(['desktop', 'mobile'] as const).map((d) => (
                  <button key={d} type="button" aria-pressed={device === d} onClick={() => setDevice(d)} className={`rounded-full px-3 py-1.5 text-sm font-semibold capitalize ${device === d ? 'bg-brand-700 text-white' : 'text-ink-700 hover:bg-ice-100'}`}>{d}</button>
                ))}
              </div>
            ) : (
              <button type="button" className={buttonClass('primary', 'ml-auto')} onClick={async () => onToast((await copyText(code)) ? 'Embed code copied.' : 'Could not copy. Select the code and copy it.', 'ok')}>
                <ZIcon d={ZP.copy} size={16} /> Copy code
              </button>
            )}
          </div>
          {tab === 'preview' ? (
            <iframe title="Form preview" srcDoc={doc} sandbox="" className={`mx-auto block h-[560px] rounded-xl border border-hairline bg-ice-100 ${device === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'}`} />
          ) : (
            <>
              <textarea readOnly aria-label="Embed code" rows={22} spellCheck={false} className={`${inputClass} font-mono text-xs leading-relaxed`} value={code} onFocus={(e) => e.currentTarget.select()} />
              <p className="mt-2 text-xs text-ink-500">Paste this into any web page. This app does not receive what people type into the form: set the form address to your own form handler.</p>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}
