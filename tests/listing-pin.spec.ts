import { expect, test, type Page } from '@playwright/test'

function addedListing(page: Page) {
  return page
    .waitForRequest(
      (request) =>
        new URL(request.url()).pathname === '/api/demo' &&
        request.method() === 'POST' &&
        request.postDataJSON().action === 'add',
    )
    .then((request) => request.postDataJSON().payload.listing)
}

test('a pin is optional and clearing the demo pin removes it from the submitted listing', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add listing', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const add = dialog.getByRole('button', { name: 'Add map pin' })
  await expect(add).toHaveAttribute('aria-expanded', 'false')
  await expect(add).toHaveAccessibleDescription(/Shared with your household/)
  await dialog.getByRole('button', { name: 'Use example' }).click()
  await dialog.getByRole('button', { name: 'Edit map pin' }).press('Enter')
  await expect(dialog.getByLabel('Latitude', { exact: true })).not.toHaveValue('')
  await expect(dialog.getByLabel('Longitude', { exact: true })).not.toHaveValue('')
  await dialog.getByRole('button', { name: 'Clear pin' }).press('Enter')
  await expect(add).toBeFocused()
  const listing = addedListing(page)
  await dialog.getByRole('button', { name: 'Save listing' }).click()
  expect(await listing).not.toHaveProperty('point')
  await expect(dialog).toBeHidden()
})

test('manual pin entry works without a known city and focuses an invalid coordinate', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 690 })
  await page.goto('/')
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Switch household' }).click()
  await dialog.getByRole('button', { name: 'Create household' }).click()
  await dialog.getByLabel('Household name').fill('Meadow Flat')
  await dialog.getByLabel('Your display name').fill('Clover')
  await dialog.getByLabel('Location').fill('Juniper Cove')
  await dialog.getByRole('button', { name: 'Create household' }).click()
  await page.getByRole('button', { name: 'Add listing', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use example' }).click()
  await dialog.getByRole('button', { name: 'Add map pin' }).press('Enter')
  await expect(dialog.getByText(/Enter both coordinates to show the map/)).toBeVisible()
  const latitude = dialog.getByLabel('Latitude', { exact: true })
  const longitude = dialog.getByLabel('Longitude', { exact: true })
  await latitude.fill('45.5')
  await dialog.getByRole('button', { name: 'Edit map pin' }).press('Enter')
  await dialog.getByRole('button', { name: 'Save listing' }).click()
  await expect(longitude).toBeFocused()
  await expect(longitude).toHaveAccessibleDescription(/longitude.*180/)
  await longitude.fill('0')
  await latitude.fill('-95')
  await latitude.press('Enter')
  await expect(latitude).toBeFocused()
  await expect(latitude).toHaveAccessibleDescription(/latitude.*90/)
  await latitude.evaluate((field) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', '45.25, -71.75')
    field.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }))
  })
  await expect(latitude).toHaveValue('45.25')
  await expect(longitude).toHaveValue('-71.75')
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  const listing = addedListing(page)
  await dialog.getByRole('button', { name: 'Save listing' }).click()
  expect((await listing).point).toEqual({ lat: 45.25, lng: -71.75 })
  await expect(dialog).toBeHidden()
})
