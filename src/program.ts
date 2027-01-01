import { parse } from 'yaml'

export const lessonIds = [
  'channels',
  'messages',
  'pings',
  'dms',
  'threads',
  'reactions',
  'search',
  'notifications',
  'huddles',
  'leave-channel',
  'safety',
] as const

export type LessonId = (typeof lessonIds)[number]

export interface LessonCopy {
  title: string
  body: string
  task: string
}

// Reviewed human-authored copy from PR #1, with huddle and leave-channel copy supplied by the user.
// Program configs may override any lesson.
export const defaultLessonCopy: Record<LessonId, LessonCopy> = {
  channels: {
    title: 'Slack uses channels',
    body: 'The Hack Club Slack is split into channels. Each channel is specific to a different topic, just like the channels on a TV.',
    task: 'Open the sidebar, and then choose #stardance.'
  },
  messages: {
    title: 'Send your first message',
    body: 'Messages in public channels can be seen by everyone there. Be specific, kind, and give people enough context to respond.',
    task: 'Introduce yourself in #stardance.',
  },
  threads: {
    title: 'Replies belong in threads',
    body: 'A thread keeps responses attached to the original message, so the channel stays easy to scan.',
    task: 'Open Nova’s thread and send a reply.'
  },
  reactions: {
    title: 'Reactions say a lot without noise',
    body: 'Reactions are a great way to communicate without adding more messages, and the Hack Club slack has plenty of custom emojis to react with!',
    task: 'Add a ⭐ reaction to a project update.',
  },
  pings: {
    title: 'Ping only when necessary',
    body: 'Choosing someone from the @ menu sends them a notification. Ping a person when they need to see the message!',
    task: 'Use the @ button to choose Nova, then send them a helpful message.',
  },
  dms: {
    title: 'Send Christian a direct message',
    body: 'DMs are private conversations between the people included. They’re useful for personal details or a quick one-to-one question.',
    task: 'Use Search Hack Club to find Christian and open their account.',
  },
  search: {
    title: 'Search before asking again',
    body: 'The Slack has a lot of messages, a lot of them are answers to questions you may have, so you shouold always use the search feature to make sure your question hasn\'t been answered already.',
    task: 'Search for “hardware help”.',
  },
  notifications: {
    title: 'Make notifications work for you',
    body: 'Busy channels move fast. Setting your notifications to “Mentions & DMs” keeps important pings while letting you catch up on channels when you choose!',
    task: 'Set notifications to “Mentions & DMs”.',
  },
  huddles: {
    title: 'Join a huddle',
    body: 'A huddle is a voice call where you can speak with other people. You don’t have to turn on your camera or even speak; there is a huddle chat.',
    task: 'Click the headphones icon at the top of the conversation.',
  },
  'leave-channel': {
    title: 'How to leave a channel',
    body: 'Don’t want to be pinged or be in a channel? Well, here’s how to leave it.',
    task: 'Right-click #{{practice_channel}} → Leave channel',
  },
  safety: {
    title: 'Know what to do when something feels wrong',
    body: 'Hack Club holds everyone to a high standard. Don’t engage with harassment or share private information.',
    task: 'Choose the safest response to finish your training.',
  },
}

export interface SimulatedPerson {
  name: string
  username: string
  color: string
  avatar?: string
}

export const workspaceMembers: SimulatedPerson[] = [
  { name: 'Nova', username: 'nova', color: '#3f88c5' },
  { name: 'Christian', username: 'christian', color: '#ec3750' },
  { name: 'Mika', username: 'mika', color: '#ef8354' },
  { name: 'Jules', username: 'jules', color: '#2f9e72' },
  { name: 'Priya', username: 'priya', color: '#9c6ade' },
]

export interface ShroudPromptCopy {
  intro: string
  anonymousOption: string
  anonymousOptionHint: string
  submit: string
  cancel: string
  submitted: string
  submittedAnonymously: string
  forwarded: string
  cancelled: string
  cancelledConfirmation: string
}

export interface SafetyReportConfig {
  spam: { from: SimulatedPerson & { app?: boolean }; message: string; time?: string }
  moderator: SimulatedPerson & { greeting?: string; prompt: ShroudPromptCopy }
  steps: { notice: LessonCopy; find: LessonCopy; submit: LessonCopy }
}

export const safetyReportSteps = ['notice', 'find', 'submit'] as const

export const defaultSafetyReport: SafetyReportConfig = {
  spam: {
    from: {
      name: 'Jan adultman',
      username: 'jan-adultman',
      color: '#8a8f98',
      avatar: 'J',
    },
    message: "You're stinky and ugly!",
    time: '10:12 AM',
  },
  moderator: {
    name: 'shroud',
    username: 'shroud',
    color: '#ec3750',
    avatar: '/people/shroud.jpg',
    prompt: {
      intro: 'Ready to send this report to FD. It\'ll be sent anonymously unless you check the box below.',
      anonymousOption: 'Include my username',
      anonymousOptionHint: 'FD will see who filed this report. Leave unchecked to stay anonymous.',
      submit: 'Submit',
      cancel: 'Cancel',
      submitted: 'This report has been submitted. We\'ve received your report and should get back to you within a couple hours.',
      submittedAnonymously: 'This report has been submitted anonymously. We\'ve received your report and should get back to you within a couple hours.',
      forwarded: 'Message content forwarded. Any replies to the forwarded message will be sent back to you as a threaded reply. If you wish to add additional context, reply in the thread.',
      cancelled: 'This report has been cancelled.',
      cancelledConfirmation: 'Report has been cancelled successfully.',
    },
  },
  steps: {
    notice: {
      title: 'Oh, looks like you got a DM!',
      body: "Let’s check it out!",
      task: 'Click on it!',
    },
    find: {
      title: 'Messages like this aren’t allowed on the Slack',
      body: 'Let’s report it to the Fire Department, who are in charge of keeping the Slack a nice place.',
      task: 'Forward this message to @shroud.',
    },
    submit: {
      title: 'Anonymous, or with your name on it?',
      body: 'You can choose to include your username in the report, or keep it anonymous. Either way, the Fire Department will follow up with you in a thread on your DM.',
      task: 'Open the thread and hit Submit.',
    },
  },
}

export function assetUrl(path: string) {
  return path.startsWith('/') ? `${import.meta.env.BASE_URL}${path.slice(1)}` : path
}

export type SafetyReportPhase = (typeof safetyReportSteps)[number]

export function resolveLessons(configured: LessonId[]) {
  return [...new Set(configured)]
}

export interface ChannelSection {
  label: string
  channels: string[]
}

export interface ProgramConfig {
  program: {
    name: string
    slug: string
    color: string
    logo: string
    tagline: string
  }
  training: { lessons: LessonId[]; channel_target: string; practice_channel: string; dm_recipient?: string }
  channels: { default: ChannelSection[]; recommended: string[]; read_only?: string[] }
  copy?: { welcome?: string; lessons?: Partial<Record<LessonId, LessonCopy>> }
  support?: {
    channel: string
    discussion_channel: string
    bot_name: string
    acknowledgement: string
    faq_title: string
    faq_intro: string
    faq: { question: string; answer: string }[]
  }
  completion: { auth_url: string; entry_channel: string; return_origins: string[] }
  /** Custom emoji the channel details use, by name. */
  emoji?: Record<string, string>
  /** Channel header details as the real workspace shows them. */
  channel_details?: Record<string, ChannelDetails>
}

export interface ChannelTab {
  view: string
  title: string
  /** A custom or standard emoji name drawn in place of the tab's icon. */
  emoji?: string
  icon?: 'files' | 'pins' | 'folder' | 'canvas'
}

export interface ChannelDetails {
  members?: number
  topic?: string
  purpose?: string
  tabs?: ChannelTab[]
}

export function getDefaultChannels(config: ProgramConfig) {
  return config.channels.default.flatMap((section) => section.channels)
}

export function getProgramSlug(pathname: string, basePath = '/') {
  const relativePath = pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname
  const parts = relativePath.split('/').filter(Boolean)
  const stepIndex = parts.indexOf('step')
  return (stepIndex < 0 ? parts : parts.slice(0, stepIndex)).at(-1) || 'slack'
}

export function getProgramStep(pathname: string) {
  const parts = pathname.split('/').filter(Boolean)
  const stepIndex = parts.indexOf('step')
  if (stepIndex < 0) return null
  if (parts.length !== stepIndex + 2) throw new Error('Invalid step URL')
  const step = parts[stepIndex + 1]
  return step.startsWith('search+') ? 'search' : step.startsWith('leave-channel+') ? 'leave-channel' : step
}

export function getStepChannel(currentUrl: string) {
  const url = new URL(currentUrl)
  const step = url.pathname.split('/').filter(Boolean).at(-1) ?? ''
  const lesson = getProgramStep(url.pathname)
  if ((lesson !== 'search' && lesson !== 'leave-channel') || !step.startsWith(`${lesson}+`)) return null
  const channel = decodeURIComponent(step.slice(`${lesson}+`.length) || url.hash).replace(/^#/, '')
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(channel)) throw new Error('Invalid step channel')
  return channel
}

export function getCompletionUrl(config: ProgramConfig, currentUrl: string) {
  const current = new URL(currentUrl)
  const returnTo = current.searchParams.get('return_to')
  if (!returnTo) return config.completion.auth_url

  try {
    const target = new URL(returnTo, current.origin)
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return config.completion.auth_url
    if (target.origin !== current.origin && !config.completion.return_origins.includes(target.origin)) {
      return config.completion.auth_url
    }
    target.searchParams.set('onboarding', 'complete')
    target.searchParams.set('program', config.program.slug)
    return target.toString()
  } catch {
    return config.completion.auth_url
  }
}

const lessonCopyFields: (keyof LessonCopy)[] = ['title', 'body', 'task']

function isLessonCopy(value: unknown): value is LessonCopy {
  const copy = value as LessonCopy | undefined
  return Boolean(copy) && lessonCopyFields.every((field) => typeof copy![field] === 'string' && copy![field].trim())
}

function isFilledString(value: unknown) {
  return typeof value === 'string' && Boolean(value.trim())
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function isReadOnlyChannel(config: ProgramConfig, channel: string) {
  return config.channels.read_only?.includes(channel) ?? (channel === 'announcements'
    || channel === 'happenings'
    || channel === 'news-wire'
    || channel.includes('bulletin')
    || channel.includes('community-announcements'))
}

export function validateProgram(value: unknown): ProgramConfig {
  if (!value || typeof value !== 'object') throw new Error('Program config must be an object')
  const config = value as ProgramConfig
  if (!config.program?.name || !config.program.slug || !config.program.color || !config.program.logo || !config.program.tagline) {
    throw new Error('Program name, slug, color, logo, and tagline are required')
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(config.program.slug)) {
    throw new Error('Program slug must use lowercase letters, numbers, and hyphens')
  }
  if (!/^#[0-9a-f]{6}$/i.test(config.program.color)) {
    throw new Error('Program color must be a six-digit hex color')
  }
  if (!Array.isArray(config.training?.lessons)) {
    throw new Error('Training lessons must be an array')
  }
  if (config.training.lessons.length === 0) {
    throw new Error('At least one training lesson is required')
  }
  if (config.training.lessons.some((lesson) => !lessonIds.includes(lesson))) {
    throw new Error('Program config contains an unknown lesson')
  }
  config.training.lessons = resolveLessons(config.training.lessons)
  if (!config.training.channel_target || !config.training.practice_channel) {
    throw new Error('Training channel target and practice channel are required')
  }
  if (config.training.dm_recipient !== undefined && !workspaceMembers.some((member) => member.name === config.training.dm_recipient)) {
    throw new Error('The DM recipient must be a workspace member')
  }
  if (!Array.isArray(config.channels?.default) || config.channels.default.length === 0) {
    throw new Error('At least one default channel section is required')
  }
  if (config.channels.default.some((section) => !section.label || !Array.isArray(section.channels) || section.channels.length === 0)) {
    throw new Error('Every default channel section needs a label and at least one channel')
  }
  if (!Array.isArray(config.channels.recommended)) {
    throw new Error('Recommended channels must be an array')
  }
  if (config.channels.default.some((section) => section.channels.some((channel) => typeof channel !== 'string' || !channel.trim())) || config.channels.recommended.some((channel) => typeof channel !== 'string' || !channel.trim())) {
    throw new Error('Channel names must be non-empty strings')
  }
  if (config.channels.read_only && (!Array.isArray(config.channels.read_only) || config.channels.read_only.some((channel) => !getDefaultChannels(config).includes(channel)))) {
    throw new Error('Read-only channels must be included in the default channels')
  }
  if (config.training.lessons.some((lesson) => lesson === 'messages' || lesson === 'pings') && isReadOnlyChannel(config, config.training.practice_channel)) {
    throw new Error('The practice channel must allow posting for Messages and Pings lessons')
  }
  if (config.copy?.lessons) {
    for (const [lesson, copy] of Object.entries(config.copy.lessons)) {
      if (!lessonIds.includes(lesson as LessonId) || !isLessonCopy(copy)) {
        throw new Error('Every lesson copy override needs title, body, and task text')
      }
    }
  }
  if (config.support) {
    if (!getDefaultChannels(config).includes(config.support.channel) || !getDefaultChannels(config).includes(config.support.discussion_channel)) {
      throw new Error('Support and discussion channels must be included in the default channels')
    }
    if (!config.support.bot_name || !config.support.acknowledgement || !config.support.faq_title || !config.support.faq_intro || !Array.isArray(config.support.faq)) {
      throw new Error('Support configuration needs human-written bot and FAQ text')
    }
    if (config.support.faq.some((item) => !item.question?.trim() || !item.answer?.trim())) {
      throw new Error('Every support FAQ item needs a question and answer')
    }
  }
  if (config.emoji !== undefined && (typeof config.emoji !== 'object' || Object.values(config.emoji).some((url) => typeof url !== 'string' || !isHttpUrl(url)))) {
    throw new Error('Custom emoji must map names to HTTP or HTTPS URLs')
  }
  if (config.channel_details !== undefined) {
    if (typeof config.channel_details !== 'object' || config.channel_details === null) throw new Error('Channel details must be an object')
    for (const details of Object.values(config.channel_details)) {
      if (details.members !== undefined && (!Number.isInteger(details.members) || details.members < 0)) throw new Error('Channel member counts must be whole numbers')
      if (details.tabs !== undefined && (!Array.isArray(details.tabs) || details.tabs.some((tab) => !tab?.view || !tab.title))) throw new Error('Every channel tab needs a view and a title')
    }
  }
  if (!config.completion?.auth_url || !config.completion.entry_channel) {
    throw new Error('Completion auth URL and entry channel are required')
  }
  if (!isHttpUrl(config.completion.auth_url)) {
    throw new Error('Completion auth URL must be an HTTP or HTTPS URL')
  }
  if (!Array.isArray(config.completion.return_origins)) {
    throw new Error('Completion return origins must be an array')
  }
  if (config.completion.return_origins.some((origin) => typeof origin !== 'string' || !isHttpUrl(origin) || new URL(origin).origin !== origin)) {
    throw new Error('Completion return origins must be HTTP or HTTPS origins without paths')
  }
  if (!getDefaultChannels(config).includes(config.completion.entry_channel)) {
    throw new Error('The entry channel must be one of the default channels')
  }
  if (!getDefaultChannels(config).includes(config.training.channel_target) || !getDefaultChannels(config).includes(config.training.practice_channel)) {
    throw new Error('Training channels must be included in the default channels')
  }
  return config
}

export async function loadProgram(slug: string): Promise<ProgramConfig> {
  const response = await fetch(`${import.meta.env.BASE_URL}programs/${slug}/config.yaml`)
  if (!response.ok) throw new Error(`No onboarding program named “${slug}” was found.`)
  const config = validateProgram(parse(await response.text()))
  if (config.program.logo.startsWith('/')) {
    config.program.logo = `${import.meta.env.BASE_URL}${config.program.logo.slice(1)}`
  }
  return config
}
