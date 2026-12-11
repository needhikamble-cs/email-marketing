/**
 * Form designs and the HTML they produce. Safe to import from the browser.
 *
 * A design is saved here; the HTML is generated from it on demand (never stored), so a later
 * change to the design always gives matching code. Submissions are NOT collected by this app:
 * the generated form posts to whatever address the person sets as its action.
 */
export type FormKind = 'signup' | 'subscription' | 'contact'
export type FieldType = 'text' | 'email' | 'tel' | 'textarea' | 'select' | 'checkbox'

export const FORM_KINDS: { id: FormKind; label: string; hint: string }[] = [
  { id: 'signup', label: 'Sign-up form', hint: 'Collect a name and email to join a list.' },
  { id: 'subscription', label: 'Subscription form', hint: 'Let people choose what they want to hear about.' },
  { id: 'contact', label: 'Contact form', hint: 'A short enquiry form with a message box.' },
]

export const FIELD_TYPES: { id: FieldType; label: string }[] = [
  { id: 'text', label: 'Short text' },
  { id: 'email', label: 'Email address' },
  { id: 'tel', label: 'Phone number' },
  { id: 'textarea', label: 'Long text' },
  { id: 'select', label: 'Drop-down' },
  { id: 'checkbox', label: 'Tick box' },
]

export interface FormField {
  id: string
  label: string
  type: FieldType
  required: boolean
  placeholder: string
  /** Drop-down choices. */
  options: string[]
}

export interface FormStyle {
  accent: string
  background: string
  textColor: string
  radius: number
  width: number
  font: 'sans' | 'serif'
}

export interface FormTemplate {
  id: string
  name: string
  kind: FormKind
  title: string
  intro: string
  fields: FormField[]
  buttonLabel: string
  /** Where the form posts. Blank until the person sets their own form handler. */
  actionUrl: string
  style: FormStyle
  createdAt: string
  updatedAt: string
}

export type FormDraft = Omit<FormTemplate, 'id' | 'createdAt' | 'updatedAt'>

export const DEFAULT_FORM_STYLE: FormStyle = {
  accent: '#0d6e4a',
  background: '#ffffff',
  textColor: '#14231d',
  radius: 10,
  width: 460,
  font: 'sans',
}

let n = 0
export const newFieldId = () => `f${Date.now().toString(36)}${(n++).toString(36)}`
export const newField = (type: FieldType = 'text'): FormField => ({
  id: newFieldId(),
  label: type === 'email' ? 'Email address' : type === 'textarea' ? 'Message' : 'New field',
  type,
  required: type === 'email',
  placeholder: '',
  options: type === 'select' ? ['Option 1', 'Option 2'] : [],
})

const field = (label: string, type: FieldType, required = false, extra: Partial<FormField> = {}): FormField => ({
  id: newFieldId(),
  label,
  type,
  required,
  placeholder: '',
  options: [],
  ...extra,
})

/** Ready-made starting points. Nothing is saved until the person picks one. */
export const STARTER_FORMS: { key: string; blurb: string; make: () => FormDraft }[] = [
  {
    key: 'newsletter-signup',
    blurb: 'Name and email, plus a consent tick box.',
    make: () => ({
      name: 'Newsletter sign-up',
      kind: 'signup',
      title: 'Stay in the loop',
      intro: 'Get our updates in your inbox. You can unsubscribe at any time.',
      fields: [field('Full name', 'text', true, { placeholder: 'Your name' }), field('Email address', 'email', true, { placeholder: 'you@company.com' }), field('I agree to receive emails from Envirocare Labs', 'checkbox', true)],
      buttonLabel: 'Subscribe',
      actionUrl: '',
      style: { ...DEFAULT_FORM_STYLE },
    }),
  },
  {
    key: 'topic-subscription',
    blurb: 'Email plus a choice of what to receive.',
    make: () => ({
      name: 'Topic subscription',
      kind: 'subscription',
      title: 'Choose what you want to hear about',
      intro: 'Tell us which updates are useful to you.',
      fields: [
        field('Email address', 'email', true, { placeholder: 'you@company.com' }),
        field('Topic', 'select', true, { options: ['Regulatory updates', 'Lab news', 'Events'] }),
        field('Send me a monthly summary', 'checkbox', false),
      ],
      buttonLabel: 'Save my choices',
      actionUrl: '',
      style: { ...DEFAULT_FORM_STYLE, accent: '#0e9aa7' },
    }),
  },
  {
    key: 'contact-us',
    blurb: 'Name, email, phone and a message box.',
    make: () => ({
      name: 'Contact us',
      kind: 'contact',
      title: 'Talk to our team',
      intro: 'Send us a short note and we will get back to you.',
      fields: [
        field('Full name', 'text', true),
        field('Email address', 'email', true),
        field('Phone number', 'tel', false),
        field('Message', 'textarea', true, { placeholder: 'How can we help?' }),
      ],
      buttonLabel: 'Send message',
      actionUrl: '',
      style: { ...DEFAULT_FORM_STYLE, accent: '#0f9d6a', radius: 6 },
    }),
  },
]

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ESC[c])
const hex = (v: string, fb: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v : fb)
const clamp = (v: number, lo: number, hi: number, fb: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fb)

/** Lower-case, letters and digits only, for the `name` attribute a form handler reads. */
export const fieldName = (label: string, index: number) => {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)
  return slug || `field_${index + 1}`
}

/** Makes names unique within a form (two fields called "Email" become email and email_2). */
function names(fields: FormField[]): string[] {
  const seen = new Map<string, number>()
  return fields.map((f, i) => {
    const base = fieldName(f.label, i)
    const c = (seen.get(base) ?? 0) + 1
    seen.set(base, c)
    return c === 1 ? base : `${base}_${c}`
  })
}

/** Only an http(s) address is written into the code; anything else is left blank. */
export const safeAction = (url: string) => (/^https?:\/\/[^\s"'<>]+$/i.test(url.trim()) ? url.trim() : '')

/** The embeddable snippet: one <form>, inline styles only, no script, no external files. */
export function buildFormHtml(form: FormDraft | FormTemplate): string {
  const s = form.style
  const accent = hex(s.accent, DEFAULT_FORM_STYLE.accent)
  const bg = hex(s.background, '#ffffff')
  const fg = hex(s.textColor, DEFAULT_FORM_STYLE.textColor)
  const radius = clamp(s.radius, 0, 24, 10)
  const width = clamp(s.width, 280, 720, 460)
  const font = s.font === 'serif' ? "Georgia, 'Times New Roman', serif" : 'Arial, Helvetica, sans-serif'
  const action = safeAction(form.actionUrl)
  const ids = names(form.fields)
  const stamp = `ecl-${ids.join('').slice(0, 8) || 'form'}`

  const inputCss = `width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #c9d6d0;border-radius:${Math.max(radius - 2, 0)}px;font:15px ${font};color:${fg};background:#ffffff;`
  const rows = form.fields
    .map((f, i) => {
      const id = `${stamp}-${ids[i]}`
      const req = f.required ? ' required' : ''
      const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''
      const label = esc(f.label || `Field ${i + 1}`)
      if (f.type === 'checkbox') {
        return `    <p style="margin:0 0 14px;font-size:14px;line-height:1.45;"><label for="${id}"><input type="checkbox" id="${id}" name="${ids[i]}" value="yes"${req} style="margin-right:8px;accent-color:${accent};">${label}</label></p>`
      }
      const control =
        f.type === 'textarea'
          ? `<textarea id="${id}" name="${ids[i]}" rows="4"${req}${ph} style="${inputCss}resize:vertical;"></textarea>`
          : f.type === 'select'
            ? `<select id="${id}" name="${ids[i]}"${req} style="${inputCss}">${f.options.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`
            : `<input type="${f.type}" id="${id}" name="${ids[i]}"${req}${ph} style="${inputCss}">`
      return `    <p style="margin:0 0 14px;"><label for="${id}" style="display:block;margin-bottom:6px;font-size:13px;font-weight:bold;">${label}${f.required ? ' <span style="color:#b42318;">*</span>' : ''}</label>${control}</p>`
    })
    .join('\n')

  return [
    `<!-- ${esc(form.name || 'Form')} · designed in Envirocare Library -->`,
    action ? '' : '<!-- Set the form action below to your own form handler. This app does not receive submissions. -->',
    `<div style="max-width:${width}px;margin:0 auto;padding:28px;background:${bg};border:1px solid #d7e3dd;border-radius:${radius}px;font-family:${font};color:${fg};">`,
    `  <h2 style="margin:0 0 8px;font-size:22px;line-height:1.25;color:${accent};">${esc(form.title || form.name || 'Form')}</h2>`,
    form.intro ? `  <p style="margin:0 0 18px;font-size:14px;line-height:1.5;">${esc(form.intro)}</p>` : '',
    `  <form action="${esc(action)}" method="post">`,
    rows,
    `    <button type="submit" style="width:100%;padding:12px 16px;border:0;border-radius:${Math.max(radius - 2, 0)}px;background:${accent};color:#ffffff;font:bold 15px ${font};cursor:pointer;">${esc(form.buttonLabel || 'Submit')}</button>`,
    '  </form>',
    '</div>',
  ]
    .filter((l) => l !== '')
    .join('\n')
}

/** A whole page around the snippet, for the live preview. */
export function buildFormPreviewDoc(form: FormDraft | FormTemplate): string {
  return `<!DOCTYPE html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:24px 12px;background:#eef6f3;}</style></head><body>${buildFormHtml(form)}</body></html>`
}
