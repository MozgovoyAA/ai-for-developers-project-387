export type ScheduleConfig = {
  timeZone: string
  workingHours: { startMinutes: number; endMinutes: number }
  slotGrid: { startMinutes: number; stepMinutes: number }
  bookingWindowDays: number
}

export function createSchedule(config: ScheduleConfig): ScheduleConfig {
  new Intl.DateTimeFormat('en-US', { timeZone: config.timeZone })

  if (config.bookingWindowDays < 1) {
    throw new Error('Окно записи должно состоять хотя бы из одного дня')
  }
  if (config.slotGrid.stepMinutes < 1) {
    throw new Error('Шаг сетки Слотов должен быть положительным')
  }
  if (config.workingHours.startMinutes >= config.workingHours.endMinutes) {
    throw new Error('Начало Рабочих часов должно быть раньше окончания')
  }

  return {
    ...config,
    workingHours: { ...config.workingHours },
    slotGrid: { ...config.slotGrid },
  }
}

export const ownerSchedule = createSchedule({
  timeZone: 'Europe/Moscow',
  workingHours: { startMinutes: 9 * 60, endMinutes: 18 * 60 },
  slotGrid: { startMinutes: 9 * 60, stepMinutes: 15 },
  bookingWindowDays: 14,
})
