"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"
import { List, Globe, Users, Clock, Network, FileCode } from "lucide-react"

interface Section {
  id: string
  title: string
  icon?: React.ElementType
}

interface NavigationSidebarProps {
  sections: Section[]
  activeSection: string
  onSectionClick: (sectionId: string) => void
}

export function NavigationSidebar({ sections, activeSection, onSectionClick }: NavigationSidebarProps) {
  const [isSticky, setIsSticky] = useState(true)

  useEffect(() => {
    const handleScroll = () => {
      setIsSticky(window.scrollY > 100)
    }

    window.addEventListener("scroll", handleScroll)
    return () => window.removeEventListener("scroll", handleScroll)
  }, [])

  const getSectionIcon = (section: Section) => {
    // 如果提供了自定义图标，则使用它
    if (section.icon) {
      const IconComponent = section.icon;
      return <IconComponent className={`w-3 h-3 ${getIconColor(section.id)}`} />;
    }

    // 否则使用默认图标
    switch (section.id) {
      case "world-config":
        return <Globe className="w-3 h-3 text-blue-500" />
      case "actor-config":
        return <Users className="w-3 h-3 text-purple-500" />
      case "time-config":
        return <Clock className="w-3 h-3 text-green-500" />
      case "structure-config":
        return <Network className="w-3 h-3 text-orange-500" />
      case "code-rules":
        return <FileCode className="w-3 h-3 text-yellow-500" />
      default:
        return null
    }
  }

  const getIconColor = (sectionId: string) => {
    switch (sectionId) {
      case "world-config":
        return "text-blue-500";
      case "actor-config":
        return "text-purple-500";
      case "time-config":
        return "text-green-500";
      case "structure-config":
        return "text-orange-500";
      case "code-rules":
        return "text-yellow-500";
      default:
        return "text-gray-500";
    }
  }

  return (
    <div className={cn("w-64 transition-all duration-200", isSticky ? "sticky top-24" : "")}>
      <Card className="shadow-lg">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <List className="w-4 h-4" />
            配置目录
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ScrollArea className="h-auto max-h-96">
            <div className="space-y-1 p-3">
              {sections.map((section) => (
                <button
                  key={section.id}
                  onClick={() => onSectionClick(section.id)}
                  className={cn(
                    "w-full text-left px-3 py-2 rounded-md text-xs transition-colors flex items-center gap-2",
                    "hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500",
                    activeSection === section.id
                      ? "bg-blue-50 text-blue-700 font-medium border-l-2 border-blue-500"
                      : "text-gray-700",
                  )}
                >
                  {getSectionIcon(section)}
                  {section.title}
                </button>
              ))}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  )
}
