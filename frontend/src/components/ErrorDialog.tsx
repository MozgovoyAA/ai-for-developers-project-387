import { Button, Modal, Stack, Text } from '@mantine/core'

type ErrorDialogProps = {
  opened: boolean
  title?: string
  message: string
  onClose: () => void
}

export function ErrorDialog({ opened, title = 'Ошибка', message, onClose }: ErrorDialogProps) {
  return (
    <Modal opened={opened} onClose={onClose} title={title} centered>
      <Stack gap="md">
        <Text>{message}</Text>
        <Button onClick={onClose}>Понятно</Button>
      </Stack>
    </Modal>
  )
}
