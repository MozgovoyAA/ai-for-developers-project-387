import { Route, Routes } from 'react-router'

import { BookingPage } from './pages/BookingPage'
import { HomePage } from './pages/HomePage'
import { OwnerPage } from './pages/OwnerPage'

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/book" element={<BookingPage />} />
      <Route path="/owner" element={<OwnerPage />} />
    </Routes>
  )
}
