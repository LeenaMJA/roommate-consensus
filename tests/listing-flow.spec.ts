import { test, expect, type Page, type Route } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const check = (page: Page, title: string) =>
  page.getByRole('checkbox', { name: 'Compare ' + title, exact: true })
const first = 'Linden House',
  second = 'Canvas Lofts',
  third = 'Cedar Grove'
const failed = (route: Route) =>
  route.fulfill({ status: 503, json: { error: 'Service unavailable. Please try again.' } })

async function load(page: Page) {
  await page.goto('/')
  await expect(button(page, 'Switch household')).toHaveText('Maple House')
}

test('keyboard users can skip navigation, filter, return focus and post from the comments shortcut', async ({
  page,
}) => {
  await load(page)
  const dialog = page.getByRole('dialog')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  await button(page, 'Filters').press('Enter')
  const rent = dialog.getByLabel('Max monthly rent')
  await expect(rent).toBeFocused()
  await rent.fill('3300')
  await rent.press('Enter')
  await expect(page.getByRole('button', { name: /^Filters/ })).toBeFocused()
  await expect(page.getByRole('article')).toHaveCount(3)
  await button(page, 'Remove filter Up to 3300 CAD').press('Enter')
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.fill('Missing Avenue')
  await expect(page.getByRole('heading', { name: 'No matching listings' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '0 listings found' })).toBeVisible()
  await button(page, 'Reset search and filters').press('Enter')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')
  const trigger = button(page, 'Comments on Willow Place')
  await trigger.press('Enter')
  const comment = dialog.getByLabel('New comment')
  await expect(comment).toBeFocused()
  await expect(dialog.getByText(/No comments yet/)).toBeVisible()
  await comment.fill('Is there bike parking?')
  await comment.press('Enter')
  await expect(dialog.getByText('Is there bike parking?')).toBeVisible()
  await expect(comment).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await button(page, first).press('Enter')
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button(page, first)).toBeFocused()
})

test('comparison waits for confirmation, supports a third pick and retains keyboard focus on removal', async ({
  page,
}) => {
  await load(page)
  await button(page, 'Compare').press('Enter')
  const choose = page.getByRole('heading', { name: 'Choose listings' })
  await expect(choose).toBeFocused()
  await check(page, first).press('Space')
  await expect(page.getByText('Select one more', { exact: true })).toBeVisible()
  await check(page, second).press('Space')
  await expect(check(page, second)).toBeFocused()
  await expect(page.getByRole('table')).toHaveCount(0)
  await check(page, third).press('Space')
  await expect(check(page, 'Willow Place')).toBeDisabled()
  await expect(check(page, 'Willow Place')).toHaveAccessibleDescription(/Three selected/)
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('article', { name: third }).getByRole('button', { name: 'Open comparison' }),
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Compare listings' })).toBeFocused()
  await expect(page.getByRole('table', { name: 'Compare 3 listings' })).toBeVisible()
  await button(page, 'Remove ' + second).press('Enter')
  await expect(button(page, 'Remove ' + third)).toBeFocused()
  await button(page, 'Remove ' + third).press('Enter')
  await expect(choose).toBeFocused()
  await expect(check(page, first)).toBeChecked()
  await button(page, 'Clear comparison').press('Enter')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0)
})

test('filtered selections can be removed individually and clearing search keeps the others', async ({
  page,
}) => {
  await load(page)
  await check(page, first).check()
  await check(page, second).check()
  const search = page.getByRole('searchbox')
  await search.fill('High Park')
  await expect(page.getByRole('article')).toHaveCount(1)
  await button(page, 'Remove ' + first + ' from comparison').press('Enter')
  await expect(button(page, 'Remove ' + second + ' from comparison')).toBeFocused()
  await check(page, third).check()
  await button(page, 'Compare now').click()
  await expect(page.getByRole('columnheader')).toHaveText(['Listing', /Canvas Lofts/, /Cedar Grove/])
  await button(page, 'Change selection').click()
  await expect(search).toHaveValue('High Park')
  await button(page, 'Clear all').click()
  await expect(check(page, first)).not.toBeChecked()
  await expect(check(page, second)).toBeChecked()
  await expect(check(page, third)).toBeChecked()
})

test('empty home and favorites give distinct next steps and removing the last heart recovers focus', async ({
  page,
}) => {
  await load(page)
  await button(page, 'Switch household').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Create household' }).click()
  await dialog.getByLabel('Household name').fill('Novel House')
  await dialog.getByLabel('Your display name').fill('Finch')
  await dialog.getByLabel('Location').fill('Imaginary Bay')
  await dialog.getByRole('button', { name: 'Create household' }).click()
  await expect(page.getByRole('heading', { name: 'Add your first listing' })).toBeVisible()
  await button(page, 'Add a listing').click()
  await button(page, 'Use example').click()
  await button(page, 'Save listing').click()
  await expect(button(page, 'Juniper Flat')).toBeFocused()
  await button(page, 'Compare').click()
  await expect(page.getByText('Add a second listing to compare homes.')).toBeVisible()
  await button(page, 'Favorites').click()
  await expect(page.getByRole('heading', { name: 'No favorites yet' })).toBeVisible()
  await button(page, 'See listings').click()
  const heart = button(page, 'Favorite Juniper Flat')
  await heart.press('Space')
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Favorites').click()
  await heart.press('Space')
  await expect(page.getByRole('heading', { name: 'No favorites yet' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Shared favorites' })).toBeFocused()
})

test('three-way comparison at 320px has reachable columns, labels and keyboard scroll controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await load(page)
  for (const title of [first, second, third]) await check(page, title).check()
  await button(page, 'Compare now').click()
  const scroller = page.getByRole('region', { name: 'Listing comparison' })
  const visible = async (title: string) => {
    const box = await button(page, title).boundingBox()
    const label = await page.getByRole('columnheader', { name: 'Listing', exact: true }).boundingBox()
    const viewport = await scroller.boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(label!.x + label!.width - 1)
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.x + viewport!.width + 1)
  }
  await expect(page.getByText('Showing 1–2 of 3')).toBeVisible()
  await visible(first)
  await visible(second)
  await scroller.press('ArrowRight')
  await expect(page.getByText('Showing 2–3 of 3')).toBeVisible()
  await visible(second)
  await visible(third)
  await button(page, 'Previous listing').click()
  await expect(page.getByText('Showing 1–2 of 3')).toBeVisible()
  await button(page, 'Next listing').click()
  await expect(page.getByText('Showing 2–3 of 3')).toBeVisible()
  for (const width of [480, 320]) {
    await page.setViewportSize({ width, height: 680 })
    await expect
      .poll(() => scroller.evaluate((el) => Math.abs(el.scrollWidth - el.clientWidth - el.scrollLeft)))
      .toBeLessThanOrEqual(1)
    await visible(second)
    await visible(third)
  }
  await button(page, 'Remove ' + third).click()
  await expect(page.getByRole('button', { name: 'Next listing' })).toHaveCount(0)
  expect(await scroller.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('a read failure offers a retry and a rejected comment keeps the editable draft', async ({
  page,
}) => {
  let failedLoad = false,
    failedPost = false
  await page.route('**/api/demo', (route) => {
    const { action } = route.request().postDataJSON()
    if (!failedLoad && action === 'board') {
      failedLoad = true
      return failed(route)
    }
    if (!failedPost && action === 'comment') {
      failedPost = true
      return failed(route)
    }
    return route.continue()
  })
  await page.goto('/')
  const alert = page.getByRole('alert').filter({ hasText: 'Service unavailable' })
  await expect(alert).toBeFocused()
  await button(page, 'Try again').press('Enter')
  await button(page, 'Comments on ' + first).click()
  const comment = page.getByLabel('New comment')
  await comment.fill('Can we check the upstairs space?')
  await comment.press('Enter')
  await expect(alert).toBeFocused()
  await expect(comment).toHaveValue('Can we check the upstairs space?')
  await comment.press('Enter')
  await expect(alert).toHaveCount(0)
  await expect(comment).toHaveValue('')
})

test('a successful write followed by a failed read retries the read only', async ({ page }) => {
  await load(page)
  let writes = 0,
    failedRead = false
  await page.route('**/api/demo', (route) => {
    const { action } = route.request().postDataJSON()
    if (action === 'add') writes++
    if (writes && !failedRead && action === 'board') {
      failedRead = true
      return failed(route)
    }
    return route.continue()
  })
  await button(page, 'Add listing').click()
  await button(page, 'Use example').click()
  await button(page, 'Save listing').click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Listing saved.')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Retry refresh').click()
  await expect(page.getByRole('article', { name: 'Juniper Flat' })).toHaveCount(1)
  expect(writes).toBe(1)
})

test('withdrawal hides previous fit even if the board refresh fails', async ({ page }) => {
  await load(page)
  await check(page, first).check()
  await check(page, second).check()
  await button(page, 'Compare now').click()
  const table = page.getByRole('table')
  const fit = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Group fit' }) })
  await expect(fit.getByRole('cell')).toHaveText(['Shared facts only', 'Shared facts only'])
  const dialog = page.getByRole('dialog')
  await button(page, 'Preferences').click()
  await dialog.getByLabel(/My monthly rent cap/).fill('1200.57')
  await dialog.getByLabel('Opt into group fit').check()
  await button(page, 'Save preferences').click()
  await expect(fit.getByRole('cell')).toHaveText(['Group match', 'Needs discussion'])
  await expect(table).not.toContainText('1200.57')

  let failedOnce = false
  await page.route('**/api/demo', (route) => {
    if (!failedOnce && route.request().postDataJSON().action === 'board') {
      failedOnce = true
      return failed(route)
    }
    return route.continue()
  })
  await button(page, 'Preferences').click()
  await expect(dialog.getByLabel(/My monthly rent cap/)).toHaveValue('')
  await button(page, 'Delete my preferences and opt out').click()
  await button(page, 'Confirm removal').click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Preferences removed.')
  await expect(page.getByText('Group match')).toHaveCount(0)
  await button(page, 'Retry refresh').click()
  await expect(fit.getByRole('cell')).toHaveText(['Shared facts only', 'Shared facts only'])
})

test('small phone list view handles long names, unknown facts, and a keyboard selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 620 })
  await load(page)
  const dialog = page.getByRole('dialog')
  await button(page, 'Add listing').click()
  const longName = 'Meadowland'.repeat(9)
  await dialog.getByLabel('Listing name').fill(longName)
  await dialog.getByLabel('Listing link').fill('https://homes.example/meadow')
  await dialog.getByLabel('Neighborhood').fill('Meadows')
  await dialog.getByLabel('Monthly rent').fill('10000')
  await dialog.getByLabel(/^Currency/).selectOption('GBP')
  await button(page, 'Save listing').click()
  await expect(button(page, longName)).toBeFocused()
  await button(page, 'list view').press('Enter')
  const card = page.getByRole('article', { name: longName })
  await expect(card).toContainText('Baths unknown')
  await expect(card).toContainText('Commute unknown')
  await check(page, longName).press('Space')
  const tray = page.getByRole('region', { name: 'Selected listings' })
  await expect(tray).toBeVisible()
  await expect(check(page, longName)).toBeFocused()
  const checkbox = await check(page, longName).boundingBox()
  const trayBox = await tray.boundingBox()
  expect(checkbox!.y + checkbox!.height).toBeLessThan(trayBox!.y)
  await check(page, first).check()
  await button(page, 'Compare now').click()
  await expect(page.getByRole('table')).toContainText('£10,000 GBP')
  await expect(page.getByRole('table').getByText('Shared facts only')).toHaveCount(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(
    await page
      .getByRole('region', { name: 'Listing comparison' })
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true)
})

test('an expired demo clears the old snapshot and lets the visitor restart', async ({ page }) => {
  await load(page)
  await check(page, first).check()
  await page.context().clearCookies()
  await button(page, 'Refresh').click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('temporary demo ended')
  await expect(page.getByRole('article')).toHaveCount(0)
  await button(page, 'Try again').click()
  await expect(check(page, first)).not.toBeChecked()
  await expect(page.getByRole('article')).toHaveCount(6)
})
