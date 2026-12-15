import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const toggle = (page: Page) => button(page, 'Map and radius')
const area = (page: Page) => page.getByRole('combobox', { name: 'Area', exact: true })
const radius = (page: Page) => page.getByRole('slider', { name: 'Radius' })
const surface = (page: Page) => button(page, 'Set search center on map')

test('keyboard map filters by area or radius and carries distances and picks into comparison', async ({
  page,
}) => {
  await page.goto('/')
  await toggle(page).press('Enter')
  await expect(area(page)).toBeFocused()
  await expect(page.getByRole('button', { name: /^View .* per month/ })).toHaveCount(6)
  const price = button(page, 'View Linden House at $3,450 per month')
  await price.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Linden House' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(price).toBeFocused()
  await area(page).selectOption({ label: 'The Annex' })
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(radius(page)).toHaveAttribute('aria-valuetext', 'Neighborhood only')
  for (let i = 0; i < 6; i++) await radius(page).press('ArrowRight')
  await expect(radius(page)).toHaveValue('3')
  await expect(page.getByRole('article')).toHaveCount(3)
  await expect(page.getByRole('article', { name: 'Sage Studios' })).toContainText('2.7 km')
  await page.getByRole('combobox', { name: 'Sort listings' }).selectOption('distance')
  await expect(page.getByRole('article').first()).toHaveAccessibleName('Linden House')
  await button(page, 'Show 3 listings').press('Enter')
  await expect(toggle(page)).toBeFocused()
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await page.getByLabel('Compare Linden House').check()
  await page.getByLabel('Compare Sage Studios').check()
  await button(page, 'Compare now').click()
  const row = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Distance' }) })
  await expect(row.getByRole('cell')).toHaveText(['0.0 km', '2.7 km'])
  await expect(page.getByRole('table').getByText('Shared facts only')).toHaveCount(2)
  await button(page, 'Change selection').click()
  await button(page, 'Remove filter 3 km from The Annex').press('Enter')
  await expect(toggle(page)).toBeFocused()
  await expect(page.getByRole('article')).toHaveCount(6)
  await expect(page.getByRole('combobox', { name: 'Sort listings' })).toHaveValue('newest')
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2)
})

test('map panning, zoom and a custom center stay local and combine with other filters', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' || new URL(request.url()).hostname !== '127.0.0.1')
      requests.push(request.url())
  })
  await page.goto('/')
  await toggle(page).click()
  await expect(area(page).getByText('Toronto, ON · city center')).toBeAttached()
  requests.length = 0
  await button(page, 'Zoom in').click()
  await button(page, 'Zoom out').click()
  await button(page, 'Recenter map').click()
  await surface(page).press('ArrowRight')
  await expect(page.getByText(/Enter to set$/)).toBeVisible()
  await surface(page).press('Enter')
  await expect(button(page, 'Remove filter 3 km from Dropped pin')).toBeVisible()
  await page.getByRole('searchbox').fill('Imaginary')
  await expect(page.getByText('Widen the radius', { exact: false })).toBeVisible()
  await button(page, 'Clear all').click()
  await expect(radius(page)).toHaveValue('0')
  await expect(page.getByRole('article')).toHaveCount(6)
  const rect = (await surface(page).boundingBox())!
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 50, { steps: 5 })
  await page.mouse.up()
  await expect(radius(page)).toHaveValue('0')
  await surface(page).press('Escape')
  await expect(toggle(page)).toBeFocused()
  expect(requests).toEqual([])
})

test('unpinned homes remain searchable by area and are excluded explicitly from radius results', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'Add listing').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Listing link').fill('https://homes.example/north')
  await dialog.getByLabel('Listing name').fill('Hilltop Flat')
  await dialog.getByLabel('Neighborhood').fill('Northbank')
  await dialog.getByLabel('Monthly rent').fill('1900')
  await button(page, 'Save listing').click()
  await expect(button(page, 'Hilltop Flat')).toBeVisible()
  await toggle(page).click()
  await expect(page.getByText(/1 listing has no pin/)).toBeVisible()
  await area(page).selectOption({ label: 'Northbank' })
  await expect(radius(page)).toBeDisabled()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(button(page, 'Hilltop Flat')).toBeVisible()
  await area(page).selectOption({ label: 'Toronto, ON · city center' })
  await expect(button(page, 'Hilltop Flat')).toHaveCount(0)
  await expect(page.getByText(/Hidden from radius results/)).toBeVisible()
  await button(page, 'Reset area and radius').click()
  await expect(button(page, 'Hilltop Flat')).toBeVisible()
})

test('online streets require a separate choice and fail back to the local map without sending listing details', async ({
  page,
}) => {
  const tiles: string[] = []
  await page.route('https://tile.openstreetmap.org/**', (route) => {
    tiles.push(route.request().url())
    return route.abort()
  })
  await page.goto('/')
  await toggle(page).click()
  await button(page, 'Online street map').click()
  await expect(page.getByText(/OpenStreetMap will see your IP/)).toBeVisible()
  await button(page, 'Cancel').press('Escape')
  await expect(button(page, 'Online street map')).toBeFocused()
  expect(tiles).toHaveLength(0)
  await button(page, 'Online street map').click()
  await button(page, 'Load streets').click()
  await expect(page.getByRole('complementary').getByRole('alert')).toContainText('Streets unavailable')
  expect(tiles.length).toBeGreaterThan(0)
  for (const tile of tiles)
    expect(tile).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/)
  await expect(page.getByRole('link', { name: /City of Toronto Open Data/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^View .* per month/ })).toHaveCount(6)
})

test.describe('small screen map', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 660 } })
  test('touch can drop a pin and switch back to the filtered list without horizontal scroll', async ({
    page,
  }) => {
    await page.goto('/')
    await toggle(page).tap()
    await expect(area(page).getByText('Toronto, ON · city center')).toBeAttached()
    await surface(page).tap({ position: { x: 87, y: 77 } })
    await expect(radius(page)).toHaveValue('3')
    await expect(button(page, 'Remove filter 3 km from Dropped pin')).toBeVisible()
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 700 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
    await page.setViewportSize({ width: 320, height: 660 })
    await button(page, 'Reset area and radius').tap()
    await button(page, 'Show 6 listings').tap()
    await expect(page.getByRole('article')).toHaveCount(6)
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false')
  })
})

test('a household outside the demo city can pin a home, browse it and switch back to the offline layer', async ({
  page,
  baseURL,
}) => {
  const dialog = page.getByRole('dialog')
  const tiles: { url: string; referrer: string }[] = []
  await page.route('https://tile.openstreetmap.org/**', (route) => {
    tiles.push({ url: route.request().url(), referrer: route.request().headers().referer })
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="lightblue"/></svg>',
    })
  })
  await page.goto('/')
  await toggle(page).click()
  await area(page).selectOption({ label: 'High Park' })
  await button(page, 'Switch household').click()
  await dialog.getByRole('button', { name: 'Create household' }).click()
  await dialog.getByLabel('Household name').fill('Azure House')
  await dialog.getByLabel('Your display name').fill('Lark')
  await dialog.getByLabel('Location').fill('Stockport')
  await dialog.getByLabel(/^Currency/).selectOption('GBP')
  await dialog.getByRole('button', { name: 'Create household' }).click()
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false')
  await toggle(page).click()
  await expect(page.getByText('No pinned homes yet')).toBeVisible()
  await expect(radius(page)).toBeDisabled()
  await expect(page.getByText('High Park', { exact: true })).toHaveCount(0)
  await button(page, 'Add listing').click()
  await button(page, 'Add map pin').click()
  const map = button(page, 'Place listing pin on map')
  await map.press('ArrowRight')
  await map.press('Enter')
  await expect(dialog.getByLabel('Latitude', { exact: true })).toHaveValue(/^53\./)
  await dialog.getByLabel('Listing name').fill('Rose Walk')
  await dialog.getByLabel('Listing link').fill('https://homes.example/rose')
  await dialog.getByLabel('Neighborhood').fill('Glass Wharf')
  await dialog.getByLabel('Monthly rent').fill('1600')
  await button(page, 'Save listing').click()
  await expect(button(page, 'Rose Walk')).toBeVisible()
  await page.reload()
  await expect(button(page, 'Rose Walk')).toBeVisible()
  await toggle(page).click()
  await expect(button(page, 'View Rose Walk at £1,600 per month')).toBeVisible()
  expect(tiles).toHaveLength(0)
  await button(page, 'Online street map').click()
  await button(page, 'Load streets').click()
  await expect.poll(() => tiles.length).toBeGreaterThan(0)
  for (const tile of tiles) {
    expect(tile.url).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/)
    expect(tile.referrer).toBe(baseURL + '/')
  }
  await expect(page.getByRole('link', { name: /OpenStreetMap contributors/ })).toBeVisible()
  await button(page, 'Turn off online streets').click()
  await expect(page.getByRole('link', { name: /OpenStreetMap contributors/ })).toHaveCount(0)
  await expect(button(page, 'Online street map')).toHaveAttribute('aria-pressed', 'false')
})
