import { defineConfig,loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import {validateApiOrigin} from './apiOrigin.js'

export default defineConfig(({mode})=>{
  validateApiOrigin(process.env.VITE_API_URL??loadEnv(mode,process.cwd(),'VITE_').VITE_API_URL??'',mode==='production')
  return {
  plugins: [react()],
  server: {
    host:'127.0.0.1',
    port: 5173,
    strictPort:true,
    proxy: {
      '/api': 'http://localhost:3001',
      '/auth': 'http://localhost:3001',
    }
  }
  }
})
