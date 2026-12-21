import {
  Anchor,
  AppShell,
  Burger,
  Button,
  Container,
  Drawer,
  Group,
  Stack,
  Text,
  ThemeIcon,
} from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'

type PageLayoutProps = {
  children: ReactNode
}

export function PageLayout({ children }: PageLayoutProps) {
  const [menuOpened, setMenuOpened] = useState(false)
  const location = useLocation()

  const navItems = [
    { to: '/', label: 'Главная' },
    { to: '/book', label: 'Запись' },
    { to: '/owner', label: 'Владелец' },
  ]

  function closeMenu() {
    setMenuOpened(false)
  }

  return (
    <AppShell header={{ height: 64 }} padding={0}>
      <AppShell.Header>
        <Container size="lg" h="100%">
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Anchor component={Link} to="/" underline="never" c="inherit">
              <Group gap="xs" wrap="nowrap">
                <ThemeIcon
                  size={36}
                  radius="md"
                  variant="gradient"
                  gradient={{ from: 'indigo', to: 'cyan' }}
                >
                  К
                </ThemeIcon>
                <Text fw={700} fz="lg">
                  Календарь звонков
                </Text>
              </Group>
            </Anchor>

            <Group gap="xs" visibleFrom="sm">
              {navItems.map((item) => (
                <Button
                  key={item.to}
                  component={Link}
                  to={item.to}
                  size="sm"
                  radius="md"
                  variant={location.pathname === item.to ? 'light' : 'subtle'}
                  aria-current={location.pathname === item.to ? 'page' : undefined}
                >
                  {item.label}
                </Button>
              ))}
            </Group>

            <Burger
              opened={menuOpened}
              onClick={() => setMenuOpened((opened) => !opened)}
              hiddenFrom="sm"
              size="sm"
              aria-label="Открыть меню"
            />
          </Group>
        </Container>
      </AppShell.Header>

      <AppShell.Main bg="var(--mantine-color-gray-0)">
        <Container size="lg" px={{ base: 'md', sm: 'xl' }} py={{ base: 'md', sm: 'xl' }}>
          {children}
        </Container>
      </AppShell.Main>

      {menuOpened && (
        <Drawer
          opened={menuOpened}
          onClose={closeMenu}
          title="Навигация"
          position="right"
          size="xs"
        >
          <Stack gap="xs">
            {navItems.map((item) => (
              <Button
                key={item.to}
                component={Link}
                to={item.to}
                variant={location.pathname === item.to ? 'light' : 'subtle'}
                justify="flex-start"
                onClick={closeMenu}
              >
                {item.label}
              </Button>
            ))}
          </Stack>
        </Drawer>
      )}
    </AppShell>
  )
}
