import { startServer } from './server.js'

const port = Number(process.env.PORT) || 3000

startServer(port).then((server) => {
  console.log(`Server is running on http://localhost:${server.port}`)
})
