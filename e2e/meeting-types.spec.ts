import { expect, test } from '@playwright/test'

test('Владелец создаёт Тип встречи, а Гость видит его на /book по прямой ссылке', async ({
  browser,
  page,
}) => {
  await page.goto('/owner')

  await expect(page.getByRole('heading', { level: 1, name: 'Интерфейс Владельца' })).toBeVisible()
  await page.getByLabel('Идентификатор').fill('intro-call')
  await page.getByLabel('Название').fill('  Знакомство  ')
  await page.getByLabel('Описание').fill('  Короткий звонок для знакомства  ')
  await page.getByLabel('Длительность, минут').fill('30')
  await page.getByRole('button', { name: 'Создать Тип встречи' }).click()

  await expect(page.getByText('Тип встречи «Знакомство» создан')).toBeVisible()

  const guestPage = await browser.newPage()
  await guestPage.goto('/book')

  await expect(guestPage.getByRole('heading', { level: 1, name: 'Запись на звонок' })).toBeVisible()
  await expect(guestPage.getByRole('heading', { level: 2, name: 'Знакомство' })).toBeVisible()
  await expect(guestPage.getByText('Короткий звонок для знакомства')).toBeVisible()
  await expect(guestPage.getByText('30 минут')).toBeVisible()

  await guestPage.getByRole('button', { name: 'Выбрать «Знакомство»' }).click()

  await expect(
    guestPage.getByRole('heading', { level: 2, name: 'Календарь свободных слотов' }),
  ).toBeVisible()
  await expect(guestPage.getByText('Часовой пояс: Europe/Moscow')).toBeVisible()
  await expect(guestPage.getByText(/Окно записи: .* включительно/)).toBeVisible()
  const dayList = guestPage.getByRole('list', { name: 'Дни календаря' })
  await expect(dayList.locator(':scope > li')).toHaveCount(14)

  await dayList.locator('button:not([disabled])').first().click()
  await expect(guestPage.getByRole('heading', { level: 2, name: 'Доступное время' })).toBeVisible()
  await expect(guestPage.getByRole('list', { name: /^Слоты на / })).toBeVisible()

  await guestPage.close()
})
