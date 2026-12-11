// Pre-designed email templates for the gallery.
// Email-safe HTML: table layout, inline styles, no images, no scripts.
// The app appends the unsubscribe link automatically, so none is included here.

export type PredesignedCategory = 'Marketing' | 'Newsletter' | 'Events' | 'Announcements'

export interface Predesigned {
  key: string
  name: string
  category: PredesignedCategory
  subject: string
  blurb: string
  html: string
}

const A = 'Arial,Helvetica,sans-serif'
const G = "Georgia,'Times New Roman',serif"

/** Bulletproof button: a table cell with the link inside. */
function btn(label: string, bg = '#0d6e4a', color = '#ffffff'): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${bg}" style="background:${bg};border-radius:4px;"><a href="https://" style="display:inline-block;padding:13px 28px;font-family:${A};font-size:15px;font-weight:bold;line-height:20px;color:${color};text-decoration:none;">${label}</a></td></tr></table>`
}

/** Shared footer band. */
const FOOTER = `<tr><td class="pad" align="center" bgcolor="#0a3b2b" style="background:#0a3b2b;padding:24px 32px;font-family:${A};">
<p style="margin:0 0 6px 0;font-size:14px;font-weight:bold;color:#ffffff;">Envirocare Labs, Thane, Mumbai</p>
<p style="margin:0;font-size:12px;line-height:18px;color:#a9cfc3;">You are receiving this because you are a client or contact of Envirocare Labs.</p>
</td></tr>`

/** Full document shell: head, hidden preheader, 600px centred card, footer. */
function shell(title: string, preheader: string, body: string, outer = '#e8f4f3'): string {
  return `<!DOCTYPE html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${title}</title>
<style>@media only screen and (max-width:620px){.wrap{width:100%!important}.pad{padding:24px 20px!important}.col{display:block!important;width:100%!important;box-sizing:border-box}.gap{padding:0 0 16px 0!important}}</style>
</head>
<body style="margin:0;padding:0;background:${outer};">
<span style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:${outer};">${preheader}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${outer}" style="background:${outer};"><tr><td align="center" style="padding:24px 12px;">
<table class="wrap" role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:600px;max-width:600px;background:#ffffff;">
${body}
${FOOTER}
</table>
</td></tr></table>
</body>
</html>`
}

// ---------------------------------------------------------------------------
// MARKETING
// ---------------------------------------------------------------------------

const serviceSpotlight = shell(
  'Service spotlight',
  'A quick look at how Envirocare Labs can support {{Company}}.',
  `<tr><td class="pad" bgcolor="#0d6e4a" style="background:#0d6e4a;padding:44px 40px 40px 40px;font-family:${A};">
<p style="margin:0 0 10px 0;font-size:12px;letter-spacing:2px;font-weight:bold;color:#9fe3c6;">SERVICE SPOTLIGHT</p>
<h1 style="margin:0 0 14px 0;font-family:${G};font-size:30px;line-height:38px;font-weight:normal;color:#ffffff;">Testing you can rely on, {{Client name}}</h1>
<p style="margin:0 0 24px 0;font-size:16px;line-height:24px;color:#d8f1e8;">Add one clear sentence about the service you want {{Company}} to know about.</p>
${btn('Explore the service', '#ffffff', '#0a3b2b')}
</td></tr>
<tr><td height="6" style="height:6px;line-height:6px;font-size:0;background:#0f9d6a;" bgcolor="#0f9d6a">&nbsp;</td></tr>
<tr><td class="pad" style="padding:36px 32px 12px 32px;font-family:${A};">
<h2 style="margin:0 0 8px 0;font-family:${G};font-size:22px;line-height:28px;font-weight:normal;color:#0a3b2b;">Why teams choose us</h2>
<p style="margin:0;font-size:14px;line-height:22px;color:#61736b;">Three points to add. Keep each one short and factual.</p>
</td></tr>
<tr><td class="pad" style="padding:12px 24px 32px 24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="col gap" width="33%" valign="top" style="width:33%;padding:0 8px;font-family:${A};">
<div style="border-top:4px solid #0f9d6a;background:#e8f4f3;padding:18px 14px;">
<p style="margin:0 0 6px 0;font-family:${G};font-size:26px;color:#0d6e4a;">01</p>
<p style="margin:0 0 6px 0;font-size:15px;font-weight:bold;color:#14231d;">Feature one</p>
<p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Add the first benefit here.</p></div></td>
<td class="col gap" width="33%" valign="top" style="width:33%;padding:0 8px;font-family:${A};">
<div style="border-top:4px solid #0e9aa7;background:#e8f4f3;padding:18px 14px;">
<p style="margin:0 0 6px 0;font-family:${G};font-size:26px;color:#0e9aa7;">02</p>
<p style="margin:0 0 6px 0;font-size:15px;font-weight:bold;color:#14231d;">Feature two</p>
<p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Add the second benefit here.</p></div></td>
<td class="col" width="33%" valign="top" style="width:33%;padding:0 8px;font-family:${A};">
<div style="border-top:4px solid #0a3b2b;background:#e8f4f3;padding:18px 14px;">
<p style="margin:0 0 6px 0;font-family:${G};font-size:26px;color:#0a3b2b;">03</p>
<p style="margin:0 0 6px 0;font-size:15px;font-weight:bold;color:#14231d;">Feature three</p>
<p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Add the third benefit here.</p></div></td>
</tr></table></td></tr>
<tr><td class="pad" align="center" style="padding:4px 32px 40px 32px;font-family:${A};">
<p style="margin:0 0 16px 0;font-size:15px;line-height:23px;color:#14231d;">Questions about your testing needs? Reply to this email and our team will help.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td>${btn('Talk to our team')}</td></tr></table>
</td></tr>`,
)

const labAtAGlance = shell(
  'Lab at a glance',
  'Key figures from Envirocare Labs, shared with {{Client name}}.',
  `<tr><td class="pad" align="center" bgcolor="#0a3b2b" style="background:#0a3b2b;padding:36px 40px 30px 40px;font-family:${A};">
<p style="margin:0 0 8px 0;font-size:12px;letter-spacing:3px;color:#7fd8b5;font-weight:bold;">ENVIROCARE LABS</p>
<h1 style="margin:0;font-family:${G};font-size:28px;line-height:36px;font-weight:normal;color:#ffffff;">Our lab at a glance</h1>
</td></tr>
<tr><td class="pad" style="padding:32px 40px 8px 40px;font-family:${A};">
<p style="margin:0 0 14px 0;font-size:16px;line-height:25px;color:#14231d;">Dear {{Client name}},</p>
<p style="margin:0;font-size:15px;line-height:24px;color:#14231d;">Here is a short snapshot of what we do for organisations like {{Company}}. Replace each placeholder figure with a verified number before sending.</p>
</td></tr>
<tr><td style="padding:24px 24px 8px 24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#e8f4f3" style="background:#e8f4f3;"><tr>
<td class="col" width="33%" align="center" valign="top" style="width:33%;padding:26px 8px;font-family:${A};">
<p style="margin:0;font-family:${G};font-size:46px;line-height:50px;color:#0d6e4a;">00</p>
<p style="margin:6px 0 0 0;font-size:12px;letter-spacing:1px;color:#61736b;font-weight:bold;">ADD A KEY FIGURE</p></td>
<td class="col" width="33%" align="center" valign="top" style="width:33%;padding:26px 8px;border-left:1px solid #c5dfdb;font-family:${A};">
<p style="margin:0;font-family:${G};font-size:46px;line-height:50px;color:#0e9aa7;">00</p>
<p style="margin:6px 0 0 0;font-size:12px;letter-spacing:1px;color:#61736b;font-weight:bold;">ADD A KEY FIGURE</p></td>
<td class="col" width="33%" align="center" valign="top" style="width:33%;padding:26px 8px;border-left:1px solid #c5dfdb;font-family:${A};">
<p style="margin:0;font-family:${G};font-size:46px;line-height:50px;color:#0a3b2b;">00</p>
<p style="margin:6px 0 0 0;font-size:12px;letter-spacing:1px;color:#61736b;font-weight:bold;">ADD A KEY FIGURE</p></td>
</tr></table></td></tr>
<tr><td class="pad" style="padding:20px 40px 12px 40px;font-family:${A};">
<p style="margin:0;font-size:15px;line-height:24px;color:#14231d;">Add one or two lines on what these figures mean for {{Company}}.</p>
</td></tr>
<tr><td class="pad" style="padding:12px 40px 40px 40px;">${btn('See our services', '#0f9d6a')}</td></tr>`,
)

const quoteInThreeSteps = shell(
  'Request a quote',
  'Three simple steps to get your testing started, {{Client name}}.',
  `<tr><td class="pad" bgcolor="#0e9aa7" style="background:#0e9aa7;padding:40px 40px 36px 40px;font-family:${A};">
<h1 style="margin:0 0 10px 0;font-family:${G};font-size:30px;line-height:38px;font-weight:normal;color:#ffffff;">Get a quote in three steps</h1>
<p style="margin:0;font-size:16px;line-height:24px;color:#e3f6f7;">Hello {{Client name}}, here is how {{Company}} can start with us.</p>
</td></tr>
<tr><td class="pad" style="padding:32px 40px 8px 40px;font-family:${A};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td width="64" valign="top" style="width:64px;font-family:${G};font-size:44px;line-height:48px;color:#0f9d6a;">1</td>
<td valign="top" style="padding-bottom:22px;font-family:${A};"><p style="margin:0 0 4px 0;font-size:16px;font-weight:bold;color:#0a3b2b;">Tell us what you need</p>
<p style="margin:0;font-size:14px;line-height:22px;color:#61736b;">Describe the samples and parameters. Add the key details here.</p></td></tr>
<tr><td width="64" valign="top" style="width:64px;font-family:${G};font-size:44px;line-height:48px;color:#0e9aa7;border-top:1px solid #d6e8e5;">2</td>
<td valign="top" style="padding:12px 0 22px 0;border-top:1px solid #d6e8e5;font-family:${A};"><p style="margin:0 0 4px 0;font-size:16px;font-weight:bold;color:#0a3b2b;">Review our proposal</p>
<p style="margin:0;font-size:14px;line-height:22px;color:#61736b;">We share scope and timelines for your approval. Add the key detail here.</p></td></tr>
<tr><td width="64" valign="top" style="width:64px;font-family:${G};font-size:44px;line-height:48px;color:#0d6e4a;border-top:1px solid #d6e8e5;">3</td>
<td valign="top" style="padding:12px 0 8px 0;border-top:1px solid #d6e8e5;font-family:${A};"><p style="margin:0 0 4px 0;font-size:16px;font-weight:bold;color:#0a3b2b;">Send your samples</p>
<p style="margin:0;font-size:14px;line-height:22px;color:#61736b;">Add sample submission or collection details here.</p></td></tr>
</table></td></tr>
<tr><td class="pad" style="padding:16px 40px 40px 40px;">${btn('Request a quote', '#0a3b2b')}</td></tr>`,
)

// ---------------------------------------------------------------------------
// NEWSLETTER
// ---------------------------------------------------------------------------

const monthlyDigest = shell(
  '{{Month}} digest',
  'Your {{Month}} update from Envirocare Labs.',
  `<tr><td class="pad" bgcolor="#0a3b2b" style="background:#0a3b2b;padding:26px 32px;font-family:${A};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="font-family:${G};font-size:20px;color:#ffffff;">Envirocare Labs</td>
<td align="right" style="font-family:${A};font-size:12px;letter-spacing:2px;color:#7fd8b5;font-weight:bold;">{{Month}} DIGEST</td>
</tr></table></td></tr>
<tr><td class="pad" style="padding:30px 32px 6px 32px;font-family:${A};">
<h1 style="margin:0 0 10px 0;font-family:${G};font-size:26px;line-height:33px;font-weight:normal;color:#14231d;">What is new this month</h1>
<p style="margin:0;font-size:15px;line-height:24px;color:#61736b;">Hello {{Client name}}, here are the stories we think {{Company}} will find useful.</p>
</td></tr>
<tr><td class="pad" style="padding:18px 24px 8px 24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="col gap" width="50%" valign="top" style="width:50%;padding:0 8px;font-family:${A};">
<div style="background:#e8f4f3;border-top:4px solid #0f9d6a;padding:20px 18px;">
<p style="margin:0 0 6px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#0d6e4a;">STORY ONE</p>
<p style="margin:0 0 8px 0;font-family:${G};font-size:18px;line-height:24px;color:#14231d;">Add the first headline</p>
<p style="margin:0 0 12px 0;font-size:13px;line-height:20px;color:#61736b;">Add a two-line summary of the story here.</p>
<a href="https://" style="font-size:13px;font-weight:bold;color:#0d6e4a;text-decoration:underline;">Read more</a></div></td>
<td class="col" width="50%" valign="top" style="width:50%;padding:0 8px;font-family:${A};">
<div style="background:#e8f4f3;border-top:4px solid #0e9aa7;padding:20px 18px;">
<p style="margin:0 0 6px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#0e9aa7;">STORY TWO</p>
<p style="margin:0 0 8px 0;font-family:${G};font-size:18px;line-height:24px;color:#14231d;">Add the second headline</p>
<p style="margin:0 0 12px 0;font-size:13px;line-height:20px;color:#61736b;">Add a two-line summary of the story here.</p>
<a href="https://" style="font-size:13px;font-weight:bold;color:#0d6e4a;text-decoration:underline;">Read more</a></div></td>
</tr><tr><td colspan="2" style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr><tr>
<td class="col gap" width="50%" valign="top" style="width:50%;padding:0 8px;font-family:${A};">
<div style="background:#e8f4f3;border-top:4px solid #0a3b2b;padding:20px 18px;">
<p style="margin:0 0 6px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#0a3b2b;">STORY THREE</p>
<p style="margin:0 0 8px 0;font-family:${G};font-size:18px;line-height:24px;color:#14231d;">Add the third headline</p>
<p style="margin:0 0 12px 0;font-size:13px;line-height:20px;color:#61736b;">Add a two-line summary of the story here.</p>
<a href="https://" style="font-size:13px;font-weight:bold;color:#0d6e4a;text-decoration:underline;">Read more</a></div></td>
<td class="col" width="50%" valign="top" style="width:50%;padding:0 8px;font-family:${A};">
<div style="background:#e8f4f3;border-top:4px solid #0f9d6a;padding:20px 18px;">
<p style="margin:0 0 6px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#0d6e4a;">STORY FOUR</p>
<p style="margin:0 0 8px 0;font-family:${G};font-size:18px;line-height:24px;color:#14231d;">Add the fourth headline</p>
<p style="margin:0 0 12px 0;font-size:13px;line-height:20px;color:#61736b;">Add a two-line summary of the story here.</p>
<a href="https://" style="font-size:13px;font-weight:bold;color:#0d6e4a;text-decoration:underline;">Read more</a></div></td>
</tr></table></td></tr>
<tr><td class="pad" style="padding:20px 32px 38px 32px;">${btn('Read the full digest')}</td></tr>`,
)

const editorialLetter = shell(
  'A note from Envirocare Labs',
  'A short note for {{Client name}} on what we are working on.',
  `<tr><td height="8" bgcolor="#0f9d6a" style="height:8px;line-height:8px;font-size:0;background:#0f9d6a;">&nbsp;</td></tr>
<tr><td class="pad" style="padding:40px 56px 8px 56px;font-family:${A};">
<p style="margin:0 0 14px 0;font-size:12px;letter-spacing:3px;font-weight:bold;color:#0d6e4a;">{{Month}} LETTER</p>
<h1 style="margin:0 0 20px 0;font-family:${G};font-size:34px;line-height:42px;font-weight:normal;color:#14231d;">Add your headline here</h1>
<div style="height:3px;width:56px;background:#0e9aa7;line-height:3px;font-size:0;">&nbsp;</div>
</td></tr>
<tr><td class="pad" style="padding:24px 56px 8px 56px;font-family:${G};">
<p style="margin:0 0 18px 0;font-size:17px;line-height:28px;color:#14231d;">Dear {{Client name}},</p>
<p style="margin:0 0 18px 0;font-size:17px;line-height:28px;color:#14231d;">Open with a warm, plain sentence. Say what this letter is about and why it matters to {{Company}}.</p>
<p style="margin:0 0 18px 0;font-size:17px;line-height:28px;color:#14231d;">Add the second paragraph here. Use short sentences and one clear idea.</p>
</td></tr>
<tr><td class="pad" style="padding:6px 56px 14px 56px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="border-left:4px solid #0f9d6a;padding:6px 0 6px 20px;font-family:${G};font-size:21px;line-height:31px;font-style:italic;color:#0d6e4a;">Add one short line worth remembering.</td>
</tr></table></td></tr>
<tr><td class="pad" style="padding:12px 56px 12px 56px;font-family:${G};">
<p style="margin:0 0 18px 0;font-size:17px;line-height:28px;color:#14231d;">Close with what you would like the reader to do next.</p>
<p style="margin:0;font-size:17px;line-height:28px;color:#14231d;">Warm regards,<br>The Envirocare Labs team</p>
</td></tr>
<tr><td class="pad" style="padding:20px 56px 44px 56px;">${btn('Continue reading', '#0a3b2b')}</td></tr>`,
  '#ffffff',
)

const scienceBrief = shell(
  'Science brief',
  'One featured story and some quick reads for {{Client name}}.',
  `<tr><td class="pad" bgcolor="#e8f4f3" style="background:#e8f4f3;padding:30px 36px 26px 36px;font-family:${A};border-bottom:3px solid #0d6e4a;">
<p style="margin:0 0 6px 0;font-size:12px;letter-spacing:3px;font-weight:bold;color:#0e9aa7;">SCIENCE BRIEF &middot; {{Month}}</p>
<h1 style="margin:0;font-family:${G};font-size:28px;line-height:35px;font-weight:normal;color:#0a3b2b;">Insights from the lab bench</h1>
</td></tr>
<tr><td class="pad" style="padding:30px 36px 10px 36px;font-family:${A};">
<p style="margin:0 0 6px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#0d6e4a;">FEATURED</p>
<h2 style="margin:0 0 10px 0;font-family:${G};font-size:23px;line-height:30px;font-weight:normal;color:#14231d;">Add the featured story title</h2>
<p style="margin:0 0 16px 0;font-size:15px;line-height:24px;color:#14231d;">Hello {{Client name}}. Add a short, clear summary of the featured story here. Keep it factual and avoid unverified claims.</p>
<a href="https://" style="font-size:14px;font-weight:bold;color:#0d6e4a;text-decoration:underline;">Read the full story</a>
</td></tr>
<tr><td class="pad" style="padding:22px 36px 6px 36px;font-family:${A};">
<p style="margin:0 0 4px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#61736b;">QUICK READS</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td width="36" valign="top" style="width:36px;padding:14px 0;border-bottom:1px solid #d6e8e5;font-family:${G};font-size:20px;color:#0f9d6a;">1</td>
<td style="padding:14px 0;border-bottom:1px solid #d6e8e5;font-family:${A};font-size:14px;line-height:21px;color:#14231d;"><b>Add a short headline.</b><br><span style="color:#61736b;">One line of context.</span></td></tr>
<tr><td width="36" valign="top" style="width:36px;padding:14px 0;border-bottom:1px solid #d6e8e5;font-family:${G};font-size:20px;color:#0e9aa7;">2</td>
<td style="padding:14px 0;border-bottom:1px solid #d6e8e5;font-family:${A};font-size:14px;line-height:21px;color:#14231d;"><b>Add a short headline.</b><br><span style="color:#61736b;">One line of context.</span></td></tr>
<tr><td width="36" valign="top" style="width:36px;padding:14px 0;font-family:${G};font-size:20px;color:#0d6e4a;">3</td>
<td style="padding:14px 0;font-family:${A};font-size:14px;line-height:21px;color:#14231d;"><b>Add a short headline.</b><br><span style="color:#61736b;">One line of context.</span></td></tr>
</table></td></tr>
<tr><td class="pad" style="padding:14px 36px 12px 36px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0d6e4a" style="background:#0d6e4a;"><tr><td style="padding:20px 22px;font-family:${A};">
<p style="margin:0 0 6px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#9fe3c6;">GOOD TO KNOW</p>
<p style="margin:0;font-size:15px;line-height:23px;color:#ffffff;">Add one helpful tip for {{Company}} here.</p></td></tr></table></td></tr>
<tr><td class="pad" style="padding:14px 36px 38px 36px;">${btn('Visit our website', '#0e9aa7')}</td></tr>`,
)

// ---------------------------------------------------------------------------
// EVENTS
// ---------------------------------------------------------------------------

const eventInvitation = shell(
  'You are invited: {{Event name}}',
  'Please join us for {{Event name}} on {{Event date}}.',
  `<tr><td class="pad" align="center" bgcolor="#0a3b2b" style="background:#0a3b2b;padding:44px 40px 38px 40px;font-family:${A};">
<p style="margin:0 0 10px 0;font-size:12px;letter-spacing:4px;font-weight:bold;color:#7fd8b5;">YOU ARE INVITED</p>
<h1 style="margin:0;font-family:${G};font-size:32px;line-height:40px;font-weight:normal;color:#ffffff;">{{Event name}}</h1>
</td></tr>
<tr><td class="pad" style="padding:32px 40px 8px 40px;font-family:${A};">
<p style="margin:0 0 14px 0;font-size:16px;line-height:25px;color:#14231d;">Dear {{Client name}},</p>
<p style="margin:0;font-size:15px;line-height:24px;color:#14231d;">We would be glad to host you and your team from {{Company}}. Add one or two lines on what the event offers.</p>
</td></tr>
<tr><td class="pad" style="padding:22px 40px 8px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#e8f4f3" style="background:#e8f4f3;"><tr>
<td class="col" width="150" align="center" valign="middle" bgcolor="#0d6e4a" style="width:150px;background:#0d6e4a;padding:24px 12px;font-family:${A};">
<p style="margin:0 0 6px 0;font-size:11px;letter-spacing:3px;font-weight:bold;color:#9fe3c6;">DATE</p>
<p style="margin:0;font-family:${G};font-size:22px;line-height:28px;color:#ffffff;">{{Event date}}</p></td>
<td class="col" valign="middle" style="padding:22px 24px;font-family:${A};">
<p style="margin:0 0 4px 0;font-size:11px;letter-spacing:3px;font-weight:bold;color:#0e9aa7;">VENUE</p>
<p style="margin:0 0 12px 0;font-size:17px;font-weight:bold;color:#14231d;">{{Venue}}</p>
<p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Add the start time and any arrival notes here.</p></td>
</tr></table></td></tr>
<tr><td class="pad" style="padding:26px 40px 12px 40px;">${btn('RSVP now', '#0f9d6a')}</td></tr>
<tr><td class="pad" style="padding:8px 40px 38px 40px;font-family:${A};">
<p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Seats are limited. Please reply by the date you add here.</p>
</td></tr>`,
)

const eventAgenda = shell(
  'Agenda: {{Event name}}',
  'The agenda for {{Event name}}, {{Event date}}, at {{Venue}}.',
  `<tr><td class="pad" bgcolor="#0e9aa7" style="background:#0e9aa7;padding:34px 36px 30px 36px;font-family:${A};">
<p style="margin:0 0 6px 0;font-size:12px;letter-spacing:3px;font-weight:bold;color:#d4f1f3;">EVENT AGENDA</p>
<h1 style="margin:0 0 10px 0;font-family:${G};font-size:28px;line-height:35px;font-weight:normal;color:#ffffff;">{{Event name}}</h1>
<p style="margin:0;font-size:14px;line-height:22px;color:#e3f6f7;">{{Event date}} &middot; {{Venue}}</p>
</td></tr>
<tr><td class="pad" style="padding:28px 36px 8px 36px;font-family:${A};">
<p style="margin:0;font-size:15px;line-height:24px;color:#14231d;">Hello {{Client name}}, here is the plan for the day. Replace the placeholder times and topics before sending.</p>
</td></tr>
<tr><td class="pad" style="padding:14px 36px 8px 36px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td width="110" valign="top" style="width:110px;padding:16px 0;border-top:1px solid #d6e8e5;font-family:${G};font-size:17px;color:#0d6e4a;">00:00</td>
<td style="padding:16px 0;border-top:1px solid #d6e8e5;font-family:${A};"><p style="margin:0 0 3px 0;font-size:15px;font-weight:bold;color:#14231d;">Registration and welcome</p><p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Add a short description.</p></td></tr>
<tr><td width="110" valign="top" style="width:110px;padding:16px 0;border-top:1px solid #d6e8e5;font-family:${G};font-size:17px;color:#0d6e4a;">00:00</td>
<td style="padding:16px 0;border-top:1px solid #d6e8e5;font-family:${A};"><p style="margin:0 0 3px 0;font-size:15px;font-weight:bold;color:#14231d;">Session one</p><p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Add the topic and speaker role.</p></td></tr>
<tr><td width="110" valign="top" style="width:110px;padding:16px 0;border-top:1px solid #d6e8e5;font-family:${G};font-size:17px;color:#0d6e4a;">00:00</td>
<td style="padding:16px 0;border-top:1px solid #d6e8e5;font-family:${A};"><p style="margin:0 0 3px 0;font-size:15px;font-weight:bold;color:#14231d;">Break</p><p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Add refreshment details.</p></td></tr>
<tr><td width="110" valign="top" style="width:110px;padding:16px 0;border-top:1px solid #d6e8e5;font-family:${G};font-size:17px;color:#0d6e4a;">00:00</td>
<td style="padding:16px 0;border-top:1px solid #d6e8e5;font-family:${A};"><p style="margin:0 0 3px 0;font-size:15px;font-weight:bold;color:#14231d;">Session two</p><p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Add the topic and speaker role.</p></td></tr>
<tr><td width="110" valign="top" style="width:110px;padding:16px 0;border-top:1px solid #d6e8e5;border-bottom:1px solid #d6e8e5;font-family:${G};font-size:17px;color:#0d6e4a;">00:00</td>
<td style="padding:16px 0;border-top:1px solid #d6e8e5;border-bottom:1px solid #d6e8e5;font-family:${A};"><p style="margin:0 0 3px 0;font-size:15px;font-weight:bold;color:#14231d;">Questions and close</p><p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Add closing notes.</p></td></tr>
</table></td></tr>
<tr><td class="pad" style="padding:20px 36px 38px 36px;">${btn('Confirm your seat', '#0a3b2b')}</td></tr>`,
)

// ---------------------------------------------------------------------------
// ANNOUNCEMENTS
// ---------------------------------------------------------------------------

const importantNotice = shell(
  'Important notice',
  'Please read: an update that may affect {{Company}}.',
  `<tr><td bgcolor="#0a3b2b" style="background:#0a3b2b;padding:14px 32px;font-family:${A};font-size:12px;letter-spacing:3px;font-weight:bold;color:#ffffff;">&#9679; IMPORTANT NOTICE</td></tr>
<tr><td class="pad" style="padding:34px 36px 12px 36px;font-family:${A};">
<h1 style="margin:0 0 14px 0;font-family:${G};font-size:28px;line-height:36px;font-weight:normal;color:#14231d;">Add the notice headline here</h1>
<p style="margin:0;font-size:15px;line-height:24px;color:#14231d;">Dear {{Client name}}, add a plain two-line summary of the update and the date it applies from.</p>
</td></tr>
<tr><td class="pad" style="padding:14px 36px 10px 36px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#e8f4f3" style="background:#e8f4f3;border-left:6px solid #0e9aa7;"><tr><td style="padding:20px 22px;font-family:${A};">
<p style="margin:0 0 4px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#0e9aa7;">WHAT IS CHANGING</p>
<p style="margin:0 0 16px 0;font-size:14px;line-height:22px;color:#14231d;">Add the key change here.</p>
<p style="margin:0 0 4px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#0e9aa7;">WHO IS AFFECTED</p>
<p style="margin:0 0 16px 0;font-size:14px;line-height:22px;color:#14231d;">Add who this applies to.</p>
<p style="margin:0 0 4px 0;font-size:11px;letter-spacing:2px;font-weight:bold;color:#0e9aa7;">WHAT YOU NEED TO DO</p>
<p style="margin:0;font-size:14px;line-height:22px;color:#14231d;">Add the action and the deadline.</p>
</td></tr></table></td></tr>
<tr><td class="pad" style="padding:18px 36px 12px 36px;">${btn('View full details', '#0d6e4a')}</td></tr>
<tr><td class="pad" style="padding:6px 36px 36px 36px;font-family:${A};">
<p style="margin:0;font-size:13px;line-height:20px;color:#61736b;">Questions? Reply to this email and we will be glad to help.</p>
</td></tr>`,
)

const thankYouFeedback = shell(
  'Thank you',
  'Thank you, {{Client name}}. We would value your feedback.',
  `<tr><td class="pad" align="center" bgcolor="#e8f4f3" style="background:#e8f4f3;padding:48px 40px 40px 40px;font-family:${A};">
<div style="width:64px;height:64px;line-height:64px;border-radius:32px;background:#0f9d6a;color:#ffffff;font-family:${G};font-size:32px;text-align:center;margin:0 auto 20px auto;">&#10003;</div>
<h1 style="margin:0 0 12px 0;font-family:${G};font-size:32px;line-height:40px;font-weight:normal;color:#0a3b2b;">Thank you, {{Client name}}</h1>
<p style="margin:0;font-size:16px;line-height:25px;color:#61736b;">We appreciate {{Company}} choosing Envirocare Labs.</p>
</td></tr>
<tr><td class="pad" style="padding:32px 48px 8px 48px;font-family:${A};">
<p style="margin:0 0 16px 0;font-size:15px;line-height:25px;color:#14231d;">Add a short, sincere note here about the recent work or visit.</p>
<p style="margin:0;font-size:15px;line-height:25px;color:#14231d;">Your feedback helps us improve. It takes only a couple of minutes.</p>
</td></tr>
<tr><td class="pad" align="center" style="padding:18px 48px 8px 48px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
<td align="center" style="padding:0 5px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" width="44" height="44" bgcolor="#e8f4f3" style="width:44px;height:44px;background:#e8f4f3;border:1px solid #0d6e4a;border-radius:22px;font-family:${G};font-size:18px;color:#0d6e4a;">1</td></tr></table></td>
<td align="center" style="padding:0 5px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" width="44" height="44" bgcolor="#e8f4f3" style="width:44px;height:44px;background:#e8f4f3;border:1px solid #0d6e4a;border-radius:22px;font-family:${G};font-size:18px;color:#0d6e4a;">2</td></tr></table></td>
<td align="center" style="padding:0 5px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" width="44" height="44" bgcolor="#e8f4f3" style="width:44px;height:44px;background:#e8f4f3;border:1px solid #0d6e4a;border-radius:22px;font-family:${G};font-size:18px;color:#0d6e4a;">3</td></tr></table></td>
<td align="center" style="padding:0 5px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" width="44" height="44" bgcolor="#e8f4f3" style="width:44px;height:44px;background:#e8f4f3;border:1px solid #0d6e4a;border-radius:22px;font-family:${G};font-size:18px;color:#0d6e4a;">4</td></tr></table></td>
<td align="center" style="padding:0 5px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" width="44" height="44" bgcolor="#e8f4f3" style="width:44px;height:44px;background:#e8f4f3;border:1px solid #0d6e4a;border-radius:22px;font-family:${G};font-size:18px;color:#0d6e4a;">5</td></tr></table></td>
</tr></table>
<p style="margin:10px 0 0 0;font-family:${A};font-size:12px;color:#61736b;">1 = needs improvement &nbsp;&middot;&nbsp; 5 = excellent</p>
</td></tr>
<tr><td class="pad" align="center" style="padding:22px 48px 44px 48px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td>${btn('Share your feedback', '#0d6e4a')}</td></tr></table>
</td></tr>`,
)

// ---------------------------------------------------------------------------

export const PREDESIGNED: Predesigned[] = [
  {
    key: 'service-spotlight',
    name: 'Service Spotlight',
    category: 'Marketing',
    subject: 'Testing you can rely on, {{Client name}}',
    blurb: 'Green hero band with three feature columns and a call to action.',
    html: serviceSpotlight,
  },
  {
    key: 'lab-at-a-glance',
    name: 'Lab at a Glance',
    category: 'Marketing',
    subject: 'Envirocare Labs at a glance, {{Client name}}',
    blurb: 'Big-number stats strip for sharing key lab figures.',
    html: labAtAGlance,
  },
  {
    key: 'quote-in-three-steps',
    name: 'Quote in Three Steps',
    category: 'Marketing',
    subject: 'Get a testing quote in three steps, {{Client name}}',
    blurb: 'Teal hero with a numbered three-step process.',
    html: quoteInThreeSteps,
  },
  {
    key: 'monthly-digest',
    name: 'Monthly Digest',
    category: 'Newsletter',
    subject: '{{Month}} digest from Envirocare Labs',
    blurb: 'Two-column article cards for a regular monthly roundup.',
    html: monthlyDigest,
  },
  {
    key: 'editorial-letter',
    name: 'Editorial Letter',
    category: 'Newsletter',
    subject: 'A note from Envirocare Labs for {{Client name}}',
    blurb: 'Single-column serif letter with a pull quote.',
    html: editorialLetter,
  },
  {
    key: 'science-brief',
    name: 'Science Brief',
    category: 'Newsletter',
    subject: 'Science brief, {{Month}}: insights from the lab',
    blurb: 'One featured story, numbered quick reads and a tip panel.',
    html: scienceBrief,
  },
  {
    key: 'event-invitation',
    name: 'Event Invitation',
    category: 'Events',
    subject: 'You are invited: {{Event name}}',
    blurb: 'Invitation with a date block, venue details and RSVP button.',
    html: eventInvitation,
  },
  {
    key: 'event-agenda',
    name: 'Event Agenda',
    category: 'Events',
    subject: 'Agenda for {{Event name}}, {{Event date}}',
    blurb: 'Time-led agenda list for a workshop or seminar.',
    html: eventAgenda,
  },
  {
    key: 'important-notice',
    name: 'Important Notice',
    category: 'Announcements',
    subject: 'Important notice for {{Company}}',
    blurb: 'Alert-style notice with what, who and action sections.',
    html: importantNotice,
  },
  {
    key: 'thank-you-feedback',
    name: 'Thank You Feedback',
    category: 'Announcements',
    subject: 'Thank you, {{Client name}}. We value your feedback',
    blurb: 'Warm thank-you with a simple 1 to 5 feedback prompt.',
    html: thankYouFeedback,
  },
]
