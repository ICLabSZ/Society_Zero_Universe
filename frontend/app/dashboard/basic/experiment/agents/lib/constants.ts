import { Users, Briefcase, GraduationCap, Shield, Heart, Crown } from "lucide-react"

// TODO： 这个应该删掉
export const AGENT_TYPES = [
  { value: "citizen", label: "市民", icon: Users, color: "bg-blue-500" },
  { value: "merchant", label: "商人", icon: Briefcase, color: "bg-green-500" },
  { value: "scholar", label: "学者", icon: GraduationCap, color: "bg-purple-500" },
  { value: "guard", label: "守卫", icon: Shield, color: "bg-red-500" },
  { value: "healer", label: "治疗师", icon: Heart, color: "bg-pink-500" },
  { value: "leader", label: "领导者", icon: Crown, color: "bg-yellow-500" },
]