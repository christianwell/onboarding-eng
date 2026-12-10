import { describe, expect, it } from 'vitest'
import { getCompletionUrl, getDefaultChannels, getProgramSlug, getProgramStep, getStepChannel, lessonIds, validateProgram } from './program'

const config = {
  program: { name: 'Stardance', slug: 'stardance', color: '#6c5ce7', logo: '/logo.svg', tagline: 'Build!' },
  training: { lessons: ['channels', 'messages'], channel_target: 'stardance', practice_channel: 'stardance' },
  channels: {
    default: [
      { label: 'Welcome', channels: ['welcome'] },
      { label: 'My program', channels: ['stardance', 'stardance-help'] },
    ],
    recommended: ['code'],
  },
  completion: {
    auth_url: 'https://example.com',
    entry_channel: 'stardance',
    return_origins: ['https://stardance.hackclub.com'],
  },
}

describe('program configuration', () => {
  it('finds the program slug from root or program URLs', () => {
    expect(getProgramSlug('/')).toBe('slack')
    expect(getProgramSlug('/program/stardance')).toBe('stardance')
    expect(getProgramSlug('/onboarding-eng/program/slack', '/onboarding-eng/')).toBe('slack')
    expect(getProgramSlug('/onboarding-eng/', '/onboarding-eng/')).toBe('slack')
  })

  it('resolves shareable lesson URLs without treating the step as a program', () => {
    for (const lesson of lessonIds) {
      expect(getProgramSlug(`/step/${lesson}`)).toBe('slack')
      expect(getProgramStep(`/step/${lesson}`)).toBe(lesson)
    }
    expect(getProgramSlug('/program/stardance/step/messages')).toBe('stardance')
    expect(getProgramSlug('/onboarding-eng/step/threads', '/onboarding-eng/')).toBe('slack')
    expect(getProgramStep('/program/stardance/step/messages/')).toBe('messages')
    expect(getProgramStep('/slack')).toBeNull()
    expect(() => getProgramStep('/step/')).toThrow('Invalid step URL')
    expect(() => getProgramStep('/step/threads/extra')).toThrow('Invalid step URL')
  })

  for (const lesson of ['search', 'leave-channel']) {
    it(`resolves channel-targeted ${lesson} links with literal or encoded hashes`, () => {
      for (const suffix of ['#stardance', '%23stardance', 'stardance']) {
        const url = new URL(`/step/${lesson}+${suffix}`, 'https://onboarding.example')
        expect(getProgramStep(url.pathname)).toBe(lesson)
        expect(getProgramSlug(url.pathname)).toBe('slack')
        expect(getStepChannel(url.href)).toBe('stardance')
      }
      expect(getStepChannel(`https://onboarding.example/program/stardance/step/${lesson}+#new-channel`)).toBe('new-channel')
      expect(getStepChannel(`https://onboarding.example/step/${lesson}`)).toBeNull()
      expect(getStepChannel('https://onboarding.example/slack#code')).toBeNull()
      for (const suffix of ['', '#', '#two words', '%ZZ', '#../code']) {
        expect(() => getStepChannel(`https://onboarding.example/step/${lesson}+${suffix}`)).toThrow()
      }
    })
  }

  it('accepts known lesson IDs', () => {
    expect(validateProgram(config).program.name).toBe('Stardance')
    expect(getDefaultChannels(validateProgram(config))).toEqual(['welcome', 'stardance', 'stardance-help'])
  })

  it('preserves configured lesson order without duplicates', () => {
    expect(validateProgram(structuredClone(config)).training.lessons).toEqual(['channels', 'messages'])
    expect(validateProgram({
      ...structuredClone(config),
      training: { ...config.training, lessons: ['channels', 'threads', 'dms', 'threads', 'huddles', 'safety'] },
    }).training.lessons).toEqual(['channels', 'threads', 'dms', 'huddles', 'safety'])
  })

  it('rejects unknown lesson IDs', () => {
    expect(() => validateProgram({ ...config, training: { lessons: ['teleporting'] } })).toThrow('unknown lesson')
  })

  it('rejects an empty guide and read-only posting lessons', () => {
    expect(() => validateProgram({ ...config, training: { ...config.training, lessons: [] } })).toThrow('At least one training lesson')
    for (const lesson of ['messages', 'pings']) {
      expect(() => validateProgram({
        ...structuredClone(config),
        training: { ...config.training, lessons: [lesson] },
        channels: { ...config.channels, read_only: ['stardance'] },
      })).toThrow('practice channel must allow posting')
    }
    expect(validateProgram({
      ...structuredClone(config),
      training: { ...config.training, lessons: ['search'] },
      channels: { ...config.channels, read_only: ['stardance'] },
    }).training.lessons).toEqual(['search'])
  })

  it('requires the completion channel to be joined by default', () => {
    expect(() => validateProgram({
      ...config,
      completion: { ...config.completion, entry_channel: 'not-joined' },
    })).toThrow('entry channel must be one of the default channels')
  })

  it('returns to the calling flow with completion details', () => {
    expect(getCompletionUrl(
      validateProgram(config),
      'https://onboarding.example/program/stardance?return_to=https%3A%2F%2Fstardance.hackclub.com%2Fapply%3Fstep%3Dslack',
    )).toBe('https://stardance.hackclub.com/apply?step=slack&onboarding=complete&program=stardance')
  })

  it('falls back to Auth for an unsafe return URL', () => {
    expect(getCompletionUrl(validateProgram(config), 'https://onboarding.example/program/stardance?return_to=javascript:alert(1)')).toBe('https://example.com')
    expect(getCompletionUrl(validateProgram(config), 'https://onboarding.example/program/stardance?return_to=https%3A%2F%2Fevil.example%2Ffake')).toBe('https://example.com')
  })

  it('rejects incomplete branding before the loader tries to use it', () => {
    expect(() => validateProgram({ ...config, program: { ...config.program, logo: '' } })).toThrow('logo')
    expect(() => validateProgram({ ...config, program: { ...config.program, tagline: '' } })).toThrow('tagline')
  })

  it('rejects malformed completion URLs and origins', () => {
    expect(() => validateProgram({ ...config, completion: { ...config.completion, auth_url: 'javascript:alert(1)' } })).toThrow('HTTP or HTTPS URL')
    expect(() => validateProgram({ ...config, completion: { ...config.completion, return_origins: ['https://example.com/path'] } })).toThrow('without paths')
  })

  it('accepts human-written lesson, channel, and support configuration', () => {
    const customized = validateProgram({
      ...structuredClone(config),
      channels: { ...config.channels, read_only: ['welcome'] },
      copy: { lessons: { channels: {
        eyebrow: 'Eyebrow',
        title: 'Title',
        body: 'Body',
        task: 'Task',
        hint: 'Hint',
      } } },
      support: {
        channel: 'stardance-help',
        discussion_channel: 'stardance',
        bot_name: 'Support',
        acknowledgement: 'Acknowledgement',
        faq_title: 'FAQ',
        faq_intro: 'Introduction',
        faq: [{ question: 'Question', answer: 'Answer' }],
      },
    })

    expect(customized.copy?.lessons?.channels?.title).toBe('Title')
    expect(customized.channels.read_only).toEqual(['welcome'])
    expect(customized.support?.channel).toBe('stardance-help')
  })

  it('rejects incomplete copy and support configuration', () => {
    expect(() => validateProgram({ ...structuredClone(config), copy: { lessons: { channels: { title: 'Only a title' } } } })).toThrow('lesson copy')
    expect(() => validateProgram({
      ...structuredClone(config),
      support: { channel: 'stardance-help', discussion_channel: 'stardance' },
    })).toThrow('human-written')
  })

  it('checks channel details and custom emoji', () => {
    const base = structuredClone(config)
    expect(validateProgram({ ...structuredClone(base), channel_details: { stardance: { members: 1200, topic: 'Hi :wave:', tabs: [{ view: 'faq', title: 'FAQ' }] } } }).channel_details?.stardance.members).toBe(1200)
    expect(() => validateProgram({ ...structuredClone(base), channel_details: { stardance: { members: 1.5 } } })).toThrow('whole numbers')
    expect(() => validateProgram({ ...structuredClone(base), channel_details: { stardance: { tabs: [{ view: 'faq' }] } } })).toThrow('view and a title')
    expect(() => validateProgram({ ...structuredClone(base), emoji: { wave: 'javascript:alert(1)' } })).toThrow('Custom emoji')
  })
})
