import type { MeetingType } from '../generated/models.js'

export type CreateMeetingTypeResult =
  | { ok: true; meetingType: MeetingType }
  | { ok: false; reason: 'duplicate' }

export interface MeetingTypeStore {
  create(input: MeetingType): CreateMeetingTypeResult
  get(id: string): MeetingType | undefined
  list(): MeetingType[]
}

export function createInMemoryMeetingTypeStore(): MeetingTypeStore {
  const meetingTypes = new Map<string, MeetingType>()
  const nameCollator = new Intl.Collator('ru')
  const idCollator = new Intl.Collator('en')

  return {
    create(input) {
      if (meetingTypes.has(input.id)) {
        return { ok: false, reason: 'duplicate' }
      }

      const meetingType: MeetingType = {
        id: input.id,
        name: input.name,
        description: input.description,
        durationMinutes: input.durationMinutes,
      }
      meetingTypes.set(meetingType.id, meetingType)

      return { ok: true, meetingType: { ...meetingType } }
    },

    get(id) {
      const meetingType = meetingTypes.get(id)
      return meetingType ? { ...meetingType } : undefined
    },

    list() {
      return [...meetingTypes.values()]
        .map((meetingType) => ({ ...meetingType }))
        .sort(
          (left, right) =>
            nameCollator.compare(left.name, right.name) || idCollator.compare(left.id, right.id),
        )
    },
  }
}
