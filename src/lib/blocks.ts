/**
 * Email design blocks and the compiler that turns them into email-safe HTML.
 *
 * Deliberately self-contained (no imports) so it runs unchanged in the browser
 * editor, on the server, and in the offline test script.
 *
 * Output is table-based with inline styles, because that is what Outlook and
 * Gmail render reliably. {{Placeholders}} pass through untouched in text, links
 * and image URLs, so personalisation works exactly as in an uploaded template.
 */

export type Align = 'left' | 'center' | 'right'

export type Block =
  | { id: string; type: 'heading'; text: string; align: Align; size: 'large' | 'medium' }
  | { id: string; type: 'text'; text: string; align: Align }
  | { id: string; type: 'image'; src: string; alt: string; href: string; width: number; align: Align }
  | { id: string; type: 'button'; label: string; href: string; align: Align }
  | { id: string; type: 'divider' }
  | { id: string; type: 'spacer'; height: number }
  | { id: string; type: 'footer'; text: string }

export type BlockType = Block['type']

export interface TemplateSettings {
  brandColor: string
  backgroundColor: string
  fontFamily: 'sans' | 'serif'
  contentWidth: number
}

export const DEFAULT_SETTINGS: TemplateSettings = {
  brandColor: '#2d4891',
  backgroundColor: '#eef0f4',
  fontFamily: 'sans',
  contentWidth: 600,
}

const FONTS = {
  sans: "Arial, Helvetica, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const esc = (value: string) => value.replace(/[&<>"']/g, (ch) => ESCAPES[ch])

const HEX = /^#[0-9a-f]{6}$/i
const colour = (value: string, fallback: string) => (HEX.test(value) ? value : fallback)

const ALIGNS: Align[] = ['left', 'center', 'right']
const align = (value: string): Align => (ALIGNS.includes(value as Align) ? (value as Align) : 'left')

const num = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
}

/**
 * Only web, mail and phone links are allowed, or a pure {{placeholder}} (so a
 * per-client link column works). Anything else — javascript:, data:, a bare
 * word — becomes "#", so a pasted bad link cannot become a live script link.
 */
export function safeUrl(raw: string): string {
  const url = (raw ?? '').trim()
  if (/^\{\{[^{}]+\}\}$/.test(url)) return url
  if (/^(https?:\/\/|mailto:|tel:)/i.test(url)) return url
  return '#'
}

/** Images must be reachable by the recipient: public https, or an inline data image. */
function safeImageSrc(raw: string): string {
  const src = (raw ?? '').trim()
  if (/^https:\/\//i.test(src) || /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(src)) return src
  if (/^\{\{[^{}]+\}\}$/.test(src)) return src
  return ''
}

/** Plain text -> escaped HTML paragraphs. Blank line = new paragraph, newline = <br>. */
function paragraphs(text: string, style: string): string {
  const parts = (text ?? '').replace(/\r\n/g, '\n').split(/\n{2,}/).filter((p) => p.trim())
  if (parts.length === 0) return ''
  return parts
    .map((p, i) => {
      const margin = i === parts.length - 1 ? '0' : '0 0 14px 0'
      return `<p style="margin:${margin};${style}">${esc(p.trim()).replace(/\n/g, '<br>')}</p>`
    })
    .join('')
}

function row(inner: string, padding: string, bg = ''): string {
  return (
    `<tr><td style="padding:${padding};${bg ? `background:${bg};` : ''}">${inner}</td></tr>`
  )
}

function compileBlock(block: Block, s: TemplateSettings, font: string): string {
  const brand = colour(s.brandColor, DEFAULT_SETTINGS.brandColor)
  switch (block.type) {
    case 'heading': {
      const size = block.size === 'medium' ? 20 : 26
      const text = esc((block.text ?? '').trim()).replace(/\n/g, '<br>')
      return row(
        `<h1 style="margin:0;font-family:${font};font-size:${size}px;line-height:1.3;color:${brand};text-align:${align(block.align)};">${text}</h1>`,
        '24px 32px 8px 32px',
      )
    }
    case 'text':
      return row(
        paragraphs(
          block.text,
          `font-family:${font};font-size:15px;line-height:1.6;color:#22262d;text-align:${align(block.align)};`,
        ),
        '8px 32px',
      )
    case 'image': {
      const src = safeImageSrc(block.src)
      if (!src) return '<!-- image block skipped: no valid https image URL -->'
      const width = num(block.width, 40, s.contentWidth - 64, s.contentWidth - 64)
      let img = `<img src="${esc(src)}" alt="${esc(block.alt ?? '')}" width="${width}" style="display:block;border:0;outline:none;text-decoration:none;max-width:100%;height:auto;${
        align(block.align) === 'center' ? 'margin:0 auto;' : align(block.align) === 'right' ? 'margin:0 0 0 auto;' : ''
      }">`
      if (block.href && safeUrl(block.href) !== '#') img = `<a href="${esc(safeUrl(block.href))}">${img}</a>`
      return row(img, '8px 32px')
    }
    case 'button': {
      const label = esc((block.label ?? '').trim() || 'Click here')
      return row(
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${align(block.align)}" style="margin:${
          align(block.align) === 'center' ? '0 auto' : '0'
        };"><tr><td style="background:${brand};border-radius:4px;"><a href="${esc(safeUrl(block.href))}" style="display:inline-block;padding:12px 24px;font-family:${font};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;">${label}</a></td></tr></table>`,
        '12px 32px',
      )
    }
    case 'divider':
      return row('<div style="border-top:1px solid #dfe3ec;font-size:0;line-height:0;">&nbsp;</div>', '12px 32px')
    case 'spacer': {
      const h = num(block.height, 4, 120, 24)
      return `<tr><td style="height:${h}px;font-size:0;line-height:${h}px;">&nbsp;</td></tr>`
    }
    case 'footer':
      return row(
        paragraphs(block.text, `font-family:${font};font-size:12px;line-height:1.5;color:#6b7280;text-align:center;`),
        '16px 32px 24px 32px',
        '#f6f7fa',
      )
    default:
      return ''
  }
}

export function compileBlocks(blocks: Block[], settings: Partial<TemplateSettings> = {}): string {
  const s: TemplateSettings = { ...DEFAULT_SETTINGS, ...settings }
  const font = FONTS[s.fontFamily] ?? FONTS.sans
  const width = num(s.contentWidth, 320, 700, 600)
  const bg = colour(s.backgroundColor, DEFAULT_SETTINGS.backgroundColor)
  const body = blocks.map((b) => compileBlock(b, { ...s, contentWidth: width }, font)).join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title></title>
</head>
<body style="margin:0;padding:0;background:${bg};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${bg};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="${width}" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${width}px;background:#ffffff;">
${body}
</table>
</td></tr>
</table>
</body>
</html>`
}

let counter = 0
export function newBlockId(): string {
  counter += 1
  return `b${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function createBlock(type: BlockType): Block {
  const id = newBlockId()
  switch (type) {
    case 'heading':
      return { id, type, text: 'Your headline', align: 'left', size: 'large' }
    case 'text':
      return { id, type, text: 'Dear {{Client name}},\n\nWrite your message here.', align: 'left' }
    case 'image':
      return { id, type, src: '', alt: '', href: '', width: 536, align: 'center' }
    case 'button':
      return { id, type, label: 'Read more', href: 'https://', align: 'center' }
    case 'divider':
      return { id, type }
    case 'spacer':
      return { id, type, height: 24 }
    case 'footer':
      return {
        id,
        type,
        text: 'Envirocare Labs\nTo stop receiving these updates, reply with UNSUBSCRIBE.',
      }
  }
}

export const BLOCK_LABELS: Record<BlockType, string> = {
  heading: 'Heading',
  text: 'Text',
  image: 'Image',
  button: 'Button',
  divider: 'Divider',
  spacer: 'Spacer',
  footer: 'Footer',
}

/** A sensible starting point for a new template. */
export function starterBlocks(): Block[] {
  return (['heading', 'text', 'button', 'divider', 'footer'] as BlockType[]).map(createBlock)
}
