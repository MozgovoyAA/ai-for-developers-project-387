import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { ApiError, createMeetingType, listUpcomingBookings } from '../api/client'
import { PageLayout } from '../components/PageLayout'
import { formatDuration, formatOwnerDateTime, ownerTimeZone } from '../lib/format'
import type { UpcomingBooking } from '../generated/models'

type UpcomingState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; bookings: UpcomingBooking[] }

function normalizeSearchValue(value: string) {
  return value.trim().toLowerCase().replace(/ё/g, 'е')
}

function formatBookingsCount(count: number) {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) {
    return `${count} встреча`
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} встречи`
  }
  return `${count} встреч`
}

const visuallyHiddenStyle = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const

export function OwnerPage() {
  const [id, setId] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [durationMinutes, setDurationMinutes] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [upcomingState, setUpcomingState] = useState<UpcomingState>({ status: 'loading' })
  const [upcomingReloadKey, setUpcomingReloadKey] = useState(0)
  const [searchQuery, setSearchQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    setUpcomingState({ status: 'loading' })

    listUpcomingBookings()
      .then((bookings) => {
        if (active) {
          setUpcomingState({ status: 'success', bookings })
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setUpcomingState({
            status: 'error',
            message:
              error instanceof ApiError
                ? error.message
                : 'Не удалось загрузить предстоящие встречи',
          })
        }
      })

    return () => {
      active = false
    }
  }, [upcomingReloadKey])

  const normalizedQuery = normalizeSearchValue(searchQuery)
  const filteredBookings =
    upcomingState.status === 'success'
      ? normalizedQuery === ''
        ? upcomingState.bookings
        : upcomingState.bookings.filter((booking) =>
            normalizeSearchValue(booking.guest.name).includes(normalizedQuery),
          )
      : []

  function handleClearSearch() {
    setSearchQuery('')
    searchInputRef.current?.focus()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setFormError(null)
    setFieldErrors({})
    setSuccessMessage(null)

    try {
      const created = await createMeetingType({
        id,
        name,
        description,
        durationMinutes: Number(durationMinutes),
      })
      setSuccessMessage(`Тип встречи «${created.name}» создан`)
      setId('')
      setName('')
      setDescription('')
      setDurationMinutes('')
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setFormError(error.message)
        if (error.fields) {
          setFieldErrors(error.fields)
        }
      } else {
        setFormError('Не удалось создать Тип встречи')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <PageLayout>
      <Stack gap="lg" maw={1120} mx="auto" w="100%">
        <Stack gap={4}>
          <Title order={1} fz={{ base: 28, sm: 36 }}>
            Интерфейс Владельца
          </Title>
          <Text c="dimmed">Создайте Тип встречи, чтобы Гость смог записаться.</Text>
        </Stack>

        <Grid gap="lg" align="flex-start">
          <Grid.Col span={{ base: 12, md: 5 }}>
            <Paper withBorder shadow="xs" radius="lg" p={{ base: 'md', sm: 'lg' }}>
              <Box
                component="form"
                aria-label="Создание Типа встречи"
                onSubmit={handleSubmit}
                noValidate
              >
                <Stack gap="md">
                  <Title order={2} size="h3">
                    Новый Тип встречи
                  </Title>

                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                    <TextInput
                      label="Идентификатор"
                      description="Латинские буквы, цифры и дефис, например intro-call"
                      value={id}
                      onChange={(event) => setId(event.currentTarget.value)}
                      error={fieldErrors.id}
                    />
                    <TextInput
                      label="Название"
                      value={name}
                      onChange={(event) => setName(event.currentTarget.value)}
                      error={fieldErrors.name}
                    />
                    <Textarea
                      label="Описание"
                      minRows={3}
                      value={description}
                      onChange={(event) => setDescription(event.currentTarget.value)}
                      error={fieldErrors.description}
                      style={{ gridColumn: '1 / -1' }}
                    />
                    <TextInput
                      label="Длительность, минут"
                      inputMode="numeric"
                      value={durationMinutes}
                      onChange={(event) => setDurationMinutes(event.currentTarget.value)}
                      error={fieldErrors.durationMinutes}
                    />
                  </SimpleGrid>

                  {formError && (
                    <Alert color="red" role="alert">
                      {formError}
                    </Alert>
                  )}
                  {successMessage && (
                    <Alert color="green" role="status">
                      {successMessage}
                    </Alert>
                  )}

                  <Button type="submit" loading={submitting} fullWidth>
                    Создать Тип встречи
                  </Button>
                </Stack>
              </Box>
            </Paper>
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 7 }}>
            <Stack component="section" gap="md" aria-label="Предстоящие встречи">
              <Group justify="space-between" align="flex-end" gap="sm">
                <Title order={2} size="h3">
                  Предстоящие встречи
                </Title>
                <Text size="sm" c="dimmed">
                  Часовой пояс Владельца: {ownerTimeZone}
                </Text>
              </Group>

              {upcomingState.status === 'loading' && (
                <Paper withBorder radius="lg" p="xl">
                  <Stack align="center" gap="sm">
                    <Loader size="md" />
                    <Text c="dimmed">Загрузка предстоящих встреч…</Text>
                  </Stack>
                </Paper>
              )}

              {upcomingState.status === 'error' && (
                <Alert color="red" title="Не удалось загрузить предстоящие встречи" role="alert">
                  <Stack align="flex-start" gap="sm">
                    <Text size="sm">{upcomingState.message}</Text>
                    <Button variant="light" onClick={() => setUpcomingReloadKey((key) => key + 1)}>
                      Повторить
                    </Button>
                  </Stack>
                </Alert>
              )}

              {upcomingState.status === 'success' && upcomingState.bookings.length === 0 && (
                <Paper withBorder radius="lg" p="xl">
                  <Text ta="center" size="lg" c="dimmed">
                    Предстоящих встреч пока нет
                  </Text>
                </Paper>
              )}

              {upcomingState.status === 'success' && upcomingState.bookings.length > 0 && (
                <>
                  <Group align="flex-end" gap="sm" wrap="nowrap">
                    <TextInput
                      ref={searchInputRef}
                      label="Поиск по имени гостя"
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.currentTarget.value)}
                      style={{ flex: 1 }}
                    />
                    {searchQuery.length > 0 && (
                      <Button variant="light" onClick={handleClearSearch}>
                        Очистить поиск
                      </Button>
                    )}
                  </Group>
                  <div
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                    style={filteredBookings.length === 0 ? undefined : visuallyHiddenStyle}
                  >
                    {filteredBookings.length === 0 ? (
                      <Paper withBorder radius="lg" p="xl">
                        <Text ta="center" size="lg" c="dimmed">
                          Встречи по запросу не найдены
                        </Text>
                      </Paper>
                    ) : (
                      `Найдено: ${formatBookingsCount(filteredBookings.length)}`
                    )}
                  </div>
                  {filteredBookings.length > 0 && (
                    <Stack
                      component="ul"
                      aria-label="Список предстоящих встреч"
                      gap="md"
                      style={{ listStyle: 'none', padding: 0, margin: 0 }}
                    >
                      {filteredBookings.map((booking) => (
                        <Card
                          component="li"
                          key={booking.id}
                          withBorder
                          shadow="xs"
                          padding="md"
                          radius="lg"
                        >
                          <Stack gap="sm">
                            <Group
                              justify="space-between"
                              align="flex-start"
                              gap="sm"
                              wrap="nowrap"
                            >
                              <Stack gap={2}>
                                <Title order={3} size="h4">
                                  {booking.meetingType.name}
                                </Title>
                                <Text size="sm" c="dimmed">
                                  {booking.meetingType.description}
                                </Text>
                              </Stack>
                              <Badge variant="light" radius="xl" style={{ flexShrink: 0 }}>
                                {formatDuration(booking.meetingType.durationMinutes)}
                              </Badge>
                            </Group>

                            <Divider />

                            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                              <Stack gap={2}>
                                <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                                  Начало
                                </Text>
                                <Text size="sm">
                                  <time dateTime={booking.start}>
                                    {formatOwnerDateTime(booking.start)}
                                  </time>
                                </Text>
                              </Stack>
                              <Stack gap={2}>
                                <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                                  Окончание
                                </Text>
                                <Text size="sm">
                                  <time dateTime={booking.end}>
                                    {formatOwnerDateTime(booking.end)}
                                  </time>
                                </Text>
                              </Stack>
                              <Stack gap={2}>
                                <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                                  Гость
                                </Text>
                                <Text size="sm" fw={500}>
                                  {booking.guest.name}
                                </Text>
                                <Text size="sm" c="dimmed">
                                  {booking.guest.email}
                                </Text>
                              </Stack>
                              <Stack gap={2}>
                                <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                                  Создано
                                </Text>
                                <Text size="sm">
                                  <time dateTime={booking.createdAt}>
                                    {formatOwnerDateTime(booking.createdAt)}
                                  </time>
                                </Text>
                              </Stack>
                            </SimpleGrid>
                          </Stack>
                        </Card>
                      ))}
                    </Stack>
                  )}
                </>
              )}
            </Stack>
          </Grid.Col>
        </Grid>
      </Stack>
    </PageLayout>
  )
}
