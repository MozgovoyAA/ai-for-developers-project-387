import { expect, test } from '@playwright/test'

test('Владелец видит предстоящую встречу после бронирования Слота Гостем', async ({
  browser,
  page,
}) => {
  await page.goto('/owner')

  await page.getByLabel('Идентификатор').fill('planning-call')
  await page.getByLabel('Название').fill('Планирование')
  await page.getByLabel('Описание').fill('Обсуждение планов на неделю')
  await page.getByLabel('Длительность, минут').fill('30')
  await page.getByRole('button', { name: 'Создать Тип встречи' }).click()
  await expect(page.getByText('Тип встречи «Планирование» создан')).toBeVisible()

  const guestPage = await browser.newPage()
  await guestPage.goto('/book')

  await guestPage.getByRole('button', { name: 'Выбрать «Планирование»' }).click()

  const day = guestPage
    .getByRole('list', { name: 'Дни календаря' })
    .locator('button:not([disabled])')
    .last()
  await expect(day).toBeVisible()
  await day.click()

  const firstSlot = guestPage
    .getByRole('list', { name: /^Слоты на / })
    .getByRole('button')
    .first()
  await expect(firstSlot).toBeVisible()
  const slotLabel = (await firstSlot.textContent())?.trim() ?? ''
  const [slotStart, slotEnd] = slotLabel.split('–')
  expect(slotStart).toBeTruthy()
  expect(slotEnd).toBeTruthy()
  await firstSlot.click()

  await guestPage.getByLabel('Имя').fill('  Ольга Кузнецова  ')
  await guestPage.getByLabel('Email').fill('  upcoming.guest@example.com  ')
  await guestPage.getByRole('button', { name: 'Забронировать' }).click()
  await expect(guestPage.getByText('Бронирование успешно создано')).toBeVisible()
  await guestPage.close()

  await page.reload()
  await expect(page.getByRole('heading', { level: 2, name: 'Предстоящие встречи' })).toBeVisible()
  await expect(page.getByText('Часовой пояс Владельца: Europe/Moscow')).toBeVisible()

  const bookingCard = page
    .getByRole('list', { name: 'Список предстоящих встреч' })
    .getByRole('listitem')
    .filter({ hasText: 'upcoming.guest@example.com' })

  await expect(bookingCard).toBeVisible()
  await expect(bookingCard.getByRole('heading', { name: 'Планирование' })).toBeVisible()
  await expect(bookingCard).toContainText('Обсуждение планов на неделю')
  await expect(bookingCard).toContainText('Ольга Кузнецова')
  await expect(bookingCard).toContainText('upcoming.guest@example.com')
  await expect(bookingCard).toContainText(slotStart)
  await expect(bookingCard).toContainText(slotEnd)
  await expect(bookingCard).toContainText('Europe/Moscow')
  await expect(bookingCard.locator('time')).toHaveCount(3)
})
