/**
 * Workflow blueprints: a trigger plus an ordered list of steps. Safe to import from the browser.
 *
 * These are saved designs only. Nothing here sends email or moves contacts; the pages say so.
 */
export type TriggerType = 'list_join' | 'topic_join' | 'link_click' | 'date_field' | 'manual'

export const TRIGGERS: { type: TriggerType; label: string; detailLabel?: string; detailHint?: string }[] = [
  { type: 'list_join', label: 'A contact joins a list', detailLabel: 'List', detailHint: 'Which list?' },
  { type: 'topic_join', label: 'A contact is added to a topic', detailLabel: 'Topic', detailHint: 'Which topic?' },
  { type: 'link_click', label: 'A contact clicks a link', detailLabel: 'Campaign or link', detailHint: 'Which campaign or link?' },
  { type: 'date_field', label: 'A date arrives', detailLabel: 'Date field', detailHint: 'For example: renewal date' },
  { type: 'manual', label: 'Started by hand' },
]

export type StepType = 'send_email' | 'wait' | 'condition' | 'add_to_list' | 'add_to_topic'

export type ConditionCheck = 'opened' | 'not_opened' | 'clicked' | 'not_clicked'

export const CONDITION_LABELS: Record<ConditionCheck, string> = {
  opened: 'opened the last email',
  not_opened: 'did not open the last email',
  clicked: 'clicked a link in the last email',
  not_clicked: 'did not click a link in the last email',
}

export const STEP_META: Record<StepType, { label: string; hint: string }> = {
  send_email: { label: 'Send an email', hint: 'Pick one of your saved email templates.' },
  wait: { label: 'Wait', hint: 'Pause before the next step.' },
  condition: { label: 'Check the contact', hint: 'Carry on only if the contact did (or did not) do something.' },
  add_to_list: { label: 'Add to a list', hint: 'Move the contact into a list.' },
  add_to_topic: { label: 'Add to a topic', hint: 'Tag the contact with a topic.' },
}

export interface WorkflowStep {
  id: string
  type: StepType
  /** send_email */
  templateId?: string
  templateName?: string
  /** wait */
  amount?: number
  unit?: 'hours' | 'days'
  /** condition */
  check?: ConditionCheck
  /** add_to_list / add_to_topic */
  refId?: string
  refName?: string
}

export interface WorkflowTemplate {
  id: string
  name: string
  description: string
  trigger: { type: TriggerType; detail: string }
  steps: WorkflowStep[]
  createdAt: string
  updatedAt: string
}

export type WorkflowDraft = Pick<WorkflowTemplate, 'name' | 'description' | 'trigger' | 'steps'>

let n = 0
const sid = () => `s${Date.now().toString(36)}${(n++).toString(36)}`
export const newStep = (type: StepType): WorkflowStep => {
  switch (type) {
    case 'wait':
      return { id: sid(), type, amount: 2, unit: 'days' }
    case 'condition':
      return { id: sid(), type, check: 'not_opened' }
    default:
      return { id: sid(), type }
  }
}

/** One-line plain description of a step, used on cards and in the step list. */
export function describeStep(s: WorkflowStep): string {
  switch (s.type) {
    case 'send_email':
      return s.templateName ? `Send “${s.templateName}”` : 'Send an email (template not chosen yet)'
    case 'wait':
      return `Wait ${s.amount ?? 1} ${(s.amount ?? 1) === 1 ? (s.unit ?? 'days').replace(/s$/, '') : (s.unit ?? 'days')}`
    case 'condition':
      return `Continue only if the contact ${CONDITION_LABELS[s.check ?? 'not_opened']}`
    case 'add_to_list':
      return s.refName ? `Add to list “${s.refName}”` : 'Add to a list (not chosen yet)'
    case 'add_to_topic':
      return s.refName ? `Add to topic “${s.refName}”` : 'Add to a topic (not chosen yet)'
  }
}

export const describeTrigger = (t: WorkflowTemplate['trigger']): string => {
  const meta = TRIGGERS.find((x) => x.type === t.type)
  return `${meta?.label ?? 'Trigger'}${t.detail ? `: ${t.detail}` : ''}`
}

/** Ready-made examples. Wording is generic on purpose: edit it to suit your own process. */
export const BUILT_IN_WORKFLOWS: (WorkflowDraft & { key: string })[] = [
  {
    key: 'welcome-series',
    name: 'Welcome series',
    description: 'Greet a new contact, then follow up a few days later.',
    trigger: { type: 'list_join', detail: '' },
    steps: [
      { id: 'a1', type: 'send_email' },
      { id: 'a2', type: 'wait', amount: 3, unit: 'days' },
      { id: 'a3', type: 'send_email' },
    ],
  },
  {
    key: 'gentle-reminder',
    name: 'Reminder if not opened',
    description: 'Send once, wait, and remind only the people who did not open it.',
    trigger: { type: 'manual', detail: '' },
    steps: [
      { id: 'b1', type: 'send_email' },
      { id: 'b2', type: 'wait', amount: 7, unit: 'days' },
      { id: 'b3', type: 'condition', check: 'not_opened' },
      { id: 'b4', type: 'send_email' },
    ],
  },
  {
    key: 'interest-follow-up',
    name: 'Follow up on interest',
    description: 'Thank contacts after an event, then tag the ones who clicked.',
    trigger: { type: 'link_click', detail: '' },
    steps: [
      { id: 'c1', type: 'send_email' },
      { id: 'c2', type: 'wait', amount: 2, unit: 'days' },
      { id: 'c3', type: 'condition', check: 'clicked' },
      { id: 'c4', type: 'add_to_topic' },
    ],
  },
  {
    key: 'renewal-reminders',
    name: 'Renewal reminders',
    description: 'Two reminders before a date, the second only if the first was not opened.',
    trigger: { type: 'date_field', detail: 'Renewal date' },
    steps: [
      { id: 'd1', type: 'send_email' },
      { id: 'd2', type: 'wait', amount: 14, unit: 'days' },
      { id: 'd3', type: 'condition', check: 'not_opened' },
      { id: 'd4', type: 'send_email' },
    ],
  },
]
