import { expect, test, type Browser, type Page } from '@playwright/test'

async function createMeetingType(
  page: Page,
  meetingType: { id: string; name: string; description: string; durationMinutes: string },
) {
  await page.goto('/owner')
  await page.getByLabel('Идентификатор').fill(meetingType.id)
  await page.getByLabel('Название').fill(meetingType.name)
  await page.getByLabel('Описание').fill(meetingType.description)
  await page.getByLabel('Длительность, минут').fill(meetingType.durationMinutes)
  await page.getByRole('button', { name: 'Создать Тип встречи' }).click()
  await expect(page.getByText(`Тип встречи «${meetingType.name}» создан`)).toBeVisible()
}

async function bookFirstAvailableSlot(
  browser: Browser,
  meetingTypeName: string,
  guestName: string,
  guestEmail: string,
) {
  const guestPage = await browser.newPage()
  await guestPage.goto('/book')
  await guestPage.getByRole('button', { name: `Выбрать «${meetingTypeName}»` }).click()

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
  await firstSlot.click()

  await guestPage.getByLabel('Имя').fill(guestName)
  await guestPage.getByLabel('Email').fill(guestEmail)
  await guestPage.getByRole('button', { name: 'Забронировать' }).click()
  await expect(guestPage.getByText('Бронирование успешно создано')).toBeVisible()
  await guestPage.close()
}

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

test('Владелец ищет предстоящие встречи по имени Гостя и очищает поиск', async ({
  browser,
  page,
}) => {
  await createMeetingType(page, {
    id: 'search-main-call',
    name: 'Поисковая встреча',
    description: 'Проверка поиска по имени Гостя',
    durationMinutes: '30',
  })
  await bookFirstAvailableSlot(
    browser,
    'Поисковая встреча',
    'Мария Иванова',
    'maria.search@example.com',
  )
  await bookFirstAvailableSlot(
    browser,
    'Поисковая встреча',
    'Пётр Соколов',
    'petr.search@example.com',
  )

  await page.goto('/owner')
  const list = page.getByRole('list', { name: 'Список предстоящих встреч' })
  const mariaCard = list.getByRole('listitem').filter({ hasText: 'maria.search@example.com' })
  const petrCard = list.getByRole('listitem').filter({ hasText: 'petr.search@example.com' })
  await expect(mariaCard).toHaveCount(1)
  await expect(petrCard).toHaveCount(1)

  const upcomingRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/bookings/upcoming')) {
      upcomingRequests.push(request.url())
    }
  })

  const search = page.getByRole('textbox', { name: 'Поиск по имени гостя' })
  await expect(search).toBeVisible()

  await search.fill('  МАРИЯ  ')
  await expect(mariaCard).toBeVisible()
  await expect(petrCard).toHaveCount(0)
  expect(upcomingRequests).toHaveLength(0)

  await search.fill('петр')
  await expect(petrCard).toBeVisible()
  await expect(mariaCard).toHaveCount(0)
  expect(upcomingRequests).toHaveLength(0)

  await page.getByRole('button', { name: 'Очистить поиск' }).click()
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  await expect(mariaCard).toBeVisible()
  await expect(petrCard).toBeVisible()
  expect(upcomingRequests).toHaveLength(0)
})

test('Владелец видит отсутствие совпадений и возвращает список изменением или очисткой поиска', async ({
  browser,
  page,
}) => {
  await createMeetingType(page, {
    id: 'search-empty-call',
    name: 'Поиск без результата',
    description: 'Проверка отсутствия совпадений',
    durationMinutes: '30',
  })
  await bookFirstAvailableSlot(
    browser,
    'Поиск без результата',
    'Елена Соколова',
    'elena.search@example.com',
  )
  await bookFirstAvailableSlot(
    browser,
    'Поиск без результата',
    'Дмитрий Орлов',
    'dmitry.search@example.com',
  )

  await page.goto('/owner')
  const list = page.getByRole('list', { name: 'Список предстоящих встреч' })
  const elenaCard = list.getByRole('listitem').filter({ hasText: 'elena.search@example.com' })
  const dmitryCard = list.getByRole('listitem').filter({ hasText: 'dmitry.search@example.com' })
  const search = page.getByRole('textbox', { name: 'Поиск по имени гостя' })
  await expect(search).toBeVisible()
  await expect(elenaCard).toHaveCount(1)
  await expect(dmitryCard).toHaveCount(1)

  await search.fill('Неизвестный')
  await expect(page.getByText('Встречи по запросу не найдены')).toBeVisible()
  await expect(search).toBeVisible()
  await expect(search).toHaveValue('Неизвестный')
  await expect(page.getByRole('button', { name: 'Очистить поиск' })).toBeVisible()
  await expect(elenaCard).toHaveCount(0)
  await expect(dmitryCard).toHaveCount(0)

  await search.fill('дмитрий')
  await expect(page.getByText('Встречи по запросу не найдены')).toHaveCount(0)
  await expect(dmitryCard).toBeVisible()
  await expect(elenaCard).toHaveCount(0)

  await page.getByRole('button', { name: 'Очистить поиск' }).click()
  await expect(search).toHaveValue('')
  await expect(elenaCard).toBeVisible()
  await expect(dmitryCard).toBeVisible()
})
