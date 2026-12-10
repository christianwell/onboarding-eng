import { FormEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, SyntheticEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Folder,
  EllipsisVertical,
  CircleHelp,
  Clock3,
  Code,
  FileText,
  Forward,
  Hash,
  Headphones,
  House,
  Link,
  List,
  ListFilter,
  ListOrdered,
  Menu,
  MessageCircle,
  MessagesSquare,
  Mic,
  Moon,
  MoreHorizontal,
  Plus,
  Quote,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SmilePlus,
  Sparkles,
  SquareCode,
  SquarePen,
  Star,
  Sun,
  UserRound,
  Video,
  X,
  Directories,
  Drafts,
  Later,
  RailDMs,
  RailFiles,
  SidebarThreads,
} from './SlackIcons'
// The Hack Club guide overlay keeps its own icons; the Slack UI uses Slack's.
import { Check as GuideCheck, ChevronDown as GuideChevronDown, ChevronRight as GuideChevronRight } from 'lucide-react'
import confetti from 'canvas-confetti'
import NumberFlow from '@number-flow/react'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import { createOnboardingTracker } from './analytics'
import ForwardMessage from './ForwardMessage'
import Huddle from './Huddle'
import { assetUrl, defaultLessonCopy, defaultSafetyReport, getCompletionUrl, getDefaultChannels, getProgramSlug, getProgramStep, getStepChannel, isReadOnlyChannel, lessonIds, LessonId, loadProgram, ProgramConfig, SafetyReportPhase, SimulatedPerson, validateProgram, workspaceMembers } from './program'

type Message = {
  id: number
  author: string
  avatar: string
  color: string
  time: string
  body: string
  forwarded?: Message
  reactions?: number
  replies?: number
  bot?: boolean
  pinned?: boolean
  avatarUrl?: string
  checkmark?: boolean
  ephemeral?: boolean
  reactionEmoji?: string
  extraReactions?: { emoji: string; count: number }[]
  attachment?: {
    eyebrow: string
    title: string
    description: string
    url?: string
  }
}

type OverlayRect = { left: number; top: number; width: number; height: number }
type ChannelView = 'messages' | 'guide' | 'discover' | 'whats-on' | 'support' | 'faq' | 'files' | 'pins' | (string & {})
type ChannelTabItem = { view: ChannelView; label: string; icon?: 'messages' | 'files' | 'pins' | 'folder' | 'canvas'; emoji?: string }

// Standard emoji used in channel topics, by Slack's short name.
const standardEmoji: Record<string, string> = {
  thread: '🧵', camera: '📷', computer: '💻', house: '🏠', sparkling_heart: '💖', pushpin: '📌', fallen_leaf: '🍂', smile: '😄',
}

// Slack text with :emoji: drawn as images (custom) or characters (standard) and
// #channel references in link colour, the way the channel header draws a topic.
function SlackText({ text, emoji }: { text: string; emoji?: Record<string, string> }) {
  return <>{text.split(/(:[a-z0-9_+-]+:|#[a-z0-9_-]+)/g).map((part, index) => {
    if (part.startsWith('#') && part.length > 1) return <span className="channel-ref" key={index}>{part}</span>
    const name = /^:([a-z0-9_+-]+):$/.exec(part)?.[1]
    if (!name) return part
    if (emoji?.[name]) return <img className="slack-emoji" key={index} src={emoji[name]} alt={part} title={part} />
    return standardEmoji[name] ? <span className="slack-emoji-char" key={index} title={part}>{standardEmoji[name]}</span> : part
  })}</>
}
type WorkspaceMember = SimulatedPerson
type SearchSuggestion = { type: 'channel'; name: string } | { type: 'member'; member: WorkspaceMember }

function fuzzyScore(value: string, query: string) {
  const candidate = value.toLowerCase().replace(/[^a-z0-9]/g, '')
  const needle = query.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!needle) return 0
  const exactIndex = candidate.indexOf(needle)
  if (exactIndex !== -1) return exactIndex * 2 + candidate.length - needle.length

  let candidateIndex = 0
  let gapScore = 0
  for (const character of needle) {
    const foundAt = candidate.indexOf(character, candidateIndex)
    if (foundAt === -1) return null
    gapScore += foundAt - candidateIndex
    candidateIndex = foundAt + 1
  }
  return 20 + gapScore + candidate.length - needle.length
}

function rankMatches<T>(items: T[], label: (item: T) => string, query: string, limit: number) {
  const terms = query.trim().split(/\s+/).filter(Boolean)
  return items.map((item, index) => {
    const scores = (terms.length ? terms : ['']).map((term) => fuzzyScore(label(item), term)).filter((score): score is number => score !== null)
    return { item, index, score: scores.length ? Math.min(...scores) : null }
  }).filter((match): match is { item: T; index: number; score: number } => match.score !== null)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .slice(0, limit)
    .map(({ item }) => item)
}

function getMentionToken(value: string, caret: number) {
  const beforeCaret = value.slice(0, caret)
  const match = beforeCaret.match(/(?:^|\s)@([a-z0-9_-]*)$/i)
  if (!match || match.index === undefined) return null
  return { query: match[1], start: match.index + (match[0].startsWith('@') ? 0 : 1) }
}

const guideAssets = {
  flag: 'https://assets.hackclub.com/flag-standalone-bw.svg',
  mascot: 'https://raw.githubusercontent.com/christianwell/welcome-to-slack/main/assets/orpheus-wink.png',
}

function makeInitialMessages(config: ProgramConfig): Message[] {
  return [{
    id: 1,
    author: 'Orbit',
    avatar: 'O',
    color: '#e95d8f',
    time: '9:41 AM',
    body: `Welcome! This is the place for ${config.program.name} questions and discussions. What are you planning to build?`,
    bot: true,
  },
  {
    id: 2,
    author: 'Nova',
    avatar: 'N',
    color: '#3f88c5',
    time: '9:44 AM',
    body: 'I just shipped the first screen of my constellation game! The stars literally connect when you move your cursor. Still figuring out sound effects...',
    reactions: 3,
    replies: 2,
  },
  {
    id: 3,
    author: 'Mika',
    avatar: 'M',
    color: '#ef8354',
    time: '9:47 AM',
    body: 'That sounds so cool! I’m working on a plant-watering sensor. Can I get some feedback on it?',
  },
  {
    id: 4,
    author: 'Jules',
    avatar: 'J',
    color: '#2f9e72',
    time: '9:52 AM',
    body: 'Tiny progress update: my weather display finally pulls live data. Next up is making the enclosure in CAD!',
    reactions: 2,
  },
  {
    id: 5,
    author: 'Priya',
    avatar: 'P',
    color: '#9c6ade',
    time: '9:55 AM',
    body: 'Does anyone want to start a new project together? There\'s this one game idea that I really want to try, but I need help with the graphics.',
  },
  {
    id: 6,
    author: 'Orbit',
    avatar: 'O',
    color: '#e95d8f',
    time: '10:01 AM',
    body: 'What is everyone working on? I’m curious to see what you’re building and how it’s going!',
    bot: true,
  }]
}

function makeChannelMessages(config: ProgramConfig, channel: string): Message[] {
  if (channel === config.training.practice_channel || channel === config.completion.entry_channel) {
    return makeInitialMessages(config)
  }
  return []
}

function resolveProgramCopy(value: string, config: ProgramConfig) {
  return value
    .replaceAll('{{program}}', config.program.name)
    .replaceAll('{{channel_target}}', config.training.channel_target)
    .replaceAll('{{practice_channel}}', config.training.practice_channel)
    .replaceAll('Stardance', config.program.name)
}

function makeDirectMessages(name = 'Christian', config: ProgramConfig | null = null): Message[] {
  const report = config ? defaultSafetyReport : null
  if (report && name === report.spam.from.name) {
    return [{
      id: 102,
      author: name,
      avatar: name[0],
      color: report.spam.from.color,
      avatarUrl: report.spam.from.avatar && assetUrl(report.spam.from.avatar),
      time: report.spam.time ?? '10:12 AM',
      body: report.spam.message,
      bot: report.spam.from.app,
    }]
  }
  if (report && name === report.moderator.name) {
    return report.moderator.greeting ? [{
      id: 103,
      author: name,
      avatar: name[0],
      color: report.moderator.color,
      avatarUrl: report.moderator.avatar && assetUrl(report.moderator.avatar),
      time: '10:14 AM',
      body: report.moderator.greeting,
    }] : []
  }
  return [{
    id: 101,
    author: name,
    avatar: name[0],
    color: '#ec3750',
    time: '10:04 AM',
    body: name === 'Christian' ? 'Welcome to the community of Hack Club!!' : `Hey! It’s ${name}`,
  }]
}

const hackClubPalette = ['#ff8c37', '#f1c40f', '#33d6a6', '#338eda', '#a633d6']
// The completion screen hands off to Hack Club Auth on this timer, so the
// fireworks are scaled to the window the modal is actually on screen for.
const completionDelay = 2500

function randomInRange(min: number, max: number) {
  return Math.random() * (max - min) + min
}

// Shells bursting in from both sides, thinning out as the handoff approaches.
function fireCompletionFireworks(programColor: string) {
  const end = Date.now() + completionDelay
  const defaults = {
    startVelocity: 30,
    spread: 360,
    ticks: 60,
    zIndex: 120,
    disableForReducedMotion: true,
    colors: [programColor, ...hackClubPalette],
  }
  const interval = window.setInterval(() => {
    const timeLeft = end - Date.now()
    if (timeLeft <= 0) return window.clearInterval(interval)
    const particleCount = 50 * (timeLeft / completionDelay)
    confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 } })
    confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 } })
  }, 250)
  return () => window.clearInterval(interval)
}

// Two cannons angled in from the lower corners, in the Hack Club palette.
function fireMissionConfetti(programColor: string) {
  const shared = {
    particleCount: 60,
    spread: 62,
    startVelocity: 48,
    ticks: 240,
    zIndex: 120,
    disableForReducedMotion: true,
    colors: [programColor, ...hackClubPalette],
  }
  confetti({ ...shared, angle: 60, origin: { x: 0, y: 0.7 } })
  confetti({ ...shared, angle: 120, origin: { x: 1, y: 0.7 } })
}

const guideSpring = { type: 'spring' as const, visualDuration: 0.3, bounce: 0 }
// The highlight box wants a quick snap, not a long settle.
const spotlightSpring = { type: 'spring' as const, visualDuration: 0.36, bounce: 0.2 }
const minimumBootMs = 480

function BootScreen({ standalone }: { standalone: boolean }) {
  return <>
    {standalone ? <Hash size={30} color="white" aria-hidden="true" /> : <img src={guideAssets.flag} alt="Hack Club" />}
    <div className="spinner" />
  </>
}

type Theme = 'light' | 'dark'

// Slack's own appearance default is Light, not "follow the OS".
function readStoredTheme(): Theme {
  return localStorage.getItem('onboarding:theme') === 'dark' ? 'dark' : 'light'
}

// Slack renders @people and #channels as inline blue chips rather than plain text.
const mentionPattern = /(@[A-Za-z][A-Za-z0-9._-]*|#[a-z0-9][a-z0-9-]*)/g
// Kept separate and non-global: `test` on a /g regex carries lastIndex between calls.
const isMentionToken = /^(@[A-Za-z]|#[a-z0-9])/

function renderMessageBody(body: string) {
  return body.split(mentionPattern).map((part, index) => (
    isMentionToken.test(part)
      ? <span className="mrkdwn-mention" key={index}>{part}</span>
      : part
  ))
}

function hideBrokenImage(event: SyntheticEvent<HTMLImageElement>) {
  event.currentTarget.hidden = true
}

function Avatar({ message }: { message: Message }) {
  return <div className="avatar" style={{ background: message.color }}>
    {message.avatar}
    {message.avatarUrl && <img src={message.avatarUrl} alt="" onError={hideBrokenImage} />}
  </div>
}

// Slack fronts a thread summary with the repliers' avatars.
const replyFacepile = [
  { initial: 'L', color: '#4ca58b' },
  { initial: 'A', color: '#e27945' },
]

function ReplyFacepile() {
  return <span className="reply-facepile" aria-hidden="true">
    {replyFacepile.map((person) => <span key={person.initial} style={{ background: person.color }}>{person.initial}</span>)}
  </span>
}

function App() {
  const pathname = window.location.pathname
  const base = import.meta.env.BASE_URL
  const standalone = ['demo', 'hn', 'hacker-news'].some((route) => pathname.replace(/\/$/, '') === `${base}${route}`)
  const [config, setConfig] = useState<ProgramConfig | null>(null)
  const [introComplete, setIntroComplete] = useState(false)
  const [lessonIndex, setLessonIndex] = useState(0)
  const [completed, setCompleted] = useState<LessonId[]>([])
  const [pendingAdvance, setPendingAdvance] = useState<LessonId | null>(null)
  const [channel, setChannel] = useState('welcome-to-hack-club')
  const [joinedChannels, setJoinedChannels] = useState<string[]>([])
  const [channelView, setChannelView] = useState<ChannelView>('messages')
  const [conversations, setConversations] = useState<Record<string, Message[]>>({})
  const [directMessage, setDirectMessage] = useState<string | null>(null)
  const [spamDelivered, setSpamDelivered] = useState(false)
  const [spamRead, setSpamRead] = useState(false)
  const [reportMessage, setReportMessage] = useState<Message | null>(null)
  const [forwardMessage, setForwardMessage] = useState<Message | null>(null)
  const [reportStatus, setReportStatus] = useState<'none' | 'pending' | 'submitted' | 'cancelled'>('none')
  const [reportWithUsername, setReportWithUsername] = useState(false)
  const [draft, setDraft] = useState('')
  const [mentionMenuOpen, setMentionMenuOpen] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0)
  const [selectedMention, setSelectedMention] = useState<string | null>(null)
  const [threadOpen, setThreadOpen] = useState(false)
  const [threadMessageId, setThreadMessageId] = useState<number | null>(null)
  const [threadReplies, setThreadReplies] = useState<Record<string, Message[]>>({})
  const [resolvedThreads, setResolvedThreads] = useState<number[]>([])
  const [threadDraft, setThreadDraft] = useState('')
  const [alsoSendToChannel, setAlsoSendToChannel] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchChannelTarget, setSearchChannelTarget] = useState<string | null>(null)
  const [searchActiveIndex, setSearchActiveIndex] = useState(-1)
  const [searched, setSearched] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [channelActionsOpen, setChannelActionsOpen] = useState(false)
  const [channelContext, setChannelContext] = useState<{ name: string; left: number; top: number } | null>(null)
  const [notificationMode, setNotificationMode] = useState('All new messages')
  const [huddleConversation, setHuddleConversation] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [finished, setFinished] = useState(false)
  const [spotlight, setSpotlight] = useState<OverlayRect | null>(null)
  const [spotlightInPanel, setSpotlightInPanel] = useState(false)
  const [hasPlaced, setHasPlaced] = useState(false)
  const [booting, setBooting] = useState(true)
  const bootStartedAt = useRef(Date.now())
  const [guidePosition, setGuidePosition] = useState<{ left: number; top: number } | null>(null)
  const [theme, setTheme] = useState<Theme>(readStoredTheme)
  const composerRef = useRef<HTMLInputElement>(null)
  const messageListRef = useRef<HTMLDivElement>(null)
  const threadListRef = useRef<HTMLDivElement>(null)
  const messageScrollRef = useRef<{ conversation: string; count: number } | null>(null)
  const messageScrollInitializedRef = useRef(false)
  const channelActionsRef = useRef<HTMLButtonElement>(null)
  const searchDialogRef = useRef<HTMLElement>(null)

  const isDark = theme === 'dark'

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const toggleTheme = () => {
    const next: Theme = isDark ? 'light' : 'dark'
    setTheme(next)
    localStorage.setItem('onboarding:theme', next)
  }

  useEffect(() => {
    let cancelled = false
    loadProgram(standalone ? 'demo' : getProgramSlug(pathname, base)).then((loaded) => {
      if (cancelled) return
      const step = getProgramStep(pathname)
      if (!standalone && loaded.program.slug === 'demo') throw new Error('Invalid demo route')
      const stepChannel = getStepChannel(window.location.href)
      const searchTarget = step === 'search' ? stepChannel : null
      if (step !== null) {
        if (!lessonIds.includes(step as LessonId)) throw new Error('Unknown program step')
        loaded.training.lessons = [step as LessonId]
        validateProgram(loaded)
        setIntroComplete(true)
      }
      if (step === 'leave-channel' && stepChannel) loaded.training.practice_channel = stepChannel
      if (searchTarget && !getDefaultChannels(loaded).includes(searchTarget) && !loaded.channels.recommended.includes(searchTarget)) {
        loaded.channels.recommended.push(searchTarget)
      }
      setSearchChannelTarget(searchTarget)
      const initialChannel = step && step !== 'channels' ? loaded.training.practice_channel : loaded.completion.entry_channel
      setConfig(loaded)
      setChannel(initialChannel)
      setJoinedChannels([...new Set([...getDefaultChannels(loaded), ...(step === 'leave-channel' ? [initialChannel] : [])])])
      setConversations({})
      setThreadReplies({})
      document.title = standalone ? loaded.program.tagline : `${loaded.program.name} · Slack Flight School`
    }).catch(() => {
      if (!cancelled) window.location.replace('https://hackclub.com/')
    })
    return () => { cancelled = true }
  }, [standalone, pathname, base])

  const onboardingTracker = useMemo(() => config && !standalone ? createOnboardingTracker(
    config.program.slug,
    getProgramStep(window.location.pathname) === null ? 'full_guide' : 'single_lesson',
    config.training.lessons.length,
  ) : null, [config, standalone])

  useEffect(() => {
    onboardingTracker?.view()
    if (introComplete) onboardingTracker?.start()
  }, [onboardingTracker, introComplete])

  const lessons = config?.training.lessons ?? []
  const defaultChannels = config ? getDefaultChannels(config) : []
  const recommendedChannels = config?.channels.recommended ?? []
  const searchableChannels = useMemo(
    () => [...new Set([...joinedChannels, ...recommendedChannels])],
    [joinedChannels, recommendedChannels],
  )
  const report = config && !standalone ? defaultSafetyReport : null
  const workspaceName = standalone ? config?.program.name : 'Hack Club'
  const dmRecipient = config?.training.dm_recipient ?? 'Christian'
  const inLessonDM = directMessage === dmRecipient
  const reportMessageId = reportMessage?.id ?? null
  const spamSender = report?.spam.from.name ?? null
  const moderatorName = report?.moderator.name ?? null
  const searchMembers = useMemo<SimulatedPerson[]>(
    () => report ? [...workspaceMembers, { name: report.moderator.name, username: report.moderator.username, color: report.moderator.color, avatar: report.moderator.avatar && assetUrl(report.moderator.avatar) }]
      : standalone ? workspaceMembers.filter((member) => member.name !== 'Christian') : workspaceMembers,
    [report, standalone],
  )
  const mentionMatches = useMemo(
    () => rankMatches(searchMembers, (member) => `${member.name} ${member.username}`, mentionQuery, 6),
    [mentionQuery, searchMembers],
  )
  const searchSuggestions = useMemo<SearchSuggestion[]>(() => {
    if (!searchQuery.trim()) return []
    const channels = rankMatches(searchableChannels, (name) => name, searchQuery, 5)
      .map((name): SearchSuggestion => ({ type: 'channel', name }))
    const members = rankMatches(searchMembers, (member) => `${member.name} ${member.username}`, searchQuery, 4)
      .map((member): SearchSuggestion => ({ type: 'member', member }))
    return [...channels, ...members]
  }, [searchQuery, searchableChannels, searchMembers])
  const parsedSearch = useMemo(() => {
    const match = searchQuery.match(/(?:^|\s)in:#?([a-z0-9-]+)/i)
    return {
      scope: match?.[1].toLowerCase() ?? '',
      terms: searchQuery.replace(/(?:^|\s)in:#?[a-z0-9-]+/ig, ' ').trim().toLowerCase().split(/\s+/).filter(Boolean),
    }
  }, [searchQuery])
  const searchResults = useMemo(() => {
    if (!config || !searched) return []
    return searchableChannels.flatMap((name) => {
      if (parsedSearch.scope && name.toLowerCase() !== parsedSearch.scope) return []
      const messageResults = (conversations[`channel:${name}`] ?? makeChannelMessages(config, name)).filter((message) => {
        const haystack = `${name} ${message.author} ${message.body} ${message.attachment?.title ?? ''} ${message.attachment?.description ?? ''}`.toLowerCase()
        return parsedSearch.terms.every((term) => haystack.includes(term))
      }).map((message) => ({ channel: name, message }))
      if (messageResults.length) return messageResults
      return (!parsedSearch.terms.length || parsedSearch.terms.some((term) => name.toLowerCase().includes(term)))
        ? [{ channel: name, message: { id: 0, author: '', avatar: '', color: '', time: '', body: '' } }]
        : []
    }).slice(0, 12)
  }, [config, conversations, parsedSearch, searchableChannels, searched])
  const conversation = directMessage ? `dm:${directMessage}` : `channel:${channel}`
  const messages = useMemo(() => conversations[`channel:${channel}`] ?? (config ? makeChannelMessages(config, channel) : []), [channel, config, conversations])
  const visibleMessages = useMemo(() => directMessage
    ? conversations[conversation] ?? makeDirectMessages(directMessage, config)
    : messages, [config, conversation, conversations, directMessage, messages])
  const threadMessage = visibleMessages.find((message) => message.id === threadMessageId) ?? null
  const threadKey = `${conversation}:${threadMessageId}`

  const updateConversation = (key: string, update: (current: Message[]) => Message[]) => {
    setConversations((current) => {
      const history = current[key] ?? (key.startsWith('dm:') ? makeDirectMessages(key.slice(3), config) : makeChannelMessages(config!, key.slice(8)))
      return { ...current, [key]: update(history) }
    })
  }

  useEffect(() => {
    setDraft('')
    setMentionMenuOpen(false)
    setMentionQuery('')
    setSelectedMention(null)
  }, [conversation])

  useEffect(() => {
    setThreadDraft('')
    setAlsoSendToChannel(false)
  }, [conversation, threadMessageId])

  useEffect(() => {
    const list = threadListRef.current
    if (list && threadReplies[threadKey]?.length) list.scrollTop = list.scrollHeight
  }, [threadKey, threadOpen, threadReplies])

  useEffect(() => {
    if (!searchOpen) return
    const previous = document.activeElement as HTMLElement | null
    searchDialogRef.current?.querySelector('input')?.focus()
    return () => previous?.focus()
  }, [searchOpen])
  const activeLesson = lessons[lessonIndex]
  const isActiveComplete = activeLesson ? completed.includes(activeLesson) : false
  const reportPhase: SafetyReportPhase | null = !report || activeLesson !== 'safety' ? null
    : spamRead && directMessage === moderatorName && (reportStatus === 'pending' || reportStatus === 'submitted') ? 'submit'
      : spamRead ? 'find'
        : 'notice'
  const searchSpotlightMember = activeLesson === 'dms' ? dmRecipient : null
  const spotlightMemberInResults = searchSuggestions.some((suggestion) => suggestion.type === 'member' && suggestion.member.name === searchSpotlightMember)
  const configuredLessonCopy = activeLesson
    ? reportPhase ? report!.steps[reportPhase] : config?.copy?.lessons?.[activeLesson] ?? defaultLessonCopy[activeLesson]
    : null
  const activeCopy = activeLesson && configuredLessonCopy ? {
    title: resolveProgramCopy(configuredLessonCopy.title, config!),
    body: resolveProgramCopy(configuredLessonCopy.body, config!),
    task: activeLesson === 'leave-channel' && configuredLessonCopy === defaultLessonCopy['leave-channel'] && window.innerWidth <= 620
      ? `⋯ → Leave channel (#${config!.training.practice_channel})`
      : activeLesson === 'dms' && inLessonDM
      ? `Send ${dmRecipient} a friendly hello in this DM.`
      : activeLesson === 'search' && searchChannelTarget
      ? defaultLessonCopy.search.task.replace('hardware help', `#${searchChannelTarget}`)
      : resolveProgramCopy(configuredLessonCopy.task.replaceAll('#stardance', `#${activeLesson === 'channels' ? config!.training.channel_target : config!.training.practice_channel}`), config!),
  } : null
  // Nothing is a spotlight target until the reader has started the tour.
  const targetLesson = introComplete && !isActiveComplete ? activeLesson : null
  const allLessonsComplete = config ? completed.length === lessons.length : false
  const allComplete = finished && allLessonsComplete
  const guideProgress = lessons.length ? Math.round(((lessonIndex + 1) / (lessons.length + 1)) * 100) : 0

  useEffect(() => {
    if (!report || !introComplete || activeLesson !== 'safety') return
    if (completed.includes('safety')) return
    setSpamDelivered(true)
  }, [activeLesson, completed, introComplete, report])

  useEffect(() => {
    if (!introComplete || window.innerWidth > 620) return
    if (activeLesson === 'search' || activeLesson === 'dms' && !inLessonDM) {
      setSidebarOpen(true)
    }
  }, [activeLesson, inLessonDM, introComplete, reportPhase])

  // The anchor starts at 0,0 because the first position is only known after a
  // measuring pass. Snapping to that first placement keeps the card from
  // sliding in diagonally from the corner; later moves animate.
  useEffect(() => {
    if (guidePosition && !hasPlaced) setHasPlaced(true)
  }, [guidePosition, hasPlaced])

  // Lift the curtain once the program is loaded, then fade in the guide.
  useEffect(() => {
    if (!config) return
    const remaining = Math.max(0, minimumBootMs - (Date.now() - bootStartedAt.current))
    const timer = window.setTimeout(() => setBooting(false), remaining)
    return () => window.clearTimeout(timer)
  }, [config])

  const completionUrl = config && !standalone ? getCompletionUrl(config, window.location.href) : ''
  const returnsToFlow = config ? completionUrl !== config.completion.auth_url : false

  useEffect(() => {
    if (!allComplete || !config) return
    if (standalone) {
      window.close()
      return
    }

    onboardingTracker?.complete(returnsToFlow ? 'return' : 'auth')
    const completion = {
      type: 'hackclub:onboarding-complete',
      program: config.program.slug,
      entryChannel: config.completion.entry_channel,
      returnTo: completionUrl,
    }
    window.dispatchEvent(new CustomEvent(completion.type, { detail: completion }))
    if (window.parent !== window) window.parent.postMessage(completion, '*')

    const stopFireworks = fireCompletionFireworks(config.program.color)
    const redirect = window.setTimeout(() => {
      if (getProgramStep(window.location.pathname) !== null) window.close()
      onboardingTracker?.handoff(returnsToFlow ? 'return' : 'auth', 'automatic')
      window.location.assign(completionUrl)
    }, completionDelay)
    return () => {
      stopFireworks()
      window.clearTimeout(redirect)
    }
  }, [allComplete, completionUrl, config, returnsToFlow, onboardingTracker, standalone])

  useLayoutEffect(() => {
    if (allComplete) return

    const positionGuide = (revealTarget = false) => {
      const isMobile = window.innerWidth <= 620
      const workspaceSearchSelector = isMobile
        ? sidebarOpen ? '.mobile-home-search' : '.mobile-channel-back'
        : '.search-trigger'
      const memberSearchSelector = () => searchOpen
        ? spotlightMemberInResults ? '.dm-search-result' : '.search-modal input'
        : workspaceSearchSelector
      const selector = !introComplete
        ? null
        : activeLesson === 'leave-channel'
          ? channelActionsOpen ? '.leave-channel-action'
            : !isMobile ? '.leave-channel-sidebar'
              : sidebarOpen ? '.mobile-leave-channel'
                : directMessage || channel !== config?.training.practice_channel ? '.mobile-channel-back' : '.channel-actions-trigger'
        : isMobile && activeLesson === 'channels'
          ? sidebarOpen ? '.mobile-target-channel' : '.mobile-channel-back'
          : activeLesson === 'notifications' && notificationsOpen
            ? '.notification-menu'
            : activeLesson === 'threads' && threadOpen
              ? '.thread-composer'
              : reportPhase
                ? reportPhase === 'submit' ? '.target-action'
                    : reportPhase === 'find' && directMessage === spamSender ? '.forward-message'
                      : isMobile && !sidebarOpen ? '.mobile-channel-back' : isMobile ? '.mobile-spam-dm' : '.spam-dm'
                : activeLesson === 'dms'
                  ? inLessonDM && !sidebarOpen ? '.target-composer' : memberSearchSelector()
                  : activeLesson === 'channels'
                    ? '.target-sidebar'
                    : activeLesson === 'messages' || activeLesson === 'pings'
                      ? '.target-composer'
                      : activeLesson === 'threads' || activeLesson === 'reactions'
                        ? '.target-action'
                        : activeLesson === 'search'
                          ? workspaceSearchSelector
                          : activeLesson === 'huddles'
                            ? '.huddle-button'
                            : activeLesson === 'notifications'
                              ? '.target-pulse'
                              : null
      const target = selector ? document.querySelector<HTMLElement>(selector) : null
      const guide = document.querySelector<HTMLElement>('.coach')
      if (!guide) return

      guide.style.removeProperty('--target-guide-height')
      guide.classList.remove('coach-constrained')
      const guideWidth = guide.offsetWidth
      const guideHeight = guide.offsetHeight
      const insideSearchPanel = Boolean(target?.closest('.search-modal'))
      const insideThreadPanel = Boolean(target?.closest('.thread-panel'))
      const isSearchField = Boolean(target?.matches('.search-modal input'))
      // No ring for a target hidden behind the panel, nor for the panel's own
      // field — that already has focus and a caret.
      const skipRing = (searchOpen && Boolean(target) && !insideSearchPanel) || isSearchField
      const ringInPanel = insideSearchPanel && !isSearchField
      setSpotlightInPanel(ringInPanel)

      if (isMobile) {
        const viewport = window.visualViewport
        const viewportTop = viewport?.offsetTop ?? 0
        const viewportHeight = viewport?.height ?? window.innerHeight
        const safeBottom = parseFloat(getComputedStyle(guide).scrollMarginBottom) || 8
        const guideBottomInset = sidebarOpen ? 70 + safeBottom : safeBottom
        const guideAtTop = introComplete && !sidebarOpen && (
          activeLesson === 'messages'
          || activeLesson === 'pings'
          || activeLesson === 'dms' && inLessonDM
          || activeLesson === 'threads' && threadOpen
        )
        let top = !introComplete
          ? viewportTop + Math.max(8, (viewportHeight - guideHeight) / 2)
          : guideAtTop
            ? viewportTop + 54
            : viewportTop + Math.max(8, viewportHeight - guideHeight - guideBottomInset)

        const reportOptions = document.querySelector('.shroud-checkbox')
        const reportActions = document.querySelector('.shroud-actions')
        if (reportPhase === 'submit' && threadOpen && reportOptions && reportActions) {
          const scrollContainer = reportActions.closest<HTMLElement>('.thread-messages')
          if (revealTarget && scrollContainer) {
            const bottomLimit = scrollContainer.getBoundingClientRect().bottom - 8
            const actionsBottom = reportActions.getBoundingClientRect().bottom
            if (actionsBottom > bottomLimit) scrollContainer.scrollTop += actionsBottom - bottomLimit
          }
          const above = reportOptions.getBoundingClientRect().top - viewportTop - 54 - 12
          const below = viewportTop + viewportHeight - guideBottomInset - reportActions.getBoundingClientRect().bottom - 12
          // Keep both the privacy choice and Submit reachable, even for a
          // short report whose controls sit near the top of the thread.
          guide.style.setProperty('--report-guide-height', `${Math.max(0, above, below)}px`)
          top = below >= above
            ? viewportTop + viewportHeight - guide.offsetHeight - guideBottomInset
            : viewportTop + 54
        } else {
          guide.style.removeProperty('--report-guide-height')
        }

        if (introComplete && activeLesson === 'notifications' && !sidebarOpen && !searchOpen) {
          const composer = document.querySelector<HTMLElement>(threadOpen ? '.thread-composer' : '.composer')
          const bottomLimit = notificationsOpen
            ? viewportTop + viewportHeight - guideBottomInset
            : composer?.getBoundingClientRect().top ?? viewportTop + viewportHeight - guideBottomInset
          // Leave both the notification control/menu and the composer usable.
          top = Math.max(viewportTop + 54, (target?.getBoundingClientRect().bottom ?? viewportTop + 42) + 12)
          const available = Math.max(0, bottomLimit - top - 12)
          guide.classList.toggle('coach-constrained', available < guideHeight)
          guide.style.setProperty('--target-guide-height', `${available}px`)
        }

        if (target && !isActiveComplete && !skipRing) {
          let rect = target.getBoundingClientRect()
          const targetBottomLimit = top - 12
          const scrollContainer = target.closest<HTMLElement>('.mobile-home-list, .messages')
          if (!guideAtTop && scrollContainer) {
            const containerRect = scrollContainer.getBoundingClientRect()
            const targetTopLimit = containerRect.top + 12
            if (rect.top < targetTopLimit) {
              scrollContainer.scrollTop -= targetTopLimit - rect.top
              rect = target.getBoundingClientRect()
            }
            const visibleBottom = Math.min(containerRect.bottom - 12, targetBottomLimit)
            if (rect.bottom > visibleBottom) {
              scrollContainer.scrollTop += rect.bottom - visibleBottom
              rect = target.getBoundingClientRect()
            }
          }
          setSpotlight(ringInPanel || insideThreadPanel
            ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
            : { left: Math.max(2, rect.left - 6), top: Math.max(2, rect.top - 6), width: rect.width + 12, height: rect.height + 12 })
        } else {
          setSpotlight(null)
        }
        setGuidePosition({ left: 8, top })
        return
      }
      // The search panel owns the top of the window whenever it is open, so the
      // card parks bottom-left in every state — including once the lesson has
      // auto-completed, which otherwise centres it straight onto the results.
      const bottomLeft = { left: 12, top: Math.max(12, window.innerHeight - guideHeight - 12) }
      const bottomRight = { left: Math.max(12, window.innerWidth - guideWidth - 12), top: bottomLeft.top }
      const readingDirectMessage = Boolean(reportPhase && directMessage && !searchOpen)

      // Completion changes the card's contents, not its place in the workspace.
      // Only adjust its position if the viewport can no longer contain it.
      if (isActiveComplete) {
        setSpotlight(null)
        setGuidePosition((position) => position ? {
          left: Math.min(position.left, Math.max(12, window.innerWidth - guideWidth - 12)),
          top: Math.min(position.top, Math.max(12, window.innerHeight - guideHeight - 12)),
        } : bottomLeft)
        return
      }

      if (!target) {
        setSpotlight(null)
        setGuidePosition(readingDirectMessage ? bottomRight : searchOpen ? bottomLeft : {
          left: Math.max(12, (window.innerWidth - guideWidth) / 2),
          top: Math.max(12, (window.innerHeight - guideHeight) / 2),
        })
        return
      }

      // Reveal a new DM in the sidebar, or its forwarding control in a short
      // conversation, before measuring the spotlight and guide position.
      if (revealTarget && activeLesson === 'threads' && !threadOpen) target.scrollIntoView({ block: 'nearest' })
      const targetScrollContainer = target.closest<HTMLElement>(reportPhase === 'find' ? '.sidebar, .messages' : '.sidebar')
      if (revealTarget && targetScrollContainer) {
        const targetRect = target.getBoundingClientRect()
        const containerRect = targetScrollContainer.getBoundingClientRect()
        const topLimit = containerRect.top + 24
        const bottomLimit = containerRect.bottom - 24
        if (targetRect.top < topLimit) targetScrollContainer.scrollTop -= topLimit - targetRect.top
        else if (targetRect.bottom > bottomLimit) targetScrollContainer.scrollTop += targetRect.bottom - bottomLimit
      }
      const rect = target.getBoundingClientRect()
      setSpotlight(skipRing ? null : ringInPanel || insideThreadPanel
        ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
        : { left: rect.left - 8, top: rect.top - 8, width: rect.width + 16, height: rect.height + 16 })

      // The search panel is anchored to the top of the window, so the card drops
      // to the bottom-left to stay clear of it — overlapping it both hides the
      // results and swallows clicks meant for them.
      if (reportPhase === 'submit') {
        setGuidePosition(threadOpen ? bottomLeft : bottomRight)
        return
      }
      if (searchOpen || (activeLesson === 'dms' && !inLessonDM) || reportPhase === 'find') {
        // On short laptops the bottom-right card reaches up into the message
        // toolbar. Keep the whole toolbar clear, not just its Forward button.
        if (readingDirectMessage && reportPhase === 'find') {
          const toolbar = target.closest('.message-hover-actions')?.getBoundingClientRect() ?? rect
          if (bottomRight.top < toolbar.bottom + 24 && bottomRight.top + guideHeight > toolbar.top - 24) {
            bottomRight.left = Math.max(12, toolbar.left - guideWidth - 24)
          }
        }
        setGuidePosition(readingDirectMessage ? bottomRight : bottomLeft)
        return
      }

      if (activeLesson === 'messages' || activeLesson === 'pings' || activeLesson === 'dms') {
        setGuidePosition({
          left: Math.min(
            Math.max(12, rect.left + rect.width / 2 - guideWidth / 2),
            window.innerWidth - guideWidth - 12,
          ),
          top: Math.max(12, rect.top - guideHeight - 24),
        })
        return
      }

      const clampLeft = (value: number) => Math.min(Math.max(12, value), Math.max(12, window.innerWidth - guideWidth - 12))
      const clampTop = (value: number) => Math.min(Math.max(12, value), Math.max(12, window.innerHeight - guideHeight - 12))

      let left = rect.right + 24
      let top = clampTop(rect.top + rect.height / 2 - guideHeight / 2)
      if (left + guideWidth > window.innerWidth - 12) left = rect.left - guideWidth - 24

      // Beside the target is the default. When neither side fits — a wide control
      // like the search bar — sit below it instead of centring on top, so the guide
      // never covers the thing it is asking the reader to click.
      if (left < 12) {
        left = clampLeft(rect.left + rect.width / 2 - guideWidth / 2)
        const below = Math.max(12, rect.bottom + 24)
        const roomBelow = Math.max(0, window.innerHeight - below - 12)
        const roomAbove = Math.max(0, rect.top - 36)
        const useBelow = roomBelow >= guideHeight || roomBelow >= roomAbove
        const available = useBelow ? roomBelow : roomAbove
        // On short screens keep the task readable instead of clamping a full
        // guide over the action it teaches. Longer tasks can still scroll.
        guide.classList.toggle('coach-constrained', available < guideHeight)
        guide.style.setProperty('--target-guide-height', `${available}px`)
        top = useBelow ? below : Math.max(12, rect.top - guide.offsetHeight - 24)
      }
      setGuidePosition({ left, top })
    }

    const revealAndPositionGuide = () => positionGuide(true)
    const trackSidebarScroll = () => positionGuide()
    const frame = requestAnimationFrame(revealAndPositionGuide)
    window.addEventListener('resize', revealAndPositionGuide)
    document.fonts.addEventListener('loadingdone', revealAndPositionGuide)
    window.visualViewport?.addEventListener('resize', revealAndPositionGuide)
    window.visualViewport?.addEventListener('scroll', trackSidebarScroll)
    const scrollContainers = document.querySelectorAll('.sidebar, .mobile-home-list, .messages, .thread-messages')
    scrollContainers.forEach((container) => container.addEventListener('scroll', trackSidebarScroll))
    const card = document.querySelector<HTMLElement>('.coach')
    const observer = card ? new ResizeObserver(() => positionGuide()) : null
    if (card && observer) observer.observe(card)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', revealAndPositionGuide)
      document.fonts.removeEventListener('loadingdone', revealAndPositionGuide)
      window.visualViewport?.removeEventListener('resize', revealAndPositionGuide)
      window.visualViewport?.removeEventListener('scroll', trackSidebarScroll)
      scrollContainers.forEach((container) => container.removeEventListener('scroll', trackSidebarScroll))
      observer?.disconnect()
    }
  }, [activeLesson, allComplete, channel, channelActionsOpen, channelContext, config, spotlightMemberInResults, directMessage, forwardMessage, introComplete, isActiveComplete, notificationsOpen, reportPhase, searchOpen, searchQuery, sidebarOpen, spamDelivered, spamSender, threadOpen])

  useEffect(() => {
    if (!channelActionsOpen) return
    const close = (event: Event) => {
      if (event.target instanceof Node && document.querySelector('.channel-actions-wrap')?.contains(event.target)) return
      setChannelActionsOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setChannelActionsOpen(false)
      if (channelContext) document.querySelector<HTMLButtonElement>('.leave-channel-sidebar')?.focus()
      else channelActionsRef.current?.focus()
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [channelActionsOpen, channelContext])

  // Slack dismisses its header menus on an outside click or Escape.
  useEffect(() => {
    if (!notificationsOpen) return
    const close = (event: Event) => {
      if (event.target instanceof Node && document.querySelector('.notification-wrap')?.contains(event.target)) return
      setNotificationsOpen(false)
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setNotificationsOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [notificationsOpen])

  useEffect(() => {
    if (!sidebarOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [sidebarOpen])

  // Pin the initial conversation and newly sent messages to the bottom. A different
  // conversation can contain more messages, so compare counts only within the same
  // channel or DM instead of treating that larger count as a newly received message.
  useEffect(() => {
    const list = messageListRef.current
    const count = visibleMessages.length
    const conversation = directMessage ? `dm:${directMessage}` : `channel:${channel}`
    const previous = messageScrollRef.current
    const isInitialMount = !messageScrollInitializedRef.current && count > 0
    if (list && (isInitialMount || previous?.conversation === conversation && count > previous.count)) {
      list.scrollTop = list.scrollHeight
    }
    if (count > 0) messageScrollInitializedRef.current = true
    messageScrollRef.current = { conversation, count }
  }, [channel, directMessage, visibleMessages])

  const addReaction = (id: number) => {
    updateConversation(conversation, (current) => current.map((item) => item.id === id ? { ...item, reactions: (item.reactions ?? 0) + 1 } : item))
    if (!directMessage && id === 2) completeLesson('reactions')
  }

  const completeLesson = (lesson: LessonId) => {
    if (activeLesson !== lesson || completed.includes(lesson) || !config) return
    const next = [...completed, lesson]
    setCompleted(next)
    fireMissionConfetti(config.program.color)
    onboardingTracker?.lessonCompleted(lesson, lessonIndex + 1)
    setPendingAdvance(lesson)
  }

  const startOnboarding = () => {
    onboardingTracker?.start()
    setIntroComplete(true)
  }

  const selectChannel = (name: string) => {
    setChannel(name)
    setChannelActionsOpen(false)
    setChannelView('messages')
    setThreadOpen(false)
    setThreadMessageId(null)
    setDirectMessage(null)
    setSidebarOpen(false)
    if (name === config?.training.channel_target) completeLesson('channels')
  }

  const selectDirectMessage = (name: string) => {
    setDirectMessage(name)
    setChannelActionsOpen(false)
    setThreadOpen(false)
    setThreadMessageId(null)
    setSidebarOpen(false)
    if (name === spamSender) setSpamRead(true)
    window.setTimeout(() => composerRef.current?.focus(), 100)
  }

  const selectMention = (name: string) => {
    const caret = composerRef.current?.selectionStart ?? draft.length
    const token = getMentionToken(draft, caret)
    const before = token ? draft.slice(0, token.start) : draft.slice(0, caret)
    const after = draft.slice(caret).replace(/^\s*/, '')
    const nextDraft = `${before}@${name} ${after}`
    const nextCaret = before.length + name.length + 2
    setDraft(nextDraft)
    setSelectedMention(name)
    setMentionMenuOpen(false)
    setMentionQuery('')
    window.setTimeout(() => {
      composerRef.current?.focus()
      composerRef.current?.setSelectionRange(nextCaret, nextCaret)
    }, 0)
  }

  const updateDraft = (value: string, caret: number) => {
    setDraft(value)
    const token = getMentionToken(value, caret)
    setMentionMenuOpen(Boolean(token))
    setMentionQuery(token?.query ?? '')
    setMentionActiveIndex(0)
    if (selectedMention && !value.includes(`@${selectedMention}`)) setSelectedMention(null)
  }

  const openMentionMenu = () => {
    const input = composerRef.current
    const caret = input?.selectionStart ?? draft.length
    const token = getMentionToken(draft, caret)
    if (token) {
      setMentionQuery(token.query)
      setMentionMenuOpen(true)
      setMentionActiveIndex(0)
      input?.focus()
      return
    }
    const nextDraft = `${draft.slice(0, caret)}@${draft.slice(caret)}`
    setDraft(nextDraft)
    setMentionQuery('')
    setMentionMenuOpen(true)
    setMentionActiveIndex(0)
    window.setTimeout(() => {
      input?.focus()
      input?.setSelectionRange(caret + 1, caret + 1)
    }, 0)
  }

  const handleComposerKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!mentionMenuOpen) return
    if (event.key === 'Escape') {
      event.preventDefault()
      setMentionMenuOpen(false)
      return
    }
    if (!mentionMatches.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setMentionActiveIndex((current) => (current + direction + mentionMatches.length) % mentionMatches.length)
      return
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault()
      selectMention(mentionMatches[Math.min(mentionActiveIndex, mentionMatches.length - 1)].name)
    }
  }

  const sendMessage = (event: FormEvent) => {
    event.preventDefault()
    const body = draft.trim()
    if (!body) return
    const receivesProgramSupport = !directMessage && channel === config?.support?.channel
    const message: Message = {
      id: Date.now(),
      author: 'You',
      avatar: 'Y',
      color: config?.program.color ?? '#6c5ce7',
      time: 'now',
      body,
      ...(receivesProgramSupport ? { reactions: 1, reactionEmoji: '🤔', replies: 1 } : {}),
    }
    updateConversation(conversation, (current) => [...current, message])
    setDraft('')
    setMentionMenuOpen(false)
    if (activeLesson === 'messages' && !directMessage && channel === config?.training.practice_channel) completeLesson('messages')
    if (activeLesson === 'pings' && selectedMention === 'Nova' && body.includes('@Nova')) completeLesson('pings')
    if (activeLesson === 'dms' && inLessonDM) completeLesson('dms')
    setSelectedMention(null)
  }

  const forwardReport = (note: string) => {
    if (!report || !forwardMessage) return
    const message: Message = {
      id: Date.now(), author: 'You', avatar: 'Y', color: config!.program.color,
      time: 'now', body: note, forwarded: forwardMessage, replies: 1,
    }
    setDirectMessage(report.moderator.name)
    // Retrying replaces the cancelled report, not the rest of this DM's history.
    updateConversation(`dm:${report.moderator.name}`, (current) => [
      ...current.filter((entry) => entry.id !== reportMessageId && !entry.ephemeral),
      message,
    ])
    setReportMessage(message)
    setReportWithUsername(false)
    setReportStatus('pending')
    setForwardMessage(null)
    setThreadOpen(false)
    setThreadMessageId(null)
    setDraft('')
  }

  const shroudMessage = (body: string): Message => ({
    id: Date.now(),
    author: report!.moderator.name,
    avatar: report!.moderator.name[0],
    color: report!.moderator.color,
    avatarUrl: report!.moderator.avatar && assetUrl(report!.moderator.avatar),
    time: 'now',
    body,
    bot: true,
    ephemeral: true,
  })

  const submitReport = () => {
    if (!report || reportMessageId === null || reportStatus !== 'pending') return
    setReportStatus('submitted')
    updateConversation(`dm:${report.moderator.name}`, (current) => [
      ...current.map((entry) => entry.id === reportMessageId ? { ...entry, checkmark: true } : entry),
      shroudMessage(report.moderator.prompt.forwarded),
    ])
    completeLesson('safety')
  }

  const cancelReport = () => {
    if (!report || reportMessageId === null || reportStatus !== 'pending') return
    setReportStatus('cancelled')
    updateConversation(`dm:${report.moderator.name}`, (current) => [...current, shroudMessage(report.moderator.prompt.cancelledConfirmation)])
  }

  const sendThreadReply = (event: FormEvent) => {
    event.preventDefault()
    const body = threadDraft.trim()
    if (!body || !threadMessage) return
    const reply: Message = {
      id: Date.now(), author: 'You', avatar: 'Y',
      color: config!.program.color, time: 'now', body,
    }
    setThreadReplies((current) => ({ ...current, [threadKey]: [...(current[threadKey] ?? []), reply] }))
    updateConversation(conversation, (current) => {
      const updated = current.map((message) => message.id === threadMessage.id ? { ...message, replies: (message.replies ?? 0) + 1 } : message)
      return alsoSendToChannel && !directMessage ? [...updated, reply] : updated
    })
    setThreadDraft('')
    setAlsoSendToChannel(false)
    completeLesson('threads')
  }

  const completeSearchIfMatched = (selectedChannel?: string) => {
    if (searchChannelTarget) {
      if (selectedChannel === searchChannelTarget) completeLesson('search')
      return
    }
    const query = searchQuery.toLowerCase()
    if ((selectedChannel === 'hardware' || parsedSearch.scope === 'hardware' || query.includes('hardware')) && query.includes('help')) {
      completeLesson('search')
    }
  }

  const runSearch = (event: FormEvent) => {
    event.preventDefault()
    if (!searchQuery.trim()) return
    setSearched(true)
    setSearchActiveIndex(-1)
    completeSearchIfMatched()
  }

  const joinChannel = (name: string, open = false) => {
    setJoinedChannels((current) => current.includes(name) ? current : [...current, name])
    if (open) selectChannel(name)
  }

  const leaveChannel = () => {
    const leaving = channelContext?.name ?? channel
    const index = joinedChannels.indexOf(leaving)
    const remaining = joinedChannels.filter((name) => name !== leaving)
    setJoinedChannels(remaining)
    setChannelActionsOpen(false)
    if (leaving === config?.training.practice_channel) completeLesson('leave-channel')
    if (!directMessage && channel === leaving) {
      // Slack opens the preceding channel when leaving the current conversation.
      if (remaining.length) selectChannel(remaining[Math.max(0, index - 1)])
      else setChannelView('discover')
    }
  }

  const openChannelContextMenu = (event: ReactMouseEvent<HTMLButtonElement>, name: string) => {
    if (activeLesson !== 'leave-channel') return
    event.preventDefault()
    setNotificationsOpen(false)
    setChannelContext({ name, left: Math.min(event.clientX, window.innerWidth - 308), top: Math.min(event.clientY, window.innerHeight - 60) })
    setChannelActionsOpen(true)
  }

  const selectSearchSuggestion = (suggestion: SearchSuggestion) => {
    if (suggestion.type === 'channel') {
      completeSearchIfMatched(suggestion.name)
      joinChannel(suggestion.name, true)
    }
    else selectDirectMessage(suggestion.member.name)
    setSearchOpen(false)
    setSearchQuery('')
    setSearchActiveIndex(-1)
  }

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!searchSuggestions.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setSearchActiveIndex((current) => {
        if (current === -1) return direction === 1 ? 0 : searchSuggestions.length - 1
        return (current + direction + searchSuggestions.length) % searchSuggestions.length
      })
      return
    }
    if (event.key === 'Enter' && searchActiveIndex >= 0) {
      event.preventDefault()
      selectSearchSuggestion(searchSuggestions[searchActiveIndex])
    }
  }

  const handleSearchDialogKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setSearchOpen(false)
    }
    if (event.key !== 'Tab') return
    const controls = searchDialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input')
    if (!controls?.length) return
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const goNext = useCallback(() => {
    setPendingAdvance(null)
    if (!config) return
    if (lessonIndex >= lessons.length - 1) {
      if (allLessonsComplete) setFinished(true)
      return
    }
    if (activeLesson === 'channels') {
      setChannel(config.training.practice_channel)
      setChannelView('messages')
    }
    if (activeLesson === 'dms') {
      setDirectMessage(null)
      setChannel(config.training.practice_channel)
      setChannelView('messages')
    }
    if (lessons[lessonIndex + 1] === 'leave-channel') {
      setDirectMessage(null)
      joinChannel(config.training.practice_channel, true)
    }
    setLessonIndex((value) => value + 1)
    setSearchOpen(false)
    setSearched(false)
    setSearchQuery('')
    setSidebarOpen(false)
    setThreadOpen(false)
    setThreadMessageId(null)
    setNotificationsOpen(false)
    setChannelActionsOpen(false)
    setMentionMenuOpen(false)
    setSelectedMention(null)
    window.setTimeout(() => composerRef.current?.focus(), 100)
  }, [activeLesson, allLessonsComplete, config, lessonIndex, lessons])

  useEffect(() => {
    if (!pendingAdvance || pendingAdvance !== activeLesson || !introComplete || finished) return
    goNext()
  }, [activeLesson, finished, goNext, introComplete, pendingAdvance])

  const details = !directMessage && !standalone ? config?.channel_details?.[channel] : undefined
  const channelTopic = details?.topic ?? null
  const channelPurpose = useMemo(() => {
    if (directMessage) return `A private conversation with ${directMessage}.`
    if (details) return details.purpose ?? details.topic ?? ''
    if (standalone) return channel === config?.completion.entry_channel ? config.program.tagline : ''
    if (channel === 'lounge') return '🏳️‍🌈 Hang out & chat here! Also see: #community, #confessions, #furry, #lgbtq, #politics'
    if (config && channel === config.completion.entry_channel) return config.program.tagline
    if (channel === 'welcome-to-hack-club') return 'Meet other new members and ask a Hack Club Gardener when you need a hand!'
    if (channel === 'slack-guide') return 'Learn the basics and find your way around the Hack Club Slack!'
    if (channel === 'planet') return `Share ${config?.program.name ?? 'program'} projects, progress, and inspiration.`
    if (channel.includes('bulletin') || channel.includes('announcements')) return 'Official updates worth keeping an eye on.'
    if (config?.support && channel === config.support.channel) return `#${config.support.channel} · #${config.support.discussion_channel}`
    if (channel.includes('help')) return 'Ask questions and help other Hack Clubbers!'
    if (channel === 'scrapbook') return 'Pick a subject and learn about it every day! Share updates here and get a custom, beautiful site generated at https://scrapbook.hackclub.com!'
    if (channel === 'code') return 'Discuss and get help with anything coding related! (No, your math homework doesn\'t count. Maybe it should actually...)'
    if (channel === 'hardware') return 'The hardware haven, get help with your hardware projects!'
    return 'Your friendly launchpad into the Hack Club community.'
  }, [channel, config, details, directMessage, standalone])

  const channelTabs: ChannelTabItem[] = useMemo(() => {
    const tabs: ChannelTabItem[] = [{ view: 'messages', label: 'Messages', icon: 'messages' }]
    if (standalone) return tabs
    if (details?.tabs) return [...tabs, ...details.tabs.map((tab) => ({ view: tab.view, label: tab.title, icon: tab.icon ?? 'canvas', emoji: tab.emoji }))]
    if (channel === 'lounge') {
      return [...tabs,
      { view: 'guide', label: 'Intro to Hack Club!' },
      { view: 'pins', label: 'Pins', icon: 'pins' },
      { view: 'files', label: 'Files & links', icon: 'files' },
      { view: 'faq', label: 'Slackbot Ping Words!' },
      { view: 'whats-on', label: 'Untitled' },
      ]
    }
    if ([config?.completion.entry_channel, config?.training.practice_channel, 'welcome-to-hack-club', 'slack-guide'].includes(channel)) {
      return [...tabs,
      { view: 'guide', label: 'Your Guide to using Slack' },
      { view: 'discover', label: 'Discover channels' },
      { view: 'whats-on', label: 'What’s on' },
      { view: 'files', label: 'Files & links', icon: 'files' },
      { view: 'pins', label: 'Pins', icon: 'pins' },
      ]
    }
    if (channel === 'help') return [...tabs, { view: 'support', label: 'Get Support' }, { view: 'faq', label: 'Help FAQ' }, { view: 'pins', label: 'Pins', icon: 'pins' }]
    if (channel === 'identity-help') return [...tabs, { view: 'faq', label: 'Identity FAQ' }, { view: 'pins', label: 'Pins', icon: 'pins' }]
    if (channel === config?.support?.channel) return [...tabs, { view: 'faq', label: config.support.faq_title }, { view: 'pins', label: 'Pins', icon: 'pins' }]
    return [...tabs, { view: 'files', label: 'Files & links', icon: 'files' }, { view: 'pins', label: 'Pins', icon: 'pins' }]
  }, [channel, config, details, standalone])

  if (!config) return <main className="boot-overlay"><BootScreen standalone={standalone} /></main>

  const workspaceIcon = standalone ? assetUrl(config.program.logo) : 'https://avatars.slack-edge.com/2026-09-05/11996709803553_51617fa11c671209cbf0_88.png'
  const memberCount = standalone ? searchMembers.length + 1 : (details?.members ?? 82896).toLocaleString('en-US')

  const guideCard = <motion.aside
    className={`coach coach-${activeLesson} ${reportPhase ? `coach-report-${reportPhase}` : ''} ${introComplete ? 'coach-active' : 'coach-intro'}`}
    initial={{ opacity: 0 }}
    animate={{ opacity: booting ? 0 : 1 }}
    transition={{ duration: 0.15 }}
    role={forwardMessage ? 'region' : 'dialog'}
    aria-live="polite"
    aria-label={`${config.program.name} onboarding guide`}
  >
    <div className="coach-brand">
      <span className="guide-brand">{standalone ? <Hash size={22} aria-hidden="true" /> : <img src={guideAssets.flag} alt="Hack Club" />}</span>
      <span className="guide-step" aria-label={introComplete ? `Step ${lessonIndex + 1} of ${lessons.length + 1}` : undefined}>{introComplete ? <><NumberFlow value={lessonIndex + 1} />/{lessons.length + 1}</> : 'Welcome'}</span>
    </div>
    {!standalone && <div className="guide-mascot"><img src={guideAssets.mascot} alt="" draggable="false" /></div>}
    <div className="progress-track"><i style={{ width: introComplete ? `${guideProgress}%` : '0%' }} /></div>

    {!introComplete ? <div className="lesson-card guide-intro">
      <h2>Let’s get you settled in</h2>
      <p className="lesson-body">{config.copy?.welcome ?? 'Hack Club’s Slack is where hack clubbers chat, collaborate, and get help! This interactive guide will get you familiar with Slack.'}</p>
    </div> : <div className="lesson-card">
      <h2>{activeCopy!.title}</h2>
      <p className="lesson-body">{activeCopy!.body}</p>
      {!isActiveComplete && <div className="task-box"><div><small>YOUR TASK</small><strong>{activeCopy!.task}</strong></div></div>}
      {reportPhase && !isActiveComplete && <a className="conduct-link" href="https://hackclub.com/conduct/" target="_blank" rel="noreferrer">Read the Hack Club Code of Conduct ↗</a>}
      {isActiveComplete && <div className="success-box"><GuideCheck /><div><strong>Mission complete!</strong></div></div>}
    </div>}
    {!introComplete && <div className="guide-actions">
      <button className="next-button" onClick={startOnboarding}>Let’s get started <GuideChevronRight size={16} /></button>
    </div>}
  </motion.aside>

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {booting && <motion.div className="boot-overlay" exit={{ opacity: 0 }} transition={{ duration: 0.34, ease: 'easeOut' }} aria-hidden="true">
          <BootScreen standalone={standalone} />
        </motion.div>}
      </AnimatePresence>
      <main className={`app-shell ${threadOpen && threadMessage ? 'thread-open' : ''} ${sidebarOpen ? 'sidebar-open' : ''}`} style={{ '--program': config.program.color } as React.CSSProperties}>
        <header className="topbar">
          <button className="mobile-menu" aria-label="Open channel list" aria-controls="workspace-sidebar" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}><Menu /></button>
          <div className="topbar-history">
            <button className="history-button" aria-label="Back in history"><ArrowLeft /></button>
            <button className="history-button" aria-label="Forward in history"><ArrowRight /></button>
            <button className="history-button" aria-label="Show history"><Clock3 /></button>
          </div>
          <button className={`search-trigger ${targetLesson === 'search' ? 'target-pulse' : ''}`} onClick={() => setSearchOpen(true)}>
            <Search size={16} /><span>Search {workspaceName}</span><kbd>⌘ K</kbd>
          </button>
          <div className="profile-mini"><CircleHelp size={19} /><div>Y</div></div>
        </header>

        <nav className="nav-rail" aria-label="Slack navigation">
          <button className="workspace-switcher" aria-label={`${workspaceName} workspace`}><img src={workspaceIcon} alt="" /></button>
          <button className={directMessage ? '' : 'active'}><House /><span>Home</span></button>
          <button className={directMessage ? 'active' : ''} onClick={() => setSidebarOpen(true)}><RailDMs /><span>DMs</span></button>
          <button><Bell /><span>Activity</span><i>12</i></button>
          <button><RailFiles /><span>Files</span></button>
          <button><MoreHorizontal /><span>More</span></button>
          <div className="rail-spacer" />
          <button className="rail-utility" aria-label="Add workspace"><Plus /></button>
          <button className="rail-utility" aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`} title={`Switch to ${isDark ? 'light' : 'dark'} theme`} onClick={toggleTheme}>{isDark ? <Sun /> : <Moon />}</button>
          <button className="rail-profile"><span>Y</span></button>
        </nav>

        <section className={`mobile-home ${sidebarOpen ? 'open' : ''}`} aria-label={`${workspaceName} home`}>
          <header className="mobile-home-header">
            <div className="mobile-workspace-title">
              <img src={workspaceIcon} alt="" />
              <strong>{workspaceName}</strong><ChevronDown />
              <span className="mobile-profile">Y</span>
            </div>
            <button className={`mobile-home-search ${targetLesson === 'search' || activeLesson === 'dms' || reportPhase === 'find' ? 'target-pulse' : ''}`} aria-label={`Search ${workspaceName}`} onClick={() => setSearchOpen(true)}><Search /><span>Jump to or search...</span><Mic /></button>
            <div className="mobile-home-tiles" aria-label="Workspace shortcuts">
              <button><MessageCircle /><span><strong>Catch up</strong><small>3 more</small></span></button>
              <button><MessagesSquare /><span><strong>Threads</strong><small>2 new</small></span></button>
              <button><Later /><span><strong>Later</strong><small>2 items</small></span></button>
            </div>
          </header>
          <div className="mobile-home-list">
            <div className="mobile-home-section">
              <div className="mobile-section-heading"><span>Channels</span><ChevronDown /></div>
              {joinedChannels.map((name) => {
                const unread = name === 'happenings' ? 4 : name === 'stardance-help' || name === 'lounge' ? 1 : 0
                return <button key={name} className={`${!directMessage && channel === name ? 'selected' : ''} ${unread ? 'unread' : ''} ${targetLesson === 'channels' && name === config.training.channel_target ? 'mobile-target-channel' : ''} ${targetLesson === 'leave-channel' && name === config.training.practice_channel ? 'mobile-leave-channel' : ''}`} onClick={() => selectChannel(name)} onContextMenu={(event) => openChannelContextMenu(event, name)}><Hash /><span>{name}</span>{unread > 0 && <i>{unread}</i>}</button>
              })}
              <button onClick={() => { setDirectMessage(null); setChannelView('discover'); setSidebarOpen(false) }}><Plus /> <span>Add channels</span></button>
            </div>
            <div className="mobile-home-section">
              <div className="mobile-section-heading"><span>Direct messages</span><ChevronDown /></div>
              {report && spamDelivered && <button
                className={`${directMessage === spamSender ? 'selected' : ''} ${spamRead ? '' : 'unread'} ${targetLesson === 'safety' && reportPhase === 'notice' ? 'mobile-spam-dm' : ''}`}
                onClick={() => selectDirectMessage(spamSender!)}
              ><span className="dm-dot" style={{ background: report.spam.from.color }}>{spamSender![0]}{report.spam.from.avatar && <img src={assetUrl(report.spam.from.avatar)} alt="" onError={hideBrokenImage} />}<i /></span><span>{spamSender}</span>{!spamRead && <i>1</i>}</button>}
              <button onClick={() => selectDirectMessage('Nova')}><span className="dm-dot avatar-nova">N<i /></span><span>Nova</span></button>
              <button onClick={() => selectDirectMessage('Mika')}><span className="dm-dot avatar-mika">M<i /></span><span>Mika</span></button>
            </div>
          </div>
          <button className="mobile-compose" aria-label="New message"><SquarePen /></button>
          <nav className="mobile-tabbar" aria-label="Mobile Slack navigation">
            <button className="active"><House /><span>Home</span></button>
            <button><MessagesSquare /><span>DMs</span></button>
            <button><Bell /><i>12</i><span>Activity</span></button>
            <button><FileText /><span>Files</span></button>
            <button><MoreHorizontal /><span>More</span></button>
          </nav>
        </section>

        <aside id="workspace-sidebar" className={`sidebar ${sidebarOpen ? 'open' : ''}`} aria-label={`${workspaceName} channels`}>
          <div className="workspace-title"><div><strong>{workspaceName} <ChevronDown size={14} /></strong></div><button className="workspace-settings" aria-label="Workspace settings"><Settings /></button><button className="compose-new" aria-label="New message"><SquarePen /></button><button className="close-sidebar" aria-label="Close channel list" onClick={() => setSidebarOpen(false)}><X /></button></div>
          <button className="sidebar-search"><ListFilter size={15} /> <span>Find a conversation…</span></button>
          <button className="sidebar-item"><SidebarThreads size={16} /> Threads</button>
          <button className="sidebar-item"><Headphones size={16} /> Huddles</button>
          <button className="sidebar-item"><Drafts size={16} /> Drafts &amp; sent</button>
          <button className="sidebar-item"><Directories size={16} /> Directories</button>
          <button className="sidebar-item"><CheckCircle2 size={16} /> 2 tasks left</button>
          <div className="sidebar-divider" />
          <button className="sidebar-item"><Star size={16} /> Starred</button>
          <p className="starred-empty">Drag and drop important stuff here</p>
          <div className="sidebar-section channel-list">
            <p title={standalone ? undefined : `${defaultChannels.length} channels will be added by Hack Club Auth`}><ChevronDown size={14} /> Channels</p>
            {joinedChannels.map((name) => {
              const unread = name === 'happenings' ? 4 : name === 'stardance-help' || name === 'lounge' ? 1 : 0
              return <button key={name} className={`${!directMessage && channel === name ? 'selected' : ''} ${unread ? 'unread' : ''} ${targetLesson === 'channels' && name === config.training.channel_target ? 'target-sidebar' : ''} ${targetLesson === 'leave-channel' && name === config.training.practice_channel ? 'leave-channel-sidebar target-sidebar' : ''}`} onClick={() => selectChannel(name)} onContextMenu={(event) => openChannelContextMenu(event, name)}><Hash size={16} /> <span>{name}</span>{unread > 0 && <i>{unread}</i>}</button>
            })}
            <button onClick={() => { setDirectMessage(null); setChannelView('discover'); setSidebarOpen(false) }}><Plus size={16} /> Add channels</button>
          </div>
          <div className="sidebar-section dm-section">
            <p><ChevronDown size={14} /> Direct messages</p>
            {report && spamDelivered && <button
              aria-label={spamSender!}
              className={`${directMessage === spamSender ? 'selected' : ''} ${spamRead ? '' : 'unread'} ${targetLesson === 'safety' && reportPhase === 'notice' ? 'spam-dm' : ''}`}
              onClick={() => selectDirectMessage(spamSender!)}
            ><span className="dm-dot" style={{ background: report.spam.from.color }}>{spamSender![0]}{report.spam.from.avatar && <img src={assetUrl(report.spam.from.avatar)} alt="" onError={hideBrokenImage} />}<i /></span> {spamSender}{!spamRead && <i className="dm-unread-count">1</i>}</button>}
            <button aria-label="Nova" className={directMessage === 'Nova' ? 'selected' : ''} onClick={() => selectDirectMessage('Nova')}><span className="dm-dot avatar-nova">N<i /></span> Nova</button>
            <button aria-label="Mika" className={directMessage === 'Mika' ? 'selected' : ''} onClick={() => selectDirectMessage('Mika')}><span className="dm-dot avatar-mika">M<i /></span> Mika</button>
            <button><Plus size={16} /> Add teammates</button>
          </div>
        </aside>

        <section className={`conversation ${directMessage ? 'direct-conversation' : ''} ${reportPhase === 'find' && directMessage === spamSender || reportPhase === 'submit' ? 'reading-report-dm' : ''}`}>
          <header className="channel-header">
            <button className="mobile-channel-back" aria-label="Open channel list" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}><ChevronLeft /></button>
            <div className="channel-heading">{!directMessage && <button aria-label="Star channel"><Star size={17} /></button>}<h2>{directMessage ? <UserRound size={21} /> : <Hash size={21} />} <span>{directMessage ?? channel}</span></h2><span className="mobile-channel-meta">{directMessage ? 'Direct message' : `${memberCount} members`}</span><p>{directMessage ? channelPurpose : <SlackText text={channelTopic ?? channelPurpose} emoji={config.emoji} />}</p></div>
            <div className="header-actions">
              {!directMessage && <button className="channel-member-count" aria-label={`${memberCount} members`}><UserRound size={17} /><span>{memberCount}</span></button>}
              <button
                className={`huddle-button ${targetLesson === 'huddles' ? 'target-pulse' : ''}`}
                aria-label={defaultLessonCopy.huddles.title}
                disabled={activeLesson !== 'huddles'}
                onClick={() => { confetti.reset(); setHuddleConversation(directMessage ?? `#${channel}`) }}
              ><Headphones size={17} /><ChevronDown size={14} /></button>
              <div className="notification-wrap">
                <button className={targetLesson === 'notifications' ? 'target-pulse' : ''} aria-label="Notification settings" onClick={() => setNotificationsOpen((value) => !value)}>{notificationMode === 'Mentions & DMs' ? <BellRing size={19} /> : <Bell size={19} />}</button>
                {notificationsOpen && <div className="notification-menu"><strong>Notify me about…</strong>{['All new messages', 'Mentions & DMs', 'Nothing'].map((mode) => <button key={mode} onClick={() => { setNotificationMode(mode); setNotificationsOpen(false); if (mode === 'Mentions & DMs') completeLesson('notifications') }}><span>{mode}</span>{notificationMode === mode && <Check size={17} />}</button>)}</div>}
              </div>
              <button aria-label="Search in channel"><Search size={19} /></button>
              <div className={`channel-actions-wrap ${targetLesson === 'leave-channel' && !directMessage && channel === config.training.practice_channel ? 'target-pulse' : ''}`}>
                <button ref={channelActionsRef} className="channel-actions-trigger" aria-label="More channel actions" aria-haspopup="menu" aria-expanded={channelActionsOpen} aria-controls={channelActionsOpen ? 'channel-actions-menu' : undefined} disabled={activeLesson !== 'leave-channel' || Boolean(directMessage) || !joinedChannels.includes(channel)} onClick={() => { setNotificationsOpen(false); setChannelContext(null); setChannelActionsOpen((value) => !value) }}><MoreHorizontal size={20} /></button>
                {channelActionsOpen && <div id="channel-actions-menu" className="channel-actions-menu" role="menu" aria-label="Channel actions" style={channelContext ? { position: 'fixed', left: channelContext.left, top: channelContext.top, right: 'auto' } : undefined}>
                  <button className="leave-channel-action" role="menuitem" autoFocus onClick={leaveChannel}>Leave channel</button>
                </div>}
              </div>
            </div>
          </header>
          {!directMessage && <nav className="channel-tabs" aria-label="Channel tabs">
            {channelTabs.map((tab) => <button key={tab.view} className={channelView === tab.view ? 'active' : ''} onClick={() => setChannelView(tab.view)}>
              {tab.icon === 'messages' && <MessageCircle size={15} />}
              {tab.icon === 'files' && <FileText size={15} />}
              {tab.icon === 'pins' && <Star size={15} />}
              {tab.emoji ? (config.emoji?.[tab.emoji] ? <img className="tab-emoji" src={config.emoji[tab.emoji]} alt="" /> : <span className="tab-emoji">{standardEmoji[tab.emoji]}</span>)
                : tab.icon === 'canvas' ? <FileText size={15} /> : tab.icon === 'folder' ? <Folder size={15} /> : null}
              {tab.label}
            </button>)}
            <button className="add-tab" aria-label="Add tab"><Plus size={17} /></button>
          </nav>}

          {!directMessage && channelView !== 'messages' && <div className="channel-canvas" aria-live="polite">
            {channelView === 'guide' && <>
              <div className="canvas-heading"><span>CANVAS</span><h1>Your Guide to using Slack</h1></div>
              <div className="canvas-grid">
                {(['channels', 'messages', 'threads', 'search'] as LessonId[]).map((lesson) => {
                  const copy = config.copy?.lessons?.[lesson] ?? defaultLessonCopy[lesson]
                  return <article key={lesson}><MessageCircle /><div><h2>{resolveProgramCopy(copy.title, config)}</h2><p>{resolveProgramCopy(copy.body, config)}</p></div></article>
                })}
              </div>
            </>}
            {channelView === 'discover' && <>
              <div className="canvas-heading"><span>CHANNEL BROWSER</span><h1>Public and active personal channels you can join</h1></div>
              <div className="discovery-list">
                {recommendedChannels.map((name) => <article key={name}>
                  <div className="discovery-icon"><Hash /></div>
                  <div><h2>{name}</h2></div>
                  <div className="discovery-actions"><button onClick={() => selectChannel(name)}>Preview</button><button className="join-button" disabled={joinedChannels.includes(name)} onClick={() => joinChannel(name)}>{joinedChannels.includes(name) ? 'Joined' : 'Join channel'}</button></div>
                </article>)}
              </div>
            </>}
            {channelView === 'whats-on' && <>
              <div className="canvas-heading"><span>CANVAS</span><h1>Read the newest edition of #happenings</h1></div>
              <div className="canvas-links"><button onClick={() => joinedChannels.includes('happenings') ? selectChannel('happenings') : joinChannel('happenings', true)}><Hash /> happenings <ChevronRight /></button><button onClick={() => joinedChannels.includes('announcements') ? selectChannel('announcements') : joinChannel('announcements', true)}><Hash /> announcements <ChevronRight /></button></div>
            </>}
            {channelView === 'support' && <>
              <div className="canvas-heading"><span>CANVAS</span><h1>Get Support</h1></div>
              <div className="support-routes">
                <button onClick={() => joinedChannels.includes('identity-help') ? selectChannel('identity-help') : joinChannel('identity-help', true)}><span>🔐</span><div><strong>#identity-help</strong></div><ChevronRight /></button>
                {config.support && <button onClick={() => selectChannel(config.support!.channel)}><span>🛟</span><div><strong>#{config.support.channel}</strong></div><ChevronRight /></button>}
                <button onClick={() => joinedChannels.includes('hardware') ? selectChannel('hardware') : joinChannel('hardware', true)}><span>🔧</span><div><strong>#hardware</strong></div><ChevronRight /></button>
              </div>
            </>}
            {channelView === 'faq' && <>
              <div className="canvas-heading"><span>CANVAS</span><h1>{channel === 'identity-help' ? 'Identity FAQ' : channel === 'help' ? 'Hack Club help FAQ' : config.support?.faq_title ?? `${config.program.name} FAQ`}</h1>{config.support && channel === config.support.channel && <p>{config.support.faq_intro}</p>}</div>
              <div className="faq-list">
                {config.support && channel === config.support.channel ? <>
                  {config.support.faq.map((item, index) => <details key={item.question} open={index === 0}><summary>{item.question}</summary><p>{item.answer}</p></details>)}
                </> : null}
              </div>
            </>}
            {channelView === 'files' && <>
              <div className="canvas-heading"><h1>Files & links</h1></div>
              <div className="file-list">{messages.filter((message) => message.attachment).map((message) => <article key={message.id}><FileText /><div><strong>{message.attachment!.title}</strong></div></article>)}</div>
            </>}
            {!['guide', 'discover', 'whats-on', 'support', 'faq', 'files', 'pins'].includes(channelView) && <div className="canvas-heading"><h1>{channelTabs.find((tab) => tab.view === channelView)?.label}</h1></div>}
            {channelView === 'pins' && <>
              <div className="canvas-heading"><h1>Pins</h1></div>
              <div className="pin-list">{messages.filter((message) => message.pinned).map((message) => <article key={message.id}><Star /><div><strong>{message.author}</strong><p>{message.body}</p></div></article>)}</div>
            </>}
          </div>}

          {(directMessage || channelView === 'messages') && <div className="messages" ref={messageListRef} aria-live="polite">
            {(!introComplete || directMessage) && <div className="channel-intro"><div>{directMessage ? <UserRound /> : <Hash />}</div><h1>{directMessage ? directMessage : `Welcome to #${channel}!`}</h1><p>{directMessage ? channelPurpose : <SlackText text={channelPurpose} emoji={config.emoji} />}</p></div>}
            {introComplete && !directMessage && <div className="history-status"><span>Today <ChevronDown /></span><p>Loading history…</p></div>}
            {visibleMessages.map((message) => (
              <article className={`message ${message.ephemeral ? 'ephemeral-message' : ''}`} key={message.id}>
                <Avatar message={message} />
                <div className="message-content">
                  <div className="message-meta"><strong>{message.author}</strong>{message.bot && <span className="bot-label">APP</span>}<time>{message.time}</time>{message.ephemeral && <span className="ephemeral-label">Only visible to you</span>}</div>
                  <p>{renderMessageBody(message.body)}</p>
                  {message.forwarded && <blockquote className="forwarded-message"><strong>{message.forwarded.author}</strong><time>{message.forwarded.time}</time><p>{renderMessageBody(message.forwarded.body)}</p></blockquote>}
                  {message.pinned && <div className="pinned-label"><Star size={13} /> Pinned by channel organizers</div>}
                  {message.attachment && <div className="message-attachment"><div className="attachment-art"><Sparkles /></div><div><small>{message.attachment.eyebrow}</small><strong>{message.attachment.title}</strong><p>{message.attachment.description}</p>{message.attachment.url && <span>{message.attachment.url}</span>}</div></div>}
                  {!directMessage && message.id === 2 && <div className="message-tools">
                    <button className={targetLesson === 'reactions' ? 'target-action' : ''} aria-label={`Add a ${message.reactionEmoji ?? '⭐'} reaction`} onClick={() => addReaction(message.id)}><span>{message.reactionEmoji ?? '⭐'}</span> {message.reactions}</button>
                    {message.extraReactions?.map((reaction) => <button key={reaction.emoji}><span>{reaction.emoji}</span> {reaction.count}</button>)}
                    <button className="reaction-add" aria-label="Add a reaction" onClick={() => addReaction(message.id)}><SmilePlus /></button>
                    <button className={`reply-bar ${targetLesson === 'threads' && !threadOpen ? 'target-action' : ''}`} onClick={() => { setThreadMessageId(message.id); setThreadOpen(true) }}>
                      <ReplyFacepile /><strong>{message.replies} replies</strong><span>View thread</span><ChevronRight className="reply-bar-caret" aria-hidden="true" />
                    </button>
                  </div>}
                  {directMessage && (message.checkmark || message.replies) && <div className="message-tools reaction-row">
                    {message.checkmark && <button className="reacted" aria-label="white_check_mark, 1 reaction"><span>✅</span> 1</button>}
                    {message.checkmark && <button className="reaction-add" aria-label="Add a reaction"><SmilePlus /></button>}
                    {message.replies && <button className={`reply-bar ${reportPhase === 'submit' && message.id === reportMessageId && !threadOpen ? 'target-action' : ''}`} onClick={() => { setThreadMessageId(message.id); setThreadOpen(true) }}>
                      <span className="reply-facepile" aria-hidden="true"><span style={{ background: report?.moderator.color }}>{report?.moderator.avatar
                        ? <img src={assetUrl(report.moderator.avatar)} alt="" onError={hideBrokenImage} />
                        : report?.moderator.name[0]}</span></span>
                      <strong>{message.replies} {message.replies === 1 ? 'reply' : 'replies'}</strong><span>View thread</span><ChevronRight className="reply-bar-caret" aria-hidden="true" />
                    </button>}
                  </div>}
                  {!directMessage && message.id !== 2 && (message.reactions || message.replies) && <div className="message-tools reaction-row">
                    {message.reactions && <button aria-label={`${message.reactionEmoji ?? '✨'} ${message.reactions}`} onClick={() => addReaction(message.id)}><span>{message.reactionEmoji ?? '✨'}</span> {message.reactions}</button>}
                    {message.extraReactions?.map((reaction) => <button key={reaction.emoji}><span>{reaction.emoji}</span> {reaction.count}</button>)}
                    {message.reactions && <button className="reaction-add" aria-label={`Add a ${message.reactionEmoji ?? '✨'} reaction`} onClick={() => addReaction(message.id)}><SmilePlus /></button>}
                    {message.replies && <button className="reply-bar" onClick={() => { setThreadMessageId(message.id); setThreadOpen(true) }}>
                      <ReplyFacepile /><strong>{message.replies} {message.replies === 1 ? 'reply' : 'replies'}</strong><span>View thread</span><ChevronRight className="reply-bar-caret" aria-hidden="true" />
                    </button>}
                  </div>}
                </div>
                <div className="message-hover-actions">
                  <button tabIndex={-1} aria-hidden="true">{message.author === spamSender && activeLesson === 'safety' ? <SmilePlus /> : '🙂'}</button>
                  <button tabIndex={-1} aria-hidden="true" onClick={() => { setThreadMessageId(message.id); setThreadOpen(true) }}><MessageCircle /></button>
                  {report && directMessage === spamSender && message.author === spamSender && activeLesson === 'safety' && reportStatus !== 'pending' && !isActiveComplete && <button className="forward-message" aria-label="Forward message" title="Forward message…" onClick={() => setForwardMessage(message)}><Forward size={18} /></button>}
                  <button tabIndex={-1} aria-hidden="true"><MoreHorizontal /></button>
                </div>
              </article>
            ))}
          </div>}

          {(directMessage || channelView === 'messages') && !(!directMessage && isReadOnlyChannel(config, channel)) && <form className={`composer ${!threadOpen && (targetLesson === 'messages' || targetLesson === 'pings' || targetLesson === 'dms' && inLessonDM) ? 'target-composer' : ''}`} onSubmit={sendMessage}>
            <div className="format-bar" role="toolbar" aria-label="Formatting">
              <button type="button" aria-label="Bold"><strong>B</strong></button>
              <button type="button" aria-label="Italic"><em>I</em></button>
              <button type="button" aria-label="Underline"><span className="underline">U</span></button>
              <button type="button" aria-label="Strikethrough"><span className="strike">S</span></button>
              <i />
              <button type="button" aria-label="Link"><Link /></button>
              <button type="button" aria-label="Ordered list"><ListOrdered /></button>
              <button type="button" aria-label="Bulleted list"><List /></button>
              <i />
              <button type="button" aria-label="Blockquote"><Quote /></button>
              <button type="button" aria-label="Code"><Code /></button>
              <button type="button" aria-label="Code block"><SquareCode /></button>
              <span />
            </div>
            <div className="compose-row"><input ref={composerRef} value={draft} onChange={(event) => updateDraft(event.target.value, event.target.selectionStart ?? event.target.value.length)} onKeyDown={handleComposerKeyDown} placeholder={directMessage ? `Message ${directMessage}` : `Message #${channel}`} aria-label={directMessage ? `Message ${directMessage}` : `Message ${channel}`} aria-autocomplete="list" aria-controls={mentionMenuOpen ? 'mention-suggestions' : undefined} aria-expanded={mentionMenuOpen} /></div>
            {mentionMenuOpen && <div id="mention-suggestions" className="mention-menu" role="listbox" aria-label="People to ping"><strong>Ping someone</strong>{mentionMatches.map((member, index) => <button key={member.username} type="button" role="option" aria-selected={index === mentionActiveIndex} className={index === mentionActiveIndex ? 'active' : ''} onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setMentionActiveIndex(index)} onClick={() => selectMention(member.name)}><span className="dm-dot" style={{ background: member.color }}>{member.name[0]}<i /></span><span><b>{member.name}</b><small>@{member.username}</small></span><kbd>Enter</kbd></button>)}</div>}
            <div className="composer-actions" role="toolbar" aria-label="Composer actions"><div><button type="button" aria-label="Add attachment"><Plus /></button><button type="button" aria-label="Formatting"><strong>Aa</strong></button><button type="button" aria-label="Add emoji"><SmilePlus /></button><button type="button" className={targetLesson === 'pings' ? 'target-pulse' : ''} aria-label="Mention someone" onClick={openMentionMenu}><AtSign /></button><button type="button" className="mobile-composer-more" aria-label="More composer actions"><MoreHorizontal /></button><i className="action-divider" /><button type="button" aria-label="Record video"><Video /></button><button type="button" aria-label="Record audio"><Mic /></button><i className="action-divider" /><button type="button" aria-label="Run shortcut" className="shortcut-button">/</button></div><div className="send-actions"><button className="send-button" disabled={!draft.trim()} aria-label="Send message"><Send size={17} /></button><button type="button" className="send-options" disabled={!draft.trim()} aria-label="Schedule for later"><ChevronDown /></button></div></div>
            <div className="simulation-note"><ShieldCheck size={13} /> Practice mode · messages stay on this device</div>
          </form>}
          {!directMessage && channelView === 'messages' && isReadOnlyChannel(config, channel) && <div className="read-only-notice"><ShieldCheck /><div><strong>Only certain people can post in this channel</strong></div></div>}
          {threadOpen && threadMessage && <aside className="thread-panel">
            <header><div><strong>Thread</strong></div><div className="thread-header-controls"><button type="button" aria-label="More actions"><EllipsisVertical /></button><button aria-label="Close thread" onClick={() => setThreadOpen(false)}><X /></button></div></header>
            <div className="thread-messages" ref={threadListRef}>
              <article className="message"><Avatar message={threadMessage} /><div className="message-content"><div className="message-meta"><strong>{threadMessage.author}</strong>{threadMessage.bot && <span className="bot-label">APP</span>}<time>{threadMessage.time}</time></div><p>{threadMessage.body}</p>{threadMessage.forwarded && <blockquote className="forwarded-message"><strong>{threadMessage.forwarded.author}</strong><time>{threadMessage.forwarded.time}</time><p>{renderMessageBody(threadMessage.forwarded.body)}</p></blockquote>}</div></article>
              <div className="reply-count">{threadMessage.replies ?? 0} {(threadMessage.replies ?? 0) === 1 ? 'reply' : 'replies'}<span /></div>
              {report && directMessage === moderatorName && threadMessage.id === reportMessageId && reportStatus !== 'none' ? <>
                <article className="message compact shroud-prompt">
                  <div className="avatar small-avatar" style={{ background: report.moderator.color }}>{report.moderator.name[0]}{report.moderator.avatar && <img src={assetUrl(report.moderator.avatar)} alt="" onError={hideBrokenImage} />}</div>
                  <div className="message-content">
                    <div className="message-meta"><strong>{report.moderator.name}</strong><span className="bot-label">APP</span><time>now</time></div>
                    {reportStatus === 'pending' ? <>
                      <p>{report.moderator.prompt.intro}</p>
                      <label className="shroud-checkbox">
                        <input type="checkbox" checked={reportWithUsername} onChange={(event) => setReportWithUsername(event.target.checked)} />
                        <span><strong>{report.moderator.prompt.anonymousOption}</strong><small>{report.moderator.prompt.anonymousOptionHint}</small></span>
                      </label>
                      <div className="shroud-actions">
                        <button type="button" className={`block-button primary ${reportPhase === 'submit' ? 'target-action' : ''}`} onClick={submitReport}>{report.moderator.prompt.submit}</button>
                        <button type="button" className="block-button danger" onClick={cancelReport}>{report.moderator.prompt.cancel}</button>
                      </div>
                    </> : <p>{reportStatus === 'cancelled'
                      ? report.moderator.prompt.cancelled
                      : reportWithUsername ? report.moderator.prompt.submitted : report.moderator.prompt.submittedAnonymously}</p>}
                  </div>
                </article>
              </> : config.support && channel === config.support.channel ? <>
                <article className="message compact support-bot-reply"><div className="avatar support-bot-avatar">{config.support.bot_name[0]}</div><div className="message-content"><div className="message-meta"><strong>{config.support.bot_name}</strong><span className="bot-label">APP</span><time>just now</time></div><p>{config.support.acknowledgement.replaceAll('{{author}}', threadMessage.author).replaceAll('{{program}}', config.program.name)}</p><button className="thread-faq-link" onClick={() => { setThreadOpen(false); setChannelView('faq') }}><FileText /> {config.support.faq_title}</button><div className="support-ticket-row"><button disabled={resolvedThreads.includes(threadMessage.id)} onClick={() => setResolvedThreads((current) => [...current, threadMessage.id])}>{resolvedThreads.includes(threadMessage.id) ? <><Check /> Resolved</> : 'Mark as resolved'}</button></div></div></article>
              </> : <>
                <article className="message compact"><div className="avatar small-avatar">L</div><div className="message-content"><div className="message-meta"><strong>Leo</strong><time>9:45 AM</time></div><p>This is lovely! Maybe each star could play one note?</p></div></article>
                <article className="message compact"><div className="avatar small-avatar orange">A</div><div className="message-content"><div className="message-meta"><strong>Aria</strong><time>9:46 AM</time></div><p>Yes! I can help test it on mobile too.</p></div></article>
              </>}
              {(threadReplies[threadKey] ?? []).map((reply) => <article className="message compact" key={reply.id}><Avatar message={reply} /><div className="message-content"><div className="message-meta"><strong>{reply.author}</strong><time>{reply.time}</time></div><p>{renderMessageBody(reply.body)}</p></div></article>)}
            </div>
            <form className={`thread-composer ${targetLesson === 'threads' && threadOpen ? 'target-composer' : ''}`} onSubmit={sendThreadReply}>
              <div className="format-bar" role="toolbar" aria-label="Formatting">
                <button type="button" aria-label="Bold"><strong>B</strong></button>
                <button type="button" aria-label="Italic"><em>I</em></button>
                <button type="button" aria-label="Underline"><span className="underline">U</span></button>
                <button type="button" aria-label="Strikethrough"><span className="strike">S</span></button>
                <i />
                <button type="button" aria-label="Link"><Link /></button>
                <button type="button" aria-label="Ordered list"><ListOrdered /></button>
                <button type="button" aria-label="Bulleted list"><List /></button>
                <i />
                <button type="button" aria-label="Code"><Code /></button>
                <button type="button" aria-label="Code block"><SquareCode /></button>
                <span />
              </div>
              <div className="compose-row"><input value={threadDraft} onChange={(event) => setThreadDraft(event.target.value)} placeholder="Reply to thread…" aria-label={`Reply to ${threadMessage.author}`} autoFocus /></div>
              {!directMessage && <label className="also-send">
                <input type="checkbox" checked={alsoSendToChannel} onChange={(event) => setAlsoSendToChannel(event.target.checked)} />
                <span>Also send to <strong>#{channel}</strong></span>
              </label>}
              <div className="composer-actions" role="toolbar" aria-label="Composer actions">
                <div>
                  <button type="button" aria-label="Add attachment"><Plus /></button>
                  <button type="button" aria-label="Formatting"><strong>Aa</strong></button>
                  <button type="button" aria-label="Add emoji"><SmilePlus /></button>
                  <button type="button" aria-label="Mention someone"><AtSign /></button>
                  <button type="button" aria-label="More reply actions"><MoreHorizontal /></button>
                </div>
                <div className="send-actions">
                  <button className="send-button" disabled={!threadDraft.trim()} aria-label="Send reply"><Send size={17} /></button>
                  <button type="button" className="send-options" disabled={!threadDraft.trim()} aria-label="Schedule reply for later"><ChevronDown /></button>
                </div>
              </div>
            </form>
          </aside>}
        </section>

        {huddleConversation && <Huddle conversation={huddleConversation} onCancel={() => setHuddleConversation(null)} onJoin={() => { completeLesson('huddles'); setHuddleConversation(null) }} />}

        {forwardMessage && report && <ForwardMessage message={forwardMessage} recipient={report.moderator} onCancel={() => setForwardMessage(null)} onForward={forwardReport}>{guideCard}</ForwardMessage>}

        {!allComplete && !huddleConversation && !forwardMessage && <>
          {(!spotlight || spotlightInPanel) && <div className="guide-dim" />}
          {spotlight && <>
            <motion.div
              className={`guide-spotlight ${spotlightInPanel ? 'guide-spotlight--in-panel' : ''}`}
              initial={false}
              animate={{ left: spotlight.left, top: spotlight.top, width: spotlight.width, height: spotlight.height }}
              transition={spotlightSpring}
            />
            {!spotlightInPanel && !(reportPhase === 'submit' && threadOpen) && !(activeLesson === 'threads' && threadOpen) && spotlight.top > 82 && <motion.div
              className="guide-arrow"
              initial={false}
              animate={{ left: spotlight.left + spotlight.width / 2 - 18, top: spotlight.top - 74 }}
              transition={spotlightSpring}
              aria-hidden="true"
            >
              {[0, 1, 2].map((item) => <GuideChevronDown key={item} />)}
            </motion.div>}
          </>}

          <motion.div
            className={`coach-anchor ${mentionMenuOpen ? 'coach-under-mention' : ''} ${searchOpen ? 'coach-beside-panel' : ''}`}
            initial={false}
            animate={{ x: guidePosition?.left ?? 0, y: guidePosition?.top ?? 0 }}
            transition={hasPlaced ? guideSpring : { duration: 0 }}
          >
            {guideCard}
          </motion.div>
        </>}


        {searchOpen && <div className="modal-backdrop" onMouseDown={() => setSearchOpen(false)}><section ref={searchDialogRef} className="search-modal" role="dialog" aria-modal="true" aria-label="Search messages, people, and channels" onKeyDown={handleSearchDialogKeyDown} onMouseDown={(event) => event.stopPropagation()}>
          <form onSubmit={runSearch}><Search /><input value={searchQuery} onChange={(event) => { setSearchQuery(event.target.value); setSearched(false); setSearchActiveIndex(-1) }} onKeyDown={handleSearchKeyDown} placeholder="Search messages, people, and channels" aria-label="Search messages, people, and channels" aria-autocomplete="list" aria-controls={searchQuery.trim() ? 'search-suggestions' : undefined} aria-expanded={Boolean(searchQuery.trim())} /><button type="button" aria-label="Close search" onClick={() => setSearchOpen(false)}><X /></button></form>
          {searchQuery.trim() && (!searched || searchSuggestions.length > 0) ? <div id="search-suggestions" className="search-suggestions" role="listbox" aria-label="Search suggestions">
            {searchSuggestions.some((suggestion) => suggestion.type === 'channel') && <p>Channels</p>}
            {searchSuggestions.map((suggestion, index) => suggestion.type === 'channel' ? <button key={`channel-${suggestion.name}`} type="button" className={index === searchActiveIndex ? 'active' : ''} onMouseEnter={() => setSearchActiveIndex(index)} onClick={() => selectSearchSuggestion(suggestion)}><span className="suggestion-icon"><Hash /></span><span role="option" aria-selected={index === searchActiveIndex}><strong>{suggestion.name}</strong><small>Channel</small></span><ChevronRight /></button> : null)}
            {searchSuggestions.some((suggestion) => suggestion.type === 'member') && <p>People</p>}
            {searchSuggestions.map((suggestion, index) => suggestion.type === 'member' ? <button key={`member-${suggestion.member.username}`} type="button" className={`${index === searchActiveIndex ? 'active ' : ''}${suggestion.member.name === searchSpotlightMember ? 'dm-search-result' : ''}`} aria-label={`Open DM with ${suggestion.member.name}`} onMouseEnter={() => setSearchActiveIndex(index)} onClick={() => selectSearchSuggestion(suggestion)}><span className="search-avatar" style={{ background: suggestion.member.color }}>{suggestion.member.name[0]}{suggestion.member.avatar && <img src={suggestion.member.avatar} alt="" onError={hideBrokenImage} />}</span><span role="option" aria-selected={index === searchActiveIndex}><strong>{suggestion.member.name}</strong><small>@{suggestion.member.username} · Direct message</small></span><ChevronRight /></button> : null)}
            {!searched && <button type="submit" className="search-all" onClick={() => { setSearched(true); setSearchActiveIndex(-1); completeSearchIfMatched() }}><span className="suggestion-icon"><Search /></span><span><strong>Search for “{searchQuery}”</strong><small>Messages, files, and more</small></span><kbd>Enter</kbd></button>}
          </div> : null}
          {!searched && !searchQuery.trim() ? searchSpotlightMember
            ? <div className="search-empty"><UserRound /><h3>Find {searchSpotlightMember}</h3><p>Type <button onClick={() => setSearchQuery(searchSpotlightMember)}>{searchSpotlightMember}</button> to find their {workspaceName} account.</p></div>
            : <div className="search-empty"><Sparkles /><h3>Search across {workspaceName}</h3><div><kbd>Enter</kbd> to search</div></div>
            : null}
          {searched && <div className="search-results message-search-results">
            <div className="search-results-header"><div><strong>{searchResults.length} {searchResults.length === 1 ? 'result' : 'results'}</strong><span> for “{searchQuery}”</span></div><button type="button">Most relevant <ChevronDown /></button></div>
            <div className="search-filter-row"><span>Messages</span>{parsedSearch.scope && <span><Hash size={12} /> In: {parsedSearch.scope}</span>}<button type="button">From</button><button type="button">After</button></div>
            {searchResults.map((result) => <button key={`${result.channel}-${result.message.id}`} onClick={() => selectSearchSuggestion({ type: 'channel', name: result.channel })}>
              <Hash />
              <div><strong>{result.channel}</strong>{result.message.author && <span className="search-result-meta"><b>{result.message.author}</b> · {result.message.time}{result.message.replies ? ` · ${result.message.replies} replies` : ''}</span>}{result.message.body && <p>{result.message.body}</p>}</div>
            </button>)}
            {searchResults.length === 0 && <div className="no-results"><Search /><h3>No messages found</h3></div>}
          </div>}
        </section></div>}

        {allComplete && <div className="modal-backdrop completion-backdrop"><section className="completion-modal">
          <div className="completion-mark"><GuideCheck size={30} /></div>
          <p className="completion-step">Step {lessons.length + 1} of {lessons.length + 1} · Complete</p>
          <h1>Congrats!<br /><span>You’ve learned Slack.</span></h1>
          {standalone ? <p role="status">You're done — you can close this tab.</p> : <>
            <p>{returnsToFlow ? 'You’re all set. We’re sending you back to continue where you left off.' : `You’re all set. Continue to ${config.program.name} to join the community.`}</p>
            <a href={completionUrl} onClick={() => onboardingTracker?.handoff(returnsToFlow ? 'return' : 'auth', 'click')}>{returnsToFlow ? 'Return to your flow' : `Continue to ${config.program.name}`} <GuideChevronRight size={19} /></a>
            <small>Redirecting automatically…</small>
          </>}
        </section></div>}
      </main>
    </MotionConfig>
  )
}

export default App
