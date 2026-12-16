import { expect, test, type Page } from '@playwright/test'
import { photonOrigin } from '../lib/photon-origin'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page) => page.getByRole('combobox', { name: 'Address or university' })
const radius = (page: Page) => page.getByRole('slider', { name: 'Radius' })
const choices = (page: Page) => page.getByRole('listbox', { name: 'Places' }).getByRole('option')
const campus = 'University of Toronto – St. George Campus'

test('choose a campus by keyboard, refine the radius, compare and clear without sending a search', async ({
  page,
}) => {
  const requests: string[] = []
  await page.route('**/*', (route) => {
    const req = route.request()
    if (new URL(req.url()).hostname !== '127.0.0.1') {
      requests.push(req.url())
      return route.abort()
    }
    if (req.method() !== 'GET') requests.push(req.url())
    return route.continue()
  })
  await page.goto('/')
  const place = input(page)
  await expect(place).toBeVisible()
  requests.length = 0
  await place.fill('UofT')
  await expect(choices(page)).toHaveCount(3)
  await expect(choices(page).first()).toContainText("27 King's College Circle")
  await place.press('ArrowDown')
  await expect(choices(page).first()).toHaveAttribute('aria-selected', 'true')
  await place.press('Enter')
  await expect(radius(page)).toBeFocused()
  await expect(radius(page)).toHaveValue('3')
  await expect(page.getByRole('article')).toHaveCount(2)
  await radius(page).press('ArrowRight')
  await radius(page).press('ArrowRight')
  await expect(page.getByRole('article')).toHaveCount(3)
  await place.fill('27 Kings College Circle')
  await place.press('Enter')
  await expect(radius(page)).toBeFocused()
  await expect(radius(page)).toHaveValue('4')
  await page.getByRole('combobox', { name: 'Area', exact: true }).selectOption('search')
  await expect(place).toBeFocused()
  await place.fill('Toronto City Hall')
  await place.press('Escape')
  await expect(place).toHaveValue(campus)
  await expect(place).toHaveAttribute('aria-expanded', 'false')
  await page.getByRole('combobox', { name: 'Sort listings' }).selectOption('distance')
  await expect(page.getByRole('article').first()).toHaveAccessibleName('Sage Studios')
  await button(page, 'Show 3 listings').click()
  await page.getByLabel('Compare Sage Studios').check()
  await page.getByLabel('Compare Linden House').check()
  await button(page, 'Compare now').click()
  await expect(page.getByText('Straight-line distances from ' + campus, { exact: false })).toBeVisible()
  const row = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Distance' }) })
  await expect(row.getByRole('cell')).toHaveText(['1.0 km', '2.0 km'])
  await expect(page.getByRole('table').getByText('Shared facts only')).toHaveCount(2)
  await button(page, 'Change selection').click()
  await button(page, 'Clear search center').click()
  await expect(place).toBeFocused()
  await expect(place).toHaveValue('')
  await expect(page.getByRole('article')).toHaveCount(6)
  expect(requests).toEqual([])
})

test('an empty household can set a local search center before saving any homes', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Switch household').click()
  const dialog = page.getByRole('dialog')
  const create = dialog.getByRole('button', { name: 'Create household' })
  await create.click()
  await dialog.getByLabel('Household name').fill('Tulip')
  await dialog.getByLabel('Your display name').fill('Iris')
  await dialog.getByLabel('Location').fill('Imaginary Bay')
  await create.click()
  await expect(page.getByRole('heading', { name: 'Tulip' })).toBeVisible()
  await input(page).fill('UBC')
  await input(page).press('Enter')
  await expect(radius(page)).toBeFocused()
  await radius(page).press('Home')
  await expect(radius(page)).toHaveValue('0.5')
  await expect(page.getByText(/No pinned homes yet/)).toBeVisible()
  await radius(page).press('End')
  await expect(radius(page)).toHaveValue('20')
  await button(page, 'Reset area and radius').click()
  await expect(button(page, 'Reset area and radius')).toBeFocused()
  await expect(radius(page)).toBeDisabled()
})

const address = {
  type: 'Feature',
  properties: { street: 'Fictional Lane', housenumber: '42', city: 'Fern Bay', country: 'Testland' },
  geometry: { type: 'Point', coordinates: [-79.396, 43.6609] },
}

test('only the explicit online action sends a query and the chosen address stays local', async ({
  page,
  baseURL,
}) => {
  test.skip(!photonOrigin, 'Online lookup disabled by configuration')
  const external: string[] = []
  const headers: Record<string, string>[] = []
  const appWrites: string[] = []
  await page.route('**/*', async (route) => {
    const req = route.request()
    if (new URL(req.url()).origin === baseURL) {
      if (req.method() !== 'GET') appWrites.push(req.url())
      return route.continue()
    }
    external.push(req.url())
    headers.push(await req.allHeaders())
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { type: 'FeatureCollection', features: [address] },
    })
  })
  await page.goto('/')
  const place = input(page)
  await expect(place).toBeVisible()
  appWrites.length = 0
  const query = '42 Fictional Ln, Fern Bay'
  await place.fill(query)
  await place.press('Enter')
  const online = button(page, 'Search online')
  await expect(online).toBeFocused()
  await expect(online).toHaveAccessibleDescription(/search text, IP address and site origin/)
  expect(external).toEqual([])
  await online.press('Enter')
  await expect(choices(page)).toHaveCount(1)
  await expect(choices(page).first()).toContainText('Fern Bay, Testland')
  await expect(place).toBeFocused()
  await place.press('Enter')
  await expect(place).toHaveValue('42 Fictional Lane')
  await expect(page.getByRole('link', { name: /OpenStreetMap contributors/ })).toBeVisible()
  await expect(radius(page)).toBeFocused()
  await expect(page.getByRole('article')).toHaveCount(2)
  await radius(page).press('ArrowLeft')
  await expect(button(page, 'Remove filter 2.5 km from 42 Fictional Lane')).toBeVisible()
  expect(page.url()).toBe(baseURL + '/')
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    'Fictional',
  )
  expect(appWrites).toEqual([])
  await page.reload()
  await expect(place).toHaveValue('')
  expect(external).toEqual([photonOrigin + '/api/?q=42+Fictional+Ln%2C+Fern+Bay&limit=8'])
  expect(headers[0].referer).toBeUndefined()
  expect(headers[0].cookie).toBeUndefined()
  expect(headers[0].authorization).toBeUndefined()
})

test('failed, empty and stale online lookups preserve the applied center', async ({ page }) => {
  test.skip(!photonOrigin, 'Online lookup disabled by configuration')
  let calls = 0
  let release: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(photonOrigin + '/**', async (route) => {
    calls++
    const headers = { 'Access-Control-Allow-Origin': '*' }
    if (calls === 1) return route.fulfill({ headers, status: 429, body: 'private provider error' })
    if (calls === 2) return route.fulfill({ headers, json: { type: 'FeatureCollection', features: [] } })
    await pending
    return route.fulfill({ headers, json: { type: 'FeatureCollection', features: [address] } })
  })
  await page.goto('/')
  const place = input(page)
  const online = button(page, 'Search online')
  await place.fill('100 Queen St W')
  await place.press('Enter')
  await expect(place).toHaveValue('Toronto City Hall')
  await place.fill('Unknown Avenue')
  await online.click()
  await expect(page.getByRole('status').filter({ hasText: 'Online search is unavailable' })).toHaveCount(
    1,
  )
  await expect(page.getByText('private provider error')).toHaveCount(0)
  await online.click()
  await expect(page.getByRole('status').filter({ hasText: 'No places found' })).toHaveCount(1)
  await place.fill('Another Avenue')
  await online.click()
  await expect.poll(() => calls).toBe(3)
  await expect(online).toHaveAttribute('aria-disabled', 'true')
  await place.fill('McGill')
  release!()
  await expect(choices(page)).toHaveCount(1)
  await expect(choices(page).first()).toContainText('McGill University')
  await place.press('Escape')
  await expect(place).toHaveValue('Toronto City Hall')
  await expect(radius(page)).toHaveValue('3')
})

test.describe('address entry with touch', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 660 } })
  test('touch selection fits the screen and adding a pin saves only the coordinates', async ({
    page,
  }) => {
    const writes: string[] = []
    await page.route('**/*', (route) => {
      const req = route.request()
      if (new URL(req.url()).hostname !== '127.0.0.1') return route.abort()
      if (req.method() === 'POST') writes.push(req.postData() ?? '')
      return route.continue()
    })
    await page.goto('/')
    await input(page).tap()
    await input(page).fill('University of Toronto')
    await choices(page).first().tap()
    await expect(radius(page)).toBeFocused()
    for (const width of [320, 390, 671, 768, 1051, 1101, 1151, 1261, 1301]) {
      await page.setViewportSize({ width, height: 700 })
      const widths = await page
        .getByRole('group', { name: 'Listing tools' })
        .evaluate((el) => [document.documentElement.scrollWidth, el.scrollWidth - el.clientWidth])
      expect(widths[0]).toBeLessThanOrEqual(width)
      expect(widths[1]).toBeLessThanOrEqual(1)
    }
    await page.setViewportSize({ width: 320, height: 660 })
    await button(page, 'Add listing').tap()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Listing name').fill('Rose Flat')
    await dialog.getByLabel('Listing link').fill('https://homes.example/rose')
    await dialog.getByLabel('Neighborhood').fill('Fern Bay')
    await dialog.getByLabel('Monthly rent').fill('2100')
    await button(page, 'Add map pin').tap()
    const pin = dialog.getByRole('combobox', { name: 'Address or university' })
    await pin.fill('UofT')
    await pin.press('Escape')
    await expect(dialog).toBeVisible()
    await pin.fill('27 kings college')
    const option = dialog.getByRole('listbox').getByRole('option')
    await expect(option).toBeInViewport({ ratio: 0.95 })
    await option.tap()
    await expect(dialog.getByLabel('Latitude', { exact: true })).toBeFocused()
    await expect(dialog.getByLabel('Longitude', { exact: true })).toHaveValue('-79.396')
    await button(page, 'Save listing').tap()
    await expect(button(page, 'Rose Flat')).toBeVisible()
    const additions = writes
      .map((body) => JSON.parse(body))
      .filter((command) => command.action === 'add')
    expect(additions).toHaveLength(1)
    expect(additions[0].payload.listing.point).toEqual({ lat: 43.6609, lng: -79.396 })
    expect(writes.join(' ')).not.toMatch(/kings college|university|uoft/i)
  })
})
