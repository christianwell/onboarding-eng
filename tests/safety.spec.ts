import { expect, Page, test } from '@playwright/test'

async function openJan(page: Page) {
  await page.getByRole('button', { name: /Jan adultman/ }).click()
  await expect(page.locator('.messages')).toContainText("You're stinky and ugly!")
}

test('member counts belong to channels, not private conversations', async ({ page }) => {
  await page.goto('/slack/step/safety')
  const header = page.locator('.channel-header')
  await expect(header.getByRole('button', { name: /^[\d,]+ members$/ })).toBeVisible()
  await openJan(page)
  await expect(header.locator('.channel-member-count')).toHaveCount(0)
  await expect(header).toContainText('A private conversation with Jan adultman.')
  await page.getByRole('button', { name: 'Nova', exact: true }).click()
  await expect(header.locator('.channel-member-count')).toHaveCount(0)
  await expect(header).toContainText('A private conversation with Nova.')
  await page.locator('#workspace-sidebar').getByRole('button', { name: 'lounge', exact: false }).click()
  await expect(header.getByRole('button', { name: /^[\d,]+ members$/ })).toBeVisible()
  await page.reload()
  await openJan(page)
  await expect(header.locator('.channel-member-count')).toHaveCount(0)
})

for (const viewport of [{ width: 1440, height: 900 }, { width: 1272, height: 581 }, { width: 913, height: 338 }]) {
  test(`forwarding stays reachable at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('/step/safety')
    await openJan(page)
    await page.evaluate(() => document.fonts.ready)
    const trigger = page.getByRole('button', { name: 'Forward message', exact: true })
    const reachable = () => trigger.evaluate((button) => {
      const rect = button.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      // Keep CI failures actionable even when the obstruction is intermittent.
      return button.contains(hit) ? true : {
        button: rect.toJSON(), blockedBy: hit?.outerHTML.slice(0, 500) ?? 'outside viewport',
        guide: document.querySelector('.coach')?.getBoundingClientRect().toJSON(),
        messages: document.querySelector('.messages')?.getBoundingClientRect().toJSON(),
        scroll: document.querySelector('.messages')?.scrollTop,
        active: document.activeElement?.outerHTML.slice(0, 200),
      }
    })
    await expect.poll(reachable).toBe(true)
    await expect.poll(() => page.locator('.coach').evaluate((guide) => {
      const rect = guide.getBoundingClientRect()
      return rect.top >= 0 && rect.bottom <= innerHeight
    })).toBe(true)
    await trigger.click()
    await expect(page.getByRole('dialog', { name: 'Forward message', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Close forward message' }).click()
    await expect.poll(reachable).toBe(true)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect.poll(reachable).toBe(true)
    await page.setViewportSize(viewport)
    await expect.poll(reachable).toBe(true)
    await expect(page.locator('.completion-modal')).toHaveCount(0)
  })
}

async function forwardToShroud(page: Page, note = '') {
  await expect.poll(() => page.getByRole('button', { name: 'Forward message', exact: true }).evaluate((button) => {
    const action = button.getBoundingClientRect()
    const message = button.closest('article')!.getBoundingClientRect()
    const body = button.closest('article')!.querySelector('.message-content > p')!.getBoundingClientRect()
    return action.left > message.left + message.width / 2 && action.top < body.top
  })).toBe(true)
  await page.getByRole('button', { name: 'Forward message', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Forward message', exact: true })
  await dialog.getByRole('textbox', { name: 'Forward to' }).fill('@shroud')
  await dialog.getByRole('button', { name: 'shroud APP', exact: true }).click()
  // Do not let Playwright's click auto-scroll hide an offscreen primary action.
  await expect.poll(() => dialog.getByRole('button', { name: 'Forward', exact: true }).evaluate((button) => {
    const rect = button.getBoundingClientRect()
    return rect.top >= 0 && rect.bottom <= innerHeight
      && button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  })).toBe(true)
  if (note) await dialog.getByRole('textbox', { name: 'Add a note' }).fill(note)
  await dialog.getByRole('button', { name: 'Forward', exact: true }).click()
  await expect(page.locator('.channel-header h2')).toHaveText('shroud')
  await expect(page.locator('.messages .forwarded-message')).toContainText('Jan adultman')
  await expect(page.locator('.messages .forwarded-message')).toContainText("You're stinky and ugly!")
  await expect(page.locator('.completion-modal')).toHaveCount(0)
  await page.getByRole('button', { name: '1 reply View thread' }).click()
}

for (const withUsername of [false, true]) {
  test(`forwarding the original DM completes only on Submit (${withUsername ? 'named' : 'anonymous'})`, async ({ page }) => {
    await page.goto('/step/safety')
    await openJan(page)
    const note = withUsername ? 'This happened in my DMs.' : ''
    await forwardToShroud(page, note)
    if (note) await expect(page.locator('.thread-panel')).toContainText(note)
    await expect(page.locator('.thread-panel .forwarded-message')).toContainText("You're stinky and ugly!")
    const identity = page.getByRole('checkbox', { name: 'Include my username' })
    await expect(identity).not.toBeChecked()
    if (withUsername) await identity.check()
    await expect(page.locator('.completion-modal')).toHaveCount(0)
    await page.getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(page.locator('.completion-modal')).toBeVisible()
  })
}

test('dismissal, invalid recipients, and Cancel leave forwarding unfinished', async ({ page }) => {
  await page.goto('/step/safety')
  await openJan(page)
  const trigger = page.getByRole('button', { name: 'Forward message', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Forward message', exact: true })
  await trigger.click()
  await expect(dialog.getByRole('textbox', { name: 'Forward to' })).toBeFocused()
  await expect(dialog.getByRole('button', { name: 'Forward', exact: true })).toBeDisabled()
  await dialog.getByRole('textbox', { name: 'Forward to' }).fill('@Nova')
  await expect(dialog.getByRole('button', { name: 'shroud APP', exact: true })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Forward', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await trigger.click()
  await dialog.getByRole('button', { name: 'Close forward message' }).click()
  await trigger.click()
  await page.locator('.forward-backdrop').click({ position: { x: 5, y: 5 } })
  await trigger.click()
  await expect(dialog.getByRole('heading', { name: 'Forward this message' })).toBeVisible()
  await dialog.getByPlaceholder('Search for channel or person').fill('sh')
  await dialog.getByRole('button', { name: 'shroud APP', exact: true }).click()
  await expect(dialog.getByRole('textbox', { name: 'Add a note' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Forward', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('link', { name: 'Read the Hack Club Code of Conduct ↗' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Close forward message' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('link', { name: 'Read the Hack Club Code of Conduct ↗' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('button', { name: 'Forward', exact: true })).toBeFocused()
  await dialog.getByRole('button', { name: 'Remove shroud', exact: true }).click()
  await expect(dialog.getByRole('textbox', { name: 'Forward to' })).toBeFocused()
  await expect(dialog.getByRole('textbox', { name: 'Forward to' })).toHaveValue('')
  await expect(dialog.getByRole('button', { name: 'Forward', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.locator('.channel-header h2')).toHaveText('Jan adultman')
  await expect(page.locator('.completion-modal')).toHaveCount(0)
  await expect(page.locator('.messages .forwarded-message')).toHaveCount(0)
})

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  for (const narrow of [false, true]) {
    test(`forwarding keeps step guidance and targets the next action (${reducedMotion}, ${narrow ? 'narrow' : 'desktop'})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion })
      if (narrow) await page.setViewportSize({ width: 340, height: 510 })
      await page.goto(`/program/${narrow ? 'stardance' : 'slack'}/step/safety`)
      if (narrow) await page.getByRole('button', { name: 'Open channel list' }).click()
      await openJan(page)
      await page.getByRole('button', { name: 'Forward message', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Forward message', exact: true })
      const guide = dialog.getByRole('region', { name: /onboarding guide/ })
      await expect(guide).toBeVisible()
      await expect(guide.locator('.guide-step')).toHaveAttribute('aria-label', 'Step 1 of 2')
      await expect(guide.locator('.task-box')).toHaveText('YOUR TASKForward this message to @shroud.')
      await expect.poll(() => guide.locator('.task-box').evaluate((task) => {
        const rect = task.getBoundingClientRect()
        const card = task.closest('.coach')!.getBoundingClientRect()
        return rect.top >= card.top && rect.bottom <= card.bottom && card.top >= 0 && card.bottom <= innerHeight
      })).toBe(true)
      const target = dialog.locator('.forward-target')
      await expect(target).toHaveClass(/forward-to/)
      const arrow = target.locator('.forward-arrow')
      await expect(arrow).toBeVisible()
      await expect(arrow).toHaveAttribute('aria-hidden', 'true')
      await expect.poll(() => arrow.evaluate((element) => {
        const rect = element.getBoundingClientRect()
        const control = element.parentElement!.getBoundingClientRect()
        return rect.left >= control.left && rect.right <= control.right && rect.top >= control.top && rect.bottom <= control.bottom
      })).toBe(true)
      const chevron = arrow.locator('svg').first()
      const pulse = () => target.evaluate((element) => getComputedStyle(element, '::after').boxShadow)
      if (reducedMotion === 'no-preference') {
        const initial = await pulse()
        await expect.poll(pulse).not.toBe(initial)
        const opacity = await chevron.evaluate((element) => getComputedStyle(element).opacity)
        await expect.poll(() => chevron.evaluate((element) => getComputedStyle(element).opacity)).not.toBe(opacity)
      } else {
        await expect.poll(() => target.evaluate((element) => parseFloat(getComputedStyle(element, '::after').animationDuration))).toBeLessThan(0.001)
        await expect(chevron).toHaveCSS('animation-name', 'none')
        await expect(chevron).toHaveCSS('opacity', '1')
      }
      await dialog.getByRole('textbox', { name: 'Forward to' }).fill('@nobody')
      await expect(target).toHaveClass(/forward-to/)
      await dialog.getByRole('textbox', { name: 'Forward to' }).fill('@shroud')
      await expect(target).toHaveAccessibleName('shroud APP')
      await expect(arrow).toBeVisible()
      await dialog.getByRole('button', { name: 'shroud APP', exact: true }).click()
      await expect(target).toHaveAccessibleName('Forward')
      await target.scrollIntoViewIfNeeded()
      await expect(arrow).toBeVisible()
      await expect(dialog.locator('.forward-arrow')).toHaveCount(1)
      await expect(guide).toBeVisible()
      await dialog.getByRole('button', { name: 'Remove shroud', exact: true }).click()
      await expect(target).toHaveClass(/forward-to/)
      await expect(arrow).toBeVisible()
      await dialog.getByRole('textbox', { name: 'Forward to' }).fill('shroud')
      await dialog.getByRole('button', { name: 'shroud APP', exact: true }).click()
      await dialog.getByRole('button', { name: 'Forward', exact: true }).click()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByRole('heading', { name: 'Anonymous, or with your name on it?', exact: false })).toBeVisible()
      await expect(page.locator('.completion-modal')).toHaveCount(0)
      await page.getByRole('button', { name: '1 reply View thread' }).click()
      await page.getByRole('button', { name: 'Submit', exact: true }).click()
      await expect(page.locator('.completion-modal')).toBeVisible()
    })
  }
}

test('Shroud Cancel allows retry, switching conversations preserves the pending report, and reload starts fresh', async ({ page }) => {
  await page.goto('/step/safety')
  await openJan(page)
  await forwardToShroud(page, 'First attempt')
  await page.getByRole('checkbox', { name: 'Include my username' }).check()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.locator('.shroud-prompt')).toContainText('This report has been cancelled.')
  await expect(page.locator('.completion-modal')).toHaveCount(0)
  await page.getByRole('button', { name: 'Close thread' }).click()
  await openJan(page)
  await forwardToShroud(page)
  await expect(page.getByRole('checkbox', { name: 'Include my username' })).not.toBeChecked()
  await page.getByRole('button', { name: 'Close thread' }).click()
  await openJan(page)
  await page.getByRole('button', { name: 'Search Hack Club', exact: true }).click()
  await page.getByPlaceholder('Search messages, people, and channels').fill('@shroud')
  await page.getByRole('button', { name: 'Open DM with shroud' }).click()
  await page.getByRole('button', { name: '1 reply View thread' }).click()
  await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeVisible()
  await expect(page.locator('.thread-panel .forwarded-message')).toContainText('Jan adultman')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Oh, looks like you got a DM!', exact: false })).toBeVisible()
  await expect(page.locator('.completion-modal')).toHaveCount(0)
  await openJan(page)
  await expect(page.getByRole('button', { name: 'Forward message', exact: true })).toBeVisible()
})

for (const program of ['slack', 'stardance']) {
  test(`${program} keeps the surrounding lessons and advances only after Submit`, async ({ page }) => {
    await page.route(`**/programs/${program}/config.yaml`, async (route) => {
      const response = await route.fetch()
      const yaml = (await response.text()).replace(/  lessons:\n(?:    - [^\n]+\n)+/, '  lessons:\n    - channels\n    - safety\n    - notifications\n')
      await route.fulfill({ response, body: yaml })
    })
    await page.goto(`/program/${program}`)
    await page.getByRole('button', { name: 'Let’s get started' }).click()
    await page.locator('.channel-list').getByRole('button', { name: program === 'slack' ? 'slack-guide' : 'stardance', exact: true }).click()
    await openJan(page)
    await forwardToShroud(page)
    await expect(page.getByRole('heading', { name: 'Anonymous, or with your name on it?', exact: false })).toBeVisible()
    await page.getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Make notifications work for you', exact: false })).toBeVisible()
    await expect(page.locator('.completion-modal')).toHaveCount(0)
  })
}

for (const program of ['slack', 'stardance']) {
  test(`${program} forwarding and identity controls remain usable after resizing to a short mobile screen`, async ({ page }) => {
    if (program === 'slack') await page.setViewportSize({ width: 340, height: 510 })
    await page.goto(`/program/${program}/step/safety`)
    if (program === 'slack') await page.getByRole('button', { name: 'Open channel list' }).click()
    await openJan(page)
    await expect(page.getByRole('textbox', { name: 'Message Jan adultman', exact: true })).toBeFocused()
    await page.evaluate(() => document.fonts.ready)
    await page.setViewportSize({ width: 340, height: 510 })
    const trigger = page.getByRole('button', { name: 'Forward message', exact: true })
    await expect.poll(() => trigger.evaluate((button) => {
      const rect = button.getBoundingClientRect()
      const toolbar = button.parentElement!.getBoundingClientRect()
      const author = button.closest('article')!.querySelector('.message-meta')!.getBoundingClientRect()
      return toolbar.bottom <= author.top && button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
    })).toBe(true)
    await forwardToShroud(page)
    await page.setViewportSize({ width: 384, height: 354 })
    for (const control of [page.getByRole('checkbox', { name: 'Include my username' }), page.getByRole('button', { name: 'Submit', exact: true })]) {
      await expect.poll(() => control.evaluate((element) => {
        const rect = element.getBoundingClientRect()
        return rect.top >= 0 && rect.bottom <= innerHeight
          && element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
      })).toBe(true)
    }
    await page.getByRole('checkbox', { name: 'Include my username' }).check()
    await page.getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(page.locator('.completion-modal')).toBeVisible()
  })
}
