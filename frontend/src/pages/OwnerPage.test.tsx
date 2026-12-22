import { MantineProvider } from '@mantine/core'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AppRoutes from '../AppRoutes'
import { createMeetingType, listUpcomingBookings } from '../generated/api'

vi.mock('../generated/api', () => ({
  createBooking: vi.fn(),
  createMeetingType: vi.fn(),
  getMeetingTypeSlots: vi.fn(),
  listMeetingTypes: vi.fn(),
  listUpcomingBookings: vi.fn(),
}))

const mockedCreateMeetingType = vi.mocked(createMeetingType)
const mockedListUpcomingBookings = vi.mocked(listUpcomingBookings)

function renderOwnerPage() {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={['/owner']}>
        <AppRoutes />
      </MemoryRouter>
    </MantineProvider>,
  )
}

function upcomingBooking(overrides: Record<string, unknown> = {}) {
  return {
    id: '3f1c2b9a-6f4e-4a4e-9d2b-1c2d3e4f5a6b',
    meetingType: {
      id: 'intro-call',
      name: 'Знакомство',
      description: 'Короткий звонок для знакомства',
      durationMinutes: 30,
    },
    start: '2026-12-21T06:00:00Z',
    end: '2026-12-21T06:30:00Z',
    guest: {
      name: 'Анна Петрова',
      email: 'anna.petrova@example.com',
    },
    createdAt: '2026-12-20T09:00:05Z',
    ...overrides,
  }
}

describe('Предстоящие встречи Владельца', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('показывает состояние загрузки и отображает список из ответа сервера без клиентской сортировки и фильтрации', async () => {
    let resolveUpcoming: (
      value: Awaited<ReturnType<typeof listUpcomingBookings>>,
    ) => void = () => {}
    mockedListUpcomingBookings.mockReturnValue(
      new Promise((resolve) => {
        resolveUpcoming = resolve
      }),
    )

    renderOwnerPage()

    expect(screen.getByText('Загрузка предстоящих встреч…')).toBeInTheDocument()

    resolveUpcoming({
      status: 200,
      data: {
        data: [
          upcomingBooking({
            id: 'later-id',
            meetingType: {
              id: 'strategy-session',
              name: 'Стратегическая сессия',
              description: 'Глубокая работа над задачами',
              durationMinutes: 540,
            },
            start: '2026-12-22T06:00:00Z',
            end: '2026-12-22T15:00:00Z',
            guest: {
              name: 'Иван Смирнов',
              email: 'ivan.smirnov@example.com',
            },
            createdAt: '2026-12-20T10:30:00Z',
          }),
          upcomingBooking({
            id: 'past-but-from-server',
            start: '2020-01-01T09:00:00Z',
            end: '2020-01-01T09:30:00Z',
          }),
        ],
      },
      headers: new Headers(),
    })

    expect(await screen.findByText(/Иван Смирнов/)).toBeInTheDocument()
    expect(screen.getByText(/ivan\.smirnov@example\.com/)).toBeInTheDocument()
    expect(screen.getByText('Стратегическая сессия')).toBeInTheDocument()
    expect(screen.getByText(/Глубокая работа над задачами/)).toBeInTheDocument()
    expect(screen.getByText(/22\.12\.2026, 09:00/)).toBeInTheDocument()
    expect(screen.getByText(/22\.12\.2026, 18:00/)).toBeInTheDocument()
    expect(screen.getByText(/20\.12\.2026, 13:30/)).toBeInTheDocument()

    expect(screen.getByText(/Анна Петрова/)).toBeInTheDocument()
    expect(screen.getByText(/anna\.petrova@example\.com/)).toBeInTheDocument()
    expect(screen.getByText('Знакомство')).toBeInTheDocument()
    expect(screen.getByText(/Короткий звонок для знакомства/)).toBeInTheDocument()
    expect(screen.getByText(/01\.01\.2020, 12:00/)).toBeInTheDocument()
    expect(screen.getByText(/01\.01\.2020, 12:30/)).toBeInTheDocument()
    expect(screen.getByText(/20\.12\.2026, 12:00/)).toBeInTheDocument()
    expect(screen.getAllByText(/Europe\/Moscow/).length).toBeGreaterThan(0)

    const items = screen.getByRole('list', { name: 'Список предстоящих встреч' }).children
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Стратегическая сессия')
    expect(items[1]).toHaveTextContent('Знакомство')
    expect(mockedListUpcomingBookings).toHaveBeenCalledTimes(1)
  })

  it('показывает состояние пустого списка', async () => {
    mockedListUpcomingBookings.mockResolvedValue({
      status: 200,
      data: { data: [] },
      headers: new Headers(),
    })

    renderOwnerPage()

    expect(await screen.findByText('Предстоящих встреч пока нет')).toBeInTheDocument()
  })

  it('показывает ошибку загрузки и повторяет запрос по кнопке', async () => {
    const user = userEvent.setup()
    mockedListUpcomingBookings
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({
        status: 200,
        data: { data: [upcomingBooking()] },
        headers: new Headers(),
      })

    renderOwnerPage()

    expect(await screen.findByText('Не удалось загрузить предстоящие встречи')).toBeInTheDocument()
    expect(screen.getByText('Не удалось выполнить запрос')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Повторить' }))

    expect(await screen.findByText(/Анна Петрова/)).toBeInTheDocument()
    expect(mockedListUpcomingBookings).toHaveBeenCalledTimes(2)
  })
})

describe('Поиск предстоящих встреч по имени Гостя', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedListUpcomingBookings.mockResolvedValue({
      status: 200,
      data: {
        data: [
          upcomingBooking({
            id: 'booking-ivan',
            guest: { name: 'Иван Смирнов', email: 'ivan.smirnov@example.com' },
          }),
          upcomingBooking({
            id: 'booking-anna',
            guest: { name: 'Анна Петрова', email: 'anna.petrova@example.com' },
          }),
          upcomingBooking({
            id: 'booking-maria',
            guest: { name: 'Мария Смирнова', email: 'maria.smirnova@example.com' },
          }),
        ],
      },
      headers: new Headers(),
    })
  })

  function listItems() {
    return screen.getAllByRole('listitem')
  }

  it('показывает поле поиска и мгновенно фильтрует список по подстроке имени без учёта регистра', async () => {
    const user = userEvent.setup()
    renderOwnerPage()

    expect(await screen.findByText('Иван Смирнов')).toBeInTheDocument()
    const search = screen.getByRole('textbox', { name: 'Поиск по имени гостя' })

    await user.type(search, 'СМИРН')

    expect(listItems()).toHaveLength(2)
    expect(screen.getByText('Иван Смирнов')).toBeInTheDocument()
    expect(screen.getByText('Мария Смирнова')).toBeInTheDocument()
    expect(screen.queryByText('Анна Петрова')).not.toBeInTheDocument()
    expect(screen.queryByText('anna.petrova@example.com')).not.toBeInTheDocument()
    expect(mockedListUpcomingBookings).toHaveBeenCalledTimes(1)
  })

  it('сохраняет порядок встреч из ответа сервера при фильтрации', async () => {
    const user = userEvent.setup()
    renderOwnerPage()

    expect(await screen.findByText('Иван Смирнов')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Поиск по имени гостя' }), 'смирн')

    const items = listItems()
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Иван Смирнов')
    expect(items[1]).toHaveTextContent('Мария Смирнова')
  })

  it('показывает полный список при пустом запросе и запросе из одних пробелов', async () => {
    const user = userEvent.setup()
    renderOwnerPage()

    expect(await screen.findByText('Иван Смирнов')).toBeInTheDocument()
    const search = screen.getByRole('textbox', { name: 'Поиск по имени гостя' })

    await user.type(search, '   ')
    expect(listItems()).toHaveLength(3)

    await user.clear(search)
    expect(listItems()).toHaveLength(3)
  })

  it('очищает поиск по кнопке и возвращает полный список без новых запросов к серверу', async () => {
    const user = userEvent.setup()
    renderOwnerPage()

    expect(await screen.findByText('Иван Смирнов')).toBeInTheDocument()
    const search = screen.getByRole('textbox', { name: 'Поиск по имени гостя' })
    expect(screen.queryByRole('button', { name: 'Очистить поиск' })).not.toBeInTheDocument()

    await user.type(search, 'анна')
    expect(listItems()).toHaveLength(1)
    expect(screen.getByText('Анна Петрова')).toBeInTheDocument()

    const clearButton = screen.getByRole('button', { name: 'Очистить поиск' })
    await user.click(clearButton)

    expect(search).toHaveValue('')
    expect(listItems()).toHaveLength(3)
    expect(screen.getByText('Иван Смирнов')).toBeInTheDocument()
    expect(screen.getByText('Анна Петрова')).toBeInTheDocument()
    expect(screen.getByText('Мария Смирнова')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Очистить поиск' })).not.toBeInTheDocument()
    expect(mockedListUpcomingBookings).toHaveBeenCalledTimes(1)
  })

  it('возвращает фокус в поле поиска после нажатия «Очистить поиск»', async () => {
    const user = userEvent.setup()
    renderOwnerPage()

    expect(await screen.findByText('Иван Смирнов')).toBeInTheDocument()
    const search = screen.getByRole('textbox', { name: 'Поиск по имени гостя' })

    await user.type(search, 'анна')
    const clearButton = screen.getByRole('button', { name: 'Очистить поиск' })
    clearButton.focus()
    expect(clearButton).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(search).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Очистить поиск' })).not.toBeInTheDocument()
    expect(search).toHaveFocus()
  })
})

describe('Расширенные правила поиска предстоящих встреч', () => {
  const extendedBookings = [
    upcomingBooking({
      id: 'booking-petr-yo',
      meetingType: {
        id: 'strategy-session',
        name: 'Стратегическая сессия',
        description: 'Глубокая работа над задачами',
        durationMinutes: 540,
      },
      start: '2026-12-22T06:00:00Z',
      end: '2026-12-22T15:00:00Z',
      guest: { name: 'Пётр Соколов', email: 'petr.yo@example.com' },
      createdAt: '2026-12-20T10:30:00Z',
    }),
    upcomingBooking({
      id: 'booking-petr-e',
      guest: { name: 'Петр Иванов', email: 'petr.e@example.com' },
    }),
    upcomingBooking({
      id: 'booking-alena',
      guest: { name: 'Алёна Кузнецова', email: 'alena@example.com' },
    }),
    upcomingBooking({
      id: 'booking-anna',
      guest: { name: '  Анна Орлова  ', email: 'anna@example.com' },
    }),
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    mockedListUpcomingBookings.mockResolvedValue({
      status: 200,
      data: { data: extendedBookings },
      headers: new Headers(),
    })
  })

  function listItems() {
    return screen.getAllByRole('listitem')
  }

  async function renderWithSearch() {
    const user = userEvent.setup()
    renderOwnerPage()
    expect(await screen.findByText('Пётр Соколов')).toBeInTheDocument()
    return {
      user,
      search: screen.getByRole('textbox', { name: 'Поиск по имени гостя' }),
    }
  }

  it('считает буквы е и ё эквивалентными в обе стороны и сохраняет порядок', async () => {
    const { user, search } = await renderWithSearch()

    await user.type(search, 'петр')
    let items = listItems()
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Пётр Соколов')
    expect(items[1]).toHaveTextContent('Петр Иванов')

    await user.clear(search)
    await user.type(search, 'ПЁТР')
    items = listItems()
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Пётр Соколов')
    expect(items[1]).toHaveTextContent('Петр Иванов')

    await user.clear(search)
    await user.type(search, 'алена')
    items = listItems()
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('Алёна Кузнецова')
  })

  it('обрезает пробелы по краям запроса и имени Гостя', async () => {
    const { user, search } = await renderWithSearch()

    await user.type(search, '  анна  ')
    expect(listItems()).toHaveLength(1)
    expect(screen.getByText(/Анна Орлова/)).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, '  ПЕТР  ')
    expect(listItems()).toHaveLength(2)
  })

  it('ищет подстроку в любой части имени Гостя', async () => {
    const { user, search } = await renderWithSearch()

    await user.type(search, 'узнец')
    expect(listItems()).toHaveLength(1)
    expect(screen.getByText('Алёна Кузнецова')).toBeInTheDocument()
  })

  it('не ищет по email Гостя, Типу встречи, дате и времени', async () => {
    const { user, search } = await renderWithSearch()

    for (const query of [
      'petr.yo@example.com',
      'Стратегическая',
      'Глубокая работа',
      '22.12.2026',
      '09:00',
    ]) {
      await user.clear(search)
      await user.type(search, query)
      expect(screen.getByText('Встречи по запросу не найдены')).toBeInTheDocument()
      expect(
        screen.queryByRole('list', { name: 'Список предстоящих встреч' }),
      ).not.toBeInTheDocument()
    }
  })

  it('показывает сообщение об отсутствии совпадений, сохраняет поле поиска и возвращает список', async () => {
    const { user, search } = await renderWithSearch()

    await user.type(search, 'Неизвестный')
    expect(screen.getByText('Встречи по запросу не найдены')).toBeInTheDocument()
    expect(search).toBeVisible()
    expect(search).toHaveValue('Неизвестный')
    const clearButton = screen.getByRole('button', { name: 'Очистить поиск' })
    expect(clearButton).toBeVisible()

    await user.clear(search)
    await user.type(search, 'алёна')
    expect(screen.queryByText('Встречи по запросу не найдены')).not.toBeInTheDocument()
    expect(listItems()).toHaveLength(1)
    expect(screen.getByText('Алёна Кузнецова')).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'неизвестный')
    expect(screen.getByText('Встречи по запросу не найдены')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Очистить поиск' }))
    expect(search).toHaveValue('')
    expect(listItems()).toHaveLength(4)
  })

  it('не показывает поиск при пустом списке и сохраняет прежнее состояние', async () => {
    mockedListUpcomingBookings.mockResolvedValue({
      status: 200,
      data: { data: [] },
      headers: new Headers(),
    })

    renderOwnerPage()

    expect(await screen.findByText('Предстоящих встреч пока нет')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Поиск по имени гостя' })).not.toBeInTheDocument()
    expect(screen.queryByText('Встречи по запросу не найдены')).not.toBeInTheDocument()
  })

  it('не показывает поиск во время загрузки и при ошибке загрузки', async () => {
    let resolveUpcoming: (
      value: Awaited<ReturnType<typeof listUpcomingBookings>>,
    ) => void = () => {}
    mockedListUpcomingBookings.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveUpcoming = resolve
      }),
    )

    const { unmount } = renderOwnerPage()

    expect(screen.getByText('Загрузка предстоящих встреч…')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Поиск по имени гостя' })).not.toBeInTheDocument()

    resolveUpcoming({
      status: 200,
      data: { data: extendedBookings },
      headers: new Headers(),
    })
    expect(await screen.findByText('Пётр Соколов')).toBeInTheDocument()
    unmount()

    mockedListUpcomingBookings.mockRejectedValueOnce(new Error('network down'))
    renderOwnerPage()
    expect(await screen.findByText('Не удалось загрузить предстоящие встречи')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Поиск по имени гостя' })).not.toBeInTheDocument()
  })

  it('объявляет изменение результатов поиска через ARIA live region и не перемещает фокус', async () => {
    const { user, search } = await renderWithSearch()

    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(status).toHaveTextContent('Найдено: 4 встречи')

    await user.type(search, 'Неизвестный')
    expect(screen.getByRole('status')).toHaveTextContent('Встречи по запросу не найдены')
    expect(search).toHaveFocus()

    await user.clear(search)
    await user.type(search, 'алёна')
    expect(screen.getByRole('status')).toHaveTextContent('Найдено: 1 встреча')
    expect(screen.getByRole('status')).not.toHaveTextContent('Встречи по запросу не найдены')
    expect(search).toHaveFocus()
  })

  it('не сохраняет поиск в URL, localStorage и между открытиями страницы', async () => {
    const user = userEvent.setup()
    window.localStorage.clear()
    const initialUrl = window.location.href

    const { unmount } = renderOwnerPage()
    expect(await screen.findByText('Пётр Соколов')).toBeInTheDocument()
    const search = screen.getByRole('textbox', { name: 'Поиск по имени гостя' })
    await user.type(search, 'алёна')
    expect(listItems()).toHaveLength(1)
    expect(window.localStorage.length).toBe(0)
    expect(window.location.href).toBe(initialUrl)

    unmount()
    renderOwnerPage()
    expect(await screen.findByText('Пётр Соколов')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Поиск по имени гостя' })).toHaveValue('')
    expect(listItems()).toHaveLength(4)
  })
})

describe('Интерфейс Владельца', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedListUpcomingBookings.mockResolvedValue({
      status: 200,
      data: { data: [] },
      headers: new Headers(),
    })
  })

  async function fillForm(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('Идентификатор'), 'intro-call')
    await user.type(screen.getByLabelText('Название'), '  Знакомство  ')
    await user.type(screen.getByLabelText('Описание'), '  Короткий звонок для знакомства  ')
    await user.type(screen.getByLabelText('Длительность, минут'), '30')
  }

  it('создаёт Тип встречи через сгенерированный SDK и показывает успех', async () => {
    const user = userEvent.setup()
    mockedCreateMeetingType.mockResolvedValue({
      status: 201,
      data: {
        data: {
          id: 'intro-call',
          name: 'Знакомство',
          description: 'Короткий звонок для знакомства',
          durationMinutes: 30,
        },
      },
      headers: new Headers(),
    })

    renderOwnerPage()
    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Создать Тип встречи' }))

    await waitFor(() => {
      expect(mockedCreateMeetingType).toHaveBeenCalledTimes(1)
    })
    expect(mockedCreateMeetingType).toHaveBeenCalledWith({
      id: 'intro-call',
      name: '  Знакомство  ',
      description: '  Короткий звонок для знакомства  ',
      durationMinutes: 30,
    })
    expect(await screen.findByText('Тип встречи «Знакомство» создан')).toBeInTheDocument()
  })

  it('показывает ошибки валидации по полям из ответа API', async () => {
    const user = userEvent.setup()
    mockedCreateMeetingType.mockResolvedValue({
      status: 422,
      data: {
        code: 'VALIDATION_ERROR',
        message: 'Проверьте правильность заполнения полей',
        fields: {
          id: 'Поле имеет неверный формат',
          durationMinutes: 'Значение должно быть не меньше 1',
        },
      },
      headers: new Headers(),
    })

    renderOwnerPage()
    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Создать Тип встречи' }))

    expect(await screen.findByText('Проверьте правильность заполнения полей')).toBeInTheDocument()
    expect(screen.getByText('Поле имеет неверный формат')).toBeInTheDocument()
    expect(screen.getByText('Значение должно быть не меньше 1')).toBeInTheDocument()
  })

  it('показывает конфликт id из ответа 409', async () => {
    const user = userEvent.setup()
    mockedCreateMeetingType.mockResolvedValue({
      status: 409,
      data: {
        code: 'MEETING_TYPE_ALREADY_EXISTS',
        message: 'Тип встречи с таким id уже существует',
      },
      headers: new Headers(),
    })

    renderOwnerPage()
    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Создать Тип встречи' }))

    expect(await screen.findByText('Тип встречи с таким id уже существует')).toBeInTheDocument()
  })
})
