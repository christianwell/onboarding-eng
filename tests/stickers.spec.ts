import { expect, test } from '@playwright/test'

test('the Stickers tour returns to the shipping step after its four lessons', async ({ page }) => {
  test.setTimeout(60000)
  await page.goto('/program/stickers?return_to=https%3A%2F%2Fstickers.hackclub.com%2Fstart.html%23shipping')
  const guide = page.getByRole('dialog', { name: 'Stickers onboarding guide' })
  await expect(guide).toBeVisible()
  await guide.getByRole('button', { name: 'Let’s get started' }).click()

  await expect(guide.getByText('Open the sidebar, and then choose #stickers.')).toBeVisible()
  await page.getByRole('complementary', { name: 'Hack Club channels' }).getByRole('button', { name: 'stickers', exact: true }).click()
  await expect(guide.getByRole('heading', { name: 'Replies belong in threads' })).toBeVisible()

  await page.getByRole('button', { name: '2 replies View thread', exact: true }).click()
  await expect(guide.getByRole('heading', { name: 'Replies belong in threads' })).toBeVisible()
  await page.getByRole('button', { name: 'Close thread' }).click()
  await page.getByRole('button', { name: '2 replies View thread', exact: true }).click()
  await page.getByRole('textbox', { name: 'Reply to Nova' }).fill('Looks great!')
  await page.getByRole('button', { name: 'Send reply', exact: true }).click()
  await expect(guide.getByRole('heading', { name: 'Send Christian a direct message' })).toBeVisible()

  await page.getByRole('button', { name: /Search Hack Club/ }).click()
  await page.getByPlaceholder('Search messages, people, and channels').fill('Christian')
  await page.getByRole('button', { name: 'Open DM with Christian' }).click()
  await expect(guide.getByRole('heading', { name: 'Send Christian a direct message' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Message Christian', exact: true }).fill('Hello Christian!')
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(guide.getByRole('heading', { name: /Oh, looks like you got a DM!/ })).toBeVisible()

  await page.getByRole('button', { name: /Jan adultman/ }).click()
  await page.getByRole('button', { name: 'Forward message', exact: true }).click()
  const forward = page.getByRole('dialog', { name: 'Forward message', exact: true })
  await forward.getByRole('textbox', { name: 'Forward to' }).fill('@shroud')
  await forward.getByRole('button', { name: 'shroud APP', exact: true }).click()
  await forward.getByRole('button', { name: 'Forward', exact: true }).click()
  await page.getByRole('button', { name: '1 reply View thread' }).click()
  await expect(page.locator('.completion-modal')).toHaveCount(0)
  await page.getByRole('button', { name: 'Submit', exact: true }).click()

  const complete = page.locator('.completion-modal')
  await expect(complete).toBeVisible()
  await expect(complete.getByRole('link', { name: 'Return to your flow' })).toHaveAttribute(
    'href', 'https://stickers.hackclub.com/start.html?onboarding=complete&program=stickers#shipping',
  )
})

test('the Stickers lesson is reachable on a narrow phone and returns to local development', async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 510 })
  await page.goto('/program/stickers/step/channels?return_to=http%3A%2F%2Flocalhost%3A5210%2Fstart.html%23shipping')
  await expect(page.getByText('Open the sidebar, and then choose #stickers.')).toBeVisible()
  await page.getByRole('button', { name: 'Open channel list' }).click()
  await page.getByRole('region', { name: 'Hack Club home' }).getByRole('button', { name: 'stickers', exact: true }).click()
  const complete = page.locator('.completion-modal')
  await expect(complete).toBeVisible()
  await expect(complete.getByRole('link', { name: 'Return to your flow' })).toHaveAttribute(
    'href', 'http://localhost:5210/start.html?onboarding=complete&program=stickers#shipping',
  )
})
