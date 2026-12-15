import { expect, test, type Locator, type Page } from '@playwright/test'

const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: typeof name === 'string' })

function demoResponse(page: Page, action: string) {
  return page.waitForResponse((response) => {
    const request = response.request()
    return (
      new URL(response.url()).pathname === '/api/demo' &&
      request.method() === 'POST' &&
      request.postDataJSON().action === action
    )
  })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(button(page, 'Switch household')).toHaveText('Maple House')
})

test('create a household, add two listings, filter and compare shared facts', async ({ page }) => {
  const dialog = page.getByRole('dialog')
  await button(page, 'Switch household').click()
  await button(dialog, /^Create household/).click()
  await dialog.getByLabel('Household name').fill('Moonstone Flat')
  await dialog.getByLabel('Your display name').fill('Clover')
  await dialog.getByLabel('Location').fill('Storyvale')
  await dialog.getByLabel(/^Currency/).selectOption('EUR')
  await button(dialog, 'Create household').click()
  await expect(button(page, 'Switch household')).toHaveText('Moonstone Flat')
  await expect(page.getByRole('article')).toHaveCount(0)

  for (const home of [
    { slug: 'quay', title: 'Quay House', rent: '1800', commute: '15', costs: ['800', '1000'] },
    { slug: 'hill', title: 'Hill Flat', rent: '2100', commute: '27', costs: [] },
  ]) {
    await button(page, 'Add listing').click()
    await expect(dialog.getByLabel(/^Currency/)).toHaveValue('EUR')
    await dialog.getByLabel('Listing link').fill('https://rent.example/' + home.slug)
    await dialog.getByLabel('Listing name').fill(home.title)
    await dialog.getByLabel('Neighborhood').fill('Upper Landing')
    await dialog.getByLabel('Monthly rent').fill(home.rent)
    await dialog.getByLabel('Beds').fill('2')
    await dialog.getByLabel('Baths').fill('1.5')
    await dialog.getByLabel(/^Furnished/).selectOption('yes')
    await dialog.getByLabel('Est. commute').fill(home.commute)
    for (const [index, cost] of home.costs.entries()) {
      await button(dialog, 'Add room').click()
      await dialog.getByLabel('Room ' + (index + 1) + ' cost').fill(cost)
    }
    await button(dialog, 'Save listing').click()
    await expect(button(page, home.title)).toBeVisible()
  }

  await button(page, 'Filters').click()
  await dialog.getByLabel('Max monthly rent').fill('1900')
  await button(dialog, 'Apply filters').click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(button(page, 'Quay House')).toBeVisible()
  await button(page, 'Clear all').click()

  await page.getByRole('checkbox', { name: 'Compare Quay House' }).check()
  await page.getByRole('checkbox', { name: 'Compare Hill Flat' }).check()
  await button(page, 'Compare now').click()
  const table = page.getByRole('table')
  await expect(table.getByRole('columnheader')).toHaveText(['Listing', /Quay House/, /Hill Flat/])
  const cells = (label: string) =>
    table
      .getByRole('row')
      .filter({
        has: page.getByRole('rowheader', { name: label, exact: true }),
      })
      .getByRole('cell')
  await expect(cells('Monthly rent')).toHaveText(['€1,800 EUR', '€2,100 EUR'])
  await expect(cells('Room costs')).toHaveText(['€800 · €1,000', 'Unknown'])
  await expect(cells('Commute estimate')).toHaveText(['15 min', '27 min'])
  await expect(cells('Group fit')).toHaveText(['Shared facts only', 'Shared facts only'])
})

test('favorites include other roommates’ choices and comments survive a refresh', async ({ page }) => {
  const favorite = button(page, 'Favorite Canvas Lofts')
  await expect(favorite).toHaveAttribute('aria-pressed', 'false')
  await favorite.click()
  await expect(favorite).toHaveAttribute('aria-pressed', 'true')
  await button(page, /^Favorites/).click()
  await expect(page.getByRole('heading', { name: 'Shared favorites' })).toBeVisible()
  await expect(button(page, 'Canvas Lofts')).toBeVisible()
  await expect(button(page, 'Favorite Willow Place')).toHaveAttribute('aria-pressed', 'false')
  await expect(button(page, 'Parkview Terrace')).toHaveCount(0)

  const dialog = page.getByRole('dialog')
  const message = 'Can we check the storage on the tour?'
  await button(page, 'Comments on Canvas Lofts').click()
  await dialog.getByLabel('New comment').fill(message)
  await button(dialog, 'Post').click()
  await expect(dialog.getByText(message)).toBeVisible()
  await page.reload()
  await expect(favorite).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Comments on Canvas Lofts').click()
  await expect(dialog.getByText(message)).toBeVisible()
})

test('preferences stay write-only and a simulated new roommate resets consent', async ({ page }) => {
  const dialog = page.getByRole('dialog')
  const cap = '1379.42'
  await button(page, /^Preferences/).click()
  await expect(dialog.getByLabel('Opt into group fit')).not.toBeChecked()
  await dialog.getByLabel(/My monthly rent cap/).fill(cap)
  await dialog.getByLabel('Minimum beds').fill('3')
  await dialog.getByLabel('Must be furnished').check()
  await dialog.getByLabel('Opt into group fit').check()
  const save = demoResponse(page, 'preferences')
  await button(dialog, 'Save preferences').click()
  expect(await (await save).json()).toEqual({ ok: true })
  await expect(dialog).toBeHidden()
  const freshBoard = demoResponse(page, 'board')
  await page.reload()
  const board = await (await freshBoard).json()
  expect(board).toMatchObject({ preferencesSaved: true, optedIn: true })
  expect(JSON.stringify(board)).not.toContain(cap)
  expect(board).not.toHaveProperty('preferences')
  await button(page, /^Preferences/).click()
  await expect(dialog.getByLabel(/My monthly rent cap/)).toHaveValue('')
  await expect(dialog.getByLabel('Must be furnished')).not.toBeChecked()
  await button(dialog, 'Close').click()

  await button(page, 'Invite').click()
  await button(dialog, 'Create demo invite').click()
  await button(dialog, 'Revoke').click()
  await expect(dialog.getByText(/Invite 1 · Revoked/)).toBeVisible()
  await button(dialog, 'Create demo invite').click()
  await dialog.getByLabel('Fictional roommate name').fill('Fern')
  const join = demoResponse(page, 'join')
  await button(dialog, 'Simulate joining').click()
  expect((await join).ok()).toBe(true)
  await expect(dialog).toBeHidden()
  await page.reload()
  await button(page, 'Invite').click()
  await expect(dialog.getByText(/Fern$/)).toBeVisible()
  await expect(dialog.getByText(/Invite 2 · Used/)).toBeVisible()
  await button(dialog, 'Close').click()
  await button(page, /^Preferences/).click()
  await expect(dialog.getByText(/Preferences saved · Group fit off/)).toBeVisible()
})

test('mobile demo can create a new household and compare both sample listings', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const dialog = page.getByRole('dialog')
  await button(page, 'Switch household').click()
  await button(dialog, 'Create household').click()
  await dialog.getByLabel('Household name').fill('Seabreeze')
  await dialog.getByLabel('Your display name').fill('Clover')
  await dialog.getByLabel('Location').fill('Stockport')
  await button(dialog, 'Create household').click()
  for (const title of ['Juniper Flat', 'Birch Loft']) {
    await button(page, 'Add listing').click()
    await button(dialog, 'Use example').click()
    await expect(dialog.getByLabel('Listing name')).toHaveValue(title)
    await button(dialog, 'Save listing').click()
    await expect(button(page, title)).toBeVisible()
  }
  await page.getByLabel('Compare Juniper Flat').check()
  await page.getByLabel('Compare Birch Loft').check()
  await button(page, 'Compare now').click()
  await expect(page.getByRole('table')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const columns = page.getByRole('columnheader')
  await expect(columns).toHaveCount(3)
  await expect(columns.last()).toBeInViewport({ ratio: 0.98 })
})

test('demo fit is off by default, then shows only anonymous verdicts when enabled', async ({ page }) => {
  const dialog = page.getByRole('dialog')
  await expect(page.getByText('Group match', { exact: true })).toHaveCount(0)
  await button(page, 'Preferences').click()
  await dialog.getByLabel(/My monthly rent cap/).fill('1200')
  await dialog.getByLabel('Opt into group fit').check()
  await button(dialog, 'Save preferences').click()
  const home = (name: string) => page.getByRole('article').filter({ has: button(page, name) })
  await expect(home('Linden House')).toContainText('Group match')
  await expect(home('Canvas Lofts')).toContainText('Needs discussion')
  await expect(home('Willow Place')).toContainText('Missing information')
  await button(page, 'Preferences').click()
  await button(dialog, 'Delete my preferences and opt out').click()
  await button(dialog, 'Confirm removal').click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Group match', { exact: true })).toHaveCount(0)
})
