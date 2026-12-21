import '@mantine/core/styles.css'

import { createTheme, MantineProvider } from '@mantine/core'
import { BrowserRouter } from 'react-router'

import AppRoutes from './AppRoutes'

const theme = createTheme({
  primaryColor: 'indigo',
  defaultRadius: 'md',
})

export default function App() {
  return (
    <MantineProvider theme={theme}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </MantineProvider>
  )
}
