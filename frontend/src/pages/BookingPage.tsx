import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Stepper,
  Text,
  TextInput,
  ThemeIcon,
  Title,
} from '@mantine/core'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { z } from 'zod'

import { ApiError, createBooking, getMeetingTypeSlots, listMeetingTypes } from '../api/client'
import { ErrorDialog } from '../components/ErrorDialog'
import { PageLayout } from '../components/PageLayout'
import {
  formatDateInTimeZone,
  formatDayMonth,
  formatDuration,
  formatLocalDate,
  formatSlotRange,
  formatWeekdayLong,
  formatWeekdayShort,
  ownerTimeZone,
} from '../lib/format'
import { useIsMobile } from '../lib/useIsMobile'
import type { Booking, MeetingType, SlotsCalendar } from '../generated/models'

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; meetingTypes: MeetingType[] }

type SlotsLoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; calendar: SlotsCalendar }

type SelectedSlot = {
  date: string
  start: string
  end: string
  timeZone: string
}

type GuestFieldErrors = {
  name?: string
  email?: string
}

type StepIndex = 0 | 1 | 2 | 3

const emailValidator = z.email()

function validateGuest(name: string, email: string): GuestFieldErrors {
  const errors: GuestFieldErrors = {}

  if (name.length === 0) {
    errors.name = 'Поле обязательно для заполнения'
  } else if (name.length > 100) {
    errors.name = 'Длина поля должна быть не больше 100 символов'
  }

  if (email.length === 0) {
    errors.email = 'Поле обязательно для заполнения'
  } else if (email.length > 254) {
    errors.email = 'Длина поля должна быть не больше 254 символов'
  } else if (!emailValidator.safeParse(email).success) {
    errors.email = 'Поле имеет неверный формат'
  }

  return errors
}

function formatBookingWindow(calendar: SlotsCalendar) {
  const firstDay = calendar.days[0]
  const lastDay = calendar.days[calendar.days.length - 1]

  if (firstDay && lastDay) {
    return `${formatLocalDate(firstDay.date)} — ${formatLocalDate(lastDay.date)} включительно`
  }

  return `${formatLocalDate(calendar.window.startDate)} — ${formatLocalDate(calendar.window.endDateExclusive)}`
}

export function BookingPage() {
  const isMobile = useIsMobile()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedMeetingTypeId, setSelectedMeetingTypeId] = useState<string | null>(null)
  const [slotsState, setSlotsState] = useState<SlotsLoadState>({ status: 'idle' })
  const [slotsReloadKey, setSlotsReloadKey] = useState(0)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<SelectedSlot | null>(null)
  const [activeStep, setActiveStep] = useState<StepIndex>(0)
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [fieldErrors, setFieldErrors] = useState<GuestFieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [conflictMessage, setConflictMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [createdBooking, setCreatedBooking] = useState<Booking | null>(null)
  const submittingRef = useRef(false)

  useEffect(() => {
    let active = true
    setState({ status: 'loading' })

    listMeetingTypes()
      .then((meetingTypes) => {
        if (active) {
          setState({ status: 'success', meetingTypes })
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setState({
            status: 'error',
            message: error instanceof ApiError ? error.message : 'Не удалось загрузить типы встреч',
          })
        }
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  useEffect(() => {
    if (!selectedMeetingTypeId) {
      setSlotsState({ status: 'idle' })
      return
    }

    let active = true
    setSlotsState({ status: 'loading' })

    getMeetingTypeSlots(selectedMeetingTypeId)
      .then((calendar) => {
        if (active) {
          setSlotsState({ status: 'success', calendar })
          setSelectedDate((current) =>
            current && calendar.days.some((day) => day.date === current) ? current : null,
          )
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setSlotsState({
            status: 'error',
            message: error instanceof ApiError ? error.message : 'Не удалось загрузить календарь',
          })
        }
      })

    return () => {
      active = false
    }
  }, [selectedMeetingTypeId, slotsReloadKey])

  const selectedMeetingType =
    state.status === 'success' && selectedMeetingTypeId
      ? state.meetingTypes.find((meetingType) => meetingType.id === selectedMeetingTypeId)
      : undefined

  const confirmedMeetingType =
    state.status === 'success' && createdBooking
      ? state.meetingTypes.find((meetingType) => meetingType.id === createdBooking.meetingTypeId)
      : undefined

  const selectedDay =
    slotsState.status === 'success' && selectedDate
      ? slotsState.calendar.days.find((day) => day.date === selectedDate)
      : undefined

  function canVisitStep(step: number) {
    if (step === 0) {
      return true
    }
    if (step === 1) {
      return selectedMeetingTypeId !== null
    }
    if (step === 2) {
      return selectedMeetingTypeId !== null && selectedDate !== null
    }
    return selectedSlot !== null
  }

  function isSubmittingLocked() {
    return submittingRef.current || submitting
  }

  function handleStepClick(step: number) {
    if (isSubmittingLocked()) {
      return
    }
    if (step >= 0 && step <= 3 && canVisitStep(step)) {
      setActiveStep(step as StepIndex)
    }
  }

  function selectMeetingType(meetingTypeId: string) {
    if (isSubmittingLocked()) {
      return
    }
    if (meetingTypeId === selectedMeetingTypeId) {
      setActiveStep(1)
      return
    }

    setSelectedMeetingTypeId(meetingTypeId)
    setSelectedDate(null)
    setSelectedSlot(null)
    setCreatedBooking(null)
    setActiveStep(1)
    setFieldErrors({})
    setFormError(null)
  }

  function selectDate(date: string) {
    if (isSubmittingLocked()) {
      return
    }
    setSelectedDate(date)
    setSelectedSlot(null)
    setActiveStep(2)
    setFieldErrors({})
    setFormError(null)
  }

  function selectSlot(date: string, slot: { start: string; end: string }, timeZone: string) {
    if (isSubmittingLocked()) {
      return
    }
    setSelectedSlot({ date, start: slot.start, end: slot.end, timeZone })
    setActiveStep(3)
    setCreatedBooking(null)
    setFieldErrors({})
    setFormError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current || !selectedSlot || !selectedMeetingTypeId) {
      return
    }

    const name = guestName.trim()
    const email = guestEmail.trim()
    const errors = validateGuest(name, email)
    setFieldErrors(errors)
    setFormError(null)
    if (errors.name || errors.email) {
      return
    }

    submittingRef.current = true
    setSubmitting(true)

    try {
      const booking = await createBooking({
        meetingTypeId: selectedMeetingTypeId,
        start: selectedSlot.start,
        guest: {
          name,
          email,
        },
      })
      setCreatedBooking(booking)
      setSelectedSlot(null)
      setFieldErrors({})
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.code === 'SLOT_CONFLICT') {
          setConflictMessage(error.message)
          setSelectedSlot(null)
          setFieldErrors({})
          setFormError(null)
          setActiveStep(2)
        } else {
          setFormError(error.message)
          if (error.fields) {
            setFieldErrors({
              name: error.fields['guest.name'] ?? error.fields.name,
              email: error.fields['guest.email'] ?? error.fields.email,
            })
          }
        }
      } else {
        setFormError('Не удалось создать Бронирование')
      }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  function closeConflictDialog() {
    setConflictMessage(null)
    setSlotsState({ status: 'loading' })
    setSlotsReloadKey((key) => key + 1)
  }

  function bookAnother() {
    setCreatedBooking(null)
    setSelectedSlot(null)
    setSelectedDate(null)
    setActiveStep(1)
    setFieldErrors({})
    setFormError(null)
    setSlotsState({ status: 'loading' })
    setSlotsReloadKey((key) => key + 1)
  }

  const confirmationTimeZone =
    slotsState.status === 'success' ? slotsState.calendar.timeZone : ownerTimeZone

  return (
    <PageLayout>
      <Stack gap="lg" maw={980} mx="auto" w="100%">
        <Stack gap={4} ta="center">
          <Title order={1} fz={{ base: 28, sm: 36 }}>
            Запись на звонок
          </Title>
          <Text c="dimmed">
            Выберите тип встречи, дату и удобное время — запись без регистрации.
          </Text>
        </Stack>

        {state.status === 'loading' && (
          <Stack align="center" gap="sm" py="xl">
            <Loader size="md" />
            <Text c="dimmed">Загрузка типов встреч…</Text>
          </Stack>
        )}

        {state.status === 'error' && (
          <Alert color="red" title="Не удалось загрузить типы встреч" role="alert">
            <Stack align="flex-start" gap="sm">
              <Text size="sm">{state.message}</Text>
              <Button variant="light" onClick={() => setReloadKey((key) => key + 1)}>
                Повторить
              </Button>
            </Stack>
          </Alert>
        )}

        {state.status === 'success' && state.meetingTypes.length === 0 && (
          <Paper withBorder radius="lg" p="xl">
            <Text ta="center" size="lg">
              Пока нет доступных типов встреч
            </Text>
          </Paper>
        )}

        {state.status === 'success' && state.meetingTypes.length > 0 && createdBooking && (
          <Paper withBorder shadow="sm" radius="lg" p={{ base: 'lg', sm: 'xl' }} role="status">
            <Stack align="center" gap="md">
              <ThemeIcon size={56} radius="xl" variant="light" color="green">
                <Text fz={28} fw={700}>
                  ✓
                </Text>
              </ThemeIcon>
              <Title order={2} ta="center">
                Бронирование успешно создано
              </Title>
              <Card withBorder radius="md" p="md" w="100%" maw={520}>
                <Stack gap="xs">
                  <Group justify="space-between" gap="md" wrap="nowrap">
                    <Text size="sm" c="dimmed">
                      Тип встречи
                    </Text>
                    <Text size="sm" fw={600} ta="right">
                      {confirmedMeetingType?.name ?? createdBooking.meetingTypeId}
                    </Text>
                  </Group>
                  <Divider />
                  <Group justify="space-between" gap="md" wrap="nowrap">
                    <Text size="sm" c="dimmed">
                      Дата
                    </Text>
                    <Text size="sm" fw={600} ta="right">
                      {formatDateInTimeZone(createdBooking.start, confirmationTimeZone)}
                    </Text>
                  </Group>
                  <Divider />
                  <Group justify="space-between" gap="md" wrap="nowrap">
                    <Text size="sm" c="dimmed">
                      Время
                    </Text>
                    <Text size="sm" fw={600} ta="right">
                      {formatSlotRange(
                        { start: createdBooking.start, end: createdBooking.end },
                        confirmationTimeZone,
                      )}{' '}
                      ({confirmationTimeZone})
                    </Text>
                  </Group>
                  <Divider />
                  <Group justify="space-between" gap="md" wrap="nowrap">
                    <Text size="sm" c="dimmed">
                      Гость
                    </Text>
                    <Text size="sm" fw={600} ta="right">
                      {createdBooking.guest.name}
                    </Text>
                  </Group>
                  <Divider />
                  <Group justify="space-between" gap="md" wrap="nowrap">
                    <Text size="sm" c="dimmed">
                      Email
                    </Text>
                    <Text size="sm" fw={600} ta="right">
                      {createdBooking.guest.email}
                    </Text>
                  </Group>
                </Stack>
              </Card>
              <Text size="sm" c="dimmed" ta="center">
                Мы сохранили ваши данные. Если нужно другое время, запросите свежий календарь.
              </Text>
              <Group justify="center" gap="sm" wrap="wrap">
                <Button onClick={bookAnother}>Забронировать ещё</Button>
                <Button component={Link} to="/" variant="light">
                  На главную
                </Button>
              </Group>
            </Stack>
          </Paper>
        )}

        {state.status === 'success' && state.meetingTypes.length > 0 && !createdBooking && (
          <Stack gap="lg">
            <Stepper
              active={activeStep}
              onStepClick={handleStepClick}
              orientation="horizontal"
              labelPosition={isMobile ? 'bottom' : 'right'}
              allowNextStepsSelect={false}
              size={isMobile ? 'xs' : 'sm'}
              iconSize={isMobile ? 28 : undefined}
              wrap={false}
            >
              <Stepper.Step
                label="Тип встречи"
                description={isMobile ? undefined : 'Что выбираем'}
                allowStepSelect={!submitting && canVisitStep(0)}
              />
              <Stepper.Step
                label="Дата"
                description={isMobile ? undefined : 'День записи'}
                allowStepSelect={!submitting && canVisitStep(1)}
              />
              <Stepper.Step
                label="Время"
                description={isMobile ? undefined : 'Свободный слот'}
                allowStepSelect={!submitting && canVisitStep(2)}
              />
              <Stepper.Step
                label="Гость"
                description={isMobile ? undefined : 'Контакты'}
                allowStepSelect={!submitting && canVisitStep(3)}
              />
            </Stepper>

            {activeStep === 0 && (
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                {state.meetingTypes.map((meetingType) => {
                  const selected = meetingType.id === selectedMeetingTypeId
                  return (
                    <Card
                      key={meetingType.id}
                      withBorder
                      p={{ base: 'md', sm: 'lg' }}
                      radius="lg"
                      shadow={selected ? 'sm' : undefined}
                      style={{
                        borderColor: selected ? 'var(--mantine-color-indigo-6)' : undefined,
                        borderWidth: selected ? 2 : 1,
                      }}
                    >
                      <Stack gap="sm" h="100%" justify="space-between">
                        <Stack gap={6}>
                          <Group justify="space-between" align="flex-start" gap="sm" wrap="nowrap">
                            <Title order={2} size="h4">
                              {meetingType.name}
                            </Title>
                            <Badge variant="light" radius="xl" style={{ flexShrink: 0 }}>
                              {formatDuration(meetingType.durationMinutes)}
                            </Badge>
                          </Group>
                          <Text size="sm" c="dimmed">
                            {meetingType.description}
                          </Text>
                        </Stack>
                        <Button
                          variant={selected ? 'filled' : 'light'}
                          size="sm"
                          radius="md"
                          aria-label={`Выбрать «${meetingType.name}»`}
                          aria-pressed={selected}
                          onClick={() => selectMeetingType(meetingType.id)}
                          style={{ alignSelf: 'flex-start' }}
                        >
                          {selected ? 'Выбрано' : 'Выбрать'}
                        </Button>
                      </Stack>
                    </Card>
                  )
                })}
              </SimpleGrid>
            )}

            {activeStep === 1 && (
              <Stack gap="md">
                <Stack gap={4}>
                  <Title order={2} size="h3">
                    Календарь свободных слотов
                  </Title>
                  <Text size="sm" c="dimmed">
                    Выберите дату для записи
                    {selectedMeetingType ? ` · ${selectedMeetingType.name}` : ''}
                  </Text>
                </Stack>

                {slotsState.status === 'loading' && (
                  <Stack align="center" gap="sm" py="lg">
                    <Loader size="md" />
                    <Text c="dimmed">Загрузка календаря…</Text>
                  </Stack>
                )}

                {slotsState.status === 'error' && (
                  <Alert color="red" title="Не удалось загрузить календарь" role="alert">
                    <Stack align="flex-start" gap="sm">
                      <Text size="sm">{slotsState.message}</Text>
                      <Button variant="light" onClick={() => setSlotsReloadKey((key) => key + 1)}>
                        Повторить
                      </Button>
                    </Stack>
                  </Alert>
                )}

                {slotsState.status === 'success' && (
                  <Stack gap="md">
                    <Group gap="xs" wrap="wrap">
                      <Text size="sm" fw={500}>
                        Часовой пояс: {slotsState.calendar.timeZone}
                      </Text>
                      <Text size="sm" c="dimmed">
                        Окно записи: {formatBookingWindow(slotsState.calendar)}
                      </Text>
                    </Group>

                    {slotsState.calendar.days.every((day) => day.slots.length === 0) && (
                      <Alert color="yellow" variant="light" role="status">
                        Нет свободных слотов на выбранные даты
                      </Alert>
                    )}

                    <SimpleGrid
                      component="ul"
                      aria-label="Дни календаря"
                      cols={{ base: 2, xs: 3, sm: 7 }}
                      spacing="xs"
                      style={{ listStyle: 'none', padding: 0, margin: 0 }}
                    >
                      {slotsState.calendar.days.map((day) => {
                        const selected = selectedDate === day.date
                        const available = day.slots.length > 0
                        return (
                          <li key={day.date} style={{ listStyle: 'none' }}>
                            <Button
                              h="100%"
                              w="100%"
                              py="xs"
                              variant={selected ? 'filled' : 'light'}
                              radius="md"
                              disabled={!available}
                              aria-label={`${formatLocalDate(day.date)}, ${formatWeekdayLong(day.date)}${available ? '' : ' — нет свободных слотов'}`}
                              aria-pressed={selected}
                              onClick={() => selectDate(day.date)}
                              styles={{ label: { whiteSpace: 'normal', lineHeight: 1.15 } }}
                            >
                              <Stack gap={2} align="center">
                                <Text size="xs" fw={600} tt="uppercase" c="inherit">
                                  {formatWeekdayShort(day.date)}
                                </Text>
                                <Text size="sm" fw={600} c="inherit">
                                  {formatDayMonth(day.date)}
                                </Text>
                              </Stack>
                            </Button>
                          </li>
                        )
                      })}
                    </SimpleGrid>
                  </Stack>
                )}
              </Stack>
            )}

            {activeStep === 2 && (
              <Stack gap="md">
                <Stack gap={4}>
                  <Title order={2} size="h3">
                    Доступное время
                  </Title>
                  <Text size="sm" c="dimmed">
                    {selectedMeetingType ? `${selectedMeetingType.name} · ` : ''}
                    {selectedDate ? formatLocalDate(selectedDate) : 'Дата не выбрана'}
                    {slotsState.status === 'success'
                      ? ` · Часовой пояс: ${slotsState.calendar.timeZone}`
                      : ''}
                  </Text>
                </Stack>

                {slotsState.status === 'loading' && (
                  <Stack align="center" gap="sm" py="lg">
                    <Loader size="md" />
                    <Text c="dimmed">Загрузка календаря…</Text>
                  </Stack>
                )}

                {slotsState.status === 'error' && (
                  <Alert color="red" title="Не удалось загрузить календарь" role="alert">
                    <Stack align="flex-start" gap="sm">
                      <Text size="sm">{slotsState.message}</Text>
                      <Button variant="light" onClick={() => setSlotsReloadKey((key) => key + 1)}>
                        Повторить
                      </Button>
                    </Stack>
                  </Alert>
                )}

                {slotsState.status === 'success' && !selectedDate && (
                  <Paper withBorder radius="lg" p="lg">
                    <Stack align="flex-start" gap="sm">
                      <Text c="dimmed">Сначала выберите дату в календаре.</Text>
                      <Button variant="light" onClick={() => setActiveStep(1)}>
                        К выбору даты
                      </Button>
                    </Stack>
                  </Paper>
                )}

                {slotsState.status === 'success' && selectedDate && (
                  <Paper withBorder radius="lg" p={{ base: 'md', sm: 'lg' }}>
                    {selectedDay && selectedDay.slots.length > 0 ? (
                      <SimpleGrid
                        component="ul"
                        aria-label={`Слоты на ${formatLocalDate(selectedDate)}`}
                        cols={{ base: 2, xs: 3, sm: 4 }}
                        spacing="sm"
                        style={{ listStyle: 'none', padding: 0, margin: 0 }}
                      >
                        {selectedDay.slots.map((slot) => {
                          const selected =
                            selectedSlot?.date === selectedDate &&
                            selectedSlot.start === slot.start &&
                            selectedSlot.end === slot.end
                          return (
                            <li key={`${slot.start}-${slot.end}`} style={{ listStyle: 'none' }}>
                              <Button
                                w="100%"
                                size="md"
                                radius="md"
                                variant={selected ? 'filled' : 'light'}
                                aria-pressed={selected}
                                onClick={() =>
                                  selectSlot(selectedDate, slot, slotsState.calendar.timeZone)
                                }
                              >
                                {formatSlotRange(slot, slotsState.calendar.timeZone)}
                              </Button>
                            </li>
                          )
                        })}
                      </SimpleGrid>
                    ) : (
                      <Stack align="flex-start" gap="sm">
                        <Text c="dimmed">На выбранную дату нет свободных слотов.</Text>
                        <Button variant="light" onClick={() => setActiveStep(1)}>
                          Выбрать другую дату
                        </Button>
                      </Stack>
                    )}
                  </Paper>
                )}
              </Stack>
            )}

            {activeStep === 3 && selectedSlot && (
              <Paper withBorder radius="lg" p={{ base: 'md', sm: 'lg' }}>
                <Stack gap="md">
                  <Stack gap={4}>
                    <Title order={2} size="h3">
                      Данные Гостя
                    </Title>
                    <Paper withBorder radius="md" p="sm" bg="var(--mantine-color-gray-0)">
                      <Stack gap={2}>
                        <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                          Выбранный слот
                        </Text>
                        <Text fw={600}>{selectedMeetingType?.name ?? selectedMeetingTypeId}</Text>
                        <Text size="sm">
                          {formatLocalDate(selectedSlot.date)} ·{' '}
                          {formatSlotRange(
                            { start: selectedSlot.start, end: selectedSlot.end },
                            selectedSlot.timeZone,
                          )}{' '}
                          ({selectedSlot.timeZone})
                        </Text>
                      </Stack>
                    </Paper>
                  </Stack>

                  <Box
                    component="form"
                    aria-label="Бронирование слота"
                    onSubmit={handleSubmit}
                    noValidate
                  >
                    <Stack gap="md">
                      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                        <TextInput
                          label="Имя"
                          value={guestName}
                          onChange={(event) => setGuestName(event.currentTarget.value)}
                          error={fieldErrors.name}
                          autoComplete="name"
                          disabled={submitting}
                        />
                        <TextInput
                          label="Email"
                          inputMode="email"
                          value={guestEmail}
                          onChange={(event) => setGuestEmail(event.currentTarget.value)}
                          error={fieldErrors.email}
                          autoComplete="email"
                          disabled={submitting}
                        />
                      </SimpleGrid>
                      {formError && (
                        <Alert color="red" role="alert">
                          <Text size="sm">{formError}</Text>
                        </Alert>
                      )}
                      <Group gap="sm">
                        <Button type="submit" loading={submitting} disabled={submitting}>
                          Забронировать
                        </Button>
                        <Button
                          variant="subtle"
                          disabled={submitting}
                          onClick={() => setActiveStep(2)}
                        >
                          Другое время
                        </Button>
                      </Group>
                    </Stack>
                  </Box>
                </Stack>
              </Paper>
            )}
          </Stack>
        )}

        <ErrorDialog
          opened={conflictMessage !== null}
          title="Не удалось создать Бронирование"
          message={conflictMessage ?? ''}
          onClose={closeConflictDialog}
        />
      </Stack>
    </PageLayout>
  )
}
