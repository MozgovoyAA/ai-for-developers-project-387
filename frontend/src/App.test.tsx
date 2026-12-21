import { MantineProvider } from '@mantine/core'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AppRoutes from './AppRoutes'
import { listMeetingTypes } from './generated/api'

vi.mock('./generated/api', () => ({
  createBooking: vi.fn(),
  createMeetingType: vi.fn(),
  getMeetingTypeSlots: vi.fn(),
  listMeetingTypes: vi.fn(),
  listUpcomingBookings: vi.fn(),
}))

const mockedListMeetingTypes = vi.mocked(listMeetingTypes)

beforeEach(() => {
  vi.clearAllMocks()
  mockedListMeetingTypes.mockResolvedValue({
    status: 200,
    data: { data: [] },
    headers: new Headers(),
  })
})

function renderAt(path: string) {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </MantineProvider>,
  )
}

describe('Главная страница', () => {
  it('показывает название, описание и ссылку на страницу записи', () => {
    renderAt('/')

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Календарь звонков',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Выберите подходящий тип встречи, найдите удобное время и запишитесь на звонок. Без регистрации.',
      ),
    ).toBeInTheDocument()

    const bookingLink = screen.getByRole('link', { name: 'Записаться' })
    expect(bookingLink).toHaveAttribute('href', '/book')
  })

  it('ведёт по кнопке «Записаться» на страницу записи', async () => {
    const user = userEvent.setup()
    renderAt('/')

    await user.click(screen.getByRole('link', { name: 'Записаться' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Запись на звонок' })).toBeInTheDocument()
    expect(await screen.findByText('Пока нет доступных типов встреч')).toBeInTheDocument()
  })
})

describe('Страница записи', () => {
  it('открывается по прямой ссылке и позволяет вернуться на главную', async () => {
    const user = userEvent.setup()
    renderAt('/book')

    expect(screen.getByRole('heading', { level: 1, name: 'Запись на звонок' })).toBeInTheDocument()
    expect(await screen.findByText('Пока нет доступных типов встреч')).toBeInTheDocument()

    const homeLink = screen.getByRole('link', { name: 'Главная' })
    expect(homeLink).toHaveAttribute('href', '/')

    await user.click(homeLink)

    expect(screen.getByRole('heading', { level: 1, name: 'Календарь звонков' })).toBeInTheDocument()
  })
})
