import { Badge, Button, Group, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router'

import { PageLayout } from '../components/PageLayout'

export function HomePage() {
  return (
    <PageLayout>
      <Stack
        align="center"
        gap="lg"
        maw={680}
        mx="auto"
        py={{ base: 'xl', sm: '4rem' }}
        ta="center"
      >
        <Badge variant="light" size="lg" radius="xl">
          Запись без регистрации
        </Badge>
        <Title order={1} fz={{ base: 34, sm: 48 }} fw={800}>
          Календарь звонков
        </Title>
        <Text size="lg" c="dimmed">
          Выберите подходящий тип встречи, найдите удобное время и запишитесь на звонок. Без
          регистрации.
        </Text>
        <Group justify="center" gap="sm" mt="sm">
          <Button component={Link} to="/book" size="md" radius="md">
            Записаться
          </Button>
          <Button component={Link} to="/owner" size="md" radius="md" variant="light">
            Интерфейс Владельца
          </Button>
        </Group>
      </Stack>
    </PageLayout>
  )
}
