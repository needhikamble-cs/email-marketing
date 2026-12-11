import { newBlockId, type Block, type TemplateSettings } from './blocks'
import type { TemplateCategory } from './templateCategories'

/**
 * Basic templates: simple block layouts that open in the visual editor. Nothing is saved until
 * the person picks one. Wording is generic on purpose; staff replace it with their own text.
 */
export interface Starter {
  key: string
  name: string
  category: TemplateCategory
  subject: string
  blurb: string
  settings: Partial<TemplateSettings>
  blocks: () => Block[]
}

const h = (text: string, size: 'large' | 'medium' = 'large', align: 'left' | 'center' = 'left'): Block => ({ id: newBlockId(), type: 'heading', text, align, size })
const t = (text: string, align: 'left' | 'center' = 'left'): Block => ({ id: newBlockId(), type: 'text', text, align })
const b = (label: string): Block => ({ id: newBlockId(), type: 'button', label, href: 'https://', align: 'center' })
const img = (alt: string): Block => ({ id: newBlockId(), type: 'image', src: '', alt, href: '', width: 536, align: 'center' })
const d = (): Block => ({ id: newBlockId(), type: 'divider' })
const s = (height = 16): Block => ({ id: newBlockId(), type: 'spacer', height })
const f = (): Block => ({ id: newBlockId(), type: 'footer', text: 'Envirocare Labs, Thane, Mumbai\nTo stop receiving these updates, use the unsubscribe link below.' })

const GREEN: Partial<TemplateSettings> = { brandColor: '#0d6e4a', backgroundColor: '#eef6f3', fontFamily: 'sans', contentWidth: 600 }
const TEAL: Partial<TemplateSettings> = { brandColor: '#0b7f8a', backgroundColor: '#eaf4f5', fontFamily: 'sans', contentWidth: 600 }
const FOREST: Partial<TemplateSettings> = { brandColor: '#0a3b2b', backgroundColor: '#f3f6f1', fontFamily: 'serif', contentWidth: 600 }

export const STARTERS: Starter[] = [
  {
    key: 'blank',
    name: 'Blank page',
    category: 'Marketing',
    subject: '',
    blurb: 'Just a heading, one paragraph and a footer. Build the rest yourself.',
    settings: GREEN,
    blocks: () => [h('Your heading'), t('Write your message here.'), f()],
  },
  {
    key: 'offer',
    name: 'Service offer',
    category: 'Marketing',
    subject: '{{Client name}}, a testing offer for you',
    blurb: 'Headline, short pitch and one clear button.',
    settings: GREEN,
    blocks: () => [h('Testing made simple'), t('Dear {{Client name}},\n\nWe would like to share an offer on our testing services. Add two or three lines about what is included and who it is for.'), b('Request a quotation'), d(), f()],
  },
  {
    key: 'image-text',
    name: 'Banner and message',
    category: 'Marketing',
    subject: 'News from Envirocare',
    blurb: 'A banner image on top, then your message. Pick the image from the Library.',
    settings: TEAL,
    blocks: () => [img('Banner'), h('Your headline', 'large'), t('Dear {{Client name}},\n\nAdd your message here. Choose the banner in the image block, straight from the Library.'), b('Learn more'), f()],
  },
  {
    key: 'newsletter',
    name: 'Monthly newsletter',
    category: 'Newsletter',
    subject: 'Envirocare update, {{Month}}',
    blurb: 'Intro and two sections with a divider.',
    settings: GREEN,
    blocks: () => [h('Monthly update'), t('Dear {{Client name}},\n\nHere is what happened this month.'), d(), h('Regulatory changes', 'medium'), t('Summarise the first item here.'), s(), h('Lab news', 'medium'), t('Summarise the second item here.'), b('Read more'), d(), f()],
  },
  {
    key: 'letter',
    name: 'Personal letter',
    category: 'Newsletter',
    subject: 'A note from the team',
    blurb: 'A plain, friendly letter in a serif font. No button.',
    settings: FOREST,
    blocks: () => [h('A note from our team', 'medium'), t('Dear {{Client name}},\n\nWrite a short, personal message here. Keep it to a few paragraphs.\n\nWith regards,\nThe Envirocare team'), f()],
  },
  {
    key: 'event',
    name: 'Event invitation',
    category: 'Events',
    subject: 'You are invited: {{Event name}}',
    blurb: 'Date, venue and a registration button.',
    settings: TEAL,
    blocks: () => [h('You are invited'), t('Dear {{Client name}},\n\nJoin us for {{Event name}}.\n\nDate: {{Event date}}\nVenue: {{Venue}}'), b('Register now'), d(), f()],
  },
  {
    key: 'reminder',
    name: 'Event reminder',
    category: 'Events',
    subject: 'Reminder: {{Event name}}',
    blurb: 'A short reminder a few days before.',
    settings: TEAL,
    blocks: () => [h('Just a reminder', 'medium'), t('Dear {{Client name}},\n\nThis is a reminder about {{Event name}} on {{Event date}} at {{Venue}}.'), b('Confirm my seat'), f()],
  },
  {
    key: 'announce',
    name: 'Announcement',
    category: 'Announcements',
    subject: 'An update from Envirocare',
    blurb: 'A short, plain notice.',
    settings: GREEN,
    blocks: () => [h('An important update'), t('Dear {{Client name}},\n\nWe want to let you know about a change. State what is changing, from when, and what you need to do.'), d(), f()],
  },
  {
    key: 'thanks',
    name: 'Thank you note',
    category: 'Announcements',
    subject: 'Thank you, {{Client name}}',
    blurb: 'A warm thank-you with an optional feedback button.',
    settings: FOREST,
    blocks: () => [h('Thank you', 'large', 'center'), t('Dear {{Client name}},\n\nThank you for working with us. We value your trust. Tell us how we did.', 'center'), b('Share your feedback'), f()],
  },
]
