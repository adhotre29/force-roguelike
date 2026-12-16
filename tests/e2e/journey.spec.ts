import { expect, test } from '@playwright/test'

// Full journey on the sample pool (production build has no private library):
// new run -> fight -> miss -> refresh (state unchanged) -> finish the run ->
// advance the clock a day -> hunt the nemesis the miss created.
test('run, miss, refresh, finish, hunt nemesis', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-16T12:00:00') })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /FORCE/ })).toBeVisible()

  await page.getByRole('button', { name: /Short Climb/ }).click()
  // starting relic: take the first offered
  await page.getByRole('button', { name: /^Take / }).first().click()

  let missed = false
  let refreshed = false
  for (let step = 0; step < 120; step++) {
    if (await page.getByRole('button', { name: 'Climb again' }).isVisible().catch(() => false)) break
    const choiceA = page.getByRole('button', { name: 'Choice A', exact: true })
    if (await choiceA.isVisible().catch(() => false)) {
      const continueBtn = page.getByRole('button', { name: 'Continue', exact: true })
      if (await continueBtn.isVisible().catch(() => false)) {
        await continueBtn.click()
        continue
      }
      await choiceA.click()
      await page.getByRole('button', { name: 'Strike', exact: true }).click()
      await expect(continueBtn).toBeVisible()
      const body = await page.locator('body').innerText()
      if (!missed && /You take a hit|miss/i.test(body)) missed = true
      if (!refreshed) {
        const heartsBefore = await page.locator('[aria-label$="hearts"]').first().getAttribute('aria-label')
        await page.reload()
        // back into the run if we land on the title
        const cont = page.getByRole('button', { name: /Continue run/ })
        if (await cont.isVisible().catch(() => false)) await cont.click()
        await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible()
        const heartsAfter = await page.locator('[aria-label$="hearts"]').first().getAttribute('aria-label')
        expect(heartsAfter).toBe(heartsBefore) // refresh never restores a heart
        refreshed = true
      }
      await page.getByRole('button', { name: 'Continue', exact: true }).click()
      continue
    }
    const take = page.getByRole('button', { name: /^Take / }).first()
    if (await take.isVisible().catch(() => false)) {
      await take.click()
      continue
    }
    const node = page.locator('button[aria-label$=", reachable"]:not([disabled])').first()
    if (await node.isVisible().catch(() => false)) {
      await node.click()
      continue
    }
    const rest = page.getByRole('button', { name: /Heal|Rest|move on/i }).first()
    if (await rest.isVisible().catch(() => false)) {
      await rest.click()
      continue
    }
    await page.waitForTimeout(250)
  }
  await expect(page.getByRole('button', { name: 'Climb again' })).toBeVisible()
  expect(refreshed).toBe(true)

  // A day later, any nemesis bred by a miss is due in the Hunt.
  await page.clock.fastForward(25 * 60 * 60 * 1000)
  await page.goto('/')
  const hunt = page.getByRole('button', { name: /Hunt nemeses \(\d+ due\)/ })
  await expect(hunt).toBeVisible()
  if (missed) {
    await expect(hunt).not.toHaveText(/\(0 due\)/)
    await hunt.click()
    await page.getByRole('button', { name: 'Choice A', exact: true }).click()
    await page.getByRole('button', { name: /Strike|Attack/ }).first().click()
    await expect(page.locator('body')).toContainText(/nemesis|Nemesis|Continue|Hunt/i)
  }
})
