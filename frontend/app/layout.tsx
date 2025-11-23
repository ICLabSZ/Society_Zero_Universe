import type React from "react"
import type { Metadata, Viewport } from "next"
import "./globals.css"
import { AuthProvider } from "@/app/login/context"
import { SidebarProvider } from "@/lib/sidebar-context"
import 'highlight.js/styles/github-dark.css'
import { Inter } from "next/font/google"

const inter = Inter({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: "Society Zero Universe",
  description: "文科实验模拟平台",
  generator: 'v0.dev',
  icons: "/logo/logon.ico"
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="zh" className="h-full">
      <body className="h-full m-0 p-0 overflow-x-hidden font-sans">
        <SidebarProvider>
          <AuthProvider>{children}</AuthProvider>
        </SidebarProvider>
      </body>
    </html>
  )
}
